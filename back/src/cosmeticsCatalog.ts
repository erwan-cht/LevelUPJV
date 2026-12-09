// Cosmétiques : catalogue du personnage de l'étudiant (skin, chapeau/casque, tenue), façon Kahoot, et règles de déblocage.
// Module sans accès à la base (testable seul). L'apparence (dessin ou image) est dans front/src/components/Character.tsx.

export type CosmeticCategory = 'skin' | 'hat' | 'outfit' | 'background';

export const CATEGORIES = ['skin', 'hat', 'outfit', 'background'] as const;

/** Comment un objet se débloque : libre, à partir d'un niveau, ou en gagnant un badge. */
export type Unlock = { type: 'free' } | { type: 'level'; level: number } | { type: 'badge'; slug: string };

export interface CosmeticItem {
  id: string;
  category: CosmeticCategory;
  name: string;
  unlock: Unlock;
}

const free: Unlock = { type: 'free' };
const level = (n: number): Unlock => ({ type: 'level', level: n });
const badge = (slug: string): Unlock => ({ type: 'badge', slug });

/**
 * Pour ajouter un objet : une ligne ici, son dessin (ou son image) côté front, c'est tout.
 * Les identifiants sont enregistrés tels quels en base : ne pas les renommer une fois en ligne.
 */
export const CATALOG: CosmeticItem[] = [
  // Skins : les deux premiers groupes sont libres, les autres se débloquent avec le niveau
  { id: 'skin-classique', category: 'skin', name: 'Classique', unlock: free },
  { id: 'skin-menthe', category: 'skin', name: 'Menthe', unlock: free },
  { id: 'skin-rose', category: 'skin', name: 'Bonbon', unlock: free },
  { id: 'skin-nuit', category: 'skin', name: 'Nuit', unlock: free },
  { id: 'skin-soleil', category: 'skin', name: 'Soleil', unlock: free },
  { id: 'skin-lavande', category: 'skin', name: 'Lavande', unlock: free },
  { id: 'skin-chat', category: 'skin', name: 'Chat', unlock: free },
  { id: 'skin-panda', category: 'skin', name: 'Panda', unlock: free },
  { id: 'skin-renard', category: 'skin', name: 'Renard', unlock: level(2) },
  { id: 'skin-robot', category: 'skin', name: 'Robot', unlock: level(3) },
  { id: 'skin-alien', category: 'skin', name: 'Alien', unlock: level(5) },

  // Chapeaux et casques
  { id: 'hat-aucun', category: 'hat', name: 'Aucun', unlock: free },
  { id: 'hat-casquette', category: 'hat', name: 'Casquette', unlock: free },
  { id: 'hat-bonnet', category: 'hat', name: 'Bonnet', unlock: free },
  { id: 'hat-diplome', category: 'hat', name: 'Chapeau de diplômé', unlock: level(2) },
  { id: 'hat-casque-duel', category: 'hat', name: 'Casque de duelliste', unlock: badge('duelliste') },
  { id: 'hat-magicien', category: 'hat', name: 'Chapeau de magicien', unlock: badge('sql-master') },
  { id: 'hat-couronne', category: 'hat', name: 'Couronne', unlock: badge('top-10-promo') },
  { id: 'hat-beret', category: 'hat', name: 'Béret', unlock: free },
  { id: 'hat-noel', category: 'hat', name: 'Bonnet de Noël', unlock: free },
  { id: 'hat-chantier', category: 'hat', name: 'Casque de chantier', unlock: level(4) },
  { id: 'hat-cowboy', category: 'hat', name: 'Chapeau de cow-boy', unlock: level(6) },
  { id: 'hat-casque-audio', category: 'hat', name: 'Casque audio', unlock: badge('web-designer') },
  { id: 'hat-toque', category: 'hat', name: 'Toque de chef', unlock: badge('perfectionniste') },
  { id: 'hat-pirate', category: 'hat', name: 'Chapeau de pirate', unlock: badge('administrateur') },
  { id: 'hat-lauriers', category: 'hat', name: 'Couronne de lauriers', unlock: badge('marathonien') },

  // Tenues
  { id: 'outfit-tshirt', category: 'outfit', name: 'T-shirt', unlock: free },
  { id: 'outfit-sweat', category: 'outfit', name: 'Sweat à capuche', unlock: free },
  { id: 'outfit-costume', category: 'outfit', name: 'Costume', unlock: level(3) },
  { id: 'outfit-blouse', category: 'outfit', name: 'Blouse de labo', unlock: badge('full-stack') },
  { id: 'outfit-armure', category: 'outfit', name: 'Armure de duelliste', unlock: badge('duelliste') },
  { id: 'outfit-cape', category: 'outfit', name: 'Cape de flammes', unlock: badge('serie-5-jours') },
  { id: 'outfit-maillot', category: 'outfit', name: 'Maillot de champion', unlock: badge('top-10-promo') },
  { id: 'outfit-salopette', category: 'outfit', name: 'Salopette', unlock: free },
  { id: 'outfit-noel', category: 'outfit', name: 'Pull de Noël', unlock: free },
  { id: 'outfit-toge', category: 'outfit', name: 'Toge de diplômé', unlock: level(4) },
  { id: 'outfit-code', category: 'outfit', name: 'Sweat de développeur', unlock: level(5) },
  { id: 'outfit-tablier', category: 'outfit', name: 'Tablier de chef', unlock: level(6) },
  { id: 'outfit-astronaute', category: 'outfit', name: 'Combinaison d’astronaute', unlock: badge('explorateur') },

  // Fonds : des couleurs unies pour commencer, des designs ensuite
  { id: 'bg-gris', category: 'background', name: 'Gris perle', unlock: free },
  { id: 'bg-ciel', category: 'background', name: 'Ciel', unlock: free },
  { id: 'bg-menthe', category: 'background', name: 'Menthe', unlock: free },
  { id: 'bg-peche', category: 'background', name: 'Pêche', unlock: free },
  { id: 'bg-lilas', category: 'background', name: 'Lilas', unlock: free },
  { id: 'bg-marine', category: 'background', name: 'Marine', unlock: free },
  { id: 'bg-nuit', category: 'background', name: 'Nuit étoilée', unlock: level(4) },
  { id: 'bg-flammes', category: 'background', name: 'Flammes', unlock: badge('serie-5-jours') },
  { id: 'bg-or', category: 'background', name: 'Or', unlock: badge('top-10-promo') },
  { id: 'bg-rose', category: 'background', name: 'Rose bonbon', unlock: free },
  { id: 'bg-citron', category: 'background', name: 'Citron', unlock: free },
  { id: 'bg-points', category: 'background', name: 'Pois', unlock: free },
  { id: 'bg-ocean', category: 'background', name: 'Océan', unlock: level(2) },
  { id: 'bg-neige', category: 'background', name: 'Neige', unlock: level(2) },
  { id: 'bg-coucher', category: 'background', name: 'Coucher de soleil', unlock: level(3) },
  { id: 'bg-circuit', category: 'background', name: 'Circuit', unlock: badge('web-designer') },
  { id: 'bg-espace', category: 'background', name: 'Espace', unlock: badge('explorateur') },
];

