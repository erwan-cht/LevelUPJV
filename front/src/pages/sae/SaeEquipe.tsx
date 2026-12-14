import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, Brain, CheckCircle2, Clock, Flag, GraduationCap, Megaphone, RefreshCw, Save, Send } from 'lucide-react';
import { api, useApi } from '../../api';
import Markdown from '../../components/Markdown';
import PageState from '../../components/PageState';
import SaeCode from '../../components/sae/SaeCode';
import SaeSite from '../../components/sae/SaeSite';
import { ClientAvatar, MemberStack, PhaseBadge, TimeProgress, countdown, dayLabel, eventKindLabel, formatDateTime, timeOf, type EventKind, type Phase } from '../../components/sae/saeShared';
import { Card, CardTitle, Tabs, buttonOutline, buttonPrimary, inputClass } from '../../components/ui';

interface Message {
  id: number;
  author: 'STUDENT' | 'CLIENT' | 'TEACHER';
  name: string;
  mine: boolean;
  body: string;
  event: { kind: EventKind; title: string } | null;
  isNew: boolean;
  createdAt: string;
}
interface Data {
  manager: boolean;
  team: { id: number; name: string; group: string | null; members: { id: number; name: string; avatarUrl: string | null }[]; memory?: string };
  sae: {
    id: number;
    title: string;
    brief: string;
    clientName: string;
    startsAt: string;
    endsAt: string;
    phase: Phase;
    status: string;
    milestones: { id: number; title: string; description: string; dueAt: string; passed: boolean }[];
    rubric: { label: string; points: number }[];
    events?: { id: number; at: string; kind: EventKind; title: string; arrived: boolean }[];
  };
  grades: { values: Record<string, number>; comment: string; score: number; max: number; complete: boolean } | null;
  messages: Message[];
  canWrite: boolean;
  awaitingReply: boolean;
}

type Tab = 'client' | 'code' | 'site' | 'sujet' | 'jalons' | 'equipe' | 'notes';
const REFRESH_MS = 30_000;

