import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canManage, isUpcoming, MAX_PENDING, parsePlannedExam, visibleToStudent } from '../src/plannedExamLogic.js';

const NOW = new Date('2026-12-14T09:00:00Z');
const ok = {
  title: '  DS de bases de données ',
  subject: 'DATABASES',
  kind: 'PAPER',
  startsAt: '2027-01-12T09:00:00.000Z',
  durationMin: 120,
  room: 'B12',
  program: 'Jointures, GROUP BY',
};

test('formulaire valide : champs nettoyés', () => {
  const r = parsePlannedExam(ok, NOW);
  assert.ok('data' in r);
  assert.deepEqual(r.data, {
    title: 'DS de bases de données',
    subject: 'DATABASES',
    kind: 'PAPER',
    startsAt: new Date('2027-01-12T09:00:00.000Z'),
    durationMin: 120,
    room: 'B12',
    program: 'Jointures, GROUP BY',
  });
});

test('formulaire : salle et programme facultatifs, durée arrondie', () => {
  const r = parsePlannedExam({ ...ok, room: undefined, program: undefined, durationMin: '90.4' }, NOW);
  assert.ok('data' in r);
  assert.equal(r.data.room, '');
  assert.equal(r.data.program, '');
  assert.equal(r.data.durationMin, 90);
});

test('formulaire refusé, avec un message clair', () => {
  const err = (body: Record<string, unknown>) => {
    const r = parsePlannedExam({ ...ok, ...body }, NOW);
    return 'error' in r ? r.error : null;
  };
  assert.match(err({ title: 'ab' })!, /titre/i);
  assert.match(err({ title: 'x'.repeat(121) })!, /titre/i);
  assert.match(err({ subject: 'MATHS' })!, /matière/i);
  assert.match(err({ kind: 'QUIZ' })!, /type/i);
  assert.match(err({ startsAt: 'demain' })!, /date/i);
  assert.match(err({ startsAt: '2026-12-13T09:00:00Z' })!, /passé/i);
  assert.match(err({ startsAt: '2028-06-01T09:00:00Z' })!, /an/i);
  assert.match(err({ durationMin: 5 })!, /durée/i);
  assert.match(err({ durationMin: 700 })!, /durée/i);
  assert.match(err({ durationMin: 'abc' })!, /durée/i);
  assert.match(err({ room: 'x'.repeat(41) })!, /salle/i);
  assert.match(err({ program: 'x'.repeat(1001) })!, /programme/i);
});

test('à venir : jusqu’à la fin de l’épreuve', () => {
  const exam = { startsAt: new Date('2026-12-14T08:00:00Z'), durationMin: 120 };
  assert.equal(isUpcoming(exam, NOW), true); // en cours
  assert.equal(isUpcoming({ ...exam, durationMin: 60 }, NOW), false); // fini à 9 h pile
  assert.equal(isUpcoming({ startsAt: new Date('2027-01-01T08:00:00Z'), durationMin: 60 }, NOW), true);
});

test('un étudiant voit les examens validés de sa promo et de son groupe', () => {
  const me = { promo: 'BUT 2', groupId: 5 };
  const base = { status: 'APPROVED' as const, promo: 'BUT 2', groupId: null as number | null };
  assert.equal(visibleToStudent(base, me), true); // toute la promo
  assert.equal(visibleToStudent({ ...base, groupId: 5 }, me), true); // son groupe
  assert.equal(visibleToStudent({ ...base, groupId: 6 }, me), false); // un autre groupe
  assert.equal(visibleToStudent({ ...base, promo: 'BUT 3' }, me), false); // une autre promo
  assert.equal(visibleToStudent({ ...base, status: 'PENDING' }, me), false); // pas encore validé
  assert.equal(visibleToStudent({ ...base, status: 'REJECTED' }, me), false);
  assert.equal(visibleToStudent(base, { promo: null, groupId: null }), false); // sans groupe : rien
});

test('un enseignant gère les examens des promos où il a un groupe ; l’administrateur, tout', () => {
  assert.equal(canManage({ role: 'TEACHER', promos: new Set(['BUT 2']) }, 'BUT 2'), true);
  assert.equal(canManage({ role: 'TEACHER', promos: new Set(['BUT 2']) }, 'BUT 3'), false);
  assert.equal(canManage({ role: 'TEACHER', promos: new Set() }, 'BUT 2'), false);
  assert.equal(canManage({ role: 'ADMIN', promos: new Set() }, 'BUT 3'), true);
  assert.equal(canManage({ role: 'STUDENT', promos: new Set(['BUT 2']) }, 'BUT 2'), false);
});

test('un étudiant a un nombre limité de propositions en attente', () => {
  assert.equal(MAX_PENDING, 5);
});
