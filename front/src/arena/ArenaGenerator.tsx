import { useEffect, useRef, useState } from 'react';
import { Camera, Check, Keyboard, Loader2, Play, Smartphone, Trash2, X } from 'lucide-react';
import QRCode from 'qrcode';
import { useNavigate } from 'react-router-dom';
import { api, useApi } from '../api';
import DataTable, { type TableData } from '../components/DataTable';
import { Breadcrumb, CodeBlock, PageTitle, buttonOutline, inputClass } from '../components/ui';
import { postStream, toJpeg } from './photo';

// ───────────── Types : reflet de back/src/generator.ts ─────────────

interface GenColumn {
  name: string;
  type: string;
  pk: boolean;
  ref: { table: string; column: string } | null;
}

interface GenTable {
  name: string;
  columns: GenColumn[];
  rows: (string | number | null)[][];
}

interface GenChallenge {
  title: string;
  statement: string;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD';
  solutionSql: string;
  preview: TableData;
}

interface Draft {
  tables: GenTable[];
  challenges: GenChallenge[];
}

interface Line {
  step: 'schema' | 'data' | 'check' | 'repair';
  state: 'run' | 'ok' | 'fail';
  text: string;
  tables?: { name: string; columns: string[] }[];
}

type StreamEvent = ({ type: 'progress' } & Line) | { type: 'done'; draft: Draft } | { type: 'error'; text: string };

const LEVEL = { EASY: 'Facile', MEDIUM: 'Moyen', HARD: 'Difficile' } as const;
const LIMITS = [
  { sec: 120, label: '2 min' },
  { sec: 180, label: '3 min' },
  { sec: 240, label: '4 min' },
  { sec: 300, label: '5 min' },
  { sec: 480, label: '8 min' },
];
const EXAMPLE = 'client(id, nom, ville)\ncommande(id, client_id → client, date_commande, montant)\nproduit(id, libelle, prix)\nligne_commande(commande_id → commande, produit_id → produit, quantite)';

/**
 * Arène générée : une photo du schéma dessiné au tableau (ou sa description) devient une base, des données et des défis
 * dont chaque solution a été exécutée par le serveur. L'enseignant relit, retire ce qu'il veut, puis ouvre la salle.
 */
