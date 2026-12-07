import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Maximize2, Mic, Volume2, VolumeX, X } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import { bigConfetti } from '../fx/confetti';
import { sfx } from '../fx/sound';

// ───────────── Types : reflet de GET /duels/:id/spectate ─────────────

interface CastPlayer {
  side: 'A' | 'B';
  name: string;
  onAir: string;
  initials: string;
  sub: string;
  passed: number;
  total: number;
  draft: string;
  typing: boolean;
  clauses: string[];
  runs: number;
  submits: number;
}

interface CastState {
  id: number;
  status: 'PENDING' | 'ACTIVE' | 'FINISHED' | 'DECLINED';
  ranked: boolean;
  stake: number;
  durationSec: number;
  remainingSec: number;
  challenge: { title: string; statement: string; difficulty: string };
  players: [CastPlayer, CastPlayer];
  winner: 'A' | 'B' | 'draw' | null;
  feed: { time: string; who: string; text: string }[];
  lines: { id: number; text: string; source: 'ai' | 'rules' }[];
  ai: boolean;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Voix française du navigateur, de préférence une voix « naturelle » quand le système en propose une. */
function frenchVoice(): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('fr'));
  return voices.find((v) => /natural|google|denise|henri/i.test(v.name)) ?? voices[0] ?? null;
}

/**
 * Écran du commentateur, pour le vidéoprojecteur : les deux joueurs, leur requête qui s'écrit en direct, et le commentaire
 * dit à voix haute par le navigateur. L'écran relit l'état chaque seconde ; c'est ce qui fait avancer le commentaire.
 */
