// Supports de cours : le texte de chaque page sert de source à l'assistant, au quiz et à la recherche ; l'assistant cite les
// pages (« [p. 74] »).
//
// Les cours sont en base (table Course, voir courseStore.ts) ; ce module garde en mémoire les cours visibles pour que tout
// le reste les lise sans attendre, et regroupe les traitements qui ne touchent ni la base ni le réseau.
// Les PDF ne sont PAS dans le dépôt : ils appartiennent à leurs auteurs.
import fs from 'node:fs';
import path from 'node:path';

export type Subject = 'DATABASES' | 'ALGORITHMICS' | 'WEB_DEV' | 'NETWORKS_SYSTEMS';

export interface Course {
  id: string;
  title: string;
  author: string;
  subject: Subject;
  /** Texte de chaque page ; la page n° N est `pages[N - 1]`. */
  pages: string[];
}

export interface OutlineEntry {
  page: number;
  title: string;
}

let visible = new Map<string, Course>();

/** Remplace les cours en mémoire (appelé après chaque lecture de la base). L'ordre de la liste est conservé. */
export function setCourses(list: Course[]): void {
  visible = new Map(list.map((c) => [c.id, c]));
}

/** Cours visibles par les étudiants. */
export const courses = (): Map<string, Course> => visible;

export const getCourse = (id: unknown): Course | null => (typeof id === 'string' ? (visible.get(id) ?? null) : null);

export const defaultCourse = (): Course | null => visible.values().next().value ?? null;

/** Le cours d'une matière (le plus ancien déposé), ou aucun. */
export const courseFor = (subject: Subject): Course | null => [...visible.values()].find((c) => c.subject === subject) ?? null;

/**
 * Anciens cours préparés par `scripts/ingest-course.ts` : un <id>.json et un <id>.pdf par cours. Ils sont repris en base au
 * démarrage ; tous traitaient de bases de données.
 */
export function readCourseDir(dir: string): Course[] {
  const out: Course[] = [];
  let files: string[];
  try {
    files = fs.readdirSync(dir);
  } catch {
    return out; // dossier absent : aucun ancien cours
  }
  for (const f of files) {
    if (!f.endsWith('.json')) continue;
    const id = f.slice(0, -5);
    if (!/^[a-z0-9-]+$/.test(id) || !fs.existsSync(path.join(dir, `${id}.pdf`))) continue;
    try {
      const c = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf-8')) as Course;
      if (Array.isArray(c.pages) && c.pages.length) out.push({ id, title: String(c.title), author: String(c.author), subject: 'DATABASES', pages: c.pages.map(String) });
    } catch {
      console.error(`Cours illisible : ${f}`);
    }
  }
  return out;
}

/** Minuscules sans accents, pour comparer sans tenir compte de la casse ni des accents. */
const fold = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Recherche dans le texte des cours : une ligne par page trouvée, avec un extrait autour du mot cherché. */
export function searchCourses(list: Course[], q: string, max = 30): { id: string; title: string; page: number; snippet: string }[] {
  const needle = fold(q.trim());
  if (needle.length < 2) return [];
  const out: { id: string; title: string; page: number; snippet: string }[] = [];
  for (const c of list) {
    for (let i = 0; i < c.pages.length && out.length < max; i++) {
      const text = c.pages[i].replace(/\s+/g, ' ');
      // L'index dans le texte replié correspond à celui du texte d'origine : NFD + retrait des accents garde une lettre par lettre
      // pour le français courant ; au pire, l'extrait est décalé de quelques caractères.
      const at = fold(text).indexOf(needle);
      if (at === -1) continue;
      const from = Math.max(0, at - 70);
      const to = Math.min(text.length, at + needle.length + 90);
      out.push({ id: c.id, title: c.title, page: i + 1, snippet: `${from > 0 ? '…' : ''}${text.slice(from, to).trim()}${to < text.length ? '…' : ''}` });
    }
    if (out.length >= max) break;
  }
  return out;
}

/** Mots trop courants dans un énoncé pour désigner une notion du cours. */
const COMMON = new Set(
  'les des une est par sur qui que aux son ses pas ont avec dans pour leur leurs entre deux celle celles celui ceux dessus dessous cette cela sont dont tous toute toutes tout plus moins sans aussi elle elles mais comme quel quelle quels quelles affiche afficher donne donner retourne retourner renvoie liste lister trouve trouver retrouve retrouver ecris ecrire calcule calculer requete requetes simple exemple exercice'.split(' '),
);

/** Mots d'un énoncé qui désignent une notion SQL sans la nommer (« pour chaque » → GROUP BY). */
const NOTIONS: Record<string, string[]> = {
  chaque: ['group'],
  combien: ['count'],
  compte: ['count'],
  compter: ['count'],
  nombre: ['count'],
  moyenne: ['avg'],
  total: ['sum'],
  somme: ['sum'],
  tri: ['order'],
  trie: ['order'],
  triee: ['order'],
  trier: ['order'],
  jointure: ['join', 'jointure'],
  join: ['join', 'jointure'],
};

/** Notions SQL : un énoncé qui en cite une (ou un mot qui y mène) vise d'abord la diapositive qui l'explique. */
const SQL_NOTIONS = new Set([
  ...Object.values(NOTIONS).flat(),
  ...'select where from group order having count sum avg min max distinct union intersect except join inner left right outer insert update delete create alter drop view index null like between exists'.split(' '),
]);

/** Mots significatifs d'un texte, repliés et sans pluriel simple (« Jointures » → « jointure »). */
function keywords(text: string, expand = false): Set<string> {
  const out = new Set<string>();
  for (const w of fold(text).split(/[^a-z0-9]+/)) {
    const word = w.length > 4 ? w.replace(/[sx]$/, '') : w;
    if (expand) for (const n of NOTIONS[word] ?? []) out.add(n);
    if (word.length >= 3 && !COMMON.has(word) && !COMMON.has(w)) out.add(word);
  }
  return out;
}

