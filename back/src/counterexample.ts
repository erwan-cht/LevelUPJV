// Chasseur de contre-exemples.
//
// La correction compare la requête de l'étudiant à la requête de référence sur UN jeu de données : une requête fausse peut
// donc passer « par chance » (un tri sur la mauvaise colonne qui tombe juste, un > à la place d'un >=, un DISTINCT oublié…).
// Savoir si deux requêtes SQL sont équivalentes est indécidable dans le cas général : on ne peut pas le prouver, mais on peut
// chercher une base où elles diffèrent. Ce module le fait en trois temps :
//   1. fabriquer des bases voisines du jeu de données (extraits, valeurs échangées, constantes lues dans les requêtes, NULL) ;
//   2. exécuter les deux requêtes sur chacune, jusqu'à trouver une différence ;
//   3. réduire la base trouvée (delta debugging) aux quelques lignes qui suffisent à montrer l'erreur.
//
// Règles d'équité : un contre-exemple n'a de valeur que si l'énoncé ne l'exclut pas. On ne fabrique donc que des bases
// « plausibles » :
//   - le schéma est respecté (clés primaires, UNIQUE, NOT NULL, CHECK : SQLite refuse la base sinon) ;
//   - les clés étrangères, déclarées ou devinées (commandes.client_id → clients.id), ne pointent jamais dans le vide ;
//   - une colonne de texte dont toutes les valeurs sont différentes (un nom, un libellé) le reste : on ne crée pas d'homonymes ;
//   - un NULL n'est placé que là où la colonne l'autorise, et il ne donne qu'un avertissement si le jeu de données n'en avait pas ;
//   - le résultat attendu doit être sans ambiguïté sur la base (pas d'ex æquo dans le tri) et ne pas être vide.
// Les bases sont essayées de la plus proche du jeu de données à la plus éloignée : extraits, puis valeurs, puis NULL.
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { cell, type Table } from './sql.js';
import { topLevelOrder, type TopOrder } from './sqlsteps.js';

export type CounterKind = 'order' | 'subset' | 'values' | 'null';

export interface CounterTable {
  name: string;
  columns: string[];
  rows: string[][];
  /** Cellules qui diffèrent du jeu de données d'origine. */
  changed: boolean[][];
  /** Lignes absentes du jeu de données d'origine. */
  added: boolean[];
  /** Nombre de lignes de cette table dans le jeu de données d'origine. */
  originalRows: number;
}

export interface Counterexample {
  /** « order » : mêmes lignes lues dans un autre ordre ; « subset » : extrait du jeu de données ; « values » : valeurs modifiées ; « null » : valeur absente. */
  kind: CounterKind;
  /** « error » : la requête est fausse sur une base que l'énoncé n'exclut pas ; « warning » : elle repose sur une hypothèse (pas de NULL). */
  severity: 'error' | 'warning';
  note: string;
  /** Base réduite (CREATE TABLE + INSERT), rejouable par la correction et par la visualisation. */
  setupSql: string;
  tables: CounterTable[];
  expected: Table;
  obtained: Table;
  /** Nombre de lignes de la base réduite, et de la base trouvée avant réduction. */
  rows: number;
  rowsBefore: number;
  /** Nombre de bases essayées avant de trouver. */
  tested: number;
  /** La visualisation pas à pas peut rejouer ce contre-exemple (faux pour « order » : la base est la même, seul l'ordre de lecture change). */
  explainable: boolean;
}

const MAX_TESTS = 600; // bases essayées pendant la recherche
const MAX_SHRINK = 500; // bases essayées pendant la réduction
const SEARCH_MS = 400; // la chasse occupe le serveur : elle s'arrête d'elle-même, même sur un gros jeu de données
const SHRINK_MS = 300;
const SLOW_MS = 40; // une requête déjà lente sur le jeu de données n'est pas rejouée des centaines de fois
const SHOWN_ROWS = 50;

// ───────────── Valeurs ─────────────

/** Valeur sous sa forme de littéral SQL, telle que la rend quote() : 12, 45.0, 'Amiens', NULL. */
type Lit = string;
const NULL: Lit = 'NULL';
const isText = (l: Lit) => l.startsWith("'");
const isNumber = (l: Lit) => /^-?\.?\d/.test(l);
const textLit = (s: string): Lit => `'${s.replace(/'/g, "''")}'`;
const show = (l: Lit): string => (l === NULL ? 'NULL' : isText(l) ? l.slice(1, -1).replace(/''/g, "'") : isNumber(l) ? cell(Number(l)) : l);

const qi = (s: string) => `"${s.replace(/"/g, '""')}"`;
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

interface Row {
  lits: Lit[];
  /** Indice de la ligne dans le jeu de données d'origine ; `null` : ligne ajoutée. */
  origin: number | null;
  /** Colonnes dont la valeur n'est plus celle d'origine. */
  changed: number[];
}
/** Contenu d'une base : les lignes de chaque table, dans l'ordre des tables du schéma. */
type State = Row[][];

