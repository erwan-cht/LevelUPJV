import { test } from 'node:test';
import assert from 'node:assert/strict';
import { counterMode, findCounterexample, seedsOf } from '../src/counterexample.js';
import { judge } from '../src/sql.js';

// Le jeu de données des défis SQL du seed.
const SHOP = `
CREATE TABLE clients (id INTEGER PRIMARY KEY, nom TEXT, ville TEXT);
CREATE TABLE commandes (id INTEGER PRIMARY KEY, client_id INTEGER, montant REAL, date_commande TEXT);
INSERT INTO clients VALUES (1,'Alice','Amiens'),(2,'Bob','Paris'),(3,'Chloé','Amiens'),(4,'David','Lille');
INSERT INTO commandes VALUES (1,1,45.0,'2026-01-10'),(2,1,20.0,'2026-02-02'),(3,2,99.9,'2026-02-14'),(4,3,12.5,'2026-03-01');
`;

const passes = (solution: string, answer: string) => {
  const v = judge(SHOP, solution, answer);
  return !('error' in v) && v.passed;
};

/** La requête passe la correction, et pourtant le chasseur trouve une base où elle est fausse. */
function caught(solution: string, answer: string) {
  assert.ok(passes(solution, answer), 'la requête doit d’abord passer la correction sur le jeu de données');
  const c = findCounterexample(SHOP, solution, answer);
  assert.ok(c, 'un contre-exemple est attendu');
  return c;
}

/** Deux écritures d'une même requête : aucune base plausible ne doit les séparer. */
function equivalent(solution: string, answer: string) {
  assert.ok(passes(solution, answer), 'la requête doit d’abord passer la correction sur le jeu de données');
  const c = findCounterexample(SHOP, solution, answer);
  assert.equal(c, null, c ? `faux contre-exemple (${c.kind}) : ${JSON.stringify(c.tables.map((t) => t.rows))}` : '');
}

const AMIENS = "SELECT nom FROM clients WHERE ville = 'Amiens' ORDER BY nom";

test('tri sur la mauvaise colonne : deux lignes suffisent à le montrer', () => {
  const c = caught(AMIENS, "SELECT nom FROM clients WHERE ville = 'Amiens' ORDER BY id");
  assert.equal(c.kind, 'values');
  assert.equal(c.severity, 'error');
  assert.equal(c.rows, 2);
  assert.notDeepEqual(c.obtained.rows, c.expected.rows);
  assert.deepEqual([...c.obtained.rows].sort(), [...c.expected.rows].sort()); // mêmes lignes, autre ordre
  assert.ok(c.tables.some((t) => t.changed.flat().some(Boolean)), 'les valeurs échangées sont signalées');
  // Rejouée par la correction ordinaire, la base réduite fait bien échouer la requête.
  const replay = judge(c.setupSql, AMIENS, "SELECT nom FROM clients WHERE ville = 'Amiens' ORDER BY id");
  assert.ok(!('error' in replay) && !replay.passed);
});

test('ORDER BY oublié : mêmes données, lues dans l’autre sens', () => {
  const c = caught(AMIENS, "SELECT nom FROM clients WHERE ville = 'Amiens'");
  assert.equal(c.kind, 'order');
  assert.equal(c.explainable, false);
  assert.equal(c.rows, 2);
  assert.deepEqual(c.obtained.rows, [...c.expected.rows].reverse());
  assert.ok(c.tables.every((t) => !t.changed.flat().some(Boolean) && !t.added.some(Boolean)), 'aucune valeur modifiée');
});

test('> à la place de >= : la constante de la requête sert de valeur limite', () => {
  const c = caught('SELECT id FROM commandes WHERE montant > 50', 'SELECT id FROM commandes WHERE montant >= 50');
  assert.equal(c.severity, 'error');
  const commandes = c.tables.find((t) => t.name === 'commandes')!;
  assert.ok(commandes.rows.some((r) => r[2] === '50'), 'une commande vaut exactement 50');
  assert.equal(commandes.rows.length, 2); // une commande à 50 €, une au-dessus (le résultat attendu n'est jamais vide)
  assert.ok(c.rows <= 4, 'les deux commandes et leurs clients');
});