/** Une équipe sur une SAE : messagerie avec le client simulé, sujet, jalons, membres et note. Partagée étudiants / enseignant. */
export default function SaeEquipe() {
  const { id } = useParams();
  const path = `/sae/teams/${id}`;
  const data = useApi<Data>(path);
  // Onglet de départ lisible dans l'adresse (#code, #site), pour un lien direct vers le dépôt ou le site.
  const [tab, setTab] = useState<Tab>(() => (window.location.hash === '#code' ? 'code' : window.location.hash === '#site' ? 'site' : 'client'));
  const d = data.data;

  // Relecture silencieuse : nouveaux événements du scénario, messages des coéquipiers.
  const refresh = async () => {
    try {
      data.setData(await api<Data>(path));
    } catch {
      /* on garde l'affichage */
    }
  };
  useEffect(() => {
    const t = window.setInterval(() => void refresh(), REFRESH_MS);
    return () => window.clearInterval(t);
  }, [path]);

  const tabs: { id: Tab; label: string }[] = [
    { id: 'client', label: 'Messagerie' },
    { id: 'code', label: 'Code' },
    { id: 'site', label: 'Site' },
    { id: 'sujet', label: 'Sujet' },
    { id: 'jalons', label: 'Jalons et grille' },
    { id: 'equipe', label: 'Équipe' },
    ...(d && (d.manager || d.grades) ? [{ id: 'notes' as const, label: 'Note' }] : []),
  ];

  return (
    <div className="space-y-5">
      <Link to={d?.manager ? `/sae/${d.sae.id}` : '/sae'} className="inline-flex items-center gap-1 text-sm text-muted hover:text-brand-ink">
        <ArrowLeft className="h-4 w-4" /> {d?.manager ? 'Suivi de la SAE' : 'Mes SAE'}
      </Link>
      <PageState loading={data.loading && !d} error={data.error} onRetry={() => void data.reload()}>
        {d && (
          <>
            <section className="rounded-2xl bg-navy p-6 text-white shadow-md">
              <div className="flex flex-wrap items-start gap-4">
                <ClientAvatar name={d.sae.clientName} size="lg" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-xl font-bold">{d.sae.title}</h1>
                    <PhaseBadge phase={d.sae.phase} />
                  </div>
                  <p className="mt-0.5 text-sm text-slate-300">
                    Client : {d.sae.clientName} · {d.team.name}
                    {d.team.group && ` · ${d.team.group}`}
                  </p>
                </div>
                <MemberStack names={d.team.members.map((m) => m.name)} light />
              </div>
              <div className="mt-5">
                <TimeProgress startsAt={d.sae.startsAt} endsAt={d.sae.endsAt} milestones={d.sae.milestones} dark />
              </div>
            </section>

            <div className="overflow-x-auto">
              <Tabs tabs={tabs} value={tab} onChange={setTab} />
            </div>

            {tab === 'client' && <Chat d={d} path={path} onChange={refresh} />}
            {tab === 'code' && <SaeCode teamId={d.team.id} />}
            {tab === 'site' && <SaeSite teamId={d.team.id} />}
            {tab === 'sujet' && (
              <Card>
                <Markdown text={d.sae.brief} />
              </Card>
            )}
            {tab === 'jalons' && <Milestones d={d} />}
            {tab === 'equipe' && (
              <Card>
                <CardTitle>{d.team.name}</CardTitle>
                <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                  {d.team.members.map((m) => (
                    <li key={m.id} className="flex items-center gap-3 rounded-lg bg-page p-3 text-sm">
                      <span className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-full bg-navy text-xs font-semibold text-white">
                        {m.avatarUrl ? <img src={m.avatarUrl} alt="" className="h-full w-full object-cover" /> : m.name.split(' ').map((p) => p[0]).join('').slice(0, 2)}
                      </span>
                      <span className="font-medium">{m.name}</span>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
            {tab === 'notes' && <Grades d={d} path={path} onSaved={refresh} />}
          </>
        )}
      </PageState>
    </div>
  );
}

function Chat({ d, path, onChange }: { d: Data; path: string; onChange: () => Promise<void> }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);

  // Défile la conversation (et pas toute la page) jusqu'au dernier message.
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [d.messages.length, busy]);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const r = await api<{ ok: true; notice?: string }>(`${path}/messages`, { body: { body: text } });
      setText('');
      if (r.notice) setNotice(r.notice);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Envoi impossible.');
    } finally {
      await onChange();
      setBusy(false);
    }
  };

  const retry = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await api(`${path}/reply`, { body: {} });
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Le client ne répond pas.');
    } finally {
      await onChange();
      setBusy(false);
    }
  };

  // Messages regroupés par jour.
  const days: { label: string; items: Message[] }[] = [];
  for (const m of d.messages) {
    const label = dayLabel(m.createdAt);
    if (days[days.length - 1]?.label !== label) days.push({ label, items: [] });
    days[days.length - 1].items.push(m);
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_18rem]">
      <section className="flex flex-col overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
        <header className="flex items-center gap-3 border-b border-slate-100 px-5 py-3">
          <ClientAvatar name={d.sae.clientName} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">{d.sae.clientName}</p>
            <p className="text-xs text-muted">{d.manager ? 'Conversation de l’équipe avec le client' : 'Votre client · messagerie de l’équipe'}</p>
          </div>
        </header>
        <div ref={box} className="h-[55vh] min-h-[18rem] space-y-4 overflow-y-auto bg-page/60 px-5 py-4">
          {d.messages.length === 0 && (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <ClientAvatar name={d.sae.clientName} size="lg" />
              <p className="mt-3 max-w-sm text-sm text-muted">
                {d.sae.phase === 'upcoming' ? `La SAE commence ${formatDateTime(d.sae.startsAt)}.` : `Présentez-vous à ${d.sae.clientName} et posez vos premières questions sur ses besoins.`}
              </p>
            </div>
          )}
          {days.map((day) => (
            <div key={day.label} className="space-y-3">
              <p className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-wide text-muted before:h-px before:flex-1 before:bg-slate-200 after:h-px after:flex-1 after:bg-slate-200">{day.label}</p>
              {day.items.map((m) => (
                <Bubble key={m.id} m={m} />
              ))}
            </div>
          ))}
          {busy && !d.manager && (
            <div className="flex items-end gap-2">
              <ClientAvatar name={d.sae.clientName} size="sm" />
              <span className="rounded-2xl rounded-bl-sm bg-white px-4 py-3 shadow-sm ring-1 ring-slate-200">
                <span className="flex gap-1" aria-label={`${d.sae.clientName} écrit`}>
                  {[0, 1, 2].map((i) => (
                    <span key={i} className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted" style={{ animationDelay: `${i * 150}ms` }} />
                  ))}
                </span>
              </span>
            </div>
          )}
        </div>
        {(notice || error || (d.awaitingReply && !busy && !d.manager)) && (
          <div className="space-y-2 border-t border-slate-100 px-5 py-3">
            {notice && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">{notice}</p>}
            {error && (
              <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800">
                {error}
              </p>
            )}
            {d.awaitingReply && !busy && !d.manager && (
              <button onClick={() => void retry()} className={`${buttonOutline} px-3 py-1 text-xs`}>
                <RefreshCw className="h-3.5 w-3.5" /> Relancer {d.sae.clientName}
              </button>
            )}
          </div>
        )}
        {d.canWrite ? (
          <form onSubmit={send} className="flex items-end gap-2 border-t border-slate-200 bg-white p-3">
            <label htmlFor="sae-message" className="sr-only">
              Message
            </label>
            <textarea
              id="sae-message"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
              rows={2}
              maxLength={4000}
              placeholder={d.manager ? 'Intervenir auprès de l’équipe (le client ne répond pas aux enseignants)' : `Écrire à ${d.sae.clientName}…`}
              className="flex-1 resize-none rounded-xl border border-slate-300 bg-page px-4 py-2.5 text-sm focus:border-brand focus:bg-white focus:outline-none"
            />
            <button type="submit" disabled={busy || !text.trim()} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand text-white transition hover:bg-brand-hover disabled:opacity-40" aria-label="Envoyer">
              <Send className="h-4 w-4" />
            </button>
          </form>
        ) : (
          <p className="border-t border-slate-200 bg-white p-4 text-center text-xs text-muted">
            {d.sae.phase === 'upcoming' ? 'La messagerie ouvrira au début de la SAE.' : 'La SAE est terminée : la conversation est en lecture seule.'}
          </p>
        )}
        {d.canWrite && !d.manager && <p className="bg-white px-4 pb-2 text-[11px] text-muted">Entrée pour envoyer · Maj + Entrée pour aller à la ligne · le client ne donne jamais de code</p>}
      </section>

      <aside className="space-y-4">
        <NextMilestone d={d} />
        {d.manager ? (
          <>
            <Card>
              <h3 className="flex items-center gap-1.5 text-sm font-semibold">
                <Brain className="h-4 w-4 text-brand" aria-hidden="true" /> Ce que le client retient
              </h3>
              <p className="mt-2 whitespace-pre-line text-xs text-muted">{d.team.memory || 'Rien encore : la mémoire se met à jour au fil des échanges.'}</p>
            </Card>
            <Card>
              <h3 className="text-sm font-semibold">Scénario</h3>
              <ol className="mt-3 space-y-2 text-xs">
                {d.sae.events?.map((e) => (
                  <li key={e.id} className="flex gap-2">
                    {e.arrived ? <CheckCircle2 className="h-4 w-4 shrink-0 text-green-700" aria-label="Arrivé" /> : <Clock className="h-4 w-4 shrink-0 text-muted" aria-label="À venir" />}
                    <span>
                      <span className="font-medium">{e.title}</span>
                      <span className="block text-muted">{formatDateTime(e.at)}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </Card>
          </>
        ) : (
          <Card>
            <h3 className="text-sm font-semibold">Bien échanger avec le client</h3>
            <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-muted">
              <li>Posez des questions sur ses besoins, ses utilisateurs, ses contraintes.</li>
              <li>Faites-lui valider vos choix avant de les coder.</li>
              <li>Il peut changer d’avis : surveillez ses messages.</li>
            </ul>
          </Card>
        )}
      </aside>
    </div>
  );
}

function Bubble({ m }: { m: Message }) {
  const isNew = m.isNew && <span className="rounded-full bg-brand px-2 text-[10px] font-bold uppercase text-white">Nouveau</span>;
  if (m.event) {
    const incident = m.event.kind === 'INCIDENT';
    const Icon = incident ? AlertTriangle : Megaphone;
    return (
      <div className={`mx-auto max-w-[90%] rounded-xl border p-4 ${incident ? 'border-red-200 bg-red-50' : 'border-brand/30 bg-brand-light'}`}>
        <p className={`flex flex-wrap items-center gap-1.5 text-xs font-bold uppercase tracking-wide ${incident ? 'text-red-700' : 'text-brand-ink'}`}>
          <Icon className="h-4 w-4" aria-hidden="true" /> {eventKindLabel[m.event.kind]} · {m.event.title}
          <span className="font-normal normal-case tracking-normal text-muted">· {timeOf(m.createdAt)}</span>
          {isNew}
        </p>
        <div className="mt-1.5 text-sm">
          <Markdown text={m.body} />
        </div>
      </div>
    );
  }
  const client = m.author === 'CLIENT';
  const teacher = m.author === 'TEACHER';
  if (client) {
    return (
      <div className="flex items-end gap-2">
        <ClientAvatar name={m.name} size="sm" />
        <div className="max-w-[80%] rounded-2xl rounded-bl-sm bg-white px-4 py-2.5 shadow-sm ring-1 ring-slate-200">
          <p className="mb-0.5 flex items-center gap-1.5 text-[11px] font-semibold text-muted">
            {m.name} · {timeOf(m.createdAt)} {isNew}
          </p>
          <Markdown text={m.body} />
        </div>
      </div>
    );
  }
  return (
    <div className="flex justify-end">
      <div className={`max-w-[80%] rounded-2xl rounded-br-sm px-4 py-2.5 ${teacher ? 'border border-brand bg-white' : m.mine ? 'bg-navy text-white' : 'bg-navy-light text-white'}`}>
        <p className={`mb-0.5 flex items-center gap-1 text-[11px] font-semibold ${teacher ? 'text-brand-ink' : 'text-slate-300'}`}>
          {teacher && <GraduationCap className="h-3.5 w-3.5" aria-hidden="true" />}
          {m.mine ? 'Moi' : m.name}
          {teacher && ' · enseignant'} · {timeOf(m.createdAt)} {isNew}
        </p>
        <p className="whitespace-pre-wrap text-sm">{m.body}</p>
      </div>
    </div>
  );
}

function NextMilestone({ d }: { d: Data }) {
  const next = d.sae.milestones.find((m) => !m.passed);
  if (!next) return null;
  return (
    <div className="rounded-2xl bg-gradient-to-br from-brand to-amber-600 p-5 text-white shadow-sm">
      <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-white/85">
        <Flag className="h-4 w-4" aria-hidden="true" /> Prochain jalon
      </p>
      <p className="mt-2 text-lg font-bold leading-snug">{next.title}</p>
      <p className="mt-1 text-2xl font-bold">{countdown(next.dueAt)}</p>
      <p className="text-xs text-white/85">{formatDateTime(next.dueAt)}</p>
    </div>
  );
}

function Milestones({ d }: { d: Data }) {
  return (
    <Card>
      <ol className="space-y-4">
        {d.sae.milestones.map((m) => (
          <li key={m.id} className="flex gap-3">
            {m.passed ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-green-700" aria-label="Échéance passée" /> : <Flag className="mt-0.5 h-5 w-5 shrink-0 text-brand" aria-hidden="true" />}
            <div>
              <p className="font-medium">{m.title}</p>
              <p className="text-xs text-muted">
                {formatDateTime(m.dueAt)} · {countdown(m.dueAt)}
              </p>
              {m.description && <p className="mt-1 text-sm">{m.description}</p>}
            </div>
          </li>
        ))}
        <li className="flex gap-3">
          <Flag className="mt-0.5 h-5 w-5 shrink-0 text-navy" aria-hidden="true" />
          <div>
            <p className="font-medium">Rendu final</p>
            <p className="text-xs text-muted">{formatDateTime(d.sae.endsAt)}</p>
          </div>
        </li>
      </ol>
      {d.sae.rubric.length > 0 && (
        <div className="mt-6 border-t border-slate-200 pt-4">
          <h3 className="text-sm font-semibold">Grille d’évaluation</h3>
          <ul className="mt-2 space-y-1 text-sm">
            {d.sae.rubric.map((r) => (
              <li key={r.label} className="flex justify-between gap-3">
                <span>{r.label}</span>
                <span className="text-muted">{r.points} pts</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

function Grades({ d, path, onSaved }: { d: Data; path: string; onSaved: () => Promise<void> }) {
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(d.grades?.values ?? {}).map(([k, v]) => [k, String(v)])));
  const [comment, setComment] = useState(d.grades?.comment ?? '');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  if (!d.manager) {
    return (
      <Card>
        <CardTitle>
          Note : {d.grades?.score} / {d.grades?.max}
        </CardTitle>
        <ul className="mt-3 space-y-1 text-sm">
          {d.sae.rubric.map((r, i) => (
            <li key={r.label} className="flex justify-between gap-3">
              <span>{r.label}</span>
              <span className="font-medium">
                {d.grades?.values[i] ?? '—'} / {r.points}
              </span>
            </li>
          ))}
        </ul>
        {d.grades?.comment && <p className="mt-4 whitespace-pre-line rounded bg-panel p-3 text-sm">{d.grades.comment}</p>}
      </Card>
    );
  }

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      const r = await api<{ score: number; max: number; complete: boolean }>(`${path}/grades`, { method: 'PATCH', body: { grades: values, comment } });
      setMsg({ ok: true, text: `Enregistré : ${r.score} / ${r.max}${r.complete ? '' : ' (grille incomplète : les étudiants ne voient la note qu’une fois tout rempli et la SAE terminée)'}.` });
      await onSaved();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Enregistrement impossible.' });
    }
  };

  return (
    <Card>
      <form onSubmit={save} className="space-y-3">
        {d.sae.rubric.length === 0 && <p className="text-sm text-muted">La SAE n’a pas de grille : ajoutez des critères en la modifiant.</p>}
        {d.sae.rubric.map((r, i) => (
          <label key={r.label} className="grid grid-cols-[1fr_6rem_3rem] items-center gap-2 text-sm">
            <span>{r.label}</span>
            <input type="number" min={0} max={r.points} step={0.25} value={values[i] ?? ''} onChange={(e) => setValues({ ...values, [i]: e.target.value })} className={inputClass} />
            <span className="text-muted">/ {r.points}</span>
          </label>
        ))}
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Commentaire pour l’équipe</span>
          <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={4} maxLength={4000} className={inputClass} />
        </label>
        {msg && <p className={`rounded px-3 py-2 text-sm ${msg.ok ? 'bg-green-100 text-green-800' : 'bg-red-50 text-red-800'}`}>{msg.text}</p>}
        <button type="submit" className={buttonPrimary}>
          <Save className="h-4 w-4" aria-hidden="true" /> Enregistrer la note
        </button>
      </form>
    </Card>
  );
}
