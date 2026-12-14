import { useEffect, useRef, useState, type ChangeEvent, type ClipboardEvent, type DragEvent, type FormEvent, type KeyboardEvent } from 'react';
import { useLocation } from 'react-router-dom';
import { BookOpen, FileText, Image as ImageIcon, Paperclip, RotateCcw, Send, X } from 'lucide-react';
import { api, useApi } from '../api';
import CoursePanel, { type CourseInfo } from '../components/CoursePanel';
import Markdown from '../components/Markdown';
import Mascot from '../fx/Mascot';
import { Breadcrumb, PageTitle } from '../components/ui';

/** Fichier joint, tel qu'envoyé à l'API (contenu en base64). */
interface Attachment {
  name: string;
  mime: string;
  data: string;
  size: number;
}

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  /** Fichiers joints à la question (noms seulement : le contenu reste en mémoire, voir `payloads`). */
  files?: { name: string; image: boolean }[];
  /** Cours sur lequel s'appuie la réponse (ses citations [p. N] renvoient à ce cours). */
  course?: { id: string; title: string } | null;
}

const STORAGE_KEY = 'levelupjv-assistant';
const COURSE_KEY = 'levelupjv-assistant-course';
const AUTO = 'auto';
const SUGGESTIONS = [
  'Quelle est la différence entre une jointure et un produit cartésien ?',
  'Explique-moi GROUP BY et les fonctions d’agrégat avec un exemple.',
  'C’est quoi une clé primaire et une clé étrangère ?',
  'Comment fonctionne la différence entre UNION, INTERSECT et EXCEPT ?',
];

// Limites des fichiers joints (les mêmes que sur le serveur).
const MAX_FILES = 3;
const MB = 1024 * 1024;
const MAX_TOTAL = 15 * MB;
const ACCEPT = 'image/png,image/jpeg,image/webp,application/pdf,.pdf,.txt,.md,.sql,.py,.js,.mjs,.ts,.tsx,.jsx,.html,.htm,.css,.java,.c,.h,.cpp,.hpp,.cs,.php,.rb,.go,.rs,.kt,.sh,.json,.xml,.yml,.yaml,.csv,.ini,.conf,.log';
const isImage = (f: { mime: string; name: string }) => f.mime.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(f.name);
const limitFor = (f: File) => (isImage({ mime: f.type, name: f.name }) ? 5 * MB : f.type === 'application/pdf' || /\.pdf$/i.test(f.name) ? 10 * MB : 300 * 1024);
const sizeLabel = (n: number) => (n >= MB ? `${(n / MB).toFixed(1)} Mo` : `${Math.max(1, Math.round(n / 1024))} Ko`);
const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** Contenu d'un fichier en base64 (sans le préfixe « data:… ; base64, »). */
const readFile = (f: File) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ''));
    r.onerror = () => reject(new Error(`Impossible de lire « ${f.name} ».`));
    r.readAsDataURL(f);
  });

/** Conversation gardée dans l'onglet (sessionStorage) : elle survit à un changement de page, pas à la fermeture. */
function load(): Message[] {
  try {
    const v = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? '[]');
    return Array.isArray(v)
      ? v
          .filter((m) => (m?.role === 'user' || m?.role === 'assistant') && typeof m.content === 'string')
          .map((m) => ({ ...m, id: typeof m.id === 'string' ? m.id : newId() }))
      : [];
  } catch {
    return [];
  }
}

