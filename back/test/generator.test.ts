import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import {
  GenerationError,
  buildSetupSql,
  checkChallenge,
  cleanSchema,
  fillRows,
  pickChallenges,
  generateDraft,
  parseImage,
  slug,
  validateDraft,
  type Ask,
  type Progress,
} from '../src/generator.js';
import { judge } from '../src/sql.js';

// Ce que le modèle répondrait à la lecture d'un schéma « Étudiant — s'inscrit — Cours ».
const SCHEMA_ANSWER = {
  tables: [
    { name: 'Étudiant', columns: [{ name: 'id', type: 'INTEGER', pk: true, ref: '' }, { name: 'Prénom', type: 'TEXT', pk: false, ref: '' }, { name: 'ville', type: 'varchar(50)', pk: false, ref: '' }] },
    { name: 'cours', columns: [{ name: 'id', type: 'INT', pk: true, ref: '' }, { name: 'intitulé', type: 'TEXT', pk: false, ref: '' }, { name: 'ects', type: 'INTEGER', pk: false, ref: '' }] },
    {
      name: 'inscription',
      columns: [
        { name: 'etudiant_id', type: 'TEXT', pk: true, ref: 'étudiant.id' },
        { name: 'cours_id', type: 'INTEGER', pk: true, ref: 'cours.id' },
        { name: 'note', type: 'REAL', pk: false, ref: '' },
      ],
    },
  ],
  note: '',
};

const CONTENT_ANSWER = {
  tables: [
    { name: 'etudiant', rows: [['1', 'Alice', 'Amiens'], ['2', 'Bilal', 'Lille'], ['3', 'Chloé', 'Amiens'], ['4', 'David', 'Paris'], ['4', 'Doublon', 'Paris'], ['x', 'Sans clé', 'Paris']] },
    { name: 'cours', rows: [['1', 'Bases de données', '6'], ['2', 'Algorithmique', '5'], ['3', 'Réseaux', '4']] },
    { name: 'inscription', rows: [['1', '1', '14.5'], ['1', '2', '11'], ['2', '1', '9'], ['3', '3', '16'], ['9', '1', '12'], ['2', '2']] },
  ],
  challenges: [
    { title: 'Les étudiants d’Amiens', statement: 'Affiche le prénom des étudiants qui habitent à Amiens, par ordre alphabétique.', difficulty: 'EASY', solution: "SELECT prenom FROM etudiant WHERE ville = 'Amiens' ORDER BY prenom;" },
    { title: 'Notes par cours', statement: 'Pour chaque cours, donne son intitulé et la moyenne des notes obtenues.', difficulty: 'MEDIUM', solution: 'SELECT c.intitule, AVG(i.note) FROM cours c JOIN inscription i ON i.cours_id = c.id GROUP BY c.id, c.intitule' },
    { title: 'Colonne inconnue', statement: 'Affiche le nom de famille de chaque étudiant inscrit quelque part.', difficulty: 'MEDIUM', solution: 'SELECT nom FROM etudiant' },
    { title: 'Tri ambigu', statement: 'Affiche les étudiants triés par ville, de A à Z.', difficulty: 'EASY', solution: 'SELECT prenom, ville FROM etudiant ORDER BY ville' },
    { title: 'Sans inscription', statement: 'Quels étudiants ne sont inscrits à aucun cours ? Donne leur prénom.', difficulty: 'HARD', solution: 'SELECT e.prenom FROM etudiant e LEFT JOIN inscription i ON i.etudiant_id = e.id WHERE i.cours_id IS NULL' },
  ],
};

const REPAIR_ANSWER = {
  challenges: [
    { title: 'Étudiants inscrits', statement: 'Affiche le prénom de chaque étudiant inscrit à au moins un cours, sans doublon.', difficulty: 'MEDIUM', solution: 'SELECT DISTINCT e.prenom FROM etudiant e JOIN inscription i ON i.etudiant_id = e.id' },
    { title: 'Tri par ville', statement: 'Affiche les étudiants triés par ville puis par prénom, de A à Z.', difficulty: 'EASY', solution: 'SELECT prenom, ville FROM etudiant ORDER BY ville, prenom' },
  ],
};

