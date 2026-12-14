import { useEffect, useMemo, useState } from 'react';
import { Bot, Check, ChevronRight, Copy, FileCode2, Folder, GitBranch, GitCommitHorizontal, Lock, Terminal, X } from 'lucide-react';
import { api, useApi } from '../../api';
import Markdown from '../Markdown';
import PageState from '../PageState';
import { Card, CardTitle } from '../ui';
import { formatDateTime } from './saeShared';

interface Repo {
  clonePath: string;
  username: string;
  canPush: boolean;
  empty: boolean;
  branch: string;
  branches: { name: string; date: string }[];
  files: { path: string; size: number }[];
  commits: { sha: string; message: string; author: string; gitAuthor: string; date: string; additions: number; deletions: number }[];
  totalCommits: number;
  contributions: { userId: number; name: string; commits: number; lines: number; share: number }[];
  pushes: { id: number; ref: string; by: string; commitCount: number; reviewStatus: 'none' | 'pending' | 'done' | 'failed'; review: string | null; at: string }[];
}
interface FileView {
  path: string;
  size: number;
  binary: boolean;
  truncated: boolean;
  content: string;
}

const BAR_COLORS = ['bg-brand', 'bg-navy', 'bg-emerald-500', 'bg-sky-500', 'bg-violet-500', 'bg-rose-500'];
const formatSize = (n: number) => (n < 1024 ? `${n} o` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} Ko` : `${(n / 1024 / 1024).toFixed(1)} Mo`);

/** Onglet « Code » d'une équipe : adresse du dépôt git, fichiers, commits, part de chaque membre, relectures par l'IA. */
export default function SaeCode({ teamId }: { teamId: number }) {
  const [branch, setBranch] = useState('');
  const path = `/sae/teams/${teamId}/repo${branch ? `?branch=${encodeURIComponent(branch)}` : ''}`;
  const repo = useApi<Repo>(path);
  const r = repo.data;
  const [file, setFile] = useState<string | null>(null);
  const [commit, setCommit] = useState<string | null>(null);

  // Les pushes arrivent en dehors de la plateforme : on relit le dépôt de temps en temps, et plus souvent pendant une relecture.
  const pending = r?.pushes.some((p) => p.reviewStatus === 'pending');
  useEffect(() => {
    const t = window.setInterval(
      () => {
        void api<Repo>(path)
          .then(repo.setData)
          .catch(() => undefined);
      },
      pending ? 8_000 : 45_000,
    );
    return () => window.clearInterval(t);
  }, [path, pending]);

  return (
    <PageState loading={repo.loading && !r} error={repo.error} onRetry={() => void repo.reload()}>
      {r && (
        <div className="space-y-5">
          <CloneCard r={r} />
          {r.empty ? (
            <Card className="text-center">
              <GitBranch className="mx-auto h-8 w-8 text-muted" />
              <p className="mt-2 font-semibold">Le dépôt est encore vide</p>
              <p className="mt-1 text-sm text-muted">Dès le premier push, les fichiers, les commits et la part de chacun s’afficheront ici.</p>
            </Card>
          ) : (
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
              <div className="space-y-5">
                <Files r={r} onBranch={setBranch} onOpen={setFile} />
                <Reviews r={r} />
              </div>
              <div className="space-y-5">
                <Contributions r={r} />
                <Commits r={r} onOpen={setCommit} />
              </div>
            </div>
          )}
          {file && <FileModal teamId={teamId} path={file} branch={r.branch} onClose={() => setFile(null)} />}
          {commit && <CommitModal teamId={teamId} sha={commit} onClose={() => setCommit(null)} />}
        </div>
      )}
    </PageState>
  );
}

function CloneCard({ r }: { r: Repo }) {
  const url = `${window.location.origin}${r.clonePath}`;
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      /* presse-papiers refusé : l'adresse reste sélectionnable */
    }
  };
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <CardTitle>Dépôt git de l’équipe</CardTitle>
        {!r.canPush && (
          <span className="inline-flex items-center gap-1 rounded-full bg-page px-2.5 py-1 text-xs font-medium text-muted">
            <Lock className="h-3.5 w-3.5" /> Lecture seule
          </span>
        )}
      </div>
      <div className="mt-3 flex items-stretch overflow-hidden rounded-lg border border-slate-200">
        <code className="min-w-0 flex-1 truncate bg-page px-3 py-2.5 text-sm select-all">{url}</code>
        <button type="button" onClick={() => void copy()} className="inline-flex items-center gap-1.5 border-l border-slate-200 bg-white px-3 text-sm font-medium hover:bg-page">
          {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />} {copied ? 'Copiée' : 'Copier'}
        </button>
      </div>
      <details className="group mt-3 text-sm" open={r.empty}>
        <summary className="inline-flex cursor-pointer items-center gap-1 font-medium text-brand-ink">
          <ChevronRight className="h-4 w-4 transition group-open:rotate-90" /> Mode d’emploi
        </summary>
        <div className="mt-3 space-y-3 text-muted">
          <p>
            Identifiant : <strong className="text-navy">{r.username}</strong>, mot de passe : celui de LevelUPJV. Git le demande au premier clone, puis le retient.
          </p>
          <pre className="overflow-x-auto rounded-lg bg-navy p-4 text-xs leading-relaxed text-slate-100">
            <Terminal className="mb-2 h-4 w-4 text-slate-400" />
            {`git clone ${url}
