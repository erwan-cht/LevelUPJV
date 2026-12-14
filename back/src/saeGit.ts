// Dépôts git des équipes de SAE, servis par la plateforme elle-même (aucun service en plus) :
//  - /git/sae-<équipe>.git : clone et push en HTTP avec les identifiants LevelUPJV, via `git http-backend` ;
//  - après chaque push : commits relevés et attribués aux membres, relecture du code par l'IA ;
//  - /api/sae/teams/:id/repo… : le dépôt vu depuis la plateforme (fichiers, commits, contributions, relectures).
// Règles (droits, attribution, protocole) : gitLogic.ts.
import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import type { Request, Response } from 'express';
import { Router } from 'express';
import { requireAuth } from './auth.js';
import { prisma } from './db.js';
import { attribute, contributions, gitAccess, LOG_FORMAT, parseBasicAuth, parseCgiHead, parseGitRequest, parseLog, safeRepoPath } from './gitLogic.js';
import { generate, providerInUse } from './llm.js';
import { canManage, teamFor } from './sae.js';
import { deploySite, removeSite } from './saeHosting.js';
import { saePhase } from './saeLogic.js';

export const reposDir = (): string => path.resolve(process.env.REPOS_DIR ?? '../data/repos');
/** Taille maximale d'un push (git refuse au-delà). */
const MAX_PUSH = '30m';
/** Relectures par l'IA par équipe et par jour. */
const REVIEWS_PER_DAY = 10;
const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';
/** Fichiers sans intérêt pour la relecture (dépendances, fichiers générés). */
const NOT_REVIEWED = [':(exclude)**/node_modules/**', ':(exclude)**/vendor/**', ':(exclude)**/package-lock.json', ':(exclude)**/*.min.js', ':(exclude)**/dist/**'];

/** Lance git sur un dépôt nu, sans shell (les arguments ne sont jamais interprétés). */
function git(dir: string, args: string[], maxBuffer = 20 * 1024 * 1024): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile('git', ['--git-dir', dir, ...args], { maxBuffer, timeout: 20_000, windowsHide: true }, (err, stdout) => (err ? reject(err) : resolve(stdout)));
  });
}

/** Crée le dépôt nu de l'équipe s'il n'existe pas encore (branche principale : main). */
export async function ensureRepo(teamId: number): Promise<string> {
  const dir = safeRepoPath(reposDir(), teamId);
  if (existsSync(path.join(dir, 'HEAD'))) return dir;
  await mkdir(dir, { recursive: true });
  await new Promise<void>((resolve, reject) =>
    execFile('git', ['init', '--bare', '--initial-branch=main', dir], { windowsHide: true }, (err) => (err ? reject(err) : resolve())),
  );
  await git(dir, ['config', 'receive.maxInputSize', MAX_PUSH]);
  await git(dir, ['config', 'http.receivepack', 'true']);
  return dir;
}

export async function removeRepo(teamId: number) {
  await rm(safeRepoPath(reposDir(), teamId), { recursive: true, force: true });
  void removeSite(teamId);
}

const repoExists = (teamId: number) => existsSync(path.join(safeRepoPath(reposDir(), teamId), 'HEAD'));

async function refsOf(dir: string): Promise<Map<string, string>> {
  const out = await git(dir, ['for-each-ref', '--format=%(refname)%09%(objectname)']).catch(() => '');
  return new Map(
    out
      .split('\n')
      .filter(Boolean)
      .map((l) => l.split('\t') as [string, string]),
  );
}

// ───────────── Serveur git (protocole « smart » HTTP) ─────────────

/** Échecs d'identification par adresse : au-delà de 20 en 10 minutes, on refuse (essais de mots de passe). */
const failures = new Map<string, number[]>();
const tooManyFailures = (ip: string) => (failures.get(ip) ?? []).filter((t) => Date.now() - t < 600_000).length >= 20;
const fail = (ip: string) => failures.set(ip, [...(failures.get(ip) ?? []).filter((t) => Date.now() - t < 600_000), Date.now()]);

