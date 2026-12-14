// Forum : sujets, réponses, votes, réponse acceptée, suivi, signalements et modération. Règles : forumLogic.ts.
import type { Request, Response } from 'express';
import { Router } from 'express';
import { requireAuth } from './auth.js';
import { prisma } from './db.js';
import { subjectLabel } from './format.js';
import {
  authorView,
  canAccept,
  canDeleteThread,
  canEdit,
  excerpt,
  isStaff,
  parsePost,
  parseThread,
  POSTS_PER_HOUR,
  sortPosts,
  THREADS_PER_HOUR,
  underLimit,
  type Viewer,
} from './forumLogic.js';

export const forumRouter = Router();

const auth = requireAuth();
const staffOnly = requireAuth('TEACHER', 'ADMIN');
const PAGE_SIZE = 20;
const threadLog = new Map<number, number[]>();
const postLog = new Map<number, number[]>();

const ID = (v: unknown) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};
const viewerOf = (req: Request): Viewer => ({ id: req.auth!.sub, role: req.auth!.role });
const authorSelect = { id: true, firstName: true, lastName: true, role: true, avatarUrl: true } as const;
const notFound = (res: Response) => res.status(404).json({ error: 'Sujet introuvable.' });

/** Sujet visible par ce lecteur (un sujet masqué n'est visible que des enseignants). */
async function visibleThread(id: number | null, v: Viewer) {
  if (!id) return null;
  const t = await prisma.forumThread.findUnique({ where: { id } });
  return t && (!t.hidden || isStaff(v)) ? t : null;
}

/** Recalcule le nombre de réponses visibles d'un sujet. */
const recount = async (threadId: number) =>
  prisma.forumThread.update({ where: { id: threadId }, data: { answerCount: await prisma.forumPost.count({ where: { threadId, hidden: false } }) } });

/** Suivre un sujet (sans changer la date de lecture s'il est déjà suivi). */
const follow = (userId: number, threadId: number) =>
  prisma.forumFollow.upsert({ where: { userId_threadId: { userId, threadId } }, update: {}, create: { userId, threadId } });

// ───────────── Liste des sujets ─────────────

/**
 * Sujets, du plus récemment actif au plus ancien (épinglés en tête), ou par votes.
 * Filtres : subject, filter (all | unanswered | unresolved | resolved | mine | following), q (titre ou texte), page.
 */
forumRouter.get('/forum/threads', auth, async (req, res) => {
  const v = viewerOf(req);
  const subject = String(req.query.subject ?? '');
  const filter = String(req.query.filter ?? 'all');
  const q = String(req.query.q ?? '').trim().slice(0, 100);
  const page = Math.max(1, Math.min(50, Number(req.query.page) || 1));

  const where: Record<string, unknown> = {
    ...(isStaff(v) ? {} : { hidden: false }),
    ...(subject in subjectLabel ? { subject } : subject === 'GENERAL' ? { subject: null } : {}),
    ...(q ? { OR: [{ title: { contains: q, mode: 'insensitive' } }, { body: { contains: q, mode: 'insensitive' } }] } : {}),
    ...(filter === 'unanswered' ? { answerCount: 0 } : {}),
    ...(filter === 'unresolved' ? { acceptedPostId: null } : {}),
    ...(filter === 'resolved' ? { acceptedPostId: { not: null } } : {}),
    ...(filter === 'mine' ? { authorId: v.id } : {}),
    ...(filter === 'following' ? { follows: { some: { userId: v.id } } } : {}),
  };
  const orderBy = req.query.sort === 'top' ? [{ pinned: 'desc' as const }, { score: 'desc' as const }, { lastActivityAt: 'desc' as const }] : [{ pinned: 'desc' as const }, { lastActivityAt: 'desc' as const }];

  const [total, rows] = await Promise.all([
    prisma.forumThread.count({ where }),
    prisma.forumThread.findMany({
      where,
      orderBy,
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: {
        author: { select: authorSelect },
        challenge: { select: { id: true, title: true } },
        votes: { where: { userId: v.id }, select: { id: true } },
        follows: { where: { userId: v.id }, select: { lastSeenAt: true } },
      },
    }),
  ]);

  res.json({
    total,
    page,
    pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    items: rows.map((t) => ({
      id: t.id,
      title: t.title,
      excerpt: excerpt(t.body),
      subject: t.subject,
      subjectLabel: t.subject ? subjectLabel[t.subject] : 'Général',
      challenge: t.challenge,
      author: authorView(t.author, t.anonymous, v),
      answerCount: t.answerCount,
      score: t.score,
      voted: t.votes.length > 0,
      resolved: t.acceptedPostId !== null,
      pinned: t.pinned,
      locked: t.locked,
      hidden: t.hidden,
      following: t.follows.length > 0,
      unread: t.follows.length > 0 && t.lastActivityAt > t.follows[0].lastSeenAt,
      createdAt: t.createdAt.toISOString(),
      lastActivityAt: t.lastActivityAt.toISOString(),
    })),
  });
});

