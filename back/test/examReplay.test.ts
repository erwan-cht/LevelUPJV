import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyse, applyEvent, batchSummary, cleanEvents, flagsOf, type KeyEvent } from '../src/examReplay.js';

const T0 = 1_800_000_000_000;

/** Frappe au clavier : un événement par caractère, toutes les `gap` ms, à partir de la position `at`. */
function typing(text: string, start: number, at = 0, gap = 150): KeyEvent[] {
  return [...text].map((ch, i): KeyEvent => [start + i * gap, at + i, at + i, ch, 't']);
}
const replay = (events: KeyEvent[]) => events.reduce(applyEvent, '');

test('rejouer les modifications redonne le texte', () => {
  const events: KeyEvent[] = [
    [T0, 0, 0, 'SELECT ', 'i'],
    ...typing('nom FROM client', T0 + 1000, 7),
    [T0 + 5000, 7, 10, 'ville', 't'], // « nom » sélectionné puis remplacé
    [T0 + 6000, 23, 24, '', 'd'], // le « t » final effacé
    [T0 + 6500, 23, 23, 'ts', 't'],
  ];
  assert.equal(replay(events), 'SELECT ville FROM clients');
});

test('positions hors du texte : le rejeu ne casse pas', () => {
  assert.equal(applyEvent('abc', [T0, 10, 20, 'X', 't']), 'abcX');
  assert.equal(applyEvent('abc', [T0, 1, 99, 'X', 'd']), 'aX');
  assert.equal(applyEvent('abc', [T0, 0, 0, 'tout neuf', 'i']), 'tout neuf', 'l’état initial remplace le texte');
});

test('lot venu du navigateur : formes vérifiées, heures croissantes et plausibles', () => {
  const now = T0 + 60_000;
  const clean = cleanEvents(
    [
      [T0, 0, 0, 'a', 't'],
      [T0 - 5000, 1, 1, 'b', 't'], // horloge qui recule : ramenée à l'événement précédent
      [T0 + 9_999_999, 2, 2, 'c', 't'], // loin dans le futur : plafonnée
      [T0, 3, 1, 'x', 't'], // fin avant le début
      [T0, -1, 0, 'x', 't'],
      [T0, 0, 0, 'x', 'z'], // type inconnu
      ['hier', 0, 0, 'x', 't'],
      [T0, 0, 0, 42, 't'],
      'n’importe quoi',
      [T0 + 61_000, 3, 3, 'y'.repeat(9000), 'p'],
    ],
    now,
  );
  assert.deepEqual(clean.map((e) => e[3].length), [1, 1, 1, 5000]);
  assert.deepEqual(clean.map((e) => e[0]), [T0, T0, now + 60_000, now + 60_000]);
  assert.deepEqual(cleanEvents('pas une liste', now), []);
  assert.equal(cleanEvents(Array.from({ length: 5000 }, () => [T0, 0, 0, 'a', 't']), now).length, 3000);
});

test('copie tapée au clavier : rien à signaler', () => {
  const answer = "SELECT nom FROM clients WHERE ville = 'Amiens'";
  const events: KeyEvent[] = [[T0, 0, 0, 'SELECT ', 'i'], ...typing(answer.slice(7), T0 + 2000, 7)];
  const stats = analyse(events, answer);
  assert.equal(stats.finalText, answer);
  assert.equal(stats.typed, answer.length - 7);
  assert.equal(stats.pasted, 0);
  assert.equal(stats.pastedPct, 0);
  assert.equal(stats.consistent, true);
  assert.deepEqual(stats.blocks, []);
  assert.deepEqual(flagsOf(stats, true), []);
});