function deny(res: Response, status: number, message: string, askCredentials = false) {
  if (askCredentials) res.setHeader('WWW-Authenticate', 'Basic realm="LevelUPJV SAE", charset="UTF-8"');
  res.status(status).type('text/plain; charset=utf-8').send(`${message}\n`);
}

/** Point d'entrée de `git clone` / `git pull` / `git push` (monté sur /git, avant la lecture JSON des requêtes). */
export async function gitHttp(req: Request, res: Response) {
  const query = req.url.includes('?') ? req.url.slice(req.url.indexOf('?') + 1) : '';
  const g = parseGitRequest(req.method, req.path, query);
  if (!g) return deny(res, 404, 'Dépôt introuvable.');
  const ip = req.ip ?? 'inconnue';
  if (tooManyFailures(ip)) return deny(res, 429, 'Trop d’essais : réessaie dans 10 minutes.');

  const creds = parseBasicAuth(req.headers.authorization);
  if (!creds) return deny(res, 401, 'Identifiant LevelUPJV requis.', true);
  const login = creds.user.trim().toLowerCase();
  const user = await prisma.user.findFirst({ where: { OR: [{ email: login }, { email: { startsWith: `${login}@` } }] } });
  if (!user || user.status !== 'ACTIVE' || !(await bcrypt.compare(creds.password, user.passwordHash))) {
    fail(ip);
    return deny(res, 401, 'Identifiant ou mot de passe incorrect.', true);
  }

  const team = await prisma.saeTeam.findUnique({ where: { id: g.teamId }, include: { sae: true, members: { select: { userId: true } } } });
  if (!team) return deny(res, 404, 'Dépôt introuvable.');
  const auth = { sub: user.id, role: user.role };
  const access = gitAccess(
    { member: team.members.some((m) => m.userId === user.id), manager: user.role !== 'STUDENT' && (await canManage(auth, team.sae)), phase: saePhase(team.sae, new Date()), status: team.sae.status },
    g.write,
  );
  if (access === 'forbidden') return deny(res, 404, 'Dépôt introuvable.');
  if (access === 'readonly') return deny(res, 403, team.sae.status === 'ARCHIVED' || saePhase(team.sae, new Date()) === 'ended' ? 'La SAE est terminée : le dépôt est en lecture seule.' : 'Seuls les membres de l’équipe peuvent pousser.');

  const dir = await ensureRepo(g.teamId);
  const isPush = req.method === 'POST' && g.service === 'receive-pack';
  const before = isPush ? await refsOf(dir) : null;

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    GIT_PROJECT_ROOT: reposDir(),
    GIT_HTTP_EXPORT_ALL: '1',
    PATH_INFO: req.path,
    QUERY_STRING: query,
    REQUEST_METHOD: req.method,
    CONTENT_TYPE: req.headers['content-type'] ?? '',
    REMOTE_USER: user.email,
    REMOTE_ADDR: ip,
    GIT_HTTP_MAX_REQUEST_BUFFER: '100M',
  };
  if (req.headers['content-length']) env.CONTENT_LENGTH = String(req.headers['content-length']);
  if (req.headers['content-encoding']) env.HTTP_CONTENT_ENCODING = String(req.headers['content-encoding']);
  if (req.headers['git-protocol']) env.GIT_PROTOCOL = String(req.headers['git-protocol']);

  const cgi = spawn('git', ['http-backend'], { env, windowsHide: true });
  req.pipe(cgi.stdin);
  cgi.stdin.on('error', () => undefined);
  cgi.stderr.on('data', (d: Buffer) => console.error(`[git ${team.id}] ${d.toString().trim()}`));

  // La réponse CGI commence par ses en-têtes : on les relaie, puis on transmet le reste tel quel.
  let head: Buffer | null = Buffer.alloc(0);
  cgi.stdout.on('data', (chunk: Buffer) => {
    if (head === null) {
      res.write(chunk);
      return;
    }
    head = Buffer.concat([head, chunk]);
    const parsed = parseCgiHead(head);
    if (!parsed) return;
    res.status(parsed.status);
    for (const [k, v] of Object.entries(parsed.headers)) res.setHeader(k, v);
    res.write(head.subarray(parsed.bodyStart));
    head = null;
  });
  cgi.on('close', (code) => {
    if (head !== null && !res.headersSent) res.status(500).type('text/plain').send('Erreur du serveur git.\n');
    else res.end();
    if (isPush && code === 0 && before) void afterPush(team.id, user.id, dir, before).catch((e) => console.error('[git] après le push', e));
  });
  // Client parti avant la fin (connexion coupée) : on arrête git. Pas req.on('close'), qui arrive dès que le corps est lu.
  res.on('close', () => {
    if (!res.writableFinished) cgi.kill();
  });
}