// ───────────── Un sujet ─────────────

forumRouter.get('/forum/threads/:id', auth, async (req, res) => {
  const v = viewerOf(req);
  const id = ID(req.params.id);
  const t = id
    ? await prisma.forumThread.findUnique({
        where: { id },
        include: {
          author: { select: authorSelect },
          challenge: { select: { id: true, title: true } },
          votes: { where: { userId: v.id }, select: { id: true } },
          follows: { where: { userId: v.id }, select: { lastSeenAt: true } },
          posts: {
            where: isStaff(v) ? {} : { hidden: false },
            include: { author: { select: authorSelect }, votes: { where: { userId: v.id }, select: { id: true } } },
          },
        },
      })
    : null;
  if (!t || (t.hidden && !isStaff(v))) {
    notFound(res);
    return;
  }
  // Lu : les nouvelles réponses ne sont plus signalées.
  if (t.follows.length) await prisma.forumFollow.update({ where: { userId_threadId: { userId: v.id, threadId: t.id } }, data: { lastSeenAt: new Date() } });

  const reports = isStaff(v) ? await prisma.forumReport.count({ where: { resolvedAt: null, OR: [{ threadId: t.id }, { post: { threadId: t.id } }] } }) : 0;
  const lastSeen = t.follows[0]?.lastSeenAt ?? null;

  res.json({
    id: t.id,
    title: t.title,
    body: t.body,
    subject: t.subject,
    subjectLabel: t.subject ? subjectLabel[t.subject] : 'Général',
    challenge: t.challenge,
    author: authorView(t.author, t.anonymous, v),
    score: t.score,
    voted: t.votes.length > 0,
    resolved: t.acceptedPostId !== null,
    acceptedPostId: t.acceptedPostId,
    pinned: t.pinned,
    locked: t.locked,
    hidden: t.hidden,
    following: t.follows.length > 0,
    createdAt: t.createdAt.toISOString(),
    editedAt: t.editedAt?.toISOString() ?? null,
    openReports: reports,
    can: {
      edit: canEdit(v, t.authorId),
      delete: canDeleteThread(v, t),
      accept: canAccept(v, t),
      moderate: isStaff(v),
      answer: !t.locked || isStaff(v),
    },
    posts: sortPosts(t.posts, t.acceptedPostId).map((p) => ({
      id: p.id,
      body: p.body,
      author: authorView(p.author, p.anonymous, v),
      score: p.score,
      voted: p.votes.length > 0,
      accepted: p.id === t.acceptedPostId,
      hidden: p.hidden,
      isNew: lastSeen !== null && p.createdAt > lastSeen && p.authorId !== v.id,
      createdAt: p.createdAt.toISOString(),
      editedAt: p.editedAt?.toISOString() ?? null,
      can: { edit: canEdit(v, p.authorId) },
    })),
  });
});

forumRouter.post('/forum/threads', auth, async (req, res) => {
  const v = viewerOf(req);
  const parsed = parseThread(req.body ?? {});
  if ('error' in parsed) {
    res.status(400).json({ error: parsed.error });
    return;
  }
  const { challengeId, ...data } = parsed.data;
  if (challengeId && !(await prisma.challenge.findFirst({ where: { id: challengeId, status: 'PUBLISHED' }, select: { id: true } }))) {
    res.status(400).json({ error: 'Défi inconnu.' });
    return;
  }
  if (!underLimit(threadLog, v.id, THREADS_PER_HOUR)) {
    res.status(429).json({ error: `Tu as déjà ouvert ${THREADS_PER_HOUR} sujets cette heure-ci. Réessaie plus tard.` });
    return;
  }
  // Un enseignant ne poste pas anonymement : sa réponse fait autorité.
  const t = await prisma.forumThread.create({ data: { ...data, anonymous: data.anonymous && v.role === 'STUDENT', challengeId, authorId: v.id } });
  await follow(v.id, t.id);
  res.status(201).json({ id: t.id });
});

