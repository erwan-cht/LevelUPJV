// Dépôts git des équipes de SAE : lecture des requêtes git (protocole « smart » HTTP), identifiants, réponse CGI de
// `git http-backend`, journal des commits, attribution aux membres, droits. Sans accès à la base : testé dans test/gitLogic.test.ts.
import path from 'node:path';

export type GitService = 'upload-pack' | 'receive-pack';

export const repoName = (teamId: number) => `sae-${teamId}.git`;

/** Chemin du dépôt nu d'une équipe, toujours dans le dossier des dépôts. */
export function safeRepoPath(root: string, teamId: number): string {
  if (!Number.isInteger(teamId) || teamId <= 0) throw new Error('Équipe invalide');
  return path.join(path.resolve(root), repoName(teamId));
}

/**
 * Requête git acceptée : seulement le protocole « smart » (annonce des références, puis échange de paquets) sur un dépôt
 * d'équipe. Le protocole « dumb » (lecture directe des fichiers du dépôt) est refusé.
 */
export function parseGitRequest(method: string, pathInfo: string, query: string): { teamId: number; service: GitService; write: boolean } | null {
  const m = /^\/sae-([1-9]\d{0,8})\.git\/(info\/refs|git-upload-pack|git-receive-pack)$/.exec(pathInfo);
  if (!m) return null;
  const teamId = Number(m[1]);
  if (m[2] === 'info/refs') {
    if (method !== 'GET') return null;
    const service = new URLSearchParams(query).get('service');
    if (service !== 'git-upload-pack' && service !== 'git-receive-pack') return null;
    const s = service.slice(4) as GitService;
    return { teamId, service: s, write: s === 'receive-pack' };
  }
  if (method !== 'POST') return null;
  const s = m[2].slice(4) as GitService;
  return { teamId, service: s, write: s === 'receive-pack' };
}

/** Identifiants envoyés par git (en-tête « Authorization: Basic »). */
export function parseBasicAuth(header: string | undefined): { user: string; password: string } | null {
  const m = /^Basic\s+([A-Za-z0-9+/=]+)$/.exec(header ?? '');
  if (!m) return null;
  const raw = Buffer.from(m[1], 'base64').toString('utf8');
  const i = raw.indexOf(':');
  if (i <= 0 || i === raw.length - 1) return null;
  return { user: raw.slice(0, i), password: raw.slice(i + 1) };
}

/** En-têtes de la réponse CGI de `git http-backend` ; null tant que la ligne vide qui les termine n'est pas arrivée. */
export function parseCgiHead(buf: Buffer): { status: number; headers: Record<string, string>; bodyStart: number } | null {
  let end = buf.indexOf('\r\n\r\n');
  let sep = 4;
  const lf = buf.indexOf('\n\n');
  if (lf !== -1 && (end === -1 || lf < end)) {
    end = lf;
    sep = 2;
  }
  if (end === -1) return null;
  const headers: Record<string, string> = {};
  let status = 200;
  for (const line of buf.subarray(0, end).toString('latin1').split(/\r?\n/)) {
    const i = line.indexOf(':');
    if (i <= 0) continue;
    const k = line.slice(0, i).trim().toLowerCase();
    const v = line.slice(i + 1).trim();
    if (k === 'status') status = Number.parseInt(v, 10) || 200;
    else headers[k] = v;
  }
  return { status, headers, bodyStart: end + sep };
}

export interface ParsedCommit {
  sha: string;
  authorName: string;
  authorEmail: string;
  committedAt: Date;
  message: string;
  additions: number;
  deletions: number;
}

/** Format de `git log` lu par parseLog : séparateur d'enregistrement \x1e, de champs \x1f, puis les lignes --numstat. */
export const LOG_FORMAT = '%x1e%H%x1f%an%x1f%ae%x1f%cI%x1f%s';

export function parseLog(out: string): ParsedCommit[] {
  const commits: ParsedCommit[] = [];
  for (const block of out.split('\x1e')) {
    if (!block.trim()) continue;
    const [head, ...rest] = block.split('\n');
    const [sha, authorName, authorEmail, date, message] = head.split('\x1f');
    if (!sha || !date) continue;
    let additions = 0;
    let deletions = 0;
    for (const line of rest) {
      const m = /^(\d+|-)\t(\d+|-)\t/.exec(line);
      if (!m) continue;
      if (m[1] !== '-') additions += Number(m[1]);
      if (m[2] !== '-') deletions += Number(m[2]);
    }
    commits.push({ sha, authorName: authorName ?? '', authorEmail: authorEmail ?? '', committedAt: new Date(date), message: message ?? '', additions, deletions });
  }
  return commits;
}

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

/**
 * Membre auteur d'un commit : par l'e-mail du compte, sinon par le nom (git configuré sur un portable perso),
 * sinon celui qui a poussé le commit.
 */
export function attribute(
  c: { authorEmail: string; authorName: string },
  members: { id: number; email: string; firstName: string; lastName: string }[],
  pusherId: number | null,
): number | null {
  const email = c.authorEmail.trim().toLowerCase();
  const byEmail = members.find((m) => m.email.toLowerCase() === email);
  if (byEmail) return byEmail.id;
  const name = fold(c.authorName);
  const byName = name && members.find((m) => fold(`${m.firstName}${m.lastName}`) === name || fold(`${m.lastName}${m.firstName}`) === name);
  if (byName) return byName.id;
  return pusherId;
}

/** Part de chaque membre (en lignes ajoutées ou supprimées), membres sans commit compris. */
export function contributions(
  commits: { userId: number | null; additions: number; deletions: number }[],
  members: { id: number; name: string }[],
): { userId: number; name: string; commits: number; lines: number; share: number }[] {
  const rows = members.map((m) => {
    const mine = commits.filter((c) => c.userId === m.id);
    return { userId: m.id, name: m.name, commits: mine.length, lines: mine.reduce((s, c) => s + c.additions + c.deletions, 0) };
  });
  const total = rows.reduce((s, r) => s + r.lines, 0);
  return rows.map((r) => ({ ...r, share: total ? Math.round((r.lines / total) * 100) : 0 }));
}

/**
 * Droits sur le dépôt : les membres lisent et poussent pendant la SAE, puis lisent seulement ; l'enseignant lit.
 * Rien tant que la SAE est en préparation.
 */
export function gitAccess(
  a: { member: boolean; manager: boolean; phase: 'upcoming' | 'running' | 'ended'; status: string },
  write: boolean,
): 'ok' | 'readonly' | 'forbidden' {
  if (a.manager) return write ? 'readonly' : 'ok';
  if (!a.member || a.status === 'DRAFT') return 'forbidden';
  if (!write) return 'ok';
  return a.phase === 'ended' || a.status === 'ARCHIVED' ? 'readonly' : 'ok';
}