/** Après un push : relève les nouveaux commits, enregistre les branches mises à jour, lance la relecture. */
async function afterPush(teamId: number, pusherId: number, dir: string, before: Map<string, string>) {
  const after = await refsOf(dir);
  await indexCommits(teamId, dir, pusherId);
  await prisma.saeTeam.update({ where: { id: teamId }, data: { lastActivityAt: new Date() } });
  for (const [ref, to] of after) {
    const from = before.get(ref) ?? null;
    if (from === to || !ref.startsWith('refs/heads/')) continue;
    // Seuls les commits nouveaux pour le dépôt : une branche créée depuis main n'apporte que ses propres commits.
    const known = [...before.values()];
    const count = Number((await git(dir, ['rev-list', '--count', to, ...(known.length ? ['--not', ...known] : [])]).catch(() => '0')).trim()) || 0;
    // Point de départ de la relecture : l'ancienne tête de la branche, sinon l'endroit où la nouvelle branche part de main.
    const base = from ?? (before.get('refs/heads/main') ? (await git(dir, ['merge-base', to, before.get('refs/heads/main')!]).catch(() => '')).trim() || null : null);
    const push = await prisma.saePush.create({ data: { teamId, userId: pusherId, ref: ref.slice('refs/heads/'.length), fromSha: base, toSha: to, commitCount: count } });
    if (count > 0) void review(push.id, teamId, dir, base, to).catch((e) => console.error('[git] relecture', e));
    // La branche main est mise en ligne sur le serveur des sites.
    if (ref === 'refs/heads/main') void deploySite(teamId, to, pusherId).catch((e) => console.error('[hébergement]', e));
  }
}

/** Enregistre les commits pas encore connus, attribués aux membres de l'équipe. */
export async function indexCommits(teamId: number, dir: string, pusherId: number | null) {
  const out = await git(dir, ['log', '--all', '-n', '3000', `--format=${LOG_FORMAT}`, '--numstat']).catch(() => '');
  const parsed = parseLog(out);
  if (!parsed.length) return 0;
  const known = new Set((await prisma.saeCommit.findMany({ where: { teamId }, select: { sha: true } })).map((c) => c.sha));
  const fresh = parsed.filter((c) => !known.has(c.sha));
  if (!fresh.length) return 0;
  const members = (await prisma.saeTeamMember.findMany({ where: { teamId }, include: { user: { select: { id: true, email: true, firstName: true, lastName: true } } } })).map((m) => m.user);
  await prisma.saeCommit.createMany({
    data: fresh.map((c) => ({ teamId, ...c, message: c.message.slice(0, 500), userId: attribute(c, members, pusherId) })),
    skipDuplicates: true,
  });
  return fresh.length;
}

const REVIEW_SYSTEM = `Tu relis le code poussé par une équipe d'étudiants de BUT informatique sur leur projet (SAE). Tu écris en français, en Markdown, de façon bienveillante et précise, pour qu'ils progressent.
Structure : « ### Points forts » (1 à 3 puces), « ### À corriger » (les vrais problèmes : bugs, failles de sécurité comme injection SQL ou XSS, mots de passe en clair, données non validées ; cite le fichier et la ligne), « ### Pistes d'amélioration » (lisibilité, organisation, nommage, accessibilité, 1 à 4 puces).
Tu ne réécris jamais le projet : au plus un court extrait pour illustrer une correction. Si le changement est minime, réponds en quelques lignes.`;