/** Modifier un sujet. Auteur ou enseignant : title, body, subject. Enseignant : locked, pinned, hidden. */
forumRouter.patch('/forum/threads/:id', auth, async (req, res) => {
  const v = viewerOf(req);
  const t = await visibleThread(ID(req.params.id), v);
  if (!t || !canEdit(v, t.authorId)) {
    notFound(res);
    return;
  }
  const b = (req.body ?? {}) as Record<string, unknown>;
  const data: Record<string, unknown> = {};
  if (b.title !== undefined || b.body !== undefined || b.subject !== undefined) {
    const parsed = parseThread({ title: t.title, body: t.body, subject: t.subject ?? '', ...b, challengeId: t.challengeId });
    if ('error' in parsed) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    Object.assign(data, { title: parsed.data.title, body: parsed.data.body, subject: parsed.data.subject, editedAt: new Date() });
  }
  if (isStaff(v)) for (const k of ['locked', 'pinned', 'hidden'] as const) if (typeof b[k] === 'boolean') data[k] = b[k];
  await prisma.forumThread.update({ where: { id: t.id }, data });
  res.json({ ok: true });
});

forumRouter.delete('/forum/threads/:id', auth, async (req, res) => {
  const v = viewerOf(req);
  const t = await visibleThread(ID(req.params.id), v);
  if (!t || !canDeleteThread(v, t)) {
    res.status(t ? 403 : 404).json({ error: t ? 'Ce sujet a déjà des réponses : demande à un enseignant de le supprimer.' : 'Sujet introuvable.' });
    return;
  }
  await prisma.forumThread.delete({ where: { id: t.id } });
  res.status(204).end();
});

// ───────────── Réponses ─────────────

forumRouter.post('/forum/threads/:id/posts', auth, async (req, res) => {
  const v = viewerOf(req);
  const t = await visibleThread(ID(req.params.id), v);
  if (!t) {
    notFound(res);
    return;
  }
  if (t.locked && !isStaff(v)) {
    res.status(423).json({ error: 'Ce sujet est verrouillé : on ne peut plus y répondre.' });
    return;
  }
  const parsed = parsePost(req.body ?? {});
  if ('error' in parsed) {
    res.status(400).json({ error: parsed.error });
    return;
  }
  if (!underLimit(postLog, v.id, POSTS_PER_HOUR)) {
    res.status(429).json({ error: `Tu as déjà posté ${POSTS_PER_HOUR} réponses cette heure-ci. Réessaie plus tard.` });
    return;
  }
  const now = new Date();
  const post = await prisma.forumPost.create({ data: { threadId: t.id, authorId: v.id, body: parsed.data.body, anonymous: parsed.data.anonymous && v.role === 'STUDENT', createdAt: now } });
  await prisma.forumThread.update({ where: { id: t.id }, data: { lastActivityAt: now, answerCount: { increment: 1 } } });
  await follow(v.id, t.id);
  // L'auteur de la réponse a vu le sujet jusqu'à sa propre réponse.
  await prisma.forumFollow.update({ where: { userId_threadId: { userId: v.id, threadId: t.id } }, data: { lastSeenAt: now } });
  res.status(201).json({ id: post.id });
});

/** Modifier une réponse : body (auteur ou enseignant), hidden (enseignant). */
forumRouter.patch('/forum/posts/:id', auth, async (req, res) => {
  const v = viewerOf(req);
  const id = ID(req.params.id);
  const p = id ? await prisma.forumPost.findUnique({ where: { id }, include: { thread: true } }) : null;
  if (!p || ((p.hidden || p.thread.hidden) && !isStaff(v)) || !canEdit(v, p.authorId)) {
    res.status(404).json({ error: 'Réponse introuvable.' });
    return;
  }
  const b = (req.body ?? {}) as Record<string, unknown>;
  const data: Record<string, unknown> = {};
  if (b.body !== undefined) {
    const parsed = parsePost({ body: b.body });
    if ('error' in parsed) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    Object.assign(data, { body: parsed.data.body, editedAt: new Date() });
  }
  if (isStaff(v) && typeof b.hidden === 'boolean') data.hidden = b.hidden;
  await prisma.forumPost.update({ where: { id: p.id }, data });
  if ('hidden' in data) {
    // Une réponse masquée ne peut pas rester la réponse acceptée.
    if (data.hidden && p.thread.acceptedPostId === p.id) await prisma.forumThread.update({ where: { id: p.threadId }, data: { acceptedPostId: null } });
    await recount(p.threadId);
  }
  res.json({ ok: true });
});

