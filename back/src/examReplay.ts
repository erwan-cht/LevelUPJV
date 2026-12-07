// Rejeu des copies d'examen : le journal de frappe d'une réponse, et ce qu'on peut en dire (sans accès à la base ni au réseau).
//
// Pendant l'examen, le navigateur note chaque modification du texte d'une réponse : l'heure, la portion remplacée, le texte
// inséré, et la manière (frappe, collage, suppression…). Rejouées dans l'ordre, ces modifications redonnent le texte à chaque
// instant : l'enseignant regarde la réponse s'écrire, comme on rejoue une partie d'échecs.
//
// Ce que le journal permet d'affirmer : « 312 caractères sont arrivés d'un coup à 10 h 42 ». Ce qu'il ne dit pas : d'où ils
// venaient. Un collage n'est pas une preuve de triche (l'étudiant peut déplacer son propre texte) : on distingue donc le
// collage d'un texte déjà présent dans la copie, et on montre le reste à l'enseignant, qui juge.

/** Manière dont le texte a changé : état initial, frappe, collage, suppression, coupure, annulation, autre. */
export type KeyKind = 'i' | 't' | 'p' | 'd' | 'x' | 'u' | 'o';

/** Une modification : heure (ms), début et fin de la portion remplacée dans l'ancien texte, texte inséré, manière. */
export type KeyEvent = [t: number, from: number, to: number, text: string, kind: KeyKind];

const KINDS = new Set<string>(['i', 't', 'p', 'd', 'x', 'u', 'o']);
export const MAX_BATCH_EVENTS = 3000;
export const MAX_EVENT_TEXT = 5000;
/** Taille à partir de laquelle une insertion d'un seul coup est signalée. */
export const NOTABLE = 30;

/**
 * Lot d'événements envoyé par le navigateur, remis d'aplomb : formes et tailles vérifiées, heures ramenées dans une
 * plage plausible et rendues croissantes. Les événements illisibles sont écartés.
 */
export function cleanEvents(raw: unknown, now: number): KeyEvent[] {
  if (!Array.isArray(raw)) return [];
  const out: KeyEvent[] = [];
  let last = 0;
  for (const e of raw.slice(0, MAX_BATCH_EVENTS)) {
    if (!Array.isArray(e) || e.length < 5) continue;
    const [t, from, to, text, kind] = e as unknown[];
    if (typeof t !== 'number' || !Number.isFinite(t) || !Number.isInteger(from) || !Number.isInteger(to)) continue;
    if (typeof text !== 'string' || typeof kind !== 'string' || !KINDS.has(kind)) continue;
    const a = from as number;
    const b = to as number;
    if (a < 0 || b < a || b > 200_000) continue;
    // Horloge du navigateur : on l'accepte à six heures près dans le passé, une minute dans le futur.
    const at = Math.max(last, Math.min(now + 60_000, Math.max(now - 6 * 3_600_000, Math.round(t))));
    last = at;
    out.push([at, a, b, text.slice(0, MAX_EVENT_TEXT), kind as KeyKind]);
  }
  return out;
}

/** Résumé d'un lot, gardé à côté des événements pour le tableau de la salle. */
export function batchSummary(events: KeyEvent[]): { eventCount: number; pasteCount: number; pasteMax: number } {
  const blocks = events.filter(isBlock).map((e) => e[3].length);
  return { eventCount: events.length, pasteCount: blocks.length, pasteMax: Math.max(0, ...blocks) };
}

/** Insertion d'un seul coup assez longue pour être signalée (un collage, ou un texte arrivé autrement que par la frappe). */
const isBlock = (e: KeyEvent) => e[4] !== 'i' && e[4] !== 'u' && e[3].length >= NOTABLE;

/** Applique une modification au texte. Les positions hors du texte sont ramenées à sa fin : le rejeu ne casse jamais. */
export function applyEvent(text: string, e: KeyEvent): string {
  if (e[4] === 'i') return e[3]; // état du texte quand l'enregistrement commence (ou reprend après un rechargement)
  const from = Math.min(e[1], text.length);
  const to = Math.min(Math.max(e[2], from), text.length);
  return text.slice(0, from) + e[3] + text.slice(to);
}

export interface Block {
  /** Rang de l'événement dans le journal. */
  index: number;
  t: number;
  length: number;
  /** Début du texte inséré. */
  preview: string;
  /** « collage » déclaré par le navigateur, ou insertion en bloc arrivée autrement. */
  pasted: boolean;
  /** Le texte existait déjà dans la copie (déplacement ou recopie de son propre texte) : sans intérêt pour la surveillance. */
  internal: boolean;
}

