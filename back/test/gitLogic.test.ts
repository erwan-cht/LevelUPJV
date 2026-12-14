import assert from 'node:assert/strict';
import { test } from 'node:test';
import { attribute, contributions, gitAccess, parseBasicAuth, parseCgiHead, parseGitRequest, parseLog, repoName, safeRepoPath } from '../src/gitLogic.js';

test('parseGitRequest : seulement le protocole « smart » sur les dépôts d’équipe', () => {
  assert.deepEqual(parseGitRequest('GET', '/sae-12.git/info/refs', 'service=git-upload-pack'), { teamId: 12, service: 'upload-pack', write: false });
  assert.deepEqual(parseGitRequest('GET', '/sae-12.git/info/refs', 'service=git-receive-pack'), { teamId: 12, service: 'receive-pack', write: true });
  assert.deepEqual(parseGitRequest('POST', '/sae-3.git/git-upload-pack', ''), { teamId: 3, service: 'upload-pack', write: false });
  assert.deepEqual(parseGitRequest('POST', '/sae-3.git/git-receive-pack', ''), { teamId: 3, service: 'receive-pack', write: true });
  assert.equal(parseGitRequest('GET', '/sae-3.git/info/refs', ''), null); // protocole « dumb »
  assert.equal(parseGitRequest('GET', '/sae-3.git/HEAD', ''), null);
  assert.equal(parseGitRequest('GET', '/sae-3.git/objects/ab/cdef', ''), null);
  assert.equal(parseGitRequest('POST', '/../etc/passwd/git-upload-pack', ''), null);
  assert.equal(parseGitRequest('POST', '/sae-0.git/git-upload-pack', ''), null);
  assert.equal(parseGitRequest('DELETE', '/sae-3.git/git-upload-pack', ''), null);
  assert.equal(repoName(7), 'sae-7.git');
});

test('safeRepoPath : reste dans le dossier des dépôts', () => {
  assert.match(safeRepoPath('/srv/repos', 5), /sae-5\.git$/);
  assert.throws(() => safeRepoPath('/srv/repos', -1));
});

test('parseBasicAuth', () => {
  const h = `Basic ${Buffer.from('oscar.lescot:mot:de:passe').toString('base64')}`;
  assert.deepEqual(parseBasicAuth(h), { user: 'oscar.lescot', password: 'mot:de:passe' });
  assert.equal(parseBasicAuth(undefined), null);
  assert.equal(parseBasicAuth('Bearer abc'), null);
  assert.equal(parseBasicAuth(`Basic ${Buffer.from('sansmotdepasse').toString('base64')}`), null);
});

test('parseCgiHead : statut, en-têtes, début du corps', () => {
  const raw = Buffer.from('Status: 403 Forbidden\r\nContent-Type: text/plain\r\nCache-Control: no-cache\r\n\r\nBODY');
  const r = parseCgiHead(raw)!;
  assert.equal(r.status, 403);
  assert.equal(r.headers['content-type'], 'text/plain');
  assert.equal(raw.subarray(r.bodyStart).toString(), 'BODY');
  const ok = parseCgiHead(Buffer.from('Content-Type: application/x-git-upload-pack-advertisement\n\n001e'))!;
  assert.equal(ok.status, 200);
  assert.equal(parseCgiHead(Buffer.from('Content-Type: x')), null); // en-têtes pas encore complets
});

test('parseLog : commits et lignes ajoutées / supprimées', () => {
  const out = [
    '\x1eaaa111\x1fAlice Martin\x1falice@etu.fr\x1f2027-01-12T10:00:00+01:00\x1fAjoute la page d’accueil',
    '',
    '10\t2\tindex.html',
    '-\t-\tlogo.png',
    '\x1ebbb222\x1fbob\x1fbob@laptop.local\x1f2027-01-11T09:00:00+01:00\x1fPremier commit',
    '',
    '5\t0\tREADME.md',
    '',
  ].join('\n');
  const c = parseLog(out);
  assert.equal(c.length, 2);
  assert.deepEqual(
    { sha: c[0].sha, name: c[0].authorName, email: c[0].authorEmail, add: c[0].additions, del: c[0].deletions, msg: c[0].message },
    { sha: 'aaa111', name: 'Alice Martin', email: 'alice@etu.fr', add: 10, del: 2, msg: 'Ajoute la page d’accueil' },
  );
  assert.equal(c[1].committedAt.toISOString(), '2027-01-11T08:00:00.000Z');
});

test('attribute : e-mail, puis nom, puis celui qui a poussé', () => {
  const members = [
    { id: 1, email: 'alice.martin@etu.fr', firstName: 'Alice', lastName: 'Martin' },
    { id: 2, email: 'bob.durand@etu.fr', firstName: 'Bob', lastName: 'Durand' },
  ];
  assert.equal(attribute({ authorEmail: 'ALICE.MARTIN@etu.fr', authorName: 'x' }, members, 2), 1);
  assert.equal(attribute({ authorEmail: 'bob@laptop.local', authorName: 'Bob Durand' }, members, 1), 2);
  assert.equal(attribute({ authorEmail: 'zz@x', authorName: 'bobdurand' }, members, 1), 2);
  assert.equal(attribute({ authorEmail: 'zz@x', authorName: 'inconnu' }, members, 1), 1);
  assert.equal(attribute({ authorEmail: 'zz@x', authorName: 'inconnu' }, members, null), null);
});

test('contributions : part de chaque membre, membres sans commit inclus', () => {
  const r = contributions(
    [
      { userId: 1, additions: 30, deletions: 10 },
      { userId: 1, additions: 10, deletions: 0 },
      { userId: 2, additions: 10, deletions: 0 },
      { userId: null, additions: 5, deletions: 0 },
    ],
    [
      { id: 1, name: 'Alice Martin' },
      { id: 2, name: 'Bob Durand' },
      { id: 3, name: 'Chloé Petit' },
    ],
  );
  assert.deepEqual(
    r.map((x) => [x.name, x.commits, x.lines, x.share]),
    [
      ['Alice Martin', 2, 50, 83],
      ['Bob Durand', 1, 10, 17],
      ['Chloé Petit', 0, 0, 0],
    ],
  );
});

test('gitAccess : membres en écriture pendant la SAE, enseignant en lecture', () => {
  const running = { phase: 'running' as const, status: 'PUBLISHED' };
  assert.equal(gitAccess({ member: true, manager: false, ...running }, true), 'ok');
  assert.equal(gitAccess({ member: true, manager: false, ...running }, false), 'ok');
  assert.equal(gitAccess({ member: false, manager: true, ...running }, false), 'ok');
  assert.equal(gitAccess({ member: false, manager: true, ...running }, true), 'readonly');
  assert.equal(gitAccess({ member: false, manager: false, ...running }, false), 'forbidden');
  assert.equal(gitAccess({ member: true, manager: false, phase: 'ended', status: 'PUBLISHED' }, true), 'readonly');
  assert.equal(gitAccess({ member: true, manager: false, phase: 'ended', status: 'PUBLISHED' }, false), 'ok');
  assert.equal(gitAccess({ member: true, manager: false, phase: 'running', status: 'DRAFT' }, false), 'forbidden');
});