forumRouter.delete('/forum/posts/:id', auth, async (req, res) => {
  const v = viewerOf(req);
  const id = ID(req.params.id);
  const p = id ? await prisma.forumPost.findUnique({ where: { id }, include: { thread: true } }) : null;
  if (!p || ((p.hidden || p.thread.hidden) && !isStaff(v)) || !canEdit(v, p.authorId)) {
    res.status(404).json({ error: 'Réponse introuvable.' });
    return;
  }
  await prisma.forumPost.delete({ where: { id: p.id } }); // la réponse acceptée repasse à null (SetNull)
  await recount(p.threadId);
  res.status(204).end();
});

/** Marquer la bonne réponse (postId), ou retirer la marque (postId null). */
forumRouter.post('/forum/threads/:id/accept', auth, async (req, res) => {
  const v = viewerOf(req);
  const t = await visibleThread(ID(req.params.id), v);
  if (!t || !canAccept(v, t)) {
    notFound(res);
    return;
  }
  const postId = req.body?.postId === null ? null : ID(req.body?.postId);
  if (postId !== null) {
    const p = await prisma.forumPost.findFirst({ where: { id: postId, threadId: t.id, hidden: false } });
    if (!p) {
      res.status(400).json({ error: 'Cette réponse n’appartient pas au sujet.' });
      return;
    }
  }
  await prisma.forumThread.update({ where: { id: t.id }, data: { acceptedPostId: postId } });
  res.json({ ok: true, acceptedPostId: postId });
});

// ───────────── Votes, suivi ─────────────

/** Vote « utile » (bascule). On ne vote pas pour soi. */
async function toggleVote(v: Viewer, target: { threadId: number } | { postId: number }, authorId: number) {
  if (authorId === v.id) return { error: 'Tu ne peux pas voter pour ton propre message.' };
  const where = 'threadId' in target ? { userId_threadId: { userId: v.id, threadId: target.threadId } } : { userId_postId: { userId: v.id, postId: target.postId } };
  const existing = await prisma.forumVote.findUnique({ where });
  const delta = existing ? -1 : 1;
  await prisma.$transaction([
    existing ? prisma.forumVote.delete({ where: { id: existing.id } }) : prisma.forumVote.create({ data: { userId: v.id, ...target } }),
    'threadId' in target
      ? prisma.forumThread.update({ where: { id: target.threadId }, data: { score: { increment: delta } } })
      : prisma.forumPost.update({ where: { id: target.postId }, data: { score: { increment: delta } } }),
  ]);
  return { voted: !existing };
}

forumRouter.post('/forum/threads/:id/vote', auth, async (req, res) => {
  const v = viewerOf(req);
  const t = await visibleThread(ID(req.params.id), v);
  if (!t) {
    notFound(res);
    return;
  }
  const r = await toggleVote(v, { threadId: t.id }, t.authorId);
  res.status('error' in r ? 400 : 200).json(r);
});

forumRouter.post('/forum/posts/:id/vote', auth, async (req, res) => {
  const v = viewerOf(req);
  const id = ID(req.params.id);
  const p = id ? await prisma.forumPost.findUnique({ where: { id }, include: { thread: true } }) : null;
  if (!p || ((p.hidden || p.thread.hidden) && !isStaff(v))) {
    res.status(404).json({ error: 'Réponse introuvable.' });
    return;
  }
  const r = await toggleVote(v, { postId: p.id }, p.authorId);
  res.status('error' in r ? 400 : 200).json(r);
});

forumRouter.post('/forum/threads/:id/follow', auth, async (req, res) => {
  const v = viewerOf(req);
  const t = await visibleThread(ID(req.params.id), v);
  if (!t) {
    notFound(res);
    return;
  }
  const key = { userId_threadId: { userId: v.id, threadId: t.id } };
  const existing = await prisma.forumFollow.findUnique({ where: key });
  if (existing) await prisma.forumFollow.delete({ where: key });
  else await follow(v.id, t.id);
  res.json({ following: !existing });
});

// ───────────── Signalements et modération ─────────────

