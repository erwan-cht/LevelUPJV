import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CATALOG,
  DEFAULTS,
  checkSelection,
  effectiveSelection,
  isUnlocked,
  unlockHint,
  type UnlockContext,
} from '../src/cosmeticsCatalog.js';

const ctx = (level: number, ...badges: string[]): UnlockContext => ({ level, badges: new Set(badges) });
const item = (id: string) => CATALOG.find((c) => c.id === id)!;

test('catalogue : identifiants uniques et valeurs par défaut disponibles', () => {
  const ids = CATALOG.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const [category, id] of Object.entries(DEFAULTS)) {
    const d = CATALOG.find((c) => c.id === id);
    assert.equal(d?.category, category);
    assert.equal(d?.unlock.type, 'free', 'les valeurs par défaut doivent être libres');
  }
  for (const category of ['skin', 'hat', 'outfit', 'background']) {
    assert.ok(CATALOG.filter((c) => c.category === category && c.unlock.type === 'free').length >= 2, category);
  }
});

test('déblocage par niveau et par badge', () => {
  assert.equal(isUnlocked(item('skin-menthe'), ctx(1)), true);
  assert.equal(isUnlocked(item('hat-diplome'), ctx(1)), false);
  assert.equal(isUnlocked(item('hat-diplome'), ctx(2)), true);
  assert.equal(isUnlocked(item('outfit-costume'), ctx(2)), false);
  assert.equal(isUnlocked(item('outfit-costume'), ctx(9)), true);
  assert.equal(isUnlocked(item('hat-couronne'), ctx(50)), false, 'un badge ne s’obtient pas avec le niveau');
  assert.equal(isUnlocked(item('hat-couronne'), ctx(1, 'top-10-promo')), true);
  assert.equal(isUnlocked(item('bg-ciel'), ctx(1)), true);
  assert.equal(isUnlocked(item('bg-nuit'), ctx(3)), false);
  assert.equal(isUnlocked(item('bg-nuit'), ctx(4)), true);
  assert.equal(isUnlocked(item('bg-flammes'), ctx(1, 'serie-5-jours')), true);
});

test('choix : refusé si inconnu, mauvaise catégorie ou verrouillé', () => {
  assert.equal(checkSelection({ skin: 'skin-rose', hat: 'hat-bonnet', outfit: 'outfit-sweat', background: 'bg-lilas' }, ctx(1)), null);
  assert.match(checkSelection({ background: 'bg-or' }, ctx(1))!, /pas encore débloqué/);
  assert.match(checkSelection({ background: 'skin-rose' }, ctx(1))!, /inconnu/, 'un skin n’est pas un fond');
  assert.equal(checkSelection({}, ctx(1)), null);
  assert.match(checkSelection({ hat: 'hat-inconnu' }, ctx(1))!, /inconnu/);
  assert.match(checkSelection({ hat: 'outfit-sweat' }, ctx(1))!, /inconnu/, 'un objet ne va que dans sa catégorie');
  assert.match(checkSelection({ outfit: 'outfit-armure' }, ctx(1))!, /pas encore débloqué/);
  assert.equal(checkSelection({ outfit: 'outfit-armure' }, ctx(1, 'duelliste')), null);
});

test('un identifiant retiré du catalogue revient à la valeur par défaut', () => {
  assert.deepEqual(effectiveSelection({ skin: 'skin-supprime', hat: 'hat-bonnet', outfit: 'hat-bonnet', background: 'bg-ciel' }), {
    skin: DEFAULTS.skin,
    hat: 'hat-bonnet',
    outfit: DEFAULTS.outfit,
    background: 'bg-ciel',
  });
});

test('texte des objets verrouillés', () => {
  const names = new Map([['duelliste', 'Duelliste']]);
  assert.equal(unlockHint(item('hat-diplome'), names), 'Niveau 2 requis');
  assert.equal(unlockHint(item('hat-casque-duel'), names), 'Badge « Duelliste » à gagner');
  assert.equal(unlockHint(item('skin-menthe'), names), '');
});
