import { useState, type FormEvent, type ReactNode } from 'react';
import { CalendarClock, MapPin } from 'lucide-react';
import { buttonPrimary, buttonOutline, inputClass } from './ui';

// Examens prévus (calendrier) : types, affichage d'un examen et formulaire, communs à l'étudiant et à l'enseignant.

export type ExamSubject = 'DATABASES' | 'ALGORITHMICS' | 'WEB_DEV' | 'NETWORKS_SYSTEMS';
export type ExamKind = 'PAPER' | 'ONLINE' | 'ORAL' | 'PROJECT';

export interface PlannedExam {
  id: number;
  title: string;
  subject: ExamSubject;
  subjectLabel: string;
  kind: ExamKind;
  kindLabel: string;
  startsAt: string;
  durationMin: number;
  room: string;
  program: string;
  promo: string;
  groupId: number | null;
  groupName: string | null;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  rejectReason: string;
  proposedByStudent: boolean;
  proposedBy: string | null;
  reviewedBy: string | null;
}

/** Champs du formulaire, tels qu'envoyés à l'API. */
export interface ExamFormValue {
  title: string;
  subject: ExamSubject;
  kind: ExamKind;
  startsAt: string;
  durationMin: number;
  room: string;
  program: string;
}

export const EXAM_SUBJECTS: { key: ExamSubject; label: string }[] = [
  { key: 'DATABASES', label: 'Bases de données' },
  { key: 'ALGORITHMICS', label: 'Algorithmique' },
  { key: 'WEB_DEV', label: 'Développement web' },
  { key: 'NETWORKS_SYSTEMS', label: 'Réseaux & systèmes' },
];

export const EXAM_KINDS: { key: ExamKind; label: string }[] = [
  { key: 'PAPER', label: 'DS sur papier' },
  { key: 'ONLINE', label: 'Examen sur le site' },
  { key: 'ORAL', label: 'Oral' },
  { key: 'PROJECT', label: 'Rendu de projet' },
];

/** « lun. 12 janv. · 10:00 » */
export const formatWhen = (iso: string) => {
  const d = new Date(iso);
  return `${d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })} · ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
};

/** « 2 h », « 1 h 30 », « 45 min » */
export const formatDuration = (min: number) => {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m} min`;
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
};

/** « dans 3 jours », « demain », « aujourd'hui », « en cours » */
export function countdown(iso: string, durationMin: number, now = Date.now()): string {
  const start = new Date(iso).getTime();
  if (start <= now) return now < start + durationMin * 60_000 ? 'en cours' : 'terminé';
  const day = (t: number) => {
    const d = new Date(t);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  };
  const days = Math.round((day(start) - day(now)) / 86_400_000);
  if (days === 0) return 'aujourd’hui';
  if (days === 1) return 'demain';
  return `dans ${days} jours`;
}

/** Valeur d'un champ datetime-local (heure locale) pour une date ISO. */
export function toLocalInput(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Une ligne d'examen : date, matière, type, salle, programme ; `children` : actions ou état, à droite. */
export function ExamRow({ exam, children, scope }: { exam: PlannedExam; children?: ReactNode; scope?: boolean }) {
  return (
    <li className="rounded-md bg-white p-3 text-sm">
      <div className="flex flex-wrap items-start gap-3">
        <div className="w-32 shrink-0">
          <p className="font-semibold">{formatWhen(exam.startsAt)}</p>
          <p className="text-xs text-muted">
            {formatDuration(exam.durationMin)} · {countdown(exam.startsAt, exam.durationMin)}
          </p>
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-medium">{exam.title}</p>
          <p className="text-xs text-muted">
            {exam.subjectLabel} · {exam.kindLabel}
            {scope && ` · ${exam.groupName ?? `toute la promo ${exam.promo}`}`}
            {exam.room && (
              <span className="ml-1 inline-flex items-center gap-0.5">
                · <MapPin className="h-3 w-3" aria-hidden="true" /> {exam.room}
              </span>
            )}
          </p>
          {exam.program && <p className="mt-1 whitespace-pre-line text-xs">Programme : {exam.program}</p>}
        </div>
        {children && <div className="flex shrink-0 flex-wrap items-center gap-1.5">{children}</div>}
      </div>
    </li>
  );
}

/** Demain à 8 h, heure locale : valeur de départ du champ date. */
function tomorrowAt8() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(8, 0, 0, 0);
  return d.toISOString();
}

/**
 * Formulaire d'un examen. `extra` : champs propres à l'appelant (portée : groupe ou promo) placés avant le bouton.
 * `onSubmit` reçoit les champs (date en ISO) ; il lève une erreur dont le message est affiché.
 */
export function ExamForm({
  initial,
  submitLabel,
  extra,
  onSubmit,
  onCancel,
}: {
  initial?: Partial<PlannedExam>;
  submitLabel: string;
  extra?: ReactNode;
  onSubmit: (value: ExamFormValue) => Promise<void>;
  onCancel?: () => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? '');
  const [subject, setSubject] = useState<ExamSubject>(initial?.subject ?? 'DATABASES');
  const [kind, setKind] = useState<ExamKind>(initial?.kind ?? 'PAPER');
  const [when, setWhen] = useState(toLocalInput(initial?.startsAt ?? tomorrowAt8()));
  const [duration, setDuration] = useState(String(initial?.durationMin ?? 120));
  const [room, setRoom] = useState(initial?.room ?? '');
  const [program, setProgram] = useState(initial?.program ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const date = new Date(when);
    if (Number.isNaN(date.getTime())) {
      setError('Indique la date et l’heure de l’examen.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSubmit({ title, subject, kind, startsAt: date.toISOString(), durationMin: Number(duration), room, program });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Enregistrement impossible.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <label className="block text-sm">
        <span className="mb-1 block font-medium">Intitulé</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} minLength={3} maxLength={120} required placeholder="DS de bases de données" className={inputClass} />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Matière</span>
          <select value={subject} onChange={(e) => setSubject(e.target.value as ExamSubject)} className={inputClass}>
            {EXAM_SUBJECTS.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Type</span>
          <select value={kind} onChange={(e) => setKind(e.target.value as ExamKind)} className={inputClass}>
            {EXAM_KINDS.map((k) => (
              <option key={k.key} value={k.key}>
                {k.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Date et heure</span>
          <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} required className={inputClass} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Durée (min)</span>
          <input type="number" min={15} max={600} step={5} value={duration} onChange={(e) => setDuration(e.target.value)} required className={inputClass} />
        </label>
      </div>
      <label className="block text-sm">
        <span className="mb-1 block font-medium">Salle <span className="font-normal text-muted">(facultatif)</span></span>
        <input value={room} onChange={(e) => setRoom(e.target.value)} maxLength={40} placeholder="B12" className={inputClass} />
      </label>
      <label className="block text-sm">
        <span className="mb-1 block font-medium">Programme <span className="font-normal text-muted">(facultatif)</span></span>
        <textarea value={program} onChange={(e) => setProgram(e.target.value)} maxLength={1000} rows={2} placeholder="Chapitres 1 à 5 : jointures, GROUP BY" className={inputClass} />
      </label>
      {extra}
      {error && (
        <p role="alert" className="rounded bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className={`${buttonPrimary} flex-1`}>
          <CalendarClock className="h-4 w-4" aria-hidden="true" /> {busy ? 'Enregistrement…' : submitLabel}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className={buttonOutline}>
            Annuler
          </button>
        )}
      </div>
    </form>
  );
}
