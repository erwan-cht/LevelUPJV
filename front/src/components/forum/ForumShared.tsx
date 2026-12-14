import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { GraduationCap, ThumbsUp } from 'lucide-react';
import Markdown from '../Markdown';

// Forum : types et petits composants communs à la liste, à un sujet et au formulaire.

export interface ForumAuthor {
  name: string;
  role: 'STUDENT' | 'TEACHER' | 'ADMIN';
  anonymous: boolean;
  avatarUrl: string | null;
  mine: boolean;
}

export const FORUM_SUBJECTS = [
  { key: 'DATABASES', label: 'Bases de données' },
  { key: 'ALGORITHMICS', label: 'Algorithmique' },
  { key: 'WEB_DEV', label: 'Développement web' },
  { key: 'NETWORKS_SYSTEMS', label: 'Réseaux & systèmes' },
] as const;

/** Le forum est le même pour tous ; son adresse dépend de l'espace (étudiant, enseignant, administrateur). */
export function useForumBase(): string {
  const { pathname } = useLocation();
  if (pathname.startsWith('/enseignant')) return '/enseignant/forum';
  if (pathname.startsWith('/admin')) return '/admin/forum';
  return '/forum';
}

/** Nom de l'auteur, avec un badge pour les enseignants. */
export function AuthorName({ author }: { author: ForumAuthor }) {
  const staff = author.role !== 'STUDENT' && !author.anonymous;
  return (
    <span className={`inline-flex items-center gap-1 font-medium ${staff ? 'text-brand-ink' : ''}`}>
      {staff && <GraduationCap className="h-3.5 w-3.5" aria-hidden="true" />}
      {author.name}
      {staff && <span className="rounded bg-brand-light px-1.5 py-0.5 text-[10px] font-semibold uppercase text-brand">{author.role === 'ADMIN' ? 'Admin' : 'Enseignant'}</span>}
    </span>
  );
}

/** Vote « utile » : compteur et bascule (désactivé pour ses propres messages). */
export function VoteButton({ score, voted, disabled, onToggle }: { score: number; voted: boolean; disabled?: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={disabled}
      aria-pressed={voted}
      title={disabled ? 'Tu ne peux pas voter pour ton propre message' : voted ? 'Retirer mon vote' : 'Ce message est utile'}
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
        voted ? 'border-brand bg-brand text-white' : 'border-slate-300 bg-white text-navy hover:border-brand'
      }`}
    >
      <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" /> {score}
    </button>
  );
}

/** Zone de texte Markdown avec un onglet d'aperçu. */
export function MarkdownEditor({ id, value, onChange, placeholder, rows = 6 }: { id: string; value: string; onChange: (v: string) => void; placeholder?: string; rows?: number }) {
  const [preview, setPreview] = useState(false);
  return (
    <div className="rounded-md border border-slate-300 bg-white">
      <div className="flex items-center gap-1 border-b border-slate-200 px-2 py-1 text-xs" role="tablist">
        {(['Écrire', 'Aperçu'] as const).map((label, i) => (
          <button
            key={label}
            type="button"
            role="tab"
            aria-selected={preview === (i === 1)}
            onClick={() => setPreview(i === 1)}
            className={`rounded px-2 py-1 font-medium ${preview === (i === 1) ? 'bg-navy text-white' : 'text-navy hover:bg-slate-100'}`}
          >
            {label}
          </button>
        ))}
        <span className="ml-auto text-[11px] text-muted">Markdown : **gras**, `code`, ```sql pour un bloc de code</span>
      </div>
      {preview ? (
        <div className="min-h-[8rem] p-3">{value.trim() ? <Markdown text={value} /> : <p className="text-sm text-muted">Rien à prévisualiser.</p>}</div>
      ) : (
        <textarea id={id} value={value} onChange={(e) => onChange(e.target.value)} rows={rows} maxLength={8000} placeholder={placeholder} className="block w-full resize-y rounded-b-md p-3 text-sm focus:outline-none" />
      )}
    </div>
  );
}
