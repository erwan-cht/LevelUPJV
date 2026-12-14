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

const initialsOf = (name: string) =>
  name
    .replace(/^(M\.|Mme|Mlle|Dr)\s+/i, '')
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

/** Avatar du client simulé : initiales sur un dégradé, pour le distinguer des étudiants. */
export function ClientAvatar({ name, size = 'md' }: { name: string; size?: 'sm' | 'md' | 'lg' }) {
  const dim = size === 'lg' ? 'h-14 w-14 text-lg' : size === 'sm' ? 'h-7 w-7 text-[11px]' : 'h-9 w-9 text-xs';
  return (
    <span className={`flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand to-amber-600 font-bold text-white shadow-sm ${dim}`} aria-hidden="true">
      {initialsOf(name) || '?'}
    </span>
  );
}

/** Pile d'initiales des membres d'une équipe. */
export function MemberStack({ names, max = 5, light = false }: { names: string[]; max?: number; light?: boolean }) {
  const shown = names.slice(0, max);
  return (
    <span className="flex items-center" title={names.join(', ')}>
      {shown.map((n, i) => (
        <span
          key={`${n}-${i}`}
          className={`-ml-1.5 flex h-7 w-7 items-center justify-center rounded-full border-2 text-[10px] font-semibold first:ml-0 ${light ? 'border-navy bg-white text-navy' : 'border-white bg-navy text-white'}`}
        >
          {initialsOf(n)}
        </span>
      ))}
      {names.length > max && <span className={`ml-1 text-xs ${light ? 'text-slate-300' : 'text-muted'}`}>+{names.length - max}</span>}
    </span>
  );
}

/** Frise du projet : temps écoulé entre le début et la fin, jalons placés dessus. */
export function TimeProgress({ startsAt, endsAt, milestones = [], dark = false }: { startsAt: string; endsAt: string; milestones?: { title: string; dueAt: string }[]; dark?: boolean }) {
  const start = new Date(startsAt).getTime();
  const end = new Date(endsAt).getTime();
  const now = Date.now();
  const pos = (t: number) => Math.min(100, Math.max(0, ((t - start) / (end - start)) * 100));
  const pct = pos(now);
  const sub = dark ? 'text-slate-300' : 'text-muted';
  const short = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  return (
    <div>
      <div className={`relative h-2 rounded-full ${dark ? 'bg-white/15' : 'bg-slate-200'}`} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label="Avancement dans le temps">
        <div className="h-full rounded-full bg-brand" style={{ width: `${pct}%` }} />
        {milestones.map((m) => {
          const passed = new Date(m.dueAt).getTime() <= now;
          return (
            <span
              key={m.title + m.dueAt}
              title={`${m.title} · ${formatDateTime(m.dueAt)}`}
              className={`absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 ${passed ? 'border-brand bg-brand' : dark ? 'border-white bg-navy' : 'border-navy bg-white'}`}
              style={{ left: `${pos(new Date(m.dueAt).getTime())}%` }}
            />
          );
        })}
      </div>
      <div className={`mt-1.5 flex justify-between text-[11px] ${sub}`}>
        <span>{short(startsAt)}</span>
        <span>{now < start ? 'pas encore commencé' : now > end ? 'terminé' : `${Math.round(pct)} % du temps écoulé`}</span>
        <span>{short(endsAt)}</span>
      </div>
    </div>
  );
}

/** « Aujourd’hui », « Hier », sinon « lundi 14 décembre » : séparateurs de la messagerie. */
export function dayLabel(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const days = Math.round((new Date(today).setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 86_400_000);
  if (days === 0) return 'Aujourd’hui';
  if (days === 1) return 'Hier';
  return d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
}

export const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
