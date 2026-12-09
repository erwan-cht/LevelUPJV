# Images du personnage

Le personnage est composé de 4 couches empilées : **fond**, **tenue**, **skin** (la tête et le visage) et **chapeau/casque**.
Tant qu'une image n'existe pas, un dessin provisoire (SVG) est affiché à sa place.

## Ajouter un design

1. Créer une image **WebP carrée**, transparente sauf pour les fonds (par exemple 512 × 512 px) par objet.
   Toutes les images utilisent **la même taille et le même cadrage** : le personnage est centré,
   et chaque couche est dessinée à sa place (le chapeau tout en haut, la tenue en bas) pour que
   l'empilement tombe juste.
2. La nommer d'après l'identifiant de l'objet : `front/public/cosmetics/<identifiant>.webp`,
   par exemple `hat-couronne.webp`, `outfit-cape.webp`, `skin-menthe.webp`.
3. Ajouter cet identifiant dans `IMAGE_LAYERS`, en haut de `front/src/components/Character.tsx`.

## Identifiants

| Couche | Identifiants |
|---|---|
| Skin | `skin-classique`, `skin-menthe`, `skin-rose`, `skin-nuit`, `skin-soleil`, `skin-lavande` |
| Chapeau / casque | `hat-aucun` (rien à dessiner), `hat-casquette`, `hat-bonnet`, `hat-diplome`, `hat-casque-duel`, `hat-magicien`, `hat-couronne` |
| Tenue | `outfit-tshirt`, `outfit-sweat`, `outfit-costume`, `outfit-blouse`, `outfit-armure`, `outfit-cape`, `outfit-maillot` |
| Fond | `bg-gris`, `bg-ciel`, `bg-menthe`, `bg-peche`, `bg-lilas`, `bg-marine`, `bg-nuit`, `bg-flammes`, `bg-or` |

Un fond est une image qui remplit tout le carré, derrière le personnage. Tant qu'il n'y a pas d'image, c'est une couleur unie (ou un petit dégradé) qui est affichée.

## Ajouter un nouvel objet

Ajouter une ligne dans `CATALOG` (`back/src/cosmeticsCatalog.ts`) avec son identifiant, sa catégorie,
son nom et sa condition de déblocage (libre, niveau, ou badge). Ne jamais renommer un identifiant déjà en ligne :
il est enregistré tel quel dans la base de chaque étudiant.
