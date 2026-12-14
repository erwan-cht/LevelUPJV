import assert from 'node:assert/strict';
import { test } from 'node:test';
import { containerArgs, detectKind, idleSites, parseSitePath, rewriteLocation, sign, staticFile, verify } from './siteLogic.mjs';

test('parseSitePath : /sae-<équipe>/… seulement', () => {
  assert.deepEqual(parseSitePath('/sae-3/'), { slug: 'sae-3', rest: '/', query: '' });
  assert.deepEqual(parseSitePath('/sae-3/css/a.css?v=2'), { slug: 'sae-3', rest: '/css/a.css', query: '?v=2' });
  assert.deepEqual(parseSitePath('/sae-3'), { slug: 'sae-3', rest: '', query: '' });
  assert.equal(parseSitePath('/'), null);
  assert.equal(parseSitePath('/sae-0/'), null);
  assert.equal(parseSitePath('/sae-3x/'), null);
  assert.equal(parseSitePath('/_agent/sites/sae-3/deploy'), null);
});

test('detectKind : Node, PHP ou statique', () => {
  assert.equal(detectKind(['package.json', 'server.js'], { scripts: { start: 'node server.js' } }), 'node');
  assert.equal(detectKind(['package.json', 'index.html'], { scripts: { build: 'vite build' } }), 'static'); // pas de « start »
  assert.equal(detectKind(['index.php', 'style.css'], null), 'php');
  assert.equal(detectKind(['src/contact.php', 'index.html'], null), 'php');
  assert.equal(detectKind(['index.html', 'style.css'], null), 'static');
  assert.equal(detectKind(['README.md'], null), 'static');
});

test('staticFile : reste dans le site, jamais de fichier caché', () => {
  const root = '/srv/sites/sae-3';
  assert.equal(staticFile(root, '/'), '/srv/sites/sae-3/index.html');
  assert.equal(staticFile(root, '/css/a.css'), '/srv/sites/sae-3/css/a.css');
  assert.equal(staticFile(root, '/pages/'), '/srv/sites/sae-3/pages/index.html');
  assert.equal(staticFile(root, '/caf%C3%A9.html'), '/srv/sites/sae-3/café.html');
  assert.equal(staticFile(root, '/../sae-4/index.html'), null);
  assert.equal(staticFile(root, '/%2e%2e/secret'), null);
  assert.equal(staticFile(root, '/.env'), null);
  assert.equal(staticFile(root, '/a/.git/config'), null);
  assert.equal(staticFile(root, '/%00'), null);
});

test('rewriteLocation : les redirections restent dans le site', () => {
  assert.equal(rewriteLocation('/merci.php', '/sae-3'), '/sae-3/merci.php');
  assert.equal(rewriteLocation('/sae-3/merci.php', '/sae-3'), '/sae-3/merci.php');
  assert.equal(rewriteLocation('merci.php', '/sae-3'), 'merci.php');
  assert.equal(rewriteLocation('https://exemple.fr/', '/sae-3'), 'https://exemple.fr/');
  assert.equal(rewriteLocation('//exemple.fr/', '/sae-3'), '//exemple.fr/');
});

test('idleSites : arrêtés après 15 minutes sans visite', () => {
  const now = 10_000_000;
  const hits = new Map([
    ['sae-1', now - 16 * 60_000],
    ['sae-2', now - 60_000],
  ]);
  assert.deepEqual(idleSites(['sae-1', 'sae-2', 'sae-3'], hits, now, 15 * 60_000, now - 20 * 60_000), ['sae-1', 'sae-3']);
  // Agent qui vient de démarrer : on laisse leur chance aux conteneurs déjà lancés.
  assert.deepEqual(idleSites(['sae-3'], new Map(), now, 15 * 60_000, now - 60_000), []);
});

test('sign / verify : signature de la plateforme, avec date', () => {
  const secret = 'secret-de-test';
  const body = Buffer.from('contenu');
  const h = sign(secret, 1_700_000_000, 'POST', '/_agent/sites/sae-3/deploy', body);
  assert.match(h, /^t=1700000000,v=[0-9a-f]{64}$/);
  assert.equal(verify(secret, h, 'POST', '/_agent/sites/sae-3/deploy', body, 1_700_000_100), true);
  assert.equal(verify(secret, h, 'POST', '/_agent/sites/sae-4/deploy', body, 1_700_000_100), false);
  assert.equal(verify(secret, h, 'POST', '/_agent/sites/sae-3/deploy', Buffer.from('autre'), 1_700_000_100), false);
  assert.equal(verify('autre', h, 'POST', '/_agent/sites/sae-3/deploy', body, 1_700_000_100), false);
  assert.equal(verify(secret, h, 'POST', '/_agent/sites/sae-3/deploy', body, 1_700_000_400), false); // trop vieux
  assert.equal(verify(secret, undefined, 'POST', '/x', body, 1), false);
  assert.equal(verify('', h, 'POST', '/_agent/sites/sae-3/deploy', body, 1_700_000_100), false); // agent sans secret
});

test('sign : même résultat que la plateforme (vecteur commun avec back/test/hosting.test.ts)', () => {
  assert.equal(sign('levelupjv', 1_800_000_000, 'GET', '/_agent/sites/sae-1/logs', Buffer.alloc(0)), VECTOR);
});
const VECTOR = 't=1800000000,v=cec07d6af73f42582450847467093c447dc0f3a724bf61ab0b5b9ebad8a4f1b6';

test('containerArgs : conteneur bridé, code en lecture seule', () => {
  const a = containerArgs({ slug: 'sae-3', kind: 'php', port: 20003, codeDir: '/srv/sites/sae-3', dataDir: '/srv/data/sae-3', user: '1000:1000' });
  const s = a.join(' ');
  for (const part of ['--init', '--network levelup-sae', '--memory 256m', '--cpus 0.5', '--pids-limit 128', '--cap-drop ALL', '--read-only', 'no-new-privileges', '127.0.0.1:20003:8080', '/srv/sites/sae-3:/app:ro', '/srv/data/sae-3:/data', '--user 1000:1000', 'php:8.4-cli-alpine', 'BASE_PATH=/sae-3', 'DATABASE_PATH=/data/base.sqlite']) {
    assert.ok(s.includes(part), part);
  }
  assert.ok(s.includes('php -S 0.0.0.0:8080 -t /app'));
  const n = containerArgs({ slug: 'sae-3', kind: 'node', port: 20003, codeDir: '/c', dataDir: '/d', user: null }).join(' ');
  assert.ok(n.includes('node:24-alpine') && n.includes('npm start') && n.includes('PORT=8080') && !n.includes('--user'));
});

test('rewriteSetCookie : chaque site garde ses cookies sous /sae-<équipe>/', async () => {
  const { rewriteSetCookie } = await import('./siteLogic.mjs');
  assert.equal(rewriteSetCookie('PHPSESSID=abc; path=/; HttpOnly', '/sae-3'), 'PHPSESSID=abc; Path=/sae-3/; HttpOnly');
  assert.equal(rewriteSetCookie('token=x; HttpOnly', '/sae-3'), 'token=x; HttpOnly; Path=/sae-3/');
  assert.equal(rewriteSetCookie('a=1; Path=/admin', '/sae-3'), 'a=1; Path=/sae-3/admin');
  assert.equal(rewriteSetCookie('a=1; Path=/sae-3/x', '/sae-3'), 'a=1; Path=/sae-3/x');
  assert.equal(rewriteSetCookie('a=1; Domain=exemple.fr; Path=/', '/sae-3'), 'a=1; Path=/sae-3/');
});
