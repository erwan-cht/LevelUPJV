// Règles de l'agent d'hébergement des sites de SAE, sans accès au disque ni à Docker : testées dans siteLogic.test.mjs.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import path from 'node:path';

export const SLUG = /^sae-[1-9]\d{0,8}$/;
export const IMAGES = { php: 'php:8.4-cli-alpine', node: 'node:24-alpine' };
/** Port des applications dans leur conteneur. */
export const INNER_PORT = 8080;
/** Réseau Docker des sites : pont dédié (br-levelup), sans communication entre conteneurs. */
export const NETWORK = 'levelup-sae';
export const BRIDGE = 'br-levelup';

/** /sae-<équipe>/reste?requête → slug et reste du chemin ; null si l'adresse n'est pas celle d'un site. */
export function parseSitePath(url) {
  const q = url.indexOf('?');
  const pathname = q === -1 ? url : url.slice(0, q);
  const m = /^\/(sae-[1-9]\d{0,8})(\/.*)?$/.exec(pathname);
  if (!m) return null;
  return { slug: m[1], rest: m[2] ?? '', query: q === -1 ? '' : url.slice(q) };
}

/** Type de site : Node si package.json a un script « start », PHP s'il y a un fichier .php, sinon statique. */
export function detectKind(files, pkg) {
  if (files.includes('package.json') && typeof pkg?.scripts?.start === 'string') return 'node';
  if (files.some((f) => f.toLowerCase().endsWith('.php'))) return 'php';
  return 'static';
}

/** Fichier à servir pour un site statique, ou null (sortie du dossier, fichier caché, chemin invalide). */
export function staticFile(root, rest) {
  const P = root.startsWith('/') ? path.posix : path;
  let decoded;
  try {
    decoded = decodeURIComponent(rest || '/');
  } catch {
    return null;
  }
  if (decoded.includes('\0') || decoded.includes('\\')) return null;
  const parts = decoded.split('/').filter(Boolean);
  if (parts.some((p) => p.startsWith('.'))) return null; // .env, .git, .. : jamais servis
  const file = P.join(root, ...parts, decoded.endsWith('/') ? 'index.html' : '');
  return file.startsWith(P.join(root, P.sep)) || file === root ? file : null;
}

/** Une redirection vers « /page » doit rester sous /sae-<équipe>/. */
export function rewriteLocation(loc, prefix) {
  if (!loc.startsWith('/') || loc.startsWith('//')) return loc;
  if (loc === prefix || loc.startsWith(`${prefix}/`)) return loc;
  return `${prefix}${loc}`;
}

/**
 * Tous les sites partagent la même adresse (pas de nom de domaine) : un cookie posé sur « / » par une équipe écraserait
 * celui d'une autre (PHPSESSID…). On le range sous /sae-<équipe>/ et on retire Domain.
 */
export function rewriteSetCookie(cookie, prefix) {
  const parts = cookie.split(';').map((p) => p.trim()).filter(Boolean);
  let hasPath = false;
  const out = [];
  for (const p of parts) {
    const k = p.split('=')[0].trim().toLowerCase();
    if (out.length && k === 'domain') continue;
    if (out.length && k === 'path') {
      hasPath = true;
      const v = p.slice(p.indexOf('=') + 1).trim() || '/';
      out.push(`Path=${v === '/' ? `${prefix}/` : rewriteLocation(v, prefix)}`);
      continue;
    }
    out.push(p);
  }
  if (!hasPath) out.push(`Path=${prefix}/`);
  return out.join('; ');
}

/** Sites à arrêter : pas de visite depuis `limit` ms (un site jamais visité compte depuis le démarrage de l'agent). */
export function idleSites(running, hits, now, limit, startedAt) {
  return running.filter((slug) => now - (hits.get(slug) ?? startedAt) > limit);
}

const sha = (b) => createHash('sha256').update(b).digest('hex');

/** Signature d'un appel de la plateforme : date, méthode, chemin et empreinte du corps (le secret ne circule jamais). */
export function sign(secret, ts, method, pathname, body) {
  const v = createHmac('sha256', secret).update(`${ts}.${method}.${pathname}.${sha(body)}`).digest('hex');
  return `t=${ts},v=${v}`;
}

/** Vérifie la signature ; refusée au-delà de 5 minutes d'écart (rejeu). */
export function verify(secret, header, method, pathname, body, nowSec) {
  if (!secret || typeof header !== 'string') return false;
  const m = /^t=(\d{1,12}),v=([0-9a-f]{64})$/.exec(header);
  if (!m) return false;
  const ts = Number(m[1]);
  if (Math.abs(nowSec - ts) > 300) return false;
  const expected = Buffer.from(sign(secret, ts, method, pathname, body).slice(-64), 'hex');
  return timingSafeEqual(expected, Buffer.from(m[2], 'hex'));
}

/**
 * Arguments de `docker run` pour un site PHP ou Node : 256 Mo, un demi-processeur, système en lecture seule,
 * aucun privilège, code en lecture seule, données (SQLite) dans /data, port ouvert seulement sur la machine.
 */
export function containerArgs({ slug, kind, port, codeDir, dataDir, user }) {
  const args = [
    'run', '-d', '--init', '--name', `levelup-${slug}`, '--label', 'levelup-sae=1',
    '--memory', '256m', '--memory-swap', '256m', '--cpus', '0.5', '--pids-limit', '128',
    '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges', '--read-only', '--tmpfs', '/tmp:size=32m',
    '--network', NETWORK, '-p', `127.0.0.1:${port}:${INNER_PORT}`,
    '-v', `${codeDir}:/app:ro`, '-v', `${dataDir}:/data`, '-w', '/app',
    '-e', `PORT=${INNER_PORT}`, '-e', `BASE_PATH=/${slug}`, '-e', 'DATABASE_PATH=/data/base.sqlite', '-e', 'HOME=/tmp',
  ];
  if (kind === 'node') args.push('-e', 'NODE_ENV=production');
  if (user) args.push('--user', user);
  if (kind === 'php') args.push(IMAGES.php, 'php', '-S', `0.0.0.0:${INNER_PORT}`, '-t', '/app');
  else args.push(IMAGES.node, 'npm', 'start', '--silent');
  return args;
}
