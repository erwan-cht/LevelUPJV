import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, EyeOff, Flag, Lock, MessageSquare, Pin, Plus, Search } from 'lucide-react';
import { api, useApi } from '../../api';
import PageState from '../../components/PageState';
import { AuthorName, FORUM_SUBJECTS, useForumBase, type ForumAuthor } from '../../components/forum/ForumShared';
import { Card, PageTitle, Tabs, buttonOutline, buttonPrimary, inputClass } from '../../components/ui';
import { formatWhen } from '../../format';

interface ThreadItem {
  id: number;
  title: string;
  excerpt: string;
  subjectLabel: string;
  challenge: { id: number; title: string } | null;
  author: ForumAuthor;
  answerCount: number;
  score: number;
  resolved: boolean;
  pinned: boolean;
  locked: boolean;
  hidden: boolean;
  following: boolean;
  unread: boolean;
  lastActivityAt: string;
}

interface Report {
  id: number;
  reason: string;
  reporter: string;
  createdAt: string;
  kind: 'thread' | 'post';
  threadId: number | null;
  threadTitle: string;
  excerpt: string;
  hidden: boolean;
}

type Filter = 'all' | 'unanswered' | 'unresolved' | 'resolved' | 'mine' | 'following' | 'reports';

/** Forum : questions des étudiants, réponses des camarades et des enseignants. */
export default function Forum() {
  const base = useForumBase();
  const staff = base !== '/forum';
  const [filter, setFilter] = useState<Filter>('all');
  const [subject, setSubject] = useState('');
  const [sort, setSort] = useState<'recent' | 'top'>('recent');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  // Recherche 300 ms après la dernière frappe.
  useEffect(() => {
    const t = window.setTimeout(() => {
      setQuery(q.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(t);
  }, [q]);

  const params = new URLSearchParams({ filter, sort, page: String(page), ...(subject ? { subject } : {}), ...(query ? { q: query } : {}) });
  const list = useApi<{ total: number; page: number; pages: number; items: ThreadItem[] }>(filter === 'reports' ? null : `/forum/threads?${params}`);

  const tabs: { id: Filter; label: string }[] = [
    { id: 'all', label: 'Tous' },
    { id: 'unanswered', label: 'Sans réponse' },
    { id: 'unresolved', label: 'Non résolus' },
    { id: 'resolved', label: 'Résolus' },
    { id: 'mine', label: 'Mes sujets' },
    { id: 'following', label: 'Suivis' },
    ...(staff ? [{ id: 'reports' as const, label: 'Signalements' }] : []),
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageTitle
          title="Forum"
          subtitle={staff ? 'Les questions des étudiants : répondez, marquez la bonne réponse, modérez.' : 'Pose tes questions sur les cours et les défis, et aide les autres.'}
        />
        <Link to={`${base}/nouveau`} className={buttonPrimary}>
          <Plus className="h-4 w-4" aria-hidden="true" /> Poser une question
        </Link>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="overflow-x-auto">
          <Tabs
            tabs={tabs}
            value={filter}
            onChange={(f) => {
              setFilter(f);
              setPage(1);
            }}
          />
        </div>
        {filter !== 'reports' && (
          <>
            <label className="sr-only" htmlFor="forum-matiere">
              Matière
            </label>
            <select
              id="forum-matiere"
              value={subject}
              onChange={(e) => {
                setSubject(e.target.value);
                setPage(1);
              }}
              className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs"
            >
              <option value="">Toutes les matières</option>
              {FORUM_SUBJECTS.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
              <option value="GENERAL">Général</option>
            </select>
            <label className="sr-only" htmlFor="forum-tri">
              Tri
            </label>
            <select id="forum-tri" value={sort} onChange={(e) => setSort(e.target.value as 'recent' | 'top')} className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs">
              <option value="recent">Activité récente</option>
              <option value="top">Les plus utiles</option>
            </select>
          </>
        )}
      </div>

      {filter === 'reports' ? (
        <Reports base={base} />
      ) : (
        <>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden="true" />
            <label htmlFor="forum-recherche" className="sr-only">
              Rechercher dans le forum
            </label>
            <input id="forum-recherche" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher une question… (ex. GROUP BY, masque, flexbox)" className={`${inputClass} pl-9`} />
          </div>

          <PageState loading={list.loading} error={list.error} onRetry={() => void list.reload()}>
            {list.data?.items.length === 0 ? (
              <Card>
                <p className="text-sm text-muted">
                  {query ? `Aucune question ne contient « ${query} ».` : filter === 'all' ? 'Aucune question pour l’instant : lance la première !' : 'Aucune question ici.'}
                </p>
              </Card>
            ) : (
              <ul className="space-y-2">
                {list.data?.items.map((t) => (
                  <li key={t.id}>
                    <Link to={`${base}/${t.id}`} className={`flex gap-4 rounded-lg bg-white p-4 hover:ring-2 hover:ring-brand/40 ${t.hidden ? 'opacity-60' : ''}`}>
                      <div className="hidden w-16 shrink-0 flex-col items-center gap-1 text-center sm:flex">
                        <span className={`flex w-full flex-col rounded-md px-1 py-1 text-xs ${t.resolved ? 'bg-green-100 text-green-800' : t.answerCount === 0 ? 'bg-amber-50 text-amber-900' : 'bg-slate-100'}`}>
                          <span className="text-base font-bold">{t.answerCount}</span>
                          réponse{t.answerCount > 1 ? 's' : ''}
                        </span>
                        <span className="text-[11px] text-muted">{t.score} vote{t.score > 1 ? 's' : ''}</span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-1.5 font-semibold">
                          {t.pinned && <Pin className="h-3.5 w-3.5 text-brand" aria-label="Épinglé" />}
                          {t.resolved && <CheckCircle2 className="h-4 w-4 text-green-700" aria-label="Résolu" />}
                          {t.locked && <Lock className="h-3.5 w-3.5 text-muted" aria-label="Verrouillé" />}
                          {t.hidden && <EyeOff className="h-3.5 w-3.5 text-red-600" aria-label="Masqué" />}
                          <span className="min-w-0">{t.title}</span>
                          {t.unread && <span className="rounded-full bg-brand px-2 py-0.5 text-[10px] font-bold uppercase text-white">Nouveau</span>}
                        </p>
                        <p className="mt-1 line-clamp-2 text-sm text-muted">{t.excerpt}</p>
                        <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                          <span className="rounded bg-panel px-1.5 py-0.5 font-medium text-navy">{t.subjectLabel}</span>
                          {t.challenge && <span>Défi : {t.challenge.title}</span>}
                          <span>·</span>
                          <AuthorName author={t.author} />
                          <span>· {formatWhen(t.lastActivityAt)}</span>
                          <span className="sm:hidden">
                            · <MessageSquare className="inline h-3 w-3" aria-hidden="true" /> {t.answerCount}
                          </span>
                        </p>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {list.data && list.data.pages > 1 && (
              <nav className="flex items-center justify-center gap-2 text-sm" aria-label="Pages">
                <button onClick={() => setPage((p) => p - 1)} disabled={page <= 1} className={`${buttonOutline} px-3 py-1 text-xs`}>
                  Précédente
                </button>
                <span>
                  Page {list.data.page} / {list.data.pages}
                </span>
                <button onClick={() => setPage((p) => p + 1)} disabled={page >= list.data.pages} className={`${buttonOutline} px-3 py-1 text-xs`}>
                  Suivante
                </button>
              </nav>
            )}
          </PageState>
        </>
      )}
    </div>
  );
}

/** Signalements en attente (enseignants, administrateurs). */
function Reports({ base }: { base: string }) {
  const list = useApi<{ items: Report[] }>('/forum/reports');
  const [error, setError] = useState<string | null>(null);

  const resolve = async (r: Report, action: 'hide' | 'dismiss') => {
    setError(null);
    try {
      await api(`/forum/reports/${r.id}/resolve`, { body: { action } });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action impossible.');
    } finally {
      void list.reload();
    }
  };

  return (
    <PageState loading={list.loading} error={list.error} onRetry={() => void list.reload()}>
      {error && (
        <p role="alert" className="rounded bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      )}
      {list.data?.items.length === 0 ? (
        <Card>
          <p className="text-sm text-muted">Aucun signalement en attente.</p>
        </Card>
      ) : (
        <ul className="space-y-2">
          {list.data?.items.map((r) => (
            <li key={r.id} className="rounded-lg bg-white p-4 text-sm">
              <p className="flex flex-wrap items-center gap-2">
                <Flag className="h-4 w-4 text-red-600" aria-hidden="true" />
                <span className="font-semibold">{r.kind === 'post' ? 'Réponse' : 'Sujet'} signalé{r.kind === 'post' ? 'e' : ''}</span>
                <span className="text-xs text-muted">
                  par {r.reporter} · {formatWhen(r.createdAt)}
                </span>
              </p>
              <p className="mt-1 text-xs">
                Motif : <span className="italic">{r.reason}</span>
              </p>
              <blockquote className="mt-2 border-l-4 border-slate-300 pl-3 text-xs text-muted">{r.excerpt}</blockquote>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {r.threadId && (
                  <Link to={`${base}/${r.threadId}`} className="text-xs font-medium text-brand-ink hover:underline">
                    Voir « {r.threadTitle} »
                  </Link>
                )}
                <span className="flex-1" />
                {!r.hidden && (
                  <button onClick={() => void resolve(r, 'hide')} className="rounded border border-red-600 bg-red-600 px-2 py-1 text-xs font-semibold text-white">
                    Masquer le message
                  </button>
                )}
                <button onClick={() => void resolve(r, 'dismiss')} className="rounded border border-slate-300 px-2 py-1 text-xs">
                  Classer sans suite
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </PageState>
  );
}