/** Relecture d'un push par l'IA (au plus REVIEWS_PER_DAY par équipe et par jour). */
async function review(pushId: number, teamId: number, dir: string, from: string | null, to: string) {
  if (!providerInUse()) return;
  const today = await prisma.saePush.count({ where: { teamId, reviewStatus: { in: ['pending', 'done'] }, createdAt: { gt: new Date(Date.now() - 86_400_000) } } });
  if (today >= REVIEWS_PER_DAY) return;
  await prisma.saePush.update({ where: { id: pushId }, data: { reviewStatus: 'pending' } });
  const diff = await git(dir, ['diff', '--stat', '--patch', '--no-color', from ?? EMPTY_TREE, to, '--', '.', ...NOT_REVIEWED], 50 * 1024 * 1024).catch(() => '');
  if (!diff.trim()) {
    await prisma.saePush.update({ where: { id: pushId }, data: { reviewStatus: 'none' } });
    return;
  }
  const text = await generate(REVIEW_SYSTEM, [{ role: 'user', content: `Changements poussés :\n\n${diff.slice(0, 40_000)}${diff.length > 40_000 ? '\n\n[… le reste du diff est coupé]' : ''}` }], 1800, undefined, {
    timeoutMs: 90_000,
    retries: 1,
  });
  await prisma.saePush.update({ where: { id: pushId }, data: text?.trim() ? { reviewStatus: 'done', review: text.trim() } : { reviewStatus: 'failed' } });
}

// ───────────── Le dépôt vu depuis la plateforme ─────────────

export const saeGitRouter = Router();
const auth = requireAuth('STUDENT', 'TEACHER', 'ADMIN');

const isBranch = (b: string) => /^[A-Za-z0-9._/-]{1,100}$/.test(b) && !b.startsWith('-') && !b.includes('..');

async function branchesOf(dir: string) {
  const out = await git(dir, ['for-each-ref', 'refs/heads', '--sort=-committerdate', '--format=%(refname:short)%09%(objectname)%09%(committerdate:iso-strict)']).catch(() => '');
  return out
    .split('\n')
    .filter(Boolean)
    .map((l) => {
      const [name, sha, date] = l.split('\t');
      return { name, sha, date };
    });
}

/** Le dépôt d'une équipe : adresse de clone, branches, fichiers, commits, contributions, relectures. */
saeGitRouter.get('/sae/teams/:id/repo', auth, async (req, res) => {
  const found = await teamFor(req);
  if (!found) {
    res.status(404).json({ error: 'Équipe introuvable.' });
    return;
  }
  const { team, manager } = found;
  const me = await prisma.user.findUnique({ where: { id: req.auth!.sub }, select: { email: true } });
  const exists = repoExists(team.id);
  const dir = exists ? safeRepoPath(reposDir(), team.id) : null;
  const branches = dir ? await branchesOf(dir) : [];
  const wanted = String(req.query.branch ?? '');
  const branch = branches.find((b) => b.name === wanted) ?? branches.find((b) => b.name === 'main') ?? branches[0] ?? null;
  const files = dir && branch ? (await git(dir, ['ls-tree', '-r', '-l', '--full-tree', branch.sha]).catch(() => '')).split('\n').filter(Boolean).slice(0, 2000) : [];
  const [commits, all, pushes] = await Promise.all([
    prisma.saeCommit.findMany({ where: { teamId: team.id }, orderBy: { committedAt: 'desc' }, take: 40, include: { user: { select: { firstName: true, lastName: true } } } }),
    prisma.saeCommit.findMany({ where: { teamId: team.id }, select: { userId: true, additions: true, deletions: true } }),
    prisma.saePush.findMany({ where: { teamId: team.id }, orderBy: { createdAt: 'desc' }, take: 15, include: { user: { select: { firstName: true, lastName: true } } } }),
  ]);
  const phase = saePhase(team.sae, new Date());
  res.json({
    clonePath: `/git/sae-${team.id}.git`,
    username: me?.email.split('@')[0] ?? '',
    canPush: !manager && gitAccess({ member: true, manager: false, phase, status: team.sae.status }, true) === 'ok',
    empty: branches.length === 0,
    branch: branch?.name ?? 'main',
    branches: branches.map((b) => ({ name: b.name, date: b.date })),
    files: files.map((l) => {
      const [meta, p] = l.split('\t');
      const size = Number(meta.split(/\s+/)[3]);
      return { path: p, size: Number.isFinite(size) ? size : 0 };
    }),
    commits: commits.map((c) => ({
      sha: c.sha,
      message: c.message,
      author: c.user ? `${c.user.firstName} ${c.user.lastName}` : c.authorName,
      gitAuthor: c.authorName,
      date: c.committedAt.toISOString(),
      additions: c.additions,
      deletions: c.deletions,
    })),
    totalCommits: all.length,
    contributions: contributions(
      all,
      team.members.map((m) => ({ id: m.user.id, name: `${m.user.firstName} ${m.user.lastName}` })),
    ),
    pushes: pushes.map((p) => ({
      id: p.id,
      ref: p.ref,
      by: p.user ? `${p.user.firstName} ${p.user.lastName}` : '—',
      commitCount: p.commitCount,
      from: p.fromSha,
      to: p.toSha,
      reviewStatus: p.reviewStatus,
      review: p.review,
      at: p.createdAt.toISOString(),
    })),
  });
});