export const DEFAULTS = { skin: 'skin-classique', hat: 'hat-aucun', outfit: 'outfit-tshirt', background: 'bg-gris' } as const;

export interface UnlockContext {
  level: number;
  /** Slugs des badges gagnés. */
  badges: Set<string>;
}

export const isUnlocked = (item: CosmeticItem, ctx: UnlockContext): boolean =>
  item.unlock.type === 'free' ||
  (item.unlock.type === 'level' && ctx.level >= item.unlock.level) ||
  (item.unlock.type === 'badge' && ctx.badges.has(item.unlock.slug));

/** Texte affiché sur un objet verrouillé. */
export const unlockHint = (item: CosmeticItem, badgeNames: Map<string, string>): string => {
  switch (item.unlock.type) {
    case 'level':
      return `Niveau ${item.unlock.level} requis`;
    case 'badge':
      return `Badge « ${badgeNames.get(item.unlock.slug) ?? item.unlock.slug} » à gagner`;
    default:
      return '';
  }
};

export type Selection = { skin: string; hat: string; outfit: string; background: string };

/**
 * Vérifie un choix : chaque objet doit exister, être de la bonne catégorie et être débloqué.
 * Renvoie un message d'erreur, ou null si tout est correct.
 */
export function checkSelection(sel: Partial<Selection>, ctx: UnlockContext): string | null {
  for (const category of CATEGORIES) {
    const id = sel[category];
    if (id === undefined) continue;
    const item = CATALOG.find((c) => c.id === id && c.category === category);
    if (!item) return 'Objet inconnu.';
    if (!isUnlocked(item, ctx)) return `« ${item.name} » n’est pas encore débloqué.`;
  }
  return null;
}

/** Choix valides d'un compte ; un objet retiré du catalogue ou non débloqué revient à la valeur par défaut. */
export function effectiveSelection(sel: Selection): Selection {
  const known = (category: CosmeticCategory, id: string) => CATALOG.some((c) => c.id === id && c.category === category);
  return {
    skin: known('skin', sel.skin) ? sel.skin : DEFAULTS.skin,
    hat: known('hat', sel.hat) ? sel.hat : DEFAULTS.hat,
    outfit: known('outfit', sel.outfit) ? sel.outfit : DEFAULTS.outfit,
    background: known('background', sel.background) ? sel.background : DEFAULTS.background,
  };
}
