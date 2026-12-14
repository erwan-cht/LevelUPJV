import { Link } from 'react-router-dom';
import { CalendarClock } from 'lucide-react';
import { useApi } from '../api';
import { countdown, formatWhen, type PlannedExam } from './PlannedExams';
import { Card, CardTitle, linkInk } from './ui';

/** Accueil : les trois prochains examens de l'étudiant, avec un lien vers le calendrier complet. */
export default function UpcomingExams() {
  const cal = useApi<{ items: PlannedExam[] }>('/planned-exams');
  const next = cal.data?.items.slice(0, 3) ?? [];

  return (
    <Card>
      <CardTitle>
        <span className="inline-flex items-center gap-2">
          <CalendarClock className="h-4 w-4 text-brand" aria-hidden="true" /> Prochains examens
        </span>
      </CardTitle>
      {cal.loading ? (
        <p className="mt-3 text-sm text-muted">Chargement…</p>
      ) : cal.error ? (
        <p className="mt-3 text-sm text-muted">Calendrier indisponible.</p>
      ) : next.length === 0 ? (
        <p className="mt-3 text-sm text-muted">Aucun examen prévu.</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {next.map((e) => (
            <li key={e.id} className="rounded-md bg-white px-3 py-2 text-sm">
              <p className="font-medium">{e.title}</p>
              <p className="text-xs text-muted">
                {formatWhen(e.startsAt)} · <span className="font-semibold text-brand-ink">{countdown(e.startsAt, e.durationMin)}</span>
                {e.room && ` · ${e.room}`}
              </p>
            </li>
          ))}
        </ul>
      )}
      <Link to="/calendrier" className={`${linkInk} mt-3 inline-block text-sm`}>
        Voir le calendrier
      </Link>
    </Card>
  );
}
