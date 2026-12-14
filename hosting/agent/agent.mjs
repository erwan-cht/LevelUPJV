#!/usr/bin/env node
// Agent d'hébergement des sites de SAE, installé sur le serveur des sites (voir hosting/README.md). Sans dépendance.
//
//  - /_agent/…  : appels de la plateforme LevelUPJV, signés (déployer, supprimer, journal d'un site) ;
//  - /sae-<n>/… : les sites. Statique : fichiers servis directement (nginx s'en charge en production, l'agent en
//    secours). PHP ou Node : un conteneur Docker par équipe, bridé (256 Mo, ½ processeur), démarré à la première
//    visite et arrêté après 15 minutes sans visite ; l'agent relaie les requêtes.
//
// Règles (signature, chemins, type de site, arguments Docker) : siteLogic.mjs, testées dans siteLogic.test.mjs.
import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { chown, mkdir, readdir, readFile, rename, rm, stat, unlink, writeFile } from 'node:fs/promises';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { BRIDGE, containerArgs, detectKind, IMAGES, NETWORK, idleSites, parseSitePath, rewriteLocation, rewriteSetCookie, SLUG, staticFile, verify } from './siteLogic.mjs';

const ROOT = path.resolve(process.env.HOSTING_ROOT ?? '/srv/sae-hosting');
const SECRET = process.env.HOSTING_SECRET ?? '';
const PORT = Number(process.env.AGENT_PORT ?? 3100);
const HOST = process.env.AGENT_HOST ?? '127.0.0.1';
const IDLE_MS = Number(process.env.IDLE_MINUTES ?? 15) * 60_000;
const PORT_BASE = Number(process.env.PORT_BASE ?? 20000);
/** Utilisateur des conteneurs (jamais root) ; sans objet sous Windows (essais en local). */
const SITE_USER = process.platform === 'win32' ? null : (process.env.SITE_USER ?? '1000:1000');
const MAX_UPLOAD = 30 * 1024 * 1024;
const BUILD_TIMEOUT = 5 * 60_000;
const STARTED_AT = Date.now();

const dirs = { www: path.join(ROOT, 'www'), sites: path.join(ROOT, 'sites'), data: path.join(ROOT, 'data'), meta: path.join(ROOT, 'meta') };
const portOf = (slug) => PORT_BASE + (Number(slug.slice(4)) % 40000);
/** Code d'un site : www/ (servi tel quel par nginx) pour un site statique, sites/ (jamais servi directement) sinon. */
const codeDir = (slug, kind) => path.join(kind === 'static' ? dirs.www : dirs.sites, slug);
const log = (...a) => console.log(new Date().toISOString(), ...a);

// ───────────── Outils ─────────────

function run(cmd, args, { timeout = 60_000, input, cwd } = {}) {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { windowsHide: true, cwd });
    let out = '';
    const keep = (d) => {
      out += d.toString();
      if (out.length > 64_000) out = out.slice(-48_000);
    };
    p.stdout.on('data', keep);
    p.stderr.on('data', keep);
    const t = setTimeout(() => {
      out += '\n[arrêté : trop long]';
      p.kill('SIGKILL');
    }, timeout);
    p.on('error', (e) => keep(`\n${e.message}`));
    p.on('close', (code) => {
      clearTimeout(t);
      resolve({ code: code ?? -1, out });
    });
    if (input) {
      p.stdin.on('error', () => undefined);
      p.stdin.end(input);
    } else p.stdin.end();
  });
}
const docker = (args, opts) => run('docker', args, opts);

/** Liste les fichiers d'un dossier (chemins relatifs) et supprime les liens symboliques : un lien vers /etc/passwd ne sera jamais servi. */
async function walk(dir, base = dir, out = []) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isSymbolicLink()) await unlink(full);
    else if (e.isDirectory()) await walk(full, base, out);
    else if (e.isFile()) out.push(path.relative(base, full).split(path.sep).join('/'));
  }
  return out;
}

async function chownTree(dir) {
  if (!SITE_USER) return;
  const [uid, gid] = SITE_USER.split(':').map(Number);
  await chown(dir, uid, gid).catch(() => undefined);
  for (const e of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) await chownTree(full);
    else await chown(full, uid, gid).catch(() => undefined);
  }
}

