// Simulateur de SAE : l'enseignant dépose une SAE (sujet, client IA, jalons, scénario minuté, grille) pour des groupes,
// génère les équipes et suit leur avancement ; chaque équipe échange avec le client joué par l'IA. Règles : saeLogic.ts.
import type { Request, Response } from 'express';
import { Router } from 'express';
import type { Prisma } from '../generated/prisma/client.js';
import { requireAuth, type AuthPayload } from './auth.js';
import { hostingConfig, siteUrl } from './hostingLogic.js';
import { prisma } from './db.js';
import { underLimit } from './forumLogic.js';
import { generate } from './llm.js';
import {
  CLIENT_REPLIES_PER_DAY,
  clientSystemPrompt,
  gradeTotal,
  HISTORY,
  MEMORY_EVERY,
  MESSAGES_PER_HOUR,
  parseSae,
  saePhase,
  splitTeams,
  teamAlerts,
  toTurns,
  type SaeInput,
} from './saeLogic.js';

export const saeRouter = Router();

const auth = requireAuth('STUDENT', 'TEACHER', 'ADMIN');
const staff = requireAuth('TEACHER', 'ADMIN');
const messageLog = new Map<number, number[]>();
/** Un nouveau membre n'a encore rien lu : les messages déjà arrivés (accueil du client…) lui sont signalés. */
const NEVER = new Date(0);

const ID = (v: unknown) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};
const nameOf = (u: { firstName: string; lastName: string }) => `${u.firstName} ${u.lastName[0] ?? ''}.`;
const isStaff = (a: AuthPayload) => a.role === 'TEACHER' || a.role === 'ADMIN';

/** Promos gérées : celles où l'enseignant a un groupe ; toutes pour l'administrateur. */
async function managedPromos(a: AuthPayload): Promise<Set<string>> {
  const groups = await prisma.group.findMany({ where: a.role === 'ADMIN' ? {} : { teacherId: a.sub }, select: { promo: true }, distinct: ['promo'] });
  return new Set(groups.map((g) => g.promo));
}
export const canManage = async (a: AuthPayload, sae: { promo: string; authorId: number }) => isStaff(a) && (sae.authorId === a.sub || (await managedPromos(a)).has(sae.promo));

// ───────────── Équipe : accès, événements, client IA ─────────────

const teamInclude = {
  sae: { include: { milestones: { orderBy: { dueAt: 'asc' } }, events: { orderBy: { at: 'asc' } } } },
  members: { include: { user: { select: { id: true, firstName: true, lastName: true, avatarUrl: true } } } },
  group: { select: { id: true, name: true } },
} satisfies Prisma.SaeTeamInclude;
type TeamFull = Prisma.SaeTeamGetPayload<{ include: typeof teamInclude }>;

/** L'équipe, si ce lecteur y a accès : membre d'une SAE publiée, ou enseignant qui gère la SAE. */
export async function teamFor(req: Request): Promise<{ team: TeamFull; manager: boolean } | null> {
  const id = ID(req.params.id);
  const team = id ? await prisma.saeTeam.findUnique({ where: { id }, include: teamInclude }) : null;
  if (!team) return null;
  const a = req.auth!;
  if (a.role === 'STUDENT') return team.sae.status !== 'DRAFT' && team.members.some((m) => m.userId === a.sub) ? { team, manager: false } : null;
  return (await canManage(a, team.sae)) ? { team, manager: true } : null;
}

/** Dépose dans la conversation les événements du scénario arrivés à échéance (datés de leur échéance, une seule fois par équipe). */
async function deliverEvents(team: TeamFull, now = new Date()) {
  if (team.sae.status === 'DRAFT') return;
  const due = team.sae.events.filter((e) => e.at <= now);
  if (!due.length) return;
  await prisma.saeMessage.createMany({
    data: due.map((e) => ({ teamId: team.id, author: 'CLIENT' as const, body: e.message, eventId: e.id, createdAt: e.at })),
    skipDuplicates: true,
  });
}

