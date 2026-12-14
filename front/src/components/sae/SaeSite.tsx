import { useEffect, useState } from 'react';
import { CheckCircle2, ChevronRight, CloudUpload, ExternalLink, Globe, Loader2, RefreshCw, ScrollText, XCircle } from 'lucide-react';
import { api, useApi } from '../../api';
import PageState from '../PageState';
import { Card, CardTitle, buttonOutline, buttonPrimary } from '../ui';
import { formatDateTime } from './saeShared';

type Kind = 'static' | 'php' | 'node';
interface Deploy {
  id: number;
  sha: string;
  status: 'running' | 'ok' | 'failed';
  kind: Kind | null;
  log: string;
  by: string;
  at: string;
  finishedAt: string | null;
}
interface Site {
  enabled: boolean;
  url: string | null;
  live: { sha: string; kind: Kind | null; healthy: boolean; at: string } | null;
  canDeploy: boolean;
  deploys: Deploy[];
}

const kindLabel: Record<Kind, string> = { static: 'Site statique', php: 'PHP', node: 'Node.js' };

/** Onglet « Site » d'une équipe : adresse du site en ligne, mises en ligne et leur journal, journal du serveur. */
export default function SaeSite({ teamId }: { teamId: number }) {
  const path = `/sae/teams/${teamId}/site`;
  const site = useApi<Site>(path);
  const s = site.data;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [logs, setLogs] = useState<string | null>(null);
  const running = s?.deploys.some((d) => d.status === 'running');

  useEffect(() => {
    const t = window.setInterval(
      () => {
        void api<Site>(path)
          .then(site.setData)
          .catch(() => undefined);
      },
      running ? 3_000 : 30_000,
    );
    return () => window.clearInterval(t);
  }, [path, running]);

  const redeploy = async () => {
    setBusy(true);
    setError(null);
    try {
      await api(`${path}/deploy`, { method: 'POST' });
      site.setData(await api<Site>(path));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Mise en ligne impossible.');
    } finally {
      setBusy(false);
    }
  };
  const showLogs = async () => {
    setLogs('Chargement…');
    try {
      const r = await api<{ logs: string }>(`${path}/logs`);
      setLogs(r.logs.trim() || 'Journal vide.');
    } catch (e) {
      setLogs(e instanceof Error ? e.message : 'Journal indisponible.');
    }
  };

  return (
    <PageState loading={site.loading && !s} error={site.error} onRetry={() => void site.reload()}>
      {s &&
        (!s.enabled ? (
          <Card className="text-center">
            <Globe className="mx-auto h-8 w-8 text-muted" />
            <p className="mt-2 font-semibold">Hébergement des sites non configuré</p>
            <p className="mt-1 text-sm text-muted">Les sites des équipes ne sont pas mis en ligne sur cette installation de LevelUPJV.</p>
          </Card>
        ) : (
          <div className="space-y-5">
            <section className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
              <div className="flex flex-wrap items-center gap-4 p-5">
                <span className={`flex h-12 w-12 items-center justify-center rounded-xl ${!s.live ? 'bg-page text-muted' : s.live.healthy ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
                  <Globe className="h-6 w-6" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-muted">{s.live ? `En ligne · ${s.live.kind ? kindLabel[s.live.kind] : ''} · version ${s.live.sha.slice(0, 7)} du ${formatDateTime(s.live.at)}` : 'Pas encore en ligne'}</p>
                  {s.live && !s.live.healthy && <p className="text-sm font-medium text-red-700">Le serveur de cette version ne démarre pas : voir le journal de la mise en ligne ci-dessous.</p>}
                  {s.live && s.url ? (
                    <a href={s.url} target="_blank" rel="noreferrer" className="inline-flex max-w-full items-center gap-1.5 truncate text-lg font-semibold text-brand-ink hover:underline">
                      {s.url} <ExternalLink className="h-4 w-4 shrink-0" />
                    </a>
                  ) : (
                    <p className="text-lg font-semibold">{s.url}</p>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {s.live?.kind && s.live.kind !== 'static' && (
                    <button type="button" onClick={() => void showLogs()} className={buttonOutline}>
                      <ScrollText className="h-4 w-4" /> Journal du serveur
                    </button>
                  )}
                  {s.canDeploy && (
                    <button type="button" onClick={() => void redeploy()} disabled={busy || running} className={buttonPrimary}>
                      {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <CloudUpload className="h-4 w-4" />} {running ? 'Mise en ligne…' : 'Remettre en ligne'}
                    </button>
                  )}
                </div>
              </div>
              {error && <p className="border-t border-slate-100 bg-red-50 px-5 py-2 text-sm text-red-700">{error}</p>}
            </section>

            {logs !== null && (
              <Card>
                <div className="flex items-center justify-between">
                  <CardTitle>Journal du serveur</CardTitle>
                  <button type="button" onClick={() => void showLogs()} className="inline-flex items-center gap-1 text-sm text-brand-ink hover:underline">
                    <RefreshCw className="h-3.5 w-3.5" /> Actualiser
                  </button>
                </div>
                <pre className="mt-3 max-h-80 overflow-auto rounded-lg bg-navy p-4 text-xs leading-relaxed whitespace-pre-wrap text-slate-100">{logs}</pre>
              </Card>
            )}

            <div className="grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
              <Card>
                <CardTitle>Mises en ligne</CardTitle>
                {s.deploys.length === 0 ? (
                  <p className="mt-3 text-sm text-muted">Aucune pour l’instant : le site est mis en ligne à chaque push sur la branche main.</p>
                ) : (
                  <ul className="mt-3 space-y-2">
                    {s.deploys.map((d, i) => (
                      <li key={d.id} className="rounded-xl border border-slate-100">
                        <details open={i === 0 && d.status !== 'ok'} className="group">
                          <summary className="flex cursor-pointer list-none items-center gap-3 p-3 text-sm">
                            {d.status === 'ok' ? (
                              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
                            ) : d.status === 'failed' ? (
                              <XCircle className="h-5 w-5 shrink-0 text-red-600" />
                            ) : (
                              <Loader2 className="h-5 w-5 shrink-0 animate-spin text-brand" />
                            )}
                            <span className="min-w-0 flex-1">
                              <span className="font-medium">{d.status === 'ok' ? 'En ligne' : d.status === 'failed' ? 'Échec' : 'En cours'}</span>
                              <span className="text-muted">
                                {' '}
                                · <code>{d.sha.slice(0, 7)}</code> · {d.by} · {formatDateTime(d.at)}
                              </span>
                            </span>
                            <ChevronRight className="h-4 w-4 text-muted transition group-open:rotate-90" />
                          </summary>
                          <pre className="mx-3 mb-3 max-h-72 overflow-auto rounded-lg bg-page p-3 text-xs whitespace-pre-wrap">{d.log || (d.status === 'running' ? 'Installation en cours…' : 'Pas de journal.')}</pre>
                        </details>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
              <Card>
                <CardTitle>Comment ça marche</CardTitle>
                <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-muted">
                  <li>
                    Chaque push sur <strong className="text-navy">main</strong> met le site en ligne. Les autres branches servent à travailler sans toucher au site.
                  </li>
                  <li>
                    <strong className="text-navy">Statique</strong> : un <code>index.html</code> à la racine du dépôt.
                  </li>
                  <li>
                    <strong className="text-navy">PHP</strong> : dès qu’il y a un fichier <code>.php</code> (PHP 8.4, page d’accueil <code>index.php</code>).
                  </li>
                  <li>
                    <strong className="text-navy">Node.js</strong> : un <code>package.json</code> avec un script <code>start</code> ; le serveur écoute <code>process.env.PORT</code>.
                  </li>
                  <li>
                    Base de données : SQLite, dans le fichier donné par la variable <code>DATABASE_PATH</code>. Elle est conservée d’une mise en ligne à l’autre.
                  </li>
                  <li>
                    Le site est servi sous <code>/sae-{teamId}/</code> : utilisez des liens relatifs (<code>css/style.css</code>, pas <code>/css/style.css</code>).
                  </li>
                  <li>Un site PHP ou Node s’endort après 15 minutes sans visite ; la visite suivante le réveille en quelques secondes.</li>
                </ul>
              </Card>
            </div>
          </div>
        ))}
    </PageState>
  );
}