const metaCache = new Map();
async function metaOf(slug) {
  if (metaCache.has(slug)) return metaCache.get(slug);
  const m = await readFile(path.join(dirs.meta, `${slug}.json`), 'utf8').then(JSON.parse).catch(() => null);
  metaCache.set(slug, m);
  return m;
}

/** Un traitement à la fois par site (déploiement, suppression). */
const locks = new Map();
function withLock(slug, fn) {
  const prev = locks.get(slug) ?? Promise.resolve();
  const next = prev.then(fn, fn);
  locks.set(slug, next.catch(() => undefined));
  return next;
}
/** Deux constructions Node au plus en même temps sur le serveur. */
let building = 0;
const waiting = [];
async function buildSlot(fn) {
  if (building >= 2) await new Promise((r) => waiting.push(r));
  building++;
  try {
    return await fn();
  } finally {
    building--;
    waiting.shift()?.();
  }
}

// ───────────── Conteneurs ─────────────

/** Attend une vraie réponse HTTP : Docker ouvre le port sur la machine même si l'application n'écoute pas. */
async function waitHttp(slug, ms) {
  const end = Date.now() + ms;
  let checks = 0;
  while (Date.now() < end) {
    const ok = await new Promise((resolve) => {
      const r = http.get({ host: '127.0.0.1', port: portOf(slug), path: '/', timeout: 3_000 }, (res) => {
        res.resume();
        resolve(true);
      });
      r.on('timeout', () => r.destroy());
      r.on('error', () => resolve(false));
    });
    if (ok) return true;
    // Application arrêtée (erreur au démarrage) : inutile d'attendre davantage.
    if (++checks % 3 === 0) {
      const st = await docker(['inspect', '-f', '{{.State.Running}}', `levelup-${slug}`]);
      if (st.out.trim() !== 'true') return false;
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

const waitPort = (port, ms) =>
  new Promise((resolve) => {
    const end = Date.now() + ms;
    const tryOnce = () => {
      const s = net.connect(port, '127.0.0.1');
      s.once('connect', () => {
        s.destroy();
        resolve(true);
      });
      s.once('error', () => {
        s.destroy();
        if (Date.now() > end) resolve(false);
        else setTimeout(tryOnce, 300);
      });
    };
    tryOnce();
  });

const starting = new Map();
/** Démarre le conteneur d'un site s'il ne tourne pas ; une seule tentative à la fois par site. */
function ensureRunning(slug, meta) {
  if (starting.has(slug)) return starting.get(slug);
  const p = (async () => {
    const name = `levelup-${slug}`;
    const state = await docker(['inspect', '-f', '{{.State.Running}}', name]);
    if (state.code === 0 && state.out.trim() === 'true') return (await waitPort(portOf(slug), 2_000)) || (await restart(slug, meta));
    if (state.code === 0) {
      const r = await docker(['start', name]);
      if (r.code !== 0) return restart(slug, meta);
    } else {
      await mkdir(path.join(dirs.data, slug), { recursive: true });
      const r = await docker(containerArgs({ slug, kind: meta.kind, port: portOf(slug), codeDir: codeDir(slug, meta.kind), dataDir: path.join(dirs.data, slug), user: SITE_USER }));
      if (r.code !== 0) {
        log(slug, 'docker run', r.out.trim());
        return false;
      }
    }
    return waitHttp(slug, 30_000);
  })().finally(() => starting.delete(slug));
  starting.set(slug, p);
  return p;
}
async function restart(slug, meta) {
  await docker(['rm', '-f', `levelup-${slug}`]);
  const r = await docker(containerArgs({ slug, kind: meta.kind, port: portOf(slug), codeDir: codeDir(slug, meta.kind), dataDir: path.join(dirs.data, slug), user: SITE_USER }));
  return r.code === 0 && waitHttp(slug, 30_000);
}

// ───────────── Appels de la plateforme ─────────────

async function deploy(slug, body, sha) {
  return withLock(slug, async () => {
    const lines = [];
    const note = (s) => lines.push(s);
    const tmp = path.join(dirs.sites, `${slug}.new-${Date.now()}`);
    await mkdir(tmp, { recursive: true });
    try {
      // Liens symboliques refusés : un lien vers /etc/passwd ne doit jamais devenir une page du site.
      const list = await run('tar', ['-tvzf', '-'], { input: body });
      if (list.code !== 0) throw new Error(`Archive illisible : ${list.out.trim().slice(0, 300)}`);
      const links = list.out.split('\n').filter((l) => /^[lh]/.test(l)).map((l) => l.replace(/^.*\s(\S+)\s+(->|link to)\s.*$/, '$1'));
      if (links.length) throw new Error(`Le dépôt contient des liens symboliques, refusés sur l’hébergement : ${links.slice(0, 5).join(', ')}.`);
      const x = await run('tar', ['-xzf', '-', '--no-same-owner', '--no-same-permissions'], { input: body, cwd: tmp });
      if (x.code !== 0) throw new Error(`Archive illisible : ${x.out.trim()}`);
      const files = await walk(tmp);
      const pkg = files.includes('package.json') ? await readFile(path.join(tmp, 'package.json'), 'utf8').then(JSON.parse).catch(() => null) : null;
      if (files.includes('package.json') && !pkg) note('⚠ package.json illisible (JSON invalide) : le site est traité comme un site statique ou PHP.');
      const kind = detectKind(files, pkg);
      note(`Type de site : ${kind === 'node' ? 'Node.js (npm start)' : kind === 'php' ? 'PHP' : 'statique (HTML, CSS, JS)'} · ${files.length} fichier${files.length > 1 ? 's' : ''}.`);
      if (kind === 'static' && !files.includes('index.html')) note('⚠ Pas de index.html à la racine du dépôt : la page d’accueil du site sera introuvable.');
      if (kind === 'php' && !files.includes('index.php') && !files.includes('index.html')) note('⚠ Pas de index.php ni de index.html à la racine du dépôt.');

      if (kind === 'node') {
        await chownTree(tmp);
        const build = typeof pkg.scripts?.build === 'string';
        const install = files.includes('package-lock.json') ? 'npm ci --no-audit --no-fund' : 'npm install --no-audit --no-fund';
        const script = build ? `${install} && npm run build && npm prune --omit=dev` : `${install} --omit=dev`;
        note(`$ ${script}`);
        const r = await buildSlot(() =>
          docker(
            ['run', '--rm', '--memory', '768m', '--memory-swap', '768m', '--cpus', '1', '--pids-limit', '256', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges',
              '--network', NETWORK, '--tmpfs', '/tmp:size=512m', '-e', 'HOME=/tmp', '-e', 'npm_config_cache=/tmp/.npm', '-e', 'npm_config_update_notifier=false', '-v', `${tmp}:/app`, '-w', '/app',
              ...(SITE_USER ? ['--user', SITE_USER] : []), IMAGES.node, 'sh', '-c', script],
            { timeout: BUILD_TIMEOUT },
          ),
        );
        note(r.out.trim().split('\n').slice(-40).join('\n'));
        if (r.code !== 0) throw new Error('L’installation des dépendances ou la construction a échoué (voir ci-dessus). Le site précédent reste en ligne.');
      }

      // Bascule : l'ancien conteneur s'arrête, le nouveau code prend sa place.
      await docker(['rm', '-f', `levelup-${slug}`]);
      await rm(codeDir(slug, 'static'), { recursive: true, force: true });
      await rm(codeDir(slug, 'php'), { recursive: true, force: true });
      await rename(tmp, codeDir(slug, kind));
      await mkdir(path.join(dirs.data, slug), { recursive: true });
      await chownTree(path.join(dirs.data, slug));
      const meta = { kind, sha, deployedAt: new Date().toISOString() };
      await writeFile(path.join(dirs.meta, `${slug}.json`), JSON.stringify(meta));
      metaCache.set(slug, meta);

      let ok = true;
      if (kind !== 'static') {
        ok = await ensureRunning(slug, meta);
        if (ok) {
          hits.set(slug, Date.now());
          note('Le serveur a démarré.');
        } else {
          note('✖ Le serveur ne répond pas sur le port prévu. Dernières lignes du journal :');
          note((await docker(['logs', '--tail', '40', `levelup-${slug}`])).out.trim() || '(journal vide)');
          if (kind === 'node') note('Rappel : l’application doit écouter le port donné par process.env.PORT (8080).');
        }
      }
      log(slug, 'déployé', kind, sha, ok ? 'ok' : 'démarrage en échec');
      return { ok, kind, log: lines.join('\n') };
    } catch (e) {
      await rm(tmp, { recursive: true, force: true });
      note(`✖ ${e.message}`);
      log(slug, 'échec du déploiement', e.message);
      return { ok: false, kind: null, log: lines.join('\n') };
    }
  });
}

async function remove(slug) {
  return withLock(slug, async () => {
    await docker(['rm', '-f', `levelup-${slug}`]);
    for (const d of [codeDir(slug, 'static'), codeDir(slug, 'php'), path.join(dirs.data, slug)]) await rm(d, { recursive: true, force: true });
    await rm(path.join(dirs.meta, `${slug}.json`), { force: true });
    metaCache.delete(slug);
    log(slug, 'supprimé');
  });
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(Object.assign(new Error('Archive trop volumineuse.'), { status: 413 }));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

const json = (res, status, data) => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
};

async function agentApi(req, res, pathname) {
  if (pathname === '/_agent/health') return json(res, 200, { ok: true });
  const m = /^\/_agent\/sites\/([^/]+)\/(deploy|logs)?$/.exec(pathname) ?? /^\/_agent\/sites\/([^/]+)$/.exec(pathname);
  const slug = m?.[1];
  if (!slug || !SLUG.test(slug)) return json(res, 404, { error: 'Inconnu.' });
  const body = await readBody(req, MAX_UPLOAD);
  if (!verify(SECRET, req.headers['x-levelup-signature'], req.method, pathname, body, Math.floor(Date.now() / 1000))) return json(res, 401, { error: 'Signature invalide.' });

  if (req.method === 'POST' && m[2] === 'deploy') return json(res, 200, await deploy(slug, body, String(req.headers['x-levelup-sha'] ?? '').slice(0, 40)));
  if (req.method === 'GET' && m[2] === 'logs') {
    const meta = await metaOf(slug);
    if (!meta || meta.kind === 'static') return json(res, 200, { logs: '' });
    const r = await docker(['logs', '--tail', '200', '--timestamps', `levelup-${slug}`]);
    return json(res, 200, { logs: r.code === 0 ? r.out : '' });
  }
  if (req.method === 'DELETE' && !m[2]) {
    await remove(slug);
    return json(res, 200, { ok: true });
  }
  return json(res, 404, { error: 'Inconnu.' });
}

// ───────────── Les sites ─────────────

const TYPES = {
  html: 'text/html; charset=utf-8', htm: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8',
  json: 'application/json', txt: 'text/plain; charset=utf-8', xml: 'application/xml', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
  gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', ico: 'image/x-icon', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf',
  pdf: 'application/pdf', mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', map: 'application/json', wasm: 'application/wasm',
};

function page(res, status, title, text) {
  res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'x-content-type-options': 'nosniff' });
  res.end(`<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<body style="font-family:system-ui,sans-serif;background:#f5f6f8;color:#26314f;display:grid;place-items:center;min-height:90vh;margin:0">
<div style="max-width:32rem;padding:2rem;text-align:center"><p style="font-size:2.5rem;margin:0">${status}</p><h1 style="font-size:1.3rem">${title}</h1><p style="color:#6b7385">${text}</p>
<p style="color:#9aa1b1;font-size:.8rem">Hébergement des SAE · LevelUPJV</p></div></body></html>`);
}

async function serveStatic(req, res, slug, rest) {
  const root = codeDir(slug, 'static');
  const file = staticFile(root, rest);
  if (!file) return page(res, 404, 'Page introuvable', 'Cette page n’existe pas sur ce site.');
  let st = await stat(file).catch(() => null);
  if (st?.isDirectory()) {
    res.writeHead(301, { location: `/${slug}${rest}/` });
    return res.end();
  }
  if (!st) {
    // Applications d'une seule page (React, Vue…) : une adresse sans extension retombe sur index.html.
    const fallback = !path.extname(rest) && staticFile(root, '/');
    st = fallback ? await stat(fallback).catch(() => null) : null;
    if (!st) return page(res, 404, 'Page introuvable', 'Cette page n’existe pas sur ce site.');
    return sendFile(req, res, fallback, st);
  }
  return sendFile(req, res, file, st);
}
function sendFile(req, res, file, st) {
  const type = TYPES[path.extname(file).slice(1).toLowerCase()] ?? 'application/octet-stream';
  res.writeHead(200, { 'content-type': type, 'content-length': st.size, 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' });
  if (req.method === 'HEAD') return res.end();
  createReadStream(file).pipe(res);
}

function proxy(req, res, slug, rest, query) {
  const headers = { ...req.headers, 'x-forwarded-prefix': `/${slug}`, 'x-forwarded-for': req.socket.remoteAddress ?? '', 'x-forwarded-proto': 'http' };
  const up = http.request({ host: '127.0.0.1', port: portOf(slug), method: req.method, path: (rest || '/') + query, headers }, (r) => {
    const h = { ...r.headers };
    if (typeof h.location === 'string') h.location = rewriteLocation(h.location, `/${slug}`);
    if (h['set-cookie']) h['set-cookie'] = h['set-cookie'].map((c) => rewriteSetCookie(c, `/${slug}`));
    res.writeHead(r.statusCode ?? 502, h);
    r.pipe(res);
  });
  up.setTimeout(60_000, () => up.destroy(new Error('trop long')));
  up.on('error', () => {
    if (!res.headersSent) page(res, 502, 'Le site ne répond pas', 'Le serveur de l’équipe a rencontré une erreur. Le journal est visible dans LevelUPJV, onglet « Site ».');
    else res.destroy();
  });
  req.pipe(up);
}

const hits = new Map();

async function handle(req, res) {
  const url = req.url ?? '/';
  const pathname = url.split('?')[0];
  if (pathname.startsWith('/_agent/')) return agentApi(req, res, pathname);
  const site = parseSitePath(url);
  if (!site) return page(res, 404, 'Sites des SAE', 'Chaque équipe a son site à l’adresse /sae-&lt;numéro de l’équipe&gt;/. Le lien exact est dans LevelUPJV, onglet « Site » de l’équipe.');
  if (site.rest === '') {
    res.writeHead(301, { location: `/${site.slug}/${site.query}` });
    return res.end();
  }
  const meta = await metaOf(site.slug);
  if (!meta) return page(res, 404, 'Site pas encore en ligne', 'L’équipe n’a pas encore publié son site : il apparaît au premier push sur la branche main.');
  hits.set(site.slug, Date.now());
  if (meta.kind === 'static') return serveStatic(req, res, site.slug, site.rest);
  if (!(await ensureRunning(site.slug, meta))) return page(res, 502, 'Le site n’a pas démarré', 'Le serveur de l’équipe ne démarre pas. Le journal est visible dans LevelUPJV, onglet « Site ».');
  return proxy(req, res, site.slug, site.rest, site.query);
}

// Arrêt des sites sans visite depuis IDLE_MINUTES.
async function sweep() {
  const r = await docker(['ps', '--filter', 'label=levelup-sae=1', '--format', '{{.Names}}']);
  if (r.code !== 0) return;
  const running = r.out.split('\n').map((s) => s.trim().replace(/^levelup-/, '')).filter((s) => SLUG.test(s));
  for (const slug of idleSites(running, hits, Date.now(), IDLE_MS, STARTED_AT)) {
    if (starting.has(slug)) continue;
    await docker(['stop', '-t', '5', `levelup-${slug}`]);
    log(slug, 'arrêté (aucune visite)');
  }
}

async function main() {
  if (!SECRET || SECRET.length < 24) {
    console.error('HOSTING_SECRET manquant ou trop court (24 caractères au moins) : voir hosting/README.md');
    process.exit(1);
  }
  for (const d of Object.values(dirs)) await mkdir(d, { recursive: true });
  // Réseau des sites : les conteneurs ne se voient pas entre eux ; le pare-feu (voir README) leur ferme la machine.
  if ((await docker(['network', 'inspect', NETWORK])).code !== 0) {
    const r = await docker(['network', 'create', '--opt', `com.docker.network.bridge.name=${BRIDGE}`, '--opt', 'com.docker.network.bridge.enable_icc=false', NETWORK]);
    if (r.code !== 0) log('réseau', r.out.trim());
  }
  // Restes d'un déploiement interrompu.
  for (const e of await readdir(dirs.sites)) if (e.includes('.new-')) await rm(path.join(dirs.sites, e), { recursive: true, force: true });
  setInterval(() => void sweep().catch((e) => log('sweep', e.message)), 60_000).unref();
  http
    .createServer((req, res) =>
      void handle(req, res).catch((e) => {
        if (e?.status === 413) return json(res, 413, { error: e.message });
        log('erreur', e);
        if (!res.headersSent) page(res, 500, 'Erreur', 'Erreur de l’hébergement.');
        else res.destroy();
      }),
    )
    .listen(PORT, HOST, () => log(`Agent d'hébergement : http://${HOST}:${PORT} (dossier ${ROOT})`));
}

main();