/** Réponse du client IA au dernier message des étudiants ; null si l'IA est indisponible ou si rien n'appelle de réponse. */
async function clientReply(team: TeamFull): Promise<{ ok: true } | { error: string }> {
  const now = new Date();
  const recent = await prisma.saeMessage.findMany({
    where: { teamId: team.id },
    orderBy: { createdAt: 'desc' },
    take: HISTORY,
    include: { user: { select: { firstName: true, lastName: true } } },
  });
  recent.reverse();
  const last = recent[recent.length - 1];
  if (!last || last.author === 'CLIENT') return { ok: true };
  const today = await prisma.saeMessage.count({ where: { teamId: team.id, author: 'CLIENT', eventId: null, createdAt: { gt: new Date(now.getTime() - 86_400_000) } } });
  if (today >= CLIENT_REPLIES_PER_DAY) return { error: `${team.sae.clientName} a déjà beaucoup répondu aujourd’hui : il reprendra demain.` };

  const system = clientSystemPrompt({ ...team.sae, memory: team.memory, now });
  const turns = toTurns(recent.map((m) => ({ author: m.author, body: m.body, name: m.user ? nameOf(m.user) : null })));
  const text = await generate(system, turns, 900, undefined, { timeoutMs: 45_000, retries: 1 });
  if (!text?.trim()) return { error: `${team.sae.clientName} ne répond pas pour l’instant (assistant IA indisponible). Réessaie dans un moment.` };
  await prisma.saeMessage.create({ data: { teamId: team.id, author: 'CLIENT', body: text.trim() } });
  return { ok: true };
}

/** Met à jour, en arrière-plan, ce que le client retient : décisions, exigences en cours, points ouverts. */
async function refreshMemory(team: TeamFull) {
  const messages = await prisma.saeMessage.findMany({
    where: { teamId: team.id },
    orderBy: { createdAt: 'desc' },
    take: 60,
    include: { user: { select: { firstName: true, lastName: true } } },
  });
  const transcript = messages
    .reverse()
    .map((m) => `${m.author === 'CLIENT' ? team.sae.clientName : m.author === 'TEACHER' ? 'Enseignant' : m.user ? nameOf(m.user) : 'Étudiant'} : ${m.body}`)
    .join('\n');
  const text = await generate(
    'Tu tiens les notes d’un client sur un projet confié à une équipe d’étudiants. Rédige en français, en 15 lignes au plus, une liste à puces : décisions prises, exigences actuelles, réponses déjà données, points encore ouverts. Garde ce qui figure dans les notes précédentes et reste vrai.',
    [{ role: 'user', content: `Notes précédentes :\n${team.memory || '(aucune)'}\n\nDerniers échanges :\n${transcript}` }],
    700,
    undefined,
    { timeoutMs: 45_000 },
  );
  if (text?.trim()) await prisma.saeTeam.update({ where: { id: team.id }, data: { memory: text.trim().slice(0, 4000) } });
}

const milestoneView = (m: { id: number; title: string; description: string; dueAt: Date }, now: Date) => ({
  id: m.id,
  title: m.title,
  description: m.description,
  dueAt: m.dueAt.toISOString(),
  passed: m.dueAt <= now,
});

// ───────────── Étudiant ─────────────

