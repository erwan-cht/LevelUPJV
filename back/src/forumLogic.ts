// Forum : formulaires, droits, affichage des auteurs, ordre des réponses, sans accès à la base ni au réseau.

export type Role = 'STUDENT' | 'TEACHER' | 'ADMIN';
export type Subject = 'DATABASES' | 'ALGORITHMICS' | 'WEB_DEV' | 'NETWORKS_SYSTEMS';
const SUBJECTS: Subject[] = ['DATABASES', 'ALGORITHMICS', 'WEB_DEV', 'NETWORKS_SYSTEMS'];

export const MAX_BODY = 8000;
/** Sujets et réponses par personne et par heure (contre le spam). */
export const THREADS_PER_HOUR = 5;
export const POSTS_PER_HOUR = 30;

export interface Viewer {
  id: number;
  role: Role;
}

const text = (v: unknown) => (typeof v === 'string' ? v : v === undefined || v === null ? '' : String(v));
const flag = (v: unknown) => v === true || v === 1 || v === 'true';

export interface ThreadInput {
  title: string;
  body: string;
  subject: Subject | null;
  anonymous: boolean;
  challengeId: number | null;
}

/** Lit le formulaire d'un sujet ; renvoie les champs nettoyés ou le premier problème, en clair. */
export function parseThread(b: Record<string, unknown>): { data: ThreadInput } | { error: string } {
  const title = text(b.title).trim().replace(/\s+/g, ' ');
  if (title.length < 8 || title.length > 150) return { error: 'Le titre doit faire entre 8 et 150 caractères : résume ta question.' };
  const body = text(b.body).trim();
  if (body.length < 10 || body.length > MAX_BODY) return { error: `Ta question doit faire entre 10 et ${MAX_BODY} caractères.` };
  const rawSubject = text(b.subject).trim();
  if (rawSubject && !SUBJECTS.includes(rawSubject as Subject)) return { error: 'Matière inconnue.' };
  let challengeId: number | null = null;
  if (b.challengeId !== undefined && b.challengeId !== null && b.challengeId !== '') {
    challengeId = Number(b.challengeId);
    if (!Number.isInteger(challengeId) || challengeId <= 0) return { error: 'Défi inconnu.' };
  }
  return { data: { title, body, subject: (rawSubject || null) as Subject | null, anonymous: flag(b.anonymous), challengeId } };
}

/** Lit une réponse. */
export function parsePost(b: Record<string, unknown>): { data: { body: string; anonymous: boolean } } | { error: string } {
  const body = text(b.body).trim();
  if (body.length < 2 || body.length > MAX_BODY) return { error: `Ta réponse doit faire entre 2 et ${MAX_BODY} caractères.` };
  return { data: { body, anonymous: flag(b.anonymous) } };
}

export const isStaff = (v: Viewer) => v.role === 'TEACHER' || v.role === 'ADMIN';

/** Modifier un message : son auteur, ou un enseignant / administrateur (modération). */
export const canEdit = (v: Viewer, authorId: number) => v.id === authorId || isStaff(v);

/** Supprimer un sujet : son auteur tant que personne n'y a répondu (les réponses resteraient orphelines), ou un enseignant. */
export const canDeleteThread = (v: Viewer, t: { authorId: number; answerCount: number }) => isStaff(v) || (v.id === t.authorId && t.answerCount === 0);

/** Marquer la bonne réponse : l'auteur du sujet, ou un enseignant. */
export const canAccept = (v: Viewer, t: { authorId: number }) => v.id === t.authorId || isStaff(v);

const short = (u: { firstName: string; lastName: string }) => `${u.firstName} ${u.lastName[0] ?? ''}.`.trim();

/** Auteur tel qu'affiché : un message anonyme cache son auteur aux étudiants ; l'auteur et les enseignants le reconnaissent. */
export function authorView(
  author: { id: number; firstName: string; lastName: string; role: Role; avatarUrl: string | null },
  anonymous: boolean,
  viewer: Viewer,
): { name: string; role: Role; anonymous: boolean; avatarUrl: string | null; mine: boolean } {
  const mine = author.id === viewer.id;
  if (!anonymous) return { name: short(author), role: author.role, anonymous: false, avatarUrl: author.avatarUrl, mine };
  const name = mine ? 'Anonyme (toi)' : isStaff(viewer) ? `Anonyme (${short(author)})` : 'Anonyme';
  return { name, role: author.role, anonymous: true, avatarUrl: null, mine };
}

/** Réponses dans l'ordre d'affichage : l'acceptée d'abord, puis les plus utiles, puis les plus anciennes. */
export function sortPosts<T extends { id: number; score: number; createdAt: Date }>(posts: T[], acceptedId: number | null): T[] {
  return [...posts].sort(
    (a, b) => Number(b.id === acceptedId) - Number(a.id === acceptedId) || b.score - a.score || a.createdAt.getTime() - b.createdAt.getTime(),
  );
}

/** Début d'un message, sans Markdown : pour la liste des sujets. */
export function excerpt(markdown: string, max = 180): string {
  const plain = markdown
    .replace(/```[\s\S]*?(```|$)/g, ' [code] ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/[*_#>]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return plain.length > max ? `${plain.slice(0, max).trimEnd()}…` : plain;
}

/** Limite glissante sur une heure : enregistre l'action et renvoie true si elle est permise. */
export function underLimit(log: Map<number, number[]>, userId: number, perHour: number, now = Date.now()): boolean {
  const recent = (log.get(userId) ?? []).filter((t) => now - t < 3_600_000);
  if (recent.length >= perHour) {
    log.set(userId, recent);
    return false;
  }
  recent.push(now);
  log.set(userId, recent);
  return true;
}
