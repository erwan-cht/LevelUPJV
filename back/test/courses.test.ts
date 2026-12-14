import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Un faux cours dans un dossier temporaire : les vrais cours ne sont pas dans le dépôt.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cours-'));
fs.writeFileSync(
  path.join(dir, 'demo.json'),
  JSON.stringify({ id: 'demo', title: 'Cours de démo', author: 'A. Dupont', pages: ['1. Intro\nBonjour', '2. SELECT\nSELECT * FROM t', '2. SELECT\nsuite', '', '3. WHERE\nWHERE x = 1'] }),
);
fs.writeFileSync(path.join(dir, 'demo.pdf'), '%PDF-1.4');
fs.writeFileSync(
  path.join(dir, 'sql.json'),
  JSON.stringify({
    id: 'sql',
    title: 'SQL',
    author: 'B. Test',
    pages: [
      '1. La commande SELECT -Projection\nSELECT a FROM t',
      '1. La commande SELECT -Projection\nsuite',
      '2. La commande WHERE -Sélection\nWHERE a = 1',
      '5. La commande WHERE –Jointure\nSELECT * FROM R1, R2 WHERE R1.a = R2.a',
      '5. La commande WHERE –Jointure\nsuite',
      '6. La commande WHERE –Produit cartésien\nSELECT * FROM R1, R2',
      '8. La commande GROUP BY –Regroupement\nGROUP BY x\nHAVING AVG(y) > 10',
      '3. La commande ORDER BY –Tri\nORDER BY a',
    ],
  }),
);
fs.writeFileSync(path.join(dir, 'sql.pdf'), '%PDF-1.4');
fs.writeFileSync(path.join(dir, 'sans-pdf.json'), JSON.stringify({ id: 'sans-pdf', title: 'x', author: 'y', pages: ['a'] }));
fs.writeFileSync(path.join(dir, 'casse.json'), '{pas du json');
const { courses, setCourses, readCourseDir, getCourse, courseFor, courseContext, outline, sanitizeCitations, searchCourses, slugify, bestPage, pickCourse } = await import(
  '../src/courses.js'
);

test('lit uniquement les anciens cours complets (json valide + pdf), rangés en bases de données', () => {
  const quiet = console.error;
  console.error = () => {};
  let list;
  try {
    list = readCourseDir(dir);
  } finally {
    console.error = quiet;
  }
  assert.deepEqual(list.map((c) => c.id).sort(), ['demo', 'sql']);
  assert.ok(list.every((c) => c.subject === 'DATABASES'));
  assert.deepEqual(readCourseDir(path.join(dir, 'absent')), []);
  setCourses(list.sort((a, b) => a.id.localeCompare(b.id)));
  assert.deepEqual([...courses().keys()], ['demo', 'sql']);
  assert.equal(getCourse('demo')?.title, 'Cours de démo');
  assert.equal(getCourse('../etc/passwd'), null);
  assert.equal(getCourse(undefined), null);
});

test('le contexte marque chaque page', () => {
  const ctx = courseContext(getCourse('demo')!);
  assert.match(ctx, /^\[p\. 1\]\n1\. Intro/);
  assert.ok(ctx.includes('[p. 5]\n3. WHERE'));
});

test('le plan regroupe les pages au même titre et saute les pages vides', () => {
  assert.deepEqual(outline(getCourse('demo')!), [
    { page: 1, title: '1. Intro' },
    { page: 2, title: '2. SELECT' },
    { page: 5, title: '3. WHERE' },
  ]);
});

test('les citations de pages inexistantes sont retirées', () => {
  const c = getCourse('demo')!; // 5 pages
  assert.equal(sanitizeCitations('Voir le WHERE [p. 5] et [p. 2-3].', c), 'Voir le WHERE [p. 5] et [p. 2-3].');
  assert.equal(sanitizeCitations('Inventé [p. 99] et [p. 0] et [p. 3-9] fin.', c), 'Inventé et et fin.');
});

test('pages du cours pour chaque étape d’une requête', async () => {
  const { pagesForStep } = await import('../src/courses.js');
  const c = getCourse('sql')!;
  assert.deepEqual(pagesForStep(c, 'from'), [1, 2]);
  assert.deepEqual(pagesForStep(c, 'where'), [3]);
  assert.deepEqual(pagesForStep(c, 'join'), [4, 5]);
  assert.deepEqual(pagesForStep(c, 'cartesian'), [6]);
  assert.deepEqual(pagesForStep(c, 'group'), [7]);
  assert.deepEqual(pagesForStep(c, 'having'), [7]); // pas de titre propre : trouvé dans le texte
  assert.deepEqual(pagesForStep(c, 'order'), [8]);
  assert.deepEqual(pagesForStep(getCourse('demo')!, 'where'), []); // le cours n'en parle pas
});