interface Column {
  name: string;
  pk: boolean;
  notNull: boolean;
  unique: boolean;
  /** Clé étrangère (déclarée ou devinée) : table et colonne référencées. */
  fk: { table: number; column: number } | null;
  numeric: boolean;
  text: boolean;
  /** La colonne peut contenir deux fois la même valeur. */
  repeatable: boolean;
  /** Un NULL y est plausible. */
  canNull: boolean;
  hadNull: boolean;
  /** Valeurs distinctes (hors NULL) du jeu de données. */
  domain: Lit[];
  /** Le nom de la colonne apparaît dans l'une des deux requêtes. */
  mentioned: boolean;
}

interface TableInfo {
  name: string;
  columns: Column[];
  /** La table apparaît dans l'une des deux requêtes. */
  relevant: boolean;
  /** Indice de la clé primaire entière (rowid), ou -1. */
  intPk: number;
  /** On sait y ajouter une ligne sans créer de doublon interdit. */
  insertable: boolean;
}

class Unsupported extends Error {}

interface Result {
  columns: string[];
  rows: string[][];
}
const keyOf = (r: string[]) => JSON.stringify(r);
const sameOrdered = (a: Result, b: Result) =>
  a.columns.length === b.columns.length && a.rows.length === b.rows.length && a.rows.every((r, i) => keyOf(r) === keyOf(b.rows[i]));
const sameMulti = (a: Result, b: Result) =>
  a.columns.length === b.columns.length && a.rows.length === b.rows.length && a.rows.map(keyOf).sort().join('|') === b.rows.map(keyOf).sort().join('|');

// ───────────── Le laboratoire : une base SQLite que l'on recharge à volonté ─────────────

class Lab {
  private readonly db = new DatabaseSync(':memory:');
  readonly tables: TableInfo[] = [];
  readonly base: State = [];
  /** Schéma seul (tables, vues, index uniques), pour reconstruire la base du contre-exemple. */
  private schemaSql = '';
  private loaded = false;
  readonly order: TopOrder | null;
  readonly hasLimit: boolean;