/** Chat pour poser ses questions sur les enseignements, appuyé sur les cours déposés, avec des fichiers joints. */
export default function Assistant() {
  const [messages, setMessages] = useState<Message[]>(load);
  const [input, setInput] = useState('');
  const [pending, setPending] = useState<Attachment[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [dragging, setDragging] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  // Contenu des fichiers joints, par message : renvoyé avec la conversation pour les questions de suivi (pas gardé dans
  // l'onglet, trop lourd : après un rechargement, seuls les noms restent).
  const payloads = useRef(new Map<string, Attachment[]>());

  // Une autre page peut envoyer une question toute faite (ex. « Expliquer cette diapo » depuis un défi ou la page Cours),
  // avec le cours et la diapositive concernés.
  const incoming = useLocation().state as { ask?: string; course?: string; page?: number } | null;
  const ask = incoming?.ask;
  const courseList = useApi<{ items: CourseInfo[] }>('/courses');
  const items = courseList.data?.items ?? [];
  // AUTO : le serveur choisit, à chaque question, le cours le plus proche ; sinon, l'identifiant du cours imposé.
  // Un cours envoyé par une autre page ne vaut que pour sa question (voir plus bas) : le choix habituel est gardé.
  const [choice, setChoice] = useState<string>(() => sessionStorage.getItem(COURSE_KEY) ?? AUTO);
  const forced = choice === AUTO ? null : (items.find((c) => c.id === choice) ?? null);
  const lastCourse = [...messages].reverse().find((m) => m.role === 'assistant' && m.course)?.course ?? null;
  // Cours affiché à côté du chat, et sa page.
  const [viewer, setViewer] = useState<{ id: string; page: number } | null>(incoming?.course && incoming.page ? { id: incoming.course, page: incoming.page } : null);
  const viewed = viewer ? (items.find((c) => c.id === viewer.id) ?? null) : null;

  useEffect(() => {
    try {
      sessionStorage.setItem(COURSE_KEY, choice);
    } catch {
      /* stockage indisponible */
    }
  }, [choice]);

  useEffect(() => {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(messages.slice(-40)));
    } catch {
      /* stockage indisponible : la conversation reste en mémoire */
    }
    end.current?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'end' });
  }, [messages, busy]);

  const addFiles = async (list: File[]) => {
    setError('');
    const room = MAX_FILES - pending.length;
    if (list.length > room) {
      setError(`Tu peux joindre ${MAX_FILES} fichiers au plus par message.`);
      list = list.slice(0, Math.max(0, room));
    }
    const added: Attachment[] = [];
    let total = pending.reduce((n, f) => n + f.size, 0);
    for (const f of list) {
      if (f.size > limitFor(f)) {
        setError(`« ${f.name} » est trop gros (${sizeLabel(limitFor(f))} au plus pour ce type de fichier).`);
        continue;
      }
      if (total + f.size > MAX_TOTAL) {
        setError('Les fichiers joints dépassent 15 Mo au total.');
        break;
      }
      try {
        added.push({ name: f.name || 'capture.png', mime: f.type || 'application/octet-stream', data: await readFile(f), size: f.size });
        total += f.size;
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Fichier illisible.');
      }
    }
    setPending((p) => [...p, ...added]);
  };

  const onPick = (e: ChangeEvent<HTMLInputElement>) => {
    void addFiles([...(e.target.files ?? [])]);
    e.target.value = '';
  };
  // Une capture d'écran collée (Ctrl+V) devient un fichier joint.
  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = [...e.clipboardData.files];
    if (files.length) {
      e.preventDefault();
      void addFiles(files);
    }
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    void addFiles([...e.dataTransfer.files]);
  };

  /** `courseOverride` : cours imposé pour cette question (« Expliquer cette diapo » porte sur le cours affiché). */
  const send = async (text: string, courseOverride?: string) => {
    const question = text.trim();
    if ((!question && pending.length === 0) || busy) return;
    const id = newId();
    const files = pending;
    const next: Message[] = [...messages, { id, role: 'user', content: question, ...(files.length ? { files: files.map((f) => ({ name: f.name, image: isImage(f) })) } : {}) }];
    if (files.length) payloads.current.set(id, files);
    setMessages(next);
    setInput('');
    setPending([]);
    setError('');
    setBusy(true);
    try {
      // Les fichiers des messages encore dans la fenêtre sont renvoyés, des plus récents aux plus anciens, dans la limite de 15 Mo.
      let budget = MAX_TOTAL;
      const recent = next.slice(-16);
      const withFiles = new Set<string>();
      for (const m of [...recent].reverse()) {
        const p = payloads.current.get(m.id);
        const size = p?.reduce((n, f) => n + f.size, 0) ?? 0;
        if (p && size <= budget) {
          withFiles.add(m.id);
          budget -= size;
        }
      }
      const body = {
        messages: recent.map((m) => ({
          role: m.role,
          content: m.content,
          ...(withFiles.has(m.id) ? { files: payloads.current.get(m.id)!.map(({ name, mime, data }) => ({ name, mime, data })) } : {}),
        })),
        course: courseOverride ?? choice,
        lastCourse: lastCourse?.id,
      };
      const res = await api<{ text: string; course: { id: string; title: string } | null }>('/chat', { body });
      setMessages([...next, { id: newId(), role: 'assistant', content: res.text, course: res.course }]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'L’assistant est indisponible.');
      setInput(question); // on rend la question et ses fichiers pour pouvoir réessayer
      setPending(files);
      payloads.current.delete(id);
      setMessages(messages);
    } finally {
      setBusy(false);
    }
  };

  const asked = useRef(false);
  useEffect(() => {
    if (!ask || asked.current || courseList.loading) return;
    asked.current = true;
    window.history.replaceState({}, ''); // un rechargement ne renvoie pas la question
    void send(ask, incoming?.course);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask, courseList.loading]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void send(input);
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void send(input);
    }
  };

  const openCourse = () => {
    const c = forced ?? (lastCourse && items.find((x) => x.id === lastCourse.id)) ?? items[0];
    if (c) setViewer({ id: c.id, page: 1 });
  };

  return (
    <div className="space-y-5">
      <Breadcrumb items={[{ label: 'Accueil', to: '/' }, { label: 'Assistant de cours' }]} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageTitle title="Assistant de cours" subtitle="Pose tes questions sur SQL, l’algo, le web, les réseaux… joins ton code, une capture ou un PDF, et fais-toi expliquer ce qui coince." />
        {messages.length > 0 && (
          <button
            onClick={() => {
              setMessages([]);
              payloads.current.clear();
              setError('');
            }}
            className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Nouvelle conversation
          </button>
        )}
      </div>

      {items.length > 0 && (
        <p className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-light px-3 py-1 font-semibold text-brand">
            <BookOpen className="h-3.5 w-3.5" /> Cours utilisé
          </span>
          <select value={forced ? forced.id : AUTO} onChange={(e) => setChoice(e.target.value)} aria-label="Cours sur lequel s’appuie l’assistant" className="max-w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs">
            <option value={AUTO}>Tous les cours (choix automatique selon la question)</option>
            {items.map((c) => (
              <option key={c.id} value={c.id}>
                {c.subjectLabel ? `${c.subjectLabel} · ` : ''}
                {c.title}
              </option>
            ))}
          </select>
          <button onClick={openCourse} className="font-medium text-brand-ink hover:underline">
            Ouvrir le cours
          </button>
        </p>
      )}

      <div className={viewer && viewed ? 'grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(340px,42%)]' : ''}>
        <section
          className={`flex h-[65vh] min-h-[420px] flex-col overflow-hidden rounded-lg border bg-white ${dragging ? 'border-2 border-dashed border-brand' : 'border-navy'}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
        >
          <div className="flex-1 space-y-4 overflow-y-auto p-4" aria-live="polite">
            {messages.length === 0 && (
              <div className="mx-auto max-w-xl space-y-4 pt-6 text-center">
                <Mascot pose="hello" className="fx-bob mx-auto h-28 w-28" />
                <p className="text-sm text-muted">Une notion pas claire ? Écris ta question, joins ton code ou une capture, ou commence par une de celles-ci.</p>
                <div className="flex flex-wrap justify-center gap-2">
                  {SUGGESTIONS.map((s) => (
                    <button key={s} onClick={() => void send(s)} className="rounded-full border border-slate-300 bg-panel px-3 py-1.5 text-left text-xs hover:border-brand">
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((m) =>
              m.role === 'user' ? (
                <div key={m.id} className="flex flex-col items-end gap-1">
                  {m.files && (
                    <div className="flex max-w-[85%] flex-wrap justify-end gap-1">
                      {m.files.map((f, i) => (
                        <FileChip key={i} name={f.name} image={f.image} />
                      ))}
                    </div>
                  )}
                  {m.content && <p className="max-w-[85%] whitespace-pre-line rounded-2xl rounded-br-sm bg-navy px-4 py-2 text-sm text-white">{m.content}</p>}
                </div>
              ) : (
                <div key={m.id} className="flex gap-3">
                  <Mascot pose="hello" className="h-9 w-9 shrink-0" />
                  <div className="min-w-0 max-w-[90%] rounded-2xl rounded-tl-sm bg-panel px-4 py-3">
                    <Markdown text={m.content} onCite={m.course ? (n) => setViewer({ id: m.course!.id, page: n }) : undefined} />
                    {m.course && (
                      <button onClick={() => setViewer({ id: m.course!.id, page: 1 })} className="mt-2 inline-flex items-center gap-1 text-[11px] text-muted hover:text-brand">
                        <BookOpen className="h-3 w-3" aria-hidden="true" /> D’après : {m.course.title}
                      </button>
                    )}
                  </div>
                </div>
              ),
            )}

            {busy && (
              <div className="flex gap-3" role="status">
                <Mascot pose="think" className="fx-bob h-9 w-9 shrink-0" />
                <p className="rounded-2xl rounded-tl-sm bg-panel px-4 py-3 text-sm text-muted">L’assistant réfléchit…</p>
              </div>
            )}
            <div ref={end} />
          </div>

          {error && (
            <p role="alert" className="border-t border-red-200 bg-red-50 px-4 py-2 text-xs text-red-800">
              {error}
            </p>
          )}

          <form onSubmit={submit} className="border-t border-slate-200 bg-white p-3">
            {pending.length > 0 && (
              <ul className="mb-2 flex flex-wrap gap-1.5" aria-label="Fichiers joints">
                {pending.map((f, i) => (
                  <li key={i}>
                    <FileChip name={f.name} image={isImage(f)} size={f.size} onRemove={() => setPending((p) => p.filter((_, j) => j !== i))} />
                  </li>
                ))}
              </ul>
            )}
            <div className="flex items-end gap-2">
              <input ref={fileInput} type="file" multiple accept={ACCEPT} onChange={onPick} className="sr-only" tabIndex={-1} aria-hidden="true" />
              <button
                type="button"
                onClick={() => fileInput.current?.click()}
                disabled={busy || pending.length >= MAX_FILES}
                title="Joindre un fichier : image, PDF, code ou texte (3 au plus)"
                aria-label="Joindre un fichier"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-slate-300 text-muted hover:border-brand hover:text-brand disabled:opacity-40"
              >
                <Paperclip className="h-4 w-4" />
              </button>
              <label htmlFor="question" className="sr-only">
                Ta question
              </label>
              <textarea
                id="question"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={onKey}
                onPaste={onPaste}
                rows={2}
                maxLength={2000}
                placeholder="Pose ta question… (Entrée pour envoyer, Maj + Entrée pour un retour à la ligne, Ctrl + V pour coller une capture)"
                className="min-h-[2.75rem] flex-1 resize-none rounded-md border border-slate-300 p-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
              />
              <button type="submit" disabled={busy || (!input.trim() && pending.length === 0)} className="inline-flex h-11 items-center gap-2 rounded-md bg-brand px-4 text-sm font-semibold text-white disabled:opacity-50">
                <Send className="h-4 w-4" /> Envoyer
              </button>
            </div>
          </form>
        </section>

        {viewer && viewed && (
          <CoursePanel
            course={viewed}
            page={viewer.page}
            onPage={(page) => setViewer({ id: viewed.id, page })}
            onClose={() => setViewer(null)}
            onExplain={(n) => void send(`Explique-moi la diapositive p. ${n} du cours, simplement et avec un exemple.`, viewed.id)}
          />
        )}
      </div>

      <p className="text-xs italic text-muted">
        Réponses générées par une IA : elles peuvent contenir des erreurs, vérifie avec ton cours. Les fichiers joints sont envoyés au fournisseur d’IA pour la réponse et ne sont pas gardés sur le serveur.
      </p>
    </div>
  );
}

function FileChip({ name, image, size, onRemove }: { name: string; image: boolean; size?: number; onRemove?: () => void }) {
  const Icon = image ? ImageIcon : FileText;
  return (
    <span className="inline-flex max-w-[16rem] items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs">
      <Icon className="h-3.5 w-3.5 shrink-0 text-brand" aria-hidden="true" />
      <span className="truncate" title={name}>
        {name}
      </span>
      {size !== undefined && <span className="shrink-0 text-muted">{sizeLabel(size)}</span>}
      {onRemove && (
        <button type="button" onClick={onRemove} aria-label={`Retirer ${name}`} className="shrink-0 rounded p-0.5 hover:bg-slate-100">
          <X className="h-3 w-3" />
        </button>
      )}
    </span>
  );
}
