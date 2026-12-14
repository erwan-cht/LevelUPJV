// Simulateur de SAE : formulaire de l'enseignant, équipes, scénario minuté, consignes du client IA, alertes et notes.
// Sans accès à la base ni au réseau : testé dans test/saeLogic.test.ts.

import type { Turn } from './llm.js';

export const EVENT_KINDS = ['REQUIREMENT_CHANGE', 'INCIDENT', 'MESSAGE'] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

/** Messages d'étudiants par équipe et par heure, et réponses du client IA par équipe et par jour. */
export const MESSAGES_PER_HOUR = 40;
export const CLIENT_REPLIES_PER_DAY = 80;
/** Messages relus par l'IA à chaque réponse ; au-delà, elle s'appuie sur sa mémoire. */
export const HISTORY = 30;
/** La mémoire est remise à jour tous les N messages d'étudiants. */
export const MEMORY_EVERY = 8;

export interface SaeInput {
  title: string;
  brief: string;
  clientBrief: string;
  clientName: string;
  promo: string;
  groupIds: number[];
  startsAt: Date;
  endsAt: Date;
  teamSize: number;
  rubric: { label: string; points: number }[];
  milestones: { id: number | null; title: string; description: string; dueAt: Date }[];
  events: { id: number | null; at: Date; kind: EventKind; title: string; message: string; clientNote: string }[];
}

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : v === undefined || v === null ? '' : String(v).trim());
const date = (v: unknown) => {
  const d = new Date(str(v));
  return Number.isNaN(d.getTime()) ? null : d;
};
const optId = (v: unknown) => {
  const n = Number(v);
  return v !== undefined && v !== null && v !== '' && Number.isInteger(n) && n > 0 ? n : null;
};
const list = (v: unknown) => (Array.isArray(v) ? (v as Record<string, unknown>[]) : []);

/** Lit le formulaire d'une SAE ; renvoie les champs nettoyés ou le premier problème, en clair. */
export function parseSae(b: Record<string, unknown>): { data: SaeInput } | { error: string } {
  const title = str(b.title).replace(/\s+/g, ' ');
  if (title.length < 5 || title.length > 120) return { error: 'Le titre doit faire entre 5 et 120 caractères.' };
  const brief = str(b.brief);
  if (brief.length < 20 || brief.length > 20000) return { error: 'Le sujet donné aux étudiants doit faire entre 20 et 20 000 caractères.' };
  const clientBrief = str(b.clientBrief);
  if (clientBrief.length < 20 || clientBrief.length > 8000) return { error: 'La fiche du client (pour l’IA) doit faire entre 20 et 8 000 caractères.' };
  const clientName = str(b.clientName).slice(0, 60) || 'Le client';
  const promo = str(b.promo);
  if (!promo) return { error: 'Choisis la promo.' };
  const groupIds = [...new Set(list(b.groupIds).map((g) => Number(g)))];
  if (!groupIds.length || groupIds.some((g) => !Number.isInteger(g) || g <= 0)) return { error: 'Choisis au moins un groupe.' };
  const startsAt = date(b.startsAt);
  const endsAt = date(b.endsAt);
  if (!startsAt || !endsAt) return { error: 'Indique les dates de début et de fin.' };
  if (endsAt <= startsAt) return { error: 'La fin doit venir après le début.' };
  const teamSize = Number(b.teamSize ?? 3);
  if (!Number.isInteger(teamSize) || teamSize < 1 || teamSize > 8) return { error: 'Une équipe compte de 1 à 8 étudiants.' };
  const inWindow = (d: Date) => d >= startsAt && d <= endsAt;

  const rawRubric = list(b.rubric);
  if (rawRubric.length > 20) return { error: 'La grille compte au plus 20 critères.' };
  const rubric: SaeInput['rubric'] = [];
  for (const r of rawRubric) {
    const label = str(r.label).slice(0, 120);
    const points = Number(r.points);
    if (!label || !Number.isFinite(points) || points <= 0 || points > 100) return { error: 'Chaque critère de la grille a un intitulé et un barème entre 0 et 100 points.' };
    rubric.push({ label, points });
  }

  const rawMilestones = list(b.milestones);
  if (rawMilestones.length > 20) return { error: 'Au plus 20 jalons.' };
  const milestones: SaeInput['milestones'] = [];
  for (const m of rawMilestones) {
    const t = str(m.title).slice(0, 120);
    const dueAt = date(m.dueAt);
    if (t.length < 2 || !dueAt) return { error: 'Chaque jalon a un titre et une date.' };
    if (!inWindow(dueAt)) return { error: `Le jalon « ${t} » tombe en dehors des dates de la SAE.` };
    milestones.push({ id: optId(m.id), title: t, description: str(m.description).slice(0, 2000), dueAt });
  }

  const rawEvents = list(b.events);
  if (rawEvents.length > 50) return { error: 'Au plus 50 événements.' };
  const events: SaeInput['events'] = [];
  for (const e of rawEvents) {
    const t = str(e.title).slice(0, 120);
    const at = date(e.at);
    const kind = str(e.kind) as EventKind;
    const message = str(e.message);
    if (!EVENT_KINDS.includes(kind)) return { error: `Type d’événement inconnu pour « ${t || 'sans titre'} ».` };
    if (t.length < 2 || !at || message.length < 2 || message.length > 4000) return { error: 'Chaque événement a un titre, une date et le message du client.' };
    if (!inWindow(at)) return { error: `L’événement « ${t} » tombe en dehors des dates de la SAE.` };
    events.push({ id: optId(e.id), at, kind, title: t, message, clientNote: str(e.clientNote).slice(0, 2000) });
  }

  return {
    data: {
      title,
      brief,
      clientBrief,
      clientName,
      promo,
      groupIds,
      startsAt,
      endsAt,
      teamSize,
      rubric,
      milestones: milestones.sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime()),
      events: events.sort((a, b) => a.at.getTime() - b.at.getTime()),
    },
  };
}