cd ${r.clonePath.split('/').pop()?.replace(/\.git$/, '')}
# … travaillez, puis :
git add .
git commit -m "Ce que j'ai fait"
git push`}
          </pre>
          <p>Pour que vos commits vous soient bien attribués, configurez git avec votre adresse de l’université : <code className="rounded bg-page px-1">git config --global user.email "prenom.nom@…"</code>.</p>
          <p>À chaque push, l’IA relit le code envoyé et laisse ses remarques ci-dessous. Taille maximale d’un push : 30 Mo.</p>
        </div>
      </details>
    </Card>
  );
}

/** Fichiers de la branche affichée, regroupés par dossier. */
function Files({ r, onBranch, onOpen }: { r: Repo; onBranch: (b: string) => void; onOpen: (p: string) => void }) {
  const groups = useMemo(() => {
    const map = new Map<string, Repo['files']>();
    for (const f of r.files) {
      const i = f.path.lastIndexOf('/');
      const dir = i === -1 ? '' : f.path.slice(0, i);
      map.set(dir, [...(map.get(dir) ?? []), f]);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [r.files]);
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <CardTitle>Fichiers</CardTitle>
        <label className="inline-flex items-center gap-2 text-sm">
          <GitBranch className="h-4 w-4 text-muted" />
          <select value={r.branch} onChange={(e) => onBranch(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-sm">
            {r.branches.map((b) => (
              <option key={b.name} value={b.name}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <ul className="mt-3 max-h-[28rem] divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-100 text-sm">
        {groups.map(([dir, files]) => (
          <li key={dir || '.'}>
            {dir && (
              <p className="flex items-center gap-2 bg-page px-3 py-1.5 text-xs font-semibold text-muted">
                <Folder className="h-3.5 w-3.5" /> {dir}/
              </p>
            )}
            <ul>
              {files.map((f) => (
                <li key={f.path}>
                  <button type="button" onClick={() => onOpen(f.path)} className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-brand-light/50">
                    <FileCode2 className="h-4 w-4 shrink-0 text-muted" />
                    <span className="min-w-0 flex-1 truncate">{f.path.slice(dir ? dir.length + 1 : 0)}</span>
                    <span className="text-xs text-muted">{formatSize(f.size)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Contributions({ r }: { r: Repo }) {
  return (
    <Card>
      <CardTitle>Part de chacun</CardTitle>
      <p className="mt-1 text-xs text-muted">D’après les lignes ajoutées ou supprimées, sur {r.totalCommits} commit{r.totalCommits > 1 ? 's' : ''}.</p>
      <div className="mt-4 flex h-3 overflow-hidden rounded-full bg-page">
        {r.contributions.map((c, i) => (c.share > 0 ? <div key={c.userId} className={BAR_COLORS[i % BAR_COLORS.length]} style={{ width: `${c.share}%` }} title={`${c.name} : ${c.share} %`} /> : null))}
      </div>
      <ul className="mt-4 space-y-2 text-sm">
        {r.contributions.map((c, i) => (
          <li key={c.userId} className="flex items-center gap-2">
            <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${BAR_COLORS[i % BAR_COLORS.length]}`} />
            <span className="min-w-0 flex-1 truncate">{c.name}</span>
            <span className="text-xs text-muted">
              {c.commits} commit{c.commits > 1 ? 's' : ''}
            </span>
            <span className={`w-11 text-right font-semibold ${c.commits === 0 ? 'text-amber-600' : ''}`}>{c.share} %</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Commits({ r, onOpen }: { r: Repo; onOpen: (sha: string) => void }) {
  return (
    <Card>
      <CardTitle>Derniers commits</CardTitle>
      <ul className="mt-3 max-h-[28rem] space-y-1 overflow-y-auto">
        {r.commits.map((c) => (
          <li key={c.sha}>
            <button type="button" onClick={() => onOpen(c.sha)} className="flex w-full items-start gap-2.5 rounded-lg p-2 text-left hover:bg-page">
              <GitCommitHorizontal className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{c.message || '(sans message)'}</span>
                <span className="block text-xs text-muted">
                  {c.author} · {formatDateTime(c.date)} · <code>{c.sha.slice(0, 7)}</code>
                </span>
              </span>
              <span className="shrink-0 text-xs">
                <span className="text-emerald-600">+{c.additions}</span> <span className="text-rose-600">−{c.deletions}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Reviews({ r }: { r: Repo }) {
  if (!r.pushes.length) return null;
  return (
    <Card>
      <CardTitle>Relectures du code</CardTitle>
      <ul className="mt-3 space-y-3">
        {r.pushes.map((p, i) => (
          <li key={p.id} className="rounded-xl border border-slate-100 p-4">
            <p className="flex flex-wrap items-center gap-x-2 text-sm">
              <Bot className="h-4 w-4 text-brand" />
              <strong>
                Push de {p.by} sur <code className="rounded bg-page px-1">{p.ref}</code>
              </strong>
              <span className="text-xs text-muted">
                {p.commitCount} commit{p.commitCount > 1 ? 's' : ''} · {formatDateTime(p.at)}
              </span>
            </p>
            {p.reviewStatus === 'done' && p.review ? (
              <details className="group mt-2" open={i === 0}>
                <summary className="cursor-pointer text-sm font-medium text-brand-ink">Remarques de l’IA</summary>
                <div className="mt-2 text-sm">
                  <Markdown text={p.review} />
                </div>
              </details>
            ) : (
              <p className="mt-2 text-sm text-muted">
                {p.reviewStatus === 'pending'
                  ? 'Relecture en cours…'
                  : p.reviewStatus === 'failed'
                    ? 'L’IA n’a pas pu relire ce push.'
                    : p.commitCount === 0
                      ? 'Aucun nouveau commit.'
                      : 'Pas de relecture (IA indisponible ou limite du jour atteinte).'}
              </p>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy/50 p-4" onClick={onClose}>
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
        <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-3">
          <p className="min-w-0 flex-1 truncate font-mono text-sm font-semibold">{title}</p>
          <button type="button" onClick={onClose} className="rounded-lg p-1 hover:bg-page" aria-label="Fermer">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="overflow-auto">{children}</div>
      </div>
    </div>
  );
}

function FileModal({ teamId, path, branch, onClose }: { teamId: number; path: string; branch: string; onClose: () => void }) {
  const f = useApi<FileView>(`/sae/teams/${teamId}/repo/file?path=${encodeURIComponent(path)}&ref=${encodeURIComponent(branch)}`);
  return (
    <Modal title={path} onClose={onClose}>
      <PageState loading={f.loading} error={f.error} onRetry={() => void f.reload()}>
        {f.data &&
          (f.data.binary ? (
            <p className="p-6 text-sm text-muted">Fichier binaire ({formatSize(f.data.size)}) : pas d’aperçu.</p>
          ) : (
            <>
              <pre className="p-5 text-xs leading-relaxed">
                {f.data.content.split('\n').map((line, i) => (
                  <div key={i} className="flex">
                    <span className="w-10 shrink-0 pr-3 text-right text-slate-400 select-none">{i + 1}</span>
                    <span className="whitespace-pre">{line}</span>
                  </div>
                ))}
              </pre>
              {f.data.truncated && <p className="px-5 pb-4 text-xs text-muted">Fichier coupé : seuls les 300 premiers Ko sont affichés.</p>}
            </>
          ))}
      </PageState>
    </Modal>
  );
}

function CommitModal({ teamId, sha, onClose }: { teamId: number; sha: string; onClose: () => void }) {
  const c = useApi<{ sha: string; diff: string; truncated: boolean }>(`/sae/teams/${teamId}/repo/commits/${sha}`);
  const lineClass = (l: string) =>
    l.startsWith('+') && !l.startsWith('+++')
      ? 'bg-emerald-50 text-emerald-800'
      : l.startsWith('-') && !l.startsWith('---')
        ? 'bg-rose-50 text-rose-800'
        : l.startsWith('@@')
          ? 'bg-sky-50 text-sky-700'
          : l.startsWith('diff --git')
            ? 'mt-3 font-semibold text-navy'
            : '';
  return (
    <Modal title={`Commit ${sha.slice(0, 7)}`} onClose={onClose}>
      <PageState loading={c.loading} error={c.error} onRetry={() => void c.reload()}>
        {c.data && (
          <pre className="p-5 text-xs leading-relaxed">
            {c.data.diff.split('\n').map((l, i) => (
              <div key={i} className={`whitespace-pre px-1 ${lineClass(l)}`}>
                {l || ' '}
              </div>
            ))}
            {c.data.truncated && <div className="mt-3 text-muted">[… différences coupées]</div>}
          </pre>
        )}
      </PageState>
    </Modal>
  );
}
