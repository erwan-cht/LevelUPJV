import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Bell, BellOff, CheckCircle2, EyeOff, Flag, Lock, Pencil, Pin, Send, Trash2 } from 'lucide-react';
import { api, useApi } from '../../api';
import Markdown from '../../components/Markdown';
import PageState from '../../components/PageState';
import { AuthorName, FORUM_SUBJECTS, MarkdownEditor, VoteButton, useForumBase, type ForumAuthor } from '../../components/forum/ForumShared';
import { Card, buttonOutline, buttonPrimary, inputClass } from '../../components/ui';
import { formatWhen } from '../../format';

interface Post {
  id: number;
  body: string;
  author: ForumAuthor;
  score: number;
  voted: boolean;
  accepted: boolean;
  hidden: boolean;
  isNew: boolean;
  createdAt: string;
  editedAt: string | null;
  can: { edit: boolean };
}

interface Thread {
  id: number;
  title: string;
  body: string;
  subject: string | null;
  subjectLabel: string;
  challenge: { id: number; title: string } | null;
  author: ForumAuthor;
  score: number;
  voted: boolean;
  resolved: boolean;
  acceptedPostId: number | null;
  pinned: boolean;
  locked: boolean;
  hidden: boolean;
  following: boolean;
  createdAt: string;
  editedAt: string | null;
  openReports: number;
  can: { edit: boolean; delete: boolean; accept: boolean; moderate: boolean; answer: boolean };
  posts: Post[];
}

const small = 'inline-flex items-center gap-1 rounded border px-2 py-1 text-xs';