export default function ArenaGenerator() {
  const navigate = useNavigate();
  const info = useApi<{ enabled: boolean }>('/arena/generate/info');
  const [mode, setMode] = useState<'photo' | 'phone' | 'text'>('photo');
  const [photo, setPhoto] = useState('');
  const [text, setText] = useState('');
  const [count, setCount] = useState(5);
  const [lines, setLines] = useState<Line[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [limit, setLimit] = useState(240);
  const [opening, setOpening] = useState(false);
  const [qr, setQr] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const started = useRef(0);
  const [elapsed, setElapsed] = useState<number | null>(null);

  const schema = [...lines].reverse().find((l) => l.tables)?.tables;
  const phoneUrl = `${window.location.origin}/enseignant/arene/photo`;

  const generate = async (input: { image?: string; text?: string }) => {
    setWorking(true);
    setError('');
    setLines([]);
    setDraft(null);
    setElapsed(null);
    started.current = Date.now();
    try {
      await postStream<StreamEvent>('/arena/generate', { ...input, count }, (event) => {
        if (event.type === 'progress') {
          // Une étape « en cours » est remplacée par son résultat, pour que le journal se lise de haut en bas.
          setLines((list) => {
            const last = list[list.length - 1];
            return last && last.state === 'run' && last.step === event.step ? [...list.slice(0, -1), event] : [...list, event];
          });
        } else if (event.type === 'done') {
          setDraft(event.draft);
          setElapsed(Math.round((Date.now() - started.current) / 1000));
        } else setError(event.text);
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Génération impossible.');
    } finally {
      setWorking(false);
      setLines((list) => list.filter((l) => l.state !== 'run'));
    }
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    try {
      const image = await toJpeg(file);
      setPhoto(image);
      void generate({ image });
    } catch {
      setError('Cette image ne peut pas être lue. Essaie un JPEG ou un PNG.');
    }
  };

  // « Depuis mon téléphone » : on attend la photo déposée par le même compte, puis on enchaîne tout seul.
  const waiting = mode === 'phone' && !working && !draft && !photo;
  useEffect(() => {
    if (!waiting) return;
    void QRCode.toDataURL(phoneUrl, { margin: 1, width: 320, color: { dark: '#26314f', light: '#ffffff' } }).then(setQr);
    let stop = false;
    const poll = window.setInterval(async () => {
      try {
        const res = await api<{ image: string | null }>('/arena/generate/photo');
        if (res.image && !stop) {
          stop = true;
          setPhoto(res.image);
          void generate({ image: res.image });
        }
      } catch {
        /* coupure passagère : on réessaie au prochain tour */
      }
    }, 2000);
    return () => {
      stop = true;
      window.clearInterval(poll);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting, phoneUrl]);

  const restart = () => {
    setPhoto('');
    setDraft(null);
    setLines([]);
    setError('');
  };

  const open = async () => {
    if (!draft) return;
    setOpening(true);
    setError('');
    try {
      const res = await api<{ code: string }>('/arena/generated', { body: { tables: draft.tables, challenges: draft.challenges, timeLimitSec: limit } });
      navigate(`/enseignant/arene/${res.code}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Ouverture de la salle impossible.');
      setOpening(false);
    }
  };

  const disabled = info.data ? !info.data.enabled : false;

  return (
    <div className="space-y-5">
      <Breadcrumb items={[{ label: 'Accueil', to: '/enseignant' }, { label: 'Arène live', to: '/enseignant/arene' }, { label: 'À partir d’un schéma' }]} />
      <PageTitle title="Arène à partir d’un schéma" subtitle="Prends en photo le schéma dessiné au tableau, ou décris-le : la plateforme crée la base, invente les données et propose des défis dont chaque solution a été exécutée." />

      {disabled && (
        <p role="alert" className="rounded-md border border-brand bg-brand-light px-3 py-2 text-sm">
          L’IA n’est pas activée sur ce serveur : ajoute <code className="font-mono">GEMINI_API_KEY</code> ou <code className="font-mono">ANTHROPIC_API_KEY</code> dans la configuration de l’API.
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-md bg-red-100 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      )}

      {/* 1. Le schéma */}
      {!working && !draft && (
        <section className="space-y-4 rounded-lg border border-navy bg-white p-5">
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Source du schéma">
            {(
              [
                { id: 'photo', label: 'Photo', icon: Camera },
                { id: 'phone', label: 'Depuis mon téléphone', icon: Smartphone },
                { id: 'text', label: 'En texte', icon: Keyboard },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                role="tab"
                aria-selected={mode === m.id}
                onClick={() => {
                  setMode(m.id);
                  setPhoto('');
                }}
                className={`inline-flex items-center gap-2 rounded-md border px-4 py-1.5 text-sm font-semibold ${mode === m.id ? 'border-navy bg-navy text-white' : 'border-slate-300'}`}
              >
                <m.icon className="h-4 w-4" /> {m.label}
              </button>
            ))}
          </div>

          {mode === 'photo' && (
            <div>
              <input ref={fileInput} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
              <button onClick={() => fileInput.current?.click()} disabled={disabled} className="inline-flex items-center gap-2 rounded-lg bg-brand px-6 py-3 text-base font-bold text-white disabled:opacity-50">
                <Camera className="h-5 w-5" /> Prendre ou choisir une photo
              </button>
              <p className="mt-2 text-xs text-muted">Un modèle entité-association, un schéma « table(colonne, …) » ou des CREATE TABLE, à la main ou à l’écran. La génération démarre dès que la photo est choisie.</p>
            </div>
          )}

          {mode === 'phone' && (
            <div className="flex flex-wrap items-center gap-6">
              {qr && <img src={qr} alt="QR code vers la page d’envoi de photo" className="h-44 w-44 rounded-xl border border-slate-200 p-2" />}
              <div className="min-w-0 flex-1 space-y-2 text-sm">
                <p className="font-semibold">Scanne ce code avec ton téléphone, connecte-toi avec ce compte, puis prends le tableau en photo.</p>
                <p className="break-all font-mono text-xs text-muted">{phoneUrl}</p>
                <p className="flex items-center gap-2 text-muted" role="status">
                  <Loader2 className="h-4 w-4 animate-spin" /> En attente de la photo… la génération démarrera ici toute seule.
                </p>
              </div>
            </div>
          )}

          {mode === 'text' && (
            <div className="space-y-2">
              <textarea
                className={`${inputClass} font-mono text-xs`}
                rows={6}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={EXAMPLE}
                aria-label="Description du schéma"
              />
              <div className="flex flex-wrap items-center gap-3">
                <button onClick={() => void generate({ text })} disabled={disabled || text.trim().length < 5} className="inline-flex items-center gap-2 rounded-lg bg-brand px-5 py-2 text-sm font-bold text-white disabled:opacity-50">
                  <Play className="h-4 w-4" /> Générer la séance
                </button>
                <button type="button" onClick={() => setText(EXAMPLE)} className="text-xs font-medium text-brand-ink hover:underline">
                  Utiliser un exemple (boutique)
                </button>
              </div>
            </div>
          )}

          <fieldset>
            <legend className="text-xs font-semibold uppercase tracking-wide text-muted">Nombre de défis</legend>
            <div className="mt-2 flex gap-2">
              {[3, 4, 5, 6].map((n) => (
                <button key={n} onClick={() => setCount(n)} aria-pressed={count === n} className={`h-9 w-9 rounded-md border text-sm font-semibold ${count === n ? 'border-navy bg-navy text-white' : 'border-slate-300'}`}>
                  {n}
                </button>
              ))}
            </div>
          </fieldset>
        </section>
      )}

      {/* 2. La génération, étape par étape */}
      {(working || lines.length > 0) && (
        <section className="grid gap-5 rounded-lg border border-navy bg-white p-5 lg:grid-cols-[minmax(0,280px)_1fr]" aria-live="polite">
          <div className="space-y-3">
            {photo ? (
              <img src={photo} alt="Photo du schéma" className="max-h-64 w-full rounded-lg border border-slate-200 object-contain" />
            ) : (
              <p className="whitespace-pre-wrap rounded-lg bg-panel p-3 font-mono text-xs">{text}</p>
            )}
            {schema && (
              <ul className="space-y-1.5">
                {schema.map((t) => (
                  <li key={t.name} className="viz-row rounded-md border border-navy/30 px-3 py-1.5 text-xs">
                    <span className="font-semibold">{t.name}</span>
                    <span className="text-muted"> ({t.columns.join(', ')})</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <ol className="space-y-2 text-base">
            {lines.map((l, i) => (
              <li key={i} className="viz-row flex items-start gap-3">
                <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${l.state === 'ok' ? 'bg-green-600 text-white' : l.state === 'fail' ? 'bg-red-100 text-red-700' : 'bg-panel text-navy'}`}>
                  {l.state === 'ok' ? <Check className="h-4 w-4" /> : l.state === 'fail' ? <X className="h-4 w-4" /> : <Loader2 className="h-4 w-4 animate-spin" />}
                </span>
                <span className={l.state === 'fail' ? 'text-muted' : ''}>{l.text}</span>
              </li>
            ))}
            {draft && elapsed !== null && (
              <li className="viz-row pt-1 text-sm font-semibold text-green-700">
                Séance prête en {elapsed} s : {draft.challenges.length} défis vérifiés par exécution.
              </li>
            )}
          </ol>
        </section>
      )}

      {/* 3. Relecture, puis ouverture de la salle */}
      {draft && (
        <>
          <section className="space-y-3 rounded-lg border border-navy bg-white p-5">
            <h2 className="text-sm font-semibold uppercase tracking-wide">La base</h2>
            <div className="grid gap-3 md:grid-cols-2">
              {draft.tables.map((t) => (
                <div key={t.name} className="rounded-md border border-slate-200">
                  <DataTable title={`${t.name} · ${t.rows.length} lignes`} table={{ columns: t.columns.map((c) => `${c.name}${c.pk ? ' (clé)' : ''}`), rows: t.rows.map((r) => r.map((v) => (v === null ? 'NULL' : String(v)))) }} />
                </div>
              ))}
            </div>
          </section>

          <section className="space-y-3 rounded-lg border border-navy bg-white p-5">
            <h2 className="text-sm font-semibold uppercase tracking-wide">Les défis ({draft.challenges.length})</h2>
            <ol className="space-y-3">
              {draft.challenges.map((c, i) => (
                <li key={c.solutionSql} className="rounded-lg border border-slate-200 p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="text-sm font-semibold">
                      <span className="mr-2 inline-flex h-6 w-6 items-center justify-center rounded-full bg-brand text-xs font-bold text-white">{i + 1}</span>
                      {c.title}
                      <span className="ml-2 rounded border border-slate-300 px-1.5 py-0.5 text-[11px] font-normal">{LEVEL[c.difficulty]}</span>
                    </p>
                    <button
                      onClick={() => setDraft({ ...draft, challenges: draft.challenges.filter((x) => x !== c) })}
                      disabled={draft.challenges.length <= 1}
                      className="inline-flex items-center gap-1 text-xs text-red-700 hover:underline disabled:opacity-40"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Retirer
                    </button>
                  </div>
                  <p className="mt-1.5 text-sm">{c.statement}</p>
                  <details className="mt-2 text-xs">
                    <summary className="cursor-pointer font-medium text-brand-ink">Solution vérifiée et résultat attendu ({c.preview.rows.length} ligne{c.preview.rows.length > 1 ? 's' : ''})</summary>
                    <div className="mt-2 grid gap-3 md:grid-cols-2">
                      <CodeBlock code={c.solutionSql} />
                      <div className="rounded-md border border-slate-200">
                        <DataTable table={c.preview} />
                      </div>
                    </div>
                  </details>
                </li>
              ))}
            </ol>
          </section>

          <section className="flex flex-wrap items-end justify-between gap-4 rounded-lg border border-navy bg-white p-5">
            <fieldset>
              <legend className="text-sm font-semibold uppercase tracking-wide">Temps par défi</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {LIMITS.map((l) => (
                  <button key={l.sec} onClick={() => setLimit(l.sec)} aria-pressed={limit === l.sec} className={`rounded-md border px-4 py-1.5 text-sm font-semibold ${limit === l.sec ? 'border-navy bg-navy text-white' : 'border-slate-300'}`}>
                    {l.label}
                  </button>
                ))}
              </div>
            </fieldset>
            <div className="flex flex-wrap gap-3">
              <button onClick={restart} disabled={opening} className={buttonOutline}>
                Recommencer
              </button>
              <button onClick={open} disabled={opening} className="inline-flex items-center gap-2 rounded-lg bg-brand px-6 py-3 text-base font-bold text-white disabled:opacity-50">
                <Play className="h-5 w-5" /> Ouvrir la salle ({draft.challenges.length} défi{draft.challenges.length > 1 ? 's' : ''})
              </button>
            </div>
          </section>
        </>
      )}

      {!working && !draft && lines.length > 0 && (
        <button onClick={restart} className={buttonOutline}>
          Réessayer
        </button>
      )}
    </div>
  );
}