export interface ReplayStats {
  events: number;
  /** Caractères tapés au clavier, collés (hors texte déjà présent dans la copie), supprimés. */
  typed: number;
  pasted: number;
  deleted: number;
  /** Du premier au dernier événement, et temps réellement passé à écrire (les pauses de plus de 10 s ne comptent pas). */
  spanMs: number;
  activeMs: number;
  longestPauseMs: number;
  firstAt: number | null;
  lastAt: number | null;
  /** Insertions en bloc notables, dans l'ordre. */
  blocks: Block[];
  /** Part du texte produit qui vient de collages externes (0 à 100). */
  pastedPct: number;
  /**
   * La réponse enregistrée se retrouve-t-elle à un moment du journal ? `false` : elle a été saisie autrement que ce que le
   * journal a vu (enregistrement interrompu, ou réponse envoyée sans passer par la page). `null` : rien à comparer.
   */
  consistent: boolean | null;
  /** Texte à la fin du journal. */
  finalText: string;
}

const ACTIVE_GAP = 10_000;
const squash = (s: string) => s.replace(/\s+/g, ' ').trim();

/**
 * Lit un journal de frappe : compte ce qui a été tapé, collé, supprimé, repère les insertions en bloc et vérifie que la
 * réponse enregistrée correspond à ce qui a été écrit sous les yeux du journal.
 */
export function analyse(events: KeyEvent[], savedAnswer: string | null): ReplayStats {
  let text = '';
  let typed = 0;
  let pasted = 0;
  let deleted = 0;
  let activeMs = 0;
  let longestPauseMs = 0;
  const blocks: Block[] = [];
  // Tout ce que la copie a contenu : un collage qui s'y retrouve est un déplacement de son propre texte.
  let seen = '';
  const wanted = savedAnswer === null ? null : savedAnswer.trim();
  let consistent = wanted === null ? null : false;

  events.forEach((e, index) => {
    const [t, from, to, inserted, kind] = e;
    if (index > 0) {
      const gap = t - events[index - 1][0];
      longestPauseMs = Math.max(longestPauseMs, gap);
      activeMs += Math.min(gap, ACTIVE_GAP);
    }
    if (kind === 'i') seen += `\n${inserted}`;
    else {
      const removed = Math.min(Math.max(to, from), text.length) - Math.min(from, text.length);
      deleted += Math.max(0, removed);
      if (removed > 0) seen += `\n${text.slice(Math.min(from, text.length), Math.min(to, text.length))}`;
      if (isBlock(e)) {
        const internal = squash(inserted).length > 0 && squash(`${seen}\n${text}`).includes(squash(inserted));
        blocks.push({ index, t, length: inserted.length, preview: inserted.slice(0, 120), pasted: kind === 'p', internal });
        // Son propre texte déplacé compte comme écrit par lui ; seul un bloc venu d'ailleurs compte comme collé.
        if (internal) typed += inserted.length;
        else pasted += inserted.length;
      } else if (kind !== 'u') typed += inserted.length; // frappe, et petits collages (un nom de colonne) sans intérêt
    }
    text = applyEvent(text, e);
    if (consistent === false && text.trim().slice(0, 4000) === wanted) consistent = true;
  });

  const firstAt = events[0]?.[0] ?? null;
  const lastAt = events[events.length - 1]?.[0] ?? null;
  return {
    events: events.length,
    typed,
    pasted,
    deleted,
    spanMs: firstAt !== null && lastAt !== null ? lastAt - firstAt : 0,
    activeMs,
    longestPauseMs,
    firstAt,
    lastAt,
    blocks,
    pastedPct: typed + pasted > 0 ? Math.round((pasted / (typed + pasted)) * 100) : 0,
    consistent: events.length === 0 && wanted !== null ? false : consistent,
    finalText: text,
  };
}

/** Ce qu'il faut signaler à l'enseignant sur une réponse, en clair. Vide : rien à signaler. */
export function flagsOf(stats: ReplayStats, hasAnswer: boolean): string[] {
  const flags: string[] = [];
  const external = stats.blocks.filter((b) => !b.internal);
  if (external.length) {
    const biggest = Math.max(...external.map((b) => b.length));
    flags.push(external.length === 1 ? `Un bloc de ${biggest} caractères inséré d’un coup` : `${external.length} blocs insérés d’un coup (le plus gros : ${biggest} caractères)`);
  }
  if (stats.pastedPct >= 50 && stats.pasted >= NOTABLE) flags.push(`${stats.pastedPct} % du texte vient de collages`);
  if (hasAnswer && stats.events === 0) flags.push('Réponse enregistrée sans aucune frappe dans le journal');
  else if (hasAnswer && stats.consistent === false) flags.push('La réponse enregistrée ne correspond à aucun état du journal de frappe');
  return flags;
}
