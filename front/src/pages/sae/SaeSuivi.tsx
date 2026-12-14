import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, Archive, ArrowLeft, ArrowRight, CheckCircle2, Clock, ExternalLink, Flag, GitCommitHorizontal, MessageSquare, Pencil, Plus, Send, Settings2, Star, Trash2, Undo2, Users } from 'lucide-react';
import { api, useApi } from '../../api';
import PageState from '../../components/PageState';
import { ClientAvatar, MemberStack, PhaseBadge, StatusBadge, TimeProgress, countdown, eventKindLabel, formatDateTime, type EventKind, type Phase, type SaeStatus } from '../../components/sae/saeShared';
import { Card, CardTitle, buttonPrimary, inputClass } from '../../components/ui';
import { formatWhen } from '../../format';

interface Team {
  id: number;
  name: string;
  group: string | null;
  members: { id: number; name: string }[];
  studentMessages: number;
  lastStudentAt: string | null;
  commits: number;
  lastCommitAt: string | null;
  siteUrl: string | null;
  grade: { score: number; max: number; complete: boolean };
  alerts: string[];
}
interface Data {
  sae: {
    id: number;
    title: string;
    promo: string;
    groups: string[];
    clientName: string;
    status: SaeStatus;
    phase: Phase;
    startsAt: string;
    endsAt: string;
    teamSize: number;
    milestones: { id: number; title: string; dueAt: string }[];
    events: { id: number; at: string; kind: EventKind; title: string; arrived: boolean }[];
  };
  teams: Team[];
  unassigned: { id: number; name: string; group: string | null }[];
}

const light = 'inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20';