/** Mes SAE : les équipes dont je suis membre, sur des SAE publiées ou archivées. */
saeRouter.get('/sae/mine', auth, async (req, res) => {
  const now = new Date();
  const rows = await prisma.saeTeamMember.findMany({
    where: { userId: req.auth!.sub, team: { sae: { status: { not: 'DRAFT' } } } },
    include: {
      team: {
        include: {
          sae: { include: { milestones: { orderBy: { dueAt: 'asc' } }, events: { select: { at: true } } } },
          members: { include: { user: { select: { firstName: true, lastName: true } } } },
          messages: { orderBy: { createdAt: 'desc' }, take: 1, select: { createdAt: true, author: true } },
        },
      },
    },
  });
  const items = await Promise.all(
    rows.map(async ({ team, lastSeenAt }) => {
      const s = team.sae;
      const unread = await prisma.saeMessage.count({ where: { teamId: team.id, author: { not: 'STUDENT' }, createdAt: { gt: lastSeenAt, lte: now } } });
      // Les événements arrivés mais pas encore déposés dans la conversation comptent aussi.
      const pendingEvents = s.events.filter((e) => e.at > lastSeenAt && e.at <= now).length;
      const next = s.milestones.find((m) => m.dueAt > now);
      return {
        teamId: team.id,
        teamName: team.name,
        members: team.members.map((m) => nameOf(m.user)),
        sae: { id: s.id, title: s.title, clientName: s.clientName, startsAt: s.startsAt.toISOString(), endsAt: s.endsAt.toISOString(), phase: saePhase(s, now), archived: s.status === 'ARCHIVED' },
        nextMilestone: next ? { title: next.title, dueAt: next.dueAt.toISOString() } : null,
        milestones: s.milestones.map((m) => ({ title: m.title, dueAt: m.dueAt.toISOString() })),
        unread: Math.max(unread, pendingEvents),
      };
    }),
  );
  res.json({ items: items.sort((a, b) => Number(a.sae.archived) - Number(b.sae.archived) || b.sae.startsAt.localeCompare(a.sae.startsAt)) });
});

/** Une équipe : sujet, jalons, membres, conversation avec le client (et, pour l'enseignant, mémoire du client et notes). */
saeRouter.get('/sae/teams/:id', auth, async (req, res) => {
  const found = await teamFor(req);
  if (!found) {
    res.status(404).json({ error: 'Équipe introuvable.' });
    return;
  }
  const { team, manager } = found;
  const now = new Date();
  await deliverEvents(team, now);
  const messages = await prisma.saeMessage.findMany({
    where: { teamId: team.id },
    orderBy: { createdAt: 'asc' },
    include: { user: { select: { firstName: true, lastName: true } }, event: { select: { kind: true, title: true } } },
  });
  let lastSeen: Date | null = null;
  if (!manager) {
    const me = team.members.find((m) => m.userId === req.auth!.sub)!;
    lastSeen = me.lastSeenAt;
    await prisma.saeTeamMember.update({ where: { teamId_userId: { teamId: team.id, userId: req.auth!.sub } }, data: { lastSeenAt: now } });
  }
  const s = team.sae;
  const phase = saePhase(s, now);
  const rubric = (s.rubric as { label: string; points: number }[]) ?? [];
  const grades = (team.grades as Record<string, number> | null) ?? null;
  const total = gradeTotal(rubric, grades);
  // Les étudiants voient leur note une fois la SAE terminée et la grille entièrement remplie.
  const showGrades = manager || (phase === 'ended' && total.complete);
  // Un message d'étudiant attend une réponse s'il n'y a pas eu de message du client depuis (une intervention de l'enseignant n'y répond pas).
  const lastClient = messages.map((m) => m.author).lastIndexOf('CLIENT');
  const awaiting = messages.slice(lastClient + 1).some((m) => m.author === 'STUDENT');

  res.json({
    manager,
    team: {
      id: team.id,
      name: team.name,
      group: team.group?.name ?? null,
      members: team.members.map((m) => ({ id: m.user.id, name: `${m.user.firstName} ${m.user.lastName}`, avatarUrl: m.user.avatarUrl })),
      memory: manager ? team.memory : undefined,
    },
    sae: {
      id: s.id,
      title: s.title,
      brief: s.brief,
      clientName: s.clientName,
      startsAt: s.startsAt.toISOString(),
      endsAt: s.endsAt.toISOString(),
      phase,
      status: s.status,
      milestones: s.milestones.map((m) => milestoneView(m, now)),
      rubric,
      // Le scénario reste secret pour les étudiants.
      events: manager ? s.events.map((e) => ({ id: e.id, at: e.at.toISOString(), kind: e.kind, title: e.title, arrived: e.at <= now })) : undefined,
    },
    grades: showGrades ? { values: grades ?? {}, comment: team.gradeComment, ...total } : null,
    messages: messages.map((m) => ({
      id: m.id,
      author: m.author,
      name: m.author === 'CLIENT' ? s.clientName : m.user ? `${m.user.firstName} ${m.user.lastName}` : 'Étudiant',
      mine: m.userId === req.auth!.sub,
      body: m.body,
      event: m.event,
      isNew: lastSeen !== null && m.createdAt > lastSeen && m.userId !== req.auth!.sub,
      createdAt: m.createdAt.toISOString(),
    })),
    canWrite: phase === 'running' && s.status === 'PUBLISHED',
    awaitingReply: awaiting && phase === 'running',
  });
});

