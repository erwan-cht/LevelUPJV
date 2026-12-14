// Examens prévus (calendrier) : validation du formulaire, visibilité et droits, sans accès à la base ni au réseau.
// Un étudiant propose un examen, un enseignant de la promo le valide ; un enseignant peut aussi en ajouter directement.

export type Subject = 'DATABASES' | 'ALGORITHMICS' | 'WEB_DEV' | 'NETWORKS_SYSTEMS';
export type PlannedExamKind = 'PAPER' | 'ONLINE' | 'ORAL' | 'PROJECT';
export type PlannedExamStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export const SUBJECTS: Subject[] = ['DATABASES', 'ALGORITHMICS', 'WEB_DEV', 'NETWORKS_SYSTEMS'];
export const KINDS: PlannedExamKind[] = ['PAPER', 'ONLINE', 'ORAL', 'PROJECT'];
export const kindLabel: Record<PlannedExamKind, string> = {
  PAPER: 'DS sur papier',
  ONLINE: 'Examen sur le site',
  ORAL: 'Oral',
  PROJECT: 'Rendu de projet',
};

/** Propositions en attente qu'un étudiant peut avoir en même temps (contre les envois en rafale). */
export const MAX_PENDING = 5;
const MIN_DURATION = 15;
const MAX_DURATION = 600;
const YEAR_MS = 366 * 24 * 3600_000;

export interface PlannedExamInput {
  title: string;
  subject: Subject;
  kind: PlannedExamKind;
  startsAt: Date;
  durationMin: number;
  room: string;
  program: string;
}

const text = (v: unknown) => (v === undefined || v === null ? '' : String(v).trim());

/** Lit le formulaire d'un examen prévu ; renvoie les champs nettoyés ou le premier problème, en clair. */
export function parsePlannedExam(body: Record<string, unknown>, now: Date): { data: PlannedExamInput } | { error: string } {
  const title = text(body.title).replace(/\s+/g, ' ');
  if (title.length < 3 || title.length > 120) return { error: 'Le titre doit faire entre 3 et 120 caractères.' };
  const subject = text(body.subject) as Subject;
  if (!SUBJECTS.includes(subject)) return { error: 'Choisis la matière de l’examen.' };
  const kind = text(body.kind) as PlannedExamKind;
  if (!KINDS.includes(kind)) return { error: 'Choisis le type d’examen.' };
  const startsAt = new Date(text(body.startsAt));
  if (!text(body.startsAt) || Number.isNaN(startsAt.getTime())) return { error: 'Indique la date et l’heure de l’examen.' };
  if (startsAt.getTime() <= now.getTime()) return { error: 'Cette date est déjà passée.' };
  if (startsAt.getTime() > now.getTime() + YEAR_MS) return { error: 'La date doit tomber dans l’année qui vient.' };
  const durationMin = Math.round(Number(body.durationMin));
  if (!Number.isFinite(durationMin) || durationMin < MIN_DURATION || durationMin > MAX_DURATION)
    return { error: `La durée doit être comprise entre ${MIN_DURATION} min et ${MAX_DURATION / 60} h.` };
  const room = text(body.room);
  if (room.length > 40) return { error: 'La salle ne doit pas dépasser 40 caractères.' };
  const program = text(body.program);
  if (program.length > 1000) return { error: 'Le programme ne doit pas dépasser 1 000 caractères.' };
  return { data: { title, subject, kind, startsAt, durationMin, room, program } };
}

/** L'examen n'est pas encore terminé (à venir ou en cours). */
export const isUpcoming = (exam: { startsAt: Date; durationMin: number }, now: Date): boolean =>
  exam.startsAt.getTime() + exam.durationMin * 60_000 > now.getTime();

/** Un étudiant voit les examens validés de sa promo : ceux de toute la promo et ceux de son groupe. */
export function visibleToStudent(
  exam: { status: PlannedExamStatus; promo: string; groupId: number | null },
  me: { promo: string | null; groupId: number | null },
): boolean {
  if (exam.status !== 'APPROVED' || !me.promo || exam.promo !== me.promo) return false;
  return exam.groupId === null || exam.groupId === me.groupId;
}

/** Un enseignant gère (valide, ajoute, modifie) les examens des promos où il a un groupe ; l'administrateur, tous. */
export function canManage(who: { role: string; promos: Set<string> }, promo: string): boolean {
  if (who.role === 'ADMIN') return true;
  return who.role === 'TEACHER' && who.promos.has(promo);
}
