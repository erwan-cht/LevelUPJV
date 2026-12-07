import { useEffect, useMemo, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Flag, Lock, Pause, Play, RotateCcw, X } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { useApi } from '../../api';
import PageState from '../../components/PageState';
import { Breadcrumb, Card, CardTitle } from '../../components/ui';

// ───────────── Types : reflet de back/src/examReplay.ts et de GET /exams/:code/seats/:userId/replay ─────────────

type KeyEvent = [t: number, from: number, to: number, text: string, kind: 'i' | 't' | 'p' | 'd' | 'x' | 'u' | 'o'];

interface Block {
  index: number;
  t: number;
  length: number;
  preview: string;
  pasted: boolean;
  internal: boolean;
}

interface Stats {
  events: number;
  typed: number;
  pasted: number;
  deleted: number;
  spanMs: number;
  activeMs: number;
  longestPauseMs: number;
  blocks: Block[];
  pastedPct: number;
  consistent: boolean | null;
}

interface ReplayChallenge {
  challengeId: number;
  title: string;
  answer: string | null;
  correct: boolean | null;
  events: KeyEvent[];
  stats: Stats;
  flags: string[];
}

interface ReplayData {
  student: string;
  title: string;
  code: string;
  startedAt: string | null;
  marks: { t: number; kind: string; detail: string }[];
  challenges: ReplayChallenge[];
}

/** Même règle que le serveur : l'état initial remplace le texte, sinon on remplace la portion [from, to[. */
function apply(text: string, e: KeyEvent): string {
  if (e[4] === 'i') return e[3];
  const from = Math.min(e[1], text.length);
  const to = Math.min(Math.max(e[2], from), text.length);
  return text.slice(0, from) + e[3] + text.slice(to);
}

const SNAP = 200; // un texte gardé tous les 200 événements : le curseur se déplace sans tout rejouer
const clock = (t: number) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const duration = (ms: number) => {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s` : `${Math.floor(s / 3600)} h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')} min`;
};
const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

/** Ce qu'un événement a fait, en clair. */
function describe(e: KeyEvent): string {
  const [, from, to, text, kind] = e;
  const removed = to - from;
  if (kind === 'i') return `texte présent à l’ouverture de la page (${plural(text.length, 'caractère', 'caractères')})`;
  if (kind === 'p') return `collage de ${plural(text.length, 'caractère', 'caractères')}`;
  if (kind === 'x') return `coupure de ${plural(removed, 'caractère', 'caractères')}`;
  if (kind === 'd') return `suppression de ${plural(removed, 'caractère', 'caractères')}`;
  if (kind === 'u') return 'annulation ou rétablissement';
  if (kind === 'o') return text.length ? `insertion de ${plural(text.length, 'caractère', 'caractères')}` : 'modification';
  return removed > 0 ? `frappe (remplace ${plural(removed, 'caractère', 'caractères')})` : 'frappe';
}

/**
 * Rejeu de la copie d'un étudiant : chaque réponse se réécrit sous les yeux de l'enseignant, à partir du journal de frappe
 * de l'examen. Les insertions en bloc (collages) et les sorties de page sont repérées sur la frise.
 */
export default function ExamenRejeu() {
  const { code = '', userId = '' } = useParams();
  const { data, loading, error, reload } = useApi<ReplayData>(`/exams/${code.toUpperCase()}/seats/${userId}/replay`);

  return (
    <PageState loading={loading} error={error} onRetry={reload}>
      {data && <Replay data={data} />}
    </PageState>
  );
}