  constructor(setupSql: string, solution: string, answer: string) {
    this.db.exec(setupSql);
    this.db.exec('PRAGMA foreign_keys = OFF'); // l'intégrité référentielle est tenue par close(), dans n'importe quel ordre d'insertion
    this.order = topLevelOrder(solution);
    this.hasLimit = this.order ? this.order.limit : /\blimit\b/i.test(solution);

    const master = this.db.prepare("SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY rowid").all() as { type: string; name: string; sql: string | null }[];
    const ddl: string[] = [];
    for (const m of master) {
      if (m.type === 'trigger') throw new Unsupported('déclencheurs');
      if (m.type === 'table' && /\bvirtual\s+table\b/i.test(m.sql ?? '')) throw new Unsupported('table virtuelle');
      if (m.type === 'index' && m.sql) {
        // Un index non unique ne change pas le sens des requêtes, mais il peut servir au tri : on le retire pour que la
        // détection des ex æquo (orderIsTotal) ne dépende que des données.
        if (/^\s*create\s+unique\b/i.test(m.sql)) ddl.push(m.sql);
        else this.db.exec(`DROP INDEX ${qi(m.name)}`);
      } else if (m.sql) ddl.push(m.sql);
    }
    this.schemaSql = ddl.map((s) => `${s};`).join('\n');

    const words = new Set(`${solution} ${answer}`.toLowerCase().match(/[a-z_][a-z0-9_]*/g) ?? []);
    const names = master.filter((m) => m.type === 'table').map((m) => m.name);
    if (!names.length) throw new Unsupported('aucune table');

    for (const name of names) {
      const info = this.db.prepare(`PRAGMA table_xinfo(${qi(name)})`).all() as { name: string; type: string; notnull: number; pk: number; hidden: number }[];
      if (!info.length || info.some((c) => c.hidden !== 0)) throw new Unsupported('colonnes calculées');
      const pks = info.filter((c) => c.pk > 0);
      const unique = new Set<string>(pks.length === 1 ? [pks[0].name] : []);
      for (const idx of this.db.prepare(`PRAGMA index_list(${qi(name)})`).all() as { name: string; unique: number }[]) {
        if (!idx.unique) continue;
        const cols = this.db.prepare(`PRAGMA index_info(${qi(idx.name)})`).all() as { name: string | null }[];
        if (cols.length === 1 && cols[0].name) unique.add(cols[0].name);
      }
      const read = this.db.prepare(`SELECT ${info.map((c) => `quote(${qi(c.name)})`).join(', ')} FROM ${qi(name)}`);
      read.setReturnArrays(true);
      const rows = (read.all() as unknown as Lit[][]).map((lits, i): Row => ({ lits, origin: i, changed: [] }));
      this.base.push(rows);

      const columns = info.map((c, ci): Column => {
        const values = rows.map((r) => r.lits[ci]);
        const filled = values.filter((v) => v !== NULL);
        const domain = [...new Set(filled)];
        const text = filled.length > 0 && filled.every(isText);
        const dateLike = text && filled.every((v) => /^'\d{4}-\d{2}-\d{2}/.test(v));
        const pk = c.pk > 0;
        const isUnique = unique.has(c.name);
        // Texte aux valeurs toutes différentes : un identifiant de fait (nom, libellé…), on ne crée pas d'homonymes.
        const label = text && !dateLike && filled.length >= 2 && domain.length === filled.length;
        return {
          name: c.name,
          pk,
          notNull: pk || c.notnull === 1,
          unique: isUnique,
          fk: null,
          numeric: filled.length > 0 && filled.every(isNumber),
          text,
          repeatable: !pk && !isUnique && !label,
          canNull: false, // fixé plus bas, une fois les clés étrangères connues
          hadNull: filled.length < values.length,
          domain,
          mentioned: words.has(c.name.toLowerCase()),
        };
      });
      const intPk = pks.length === 1 && /int/i.test(pks[0].type) ? info.findIndex((c) => c.name === pks[0].name) : -1;
      this.tables.push({ name, columns, relevant: words.has(name.toLowerCase()), intPk, insertable: false });
    }
    if (!this.tables.some((t) => t.relevant)) for (const t of this.tables) t.relevant = true; // requête sur une vue : tout peut compter

    this.findForeignKeys();
    for (const t of this.tables) {
      for (const c of t.columns) c.canNull = !c.pk && !c.notNull && (c.hadNull || (c.fk === null && (c.repeatable || !c.text)));
      const pkCount = t.columns.filter((c) => c.pk).length;
      t.insertable = t.relevant && (t.intPk >= 0 || pkCount === 0) && t.columns.every((c, ci) => ci === t.intPk || c.repeatable);
    }
  }

  /** Clés étrangères : celles du schéma, puis celles que les noms et les données laissent deviner. */
  private findForeignKeys() {
    const index = new Map(this.tables.map((t, i) => [t.name.toLowerCase(), i]));
    const singlePk = (t: TableInfo) => {
      const pks = t.columns.map((c, i) => (c.pk ? i : -1)).filter((i) => i >= 0);
      return pks.length === 1 ? pks[0] : -1;
    };

    this.tables.forEach((t) => {
      const list = this.db.prepare(`PRAGMA foreign_key_list(${qi(t.name)})`).all() as { id: number; table: string; from: string; to: string | null }[];
      for (const fk of list) {
        if (list.filter((x) => x.id === fk.id).length !== 1) continue; // clé composée : non suivie
        const parent = index.get(fk.table.toLowerCase());
        const col = t.columns.find((c) => c.name.toLowerCase() === fk.from.toLowerCase());
        if (parent === undefined || !col) continue;
        const target = fk.to ? this.tables[parent].columns.findIndex((c) => c.name.toLowerCase() === fk.to!.toLowerCase()) : singlePk(this.tables[parent]);
        if (target >= 0) col.fk = { table: parent, column: target };
      }
    });

    const stem = (table: string) => norm(table).replace(/[sx]$/, '');
    this.tables.forEach((t, ti) => {
      const ownPk = singlePk(t);
      t.columns.forEach((c, ci) => {
        if (c.fk || ci === ownPk || !c.domain.length) return;
        const idLike = /^id|id$/.test(norm(c.name));
        const named: number[] = [];
        const loose: number[] = [];
        this.tables.forEach((parent, pi) => {
          const p = singlePk(parent);
          if (p < 0 || !this.base[pi].length) return;
          const keys = new Set(this.base[pi].map((r) => r.lits[p]));
          if (!c.domain.every((v) => keys.has(v))) return;
          const pName = norm(parent.columns[p].name);
          const byName = (norm(c.name) === pName && pName !== 'id') || (pi !== ti && stem(parent.name).length >= 3 && norm(c.name).includes(stem(parent.name)));
          if (byName) named.push(pi);
          else if (idLike) loose.push(pi);
        });
        const parent = named[0] ?? (loose.length === 1 ? loose[0] : undefined);
        if (parent !== undefined) c.fk = { table: parent, column: singlePk(this.tables[parent]) };
      });
    });
  }

  /** Retire les lignes dont la clé étrangère ne désigne plus aucune ligne (en cascade). */
  close(state: State): State {
    let cur = state;
    for (let again = true; again; ) {
      again = false;
      this.tables.forEach((t, ti) =>
        t.columns.forEach((c, ci) => {
          if (!c.fk) return;
          const keys = new Set(cur[c.fk.table].map((r) => r.lits[c.fk!.column]));
          const kept = cur[ti].filter((r) => r.lits[ci] === NULL || keys.has(r.lits[ci]));
          if (kept.length !== cur[ti].length) {
            cur = cur.map((rows, i) => (i === ti ? kept : rows));
            again = true;
          }
        }),
      );
    }
    return cur;
  }

  /** Pas d'homonymes dans une colonne de libellés (SQLite ne le vérifie pas : ce n'est pas une contrainte du schéma). */
  plausible(state: State): boolean {
    return this.tables.every((t, ti) =>
      t.columns.every((c, ci) => {
        if (c.repeatable || c.pk || c.unique) return true;
        const filled = state[ti].map((r) => r.lits[ci]).filter((v) => v !== NULL);
        return new Set(filled).size === filled.length;
      }),
    );
  }

  /** Remplace le contenu de la base ; faux si le schéma refuse ces données. À faire suivre de release(). */
  load(state: State): boolean {
    let sql = '';
    state.forEach((rows, ti) => {
      const name = qi(this.tables[ti].name);
      sql += `DELETE FROM ${name};`;
      for (let i = 0; i < rows.length; i += 200) {
        sql += `INSERT INTO ${name} VALUES ${rows.slice(i, i + 200).map((r) => `(${r.lits.join(',')})`).join(',')};`;
      }
    });
    this.db.exec('BEGIN');
    this.loaded = true;
    try {
      this.db.exec(sql);
      this.db.exec('PRAGMA query_only = ON'); // les requêtes testées ne peuvent rien écrire
      return true;
    } catch {
      this.release();
      return false;
    }
  }

  release() {
    if (!this.loaded) return;
    this.db.exec('PRAGMA query_only = OFF');
    this.db.exec('PRAGMA reverse_unordered_selects = OFF');
    this.db.exec('ROLLBACK');
    this.loaded = false;
  }

  /** Fait lire les tables à l'envers aux requêtes sans ORDER BY : l'ordre qu'elles renvoient n'était pas garanti. */
  reverseScans(on: boolean) {
    this.db.exec(`PRAGMA reverse_unordered_selects = ${on ? 'ON' : 'OFF'}`);
  }

  all(sql: string): Result | null {
    try {
      const stmt = this.db.prepare(sql);
      stmt.setReturnArrays(true);
      const columns = stmt.columns().map((c) => c.name);
      return { columns, rows: (stmt.all() as unknown as unknown[][]).map((r) => r.map(cell)) };
    } catch {
      return null;
    }
  }

  /**
   * Le tri de la requête de référence départage-t-il toutes les lignes sur la base chargée ? On trie dans les deux sens :
   * sans ex æquo, l'un est l'exact miroir de l'autre ; avec, les ex æquo gardent leur ordre de lecture et le miroir casse.
   */
  orderIsTotal(): boolean {
    const o = this.order;
    if (!o || !o.terms.length) return false;
    const sorted = (flip: boolean) => this.all(`${o.head} ORDER BY ${o.terms.map((t) => `${t.expr} ${t.desc !== flip ? 'DESC' : 'ASC'}`).join(', ')}`);
    const a = sorted(false);
    const b = sorted(true);
    return Boolean(a && b && a.rows.length === b.rows.length && a.rows.every((r, i) => keyOf(r) === keyOf(b.rows[b.rows.length - 1 - i])));
  }

  /**
   * Script SQL de la base (schéma + lignes), pour la rejouer ailleurs. Les clés étrangères n'y sont pas vérifiées par
   * SQLite (node:sqlite les active d'office, et une table fille peut précéder sa table mère) : close() a déjà garanti
   * qu'aucune ne pointe dans le vide.
   */
  dump(state: State): string {
    const inserts = state.flatMap((rows, ti) => (rows.length ? [`INSERT INTO ${qi(this.tables[ti].name)} VALUES ${rows.map((r) => `(${r.lits.join(', ')})`).join(', ')};`] : []));
    return ['PRAGMA foreign_keys = OFF;', this.schemaSql, ...inserts].join('\n');
  }

  dispose() {
    try {
      this.release();
      this.db.close();
    } catch {
      /* base déjà fermée */
    }
  }
}

// ───────────── Fabrication des bases voisines ─────────────

type Rng = () => number;

function rngOf(seed: string): Rng {
  let a = createHash('sha1').update(seed).digest().readUInt32LE(0);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(list: T[], rng: Rng): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Change des cellules d'une table, en tenant à jour la liste des colonnes modifiées de chaque ligne. */
function setCells(lab: Lab, state: State, ti: number, edits: [row: number, column: number, lit: Lit][]): State {
  const rows = [...state[ti]];
  for (const [ri, ci, lit] of edits) {
    const r = rows[ri];
    const lits = [...r.lits];
    lits[ci] = lit;
    const original = r.origin === null ? null : lab.base[ti][r.origin].lits[ci];
    const changed = r.origin === null ? [] : original === lit ? r.changed.filter((c) => c !== ci) : [...new Set([...r.changed, ci])];
    rows[ri] = { lits, origin: r.origin, changed };
  }
  return state.map((x, i) => (i === ti ? rows : x));
}

interface Seeds {
  numbers: Lit[];
  strings: Lit[];
}

/**
 * Constantes écrites dans les requêtes : ce sont les valeurs où deux requêtes voisines se séparent (« > 50 » et « >= 50 »
 * ne diffèrent que sur une ligne qui vaut exactement 50). On ajoute les voisines immédiates des nombres et des dates.
 */
export function seedsOf(...queries: string[]): Seeds {
  const numbers = new Set<Lit>();
  const strings = new Set<Lit>();
  for (const sql of queries) {
    const rest = sql.replace(/'((?:[^']|'')*)'/g, (_m, inner: string) => {
      const text = inner.replace(/''/g, "'").replace(/[\u0000-\u001f]/g, '');
      if (!text || text.length > 60) return ' ';
      if (/[%_]/.test(text)) {
        // Motif de LIKE : la valeur la plus courte qui le satisfait, et une plus longue.
        const core = text.replace(/[%_]/g, '');
        if (core) strings.add(textLit(core));
        strings.add(textLit(text.replace(/%/g, 'xy').replace(/_/g, 'x')));
      } else {
        strings.add(textLit(text));
        const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
        if (d) {
          for (const delta of [-1, 1]) {
            const day = new Date(Date.UTC(Number(d[1]), Number(d[2]) - 1, Number(d[3]) + delta));
            if (!Number.isNaN(day.getTime())) strings.add(textLit(day.toISOString().slice(0, 10)));
          }
        }
      }
      return ' ';
    });
    for (const m of rest.matchAll(/(?<![\w.])\d+(?:\.\d+)?(?![\w.])/g)) {
      const v = Number(m[0]);
      if (!Number.isFinite(v) || Math.abs(v) > 1e9) continue;
      for (const x of [v, v + 1, v - 1]) numbers.add(String(Math.round(x * 1e6) / 1e6));
    }
  }
  return { numbers: [...numbers].slice(0, 15), strings: [...strings].slice(0, 15) };
}