/** Écrire dans la conversation. Un étudiant reçoit la réponse du client IA ; un enseignant intervient sans réponse du client. */
saeRouter.post('/sae/teams/:id/messages', auth, async (req, res) => {
  const found = await teamFor(req);
  if (!found) {
    res.status(404).json({ error: 'Équipe introuvable.' });
    return;
  }
  const { team, manager } = found;
  const now = new Date();
  if (saePhase(team.sae, now) !== 'running' || team.sae.status !== 'PUBLISHED') {
    res.status(409).json({ error: now < team.sae.startsAt ? 'La SAE n’a pas encore commencé.' : 'La SAE est terminée : la conversation est en lecture seule.' });
    return;
  }
  const body = String(req.body?.body ?? '').trim();
  if (body.length < 1 || body.length > 4000) {
    res.status(400).json({ error: 'Ton message doit faire entre 1 et 4 000 caractères.' });
    return;
  }
  if (!manager && !underLimit(messageLog, team.id, MESSAGES_PER_HOUR)) {
    res.status(429).json({ error: `Votre équipe a envoyé ${MESSAGES_PER_HOUR} messages cette heure-ci : laissez souffler le client.` });
    return;
  }
  await deliverEvents(team, now);
  await prisma.saeMessage.create({ data: { teamId: team.id, author: manager ? 'TEACHER' : 'STUDENT', userId: req.auth!.sub, body } });
  if (manager) {
    res.status(201).json({ ok: true });
    return;
  }
  await prisma.saeTeam.update({ where: { id: team.id }, data: { lastActivityAt: now } });
  const reply = await clientReply(team);
  const studentCount = await prisma.saeMessage.count({ where: { teamId: team.id, author: 'STUDENT' } });
  if ('ok' in reply && studentCount % MEMORY_EVERY === 0) void refreshMemory(team).catch(() => undefined);
  res.status(201).json('error' in reply ? { ok: true, notice: reply.error } : { ok: true });
});

/** Relancer le client quand sa réponse n'est pas venue (IA indisponible un moment). */
saeRouter.post('/sae/teams/:id/reply', auth, async (req, res) => {
  const found = await teamFor(req);
  if (!found || saePhase(found.team.sae, new Date()) !== 'running') {
    res.status(404).json({ error: 'Équipe introuvable.' });
    return;
  }
  const reply = await clientReply(found.team);
  res.status('error' in reply ? 503 : 200).json('error' in reply ? { error: reply.error } : { ok: true });
});

/** Noter une équipe sur la grille (enseignant). */
saeRouter.patch('/sae/teams/:id/grades', staff, async (req, res) => {
  const found = await teamFor(req);
  if (!found) {
    res.status(404).json({ error: 'Équipe introuvable.' });
    return;
  }
  const rubric = (found.team.sae.rubric as { label: string; points: number }[]) ?? [];
  const raw = (req.body?.grades ?? {}) as Record<string, unknown>;
  const grades: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw)) {
    const i = Number(k);
    const n = Number(v);
    if (v === '' || v === null || !Number.isInteger(i) || !rubric[i] || !Number.isFinite(n)) continue;
    if (n < 0 || n > rubric[i].points) {
      res.status(400).json({ error: `« ${rubric[i].label} » est noté sur ${rubric[i].points}.` });
      return;
    }
    grades[i] = n;
  }
  await prisma.saeTeam.update({ where: { id: found.team.id }, data: { grades, gradeComment: String(req.body?.comment ?? '').slice(0, 4000) } });
  res.json({ ok: true, ...gradeTotal(rubric, grades) });
});

// ───────────── Enseignant : SAE ─────────────

