import { useEffect, useState } from 'react';
import { Search, X } from 'lucide-react';
import { useApi } from '../api';
import { useCourseSearch } from '../courseSearch';
import { subjects } from '../subjects';
import CoursePanel, { type CourseInfo } from './CoursePanel';
import { inputClass } from './ui';

/** Cours et page affichés. `id` null : le premier cours de la bibliothèque. */
export interface CourseView {
  id: string | null;
  page: number;
}

/**
 * Toute la bibliothèque de cours en tiroir, par-dessus un exercice : l'étudiant change de cours, cherche une notion dans
 * tous les cours et lit n'importe quelle page. Un clic à côté ou Échap le referme.
 */
export default function CourseLibraryDrawer({
  view,
  onView,
  onClose,
  onExplain,
}: {
  view: CourseView;
  onView: (view: CourseView) => void;
  onClose: () => void;
  /** Demande à l'assistant d'expliquer la diapositive affichée. */
  onExplain?: (course: string, page: number) => void;
}) {
  const list = useApi<{ items: CourseInfo[] }>('/courses');
  const [q, setQ] = useState('');
  const { hits, searching } = useCourseSearch(q);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const items = list.data?.items ?? [];
  const course = items.find((c) => c.id === view.id) ?? items[0] ?? null;
  // Matières dans l'ordre habituel, puis celles qui n'y figureraient pas.
  const groups = [...subjects, ...new Set(items.map((c) => c.subjectLabel ?? 'Autres'))].filter((s, i, all) => all.indexOf(s) === i);

  const go = (id: string, page: number) => {
    onView({ id, page });
    setQ('');
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={onClose}>
      <div className="flex h-full w-[min(600px,100vw)] flex-col gap-2 p-3" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Cours">
        <div className="space-y-2 rounded-lg bg-white p-3 shadow">
          <div className="flex items-center gap-2">
            <label htmlFor="cours-choix" className="sr-only">
              Cours affiché
            </label>
            <select
              id="cours-choix"
              value={course?.id ?? ''}
              onChange={(e) => go(e.target.value, 1)}
              disabled={items.length === 0}
              className={`${inputClass} min-w-0 flex-1 py-1.5 text-sm`}
            >
              {groups.map((g) => {
                const mine = items.filter((c) => (c.subjectLabel ?? 'Autres') === g);
                return (
                  mine.length > 0 && (
                    <optgroup key={g} label={g}>
                      {mine.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title}
                        </option>
                      ))}
                    </optgroup>
                  )
                );
              })}
            </select>
            {!course && (
              <button onClick={onClose} aria-label="Fermer le cours" className="rounded p-1 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden="true" />
            <label htmlFor="cours-tiroir-recherche" className="sr-only">
              Rechercher dans tous les cours
            </label>
            <input
              id="cours-tiroir-recherche"
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Chercher une notion dans tous les cours…"
              className={`${inputClass} py-1.5 pl-9 text-sm`}
            />
          </div>

          {hits !== null && (
            <div aria-live="polite" className="max-h-56 overflow-y-auto">
              {searching ? (
                <p className="text-xs text-muted">Recherche…</p>
              ) : hits.length === 0 ? (
                <p className="text-xs text-muted">Aucune page ne contient « {q.trim()} ».</p>
              ) : (
                <ul className="space-y-1">
                  {hits.map((h) => (
                    <li key={`${h.id}-${h.page}`}>
                      <button onClick={() => go(h.id, h.page)} className="w-full rounded-md bg-panel px-2 py-1.5 text-left text-xs hover:ring-2 hover:ring-brand/40">
                        <span className="font-medium">{h.title}</span> <span className="text-muted">· p. {h.page}</span>
                        <span className="mt-0.5 block text-muted">{h.snippet}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {list.loading ? (
          <p role="status" className="rounded-lg bg-white p-4 text-sm text-muted">
            Chargement des cours…
          </p>
        ) : list.error ? (
          <p role="alert" className="rounded-lg bg-white p-4 text-sm text-red-700">
            {list.error}
          </p>
        ) : course ? (
          <CoursePanel
            course={course}
            page={Math.min(Math.max(course.id === view.id ? view.page : 1, 1), course.pages)}
            onPage={(page) => onView({ id: course.id, page })}
            onClose={onClose}
            onExplain={onExplain && ((page) => onExplain(course.id, page))}
            className="min-h-0 flex-1"
          />
        ) : (
          <p className="rounded-lg bg-white p-4 text-sm text-muted">Aucun cours n’a encore été déposé par les enseignants.</p>
        )}
      </div>
    </div>
  );
}