/** Découpe une liste d'étudiants en équipes d'environ `size`, d'effectifs à un près, dans l'ordre alphabétique. */
export function splitTeams<T extends { id: number; firstName: string; lastName: string }>(students: T[], size: number): number[][] {
  if (!students.length) return [];
  const sorted = [...students].sort((a, b) => a.lastName.localeCompare(b.lastName, 'fr') || a.firstName.localeCompare(b.firstName, 'fr'));
  const count = Math.max(1, Math.round(sorted.length / size));
  const teams: number[][] = Array.from({ length: count }, () => []);
  const big = sorted.length % count;
  const small = Math.floor(sorted.length / count);
  let i = 0;
  for (let t = 0; t < count; t++) {
    const n = small + (t < big ? 1 : 0);
    teams[t] = sorted.slice(i, i + n).map((s) => s.id);
    i += n;
  }
  return teams;
}

export type Phase = 'upcoming' | 'running' | 'ended';
export const saePhase = (s: { startsAt: Date; endsAt: Date }, now: Date): Phase => (now < s.startsAt ? 'upcoming' : now > s.endsAt ? 'ended' : 'running');

/** Événements du scénario déjà arrivés, du plus ancien au plus récent. */
export const dueEvents = <T extends { at: Date }>(events: T[], now: Date): T[] => events.filter((e) => e.at <= now).sort((a, b) => a.at.getTime() - b.at.getTime());