/** Mes SAE et les promos / groupes que je peux viser. */
saeRouter.get('/sae/manage', staff, async (req, res) => {
  const now = new Date();
  const promos = await managedPromos(req.auth!);
  const [saes, groups] = await Promise.all([
    prisma.sae.findMany({
      where: { OR: [{ authorId: req.auth!.sub }, { promo: { in: [...promos] } }] },
      orderBy: [{ startsAt: 'desc' }],
      include: { _count: { select: { teams: true } }, groups: { select: { name: true } }, author: { select: { firstName: true, lastName: true } } },
    }),
    prisma.group.findMany({ where: { promo: { in: [...promos] } }, orderBy: { name: 'asc' }, include: { _count: { select: { members: { where: { role: 'STUDENT' } } } } } }),
  ]);
  res.json({
    items: saes.map((s) => ({
      id: s.id,
      title: s.title,
      promo: s.promo,
      groups: s.groups.map((g) => g.name),
      author: `${s.author.firstName} ${s.author.lastName}`,
      status: s.status,
      phase: saePhase(s, now),
      startsAt: s.startsAt.toISOString(),
      endsAt: s.endsAt.toISOString(),
      teamCount: s._count.teams,
    })),
    promos: [...promos].sort().map((p) => ({ promo: p, groups: groups.filter((g) => g.promo === p).map((g) => ({ id: g.id, name: g.name, students: g._count.members })) })),
  });
});

async function checkTarget(a: AuthPayload, data: SaeInput): Promise<string | null> {
  if (!(await managedPromos(a)).has(data.promo)) return 'Tu n’as pas de groupe dans cette promo.';
  const n = await prisma.group.count({ where: { id: { in: data.groupIds }, promo: data.promo } });
  return n === data.groupIds.length ? null : 'Un des groupes choisis n’appartient pas à la promo.';
}

const saeFields = (d: SaeInput) => ({
  title: d.title,
  brief: d.brief,
  clientBrief: d.clientBrief,
  clientName: d.clientName,
  promo: d.promo,
  startsAt: d.startsAt,
  endsAt: d.endsAt,
  teamSize: d.teamSize,
  rubric: d.rubric,
});

saeRouter.post('/sae/manage', staff, async (req, res) => {
  const parsed = parseSae(req.body ?? {});
  if ('error' in parsed) {
    res.status(400).json({ error: parsed.error });
    return;
  }
  const d = parsed.data;
  const bad = await checkTarget(req.auth!, d);
  if (bad) {
    res.status(403).json({ error: bad });
    return;
  }
  const sae = await prisma.sae.create({
    data: {
      ...saeFields(d),
      authorId: req.auth!.sub,
      groups: { connect: d.groupIds.map((id) => ({ id })) },
      milestones: { create: d.milestones.map(({ id: _id, ...m }) => m) },
      events: { create: d.events.map(({ id: _id, ...e }) => e) },
    },
  });
  res.status(201).json({ id: sae.id });
});

async function managedSae(req: Request, res: Response) {
  const id = ID(req.params.id);
  const sae = id ? await prisma.sae.findUnique({ where: { id }, include: { groups: { select: { id: true, name: true } } } }) : null;
  if (!sae || !(await canManage(req.auth!, sae))) {
    res.status(404).json({ error: 'SAE introuvable.' });
    return null;
  }
  return sae;
}