/** Diapositive de plan : elle cite toutes les notions sans en expliquer aucune. */
const isPlan = (title: string) => /^(plan|sommaire|table des mati)/.test(fold(title));

/**
 * Page du cours la plus proche d'un texte (l'énoncé d'un défi) : celle qui partage le plus de mots significatifs avec lui,
 * une notion SQL comptant quatre fois plus qu'un mot ordinaire, et un mot du titre de la diapositive deux fois et demie plus que
 * dans son texte. Les mots de `focus` (le titre du défi, résumé par l'enseignant) comptent double d'une notion.
 * À égalité, la première ; sans rien en commun, la page 1.
 */
export function bestPage(c: Course, text: string, focus = ''): number {
  return pageScores(c, text, focus).best;
}

/** Score de chaque page d'un cours pour un texte (voir bestPage) : la meilleure page et les scores, page 1 en tête. */
function pageScores(c: Course, text: string, focus = ''): { best: number; scores: number[] } {
  const key = keywords(focus, true);
  const wanted = new Set([...keywords(text, true), ...key]);
  const scores = c.pages.map(() => 0);
  if (wanted.size === 0) return { best: 1, scores };
  let best = 1;
  let bestScore = 0;
  c.pages.forEach((page, i) => {
    const first = page.split('\n')[0] ?? '';
    if (isPlan(first.trim())) return;
    const title = keywords(first);
    const body = keywords(page);
    let score = 0;
    for (const w of wanted) {
      const weight = key.has(w) ? 8 : SQL_NOTIONS.has(w) ? 4 : 1;
      score += title.has(w) ? weight * 2.5 : body.has(w) ? weight : 0;
    }
    scores[i] = score;
    if (score > bestScore) {
      bestScore = score;
      best = i + 1;
    }
  });
  return { best, scores };
}

/**
 * Cours le plus pertinent pour une question, parmi `list` : celui dont les trois meilleures pages partagent le plus de mots
 * significatifs avec elle (un mot du titre du cours compte en plus). null : la question ne touche aucun cours.
 */
export function pickCourse(list: Course[], question: string): Course | null {
  const wanted = keywords(question, true);
  let best: Course | null = null;
  let bestScore = 0;
  for (const c of list) {
    const top = pageScores(c, question).scores.sort((a, b) => b - a).slice(0, 3);
    const titleWords = keywords(c.title);
    const score = top.reduce((n, x) => n + x, 0) + [...wanted].filter((w) => titleWords.has(w)).length * 5;
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return best;
}

/** Identifiant public d'un cours, tiré de son titre, unique parmi `taken`. */
export function slugify(title: string, taken: Set<string>): string {
  const base = fold(title).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 36).replace(/-+$/, '') || 'cours';
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
}

/** Le cours tout entier, page par page : il est assez court pour tenir dans le contexte du modèle (pas de recherche à faire). */
export function courseContext(c: Course): string {
  return c.pages.map((t, i) => `[p. ${i + 1}]\n${t}`).join('\n\n');
}

/** Plan : le titre de chaque diapositive (première ligne), les pages consécutives au même titre étant regroupées. */
export function outline(c: Course): OutlineEntry[] {
  const out: OutlineEntry[] = [];
  c.pages.forEach((t, i) => {
    const title = t.split('\n')[0]?.trim().slice(0, 90);
    if (!title || title === out[out.length - 1]?.title) return;
    out.push({ page: i + 1, title });
  });
  return out;
}

/** Retire les citations de pages qui n'existent pas : le modèle ne doit pas pouvoir « inventer » une source. */
export function sanitizeCitations(text: string, c: Course): string {
  return text.replace(/\s?\[p\.\s*(\d+)(?:\s*[-–]\s*(\d+))?\]/g, (m, a: string, b?: string) => {
    const from = Number(a);
    const to = b ? Number(b) : from;
    return from >= 1 && to >= from && to <= c.pages.length ? m : '';
  });
}

/** Étape d'une requête, ou « cartesian » pour la jointure écrite à la virgule (FROM R1, R2 WHERE …). */
export type StepKey = 'from' | 'join' | 'cartesian' | 'where' | 'group' | 'having' | 'select' | 'order';

/** Titres de diapositives (première ligne) qui traitent chaque étape. Le HAVING n'a pas de titre propre : on cherche dans le texte. */
const STEP_TITLE: Record<Exclude<StepKey, 'having'>, RegExp> = {
  from: /commande SELECT/i,
  join: /WHERE\s*[–-]\s*Jointure/i,
  cartesian: /Produit cart[ée]sien/i,
  where: /commande WHERE\s*[–-]\s*S[ée]lection/i,
  group: /GROUP BY/i,
  select: /SELECT\s*[–-]\s*Projection/i,
  order: /ORDER BY/i,
};

/** Pages du cours qui expliquent une étape (au plus 3, de la première page trouvée et du même titre) ; vide si le cours n'en parle pas. */
export function pagesForStep(c: Course, key: StepKey): number[] {
  const titleOf = (i: number) => c.pages[i]?.split('\n')[0]?.trim() ?? '';
  const first = c.pages.findIndex((t, i) => (key === 'having' ? /\bhaving\b/i.test(t) : STEP_TITLE[key].test(titleOf(i))));
  if (first === -1) return [];
  const out = [first + 1];
  for (let i = first + 1; i < c.pages.length && out.length < 3 && titleOf(i) === titleOf(first); i++) out.push(i + 1);
  return out;
}