export default function DuelCast() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [state, setState] = useState<CastState | null>(null);
  const [error, setError] = useState('');
  const [voiceOn, setVoiceOn] = useState(false);
  const [showCode, setShowCode] = useState(true);
  const [discreet, setDiscreet] = useState(false);
  const spoken = useRef(-1);
  const celebrated = useRef(false);

  useEffect(() => {
    let stop = false;
    const load = async () => {
      try {
        const next = await api<CastState>(`/duels/${id}/spectate${discreet ? '?discreet=1' : ''}`);
        if (!stop) {
          setState(next);
          setError('');
        }
      } catch (e) {
        if (!stop) setError(e instanceof Error ? e.message : 'Duel introuvable.');
      }
    };
    void load();
    const t = window.setInterval(() => void load(), 1000);
    return () => {
      stop = true;
      window.clearInterval(t);
    };
  }, [id, discreet]);

  const say = (text: string) => {
    if (!('speechSynthesis' in window)) return;
    const synth = window.speechSynthesis;
    if (synth.speaking || synth.pending) synth.cancel(); // en retard d'une phrase : la plus récente passe devant
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'fr-FR';
    u.rate = 1.08;
    u.pitch = 1.05;
    const v = frenchVoice();
    if (v) u.voice = v;
    synth.speak(u);
  };

  // Chaque nouvelle phrase est dite une fois. À l'ouverture, seule la dernière compte (pas de rattrapage).
  const last = state?.lines[state.lines.length - 1];
  useEffect(() => {
    if (!last) return;
    if (spoken.current === -1) spoken.current = last.id - 1;
    if (last.id <= spoken.current) return;
    spoken.current = last.id;
    if (voiceOn) say(last.text);
  }, [last, voiceOn]);

  const toggleVoice = () => {
    const on = !voiceOn;
    setVoiceOn(on);
    if (!on) window.speechSynthesis?.cancel();
    else if (last) say(last.text); // le navigateur n'autorise la voix qu'après un clic : on s'en sert tout de suite
  };
  useEffect(() => () => window.speechSynthesis?.cancel(), []);

  // Fin du duel : fanfare, une fois.
  const finished = state?.status === 'FINISHED';
  useEffect(() => {
    if (finished && state?.winner && state.winner !== 'draw' && !celebrated.current) {
      celebrated.current = true;
      bigConfetti();
      sfx.levelUp();
    }
  }, [finished, state?.winner]);

  const [a, b] = state?.players ?? [];
  const older = state ? state.lines.slice(-3, -1) : [];

  return (
    <div className="fixed inset-0 z-40 overflow-y-auto bg-navy text-white">
      <header className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 bg-navy/95 px-6 py-3 backdrop-blur">
        <div className="flex min-w-0 items-center gap-3">
          <span className={`rounded-lg px-3 py-1 text-sm font-bold tracking-widest ${state?.status === 'ACTIVE' ? 'bg-red-600' : 'bg-brand'}`}>
            {state?.status === 'ACTIVE' ? 'DUEL EN DIRECT' : state?.status === 'FINISHED' ? 'DUEL TERMINÉ' : 'DUEL'}
          </span>
          {state && (
            <span className="truncate text-sm text-white/70">
              {state.challenge.title} · {state.challenge.difficulty}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button onClick={toggleVoice} aria-pressed={voiceOn} className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-semibold ${voiceOn ? 'bg-brand text-white' : 'border border-white/30 hover:bg-white/10'}`}>
            {voiceOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />} {voiceOn ? 'Voix activée' : 'Activer la voix'}
          </button>
          <button onClick={() => setShowCode((v) => !v)} aria-pressed={showCode} className="rounded p-2 hover:bg-white/10" aria-label={showCode ? 'Masquer les requêtes' : 'Afficher les requêtes'} title={showCode ? 'Masquer les requêtes des joueurs' : 'Afficher les requêtes des joueurs'}>
            {showCode ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
          </button>
          <label className="flex cursor-pointer items-center gap-1.5 rounded px-2 py-1 text-xs text-white/70 hover:bg-white/10" title="Le commentaire ne dit pas à quelle étape un joueur bute : utile quand les joueurs l’entendent.">
            <input type="checkbox" checked={discreet} onChange={(e) => setDiscreet(e.target.checked)} className="accent-brand" /> Commentaire discret
          </label>
          <button onClick={() => void document.documentElement.requestFullscreen?.()} className="rounded p-2 hover:bg-white/10" aria-label="Plein écran" title="Plein écran">
            <Maximize2 className="h-4 w-4" />
          </button>
          <button onClick={() => navigate('/enseignant/arene')} className="rounded p-2 hover:bg-white/10" aria-label="Quitter l’écran" title="Quitter">
            <X className="h-4 w-4" />
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-6 pb-16 pt-4">
        {error && <p role="alert" className="rounded-lg bg-red-500/20 p-4 text-sm">{error}</p>}
        {!state && !error && <p role="status" className="py-24 text-center text-white/60">Connexion au duel…</p>}

        {state && a && b && (
          <>
            {/* Tableau d'affichage */}
            <section className="grid items-center gap-6 md:grid-cols-[1fr_auto_1fr]">
              <Score p={a} winner={state.winner === 'A'} />
              <div className="text-center">
                <p className="font-mono text-6xl font-bold tabular-nums" aria-live="off">
                  {pad(Math.floor(state.remainingSec / 60))}:{pad(state.remainingSec % 60)}
                </p>
                <p className="mt-1 text-xs uppercase tracking-wide text-white/60">
                  {state.status === 'PENDING' ? 'en attente du second joueur' : state.status === 'ACTIVE' ? 'temps restant' : 'terminé'}
                </p>
                {state.ranked && <p className="mt-2 inline-block rounded bg-brand px-3 py-1 text-xs font-bold text-navy">+{state.stake} pts au vainqueur</p>}
              </div>
              <Score p={b} winner={state.winner === 'B'} right />
            </section>

            {finished && (
              <p role="status" className="viz-row rounded-2xl bg-brand px-6 py-4 text-center text-2xl font-black text-navy">
                {state.winner === 'draw' || !state.winner ? 'Égalité : personne ne l’emporte' : `Victoire de ${state.players.find((p) => p.side === state.winner)?.name}`}
              </p>
            )}

            {/* Commentaire */}
            <section className="rounded-2xl bg-white/10 p-5" aria-live="polite">
              <div className="mb-2 flex items-center gap-2 text-xs uppercase tracking-wide text-white/60">
                <Mic className={`h-4 w-4 ${voiceOn ? 'text-brand' : ''}`} /> Commentaire en direct
                <span className="rounded bg-white/15 px-1.5 py-0.5 normal-case">{state.ai ? 'mis en voix par l’IA' : 'phrases automatiques'}</span>
              </div>
              {older.map((l) => (
                <p key={l.id} className="text-sm text-white/45">{l.text}</p>
              ))}
              <p key={last?.id ?? 0} className="viz-row mt-1 text-2xl font-semibold leading-snug md:text-3xl">
                {last?.text ?? (state.status === 'PENDING' ? 'Le commentaire commencera avec le duel.' : '…')}
              </p>
            </section>

            {/* Les deux requêtes, en direct */}
            <section className="grid gap-5 md:grid-cols-2">
              <Editor p={a} show={showCode} active={state.status === 'ACTIVE'} />
              <Editor p={b} show={showCode} active={state.status === 'ACTIVE'} />
            </section>

            <section className="grid gap-5 md:grid-cols-[1fr_320px]">
              <div className="rounded-2xl bg-white/5 p-4">
                <p className="mb-1 text-xs uppercase tracking-wide text-white/60">Le défi</p>
                <p className="whitespace-pre-line text-sm">{state.challenge.statement.replace(/[*`]/g, '')}</p>
              </div>
              <div className="rounded-2xl bg-white/5 p-4">
                <p className="mb-2 text-xs uppercase tracking-wide text-white/60">Fil du duel</p>
                {state.feed.length === 0 ? (
                  <p className="text-xs text-white/50">Le fil apparaîtra au début du duel.</p>
                ) : (
                  <ul className="space-y-1 text-xs">
                    {state.feed.slice(-6).map((e, i) => (
                      <li key={i} className="flex gap-2">
                        <span className="font-mono text-white/50">{e.time}</span>
                        <span>
                          {e.who && <strong className="text-brand">{e.who} · </strong>}
                          {e.text}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}

function Score({ p, winner, right }: { p: CastPlayer; winner: boolean; right?: boolean }) {
  const pct = p.total > 0 ? Math.round((p.passed / p.total) * 100) : 0;
  return (
    <div className={`flex items-center gap-4 ${right ? 'md:flex-row-reverse md:text-right' : ''}`}>
      <span className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-full text-xl font-bold ${winner ? 'bg-brand text-navy ring-4 ring-white' : right ? 'bg-slate-500' : 'bg-brand'}`}>{p.initials}</span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-2xl font-bold">{p.name}</p>
        <p className="truncate text-xs text-white/60">{p.sub}</p>
        <div className={`mt-2 flex items-center gap-2 text-xs ${right ? 'md:flex-row-reverse' : ''}`}>
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/20" role="progressbar" aria-valuenow={p.passed} aria-valuemin={0} aria-valuemax={p.total} aria-label={`Lignes trouvées par ${p.name}`}>
            <div className="h-full rounded-full bg-brand transition-all duration-500" style={{ width: `${pct}%` }} />
          </div>
          <strong className="whitespace-nowrap font-mono">
            {p.passed} / {p.total} lignes
          </strong>
        </div>
      </div>
    </div>
  );
}

function Editor({ p, show, active }: { p: CastPlayer; show: boolean; active: boolean }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-white/15 bg-[#1b2238]">
      <div className="flex items-center justify-between gap-3 bg-white/10 px-4 py-2 text-sm">
        <span className="font-semibold">{p.onAir}</span>
        <span className="font-mono text-xs text-white/60">
          {p.runs} exécution{p.runs > 1 ? 's' : ''} · {p.submits} soumission{p.submits > 1 ? 's' : ''}
          {active && p.typing && <span className="ml-2 text-brand">écrit…</span>}
        </span>
      </div>
      <pre className="min-h-40 overflow-x-auto whitespace-pre-wrap break-words px-4 py-3 font-mono text-sm leading-relaxed text-slate-100">
        {show ? p.draft || <span className="text-white/35">La requête apparaîtra ici dès les premières frappes.</span> : <span className="text-white/35">Requête masquée.</span>}
      </pre>
      <div className="flex min-h-9 flex-wrap gap-1.5 border-t border-white/10 px-4 py-2">
        {p.clauses.length === 0 ? (
          <span className="text-xs text-white/35">Aucune clause pour l’instant</span>
        ) : (
          p.clauses.map((c) => (
            <span key={c} className="viz-row rounded-full bg-brand/90 px-2.5 py-0.5 text-xs font-semibold text-navy">
              {c}
            </span>
          ))
        )}
      </div>
    </div>
  );
}
