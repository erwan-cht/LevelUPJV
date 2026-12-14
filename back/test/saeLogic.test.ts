import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clientSystemPrompt, dueEvents, gradeTotal, parseSae, saePhase, splitTeams, teamAlerts, toTurns } from '../src/saeLogic.js';

const now = new Date('2027-01-10T10:00:00Z');
const base = {
  title: 'Site vitrine pour une boulangerie',
  brief: 'Réaliser le site vitrine de la boulangerie Dupain : accueil, produits, horaires, contact.',
  clientBrief: 'Tu es Mme Dupain, gérante pressée, peu à l’aise avec l’informatique.',
  clientName: 'Mme Dupain',
  promo: 'BUT 1',
  groupIds: [3, '4'],
  startsAt: '2027-01-11T08:00:00Z',
  endsAt: '2027-02-11T18:00:00Z',
  teamSize: 3,
  rubric: [{ label: 'Respect du besoin', points: 8 }, { label: 'Qualité du code', points: '6' }],
  milestones: [{ title: 'Maquette', description: 'Maquette validée', dueAt: '2027-01-18T18:00:00Z' }],
  events: [{ at: '2027-01-20T09:00:00Z', kind: 'REQUIREMENT_CHANGE', title: 'Commande en ligne', message: 'Finalement je veux qu’on puisse commander.', clientNote: 'Tu veux la commande en ligne.' }],
};

test('parseSae : formulaire complet nettoyé', () => {
  const r = parseSae(base);
  assert.ok('data' in r);
  assert.deepEqual(r.data.groupIds, [3, 4]);
  assert.equal(r.data.rubric[1].points, 6);
  assert.equal(r.data.startsAt.toISOString(), '2027-01-11T08:00:00.000Z');
  assert.equal(r.data.milestones[0].dueAt.toISOString(), '2027-01-18T18:00:00.000Z');
  assert.equal(r.data.events[0].kind, 'REQUIREMENT_CHANGE');
  assert.equal(r.data.clientName, 'Mme Dupain');
});

test('parseSae : erreurs lisibles', () => {
  const err = (patch: Record<string, unknown>) => {
    const r = parseSae({ ...base, ...patch });
    return 'error' in r ? r.error : '';
  };
  assert.match(err({ title: 'abc' }), /titre/i);
  assert.match(err({ brief: 'court' }), /sujet/i);
  assert.match(err({ clientBrief: '' }), /client/i);
  assert.match(err({ groupIds: [] }), /groupe/i);
  assert.match(err({ endsAt: '2027-01-01T00:00:00Z' }), /fin/i);
  assert.match(err({ teamSize: 12 }), /équipe/i);
  assert.match(err({ milestones: [{ title: 'Trop tard', dueAt: '2027-03-01T00:00:00Z' }] }), /jalon/i);
  assert.match(err({ events: [{ ...base.events[0], kind: 'PIRATE' }] }), /événement/i);
  assert.match(err({ rubric: [{ label: 'X', points: -1 }] }), /grille/i);
});

test('parseSae : nom du client par défaut', () => {
  const r = parseSae({ ...base, clientName: '' });
  assert.ok('data' in r && r.data.clientName === 'Le client');
});

test('splitTeams : équipes équilibrées, ordre alphabétique', () => {
  const s = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i + 1, firstName: 'A', lastName: String.fromCharCode(90 - i) }));
  assert.deepEqual(splitTeams(s(7), 3).map((t) => t.length), [4, 3]);
  assert.deepEqual(splitTeams(s(8), 3).map((t) => t.length), [3, 3, 2]);
  assert.deepEqual(splitTeams(s(2), 3).map((t) => t.length), [2]);
  assert.deepEqual(splitTeams([], 3), []);
  // Z, Y, X… triés : le dernier créé (nom le plus petit) vient en premier.
  assert.equal(splitTeams(s(3), 3)[0][0], 3);
});

test('saePhase et dueEvents', () => {
  const sae = { startsAt: new Date('2027-01-11T00:00:00Z'), endsAt: new Date('2027-02-11T00:00:00Z') };
  assert.equal(saePhase(sae, now), 'upcoming');
  assert.equal(saePhase(sae, new Date('2027-01-20T00:00:00Z')), 'running');
  assert.equal(saePhase(sae, new Date('2027-03-01T00:00:00Z')), 'ended');
  const ev = [
    { id: 2, at: new Date('2027-01-12T00:00:00Z') },
    { id: 1, at: new Date('2027-01-09T00:00:00Z') },
  ];
  assert.deepEqual(dueEvents(ev, now).map((e) => e.id), [1]);
  assert.deepEqual(dueEvents(ev, new Date('2027-01-13T00:00:00Z')).map((e) => e.id), [1, 2]);
});