test('DISTINCT oublié après une jointure', () => {
  const c = caught(
    'SELECT nom FROM clients WHERE id IN (SELECT client_id FROM commandes WHERE montant > 50) ORDER BY nom',
    'SELECT c.nom FROM clients c JOIN commandes o ON o.client_id = c.id WHERE o.montant > 50 ORDER BY c.nom',
  );
  assert.equal(c.severity, 'error');
  assert.ok(c.obtained.rows.length > c.expected.rows.length, 'le client apparaît en double');
  assert.ok(c.rows <= 4);
});

test('LIKE trop large', () => {
  const c = caught(AMIENS, "SELECT nom FROM clients WHERE ville LIKE 'A%' ORDER BY nom");
  assert.ok(c.obtained.rows.length > c.expected.rows.length);
  assert.ok(c.expected.rows.length >= 1, 'le résultat attendu n’est jamais vide');
});

test('filtre oublié qui ne changeait rien sur le jeu de données', () => {
  // Toutes les commandes de plus de 40 € sont passées en 2026 : la condition sur la date semble inutile.
  const c = caught(
    "SELECT id FROM commandes WHERE montant > 40 AND date_commande >= '2026-01-01'",
    'SELECT id FROM commandes WHERE montant > 40',
  );
  assert.equal(c.severity, 'error');
});

test('COUNT(colonne) à la place de COUNT(*) : avertissement, la colonne peut être vide', () => {
  const c = caught("SELECT COUNT(*) FROM clients WHERE id < 10", "SELECT COUNT(ville) FROM clients WHERE id < 10");
  assert.equal(c.kind, 'null');
  assert.equal(c.severity, 'warning'); // le jeu de données n'avait aucun NULL : ce n'est qu'une remarque
  assert.ok(c.tables[0].rows.some((r) => r.includes('NULL')));
});

test('NULL déjà présent dans les données : le contre-exemple est une erreur franche', () => {
  const setup = `${SHOP}\nINSERT INTO commandes VALUES (5, 4, NULL, '2026-03-05');`;
  const solution = 'SELECT client_id, COUNT(*) FROM commandes WHERE montant IS NOT NULL OR id = 5 GROUP BY client_id';
  // Sur ces données, compter les montants renseignés donne presque partout le même nombre… sauf pour David.
  const v = judge(setup, 'SELECT COUNT(*) FROM commandes WHERE client_id = 1', 'SELECT COUNT(montant) FROM commandes WHERE client_id = 1');
  assert.ok(!('error' in v) && v.passed);
  const c = findCounterexample(setup, 'SELECT COUNT(*) FROM commandes WHERE client_id = 1', 'SELECT COUNT(montant) FROM commandes WHERE client_id = 1');
  assert.ok(c);
  assert.equal(c.kind, 'null');
  assert.equal(c.severity, 'error');
  assert.ok(solution.length > 0);
});

