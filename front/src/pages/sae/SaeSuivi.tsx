import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, Archive, CheckCircle2, Clock, Eye, Pencil, Plus, Send, Trash2, Undo2, Users } from 'lucide-react';
import { api, useApi } from '../../api';
import PageState from '../../components/PageState';
import { PhaseBadge, StatusBadge, eventKindLabel, formatDateTime, type EventKind, type Phase, type SaeStatus } from '../../components/sae/saeShared';
import { Card, CardTitle, buttonOutline, buttonPrimary, inputClass } from '../../components/ui';
import { formatWhen } from '../../format';

interface Team {
  id: number;
  name: string;
  group: string | null;
  members: { id: number; name: string }[];
  studentMessages: number;
  lastStudentAt: string | null;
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

/** Suivi d'une SAE par l'enseignant : publication, équipes (formation, déplacements), alertes, notes, scénario. */
export default function SaeSuivi() {
  const { id } = useParams();
  const navigate = useNavigate();
  const data = useApi<Data>(`/sae/manage/${id}`);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [size, setSize] = useState<number | ''>('');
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
  const move = (userId: number, teamId: number | null) => run(() => api(`/sae/manage/${id}/teams/move`, { body: { userId, teamId } }));

  const d = data.data;
  const alerts = d?.teams.reduce((n, t) => n + t.alerts.length, 0) ?? 0;

  return (
    <div className="space-y-5">
      <Link to="/sae" className={`${buttonOutline} px-3 py-1.5 text-xs`}>
        <ArrowLeft className="h-3.5 w-3.5" /> Mes SAE
      </Link>
      {notice && (
        <p role="status" className="rounded bg-green-100 px-3 py-2 text-sm text-green-800">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      )}
      <PageState loading={data.loading && !d} error={data.error} onRetry={() => void data.reload()}>
        {d && (
          <>
            <Card>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h1 className="text-xl font-semibold">{d.sae.title}</h1>
                  <p className="mt-1 text-sm text-muted">
                    {d.sae.groups.join(', ')} · client : {d.sae.clientName}
                  </p>
                  <p className="text-sm text-muted">
                    Du {formatDateTime(d.sae.startsAt)} au {formatDateTime(d.sae.endsAt)}
                  </p>
                  <p className="mt-2 flex gap-2">
                    <StatusBadge status={d.sae.status} />
                    {d.sae.status !== 'DRAFT' && <PhaseBadge phase={d.sae.phase} />}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link to={`/sae/${d.sae.id}/modifier`} className={`${buttonOutline} px-3 py-1.5 text-xs`}>
                    <Pencil className="h-3.5 w-3.5" /> Modifier
                  </Link>
                  {d.sae.status === 'DRAFT' && (
                    <button onClick={() => void run(() => api(`/sae/manage/${id}/status`, { body: { status: 'PUBLISHED' } }), 'SAE publiée : les étudiants la voient dans leur espace SAE.')} className={`${buttonPrimary} px-3 py-1.5 text-xs`}>
                      <Send className="h-3.5 w-3.5" /> Publier
                    </button>
                  )}
                  {d.sae.status === 'PUBLISHED' && (
                    <>
                      <button onClick={() => void run(() => api(`/sae/manage/${id}/status`, { body: { status: 'DRAFT' } }), 'SAE repassée en préparation : les étudiants ne la voient plus.')} className={`${buttonOutline} px-3 py-1.5 text-xs`}>
                        <Undo2 className="h-3.5 w-3.5" /> Dépublier
                      </button>
                      <button onClick={() => void run(() => api(`/sae/manage/${id}/status`, { body: { status: 'ARCHIVED' } }), 'SAE archivée : conversations en lecture seule.')} className={`${buttonOutline} px-3 py-1.5 text-xs`}>
                        <Archive className="h-3.5 w-3.5" /> Archiver
                      </button>
                    </>
                  )}
                  {d.sae.status === 'ARCHIVED' && (
                    <button onClick={() => void run(() => api(`/sae/manage/${id}/status`, { body: { status: 'PUBLISHED' } }))} className={`${buttonOutline} px-3 py-1.5 text-xs`}>
                      <Undo2 className="h-3.5 w-3.5" /> Désarchiver
                    </button>
                  )}
                  {confirmDelete ? (
                    <>
                      <button onClick={() => void run(() => api(`/sae/manage/${id}`, { method: 'DELETE' }).then(() => navigate('/sae')))} className="rounded border border-red-600 bg-red-600 px-3 py-1.5 text-xs font-semibold text-white">
                        Supprimer définitivement
                      </button>
                      <button onClick={() => setConfirmDelete(false)} className={`${buttonOutline} px-3 py-1.5 text-xs`}>
                        Annuler
                      </button>
                    </>
                  ) : (
                    <button onClick={() => setConfirmDelete(true)} className="inline-flex items-center gap-1 rounded border border-red-600 px-3 py-1.5 text-xs text-red-600">
                      <Trash2 className="h-3.5 w-3.5" /> Supprimer
                    </button>
                  )}
                </div>
              </div>
            </Card>

            <div className="grid gap-5 lg:grid-cols-[1fr_20rem]">
              <section className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-semibold">
                    Équipes ({d.teams.length}){alerts > 0 && <span className="ml-2 text-sm font-normal text-amber-800">· {alerts} alerte{alerts > 1 ? 's' : ''}</span>}
                  </h2>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <label className="flex items-center gap-1">
                      Par
                      <input type="number" min={1} max={8} value={size === '' ? d.sae.teamSize : size} onChange={(e) => setSize(Number(e.target.value) || '')} className={`${inputClass} w-16 py-1`} />
                    </label>
                    <button onClick={() => void run(() => api<{ teams: number }>(`/sae/manage/${id}/teams`, { body: { size: size || d.sae.teamSize } }), 'Équipes formées dans l’ordre alphabétique, groupe par groupe.')} className={`${buttonPrimary} px-3 py-1 text-xs`}>
                      <Users className="h-3.5 w-3.5" /> {d.teams.length ? 'Reformer les équipes' : 'Former les équipes'}
                    </button>
                    <button onClick={() => void run(() => api(`/sae/manage/${id}/teams/new`, { body: {} }))} className={`${buttonOutline} px-3 py-1 text-xs`}>
                      <Plus className="h-3.5 w-3.5" /> Équipe vide
                    </button>
                  </div>
                </div>

                {d.teams.length === 0 && (
                  <Card>
                    <p className="text-sm text-muted">Aucune équipe : formez-les automatiquement, puis ajustez en déplaçant les étudiants.</p>
                  </Card>
                )}
                <ul className="space-y-3">
                  {d.teams.map((t) => (
                    <li key={t.id} className={`rounded-lg bg-white p-4 ${t.alerts.length ? 'ring-1 ring-amber-400' : ''}`}>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <h3 className="font-semibold">{t.name}</h3>
                        {t.group && <span className="text-xs text-muted">{t.group}</span>}
                        <span className="flex-1" />
                        <span className="text-xs text-muted">
                          {t.studentMessages} message{t.studentMessages > 1 ? 's' : ''} au client · {t.lastStudentAt ? `dernier ${formatWhen(t.lastStudentAt).toLowerCase()}` : 'aucun'}
                        </span>
                        <span className={`text-xs font-semibold ${t.grade.complete ? 'text-green-800' : 'text-muted'}`}>
                          {t.grade.complete ? `${t.grade.score} / ${t.grade.max}` : 'non notée'}
                        </span>
                        <Link to={`/sae/equipe/${t.id}`} className={`${buttonOutline} px-2 py-1 text-xs`}>
                          <Eye className="h-3.5 w-3.5" /> Ouvrir
                        </Link>
                        {t.studentMessages === 0 && t.members.length === 0 && (
                          <button onClick={() => void run(() => api(`/sae/manage/${id}/teams/${t.id}`, { method: 'DELETE' }))} aria-label={`Supprimer ${t.name}`} className="text-red-600">
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                      {t.alerts.length > 0 && (
                        <ul className="mt-2 space-y-0.5">
                          {t.alerts.map((a) => (
                            <li key={a} className="flex items-center gap-1.5 text-xs text-amber-900">
                              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" /> {a}
                            </li>
                          ))}
                        </ul>
                      )}
                      <ul className="mt-2 flex flex-wrap gap-2">
                        {t.members.map((m) => (
                          <li key={m.id} className="flex items-center gap-1 rounded-full bg-panel py-0.5 pl-3 pr-1 text-xs">
                            {m.name}
                            <select
                              aria-label={`Déplacer ${m.name}`}
                              value={t.id}
                              onChange={(e) => void move(m.id, e.target.value === '' ? null : Number(e.target.value))}
                              className="rounded-full border-0 bg-white py-0.5 text-[11px]"
                            >
                              {d.teams.map((o) => (
                                <option key={o.id} value={o.id}>
                                  {o.id === t.id ? 'déplacer…' : `→ ${o.name}`}
                                </option>
                              ))}
                              <option value="">retirer</option>
                            </select>
                          </li>
                        ))}
                        {t.members.length === 0 && <li className="text-xs text-muted">Aucun membre.</li>}
                      </ul>
                    </li>
                  ))}
                </ul>

                {d.unassigned.length > 0 && d.teams.length > 0 && (
                  <Card>
                    <h3 className="text-sm font-semibold">Sans équipe ({d.unassigned.length})</h3>
                    <ul className="mt-2 flex flex-wrap gap-2">
                      {d.unassigned.map((s) => (
                        <li key={s.id} className="flex items-center gap-1 rounded-full bg-amber-50 py-0.5 pl-3 pr-1 text-xs">
                          {s.name}
                          <select aria-label={`Placer ${s.name}`} value="" onChange={(e) => e.target.value && void move(s.id, Number(e.target.value))} className="rounded-full border-0 bg-white py-0.5 text-[11px]">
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

              <aside className="space-y-5">
                <Card>
                  <CardTitle>Jalons</CardTitle>
                  <ul className="mt-2 space-y-2 text-sm">
                    {d.sae.milestones.map((m) => (
                      <li key={m.id}>
                        <span className="font-medium">{m.title}</span>
                        <span className="block text-xs text-muted">{formatDateTime(m.dueAt)}</span>
                      </li>
                    ))}
                    {d.sae.milestones.length === 0 && <li className="text-xs text-muted">Aucun jalon.</li>}
                  </ul>
                </Card>
                <Card>
                  <CardTitle>Scénario</CardTitle>
                  <ol className="mt-2 space-y-2 text-sm">
                    {d.sae.events.map((e) => (
                      <li key={e.id} className="flex gap-2">
                        {e.arrived ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-green-700" aria-label="Arrivé" /> : <Clock className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-label="À venir" />}
                        <span>
                          <span className="font-medium">{e.title}</span>
                          <span className="block text-xs text-muted">
                            {eventKindLabel[e.kind]} · {formatDateTime(e.at)}
                          </span>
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