/** Les bases à essayer, de la plus proche du jeu de données à la plus éloignée. */
function* candidates(lab: Lab, rng: Rng, seeds: Seeds): Generator<State> {
  const base = lab.base;
  const T = lab.tables;
  const relevant = T.map((_, i) => i).filter((i) => T[i].relevant && base[i].length > 0);
  if (!relevant.length) return;
  const pick = <X>(list: X[]): X => list[Math.floor(rng() * list.length)];
  const subset = (p: number): State => base.map((rows, i) => (T[i].relevant ? rows.filter(() => rng() < p) : rows));

  // 1. Extraits du jeu de données : une ligne en moins, puis des tirages de plus en plus petits.
  for (const ti of relevant) {
    for (const ri of shuffled(base[ti].map((_, i) => i), rng).slice(0, 30)) {
      yield lab.close(base.map((rows, i) => (i === ti ? rows.filter((_, k) => k !== ri) : rows)));
    }
  }
  for (const p of [0.75, 0.5, 0.3]) for (let k = 0; k < 20; k++) yield lab.close(subset(p));

  // 2. Valeurs. Les colonnes citées dans les requêtes sont essayées trois fois plus souvent.
  const sites: [number, number][] = [];
  const distinctSites: [number, number][] = [];
  for (const ti of relevant) {
    T[ti].columns.forEach((c, ci) => {
      if (c.pk) return;
      distinctSites.push([ti, ci]);
      for (let k = 0; k < (c.mentioned ? 3 : 1); k++) sites.push([ti, ci]);
    });
  }
  distinctSites.sort((a, b) => Number(T[b[0]].columns[b[1]].mentioned) - Number(T[a[0]].columns[a[1]].mentioned));
  const poolOf = (c: Column) => (c.fk ? [] : c.numeric ? seeds.numbers : c.text ? seeds.strings : []);
  const rowIn = (s: State, ti: number) => Math.floor(rng() * s[ti].length);

  /** Échange deux valeurs d'une colonne : la base contient exactement les mêmes valeurs, rangées autrement. */
  const swap = (s: State): State | null => {
    if (!sites.length) return null;
    const [ti, ci] = pick(sites);
    if (s[ti].length < 2) return null;
    const a = rowIn(s, ti);
    let b = rowIn(s, ti);
    for (let k = 0; k < 4 && s[ti][a].lits[ci] === s[ti][b].lits[ci]; k++) b = rowIn(s, ti);
    if (s[ti][a].lits[ci] === s[ti][b].lits[ci]) return null;
    return setCells(lab, s, ti, [[a, ci, s[ti][b].lits[ci]], [b, ci, s[ti][a].lits[ci]]]);
  };
  /** Donne à une cellule une valeur déjà présente dans sa colonne (un deuxième client à Amiens, une deuxième commande du même client). */
  const copy = (s: State): State | null => {
    if (!sites.length) return null;
    const [ti, ci] = pick(sites);
    const c = T[ti].columns[ci];
    if (!c.repeatable || c.domain.length < 2 || !s[ti].length) return null;
    const ri = rowIn(s, ti);
    const lit = pick(c.domain);
    return lit === s[ti][ri].lits[ci] ? null : setCells(lab, s, ti, [[ri, ci, lit]]);
  };
  /** Donne à une cellule une constante lue dans les requêtes. */
  const seedAt = (s: State, ti: number, ci: number, lit: Lit): State | null => {
    const c = T[ti].columns[ci];
    if (!s[ti].length || (!c.repeatable && s[ti].some((r) => r.lits[ci] === lit))) return null;
    const ri = rowIn(s, ti);
    return lit === s[ti][ri].lits[ci] ? null : setCells(lab, s, ti, [[ri, ci, lit]]);
  };
  const seed = (s: State): State | null => {
    if (!sites.length) return null;
    const [ti, ci] = pick(sites);
    const pool = poolOf(T[ti].columns[ci]);
    return pool.length ? seedAt(s, ti, ci, pick(pool)) : null;
  };
  /** Ajoute une ligne : copie d'une ligne du jeu de données, avec une nouvelle clé et une ou deux valeurs changées. */
  const insertable = relevant.filter((ti) => T[ti].insertable);
  const insert = (s: State): State | null => {
    if (!insertable.length) return null;
    const ti = pick(insertable);
    const t = T[ti];
    const lits = [...pick(base[ti]).lits];
    if (t.intPk >= 0) {
      const ids = [...base[ti], ...s[ti]].map((r) => Number(r.lits[t.intPk])).filter(Number.isFinite);
      lits[t.intPk] = String(Math.max(0, ...ids) + 1);
    }
    const others = t.columns.map((_, i) => i).filter((i) => i !== t.intPk);
    for (let k = 0; others.length && k < 1 + Math.floor(rng() * 2); k++) {
      const ci = pick(others);
      const pool = [...t.columns[ci].domain, ...poolOf(t.columns[ci])];
      if (pool.length) lits[ci] = pick(pool);
    }
    return s.map((rows, i) => (i === ti ? [...rows, { lits, origin: null, changed: [] }] : rows));
  };
  /** Vide une cellule, là où un NULL est plausible. */
  const nullSites = distinctSites.filter(([ti, ci]) => T[ti].columns[ci].canNull);
  const nullAt = (s: State, ti: number, ci: number): State | null => {
    if (!s[ti].length) return null;
    const ri = rowIn(s, ti);
    return s[ti][ri].lits[ci] === NULL ? null : setCells(lab, s, ti, [[ri, ci, NULL]]);
  };

  const emit = function* (s: State | null): Generator<State> {
    if (s) yield lab.close(s);
  };
  for (let k = 0; k < 60; k++) yield* emit(swap(base));
  for (const [ti, ci] of distinctSites) {
    for (const lit of poolOf(T[ti].columns[ci])) for (let k = 0; k < 2; k++) yield* emit(seedAt(base, ti, ci, lit));
  }
  for (let k = 0; k < 50; k++) yield* emit(copy(base));
  for (let k = 0; k < 40; k++) yield* emit(insert(base));
  const ops = [swap, copy, seed, insert];
  for (let k = 0; k < 100; k++) {
    let s: State | null = rng() < 0.5 ? base : subset(0.6);
    for (let n = 2 + Math.floor(rng() * 2); s && n > 0; n--) s = pick(ops)(s) ?? s;
    yield* emit(s);
  }

  // 3. Valeurs absentes.
  for (const [ti, ci] of nullSites) for (let k = 0; k < Math.min(3, base[ti].length); k++) yield* emit(nullAt(base, ti, ci));
  for (let k = 0; nullSites.length && k < 40; k++) {
    const [ti, ci] = pick(nullSites);
    const s = nullAt(base, ti, ci);
    yield* emit(s && (pick([swap, copy, seed])(s) ?? s));
  }
}