forumRouter.post('/forum/report', auth, async (req, res) => {
  const v = viewerOf(req);
  const reason = String(req.body?.reason ?? '').trim().slice(0, 300);
  const threadId = ID(req.body?.threadId);
  const postId = ID(req.body?.postId);
  if (!reason || (threadId === null) === (postId === null)) {
    res.status(400).json({ error: 'Indique ce qui pose problème.' });
    return;
  }
  const exists = threadId ? await visibleThread(threadId, v) : await prisma.forumPost.findFirst({ where: { id: postId!, hidden: false, thread: { hidden: false } } });
  if (!exists) {
    res.status(404).json({ error: 'Message introuvable.' });
    return;
  }
  const already = await prisma.forumReport.findFirst({ where: { reporterId: v.id, threadId, postId, resolvedAt: null } });
  if (!already) await prisma.forumReport.create({ data: { reporterId: v.id, threadId, postId, reason } });
  res.status(201).json({ ok: true });
});

/** Signalements en attente, avec le message concerné. */
forumRouter.get('/forum/reports', staffOnly, async (_req, res) => {
  const rows = await prisma.forumReport.findMany({
    where: { resolvedAt: null },
    orderBy: { createdAt: 'asc' },
    take: 100,
    include: {
      reporter: { select: { firstName: true, lastName: true } },
      thread: { select: { id: true, title: true, body: true, hidden: true } },
      post: { select: { id: true, body: true, hidden: true, thread: { select: { id: true, title: true } } } },
    },
  });
  res.json({
    items: rows.map((r) => ({
      id: r.id,
      reason: r.reason,
      reporter: `${r.reporter.firstName} ${r.reporter.lastName}`,
      createdAt: r.createdAt.toISOString(),
      kind: r.postId ? 'post' : 'thread',
      threadId: r.thread?.id ?? r.post?.thread.id ?? null,
      threadTitle: r.thread?.title ?? r.post?.thread.title ?? '',
      postId: r.postId,
      excerpt: excerpt(r.thread?.body ?? r.post?.body ?? '', 240),
      hidden: r.thread?.hidden ?? r.post?.hidden ?? false,
    })),
  });
});

/** Traiter un signalement : `hide` masque le message (et clôt tous ses signalements), `dismiss` le classe sans suite. */
forumRouter.post('/forum/reports/:id/resolve', staffOnly, async (req, res) => {
  const id = ID(req.params.id);
  const r = id ? await prisma.forumReport.findUnique({ where: { id } }) : null;
  if (!r) {
    res.status(404).json({ error: 'Signalement introuvable.' });
    return;
  }
  const action = req.body?.action;
  if (action !== 'hide' && action !== 'dismiss') {
    res.status(400).json({ error: 'Action inconnue.' });
    return;
  }
  if (action === 'hide') {
    if (r.threadId) await prisma.forumThread.update({ where: { id: r.threadId }, data: { hidden: true } });
    if (r.postId) {
      const p = await prisma.forumPost.update({ where: { id: r.postId }, data: { hidden: true }, include: { thread: true } });
      if (p.thread.acceptedPostId === p.id) await prisma.forumThread.update({ where: { id: p.threadId }, data: { acceptedPostId: null } });
      await recount(p.threadId);
    }
  }
  await prisma.forumReport.updateMany({ where: { resolvedAt: null, threadId: r.threadId, postId: r.postId }, data: { resolvedAt: new Date() } });
  res.json({ ok: true });
});

// ───────────── Notifications ─────────────

/** Sujets suivis qui ont de nouvelles réponses d'autres personnes (pour la cloche de l'en-tête). */
export async function forumNotifications(userId: number) {
  const follows = await prisma.forumFollow.findMany({
    where: { userId, thread: { hidden: false } },
    include: { thread: { select: { id: true, title: true, lastActivityAt: true } } },
  });
  const fresh = follows.filter((f) => f.thread.lastActivityAt > f.lastSeenAt);
  const counts = await Promise.all(
    fresh.map((f) => prisma.forumPost.count({ where: { threadId: f.threadId, hidden: false, authorId: { not: userId }, createdAt: { gt: f.lastSeenAt } } })),
  );
  return fresh
    .map((f, i) => ({ f, n: counts[i] }))
    .filter(({ n }) => n > 0)
    .map(({ f, n }) => ({
      id: `forum-${f.threadId}`,
      kind: 'forum' as const,
      text: `${n > 1 ? `${n} nouvelles réponses` : '1 nouvelle réponse'} à « ${f.thread.title.length > 60 ? `${f.thread.title.slice(0, 60)}…` : f.thread.title} »`,
      to: `/forum/${f.threadId}`,
      at: f.thread.lastActivityAt.toISOString(),
      urgent: true,
    }));
}