/** Une SAE pour l'enseignant : tout son contenu (édition) et le suivi des équipes, avec alertes. */
saeRouter.get('/sae/manage/:id', staff, async (req, res) => {
  const sae = await managedSae(req, res);
  if (!sae) return;
  const now = new Date();
  const full = await prisma.sae.findUnique({
    where: { id: sae.id },
    include: {
      milestones: { orderBy: { dueAt: 'asc' } },
      events: { orderBy: { at: 'asc' } },
      teams: {
        orderBy: { id: 'asc' },
        include: {
          group: { select: { name: true } },
          members: { include: { user: { select: { id: true, firstName: true, lastName: true } } } },
          _count: { select: { messages: { where: { author: 'STUDENT' } } } },
        },
      },
    },
  });
  if (!full) return;
  const phase = saePhase(full, now);
  const lastStudent = await prisma.saeMessage.groupBy({ by: ['teamId'], where: { team: { saeId: sae.id }, author: 'STUDENT' }, _max: { createdAt: true } });
  const lastOf = new Map(lastStudent.map((r) => [r.teamId, r._max.createdAt]));
  const commitStats = await prisma.saeCommit.groupBy({ by: ['teamId'], where: { team: { saeId: sae.id } }, _count: { _all: true }, _max: { committedAt: true } });
  const commitsOf = new Map(commitStats.map((r) => [r.teamId, { count: r._count._all, last: r._max.committedAt }]));
  const hosting = hostingConfig(process.env);
  const online = new Set((await prisma.saeDeploy.findMany({ where: { team: { saeId: sae.id }, kind: { not: null } }, select: { teamId: true }, distinct: ['teamId'] })).map((d) => d.teamId));
  const rubric = (full.rubric as { label: string; points: number }[]) ?? [];
  const assigned = new Set(full.teams.flatMap((t) => t.members.map((m) => m.userId)));
  const students = await prisma.user.findMany({
    where: { role: 'STUDENT', groupId: { in: sae.groups.map((g) => g.id) } },
    orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    select: { id: true, firstName: true, lastName: true, group: { select: { name: true } } },
  });

  res.json({
    sae: {
      id: full.id,
      title: full.title,
      brief: full.brief,
      clientBrief: full.clientBrief,
      clientName: full.clientName,
      promo: full.promo,
      groupIds: sae.groups.map((g) => g.id),
      groups: sae.groups.map((g) => g.name),
      status: full.status,
      phase,
      startsAt: full.startsAt.toISOString(),
      endsAt: full.endsAt.toISOString(),
      teamSize: full.teamSize,
      rubric,
      milestones: full.milestones.map((m) => ({ id: m.id, title: m.title, description: m.description, dueAt: m.dueAt.toISOString() })),
      events: full.events.map((e) => ({ id: e.id, at: e.at.toISOString(), kind: e.kind, title: e.title, message: e.message, clientNote: e.clientNote, arrived: e.at <= now })),
    },
    teams: full.teams.map((t) => {
      const last = lastOf.get(t.id) ?? null;
      return {
        id: t.id,
        name: t.name,
        group: t.group?.name ?? null,
        members: t.members.map((m) => ({ id: m.user.id, name: `${m.user.firstName} ${m.user.lastName}` })),
        studentMessages: t._count.messages,
        lastStudentAt: last?.toISOString() ?? null,
        grade: gradeTotal(rubric, (t.grades as Record<string, number> | null) ?? null),
        commits: commitsOf.get(t.id)?.count ?? 0,
        lastCommitAt: commitsOf.get(t.id)?.last?.toISOString() ?? null,
        siteUrl: hosting && online.has(t.id) ? siteUrl(hosting.publicUrl, t.id) : null,
        alerts: teamAlerts({ phase, startsAt: full.startsAt, lastStudentAt: last, memberCount: t.members.length, commits: commitsOf.get(t.id)?.count ?? 0 }, now),
      };
    }),
    unassigned: students.filter((s) => !assigned.has(s.id)).map((s) => ({ id: s.id, name: `${s.firstName} ${s.lastName}`, group: s.group?.name ?? null })),
  });
});

/** Modifier une SAE. Jalons et événements : ceux qui ont un id sont mis à jour, les autres créés, les absents supprimés. */
saeRouter.put('/sae/manage/:id', staff, async (req, res) => {
  const sae = await managedSae(req, res);
  if (!sae) return;
  const parsed = parseSae(req.body ?? {});
  if ('error' in parsed) {
    res.status(400).json({ error: parsed.error });
    return;
  }
  const d = parsed.data;
  const bad = await checkTarget(req.auth!, d);
  if (bad) {
    res.status(403).json({ error: bad });
    return;
  }
  const keepM = d.milestones.filter((m) => m.id).map((m) => m.id!);
  const keepE = d.events.filter((e) => e.id).map((e) => e.id!);
  await prisma.$transaction([
    prisma.sae.update({ where: { id: sae.id }, data: { ...saeFields(d), groups: { set: d.groupIds.map((id) => ({ id })) } } }),
    prisma.saeMilestone.deleteMany({ where: { saeId: sae.id, id: { notIn: keepM } } }),
    prisma.saeEvent.deleteMany({ where: { saeId: sae.id, id: { notIn: keepE } } }),
    ...d.milestones.map(({ id, ...m }) =>
      id ? prisma.saeMilestone.updateMany({ where: { id, saeId: sae.id }, data: m }) : prisma.saeMilestone.create({ data: { ...m, saeId: sae.id } }),
    ),
    ...d.events.map(({ id, ...e }) => (id ? prisma.saeEvent.updateMany({ where: { id, saeId: sae.id }, data: e }) : prisma.saeEvent.create({ data: { ...e, saeId: sae.id } }))),
  ]);
  res.json({ ok: true });
});

