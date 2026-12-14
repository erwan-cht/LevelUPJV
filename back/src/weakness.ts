// Points faibles : notions travaillées par un étudiant, niveau de maîtrise de chacune, sans accès à la base ni au réseau.
//
// Une notion est soit une notion SQL lue dans la solution de référence d'un défi (« sql:join »), soit la matière d'un défi
// qui n'est pas en SQL (« subject:ALGORITHMICS »), soit un chapitre de cours travaillé en quiz (« quiz:<cours>:<chapitre> »).
// Chaque trace (défi, réponse d'examen, réponse de quiz) ajoute des réussites (`ok`) ou des échecs (`ko`) à ses notions.

export interface Evidence {
  ok: number;
  ko: number;
}

/** Notions SQL : libellé et mots qui la désignent dans un cours (pour trouver la bonne page). */
export const SQL_NOTIONS: Record<string, { label: string; search: string }> = {
  'sql:select': { label: 'Requêtes simples (SELECT)', search: 'SELECT projection' },
  'sql:where': { label: 'Filtres (WHERE)', search: 'WHERE sélection' },
  'sql:order-by': { label: 'Tri (ORDER BY)', search: 'ORDER BY tri' },
  'sql:distinct': { label: 'Doublons (DISTINCT)', search: 'DISTINCT doublons' },
  // « WHERE » : en SQL, la jointure s'écrit souvent dans le WHERE ; sans lui, on tombe sur la jointure en algèbre relationnelle.
  'sql:join': { label: 'Jointures', search: 'jointure JOIN WHERE' },
  'sql:outer-join': { label: 'Jointures externes (LEFT JOIN)', search: 'jointure externe LEFT JOIN WHERE' },
  'sql:aggregate': { label: 'Fonctions d’agrégat (COUNT, SUM…)', search: 'COUNT SUM AVG agrégat calculs fonctions' },
  'sql:group-by': { label: 'Regroupements (GROUP BY)', search: 'GROUP BY regroupement' },
  'sql:having': { label: 'Conditions sur les groupes (HAVING)', search: 'HAVING GROUP BY regroupement' },
  'sql:subquery': { label: 'Sous-requêtes', search: 'sous-requête imbriquée IN EXISTS' },
};

export const SUBJECT_LABELS: Record<string, string> = {
  DATABASES: 'Bases de données',
  ALGORITHMICS: 'Algorithmique',
  WEB_DEV: 'Développement web',
  NETWORKS_SYSTEMS: 'Réseaux & systèmes',
};

/** Libellé d'une notion ; pour un chapitre de quiz, le libellé est fourni à part (voir l'appelant). */
export function notionLabel(notion: string): string {
  if (SQL_NOTIONS[notion]) return SQL_NOTIONS[notion].label;
  if (notion.startsWith('subject:')) return SUBJECT_LABELS[notion.slice(8)] ?? notion;
  return notion;
}

/** Notions SQL d'une requête (la solution de référence d'un défi). Une requête sans rien de particulier : « sql:select ». */
export function sqlNotions(sql: string): string[] {
  // Les chaînes entre apostrophes ne doivent pas déclencher de faux positifs (« 'GROUP BY' » dans une valeur).
  const q = sql.replace(/'(?:[^']|'')*'/g, "''");
  if (!/\bselect\b/i.test(q)) return [];
  const out: string[] = [];
  const add = (cond: boolean, notion: string) => cond && out.push(notion);
  add(/\bwhere\b/i.test(q), 'sql:where');
  add(/\border\s+by\b/i.test(q), 'sql:order-by');
  add(/\bdistinct\b/i.test(q), 'sql:distinct');
  const outer = /\b(left|right|full)\s+(outer\s+)?join\b/i.test(q);
  add(outer, 'sql:outer-join');
  const inner = /\bjoin\b/i.test(q.replace(/\b(left|right|full)\s+(outer\s+)?join\b/gi, '')) || /\bfrom\s+\w+(\s+(as\s+)?\w+)?\s*,/i.test(q);
  add(inner, 'sql:join');
  add(/\b(count|sum|avg|min|max)\s*\(/i.test(q), 'sql:aggregate');
  add(/\bgroup\s+by\b/i.test(q), 'sql:group-by');
  add(/\bhaving\b/i.test(q), 'sql:having');
  add(/\(\s*select\b/i.test(q), 'sql:subquery');
  return out.length ? out : ['sql:select'];
}

/**
 * Trace laissée par les tentatives d'un étudiant sur un défi, dans l'ordre (null s'il ne l'a jamais tenté).
 * Réussi : une réussite, plus un demi-échec par tentative ratée avant (3 au plus). Pas réussi : un échec, plus un demi par
 * tentative ratée suivante (2 au plus). Chaque indice utilisé compte pour un demi-échec. Ce qui suit la réussite ne compte pas.
 */
export function challengeEvidence(attempts: { status: 'PASSED' | 'FAILED' | 'ERROR'; hintsUsed: number }[]): Evidence | null {
  if (attempts.length === 0) return null;
  const firstPass = attempts.findIndex((a) => a.status === 'PASSED');
  const before = firstPass === -1 ? attempts : attempts.slice(0, firstPass + 1);
  const hints = Math.max(0, ...before.map((a) => a.hintsUsed)) * 0.5;
  if (firstPass === -1) return { ok: 0, ko: 1 + Math.min(before.length - 1, 2) * 0.5 + hints };
  return { ok: 1, ko: Math.min(firstPass, 3) * 0.5 + hints };
}

/** Maîtrise estimée entre 0 et 1 : 50 % sans trace, puis la part de réussites (lissée pour ne pas conclure trop vite). */
export const mastery = (ok: number, ko: number): number => (ok + 1) / (ok + ko + 2);

/** Traces minimales pour juger une notion, et maîtrise sous laquelle elle est un point faible. */
const MIN_EVIDENCE = 1.5;
const WEAK_BELOW = 0.45;

export interface RankedNotion {
  notion: string;
  label: string;
  percent: number;
  ok: number;
  ko: number;
  weak: boolean;
}

/** Notions de la moins maîtrisée à la mieux maîtrisée ; `weak` : assez de traces et maîtrise faible. */
export function rankNotions(evidence: Map<string, Evidence>, labels: Map<string, string> = new Map()): RankedNotion[] {
  return [...evidence.entries()]
    .map(([notion, e]) => {
      const m = mastery(e.ok, e.ko);
      return { notion, label: labels.get(notion) ?? notionLabel(notion), percent: Math.round(m * 100), ok: e.ok, ko: e.ko, weak: e.ok + e.ko >= MIN_EVIDENCE && m < WEAK_BELOW, m };
    })
    .sort((a, b) => a.m - b.m || b.ko - a.ko)
    .map(({ m: _m, ...rest }) => rest);
}

/** Ajoute une trace à une notion. */
export function addEvidence(map: Map<string, Evidence>, notion: string, e: Evidence): void {
  const cur = map.get(notion) ?? { ok: 0, ko: 0 };
  map.set(notion, { ok: cur.ok + e.ok, ko: cur.ko + e.ko });
}
