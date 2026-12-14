// Examens prévus (calendrier) : un étudiant propose un examen pour sa promo ou son groupe, un enseignant de la promo le
// valide ou le refuse ; un enseignant peut aussi en ajouter, modifier ou supprimer directement. Règles : plannedExamLogic.ts.
import type { Request, Response } from 'express';
import { Router } from 'express';
import { requireAuth, type AuthPayload } from './auth.js';
import { prisma } from './db.js';
import { subjectLabel } from './format.js';
import { canManage, isUpcoming, kindLabel, MAX_PENDING, parsePlannedExam, visibleToStudent, type PlannedExamKind } from './plannedExamLogic.js';

export const plannedExamsRouter = Router();

const ID = (v: unknown) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};

const include = {
  group: { select: { name: true } },
  proposedBy: { select: { firstName: true, lastName: true, role: true } },
  reviewedBy: { select: { firstName: true, lastName: true } },
} as const;

type Row = Awaited<ReturnType<typeof prisma.plannedExam.findFirstOrThrow<{ include: typeof include }>>>;

const fullName = (u: { firstName: string; lastName: string } | null) => (u ? `${u.firstName} ${u.lastName}` : null);

function serialize(r: Row) {
  return {
    id: r.id,
    title: r.title,
    subject: r.subject,
    subjectLabel: subjectLabel[r.subject],
    kind: r.kind,
    kindLabel: kindLabel[r.kind as PlannedExamKind],
    startsAt: r.startsAt.toISOString(),
    durationMin: r.durationMin,
    room: r.room,
    program: r.program,
    promo: r.promo,
    groupId: r.groupId,
    groupName: r.group?.name ?? null,
    status: r.status,
    rejectReason: r.rejectReason,
    // Une proposition d'étudiant est signalée comme telle ; le nom n'est montré qu'aux enseignants (voir /manage).
    proposedByStudent: r.proposedBy?.role === 'STUDENT',
    proposedBy: fullName(r.proposedBy),
    reviewedBy: fullName(r.reviewedBy),
  };
}

/** Pour un étudiant : on ne lui montre pas le nom de l'auteur d'une proposition (il ne voit que les siennes et les examens validés). */
const forStudent = (r: Row) => ({ ...serialize(r), proposedBy: null, reviewedBy: null });

/** Examens « pas encore terminés » : ceux qui ont commencé il y a moins de 10 h peuvent encore être en cours. */
const notOverWhere = (now: Date) => ({ startsAt: { gt: new Date(now.getTime() - 10 * 3600_000) } });

// ───────────── Étudiant ─────────────

const student = requireAuth('STUDENT');

async function studentOf(req: Request) {
  const me = await prisma.user.findUnique({ where: { id: req.auth!.sub }, select: { groupId: true, group: { select: { id: true, name: true, promo: true } } } });
  return { promo: me?.group?.promo ?? null, groupId: me?.groupId ?? null, groupName: me?.group?.name ?? null };
}

/** Calendrier de l'étudiant : examens validés de sa promo et de son groupe, et ses propositions. */
plannedExamsRouter.get('/planned-exams', student, async (req, res) => {
  const now = new Date();
  const me = await studentOf(req);
  const [rows, mine] = await Promise.all([
    me.promo
      ? prisma.plannedExam.findMany({ where: { promo: me.promo, status: 'APPROVED', ...notOverWhere(now) }, include, orderBy: { startsAt: 'asc' } })
      : Promise.resolve([]),
    prisma.plannedExam.findMany({
      where: { proposedById: req.auth!.sub, status: { not: 'APPROVED' }, ...notOverWhere(now) },
      include,
      orderBy: { startsAt: 'asc' },
    }),
  ]);
  res.json({
    me,
    items: rows.filter((r) => visibleToStudent(r, me) && isUpcoming(r, now)).map(forStudent),
    mine: mine.filter((r) => isUpcoming(r, now)).map(forStudent),
  });
});

/** Proposer un examen : il attend la validation d'un enseignant de la promo. */
plannedExamsRouter.post('/planned-exams', student, async (req, res) => {
  const me = await studentOf(req);
  if (!me.promo || !me.groupId) {
    res.status(400).json({ error: 'Tu n’es inscrit dans aucun groupe : impossible de proposer un examen.' });
    return;
  }
  const parsed = parsePlannedExam(req.body ?? {}, new Date());
  if ('error' in parsed) {
    res.status(400).json({ error: parsed.error });
    return;
  }
  const pending = await prisma.plannedExam.count({ where: { proposedById: req.auth!.sub, status: 'PENDING' } });
  if (pending >= MAX_PENDING) {
    res.status(429).json({ error: `Tu as déjà ${MAX_PENDING} propositions en attente : attends qu’un enseignant les traite.` });
    return;
  }
  const row = await prisma.plannedExam.create({
    data: { ...parsed.data, promo: me.promo, groupId: req.body?.wholePromo ? null : me.groupId, status: 'PENDING', proposedById: req.auth!.sub },
    include,
  });
  res.status(201).json(forStudent(row));
});

// ───────────── Enseignant, administrateur ─────────────

const staff = requireAuth('TEACHER', 'ADMIN');

/** Promos gérées : celles où l'enseignant a un groupe ; toutes pour l'administrateur. */
async function managerOf(auth: AuthPayload) {
  const groups = await prisma.group.findMany({
    where: auth.role === 'ADMIN' ? {} : { teacherId: auth.sub },
    select: { promo: true },
    distinct: ['promo'],
  });
  return { role: auth.role, promos: new Set(groups.map((g) => g.promo)) };
}

