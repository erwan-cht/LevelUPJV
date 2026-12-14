import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canDeploy, hostingConfig, signRequest, siteSlug, siteUrl } from '../src/hostingLogic.js';

test('signRequest : même signature que l’agent (vecteur commun avec hosting/agent/siteLogic.test.mjs)', () => {
  assert.equal(
    signRequest('levelupjv', 1_800_000_000, 'GET', '/_agent/sites/sae-1/logs', Buffer.alloc(0)),
    't=1800000000,v=cec07d6af73f42582450847467093c447dc0f3a724bf61ab0b5b9ebad8a4f1b6',
  );
});

test('siteSlug / siteUrl', () => {
  assert.equal(siteSlug(12), 'sae-12');
  assert.equal(siteUrl('http://138.201.250.158', 12), 'http://138.201.250.158/sae-12/');
  assert.equal(siteUrl('http://138.201.250.158/', 12), 'http://138.201.250.158/sae-12/');
});

test('hostingConfig : les trois réglages, secret assez long', () => {
  const ok = { HOSTING_AGENT_URL: 'http://h/_agent/', HOSTING_PUBLIC_URL: 'http://h', HOSTING_SECRET: 'x'.repeat(32) };
  assert.deepEqual(hostingConfig(ok), { agentUrl: 'http://h/_agent', publicUrl: 'http://h', secret: 'x'.repeat(32) });
  assert.equal(hostingConfig({ ...ok, HOSTING_SECRET: 'court' }), null);
  assert.equal(hostingConfig({ HOSTING_PUBLIC_URL: 'http://h' }), null);
});

test('canDeploy : un déploiement à la fois, 20 par jour et par équipe', () => {
  const now = new Date('2027-01-10T12:00:00Z');
  const ago = (min: number) => new Date(now.getTime() - min * 60_000);
  assert.equal(canDeploy([], now), null);
  assert.match(canDeploy([{ status: 'running', createdAt: ago(2) }], now)!, /en cours/);
  assert.equal(canDeploy([{ status: 'running', createdAt: ago(30) }], now), null); // bloqué : on n'attend pas indéfiniment
  assert.match(canDeploy(Array.from({ length: 20 }, () => ({ status: 'ok', createdAt: ago(60) })), now)!, /20/);
  assert.equal(canDeploy(Array.from({ length: 20 }, () => ({ status: 'ok', createdAt: ago(25 * 60) })), now), null);
});