/** Un sujet du forum : la question, les réponses (la bonne en premier), répondre, voter, modérer. */
export default function ForumSujet() {
  const { id } = useParams();
  const base = useForumBase();
  const navigate = useNavigate();
  const data = useApi<Thread>(`/forum/threads/${id}`);
  const t = data.data;
  const [reply, setReply] = useState('');
  const [anonymous, setAnonymous] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState<'thread' | number | null>(null);
  const [reporting, setReporting] = useState<{ threadId?: number; postId?: number; reason: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<'thread' | number | null>(null);

  /** Lance une action, affiche son erreur éventuelle, puis relit le sujet. */
  const run = async (action: () => Promise<unknown>, done?: string) => {
    setError(null);
    setNotice(null);
    try {
      await action();
      if (done) setNotice(done);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action impossible.');
    } finally {
      void data.reload();
    }
  };

  const answer = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    await run(() => api(`/forum/threads/${id}/posts`, { body: { body: reply, anonymous } }).then(() => setReply('')));
    setBusy(false);
  };

  const studentSpace = base === '/forum';

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <Link to={base} className={`${buttonOutline} px-3 py-1.5 text-xs`}>
        <ArrowLeft className="h-3.5 w-3.5" /> Retour au forum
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

      <PageState loading={data.loading} error={data.error} onRetry={() => void data.reload()}>
        {t && (
          <>
            <Card className={t.hidden ? 'opacity-70' : ''}>
              {editing === 'thread' ? (
                <ThreadEditor thread={t} onCancel={() => setEditing(null)} onSave={(body) => run(() => api(`/forum/threads/${t.id}`, { method: 'PATCH', body }).then(() => setEditing(null)), 'Question modifiée.')} />
              ) : (
                <>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <h1 className="flex flex-wrap items-center gap-2 text-xl font-semibold">
                      {t.pinned && <Pin className="h-4 w-4 text-brand" aria-label="Épinglé" />}
                      {t.resolved && <CheckCircle2 className="h-5 w-5 text-green-700" aria-label="Résolu" />}
                      {t.locked && <Lock className="h-4 w-4 text-muted" aria-label="Verrouillé" />}
                      {t.title}
                    </h1>
                    <button
                      onClick={() => void run(() => api(`/forum/threads/${t.id}/follow`, { body: {} }))}
                      className={`${small} border-slate-300`}
                      title={t.following ? 'Ne plus être prévenu des nouvelles réponses' : 'Être prévenu des nouvelles réponses'}
                    >
                      {t.following ? <BellOff className="h-3.5 w-3.5" aria-hidden="true" /> : <Bell className="h-3.5 w-3.5" aria-hidden="true" />}
                      {t.following ? 'Ne plus suivre' : 'Suivre'}
                    </button>
                  </div>
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                    <span className="rounded bg-panel px-1.5 py-0.5 font-medium text-navy">{t.subjectLabel}</span>
                    {t.challenge &&
                      (studentSpace ? (
                        <Link to={`/defis/${t.challenge.id}`} className="text-brand-ink hover:underline">
                          Défi : {t.challenge.title}
                        </Link>
                      ) : (
                        <span>Défi : {t.challenge.title}</span>
                      ))}
                    <span>·</span>
                    <AuthorName author={t.author} />
                    <span>· {formatWhen(t.createdAt)}</span>
                    {t.editedAt && <span>· modifié</span>}
                    {t.hidden && <span className="font-semibold text-red-700">· masqué aux étudiants</span>}
                  </p>
                  <div className="mt-4">
                    <Markdown text={t.body} />
                  </div>
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <VoteButton score={t.score} voted={t.voted} disabled={t.author.mine} onToggle={() => void run(() => api(`/forum/threads/${t.id}/vote`, { body: {} }))} />
                    {t.can.edit && (
                      <button onClick={() => setEditing('thread')} className={`${small} border-slate-300`}>
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Modifier
                      </button>
                    )}
                    {t.can.delete &&
                      (confirmDelete === 'thread' ? (
                        <>
                          <button onClick={() => void run(() => api(`/forum/threads/${t.id}`, { method: 'DELETE' }).then(() => navigate(base)))} className={`${small} border-red-600 bg-red-600 font-semibold text-white`}>
                            Supprimer le sujet
                          </button>
                          <button onClick={() => setConfirmDelete(null)} className={`${small} border-slate-300`}>
                            Annuler
                          </button>
                        </>
                      ) : (
                        <button onClick={() => setConfirmDelete('thread')} className={`${small} border-red-600 text-red-600`}>
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Supprimer
                        </button>
                      ))}
                    {!t.author.mine && (
                      <button onClick={() => setReporting({ threadId: t.id, reason: '' })} className={`${small} border-slate-300 text-muted`}>
                        <Flag className="h-3.5 w-3.5" aria-hidden="true" /> Signaler
                      </button>
                    )}
                  </div>
                  {reporting?.threadId === t.id && <ReportForm value={reporting.reason} onChange={(reason) => setReporting({ ...reporting, reason })} onCancel={() => setReporting(null)} onSend={() => void run(() => api('/forum/report', { body: { threadId: t.id, reason: reporting.reason } }).then(() => setReporting(null)), 'Merci : un enseignant va regarder ce message.')} />}
                </>
              )}

              {t.can.moderate && (
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3 text-xs">
                  <span className="font-semibold text-muted">Modération :</span>
                  <button onClick={() => void run(() => api(`/forum/threads/${t.id}`, { method: 'PATCH', body: { pinned: !t.pinned } }))} className={`${small} border-slate-300`}>
                    <Pin className="h-3.5 w-3.5" aria-hidden="true" /> {t.pinned ? 'Désépingler' : 'Épingler'}
                  </button>
                  <button onClick={() => void run(() => api(`/forum/threads/${t.id}`, { method: 'PATCH', body: { locked: !t.locked } }))} className={`${small} border-slate-300`}>
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" /> {t.locked ? 'Déverrouiller' : 'Verrouiller'}
                  </button>
                  <button onClick={() => void run(() => api(`/forum/threads/${t.id}`, { method: 'PATCH', body: { hidden: !t.hidden } }))} className={`${small} border-red-600 text-red-600`}>
                    <EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> {t.hidden ? 'Rendre visible' : 'Masquer le sujet'}
                  </button>
                  {t.openReports > 0 && (
                    <Link to={base} className="font-semibold text-red-700 hover:underline">
                      {t.openReports} signalement{t.openReports > 1 ? 's' : ''} en attente
                    </Link>
                  )}
                </div>
              )}
            </Card>

            <h2 className="text-sm font-semibold">
              {t.posts.length} réponse{t.posts.length > 1 ? 's' : ''}
              {t.resolved && <span className="ml-2 text-xs font-normal text-green-800">· résolu</span>}
            </h2>

            <ul className="space-y-3">
              {t.posts.map((p) => (
                <li key={p.id} className={`rounded-lg bg-white p-4 ${p.accepted ? 'ring-2 ring-green-600' : p.author.role !== 'STUDENT' && !p.author.anonymous ? 'ring-1 ring-brand/50' : ''} ${p.hidden ? 'opacity-60' : ''}`}>
                  {p.accepted && (
                    <p className="mb-2 inline-flex items-center gap-1 rounded bg-green-100 px-2 py-0.5 text-xs font-semibold text-green-800">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Réponse acceptée
                    </p>
                  )}
                  <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
                    <AuthorName author={p.author} />
                    <span>· {formatWhen(p.createdAt)}</span>
                    {p.editedAt && <span>· modifié</span>}
                    {p.isNew && <span className="rounded-full bg-brand px-2 py-0.5 text-[10px] font-bold uppercase text-white">Nouveau</span>}
                    {p.hidden && <span className="font-semibold text-red-700">· masquée aux étudiants</span>}
                  </p>
                  {editing === p.id ? (
                    <PostEditor initial={p.body} onCancel={() => setEditing(null)} onSave={(body) => run(() => api(`/forum/posts/${p.id}`, { method: 'PATCH', body: { body } }).then(() => setEditing(null)), 'Réponse modifiée.')} />
                  ) : (
                    <div className="mt-2">
                      <Markdown text={p.body} />
                    </div>
                  )}
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <VoteButton score={p.score} voted={p.voted} disabled={p.author.mine} onToggle={() => void run(() => api(`/forum/posts/${p.id}/vote`, { body: {} }))} />
                    {t.can.accept && !p.hidden && (
                      <button
                        onClick={() => void run(() => api(`/forum/threads/${t.id}/accept`, { body: { postId: p.accepted ? null : p.id } }), p.accepted ? undefined : 'Sujet marqué comme résolu.')}
                        className={`${small} ${p.accepted ? 'border-slate-300' : 'border-green-700 text-green-800'}`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> {p.accepted ? 'Retirer « bonne réponse »' : 'C’est la bonne réponse'}
                      </button>
                    )}
                    {p.can.edit && editing !== p.id && (
                      <button onClick={() => setEditing(p.id)} className={`${small} border-slate-300`}>
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Modifier
                      </button>
                    )}
                    {p.can.edit &&
                      (confirmDelete === p.id ? (
                        <>
                          <button onClick={() => void run(() => api(`/forum/posts/${p.id}`, { method: 'DELETE' }).then(() => setConfirmDelete(null)), 'Réponse supprimée.')} className={`${small} border-red-600 bg-red-600 font-semibold text-white`}>
                            Supprimer
                          </button>
                          <button onClick={() => setConfirmDelete(null)} className={`${small} border-slate-300`}>
                            Annuler
                          </button>
                        </>
                      ) : (
                        <button onClick={() => setConfirmDelete(p.id)} className={`${small} border-red-600 text-red-600`} aria-label="Supprimer cette réponse">
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      ))}
                    {t.can.moderate && (
                      <button onClick={() => void run(() => api(`/forum/posts/${p.id}`, { method: 'PATCH', body: { hidden: !p.hidden } }))} className={`${small} border-slate-300`}>
                        <EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> {p.hidden ? 'Rendre visible' : 'Masquer'}
                      </button>
                    )}
                    {!p.author.mine && (
                      <button onClick={() => setReporting({ postId: p.id, reason: '' })} className={`${small} border-slate-300 text-muted`}>
                        <Flag className="h-3.5 w-3.5" aria-hidden="true" /> Signaler
                      </button>
                    )}
                  </div>
                  {reporting?.postId === p.id && <ReportForm value={reporting.reason} onChange={(reason) => setReporting({ ...reporting, reason })} onCancel={() => setReporting(null)} onSend={() => void run(() => api('/forum/report', { body: { postId: p.id, reason: reporting.reason } }).then(() => setReporting(null)), 'Merci : un enseignant va regarder ce message.')} />}
                </li>
              ))}
            </ul>

            {t.can.answer ? (
              <Card>
                <form onSubmit={answer} className="space-y-3">
                  <label htmlFor="forum-reponse" className="block text-sm font-semibold">
                    Ta réponse
                  </label>
                  <MarkdownEditor id="forum-reponse" value={reply} onChange={setReply} placeholder="Explique la piste plutôt que de donner la solution complète d’un défi." />
                  <div className="flex flex-wrap items-center gap-3">
                    <button type="submit" disabled={busy || reply.trim().length < 2} className={buttonPrimary}>
                      <Send className="h-4 w-4" aria-hidden="true" /> {busy ? 'Envoi…' : 'Répondre'}
                    </button>
                    {studentSpace && (
                      <label className="flex items-center gap-2 text-xs">
                        <input type="checkbox" checked={anonymous} onChange={(e) => setAnonymous(e.target.checked)} /> Répondre anonymement
                      </label>
                    )}
                  </div>
                </form>
              </Card>
            ) : (
              <p className="rounded-lg bg-panel p-4 text-sm text-muted">
                <Lock className="mr-1 inline h-4 w-4" aria-hidden="true" /> Ce sujet est verrouillé : on ne peut plus y répondre.
              </p>
            )}
          </>
        )}
      </PageState>
    </div>
  );
}