/** Suivi d'une SAE par l'enseignant : publication, équipes (formation, déplacements), alertes, notes, scénario. */
export default function SaeSuivi() {
  const { id } = useParams();
  const navigate = useNavigate();
  const data = useApi<Data>(`/sae/manage/${id}`);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [size, setSize] = useState<number | ''>('');
  const [organize, setOrganize] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  /** Action puis relecture silencieuse (sans repasser par « Chargement… »). */
  const run = async (action: () => Promise<unknown>, done?: string) => {
    setError(null);
    setNotice(null);
    try {
      await action();
      if (done) setNotice(done);
      data.setData(await api<Data>(`/sae/manage/${id}`));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action impossible.');
    }
  };
  const setStatus = (status: SaeStatus, done: string) => run(() => api(`/sae/manage/${id}/status`, { body: { status } }), done);
  const move = (userId: number, teamId: number | null) => run(() => api(`/sae/manage/${id}/teams/move`, { body: { userId, teamId } }));

  const d = data.data;
  const alerts = d?.teams.reduce((n, t) => n + t.alerts.length, 0) ?? 0;
  const messages = d?.teams.reduce((n, t) => n + t.studentMessages, 0) ?? 0;
  const graded = d?.teams.filter((t) => t.grade.complete).length ?? 0;
  const next = d?.sae.milestones.find((m) => new Date(m.dueAt).getTime() > Date.now());
  const nextSoon = next && new Date(next.dueAt).getTime() - Date.now() < 2 * 86_400_000;

  return (
    <div className="space-y-5">
      <Link to="/sae" className="inline-flex items-center gap-1 text-sm text-muted hover:text-brand-ink">
        <ArrowLeft className="h-4 w-4" /> Mes SAE
      </Link>
      {notice && (
        <p role="status" className="rounded-lg bg-green-100 px-4 py-2.5 text-sm text-green-800">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-800">
          {error}
        </p>
      )}
      <PageState loading={data.loading && !d} error={data.error} onRetry={() => void data.reload()}>
        {d && (
          <>
            <section className="rounded-2xl bg-navy p-6 text-white shadow-md">
              <div className="flex flex-wrap items-start gap-4">
                <ClientAvatar name={d.sae.clientName} size="lg" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={d.sae.status} />
                    {d.sae.status !== 'DRAFT' && <PhaseBadge phase={d.sae.phase} />}
                  </div>
                  <h1 className="mt-2 text-2xl font-bold">{d.sae.title}</h1>
                  <p className="mt-0.5 text-sm text-slate-300">
                    Client : {d.sae.clientName} · {d.sae.groups.join(' · ')}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link to={`/sae/${d.sae.id}/modifier`} className={light}>
                    <Pencil className="h-3.5 w-3.5" /> Modifier
                  </Link>
                  {d.sae.status === 'DRAFT' && (
                    <button onClick={() => void setStatus('PUBLISHED', 'SAE publiée : les étudiants la voient dans leur espace SAE.')} className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover">
                      <Send className="h-3.5 w-3.5" /> Publier
                    </button>
                  )}
                  {d.sae.status === 'PUBLISHED' && (
                    <>
                      <button onClick={() => void setStatus('DRAFT', 'SAE repassée en préparation : les étudiants ne la voient plus.')} className={light}>
                        <Undo2 className="h-3.5 w-3.5" /> Dépublier
                      </button>
                      <button onClick={() => void setStatus('ARCHIVED', 'SAE archivée : conversations en lecture seule.')} className={light}>
                        <Archive className="h-3.5 w-3.5" /> Archiver
                      </button>
                    </>
                  )}
                  {d.sae.status === 'ARCHIVED' && (
                    <button onClick={() => void setStatus('PUBLISHED', 'SAE de nouveau publiée.')} className={light}>
                      <Undo2 className="h-3.5 w-3.5" /> Désarchiver
                    </button>
                  )}
                  {confirmDelete ? (
                    <>
                      <button onClick={() => void run(() => api(`/sae/manage/${id}`, { method: 'DELETE' }).then(() => navigate('/sae')))} className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white">
                        Supprimer définitivement
                      </button>
                      <button onClick={() => setConfirmDelete(false)} className={light}>
                        Annuler
                      </button>
                    </>
                  ) : (
                    <button onClick={() => setConfirmDelete(true)} className={`${light} hover:bg-red-600`} aria-label="Supprimer la SAE">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
              <div className="mt-5">
                <TimeProgress startsAt={d.sae.startsAt} endsAt={d.sae.endsAt} milestones={d.sae.milestones} dark />
              </div>
            </section>

            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Kpi icon={<Users className="h-5 w-5" />} label="Équipes" value={String(d.teams.length)} sub={`${d.teams.reduce((n, t) => n + t.members.length, 0)} étudiants`} />
              <Kpi icon={<MessageSquare className="h-5 w-5" />} label="Messages au client" value={String(messages)} sub={`${d.teams.filter((t) => t.studentMessages > 0).length} équipe(s) ont écrit`} />
              <Kpi icon={<AlertTriangle className="h-5 w-5" />} label="Alertes" value={String(alerts)} sub={alerts ? 'à regarder' : 'tout va bien'} tone={alerts ? 'warn' : 'ok'} />
              <Kpi icon={<Star className="h-5 w-5" />} label="Notées" value={`${graded} / ${d.teams.length}`} sub="grille complète" />
            </div>

            {nextSoon && next && (
              <p className="flex items-center gap-2 rounded-xl bg-brand-light px-4 py-3 text-sm text-brand-ink">
                <Flag className="h-4 w-4 shrink-0" aria-hidden="true" /> Jalon « <strong>{next.title}</strong> » {countdown(next.dueAt)} pour toutes les équipes ({formatDateTime(next.dueAt)}).
              </p>
            )}

            <div className="grid gap-5 lg:grid-cols-[1fr_19rem]">
              <section className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-semibold">Équipes</h2>
                  <button onClick={() => setOrganize((o) => !o)} className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${organize ? 'border-navy bg-navy text-white' : 'border-slate-300 bg-white'}`}>
                    <Settings2 className="h-3.5 w-3.5" /> {organize ? 'Terminer' : 'Organiser les équipes'}
                  </button>
                </div>

                {(organize || d.teams.length === 0) && (
                  <Card>
                    <div className="flex flex-wrap items-center gap-3 text-sm">
                      <span className="font-medium">Former automatiquement</span>
                      <label className="flex items-center gap-2 text-xs text-muted">
                        étudiants par équipe
                        <input type="number" min={1} max={8} value={size === '' ? d.sae.teamSize : size} onChange={(e) => setSize(Number(e.target.value) || '')} className={`${inputClass} w-16 py-1`} />
                      </label>
                      <button onClick={() => void run(() => api(`/sae/manage/${id}/teams`, { body: { size: size || d.sae.teamSize } }), 'Équipes formées dans l’ordre alphabétique, groupe par groupe.')} className={`${buttonPrimary} px-3 py-1.5 text-xs`}>
                        <Users className="h-3.5 w-3.5" /> {d.teams.length ? 'Reformer' : 'Former les équipes'}
                      </button>
                      {d.teams.length > 0 && (
                        <button onClick={() => void run(() => api(`/sae/manage/${id}/teams/new`, { body: {} }))} className="inline-flex items-center gap-1 text-xs font-semibold text-brand-ink hover:underline">
                          <Plus className="h-3.5 w-3.5" /> Ajouter une équipe vide
                        </button>
                      )}
                    </div>
                    <p className="mt-2 text-xs text-muted">Reformer n’est possible que tant qu’aucune équipe n’a écrit au client. Ensuite, déplacez les étudiants un par un.</p>
                  </Card>
                )}

                <ul className="grid gap-4 md:grid-cols-2">
                  {d.teams.map((t) => (
                    <li key={t.id} className={`flex flex-col rounded-2xl bg-white p-5 shadow-sm ring-1 ${t.alerts.length ? 'ring-amber-300' : 'ring-slate-200'}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="font-semibold">{t.name}</h3>
                          {t.group && <p className="text-xs text-muted">{t.group}</p>}
                        </div>
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${t.grade.complete ? 'bg-green-100 text-green-800' : 'bg-slate-100 text-muted'}`}>
                          {t.grade.complete ? `${t.grade.score} / ${t.grade.max}` : 'non notée'}
                        </span>
                      </div>

                      {organize ? (
                        <ul className="mt-3 space-y-1.5">
                          {t.members.map((m) => (
                            <li key={m.id} className="flex items-center justify-between gap-2 rounded-lg bg-page px-3 py-1.5 text-sm">
                              {m.name}
                              <select
                                aria-label={`Déplacer ${m.name}`}
                                value={t.id}
                                onChange={(e) => void move(m.id, e.target.value === '' ? null : Number(e.target.value))}
                                className="rounded-md border border-slate-300 bg-white px-1 py-0.5 text-xs"
                              >
                                {d.teams.map((o) => (
                                  <option key={o.id} value={o.id}>
                                    {o.id === t.id ? o.name : `→ ${o.name}`}
                                  </option>
                                ))}
                                <option value="">retirer</option>
                              </select>
                            </li>
                          ))}
                          {t.members.length === 0 && (
                            <li className="flex items-center justify-between text-xs text-muted">
                              Aucun membre.
                              {t.studentMessages === 0 && (
                                <button onClick={() => void run(() => api(`/sae/manage/${id}/teams/${t.id}`, { method: 'DELETE' }))} className="inline-flex items-center gap-1 text-red-600 hover:underline">
                                  <Trash2 className="h-3.5 w-3.5" /> Supprimer
                                </button>
                              )}
                            </li>
                          )}
                        </ul>
                      ) : (
                        <div className="mt-3 flex items-center gap-2">
                          <MemberStack names={t.members.map((m) => m.name)} />
                          <span className="truncate text-xs text-muted">{t.members.map((m) => m.name.split(' ')[0]).join(', ') || 'Aucun membre'}</span>
                        </div>
                      )}

                      <p className="mt-3 text-xs text-muted">
                        <MessageSquare className="mr-1 inline h-3.5 w-3.5" aria-hidden="true" />
                        {t.studentMessages} message{t.studentMessages > 1 ? 's' : ''} · {t.lastStudentAt ? `dernier ${formatWhen(t.lastStudentAt).toLowerCase()}` : 'aucun échange'}
                      </p>
                      <p className="mt-1 text-xs text-muted">
                        <GitCommitHorizontal className="mr-1 inline h-3.5 w-3.5" aria-hidden="true" />
                        {t.commits} commit{t.commits > 1 ? 's' : ''} · {t.lastCommitAt ? `dernier ${formatWhen(t.lastCommitAt).toLowerCase()}` : 'dépôt vide'}
                      </p>
                      {t.siteUrl && (
                        <a href={t.siteUrl} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-brand-ink hover:underline">
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /> Voir le site
                        </a>
                      )}
                      {t.alerts.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {t.alerts.map((a) => (
                            <span key={a} className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900">
                              <AlertTriangle className="h-3 w-3" aria-hidden="true" /> {a}
                            </span>
                          ))}
                        </div>
                      )}
                      <Link to={`/sae/equipe/${t.id}`} className="group mt-auto flex items-center justify-end gap-1 pt-4 text-sm font-semibold text-brand-ink">
                        Ouvrir la conversation <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
                      </Link>
                    </li>
                  ))}
                </ul>

                {d.unassigned.length > 0 && d.teams.length > 0 && (
                  <Card>
                    <h3 className="flex items-center gap-1.5 text-sm font-semibold text-amber-900">
                      <AlertTriangle className="h-4 w-4" aria-hidden="true" /> Sans équipe ({d.unassigned.length})
                    </h3>
                    <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
                      {d.unassigned.map((s) => (
                        <li key={s.id} className="flex items-center justify-between gap-2 rounded-lg bg-amber-50 px-3 py-1.5 text-sm">
                          <span>
                            {s.name} {s.group && <span className="text-xs text-muted">· {s.group}</span>}
                          </span>
                          <select aria-label={`Placer ${s.name}`} value="" onChange={(e) => e.target.value && void move(s.id, Number(e.target.value))} className="rounded-md border border-slate-300 bg-white px-1 py-0.5 text-xs">
                            <option value="">placer…</option>
                            {d.teams.map((o) => (
                              <option key={o.id} value={o.id}>
                                {o.name}
                              </option>
                            ))}
                          </select>
                        </li>
                      ))}
                    </ul>
                  </Card>
                )}
              </section>

              <aside className="space-y-4">
                <Card>
                  <CardTitle>Jalons</CardTitle>
                  <ol className="mt-3 space-y-3 text-sm">
                    {d.sae.milestones.map((m) => {
                      const passed = new Date(m.dueAt).getTime() <= Date.now();
                      return (
                        <li key={m.id} className="flex gap-2.5">
                          <Flag className={`mt-0.5 h-4 w-4 shrink-0 ${passed ? 'text-muted' : 'text-brand'}`} aria-hidden="true" />
                          <span>
                            <span className={`font-medium ${passed ? 'text-muted line-through' : ''}`}>{m.title}</span>
                            <span className="block text-xs text-muted">
                              {formatDateTime(m.dueAt)} · {countdown(m.dueAt)}
                            </span>
                          </span>
                        </li>
                      );
                    })}
                    {d.sae.milestones.length === 0 && <li className="text-xs text-muted">Aucun jalon.</li>}
                  </ol>
                </Card>
                <Card>
                  <CardTitle>Scénario</CardTitle>
                  <ol className="relative mt-3 space-y-4 border-l-2 border-slate-200 pl-5 text-sm">
                    {d.sae.events.map((e) => (
                      <li key={e.id} className="relative">
                        <span className="absolute -left-[1.85rem] top-0 flex h-5 w-5 items-center justify-center rounded-full bg-white">
                          {e.arrived ? <CheckCircle2 className="h-5 w-5 text-green-700" aria-label="Arrivé" /> : <Clock className="h-5 w-5 text-muted" aria-label="À venir" />}
                        </span>
                        <span className="font-medium">{e.title}</span>
                        <span className="block text-xs text-muted">
                          {eventKindLabel[e.kind]} · {formatDateTime(e.at)}
                        </span>
                      </li>
                    ))}
                    {d.sae.events.length === 0 && <li className="text-xs text-muted">Aucun événement.</li>}
                  </ol>
                </Card>
              </aside>
            </div>
          </>
        )}
      </PageState>
    </div>
  );
}

function Kpi({ icon, label, value, sub, tone }: { icon: ReactNode; label: string; value: string; sub: string; tone?: 'warn' | 'ok' }) {
  const color = tone === 'warn' ? 'bg-amber-50 text-amber-700' : tone === 'ok' ? 'bg-green-50 text-green-700' : 'bg-brand-light text-brand';
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${color}`}>{icon}</span>
      <span className="min-w-0">
        <span className="block text-xl font-bold leading-tight">{value}</span>
        <span className="block truncate text-xs text-muted">
          {label} · {sub}
        </span>
      </span>
    </div>
  );
}