/** Publier (les étudiants voient la SAE), repasser en préparation, ou archiver. */
saeRouter.post('/sae/manage/:id/status', staff, async (req, res) => {
  const sae = await managedSae(req, res);
  if (!sae) return;
  const status = req.body?.status;
  if (!['DRAFT', 'PUBLISHED', 'ARCHIVED'].includes(status)) {
    res.status(400).json({ error: 'Statut inconnu.' });
    return;
  }
  if (status === 'PUBLISHED' && !(await prisma.saeTeamMember.count({ where: { team: { saeId: sae.id } } }))) {
    res.status(409).json({ error: 'Forme d’abord les équipes : personne ne verrait la SAE.' });
    return;
  }
  await prisma.sae.update({ where: { id: sae.id }, data: { status } });
  res.json({ ok: true, status });
});

saeRouter.delete('/sae/manage/:id', staff, async (req, res) => {
  const sae = await managedSae(req, res);
  if (!sae) return;
  if (await prisma.saeMessage.count({ where: { team: { saeId: sae.id }, author: 'STUDENT' } })) {
    res.status(409).json({ error: 'Des équipes ont déjà échangé avec le client : archive la SAE plutôt que de la supprimer.' });
    return;
  }
  const teams = await prisma.saeTeam.findMany({ where: { saeId: sae.id }, select: { id: true } });
  await prisma.sae.delete({ where: { id: sae.id } });
  const { removeRepo } = await import('./saeGit.js');
  await Promise.all(teams.map((t) => removeRepo(t.id)));
  res.status(204).end();
});

// ───────────── Enseignant : équipes ─────────────

/** Former les équipes automatiquement, groupe par groupe (remplace les équipes existantes tant qu'aucune n'a écrit). */
saeRouter.post('/sae/manage/:id/teams', staff, async (req, res) => {
  const sae = await managedSae(req, res);
  if (!sae) return;
  const started = (await prisma.saeMessage.count({ where: { team: { saeId: sae.id }, author: 'STUDENT' } })) + (await prisma.saeCommit.count({ where: { team: { saeId: sae.id } } }));
  if (started) {
    res.status(409).json({ error: 'Les équipes ont déjà commencé à travailler : déplace les étudiants un par un.' });
    return;
  }
  const oldTeams = await prisma.saeTeam.findMany({ where: { saeId: sae.id }, select: { id: true } });
  const size = Math.min(8, Math.max(1, Number(req.body?.size) || sae.teamSize));
  const groups = await prisma.group.findMany({
    where: { id: { in: sae.groups.map((g) => g.id) } },
    orderBy: { name: 'asc' },
    include: { members: { where: { role: 'STUDENT' }, select: { id: true, firstName: true, lastName: true } } },
  });
  let n = 0;
  await prisma.$transaction(async (tx) => {
    await tx.saeTeam.deleteMany({ where: { saeId: sae.id } });
    for (const g of groups) {
      for (const ids of splitTeams(g.members, size)) {
        n++;
        await tx.saeTeam.create({ data: { saeId: sae.id, name: `Équipe ${n}`, groupId: g.id, members: { create: ids.map((userId) => ({ userId, lastSeenAt: NEVER })) } } });
      }
    }
  });
  await prisma.sae.update({ where: { id: sae.id }, data: { teamSize: size } });
  const { removeRepo } = await import('./saeGit.js');
  await Promise.all(oldTeams.map((t) => removeRepo(t.id)));
  res.json({ ok: true, teams: n });
});