/** Contenu d'un fichier du dépôt (texte, 300 Ko au plus). */
saeGitRouter.get('/sae/teams/:id/repo/file', auth, async (req, res) => {
  const found = await teamFor(req);
  const file = String(req.query.path ?? '');
  const ref = String(req.query.ref ?? 'main');
  if (!found || !repoExists(found.team.id) || !file || file.startsWith('-') || file.includes('..') || !isBranch(ref)) {
    res.status(404).json({ error: 'Fichier introuvable.' });
    return;
  }
  const dir = safeRepoPath(reposDir(), found.team.id);
  const spec = `${ref}:${file}`;
  const size = Number((await git(dir, ['cat-file', '-s', spec]).catch(() => '')).trim());
  if (!Number.isFinite(size) || size <= 0) {
    res.status(size === 0 ? 200 : 404).json(size === 0 ? { path: file, size: 0, binary: false, truncated: false, content: '' } : { error: 'Fichier introuvable.' });
    return;
  }
  const LIMIT = 300 * 1024;
  const raw = await new Promise<Buffer>((resolve, reject) =>
    execFile('git', ['--git-dir', dir, 'cat-file', 'blob', spec], { encoding: 'buffer', maxBuffer: 50 * 1024 * 1024, windowsHide: true }, (err, out) => (err ? reject(err) : resolve(out))),
  );
  const head = raw.subarray(0, LIMIT);
  const binary = head.subarray(0, 8000).includes(0);
  res.json({ path: file, size, binary, truncated: raw.length > LIMIT, content: binary ? '' : head.toString('utf8') });
});

/** Détail d'un commit : message et différences (150 Ko au plus). */
saeGitRouter.get('/sae/teams/:id/repo/commits/:sha', auth, async (req, res) => {
  const found = await teamFor(req);
  const sha = String(req.params.sha);
  const known = found && /^[0-9a-f]{7,40}$/.test(sha) ? await prisma.saeCommit.findFirst({ where: { teamId: found.team.id, sha: { startsWith: sha } } }) : null;
  if (!found || !known) {
    res.status(404).json({ error: 'Commit introuvable.' });
    return;
  }
  const dir = safeRepoPath(reposDir(), found.team.id);
  const out = await git(dir, ['show', '--stat', '--patch', '--no-color', '--format=%H%n%an <%ae>%n%cI%n%n%B', known.sha], 50 * 1024 * 1024).catch(() => '');
  const LIMIT = 150 * 1024;
  res.json({ sha: known.sha, diff: out.slice(0, LIMIT), truncated: out.length > LIMIT });
});
