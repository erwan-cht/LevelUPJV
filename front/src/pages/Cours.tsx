import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api, useApi } from '../api';
import CoursePanel, { type CourseInfo } from '../components/CoursePanel';
import PageState from '../components/PageState';
import SubjectLogo from '../components/SubjectLogo';
import { Breadcrumb, PageTitle, inputClass } from '../components/ui';
import { subjects } from '../subjects';
import type { Subject } from '../types';

interface Hit {
  id: string;
  title: string;
  page: number;
  snippet: string;
}

/** Bibliothèque : tous les cours déposés par les enseignants, par matière, avec une recherche dans leur texte. */
export default function Cours() {
  const list = useApi<{ items: CourseInfo[] }>('/courses');
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [open, setOpen] = useState<{ course: CourseInfo; page: number } | null>(null);

  // Recherche à partir de 2 caractères, 300 ms après la dernière frappe.
  useEffect(() => {
    const text = q.trim();
    if (text.length < 2) {
      setHits(null);
      return;
    }
    let cancelled = false;
    const t = window.setTimeout(() => {
      setSearching(true);
      api<{ items: Hit[] }>(`/courses/search?q=${encodeURIComponent(text)}`)
        .then((r) => !cancelled && setHits(r.items))
        .catch(() => !cancelled && setHits([]))
        .finally(() => !cancelled && setSearching(false));
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [q]);

  const items = list.data?.items ?? [];
  const byId = new Map(items.map((c) => [c.id, c]));
  const show = (id: string, page = 1) => {
    const course = byId.get(id);
    if (course) setOpen({ course, page });
  };

  return (
    <div className="space-y-5">
      <Breadcrumb items={[{ label: 'Accueil', to: '/' }, { label: 'Cours' }]} />
      <PageTitle title="Cours" subtitle="Les supports de tes enseignants, rangés par matière." />

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden="true" />
        <label htmlFor="cours-recherche" className="sr-only">Rechercher dans les cours</label>
        <input id="cours-recherche" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher dans les cours… (ex. jointure, GROUP BY)" className={`${inputClass} pl-9`} />
      </div>

      {open && (
        <CoursePanel
          course={open.course}
          page={open.page}
          onPage={(page) => setOpen((o) => o && { ...o, page })}
          onClose={() => setOpen(null)}
          onExplain={(page) =>
            navigate('/assistant', { state: { course: open.course.id, page, ask: `Explique-moi la diapositive p. ${page} du cours, simplement et avec un exemple.` } })
          }
          className="h-[80vh] min-h-[480px]"
        />
      )}

      <PageState loading={list.loading} error={list.error} onRetry={() => void list.reload()}>
        {hits !== null ? (
          <section aria-live="polite">
            <h2 className="text-sm font-semibold">{searching ? 'Recherche…' : `${hits.length} résultat${hits.length > 1 ? 's' : ''}${hits.length === 30 ? ' (les 30 premiers)' : ''}`}</h2>
            {!searching && hits.length === 0 && <p className="mt-2 text-sm text-muted">Aucune page ne contient « {q.trim()} ».</p>}
            <ul className="mt-2 space-y-1.5">
              {hits.map((h) => (
                <li key={`${h.id}-${h.page}`}>
                  <button onClick={() => show(h.id, h.page)} className="w-full rounded-md bg-white px-3 py-2 text-left text-sm hover:ring-2 hover:ring-brand/40">
                    <span className="font-medium">{h.title}</span> <span className="text-xs text-muted">· p. {h.page}</span>
                    <span className="mt-0.5 block text-xs text-muted">{h.snippet}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {subjects.map((s) => {
              const mine = items.filter((c) => c.subjectLabel === s);
              return (
                <section key={s} className="rounded-lg bg-panel p-4">
                  <h2 className="flex items-center gap-2 font-semibold">
                    <SubjectLogo subject={s as Subject} size="h-7 w-7" /> {s}
                  </h2>
                  {mine.length === 0 ? (
                    <p className="mt-3 text-sm text-muted">Aucun cours pour l’instant.</p>
                  ) : (
                    <ul className="mt-3 space-y-1.5">
                      {mine.map((c) => (
                        <li key={c.id}>
                          <button
                            onClick={() => show(c.id)}
                            aria-pressed={open?.course.id === c.id}
                            className={`w-full rounded-md bg-white px-3 py-2 text-left text-sm hover:ring-2 hover:ring-brand/40 ${open?.course.id === c.id ? 'ring-2 ring-brand' : ''}`}
                          >
                            <span className="font-medium">{c.title}</span>
                            <span className="block text-xs text-muted">{c.author ? `${c.author} · ` : ''}{c.pages} pages</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </PageState>
    </div>
  );
}