/** Ajouter une équipe vide. */
saeRouter.post('/sae/manage/:id/teams/new', staff, async (req, res) => {
  const sae = await managedSae(req, res);
  if (!sae) return;
  const names = new Set((await prisma.saeTeam.findMany({ where: { saeId: sae.id }, select: { name: true } })).map((t) => t.name));
  let i = names.size + 1;
  while (names.has(`Équipe ${i}`)) i++;
  const t = await prisma.saeTeam.create({ data: { saeId: sae.id, name: `Équipe ${i}` } });
  res.status(201).json({ id: t.id });
});

/** Déplacer un étudiant vers une équipe (ou le retirer avec teamId null). */
saeRouter.post('/sae/manage/:id/teams/move', staff, async (req, res) => {
  const sae = await managedSae(req, res);
  if (!sae) return;
  const userId = ID(req.body?.userId);
  const teamId = req.body?.teamId === null ? null : ID(req.body?.teamId);
  const student = userId ? await prisma.user.findFirst({ where: { id: userId, role: 'STUDENT', groupId: { in: sae.groups.map((g) => g.id) } } }) : null;
  if (!student) {
    res.status(400).json({ error: 'Cet étudiant n’est pas dans les groupes de la SAE.' });
    return;
  }
  if (teamId !== null && !(await prisma.saeTeam.findFirst({ where: { id: teamId, saeId: sae.id } }))) {
    res.status(400).json({ error: 'Équipe inconnue.' });
    return;
  }
  await prisma.$transaction([
    prisma.saeTeamMember.deleteMany({ where: { userId: student.id, team: { saeId: sae.id } } }),
    ...(teamId ? [prisma.saeTeamMember.create({ data: { teamId, userId: student.id, lastSeenAt: NEVER } })] : []),
  ]);
  res.json({ ok: true });
});

/** Supprimer une équipe vide ou qui n'a encore rien écrit. */
saeRouter.delete('/sae/manage/:id/teams/:teamId', staff, async (req, res) => {
  const sae = await managedSae(req, res);
  if (!sae) return;
  const teamId = ID(req.params.teamId);
  const team = teamId ? await prisma.saeTeam.findFirst({ where: { id: teamId, saeId: sae.id }, include: { _count: { select: { messages: { where: { author: 'STUDENT' } } } } } }) : null;
  if (!team) {
    res.status(404).json({ error: 'Équipe introuvable.' });
    return;
  }
  if (team._count.messages) {
    res.status(409).json({ error: 'Cette équipe a déjà échangé avec le client.' });
    return;
  }
  await prisma.saeTeam.delete({ where: { id: team.id } });
  const { removeRepo } = await import('./saeGit.js');
  await removeRepo(team.id);
  res.status(204).end();
});

// ───────────── Notifications ─────────────

/** Nouveaux messages du client (réponses ou événements du scénario) dans les équipes de l'étudiant. */
export async function saeNotifications(userId: number) {
  const now = new Date();
  const rows = await prisma.saeTeamMember.findMany({
    where: { userId, team: { sae: { status: 'PUBLISHED' } } },
    include: { team: { include: { sae: { select: { title: true, clientName: true, events: { select: { at: true } } } } } } },
  });
  const out = [];
  for (const r of rows) {
    const msgs = await prisma.saeMessage.count({ where: { teamId: r.teamId, author: { not: 'STUDENT' }, eventId: null, createdAt: { gt: r.lastSeenAt } } });
    const events = r.team.sae.events.filter((e) => e.at > r.lastSeenAt && e.at <= now).length;
    const n = msgs + events;
    if (!n) continue;
    out.push({
      id: `sae-${r.teamId}`,
      kind: 'sae' as const,
      text: `${r.team.sae.clientName} : ${n > 1 ? `${n} nouveaux messages` : '1 nouveau message'} (SAE « ${r.team.sae.title} »)`,
      to: `/sae/equipe/${r.teamId}`,
      at: now.toISOString(),
      urgent: events > 0,
    });
  }
  return out;
}