// ───────────── Réduction (delta debugging) ─────────────

/**
 * Réduit une base où les deux requêtes diffèrent : on retire des paquets de lignes de plus en plus petits tant que la
 * différence subsiste (algorithme ddmin de Zeller), puis on rend aux cellules modifiées leur valeur d'origine quand c'est
 * possible. Le résultat est minimal au sens où retirer n'importe quelle ligne ferait disparaître la différence.
 */
function shrink(lab: Lab, start: State, stillFails: (s: State) => boolean, deadline: number): State {
  let tests = 0;
  const ok = (s: State) => tests++ < MAX_SHRINK && Date.now() < deadline && stillFails(s);
  type Unit = [table: number, row: Row];
  const unitsOf = (s: State): Unit[] => s.flatMap((rows, ti) => rows.map((r): Unit => [ti, r]));
  const build = (units: Unit[]): State => lab.close(lab.tables.map((_, ti) => units.filter((u) => u[0] === ti).map((u) => u[1])));
  let cur = start;

  const removeRows = () => {
    let units = unitsOf(cur);
    let parts = 2;
    while (units.length >= 2 && tests < MAX_SHRINK && Date.now() < deadline) {
      const size = Math.ceil(units.length / parts);
      let reduced = false;
      for (let i = 0; i < units.length; i += size) {
        const candidate = build([...units.slice(0, i), ...units.slice(i + size)]);
        if (ok(candidate)) {
          cur = candidate;
          units = unitsOf(cur);
          parts = Math.max(parts - 1, 2);
          reduced = true;
          break;
        }
      }
      if (!reduced) {
        if (size === 1) break; // chaque ligne a été essayée seule : plus rien à retirer
        parts = Math.min(units.length, parts * 2);
      }
    }
  };

  removeRows();
  let restored = false;
  for (let ti = 0; ti < cur.length; ti++) {
    for (let ri = 0; ri < cur[ti].length; ri++) {
      for (const ci of [...cur[ti][ri].changed]) {
        const row = cur[ti][ri];
        if (row.origin === null) break;
        const candidate = setCells(lab, cur, ti, [[ri, ci, lab.base[ti][row.origin].lits[ci]]]);
        if (ok(candidate)) {
          cur = candidate;
          restored = true;
        }
      }
    }
  }
  if (restored) removeRows();
  return cur;
}