/** Faux modèle : répond dans l'ordre, et garde ce qu'on lui a demandé. */
function fakeModel(answers: unknown[]) {
  const calls: { system: string; content: string; images: number }[] = [];
  const ask: Ask = async (system, turns) => {
    calls.push({ system, content: turns[0].content, images: turns[0].images?.length ?? 0 });
    const next = answers.shift();
    if (next instanceof Error) throw next;
    return next === null || next === undefined ? null : JSON.stringify(next);
  };
  return { ask, calls };
}

test('noms sûrs : accents, espaces, chiffres en tête, mots réservés', () => {
  assert.equal(slug('Étudiant'), 'etudiant');
  assert.equal(slug('Date de naissance'), 'date_de_naissance');
  assert.equal(slug('2e année'), 't_2e_annee');
  assert.equal(slug('Order'), 'orders');
  assert.equal(slug('"; DROP TABLE x; --'), 'drop_table_x');
  assert.equal(slug('   '), '');
});

test('schéma remis d’aplomb : clé primaire ajoutée, références vérifiées, types normalisés', () => {
  const tables = cleanSchema({
    tables: [
      { name: 'Client', columns: [{ name: 'Nom', type: 'TEXT' }, { name: 'nom', type: 'TEXT' }] },
      { name: 'commande', columns: [{ name: 'id', type: 'serial', pk: true }, { name: 'client_id', type: 'TEXT', ref: 'client.id' }, { name: 'fantome', type: 'INTEGER', ref: 'inconnue.id' }, { name: 'montant', type: 'decimal(8,2)' }] },
      { name: 'client', columns: [{ name: 'x' }] },
      { name: '', columns: [{ name: 'y' }] },
    ],
  });
  assert.deepEqual(tables.map((t) => t.name), ['client', 'commande']);
  assert.deepEqual(tables[0].columns.map((c) => [c.name, c.type, c.pk]), [['id', 'INTEGER', true], ['nom', 'TEXT', false]]);
  const [, clientId, fantome, montant] = tables[1].columns;
  assert.deepEqual(clientId.ref, { table: 'client', column: 'id' });
  assert.equal(clientId.type, 'INTEGER', 'une clé étrangère prend le type de la colonne visée');
  assert.equal(fantome.ref, null);
  assert.equal(montant.type, 'REAL');
});

test('lignes filtrées : types, clés primaires, clés étrangères en cascade', () => {
  const tables = fillRows(cleanSchema(SCHEMA_ANSWER), CONTENT_ANSWER);
  const [etudiant, cours, inscription] = tables;
  assert.deepEqual(etudiant.rows.map((r) => r[0]), [1, 2, 3, 4], 'doublon de clé et clé illisible écartés');
  assert.equal(cours.rows.length, 3);
  assert.deepEqual(inscription.rows.map((r) => [r[0], r[1]]), [[1, 1], [1, 2], [2, 1], [3, 3]], 'étudiant 9 inconnu et ligne incomplète écartés');
  assert.equal(inscription.rows[0][2], 14.5);

  // Le script écrit par le serveur se charge tel quel dans SQLite.
  const db = new DatabaseSync(':memory:');
  db.exec(buildSetupSql(tables));
  assert.equal((db.prepare('SELECT COUNT(*) AS n FROM inscription').get() as { n: number }).n, 4);
  db.close();
});

test('lignes données comme objets { values } (forme demandée au modèle)', () => {
  const tables = fillRows(cleanSchema(SCHEMA_ANSWER), {
    tables: [
      { name: 'etudiant', rows: [{ values: ['1', 'Alice', 'Amiens'] }, { values: ['2', 'Bilal', 'Lille'] }, { values: ['3'] }, 'n’importe quoi'] },
      { name: 'cours', rows: [{ values: ['1', 'Réseaux', '4'] }] },
      { name: 'inscription', rows: [{ values: ['2', '1', '12,5'] }] },
    ],
  });
  assert.deepEqual(tables[0].rows, [[1, 'Alice', 'Amiens'], [2, 'Bilal', 'Lille']]);
  assert.deepEqual(tables[2].rows, [[2, 1, 12.5]], 'la virgule décimale est comprise');
});

