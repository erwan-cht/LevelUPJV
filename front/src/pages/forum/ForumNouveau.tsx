import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Send } from 'lucide-react';
import { api } from '../../api';
import { FORUM_SUBJECTS, MarkdownEditor, useForumBase } from '../../components/forum/ForumShared';
import { Card, PageTitle, buttonOutline, buttonPrimary, inputClass } from '../../components/ui';

/** Poser une question. `?challenge=<id>&challengeTitle=…&subject=<clé>` : question sur un défi, matière déjà choisie. */
export default function ForumNouveau() {
  const base = useForumBase();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const challengeId = params.get('challenge');
  const [title, setTitle] = useState(params.get('title') ?? '');
  const [body, setBody] = useState('');
  const [subject, setSubject] = useState(params.get('subject') ?? '');
  const [anonymous, setAnonymous] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const student = base === '/forum';

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ id: number }>('/forum/threads', { body: { title, body, subject, anonymous, challengeId } });
      navigate(`${base}/${r.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Envoi impossible.');
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Link to={base} className={`${buttonOutline} px-3 py-1.5 text-xs`}>
        <ArrowLeft className="h-3.5 w-3.5" /> Retour au forum
      </Link>
      <PageTitle title="Poser une question" subtitle="Un bon titre résume le problème ; dans le texte, dis ce que tu as essayé et colle ton code entre ``` pour qu’il reste lisible." />

      <Card>
        <form onSubmit={submit} className="space-y-4">
          {challengeId && (
            <p className="rounded bg-brand-light px-3 py-2 text-xs text-brand-ink">
              Question liée au défi « {params.get('challengeTitle') ?? `n° ${challengeId}`} ». Ne colle pas ta solution complète : décris où tu bloques.
            </p>
          )}
          <label className="block text-sm">
            <span className="mb-1 block font-medium">Titre</span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} required minLength={8} maxLength={150} placeholder="Pourquoi mon GROUP BY renvoie une erreur ?" className={inputClass} />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium">Matière</span>
            <select value={subject} onChange={(e) => setSubject(e.target.value)} className={inputClass}>
              <option value="">Général (méthodes, organisation…)</option>
              {FORUM_SUBJECTS.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <div className="text-sm">
            <label htmlFor="forum-texte" className="mb-1 block font-medium">
              Ta question
            </label>
            <MarkdownEditor id="forum-texte" value={body} onChange={setBody} rows={10} placeholder={'J’essaie de compter les commandes par client :\n```sql\nSELECT nom, COUNT(*) FROM …\n```\nmais j’obtiens…'} />
          </div>
          {student && (
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={anonymous} onChange={(e) => setAnonymous(e.target.checked)} className="mt-1" />
              <span>
                Poser anonymement
                <span className="block text-xs text-muted">Les autres étudiants ne verront pas ton nom. Les enseignants le voient (modération).</span>
              </span>
            </label>
          )}
          {error && (
            <p role="alert" className="rounded bg-red-50 px-3 py-2 text-sm text-red-800">
              {error}
            </p>
          )}
          <button type="submit" disabled={busy} className={buttonPrimary}>
            <Send className="h-4 w-4" aria-hidden="true" /> {busy ? 'Envoi…' : 'Publier la question'}
          </button>
        </form>
      </Card>
    </div>
  );
}
