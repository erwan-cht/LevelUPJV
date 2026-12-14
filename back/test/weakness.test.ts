import { test } from 'node:test';
import assert from 'node:assert/strict';
import { challengeEvidence, mastery, notionLabel, rankNotions, sqlNotions } from '../src/weakness.js';

test('notions SQL lues dans la solution de référence', () => {
  assert.deepEqual(sqlNotions('SELECT nom FROM client WHERE ville = \'Amiens\' ORDER BY nom'), ['sql:where', 'sql:order-by']);
  assert.deepEqual(
    sqlNotions('SELECT c.nom, COUNT(*) FROM client c JOIN commande o ON o.client_id = c.id GROUP BY c.nom HAVING COUNT(*) > 2').sort(),
    ['sql:aggregate', 'sql:group-by', 'sql:having', 'sql:join'],
  );
  assert.deepEqual(sqlNotions('SELECT * FROM client c LEFT JOIN commande o ON o.client_id = c.id'), ['sql:outer-join']);
  // Jointure à l'ancienne, dans le FROM
  assert.deepEqual(sqlNotions('SELECT * FROM r1, r2 WHERE r1.a = r2.a').sort(), ['sql:join', 'sql:where']);
  assert.deepEqual(sqlNotions('SELECT nom FROM client WHERE id IN (SELECT client_id FROM commande)').sort(), ['sql:subquery', 'sql:where']);
  assert.deepEqual(sqlNotions('select distinct ville from client'), ['sql:distinct']);
  // Rien de particulier : requête simple
  assert.deepEqual(sqlNotions('SELECT * FROM client'), ['sql:select']);
  assert.deepEqual(sqlNotions(''), []);
});

test('chaque notion a un libellé lisible', () => {
  assert.equal(notionLabel('sql:join'), 'Jointures');
  assert.equal(notionLabel('subject:ALGORITHMICS'), 'Algorithmique');
  assert.equal(notionLabel('inconnue'), 'inconnue');
});

const t = (status: 'PASSED' | 'FAILED' | 'ERROR', hintsUsed = 0) => ({ status, hintsUsed });

test('trace laissée par un défi', () => {
  assert.deepEqual(challengeEvidence([]), null); // jamais tenté
  assert.deepEqual(challengeEvidence([t('PASSED')]), { ok: 1, ko: 0 }); // du premier coup
  assert.deepEqual(challengeEvidence([t('FAILED'), t('ERROR'), t('PASSED')]), { ok: 1, ko: 1 }); // réussi après 2 échecs
  assert.deepEqual(challengeEvidence([t('FAILED'), t('FAILED'), t('FAILED'), t('FAILED'), t('FAILED'), t('PASSED')]), { ok: 1, ko: 1.5 }); // échecs plafonnés
  assert.deepEqual(challengeEvidence([t('FAILED')]), { ok: 0, ko: 1 }); // pas réussi
  assert.deepEqual(challengeEvidence([t('FAILED'), t('FAILED'), t('FAILED')]), { ok: 0, ko: 2 });
  // Les indices utilisés pèsent comme des demi-échecs (on garde le maximum vu sur les tentatives).
  assert.deepEqual(challengeEvidence([t('FAILED', 1), t('PASSED', 2)]), { ok: 1, ko: 1.5 });
  // Ce qui suit la première réussite ne compte pas.
  assert.deepEqual(challengeEvidence([t('PASSED'), t('FAILED'), t('FAILED')]), { ok: 1, ko: 0 });
});

test('maîtrise : 50 % sans trace, monte avec les réussites, baisse avec les échecs', () => {
  assert.equal(mastery(0, 0), 0.5);
  assert.ok(mastery(3, 0) > 0.75);
  assert.ok(mastery(0, 3) < 0.25);
  assert.equal(mastery(1, 1), 0.5);
});

test('classement : les points faibles d’abord, seulement avec assez de traces', () => {
  const ranked = rankNotions(
    new Map([
      ['sql:join', { ok: 0, ko: 3 }],
      ['sql:where', { ok: 4, ko: 0 }],
      ['sql:having', { ok: 0, ko: 1.5 }],
      ['sql:distinct', { ok: 0, ko: 0.5 }], // une seule mauvaise réponse de quiz : pas assez pour conclure
      ['sql:group-by', { ok: 1, ko: 1 }],
    ]),
  );
  assert.deepEqual(
    ranked.map((r) => [r.notion, r.weak]),
    [
      ['sql:join', true],
      ['sql:having', true],
      ['sql:distinct', false],
      ['sql:group-by', false],
      ['sql:where', false],
    ],
  );
  assert.equal(ranked[0].label, 'Jointures');
  assert.equal(ranked[0].percent, 20);
});