function Replay({ data }: { data: ReplayData }) {
  // On ouvre sur la première réponse qui a quelque chose à signaler, sinon sur la première qui a été écrite.
  const [current, setCurrent] = useState(() => {
    const flagged = data.challenges.findIndex((x) => x.flags.length > 0);
    return flagged >= 0 ? flagged : Math.max(0, data.challenges.findIndex((x) => x.events.length > 0));
  });
  const c = data.challenges[current];
  const events = c?.events ?? [];
  const n = events.length;

  const [pos, setPos] = useState(n); // nombre d'événements appliqués : on ouvre sur le texte final
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(4);
  const [shorten, setShorten] = useState(true);

  useEffect(() => {
    setPos(events.length);
    setPlaying(false);
  }, [current, events.length]);

  const snapshots = useMemo(() => {
    const out = [''];
    let text = '';
    events.forEach((e, i) => {
      text = apply(text, e);
      if ((i + 1) % SNAP === 0) out.push(text);
    });
    return out;
  }, [events]);

  /** Texte après `pos` événements, et portion que le dernier vient d'insérer (pour la surligner). */
  const state = useMemo(() => {
    const upTo = Math.max(0, pos - 1);
    let text = snapshots[Math.floor(upTo / SNAP)] ?? '';
    for (let i = Math.floor(upTo / SNAP) * SNAP; i < upTo; i++) text = apply(text, events[i]);
    const last = pos > 0 ? events[pos - 1] : null;
    if (!last) return { text: '', start: 0, end: 0, last };
    const start = last[4] === 'i' ? 0 : Math.min(last[1], text.length);
    const after = apply(text, last);
    return { text: after, start, end: last[4] === 'i' ? 0 : start + last[3].length, last };
  }, [pos, events, snapshots]);

  // Lecture : on attend l'écart réel entre deux événements, divisé par la vitesse ; les longues pauses sont raccourcies.
  useEffect(() => {
    if (!playing) return;
    if (pos >= n) {
      setPlaying(false);
      return;
    }
    const gap = pos === 0 ? 0 : events[pos][0] - events[pos - 1][0];
    const t = window.setTimeout(() => setPos((p) => p + 1), Math.max(12, Math.min(gap / speed, shorten ? 700 : 60_000)));
    return () => window.clearTimeout(t);
  }, [playing, pos, n, speed, shorten, events]);

  const go = (to: number) => {
    setPlaying(false);
    setPos(Math.max(0, Math.min(n, to)));
  };
  const startedAt = data.startedAt ? new Date(data.startedAt).getTime() : null;
  const leaves = data.marks.filter((m) => m.kind === 'LEAVE');
  /** Rang du premier événement écrit après cet instant : là où placer une sortie de page sur la frise de cette réponse. */
  const indexAt = (t: number) => {
    const i = events.findIndex((e) => e[0] >= t);
    return i === -1 ? n : i;
  };
  const external = c ? c.stats.blocks.filter((b) => !b.internal) : [];
  const lastIsBlock = state.last && state.last[4] !== 'i' && state.last[4] !== 'u' && state.last[3].length >= 30;

  return (
    <div className="space-y-5">
      <Breadcrumb items={[{ label: 'Examens', to: '/enseignant/examens' }, { label: data.title, to: `/enseignant/examens/${data.code}` }, { label: `Rejeu : ${data.student}` }]} />
      <div>
        <h1 className="text-2xl font-semibold">Rejeu de la copie de {data.student}</h1>
        <p className="text-sm text-muted">{data.title} · chaque réponse se réécrit telle qu’elle a été saisie pendant l’examen.</p>
      </div>

      {/* Les réponses */}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Réponses de la copie">
        {data.challenges.map((x, i) => (
          <button
            key={x.challengeId}
            role="tab"
            aria-selected={i === current}
            onClick={() => setCurrent(i)}
            className={`inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm ${i === current ? 'border-navy bg-navy text-white' : 'border-slate-300 bg-white hover:bg-slate-100'}`}
          >
            {i + 1}. {x.title}
            {x.flags.length > 0 && <Flag className="h-3.5 w-3.5 text-brand" aria-label="À regarder" />}
            {x.events.length === 0 && <span className="text-[11px] opacity-60">pas de frappe</span>}
          </button>
        ))}
      </div>

      {c && (
        <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
          <Card className="min-w-0 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle>{c.title}</CardTitle>
              <span className="font-mono text-xs text-muted">
                {state.last ? `${clock(state.last[0])}${startedAt ? ` · ${duration(state.last[0] - startedAt)} après le début` : ''}` : 'avant la première frappe'}
              </span>
            </div>

            {n === 0 ? (
              <p className="rounded-md bg-white p-4 text-sm text-muted">Aucune frappe n’a été enregistrée pour cette réponse.</p>
            ) : (
              <>
                {/* Le texte, tel qu'il était à cet instant ; ce qui vient d'arriver est surligné */}
                <pre className="min-h-48 overflow-x-auto whitespace-pre-wrap break-words rounded-md bg-[#1b2238] p-4 font-mono text-xs leading-6 text-slate-100" aria-live="off">
                  {state.text.slice(0, state.start)}
                  {state.end > state.start && <mark className={`rounded-sm ${lastIsBlock ? 'bg-brand text-navy' : 'bg-white/25 text-white'}`}>{state.text.slice(state.start, state.end)}</mark>}
                  <span className="-mx-px inline-block h-4 w-0.5 translate-y-0.5 bg-brand" aria-hidden />
                  {state.text.slice(state.end)}
                </pre>
                <p className="text-xs text-muted" role="status">
                  {state.last ? (
                    <>
                      Modification {pos} sur {n} : <span className={lastIsBlock ? 'font-semibold text-brand-ink' : ''}>{describe(state.last)}</span>
                    </>
                  ) : (
                    'Début du journal.'
                  )}
                </p>

                {/* Frise : collages et sorties de page */}
                <div>
                  <div className="relative h-4">
                    {c.stats.blocks.map((b) => (
                      <button
                        key={`b${b.index}`}
                        onClick={() => go(b.index + 1)}
                        title={`${b.internal ? 'Déplacement de son propre texte' : 'Bloc inséré d’un coup'} : ${b.length} caractères, ${clock(b.t)}`}
                        aria-label={`Aller au bloc de ${b.length} caractères inséré à ${clock(b.t)}`}
                        style={{ left: `${((b.index + 1) / n) * 100}%` }}
                        className={`absolute top-0 h-4 w-1.5 -translate-x-1/2 rounded-sm ${b.internal ? 'bg-slate-400' : 'bg-brand'}`}
                      />
                    ))}
                    {leaves.map((m, i) => (
                      <button
                        key={`l${i}`}
                        onClick={() => go(indexAt(m.t))}
                        title={`Sortie de page à ${clock(m.t)} : ${m.detail}`}
                        aria-label={`Aller à la sortie de page de ${clock(m.t)}`}
                        style={{ left: `${(indexAt(m.t) / n) * 100}%` }}
                        className="absolute top-0 h-4 w-1.5 -translate-x-1/2 rounded-sm bg-red-600"
                      />
                    ))}
                  </div>
                  <input type="range" min={0} max={n} value={pos} onChange={(e) => go(Number(e.target.value))} className="w-full accent-navy" aria-label="Position dans le journal de frappe" />
                  <p className="flex flex-wrap gap-x-4 text-[11px] text-muted">
                    <span className="inline-flex items-center gap-1.5"><span className="inline-block h-2.5 w-1.5 rounded-sm bg-brand" /> bloc inséré d’un coup</span>
                    <span className="inline-flex items-center gap-1.5"><span className="inline-block h-2.5 w-1.5 rounded-sm bg-slate-400" /> son propre texte déplacé</span>
                    <span className="inline-flex items-center gap-1.5"><span className="inline-block h-2.5 w-1.5 rounded-sm bg-red-600" /> sortie de page</span>
                  </p>
                </div>

                {/* Commandes */}
                <div className="flex flex-wrap items-center gap-2">
                  <button onClick={() => go(0)} aria-label="Revenir au début" className="rounded border border-slate-300 p-1.5">
                    <RotateCcw className="h-4 w-4" />
                  </button>
                  <button onClick={() => go(pos - 1)} disabled={pos === 0} aria-label="Modification précédente" className="rounded border border-slate-300 p-1.5 disabled:opacity-40">
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => {
                      if (pos >= n) setPos(0);
                      setPlaying((p) => !p);
                    }}
                    aria-label={playing ? 'Pause' : 'Lecture'}
                    className="inline-flex items-center gap-2 rounded border border-navy bg-navy px-3 py-1.5 text-sm font-semibold text-white"
                  >
                    {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />} {playing ? 'Pause' : pos >= n ? 'Rejouer' : 'Lecture'}
                  </button>
                  <button onClick={() => go(pos + 1)} disabled={pos >= n} aria-label="Modification suivante" className="rounded border border-slate-300 p-1.5 disabled:opacity-40">
                    <ChevronRight className="h-4 w-4" />
                  </button>
                  <div className="ml-2 flex items-center gap-1" role="group" aria-label="Vitesse de lecture">
                    {[1, 4, 16].map((s) => (
                      <button key={s} onClick={() => setSpeed(s)} aria-pressed={speed === s} className={`rounded border px-2 py-1 text-xs font-semibold ${speed === s ? 'border-navy bg-navy text-white' : 'border-slate-300'}`}>
                        ×{s}
                      </button>
                    ))}
                  </div>
                  <label className="ml-2 flex items-center gap-1.5 text-xs text-muted">
                    <input type="checkbox" checked={shorten} onChange={(e) => setShorten(e.target.checked)} className="accent-navy" /> Raccourcir les pauses
                  </label>
                </div>
              </>
            )}
          </Card>

          <aside className="space-y-5">
            <Card>
              <CardTitle>Ce que dit le journal</CardTitle>
              {n === 0 ? (
                <p className="mt-3 text-xs text-muted">Rien à lire pour cette réponse.</p>
              ) : (
                <dl className="mt-3 space-y-2 text-xs">
                  <Row label="Temps passé à écrire">{duration(c.stats.activeMs)}</Row>
                  <Row label="De la première à la dernière frappe">{duration(c.stats.spanMs)}</Row>
                  <Row label="Tapé au clavier">{plural(c.stats.typed, 'caractère', 'caractères')}</Row>
                  <Row label="Collé d’ailleurs">
                    <span className={c.stats.pasted > 0 ? 'font-semibold text-brand-ink' : ''}>{plural(c.stats.pasted, 'caractère', 'caractères')}{c.stats.pasted > 0 && ` (${c.stats.pastedPct} % du texte produit)`}</span>
                  </Row>
                  <Row label="Supprimé">{plural(c.stats.deleted, 'caractère', 'caractères')}</Row>
                  <Row label="Plus longue pause">{duration(c.stats.longestPauseMs)}</Row>
                </dl>
              )}
              <p className={`mt-3 flex items-start gap-2 rounded-md p-2 text-xs ${c.stats.consistent === false ? 'bg-red-50 text-red-800' : 'bg-white'}`}>
                {c.stats.consistent === true && <><Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-green-700" /> La réponse enregistrée est bien celle qui a été écrite sous les yeux du journal.</>}
                {c.stats.consistent === false && <><X className="mt-0.5 h-3.5 w-3.5 shrink-0" /> La réponse enregistrée ne se retrouve à aucun moment du journal : elle a été saisie autrement, ou l’enregistrement de la frappe a été interrompu.</>}
                {c.stats.consistent === null && 'Aucune réponse enregistrée pour ce défi.'}
              </p>
              {c.answer !== null && (
                <p className="mt-2 text-xs">
                  Réponse finale : <strong className={c.correct ? 'text-green-700' : 'text-red-700'}>{c.correct ? 'réussie' : 'incorrecte'}</strong>
                </p>
              )}
            </Card>

            <Card>
              <CardTitle>À regarder</CardTitle>
              {c.flags.length === 0 && external.length === 0 ? (
                <p className="mt-3 text-xs text-muted">Rien à signaler sur cette réponse.</p>
              ) : (
                <ul className="mt-3 space-y-1.5 text-xs">
                  {c.flags.map((f) => (
                    <li key={f} className="flex items-start gap-2 rounded-md bg-brand-light p-2">
                      <Flag className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" /> {f}
                    </li>
                  ))}
                </ul>
              )}
              {c.stats.blocks.length > 0 && (
                <ul className="mt-3 space-y-1.5 text-xs">
                  {c.stats.blocks.map((b) => (
                    <li key={b.index}>
                      <button onClick={() => go(b.index + 1)} className="w-full rounded-md border border-slate-200 bg-white p-2 text-left hover:border-navy">
                        <span className="flex items-center justify-between gap-2">
                          <span className="font-mono text-muted">{clock(b.t)}</span>
                          <span className={`font-semibold ${b.internal ? 'text-muted' : 'text-brand-ink'}`}>{b.internal ? 'son propre texte déplacé' : b.pasted ? 'collage' : 'insertion en bloc'} · {b.length} car.</span>
                        </span>
                        <span className="mt-1 block truncate font-mono text-[11px] text-muted">{b.preview}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-3 text-[11px] italic text-muted">Un bloc inséré d’un coup n’est pas une preuve : c’est un moment à regarder, puis à discuter avec l’étudiant.</p>
            </Card>

            {leaves.length > 0 && (
              <Card>
                <CardTitle>Sorties de page</CardTitle>
                <ul className="mt-3 space-y-1.5 text-xs">
                  {leaves.map((m, i) => (
                    <li key={i}>
                      <button onClick={() => go(indexAt(m.t))} className="flex w-full items-start gap-2 rounded-md bg-red-50 p-2 text-left text-red-900 hover:bg-red-100">
                        <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>
                          <span className="font-mono">{clock(m.t)}</span> · {m.detail}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="shrink-0 text-muted">{label}</dt>
      <dd className="text-right">{children}</dd>
    </div>
  );
}