test('table fille déclarée avant sa table mère : la base se charge quand même', () => {
  // node:sqlite vérifie les clés étrangères : sans transaction, « livre » inséré avant « auteur » ferait échouer le script.
  const tables = fillRows(
    cleanSchema({
      tables: [
        { name: 'livre', columns: [{ name: 'id', type: 'INTEGER', pk: true }, { name: 'titre', type: 'TEXT' }, { name: 'auteur_id', type: 'INTEGER', ref: 'auteur.id' }] },
        { name: 'auteur', columns: [{ name: 'id', type: 'INTEGER', pk: true }, { name: 'nom', type: 'TEXT' }, { name: 'mentor_id', type: 'INTEGER', ref: 'auteur.id' }] },
      ],
    }),
    { tables: [{ name: 'livre', rows: [['1', 'Germinal', '2'], ['2', 'Nana', '2']] }, { name: 'auteur', rows: [['1', 'Hugo', '2'], ['2', 'Zola', 'NULL']] }] },
  );
  const setup = buildSetupSql(tables);
  const db = new DatabaseSync(':memory:');
  db.exec(setup);
  assert.equal((db.prepare('SELECT COUNT(*) AS n FROM livre').get() as { n: number }).n, 2);
  db.close();
  const ok = checkChallenge(setup, { title: 'Livres de Zola', statement: 'Affiche le titre des livres écrits par Zola.', difficulty: 'EASY', solutionSql: "SELECT l.titre FROM livre l JOIN auteur a ON a.id = l.auteur_id WHERE a.nom = 'Zola'" });
  assert.ok(ok.ok, ok.ok ? '' : ok.reason);
});

test('script SQL : les valeurs sont échappées, les noms douteux refusés', () => {
  const tables = fillRows(cleanSchema({ tables: [{ name: 't', columns: [{ name: 'id', type: 'INTEGER', pk: true }, { name: 'v', type: 'TEXT' }] }] }), {
    tables: [{ name: 't', rows: [['1', "l'été'); DROP TABLE t; --"], ['2', 'ok']] }],
  });
  const db = new DatabaseSync(':memory:');
  db.exec(buildSetupSql(tables));
  assert.equal((db.prepare('SELECT v FROM t WHERE id = 1').get() as { v: string }).v, "l'été'); DROP TABLE t; --");
  db.close();
  assert.throws(() => buildSetupSql([{ name: 't; DROP', columns: [{ name: 'id', type: 'INTEGER', pk: true, ref: null }], rows: [] }]), GenerationError);
});

test('un défi n’est gardé que si sa solution fait ses preuves', () => {
  const setup = buildSetupSql(fillRows(cleanSchema(SCHEMA_ANSWER), CONTENT_ANSWER));
  const base = { title: 'Un défi', statement: 'Affiche le prénom des étudiants qui habitent à Amiens.', difficulty: 'EASY' as const };
  const reason = (solutionSql: string, more = {}) => {
    const v = checkChallenge(setup, { ...base, ...more, solutionSql });
    return v.ok ? null : v.reason;
  };
  assert.equal(reason("SELECT prenom FROM etudiant WHERE ville = 'Amiens'"), null);
  assert.match(reason('SELECT nom FROM etudiant') ?? '', /ne s’exécute pas/);
  assert.match(reason("SELECT prenom FROM etudiant WHERE ville = 'Brest'") ?? '', /aucune ligne/);
  assert.match(reason('SELECT prenom, ville FROM etudiant ORDER BY ville') ?? '', /ex æquo/);
  assert.equal(reason('SELECT prenom, ville FROM etudiant ORDER BY ville, prenom'), null);
  assert.match(reason('WITH x AS (SELECT 1) SELECT * FROM x') ?? '', /une seule requête SELECT/);
  assert.match(reason('SELECT prenom FROM etudiant UNION SELECT intitule FROM cours') ?? '', /visualisation/);
  assert.match(reason('DELETE FROM etudiant') ?? '', /une seule requête SELECT/);
  assert.match(reason('SELECT 1; DROP TABLE etudiant') ?? '', /une seule requête SELECT/);
  assert.match(reason("SELECT prenom FROM etudiant WHERE ville = 'Amiens'", { statement: 'Écris SELECT prenom FROM etudiant pour commencer.' }) ?? '', /contient du SQL/);
});

