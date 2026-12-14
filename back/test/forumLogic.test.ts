import { test } from 'node:test';
import assert from 'node:assert/strict';
import { authorView, canAccept, canDeleteThread, canEdit, excerpt, parsePost, parseThread, sortPosts, underLimit } from '../src/forumLogic.js';

test('nouveau sujet : champs nettoyés', () => {
  const r = parseThread({ title: '  Pourquoi   mon GROUP BY plante ? ', body: ' Voici ma requête :\n```sql\nSELECT 1\n``` ', subject: 'DATABASES', anonymous: true, challengeId: '3' });
  assert.ok('data' in r);
  assert.deepEqual(r.data, {
    title: 'Pourquoi mon GROUP BY plante ?',
    body: 'Voici ma requête :\n```sql\nSELECT 1\n```',
    subject: 'DATABASES',
    anonymous: true,
    challengeId: 3,
  });
  const general = parseThread({ title: 'Une question générale', body: 'Comment réviser efficacement ?' });
  assert.ok('data' in general);
  assert.equal(general.data.subject, null);
  assert.equal(general.data.anonymous, false);
  assert.equal(general.data.challengeId, null);
});

test('nouveau sujet refusé, avec un message clair', () => {
  const err = (b: Record<string, unknown>) => {
    const r = parseThread({ title: 'Un titre correct', body: 'Un texte assez long', ...b });
    return 'error' in r ? r.error : null;
  };
  assert.match(err({ title: 'court' })!, /titre/i);
  assert.match(err({ title: 'x'.repeat(151) })!, /titre/i);
  assert.match(err({ body: 'trop' })!, /question/i);
  assert.match(err({ body: 'x'.repeat(8001) })!, /question/i);
  assert.match(err({ subject: 'MATHS' })!, /matière/i);
  assert.equal(err({ subject: '' }), null); // pas de matière : question générale
  assert.match(err({ challengeId: 'abc' })!, /défi/i);
});

test('réponse : texte nettoyé et borné', () => {
  assert.deepEqual(parsePost({ body: '  Essaie avec HAVING.  ', anonymous: 1 }), { data: { body: 'Essaie avec HAVING.', anonymous: true } });
  assert.match('error' in parsePost({ body: ' ' }) ? (parsePost({ body: ' ' }) as { error: string }).error : '', /réponse/i);
  assert.ok('error' in parsePost({ body: 'x'.repeat(8001) }));
});

const student = { id: 1, role: 'STUDENT' as const };
const other = { id: 2, role: 'STUDENT' as const };
const teacher = { id: 9, role: 'TEACHER' as const };
const admin = { id: 10, role: 'ADMIN' as const };

test('droits : modifier, supprimer, accepter une réponse', () => {
  assert.equal(canEdit(student, 1), true);
  assert.equal(canEdit(other, 1), false);
  assert.equal(canEdit(teacher, 1), true);
  assert.equal(canEdit(admin, 1), true);
  // L'auteur ne supprime son sujet que tant que personne n'y a répondu ; un enseignant, toujours.
  assert.equal(canDeleteThread(student, { authorId: 1, answerCount: 0 }), true);
  assert.equal(canDeleteThread(student, { authorId: 1, answerCount: 2 }), false);
  assert.equal(canDeleteThread(other, { authorId: 1, answerCount: 0 }), false);
  assert.equal(canDeleteThread(teacher, { authorId: 1, answerCount: 5 }), true);
  assert.equal(canAccept(student, { authorId: 1 }), true);
  assert.equal(canAccept(other, { authorId: 1 }), false);
  assert.equal(canAccept(teacher, { authorId: 1 }), true);
});

const alice = { id: 1, firstName: 'Alice', lastName: 'Martin', role: 'STUDENT' as const, avatarUrl: null };
const prof = { id: 9, firstName: 'Marie', lastName: 'Dupuis', role: 'TEACHER' as const, avatarUrl: '/a.png' };

test('auteur affiché : anonyme pour les étudiants, visible pour les enseignants', () => {
  assert.deepEqual(authorView(alice, false, other), { name: 'Alice M.', role: 'STUDENT', anonymous: false, avatarUrl: null, mine: false });
  assert.deepEqual(authorView(alice, true, other), { name: 'Anonyme', role: 'STUDENT', anonymous: true, avatarUrl: null, mine: false });
  assert.deepEqual(authorView(alice, true, student), { name: 'Anonyme (toi)', role: 'STUDENT', anonymous: true, avatarUrl: null, mine: true });
  assert.deepEqual(authorView(alice, true, teacher), { name: 'Anonyme (Alice M.)', role: 'STUDENT', anonymous: true, avatarUrl: null, mine: false });
  assert.deepEqual(authorView(prof, false, student), { name: 'Marie D.', role: 'TEACHER', anonymous: false, avatarUrl: '/a.png', mine: false });
});

test('ordre des réponses : acceptée, puis les plus utiles, puis les plus anciennes', () => {
  const p = (id: number, score: number, at: string) => ({ id, score, createdAt: new Date(at) });
  const posts = [p(1, 0, '2026-12-01'), p(2, 3, '2026-12-03'), p(3, 3, '2026-12-02'), p(4, 0, '2026-12-04')];
  assert.deepEqual(sortPosts(posts, 4).map((x) => x.id), [4, 3, 2, 1]);
  assert.deepEqual(sortPosts(posts, null).map((x) => x.id), [3, 2, 1, 4]);
});

test('extrait : sans Markdown ni blocs de code, coupé', () => {
  assert.equal(excerpt('Ma requête :\n```sql\nSELECT * FROM t\n```\nne **marche** pas', 200), 'Ma requête : [code] ne marche pas');
  assert.equal(excerpt('a'.repeat(300), 10), `${'a'.repeat(10)}…`);
});

test('limite de messages par heure', () => {
  const now = 10_000_000;
  const log = new Map<number, number[]>();
  for (let i = 0; i < 3; i++) assert.equal(underLimit(log, 1, 3, now), true);
  assert.equal(underLimit(log, 1, 3, now), false);
  assert.equal(underLimit(log, 2, 3, now), true); // un autre utilisateur
  assert.equal(underLimit(log, 1, 3, now + 3_600_001), true); // une heure plus tard
});