// ───────────── Recherche ─────────────

const clean = (sql: string) => sql.trim().replace(/;+\s*$/, '');
/** Requêtes dont le résultat change d'une exécution à l'autre : rien à comparer. */
const VOLATILE = /\b(random|randomblob|changes|last_insert_rowid)\s*\(|\bcurrent_(date|time|timestamp)\b|'now'/i;
const countRows = (s: State) => s.reduce((n, rows) => n + rows.length, 0);
const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

/**
 * Cherche une base, conforme au schéma du défi, sur laquelle la requête de l'étudiant et la requête de référence ne donnent
 * pas le même résultat. À appeler pour une requête qui passe la correction ; `null` : rien trouvé (ce n'est pas une preuve).
 */
export function findCounterexample(setupSql: string, solutionSql: string, answer: string, orderMatters?: boolean): Counterexample | null {
  const solution = clean(solutionSql);
  const mine = clean(answer);
  if (!solution || !mine || VOLATILE.test(solution) || VOLATILE.test(mine)) return null;
  const ordered = orderMatters ?? /order\s+by/i.test(solutionSql);

  let lab: Lab;
  try {
    lab = new Lab(setupSql, solution, mine);
  } catch {
    return null; // jeu de données que l'on ne sait pas recharger (déclencheurs, colonnes calculées…) : pas de chasse
  }
  try {
    // Garde-fou : rechargé par nos soins, le jeu de données doit redonner le verdict de la correction, et vite.
    const t0 = performance.now();
    if (!lab.load(lab.base)) return null;
    const ref0 = lab.all(solution);
    const mine0 = lab.all(mine);
    lab.release();
    if (!ref0 || !mine0 || !(ordered ? sameOrdered(ref0, mine0) : sameMulti(ref0, mine0))) return null;
    if (performance.now() - t0 > SLOW_MS) return null;

    /** Les deux requêtes diffèrent-elles sur cette base, sans que la référence soit ambiguë ? */
    const differs = (state: State): { ref: Result; mine: Result } | null => {
      if (!lab.plausible(state) || !lab.load(state)) return null;
      try {
        const ref = lab.all(solution);
        if (!ref || !ref.rows.length || ref.rows.every((r) => r.every((v) => v === 'NULL'))) return null; // résultat attendu vide : rien à montrer
        const got = lab.all(mine);
        if (!got) return null;
        const multi = sameMulti(ref, got);
        if (ordered ? sameOrdered(ref, got) : multi) return null;
        if (lab.hasLimit && !lab.orderIsTotal()) return null; // ex æquo à la limite : plusieurs résultats sont justes
        if (ordered && multi && !lab.orderIsTotal()) return null; // seul l'ordre diffère, entre des ex æquo
        return { ref, mine: got };
      } finally {
        lab.release();
      }
    };

    /** Même base, lue dans l'autre sens : la référence (triée) ne bouge pas, une requête sans ORDER BY change d'ordre. */
    const disordered = (state: State): { ref: Result; mine: Result } | null => {
      if (!lab.load(state)) return null;
      try {
        const ref = lab.all(solution);
        if (!ref || ref.rows.length < 2 || !lab.orderIsTotal()) return null;
        lab.reverseScans(true);
        const again = lab.all(solution);
        const got = lab.all(mine);
        if (!again || !got || !sameOrdered(ref, again)) return null;
        return sameMulti(ref, got) && !sameOrdered(ref, got) ? { ref, mine: got } : null;
      } finally {
        lab.release();
      }
    };

    const searchUntil = Date.now() + SEARCH_MS;
    let tested = 0;
    let found: State | null = null;
    let test = differs;
    if (ordered) {
      tested++;
      if (disordered(lab.base)) {
        found = lab.base;
        test = disordered;
      }
    }
    if (!found) {
      const rng = rngOf(`${setupSql}\u0000${solution}\u0000${mine}`);
      for (const state of candidates(lab, rng, seedsOf(solution, mine))) {
        if (tested >= MAX_TESTS || Date.now() > searchUntil) break;
        tested++;
        if (differs(state)) {
          found = state;
          break;
        }
      }
    }
    if (!found) return null;

    const small = shrink(lab, found, (s) => test(s) !== null, Date.now() + SHRINK_MS);
    const out = test(small);
    if (!out) return null;

    // Nature du contre-exemple, d'après ce qui reste modifié une fois la base réduite.
    const T = lab.tables;
    const edits = small.flatMap((rows, ti) => rows.flatMap((r) => r.changed.map((ci) => ({ column: T[ti].columns[ci], lit: r.lits[ci] }))));
    const emptied = edits.filter((e) => e.lit === NULL);
    const kind: CounterKind =
      test === disordered ? 'order' : emptied.length ? 'null' : edits.length || small.some((rows) => rows.some((r) => r.origin === null)) ? 'values' : 'subset';
    // Un NULL dans une colonne qui n'en avait aucun : la requête repose sur une hypothèse, ce n'est qu'un avertissement.
    const nullWasNew = emptied.some((e) => !e.column.hadNull);
    const rows = countRows(small);
    const total = countRows(lab.base);
    const note: Record<CounterKind, string> = {
      order: `Sans ORDER BY, le moteur peut renvoyer les lignes dans n’importe quel ordre. Sur ${plural(rows, 'ligne', 'lignes')} du jeu de données, il suffit qu’il les lise dans l’autre sens pour que ton résultat ne soit plus dans l’ordre demandé.`,
      subset: `Cette base ne contient que des lignes du jeu de données (${rows} sur ${total}) : rien n’a été modifié.`,
      values: 'Cette base a le même schéma que le jeu de données ; les valeurs surlignées ont été échangées ou ajoutées.',
      null: 'Dans cette base, une valeur est absente (NULL) : la colonne l’autorise.',
    };

    return {
      kind,
      severity: kind === 'null' && nullWasNew ? 'warning' : 'error',
      note: note[kind],
      setupSql: lab.dump(small),
      tables: T.map((t, ti) => ({
        name: t.name,
        columns: t.columns.map((c) => c.name),
        rows: small[ti].map((r) => r.lits.map(show)),
        changed: small[ti].map((r) => r.lits.map((_, ci) => r.changed.includes(ci))),
        added: small[ti].map((r) => r.origin === null),
        originalRows: lab.base[ti].length,
      })).filter((t, ti) => T[ti].relevant || t.rows.length > 0),
      expected: { columns: out.ref.columns, rows: out.ref.rows.slice(0, SHOWN_ROWS) },
      obtained: { columns: out.mine.columns, rows: out.mine.rows.slice(0, SHOWN_ROWS) },
      rows,
      rowsBefore: countRows(found),
      tested,
      explainable: kind !== 'order',
    };
  } catch {
    return null; // la chasse ne doit jamais faire échouer une correction
  } finally {
    lab.dispose();
  }
}

// ───────────── Accès avec mémoire ─────────────

const cache = new Map<string, Counterexample | null>();

/**
 * Comme findCounterexample, avec mémoire : la validation, la visualisation et le tuteur d'une même requête parlent de la
 * même base sans la recalculer (la recherche est de toute façon déterministe : même requête, même contre-exemple).
 */
export function hunt(setupSql: string, solutionSql: string, answer: string, orderMatters?: boolean): Counterexample | null {
  const key = createHash('sha1').update([setupSql, solutionSql, clean(answer), String(orderMatters)].join('\u0000')).digest('hex');
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const result = findCounterexample(setupSql, solutionSql, answer, orderMatters);
  cache.set(key, result);
  if (cache.size > 300) cache.delete(cache.keys().next().value!);
  return result;
}

/** Message d'une réponse refusée parce qu'elle ne passait que par chance. */
export const LUCKY_MESSAGE = 'Ton résultat est le bon sur ce jeu de données, mais ta requête n’est pas juste dans tous les cas : voici une base où elle se trompe.';

/** Ce que le navigateur reçoit d'un contre-exemple (le script SQL de la base reste côté serveur). */
export const counterView = ({ setupSql: _setupSql, ...shown }: Counterexample) => shown;

export type CounterMode = 'strict' | 'warn' | 'off';

/**
 * Réglage du défi (Challenge.settings.counterexample) : « strict » refuse la réponse quand un contre-exemple sûr existe,
 * « warn » l'accepte en le montrant, « off » ne cherche pas. COUNTEREXAMPLE_MODE (variable d'environnement) sert de plafond
 * pour tout le site, sans redéployer : « warn » ne refuse plus aucune réponse, « off » arrête la chasse.
 */
export function counterMode(settings: { counterexample?: unknown } | null | undefined): CounterMode {
  const wanted = settings?.counterexample;
  const mode: CounterMode = wanted === 'warn' || wanted === 'off' ? wanted : 'strict';
  const cap = (process.env.COUNTEREXAMPLE_MODE ?? '').toLowerCase();
  if (cap === 'off' || mode === 'off') return 'off';
  return cap === 'warn' ? 'warn' : mode;
}