test('de la photo à la séance : schéma, données, défis vérifiés, correction des refusés', async () => {
  const { ask, calls } = fakeModel([SCHEMA_ANSWER, CONTENT_ANSWER, REPAIR_ANSWER]);
  const events: Progress[] = [];
  const draft = await generateDraft({ image: { mime: 'image/jpeg', data: 'AAAA' }, count: 4 }, ask, (p) => events.push(p));

  assert.equal(calls.length, 3);
  assert.equal(calls[0].images, 1, 'la photo part avec la première demande');
  assert.equal(calls[1].images, 0);
  assert.match(calls[1].content, /etudiant\(id INTEGER clé primaire, prenom TEXT, ville TEXT\)/);
  assert.match(calls[1].content, /etudiant_id INTEGER clé primaire → etudiant\.id/);
  assert.match(calls[2].content, /Colonne inconnue[\s\S]*ne s’exécute pas/, 'la raison du refus est donnée au modèle');
  assert.match(calls[2].content, /Tri ambigu[\s\S]*ex æquo/);

  assert.deepEqual(draft.tables.map((t) => t.name), ['etudiant', 'cours', 'inscription']);
  assert.equal(draft.challenges.length, 4);
  assert.deepEqual(draft.challenges.map((c) => c.difficulty), ['EASY', 'MEDIUM', 'MEDIUM', 'HARD'], 'du plus facile au plus difficile, défi difficile gardé');
  assert.ok(draft.challenges.every((c) => !c.solutionSql.includes(';') && c.preview.rows.length >= 1));
  assert.ok(!draft.challenges.some((c) => c.title === 'Colonne inconnue' || c.title === 'Tri ambigu'));

  // Chaque défi gardé est corrigeable : la solution passe sa propre correction sur la base générée.
  const setup = buildSetupSql(draft.tables);
  for (const c of draft.challenges) {
    const v = judge(setup, c.solutionSql, c.solutionSql);
    assert.ok(!('error' in v) && v.passed, c.title);
  }

  assert.deepEqual(events.filter((e) => e.step === 'schema').map((e) => e.state), ['run', 'ok']);
  assert.deepEqual(events.find((e) => e.tables)?.tables?.map((t) => t.name), ['etudiant', 'cours', 'inscription']);
  assert.equal(events.filter((e) => e.step === 'check' && e.state === 'fail').length, 2);
  assert.equal(events.filter((e) => e.step === 'repair').length, 1);
});

test('défis en trop : on garde la progression, défi difficile compris', () => {
  const d = (difficulty: 'EASY' | 'MEDIUM' | 'HARD', id: number) => ({ difficulty, id });
  const six = [d('EASY', 1), d('MEDIUM', 2), d('EASY', 3), d('MEDIUM', 4), d('MEDIUM', 5), d('HARD', 6)];
  assert.deepEqual(pickChallenges(six, 5).map((c) => c.id), [1, 3, 2, 4, 6], 'un défi moyen saute, pas le difficile');
  assert.deepEqual(pickChallenges(six, 3).map((c) => c.id), [1, 2, 6]);
  assert.deepEqual(pickChallenges(six, 8).map((c) => c.id), [1, 3, 2, 4, 5, 6]);
});

