// Espace SAE : types et petits éléments communs aux pages.

export type Phase = 'upcoming' | 'running' | 'ended';
export type SaeStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
export type EventKind = 'REQUIREMENT_CHANGE' | 'INCIDENT' | 'MESSAGE';

export const eventKindLabel: Record<EventKind, string> = {
  REQUIREMENT_CHANGE: 'Changement d’exigence',
  INCIDENT: 'Incident',
  MESSAGE: 'Message',
};

export const statusLabel: Record<SaeStatus, string> = { DRAFT: 'En préparation', PUBLISHED: 'Publiée', ARCHIVED: 'Archivée' };

const phaseStyle: Record<Phase, [string, string]> = {
  upcoming: ['À venir', 'bg-slate-100 text-navy'],
  running: ['En cours', 'bg-green-100 text-green-800'],
  ended: ['Terminée', 'bg-slate-200 text-muted'],
};

export function PhaseBadge({ phase }: { phase: Phase }) {
  const [label, cls] = phaseStyle[phase];
  return <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${cls}`}>{label}</span>;
}

export function StatusBadge({ status }: { status: SaeStatus }) {
  const cls = status === 'PUBLISHED' ? 'bg-brand-light text-brand-ink' : status === 'DRAFT' ? 'bg-amber-50 text-amber-900' : 'bg-slate-200 text-muted';
  return <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${cls}`}>{statusLabel[status]}</span>;
}

/** « lundi 12 janvier, 18:00 ». */
export const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

/** « dans 3 jours », « dans 5 h », « dépassé ». */
export function countdown(iso: string, now = Date.now()): string {
  const ms = new Date(iso).getTime() - now;
  if (ms <= 0) return 'dépassé';
  const h = Math.round(ms / 3_600_000);
  if (h < 1) return 'dans moins d’une heure';
  if (h < 48) return `dans ${h} h`;
  return `dans ${Math.round(h / 24)} jours`;
}

const pad = (n: number) => String(n).padStart(2, '0');
/** ISO → valeur d'un champ `datetime-local` (heure locale). */
export const toLocalInput = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
/** Champ `datetime-local` → ISO (vide si la date est incomplète). */
export const fromLocalInput = (v: string) => {
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString();
};
