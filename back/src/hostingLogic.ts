// Hébergement des sites de SAE, côté plateforme : réglages, signature des appels à l'agent, limites.
// Sans accès à la base : testé dans test/hosting.test.ts. L'agent (hosting/agent/) vérifie la même signature.
import { createHash, createHmac } from 'node:crypto';

export const siteSlug = (teamId: number) => `sae-${teamId}`;
export const siteUrl = (publicUrl: string, teamId: number) => `${publicUrl.replace(/\/+$/, '')}/${siteSlug(teamId)}/`;

export interface HostingConfig {
  agentUrl: string;
  publicUrl: string;
  secret: string;
}

/** Réglages de l'hébergement ; null s'il n'est pas configuré (les sites ne sont alors pas mis en ligne). */
export function hostingConfig(env: Record<string, string | undefined>): HostingConfig | null {
  const agentUrl = env.HOSTING_AGENT_URL?.trim().replace(/\/+$/, '');
  const publicUrl = env.HOSTING_PUBLIC_URL?.trim().replace(/\/+$/, '');
  const secret = env.HOSTING_SECRET?.trim();
  if (!agentUrl || !publicUrl || !secret || secret.length < 24) return null;
  return { agentUrl, publicUrl, secret };
}

/** Signature d'un appel : date, méthode, chemin et empreinte du corps. Le secret ne circule jamais. */
export function signRequest(secret: string, ts: number, method: string, pathname: string, body: Buffer): string {
  const hash = createHash('sha256').update(body).digest('hex');
  return `t=${ts},v=${createHmac('sha256', secret).update(`${ts}.${method}.${pathname}.${hash}`).digest('hex')}`;
}

export const DEPLOYS_PER_DAY = 20;

/** Raison de refuser un nouveau déploiement, ou null. Un déploiement « en cours » depuis plus de 15 min est considéré perdu. */
export function canDeploy(recent: { status: string; createdAt: Date }[], now: Date): string | null {
  if (recent.some((d) => d.status === 'running' && now.getTime() - d.createdAt.getTime() < 15 * 60_000)) return 'Une mise en ligne est déjà en cours.';
  const today = recent.filter((d) => now.getTime() - d.createdAt.getTime() < 86_400_000).length;
  if (today >= DEPLOYS_PER_DAY) return `Limite atteinte : ${DEPLOYS_PER_DAY} mises en ligne par jour et par équipe.`;
  return null;
}
