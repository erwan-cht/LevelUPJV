import { useRef, useState, type FormEvent } from 'react';
import { FileUp } from 'lucide-react';
import { api, getToken, useApi } from '../../api';
import CoursePanel, { type CourseInfo } from '../../components/CoursePanel';
import PageState from '../../components/PageState';
import { Card, CardTitle, PageTitle, Toggle, buttonPrimary, inputClass } from '../../components/ui';

type SubjectKey = 'DATABASES' | 'ALGORITHMICS' | 'WEB_DEV' | 'NETWORKS_SYSTEMS';

interface ManagedCourse {
  id: string;
  title: string;
  author: string;
  subject: SubjectKey;
  subjectLabel: string;
  pages: number;
  emptyPages: number;
  visible: boolean;
  uploadedBy: string | null;
  createdAt: string;
}

const SUBJECTS: { key: SubjectKey; label: string }[] = [
  { key: 'DATABASES', label: 'Bases de données' },
  { key: 'ALGORITHMICS', label: 'Algorithmique' },
  { key: 'WEB_DEV', label: 'Développement web' },
  { key: 'NETWORKS_SYSTEMS', label: 'Réseaux & systèmes' },
];
const MAX_MB = 30;

/** Bibliothèque de cours côté enseignant : déposer un PDF, le masquer, le supprimer. */
export default function CoursEnseignant() {
  const list = useApi<{ items: ManagedCourse[] }>('/courses/manage');
  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [subject, setSubject] = useState<SubjectKey>('DATABASES');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ course: CourseInfo; page: number } | null>(null);

  const pick = (f: File | null) => {
    setError(null);
    setNotice(null);
    if (f && f.size > MAX_MB * 1024 * 1024) {
      setError(`Ce fichier dépasse ${MAX_MB} Mo.`);
      f = null;
    }
    setFile(f);
    // Titre proposé à partir du nom du fichier, sans écraser celui déjà saisi.
    if (f && !title.trim()) setTitle(f.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim());
  };

  const upload = async (e: FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const params = new URLSearchParams({ title, author, subject });
      const res = await fetch(`/api/courses/upload?${params}`, {
        method: 'POST',
        body: file,
        headers: { 'Content-Type': 'application/pdf', Authorization: `Bearer ${getToken() ?? ''}` },
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; pages?: number; emptyPages?: number };
      if (!res.ok) throw new Error(res.status === 413 ? `Ce fichier dépasse ${MAX_MB} Mo.` : (data.error ?? 'Dépôt impossible.'));
      setNotice(
        `Cours déposé : ${data.pages} pages.` +
          (data.emptyPages ? ` ${data.emptyPages} page${data.emptyPages > 1 ? 's' : ''} sans texte (images ou scan) : la recherche et l’assistant ne ${data.emptyPages > 1 ? 'les' : 'la'} verront pas.` : ''),
      );
      setFile(null);
      setTitle('');
      if (fileInput.current) fileInput.current.value = '';
      void list.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Dépôt impossible.');
    } finally {
      setBusy(false);
    }
  };

  const patch = async (c: ManagedCourse, body: Partial<Pick<ManagedCourse, 'visible' | 'subject'>>) => {
    list.setData((d) => d && { items: d.items.map((x) => (x.id === c.id ? { ...x, ...body } : x)) });
    try {
      await api(`/courses/${c.id}`, { method: 'PATCH', body });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Modification impossible.');
      void list.reload();
    }
  };

  const remove = async (c: ManagedCourse) => {
    try {
      await api(`/courses/${c.id}`, { method: 'DELETE' });
      if (preview?.course.id === c.id) setPreview(null);
      void list.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Suppression impossible.');
    } finally {
      setConfirmDelete(null);
    }
  };

  return (
    <div className="space-y-5">
      <PageTitle title="Cours" subtitle="Déposez vos supports en PDF : vos étudiants les retrouvent dans leur onglet Cours, et l’assistant, le quiz et le tuteur s’appuient dessus." />

      <div className="grid gap-5 lg:grid-cols-[380px_1fr]">
        <Card>
          <CardTitle>Déposer un cours</CardTitle>
          <form onSubmit={upload} className="mt-4 space-y-3">
            <label className="flex cursor-pointer flex-col items-center gap-2 rounded-md border-2 border-dashed border-slate-300 bg-white p-5 text-center text-sm hover:border-brand">
              <FileUp className="h-6 w-6 text-brand" aria-hidden="true" />
              <span className="font-medium">{file ? file.name : 'Choisir un PDF'}</span>
              <span className="text-xs text-muted">{file ? `${(file.size / 1024 / 1024).toFixed(1)} Mo` : `${MAX_MB} Mo au plus`}</span>
              <input ref={fileInput} type="file" accept="application/pdf,.pdf" className="sr-only" onChange={(e) => pick(e.target.files?.[0] ?? null)} />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block font-medium">Titre</span>
              <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} required placeholder="Bases de données relationnelles et SQL" className={inputClass} />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block font-medium">Auteur</span>
              <input value={author} onChange={(e) => setAuthor(e.target.value)} maxLength={80} placeholder="B. Kervella" className={inputClass} />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block font-medium">Matière</span>
              <select value={subject} onChange={(e) => setSubject(e.target.value as SubjectKey)} className={inputClass}>
                {SUBJECTS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
              </select>
            </label>
            {error && <p role="alert" className="rounded bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
            {notice && <p role="status" className="rounded bg-green-100 px-3 py-2 text-sm text-green-800">{notice}</p>}
            <button type="submit" disabled={busy || !file || !title.trim()} className={`${buttonPrimary} w-full`}>
              {busy ? 'Envoi et lecture du PDF…' : 'Déposer le cours'}
            </button>
          </form>
        </Card>

        <Card className="min-w-0">
          <CardTitle>Cours déposés</CardTitle>
          <PageState loading={list.loading} error={list.error} onRetry={() => void list.reload()}>
            {list.data?.items.length === 0 ? (
              <p className="mt-3 text-sm text-muted">Aucun cours pour l’instant.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {list.data?.items.map((c) => (
                  <li key={c.id} className={`rounded-md bg-white p-3 text-sm ${c.visible ? '' : 'opacity-70'}`}>
                    <div className="flex flex-wrap items-center gap-3">
                      <button onClick={() => setPreview({ course: c, page: 1 })} className="min-w-0 flex-1 text-left hover:text-brand">
                        <span className="block truncate font-medium">{c.title}</span>
                        <span className="block text-xs text-muted">
                          {c.author && `${c.author} · `}{c.pages} pages{c.emptyPages ? ` (${c.emptyPages} sans texte)` : ''}{c.uploadedBy ? ` · déposé par ${c.uploadedBy}` : ''}
                        </span>
                      </button>
                      <select value={c.subject} onChange={(e) => void patch(c, { subject: e.target.value as SubjectKey })} aria-label={`Matière de ${c.title}`} className="rounded border border-slate-300 bg-white px-2 py-1 text-xs">
                        {SUBJECTS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                      </select>
                      <span className="flex items-center gap-2 text-xs">
                        <Toggle checked={c.visible} onChange={(v) => void patch(c, { visible: v })} label={`Visible par les étudiants : ${c.title}`} />
                        {c.visible ? 'Visible' : 'Masqué'}
                      </span>
                      {confirmDelete === c.id ? (
                        <span className="flex gap-1.5">
                          <button onClick={() => void remove(c)} className="rounded bg-red-600 px-2 py-1 text-xs font-semibold text-white">Supprimer</button>
                          <button onClick={() => setConfirmDelete(null)} className="rounded border border-slate-300 px-2 py-1 text-xs">Annuler</button>
                        </span>
                      ) : (
                        <button onClick={() => setConfirmDelete(c.id)} className="rounded border border-red-600 px-2 py-1 text-xs text-red-600 hover:bg-red-50">Supprimer</button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </PageState>
        </Card>
      </div>

      {preview && (
        <CoursePanel
          course={preview.course}
          page={preview.page}
          onPage={(page) => setPreview((p) => p && { ...p, page })}
          onClose={() => setPreview(null)}
          className="h-[75vh] min-h-[480px]"
        />
      )}
    </div>
  );
}