test('schéma décrit en texte : pas d’image envoyée', async () => {
  const { ask, calls } = fakeModel([SCHEMA_ANSWER, CONTENT_ANSWER, REPAIR_ANSWER]);
  await generateDraft({ text: 'etudiant(id, prenom, ville)', count: 3 }, ask);
  assert.equal(calls[0].images, 0);
  assert.match(calls[0].content, /etudiant\(id, prenom, ville\)/);
});

test('échecs dits clairement', async () => {
  const fails = async (answers: unknown[], pattern: RegExp) => {
    await assert.rejects(generateDraft({ text: 'un schéma', count: 3 }, fakeModel(answers).ask), (e: unknown) => e instanceof GenerationError && pattern.test(e.message));
  };
  await fails([{ tables: [], note: 'La photo montre un chat.' }], /Aucun schéma lisible : La photo montre un chat/);
  await fails([null], /rien répondu/);
  await fails([SCHEMA_ANSWER, { tables: [], challenges: [] }], /données proposées sont inutilisables/);
  await fails([SCHEMA_ANSWER, { ...CONTENT_ANSWER, challenges: CONTENT_ANSWER.challenges.slice(2, 4) }, { challenges: [] }], /Trop peu de défis/);
  // Une panne du fournisseur n'est pas maquillée en erreur de génération : l'appelant la traite à part.
  await assert.rejects(generateDraft({ text: 'un schéma', count: 3 }, fakeModel([new Error('quota')]).ask), (e: unknown) => !(e instanceof GenerationError));
});

test('la correction qui échoue ne fait pas perdre les défis déjà validés', async () => {
  const { ask } = fakeModel([SCHEMA_ANSWER, CONTENT_ANSWER, new Error('quota')]);
  const draft = await generateDraft({ text: 'un schéma', count: 5 }, ask);
  assert.equal(draft.challenges.length, 3);
});

test('séance renvoyée par le navigateur : tout est revérifié', async () => {
  const { ask } = fakeModel([SCHEMA_ANSWER, CONTENT_ANSWER, REPAIR_ANSWER]);
  const draft = await generateDraft({ text: 'un schéma', count: 4 }, ask);
  const sent = JSON.parse(JSON.stringify(draft));

  const ok = validateDraft(sent);
  assert.ok(!('error' in ok));
  assert.equal(ok.setupSql, buildSetupSql(draft.tables));
  assert.equal(ok.challenges.length, 4);

  const tampered = JSON.parse(JSON.stringify(draft));
  tampered.challenges[0].solutionSql = 'DELETE FROM etudiant';
  assert.match((validateDraft(tampered) as { error: string }).error, /une seule requête SELECT/);

  const renamed = JSON.parse(JSON.stringify(draft));
  renamed.tables[0].name = 'x"; ATTACH DATABASE \'/tmp/x\' AS y; --';
  const result = validateDraft(renamed);
  assert.ok('error' in result || !result.setupSql.includes('ATTACH DATABASE'), 'un nom de table ne peut pas injecter de SQL');

  assert.match((validateDraft({ tables: sent.tables, challenges: [] }) as { error: string }).error, /au moins un défi/);
  assert.match((validateDraft({}) as { error: string }).error, /Schéma manquant/);
});

test('photo : type vérifié d’après le contenu, taille bornée', () => {
  const jpeg = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70]).toString('base64')}`;
  const png = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0]).toString('base64')}`;
  assert.equal(parseImage(jpeg)?.mime, 'image/jpeg');
  assert.equal(parseImage(png)?.mime, 'image/png');
  assert.equal(parseImage(jpeg.replace('image/jpeg', 'image/png')), null, 'un JPEG annoncé comme PNG est refusé');
  assert.equal(parseImage('data:text/html;base64,PGh0bWw+'), null);
  assert.equal(parseImage(`data:image/jpeg;base64,${'A'.repeat(6_000_000)}`), null);
  assert.equal(parseImage(42), null);
});