test('clientSystemPrompt : seuls les événements arrivés, jamais de code', () => {
  const p = clientSystemPrompt({
    title: 'Site boulangerie',
    clientName: 'Mme Dupain',
    clientBrief: 'Tu es Mme Dupain.',
    brief: 'Le sujet.',
    memory: 'Ils ont choisi le bleu.',
    milestones: [{ title: 'Maquette', dueAt: new Date('2027-01-18T18:00:00Z') }],
    events: [
      { at: new Date('2027-01-09T00:00:00Z'), title: 'Panne', clientNote: 'Le formulaire de contact ne marche plus.' },
      { at: new Date('2027-01-20T00:00:00Z'), title: 'Commande', clientNote: 'SECRET FUTUR' },
    ],
    now,
  });
  assert.match(p, /Mme Dupain/);
  assert.match(p, /formulaire de contact/);
  assert.doesNotMatch(p, /SECRET FUTUR/);
  assert.match(p, /bleu/);
  assert.match(p, /code/i);
  assert.match(p, /Maquette/);
});

test('toTurns : alternance user / assistant, noms des étudiants, enseignant signalé', () => {
  const t = toTurns([
    { author: 'CLIENT', body: 'Bonjour, je suis Mme Dupain.', name: null },
    { author: 'STUDENT', body: 'Quelles couleurs ?', name: 'Alice M.' },
    { author: 'STUDENT', body: 'Et le logo ?', name: 'Bob D.' },
    { author: 'CLIENT', body: 'Du bleu.', name: null },
    { author: 'TEACHER', body: 'Pensez au mobile.', name: 'M. Dupuis' },
  ]);
  assert.equal(t[0].role, 'user');
  assert.match(t[0].content, /Mme Dupain/); // le message d'accueil du client devient du contexte
  assert.ok(t.every((x, i) => i === 0 || x.role !== t[i - 1].role));
  assert.match(t[t.length - 1].content, /enseignant/i);
  assert.match(t.map((x) => x.content).join('\n'), /Bob D\. : Et le logo/);
});

test('teamAlerts', () => {
  const start = new Date('2027-01-01T00:00:00Z');
  const a = teamAlerts({ phase: 'running', startsAt: start, lastStudentAt: null, memberCount: 3 }, now);
  assert.ok(a.some((x) => /aucun message/i.test(x)));
  const b = teamAlerts({ phase: 'running', startsAt: start, lastStudentAt: new Date('2027-01-03T00:00:00Z'), memberCount: 3 }, now);
  assert.deepEqual(b, ['Inactive depuis 7 jours']);
  // Le jalon proche concerne toute la SAE : il n'est pas répété sur chaque équipe.
  assert.deepEqual(teamAlerts({ phase: 'running', startsAt: start, lastStudentAt: now, memberCount: 3 }, now), []);
  assert.ok(teamAlerts({ phase: 'running', startsAt: start, lastStudentAt: now, memberCount: 0 }, now).some((x) => /membre/i.test(x)));
  assert.deepEqual(teamAlerts({ phase: 'upcoming', startsAt: start, lastStudentAt: null, memberCount: 3 }, now), []);
  // Dépôt git vide une semaine après le début.
  assert.ok(teamAlerts({ phase: 'running', startsAt: start, lastStudentAt: now, memberCount: 3, commits: 0 }, now).includes('Aucun commit'));
  assert.deepEqual(teamAlerts({ phase: 'running', startsAt: new Date('2027-01-08T00:00:00Z'), lastStudentAt: now, memberCount: 3, commits: 0 }, now), []);
  assert.deepEqual(teamAlerts({ phase: 'running', startsAt: start, lastStudentAt: now, memberCount: 3, commits: 4 }, now), []);
});

test('gradeTotal : bornes et critères absents', () => {
  const rubric = [{ label: 'A', points: 8 }, { label: 'B', points: 6 }];
  assert.deepEqual(gradeTotal(rubric, { 0: 7, 1: 10 }), { score: 13, max: 14, complete: true });
  assert.deepEqual(gradeTotal(rubric, { 0: 3 }), { score: 3, max: 14, complete: false });
  assert.deepEqual(gradeTotal(rubric, null), { score: 0, max: 14, complete: false });
});