test('cours d’une matière : le premier de la matière, sinon aucun', () => {
  assert.equal(courseFor('DATABASES')?.id, 'demo');
  assert.equal(courseFor('WEB_DEV'), null);
});

test('recherche : insensible à la casse et aux accents, avec extrait', () => {
  const sql = getCourse('sql')!;
  const hits = searchCourses([sql], 'jointure');
  assert.deepEqual(hits.map((h) => h.page), [4, 5]);
  assert.equal(hits[0].id, 'sql');
  assert.equal(hits[0].title, 'SQL');
  assert.match(hits[0].snippet, /Jointure/);
  assert.deepEqual(searchCourses([sql], 'CARTESIEN').map((h) => h.page), [6]);
  assert.deepEqual(searchCourses([sql], 'a'), []);
  assert.deepEqual(searchCourses([sql], '   '), []);
  assert.equal(searchCourses([sql], 'commande', 3).length, 3);
});

test('identifiant d’un cours tiré de son titre', () => {
  assert.equal(slugify('Bases de données & SQL', new Set()), 'bases-de-donnees-sql');
  assert.equal(slugify('SQL', new Set(['sql'])), 'sql-2');
  assert.equal(slugify('SQL', new Set(['sql', 'sql-2'])), 'sql-3');
  assert.equal(slugify('!!!', new Set()), 'cours');
  assert.ok(slugify('x'.repeat(100), new Set()).length <= 40);
});

test('page du cours la plus proche d’un énoncé', () => {
  const sql = getCourse('sql')!;
  assert.equal(bestPage(sql, 'Affiche la note moyenne de chaque classe (GROUP BY), en ne gardant que celles au-dessus de 10 avec HAVING.'), 7);
  assert.equal(bestPage(sql, 'Jointures. Retrouve le nom des clients avec leurs commandes : une jointure entre deux tables.'), 4);
  assert.equal(bestPage(sql, 'Trie les élèves par nom (ORDER BY).'), 8);
  // Les mots de tous les jours mènent à la notion SQL.
  assert.equal(bestPage(sql, 'Pour chaque ville, calcule le montant total.'), 7);
  assert.equal(bestPage(sql, 'Liste les produits, triés par prix.'), 8);
  // Une notion SQL pèse plus qu'un mot de l'énoncé présent par hasard dans un titre (ici le nom d'une ville).
  const withCity = { ...sql, pages: ['IUT Info Amiens\nBienvenue', ...sql.pages] };
  assert.equal(bestPage(withCity, 'Combien de clients habitent à Amiens ? Utilise HAVING si besoin.'), 8);
  // Le titre du défi, résumé par l'enseignant, l'emporte sur un détail de l'énoncé.
  assert.equal(bestPage(sql, 'Liste les clients et leurs commandes, triés par nom.', 'Jointures'), 4);
  assert.equal(bestPage(sql, 'Liste les clients et leurs commandes.', 'LEFT JOIN'), 4);
  // Le plan du cours cite toutes les notions : il n'est jamais choisi.
  const withPlan = { ...sql, pages: ['Plan du cours\nSELECT WHERE Jointure GROUP BY ORDER BY HAVING', ...sql.pages] };
  assert.equal(bestPage(withPlan, 'Jointure entre deux tables'), 5);
  // Rien en commun : première page.
  assert.equal(bestPage(sql, 'zzz qqq'), 1);
  assert.equal(bestPage(sql, ''), 1);
});

test('choix automatique du cours le plus proche d’une question', () => {
  const sql = getCourse('sql')!;
  const net = {
    id: 'reseau',
    title: 'Réseaux',
    author: 'C. Test',
    subject: 'NETWORKS_SYSTEMS' as const,
    pages: ['1. Adressage IP\nUne adresse IPv4 a 32 bits, un masque de sous-réseau', '2. Routage\nUne table de routage associe un réseau à une passerelle', '3. Le modèle OSI\nSept couches'],
  };
  const list = [sql, net];
  assert.equal(pickCourse(list, 'Comment calculer un masque de sous-réseau pour une adresse IP ?')?.id, 'reseau');
  assert.equal(pickCourse(list, 'Je ne comprends pas GROUP BY avec HAVING')?.id, 'sql');
  assert.equal(pickCourse(list, 'Explique-moi la table de routage')?.id, 'reseau');
  // Le titre du cours aide : « réseaux » sans autre mot technique.
  assert.equal(pickCourse(list, 'Une question sur le cours de réseaux')?.id, 'reseau');
  // Rien en commun : aucun cours.
  assert.equal(pickCourse(list, 'bonjour, ça va ?'), null);
  assert.equal(pickCourse([], 'GROUP BY'), null);
});