test('collage venu d’ailleurs : signalé, avec sa taille et son moment', () => {
  const pasted = "SELECT c.nom, SUM(o.montant) FROM clients c JOIN commandes o ON o.client_id = c.id GROUP BY c.nom";
  const events: KeyEvent[] = [[T0, 0, 0, 'SELECT ', 'i'], ...typing('nom', T0 + 1000, 7), [T0 + 40_000, 0, 10, pasted, 'p'], ...typing(' ', T0 + 42_000, pasted.length)];
  const stats = analyse(events, pasted);
  assert.equal(stats.blocks.length, 1);
  assert.deepEqual({ index: stats.blocks[0].index, length: stats.blocks[0].length, pasted: stats.blocks[0].pasted, internal: stats.blocks[0].internal }, { index: 4, length: pasted.length, pasted: true, internal: false });
  assert.equal(stats.pasted, pasted.length);
  assert.ok(stats.pastedPct > 90);
  assert.equal(stats.consistent, true);
  const flags = flagsOf(stats, true);
  assert.match(flags[0], new RegExp(`Un bloc de ${pasted.length} caractères`));
  assert.match(flags[1], /du texte vient de collages/);
});

test('déplacer son propre texte n’est pas un collage suspect', () => {
  const clause = "WHERE ville = 'Amiens' AND montant > 50";
  const events: KeyEvent[] = [
    ...typing(`SELECT nom FROM clients ${clause}`, T0),
    [T0 + 60_000, 24, 24 + clause.length, '', 'x'], // coupé…
    [T0 + 62_000, 0, 0, `${clause} `, 'p'], // … puis recollé ailleurs
  ];
  const stats = analyse(events, null);
  assert.equal(stats.blocks.length, 1);
  assert.equal(stats.blocks[0].internal, true);
  assert.equal(stats.pasted, 0);
  assert.deepEqual(flagsOf(stats, false), []);
  assert.equal(stats.consistent, null, 'pas de réponse enregistrée : rien à comparer');
});

test('texte arrivé en bloc sans être déclaré comme collage : signalé quand même', () => {
  const block = 'SELECT ville, COUNT(*) FROM clients GROUP BY ville HAVING COUNT(*) > 1';
  const stats = analyse([[T0, 0, 0, block, 'o']], block);
  assert.equal(stats.blocks.length, 1);
  assert.equal(stats.blocks[0].pasted, false);
  assert.match(flagsOf(stats, true)[0], /inséré d’un coup/);
});

test('réponse qui ne vient pas du journal', () => {
  const typed = analyse(typing('SELECT 1', T0), 'SELECT nom FROM clients ORDER BY nom');
  assert.equal(typed.consistent, false);
  assert.match(flagsOf(typed, true).at(-1)!, /ne correspond à aucun état/);

  const silent = analyse([], 'SELECT nom FROM clients');
  assert.equal(silent.consistent, false);
  assert.deepEqual(flagsOf(silent, true), ['Réponse enregistrée sans aucune frappe dans le journal']);

  // La réponse a été enregistrée en cours de route, puis l'étudiant a continué à écrire : c'est cohérent.
  const later = analyse([...typing('SELECT nom FROM clients', T0), ...typing(' ORDER', T0 + 9000, 23)], 'SELECT nom FROM clients');
  assert.equal(later.consistent, true);
});

test('temps d’écriture : les longues pauses ne comptent pas', () => {
  const events: KeyEvent[] = [...typing('SELECT', T0, 0, 200), ...typing(' nom', T0 + 120_000, 6, 200)];
  const stats = analyse(events, null);
  assert.equal(stats.spanMs, 120_000 + 3 * 200);
  assert.equal(stats.longestPauseMs, 120_000 - 5 * 200);
  assert.equal(stats.activeMs, 5 * 200 + 10_000 + 3 * 200, 'la pause de deux minutes ne compte que pour 10 s');
  assert.equal(stats.deleted, 0);
});

test('résumé d’un lot pour le tableau de la salle', () => {
  const events: KeyEvent[] = [...typing('SELECT', T0), [T0 + 2000, 6, 6, 'x'.repeat(45), 'p'], [T0 + 3000, 51, 51, 'y'.repeat(120), 'p'], [T0 + 4000, 0, 0, 'ab', 'p']];
  assert.deepEqual(batchSummary(events), { eventCount: 9, pasteCount: 2, pasteMax: 120 });
  assert.deepEqual(batchSummary([[T0, 0, 0, 'z'.repeat(500), 'i']]), { eventCount: 1, pasteCount: 0, pasteMax: 0 }, 'l’état initial n’est pas un collage');
});
