// Mise en ligne des sites des équipes de SAE sur le serveur d'hébergement (agent : hosting/agent/agent.mjs).
// À chaque push sur main (ou sur demande), le code de main part en archive vers l'agent, qui l'installe et le sert
// à l'adresse http://<serveur>/sae-<équipe>/. Sans réglages HOSTING_*, rien n'est mis en ligne.
import { execFile } from 'node:child_process';
import path from 'node:path';
import { Router } from 'express';
import { requireAuth } from './auth.js';
import { prisma } from './db.js';
import { gitAccess } from './gitLogic.js';
import { canDeploy, hostingConfig, signRequest, siteSlug, siteUrl } from './hostingLogic.js';
import { teamFor } from './sae.js';
import { saePhase } from './saeLogic.js';

const config = () => hostingConfig(process.env);
const MAX_ARCHIVE = 30 * 1024 * 1024;
const reposRoot = () => path.resolve(process.env.REPOS_DIR ?? '../data/repos');

/** Appel signé à l'agent d'hébergement. */
async function agent(method: 'GET' | 'POST' | 'DELETE', pathname: string, body: Buffer = Buffer.alloc(0), headers: Record<string, string> = {}, timeoutMs = 20_000) {
  const c = config();
  if (!c) throw new Error('Hébergement non configuré.');
  const fullPath = `${new URL(c.agentUrl).pathname.replace(/\/+$/, '')}${pathname}`;
  const res = await fetch(`${c.agentUrl}${pathname}`, {
    method,
    headers: { ...headers, 'x-levelup-signature': signRequest(c.secret, Math.floor(Date.now() / 1000), method, fullPath, body), 'content-type': 'application/octet-stream' },
    body: method === 'GET' ? undefined : new Uint8Array(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error(String(data.error ?? `L’hébergement a répondu ${res.status}.`));
  return data;
}

function archive(teamId: number, sha: string): Promise<Buffer> {
  const dir = path.join(reposRoot(), `sae-${teamId}.git`);
  return new Promise((resolve, reject) =>
    execFile('git', ['--git-dir', dir, 'archive', '--format=tar.gz', sha], { encoding: 'buffer', maxBuffer: MAX_ARCHIVE + 1024, windowsHide: true, timeout: 60_000 }, (err, out) =>
      err ? reject(new Error(out.length > MAX_ARCHIVE || /maxBuffer/i.test(err.message) ? 'Le site dépasse 30 Mo.' : 'Archive du dépôt impossible.')) : resolve(out),
    ),
  );
}

/** Met en ligne le commit `sha` de l'équipe. Renvoie l'identifiant du déploiement, ou la raison du refus. */
export async function deploySite(teamId: number, sha: string, userId: number | null): Promise<{ id: number } | { error: string }> {
  if (!config()) return { error: 'L’hébergement des sites n’est pas configuré sur cette plateforme.' };
  const recent = await prisma.saeDeploy.findMany({ where: { teamId, createdAt: { gt: new Date(Date.now() - 86_400_000) } }, select: { status: true, createdAt: true } });
  const refusal = canDeploy(recent, new Date());
  if (refusal) return { error: refusal };
  const d = await prisma.saeDeploy.create({ data: { teamId, userId, sha } });
  void (async () => {
    try {
      const body = await archive(teamId, sha);
      const r = await agent('POST', `/sites/${siteSlug(teamId)}/deploy`, body, { 'x-levelup-sha': sha }, 8 * 60_000);
      await prisma.saeDeploy.update({
        where: { id: d.id },
        data: { status: r.ok ? 'ok' : 'failed', kind: typeof r.kind === 'string' ? r.kind : null, log: String(r.log ?? '').slice(0, 20_000), finishedAt: new Date() },
      });
    } catch (e) {
      await prisma.saeDeploy.update({ where: { id: d.id }, data: { status: 'failed', log: `✖ ${e instanceof Error ? e.message : 'Erreur inconnue.'}`, finishedAt: new Date() } });
    }
  })();
  return { id: d.id };
}

/** Retire le site d'une équipe supprimée (sans bloquer si l'hébergement ne répond pas). */
export async function removeSite(teamId: number) {
  if (!config()) return;
  await agent('DELETE', `/sites/${siteSlug(teamId)}`).catch((e) => console.error('[hébergement] suppression', teamId, e.message));
}

// ───────────── Routes ─────────────

export const saeHostingRouter = Router();
const auth = requireAuth('STUDENT', 'TEACHER', 'ADMIN');

saeHostingRouter.get('/sae/teams/:id/site', auth, async (req, res) => {
  const found = await teamFor(req);
  if (!found) {
    res.status(404).json({ error: 'Équipe introuvable.' });
    return;
  }
  const c = config();
  const deploys = await prisma.saeDeploy.findMany({ where: { teamId: found.team.id }, orderBy: { createdAt: 'desc' }, take: 10, include: { user: { select: { firstName: true, lastName: true } } } });
  // Version installée : le dernier déploiement arrivé jusqu'à la bascule (type connu), même si son serveur ne démarre pas.
  const live = await prisma.saeDeploy.findFirst({ where: { teamId: found.team.id, kind: { not: null } }, orderBy: { createdAt: 'desc' } });
  const phase = saePhase(found.team.sae, new Date());
  res.json({
    enabled: !!c,
    url: c ? siteUrl(c.publicUrl, found.team.id) : null,
    live: live ? { sha: live.sha, kind: live.kind, healthy: live.status === 'ok', at: (live.finishedAt ?? live.createdAt).toISOString() } : null,
    canDeploy: found.manager || gitAccess({ member: true, manager: false, phase, status: found.team.sae.status }, true) === 'ok',
    deploys: deploys.map((d) => ({
      id: d.id,
      sha: d.sha,
      status: d.status,
      kind: d.kind,
      log: d.log,
      by: d.user ? `${d.user.firstName} ${d.user.lastName}` : 'push sur main',
      at: d.createdAt.toISOString(),
      finishedAt: d.finishedAt?.toISOString() ?? null,
    })),
  });
});

/** Remet en ligne la dernière version de main (après un échec, ou pour redémarrer le site). */
saeHostingRouter.post('/sae/teams/:id/site/deploy', auth, async (req, res) => {
  const found = await teamFor(req);
  if (!found) {
    res.status(404).json({ error: 'Équipe introuvable.' });
    return;
  }
  const phase = saePhase(found.team.sae, new Date());
  if (!found.manager && gitAccess({ member: true, manager: false, phase, status: found.team.sae.status }, true) !== 'ok') {
    res.status(403).json({ error: 'La SAE est terminée : le site ne change plus.' });
    return;
  }
  const sha = await new Promise<string>((resolve) =>
    execFile('git', ['--git-dir', path.join(reposRoot(), `sae-${found.team.id}.git`), 'rev-parse', '--verify', 'refs/heads/main'], { windowsHide: true }, (err, out) => resolve(err ? '' : out.trim())),
  );
  if (!/^[0-9a-f]{40}$/.test(sha)) {
    res.status(409).json({ error: 'Rien à mettre en ligne : la branche main du dépôt est vide.' });
    return;
  }
  const r = await deploySite(found.team.id, sha, req.auth!.sub);
  if ('error' in r) {
    res.status(409).json(r);
    return;
  }
  res.status(202).json(r);
});

/** Journal du serveur d'un site PHP ou Node (erreurs, console.log…). */
saeHostingRouter.get('/sae/teams/:id/site/logs', auth, async (req, res) => {
  const found = await teamFor(req);
  if (!found) {
    res.status(404).json({ error: 'Équipe introuvable.' });
    return;
  }
  try {
    const r = await agent('GET', `/sites/${siteSlug(found.team.id)}/logs`);
    res.json({ logs: String(r.logs ?? '') });
  } catch (e) {
    res.status(502).json({ error: e instanceof Error ? e.message : 'Hébergement injoignable.' });
  }
});