/** Le groupe choisi existe et appartient à la promo (null : toute la promo). */
async function checkGroup(promo: string, raw: unknown): Promise<{ groupId: number | null } | { error: string }> {
  if (raw === null || raw === undefined || raw === '') return { groupId: null };
  const id = ID(raw);
  const g = id ? await prisma.group.findUnique({ where: { id }, select: { promo: true } }) : null;
  if (!g || g.promo !== promo) return { error: 'Ce groupe n’appartient pas à la promo choisie.' };
  return { groupId: id };
}

/** Propositions à valider et examens à venir des promos de l'enseignant, avec les promos et groupes qu'il peut viser. */
plannedExamsRouter.get('/planned-exams/manage', staff, async (req, res) => {
  const now = new Date();
  const who = await managerOf(req.auth!);
  const promos = [...who.promos].sort();
  const [rows, groups] = await Promise.all([
    prisma.plannedExam.findMany({ where: { promo: { in: promos }, status: { in: ['PENDING', 'APPROVED'] }, ...notOverWhere(now) }, include, orderBy: { startsAt: 'asc' } }),
    prisma.group.findMany({ where: { promo: { in: promos } }, select: { id: true, name: true, promo: true }, orderBy: { name: 'asc' } }),
  ]);
  const live = rows.filter((r) => isUpcoming(r, now));
  res.json({
    targets: promos.map((p) => ({ promo: p, groups: groups.filter((g) => g.promo === p).map((g) => ({ id: g.id, name: g.name })) })),
    pending: live.filter((r) => r.status === 'PENDING').map(serialize),
    upcoming: live.filter((r) => r.status === 'APPROVED').map(serialize),
  });
});

/** Ajouter un examen directement : il est validé tout de suite. */
plannedExamsRouter.post('/planned-exams/manage', staff, async (req, res) => {
  const who = await managerOf(req.auth!);
  const promo = String(req.body?.promo ?? '');
  if (!canManage(who, promo)) {
    res.status(403).json({ error: 'Tu n’as pas de groupe dans cette promo.' });
    return;
  }
  const parsed = parsePlannedExam(req.body ?? {}, new Date());
  if ('error' in parsed) {
    res.status(400).json({ error: parsed.error });
    return;
  }
  const group = await checkGroup(promo, req.body?.groupId);
  if ('error' in group) {
    res.status(400).json({ error: group.error });
    return;
  }
  const row = await prisma.plannedExam.create({
    data: { ...parsed.data, promo, groupId: group.groupId, status: 'APPROVED', proposedById: req.auth!.sub, reviewedById: req.auth!.sub },
    include,
  });
  res.status(201).json(serialize(row));
});

/**
 * Modifier un examen (formulaire complet) et/ou le valider ou le refuser.
 * Corps : les champs du formulaire, `promo` et `groupId` (facultatifs), `action` : 'approve' | 'reject', `reason`.
 */
plannedExamsRouter.patch('/planned-exams/:id', staff, async (req, res) => {
  const id = ID(req.params.id);
  const row = id ? await prisma.plannedExam.findUnique({ where: { id } }) : null;
  const who = await managerOf(req.auth!);
  if (!row || !canManage(who, row.promo)) {
    res.status(404).json({ error: 'Examen introuvable.' });
    return;
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  const action = body.action;
  if (action !== undefined && action !== 'approve' && action !== 'reject') {
    res.status(400).json({ error: 'Action inconnue.' });
    return;
  }

  const data: Record<string, unknown> = {};
  if (action === 'reject') {
    data.status = 'REJECTED';
    data.rejectReason = String(body.reason ?? '').trim().slice(0, 200);
    data.reviewedById = req.auth!.sub;
  } else {
    // Valider ou modifier : le formulaire, complété par les valeurs actuelles, doit être valable.
    const parsed = parsePlannedExam({ ...row, startsAt: row.startsAt.toISOString(), ...body }, new Date());
    if ('error' in parsed) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    const promo = body.promo === undefined ? row.promo : String(body.promo);
    if (!canManage(who, promo)) {
      res.status(403).json({ error: 'Tu n’as pas de groupe dans cette promo.' });
      return;
    }
    const group = await checkGroup(promo, body.groupId === undefined ? row.groupId : body.groupId);
    if ('error' in group) {
      res.status(400).json({ error: group.error });
      return;
    }
    Object.assign(data, parsed.data, { promo, groupId: group.groupId });
    if (action === 'approve') {
      data.status = 'APPROVED';
      data.rejectReason = '';
      data.reviewedById = req.auth!.sub;
    }
  }
  const updated = await prisma.plannedExam.update({ where: { id: row.id }, data, include });
  res.json(serialize(updated));
});

/** Supprimer : l'enseignant de la promo, ou l'étudiant pour sa propre proposition non validée. */
plannedExamsRouter.delete('/planned-exams/:id', requireAuth(), async (req: Request, res: Response) => {
  const id = ID(req.params.id);
  const row = id ? await prisma.plannedExam.findUnique({ where: { id } }) : null;
  const auth = req.auth!;
  const allowed =
    row &&
    (auth.role === 'STUDENT' ? row.proposedById === auth.sub && row.status !== 'APPROVED' : canManage(await managerOf(auth), row.promo));
  if (!row || !allowed) {
    res.status(404).json({ error: 'Examen introuvable.' });
    return;
  }
  await prisma.plannedExam.delete({ where: { id: row.id } });
  res.status(204).end();
});