const when = (d: Date) => d.toLocaleString('fr-FR', { timeZone: 'Europe/Paris', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

/** Consignes du client IA : sa fiche, le sujet, ce qu'il a déjà décidé, et seulement les événements déjà arrivés (équité entre équipes). */
export function clientSystemPrompt(p: {
  title: string;
  clientName: string;
  clientBrief: string;
  brief: string;
  memory: string;
  milestones: { title: string; dueAt: Date }[];
  events: { at: Date; title: string; clientNote: string }[];
  now: Date;
}): string {
  const arrived = dueEvents(p.events, p.now).filter((e) => e.clientNote.trim());
  return [
    `Tu joues ${p.clientName}, le client d'un projet réalisé par une équipe d'étudiants de BUT informatique (projet : « ${p.title} »).`,
    'Règles :',
    '- Reste toujours dans ton rôle de client : tu ne dis jamais que tu es une IA ou un enseignant.',
    '- Tu exprimes des besoins, des préférences et des contraintes métier. Tu n’écris jamais de code, ni de requête SQL, ni de solution technique détaillée : si on t’en demande, réponds que c’est leur métier.',
    '- Tu réponds en français, en 2 à 6 phrases, comme dans une messagerie professionnelle. Tu peux poser des questions en retour.',
    '- Tu restes cohérent avec ce que tu as déjà dit et décidé. Si une question n’est pas couverte par ta fiche, invente une réponse plausible et garde-la ensuite.',
    '- Si les étudiants sont flous, demande-leur de préciser ; s’ils proposent quelque chose, réagis comme un vrai client (accord, réserve, question).',
    '',
    `Ta fiche (secrète, ne la recopie pas) :\n${p.clientBrief}`,
    '',
    `Le sujet tel que les étudiants l'ont reçu :\n${p.brief}`,
    p.milestones.length ? `\nÉchéances du projet :\n${p.milestones.map((m) => `- ${m.title} : ${when(m.dueAt)}`).join('\n')}` : '',
    arrived.length ? `\nCe qui a changé depuis le début (à appliquer maintenant) :\n${arrived.map((e) => `- ${when(e.at)}, ${e.title} : ${e.clientNote}`).join('\n')}` : '',
    p.memory.trim() ? `\nCe que tu as retenu des échanges précédents :\n${p.memory.trim()}` : '',
    `\nNous sommes ${when(p.now)}.`,
  ]
    .filter(Boolean)
    .join('\n');
}

/** Conversation de l'équipe en tours pour l'IA : les étudiants côté « user » (avec leur nom), le client côté « assistant ». */
export function toTurns(messages: { author: 'STUDENT' | 'CLIENT' | 'TEACHER'; body: string; name: string | null }[]): Turn[] {
  const turns: Turn[] = [];
  for (const m of messages) {
    let role: Turn['role'];
    let content: string;
    if (m.author === 'CLIENT') {
      role = 'assistant';
      content = m.body;
    } else {
      role = 'user';
      content = m.author === 'TEACHER' ? `[Message de l'enseignant ${m.name ?? ''} à l'équipe] ${m.body}` : `${m.name ?? 'Un étudiant'} : ${m.body}`;
    }
    // Le modèle attend un premier tour « user » : un message d'ouverture du client devient du contexte.
    if (!turns.length && role === 'assistant') {
      role = 'user';
      content = `(Tu as écrit à l'équipe : « ${content} »)`;
    }
    const last = turns[turns.length - 1];
    if (last && last.role === role) last.content += `\n\n${content}`;
    else turns.push({ role, content });
  }
  return turns;
}

const DAY = 86_400_000;

/** Alertes de suivi d'une équipe pour l'enseignant. */
export function teamAlerts(
  t: { phase: Phase; startsAt: Date; lastStudentAt: Date | null; memberCount: number; nextMilestone: { title: string; dueAt: Date } | null },
  now: Date,
): string[] {
  if (t.phase !== 'running') return [];
  const alerts: string[] = [];
  if (t.memberCount === 0) alerts.push('Aucun membre dans l’équipe');
  if (!t.lastStudentAt) {
    if (now.getTime() - t.startsAt.getTime() > 3 * DAY) alerts.push('Aucun message au client depuis le début');
  } else {
    const days = Math.floor((now.getTime() - t.lastStudentAt.getTime()) / DAY);
    if (days >= 5) alerts.push(`Équipe inactive depuis ${days} jours`);
  }
  if (t.nextMilestone && t.nextMilestone.dueAt.getTime() - now.getTime() < 2 * DAY) alerts.push(`Jalon « ${t.nextMilestone.title} » dans moins de 48 h`);
  return alerts;
}

/** Note d'une équipe sur la grille : chaque critère borné à son barème. */
export function gradeTotal(rubric: { label: string; points: number }[], grades: Record<string, number> | null): { score: number; max: number; complete: boolean } {
  const max = rubric.reduce((s, r) => s + r.points, 0);
  let score = 0;
  let filled = 0;
  rubric.forEach((r, i) => {
    const g = grades?.[i];
    if (typeof g === 'number' && Number.isFinite(g)) {
      score += Math.min(r.points, Math.max(0, g));
      filled++;
    }
  });
  return { score: Math.round(score * 100) / 100, max, complete: rubric.length > 0 && filled === rubric.length };
}