test('écritures équivalentes : aucun faux contre-exemple', () => {
  const total = 'SELECT c.nom, SUM(o.montant) AS total FROM clients c JOIN commandes o ON o.client_id = c.id GROUP BY c.id, c.nom';
  equivalent(total, 'SELECT c.nom, SUM(o.montant) FROM clients c, commandes o WHERE o.client_id = c.id GROUP BY c.id, c.nom');
  equivalent(total, 'SELECT c.nom, SUM(o.montant) FROM commandes o INNER JOIN clients c ON c.id = o.client_id GROUP BY c.id');
  equivalent(
    'SELECT nom FROM clients WHERE id IN (SELECT client_id FROM commandes WHERE montant > 50) ORDER BY nom',
    'SELECT nom FROM clients c WHERE EXISTS (SELECT 1 FROM commandes o WHERE o.client_id = c.id AND o.montant > 50) ORDER BY nom',
  );
  equivalent(
    'SELECT nom FROM clients WHERE id IN (SELECT client_id FROM commandes WHERE montant > 50) ORDER BY nom',
    'SELECT DISTINCT c.nom FROM clients c JOIN commandes o ON o.client_id = c.id WHERE o.montant > 50 ORDER BY c.nom',
  );
  equivalent("SELECT COUNT(*) FROM clients WHERE ville = 'Amiens'", "SELECT COUNT(id) FROM clients WHERE ville = 'Amiens'");
  equivalent("SELECT COUNT(*) FROM clients WHERE ville = 'Amiens'", "SELECT COUNT(ville) FROM clients WHERE ville = 'Amiens'");
  equivalent(AMIENS, "SELECT nom FROM clients WHERE ville IN ('Amiens') ORDER BY nom ASC");
  equivalent('SELECT ville, COUNT(*) AS nb FROM clients GROUP BY ville', 'SELECT ville, COUNT(id) FROM clients GROUP BY ville');
  equivalent(
    'SELECT c.nom, COUNT(o.id) AS nb FROM clients c LEFT JOIN commandes o ON o.client_id = c.id GROUP BY c.id, c.nom ORDER BY c.nom',
    'SELECT c.nom, (SELECT COUNT(*) FROM commandes o WHERE o.client_id = c.id) FROM clients c ORDER BY c.nom',
  );
  equivalent(
    'SELECT c.ville, SUM(o.montant) AS total FROM clients c JOIN commandes o ON o.client_id = c.id GROUP BY c.ville HAVING SUM(o.montant) > 50 ORDER BY total DESC',
    'SELECT ville, total FROM (SELECT c.ville AS ville, SUM(o.montant) AS total FROM clients c JOIN commandes o ON o.client_id = c.id GROUP BY c.ville) WHERE total > 50 ORDER BY total DESC',
  );
});

test('pas d’homonymes fabriqués : regrouper par nom reste accepté', () => {
  // Deux clients du même nom sépareraient ces requêtes, mais les noms du jeu de données sont tous différents.
  equivalent(
    'SELECT c.nom, SUM(o.montant) AS total FROM clients c JOIN commandes o ON o.client_id = c.id GROUP BY c.id, c.nom',
    'SELECT c.nom, SUM(o.montant) FROM clients c JOIN commandes o ON o.client_id = c.id GROUP BY c.nom',
  );
});

test('ex æquo dans le tri de la référence : l’ordre entre eux n’est pas une erreur', () => {
  equivalent('SELECT nom, ville FROM clients ORDER BY ville', 'SELECT nom, ville FROM clients ORDER BY ville, id');
  equivalent('SELECT nom FROM clients ORDER BY nom LIMIT 2', 'SELECT nom FROM clients ORDER BY nom ASC LIMIT 2');
  // Le plus gros montant : un ex æquo rendrait la réponse ambiguë, le chasseur ne s'en sert pas.
  equivalent('SELECT id FROM commandes ORDER BY montant DESC LIMIT 1', 'SELECT id FROM commandes WHERE montant = (SELECT MAX(montant) FROM commandes)');
});

test('clé étrangère devinée : jamais de commande sans client', () => {
  // Une commande orpheline séparerait ces deux requêtes ; la base reste cohérente, donc rien n'est signalé.
  equivalent('SELECT o.id FROM commandes o JOIN clients c ON c.id = o.client_id', 'SELECT id FROM commandes');
});