function ReportForm({ value, onChange, onSend, onCancel }: { value: string; onChange: (v: string) => void; onSend: () => void; onCancel: () => void }) {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 rounded-md bg-panel p-2">
      <label htmlFor="motif-signalement" className="sr-only">
        Motif du signalement
      </label>
      <input id="motif-signalement" value={value} onChange={(e) => onChange(e.target.value)} maxLength={300} placeholder="Que se passe-t-il ? (insulte, solution complète d’un défi, hors sujet…)" className={`${inputClass} min-w-0 flex-1 py-1 text-xs`} />
      <button onClick={onSend} disabled={!value.trim()} className={`${small} border-red-600 bg-red-600 font-semibold text-white disabled:opacity-50`}>
        Signaler
      </button>
      <button onClick={onCancel} className={`${small} border-slate-300`}>
        Annuler
      </button>
    </div>
  );
}

function ThreadEditor({ thread, onSave, onCancel }: { thread: Thread; onSave: (body: { title: string; body: string; subject: string }) => void; onCancel: () => void }) {
  const [title, setTitle] = useState(thread.title);
  const [body, setBody] = useState(thread.body);
  const [subject, setSubject] = useState(thread.subject ?? '');
  return (
    <div className="space-y-3">
      <label className="block text-sm">
        <span className="mb-1 block font-medium">Titre</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={150} className={inputClass} />
      </label>
      <label className="block text-sm">
        <span className="mb-1 block font-medium">Matière</span>
        <select value={subject} onChange={(e) => setSubject(e.target.value)} className={inputClass}>
          <option value="">Général</option>
          {FORUM_SUBJECTS.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </select>
      </label>
      <MarkdownEditor id="forum-edition-sujet" value={body} onChange={setBody} rows={8} />
      <div className="flex gap-2">
        <button onClick={() => onSave({ title, body, subject })} className={buttonPrimary}>
          Enregistrer
        </button>
        <button onClick={onCancel} className={buttonOutline}>
          Annuler
        </button>
      </div>
    </div>
  );
}

function PostEditor({ initial, onSave, onCancel }: { initial: string; onSave: (body: string) => void; onCancel: () => void }) {
  const [body, setBody] = useState(initial);
  return (
    <div className="mt-2 space-y-2">
      <MarkdownEditor id="forum-edition-reponse" value={body} onChange={setBody} />
      <div className="flex gap-2">
        <button onClick={() => onSave(body)} className={`${buttonPrimary} text-xs`}>
          Enregistrer
        </button>
        <button onClick={onCancel} className={`${buttonOutline} text-xs`}>
          Annuler
        </button>
      </div>
    </div>
  );
}