test('clés étrangères déclarées, table fille avant la table mère : le contre-exemple se rejoue', () => {
  const setup = `
CREATE TABLE livre (id INTEGER PRIMARY KEY, titre TEXT, annee INTEGER, auteur_id INTEGER REFERENCES auteur(id) DEFERRABLE INITIALLY DEFERRED);
CREATE TABLE auteur (id INTEGER PRIMARY KEY, nom TEXT);
BEGIN;
INSERT INTO livre VALUES (1,'Germinal',1885,2),(2,'Nana',1880,2),(3,'Notre-Dame de Paris',1831,1);
INSERT INTO auteur VALUES (1,'Hugo'),(2,'Zola'),(3,'Sand');
COMMIT;`;
  const solution = 'SELECT a.nom, l.titre FROM livre l JOIN auteur a ON a.id = l.auteur_id WHERE l.annee > 1850';
  const answer = 'SELECT a.nom, l.titre FROM livre l JOIN auteur a ON a.id = l.auteur_id WHERE l.annee >= 1850';
  const before = judge(setup, solution, answer);
  assert.ok(!('error' in before) && before.passed);
  const c = findCounterexample(setup, solution, answer);
  assert.ok(c);
  // La base réduite se recharge dans une base neuve, où SQLite vérifie les clés étrangères.
  const replay = judge(c.setupSql, solution, answer);
  assert.ok(!('error' in replay), 'error' in replay ? replay.error : '');
  assert.equal(replay.passed, false);
  const livres = c.tables.find((t) => t.name === 'livre')!;
  const auteurs = new Set(c.tables.find((t) => t.name === 'auteur')!.rows.map((r) => r[0]));
  assert.ok(livres.rows.every((r) => auteurs.has(r[3])), 'aucun livre sans auteur');
});

test('même requête, même contre-exemple', () => {
  const answer = "SELECT nom FROM clients WHERE ville = 'Amiens' ORDER BY id";
  assert.deepEqual(findCounterexample(SHOP, AMIENS, answer), findCounterexample(SHOP, AMIENS, answer));
});

test('jeux de données non gérés : pas de chasse, pas d’erreur', () => {
  const withTrigger = `${SHOP}\nCREATE TRIGGER t AFTER INSERT ON clients BEGIN DELETE FROM commandes; END;`;
  assert.equal(findCounterexample(withTrigger, AMIENS, "SELECT nom FROM clients WHERE ville = 'Amiens' ORDER BY id"), null);
  assert.equal(findCounterexample(SHOP, 'SELECT random()', 'SELECT random()'), null);
  assert.equal(findCounterexample(SHOP, AMIENS, 'SELECT nimporte FROM quoi'), null);
});

test('constantes lues dans les requêtes', () => {
  const s = seedsOf("SELECT * FROM t WHERE a > 50 AND v LIKE 'A%' AND d = '2026-03-01' AND t2.x = 'O''Neil'");
  assert.ok(['49', '50', '51'].every((n) => s.numbers.includes(n)));
  assert.ok(!s.numbers.includes('2'), 'le 2 de t2 n’est pas une constante');
  assert.ok(s.strings.includes("'A'") && s.strings.includes("'2026-02-28'") && s.strings.includes("'2026-03-02'"));
  assert.ok(s.strings.includes("'O''Neil'"), 'les apostrophes restent échappées');
});

test('réglage du défi et variable d’environnement', () => {
  const before = process.env.COUNTEREXAMPLE_MODE;
  delete process.env.COUNTEREXAMPLE_MODE;
  assert.equal(counterMode(null), 'strict');
  assert.equal(counterMode({ counterexample: 'warn' }), 'warn');
  assert.equal(counterMode({ counterexample: 'off' }), 'off');
  process.env.COUNTEREXAMPLE_MODE = 'warn';
  assert.equal(counterMode({}), 'warn');
  assert.equal(counterMode({ counterexample: 'off' }), 'off');
  process.env.COUNTEREXAMPLE_MODE = 'off';
  assert.equal(counterMode({ counterexample: 'strict' }), 'off');
  if (before === undefined) delete process.env.COUNTEREXAMPLE_MODE;
  else process.env.COUNTEREXAMPLE_MODE = before;
});
