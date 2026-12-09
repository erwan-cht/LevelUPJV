import { useId, type ReactNode } from 'react';

/**
 * Personnage de l'étudiant : quatre couches empilées (fond, tenue, skin, chapeau/casque).
 *
 * Les dessins ci-dessous sont PROVISOIRES (SVG simples). Pour utiliser les vrais designs :
 * déposer une image transparente carrée par objet dans front/public/cosmetics/<identifiant>.webp
 * (même taille pour toutes, ex. 512 × 512, personnage centré), puis ajouter l'identifiant
 * dans IMAGE_LAYERS. Voir front/public/cosmetics/README.md.
 */
const IMAGE_LAYERS = new Set<string>([]);

/** Zone visible : tout le personnage, le buste (avatars), ou la tête (aperçu des chapeaux). */
const VIEWBOX = { full: '0 0 120 120', bust: '6 0 108 108', head: '14 0 92 92' } as const;
export type CharacterFocus = keyof typeof VIEWBOX;

const INK = '#1b2238';

/** Skins : couleur de la tête, et du cou si elle diffère. Les têtes hors du commun sont dans FACES. */
const SKINS: Record<string, { color: string; neck?: string }> = {
  'skin-classique': { color: '#F7B267' },
  'skin-menthe': { color: '#7ED6B2' },
  'skin-rose': { color: '#F59AB9' },
  'skin-nuit': { color: '#7C8CEB' },
  'skin-soleil': { color: '#FFD54A' },
  'skin-lavande': { color: '#B79CED' },
  'skin-chat': { color: '#A9B1C0' },
  'skin-renard': { color: '#F08A24' },
  'skin-robot': { color: '#A9BED0', neck: '#64748B' },
  'skin-alien': { color: '#8EE08E' },
  'skin-panda': { color: '#F8FAFC', neck: '#CBD5E1' },
};

/**
 * Têtes : tout reste dans le même gabarit (cercle de centre 60,50 et de rayon 28, sommet à y = 22), pour que
 * chapeaux et tenues tombent juste sur chaque skin. Ce qui dépasse (oreilles) reste petit et sur les côtés.
 */
const Eyes = ({ y = 52 }: { y?: number }) => (
  <>
    <ellipse cx="49" cy={y} rx="3.4" ry="4.4" fill={INK} />
    <ellipse cx="71" cy={y} rx="3.4" ry="4.4" fill={INK} />
    <circle cx="50.2" cy={y - 1.6} r="1.2" fill="#fff" />
    <circle cx="72.2" cy={y - 1.6} r="1.2" fill="#fff" />
  </>
);

const FACES: Record<string, (color: string) => ReactNode> = {
  'skin-chat': (c) => (
    <>
      <path d="M34 42 L34 21 L51 31 Z" fill={c} />
      <path d="M37 37 L37 27 L45 32 Z" fill="#F9A8C0" />
      <path d="M86 42 L86 21 L69 31 Z" fill={c} />
      <path d="M83 37 L83 27 L75 32 Z" fill="#F9A8C0" />
      <circle cx="60" cy="50" r="28" fill={c} />
      <path d="M52 27 V33 M60 26 V33 M68 27 V33" stroke="#7F8898" strokeWidth="2" strokeLinecap="round" />
      <circle cx="42" cy="61" r="4.6" fill="#F43F5E" opacity="0.25" />
      <circle cx="78" cy="61" r="4.6" fill="#F43F5E" opacity="0.25" />
      <Eyes />
      <path d="M57 59 H63 L60 63 Z" fill="#F472B6" />
      <path d="M60 63 V65 M60 65 Q56 69 53 66 M60 65 Q64 69 67 66" stroke={INK} strokeWidth="1.8" fill="none" strokeLinecap="round" />
      <path d="M33 58 H45 M34 63 L45 61 M87 58 H75 M86 63 L75 61" stroke="#7F8898" strokeWidth="1.4" strokeLinecap="round" />
    </>
  ),
  'skin-renard': (c) => (
    <>
      <path d="M33 44 L36 16 L54 31 Z" fill={c} />
      <path d="M38 38 L39 24 L48 31 Z" fill="#3F2A1E" />
      <path d="M87 44 L84 16 L66 31 Z" fill={c} />
      <path d="M82 38 L81 24 L72 31 Z" fill="#3F2A1E" />
      <circle cx="60" cy="50" r="28" fill={c} />
      <path d="M32.7 56 Q46 52 60 66 Q74 52 87.3 56 Q84 74 60 78 Q36 74 32.7 56 Z" fill="#FFF7ED" />
      <Eyes />
      <ellipse cx="60" cy="63" rx="4" ry="3" fill={INK} />
      <path d="M60 66 V68 Q56 72 53 69 M60 68 Q64 72 67 69" stroke={INK} strokeWidth="1.8" fill="none" strokeLinecap="round" />
    </>
  ),
  'skin-robot': (c) => (
    <>
      <rect x="24" y="44" width="10" height="16" rx="3" fill="#64748B" />
      <rect x="86" y="44" width="10" height="16" rx="3" fill="#64748B" />
      <rect x="32" y="22" width="56" height="56" rx="13" fill={c} />
      <rect x="38" y="39" width="44" height="30" rx="8" fill={INK} />
      <circle cx="50" cy="52" r="4.4" fill="#5EEAD4" />
      <circle cx="70" cy="52" r="4.4" fill="#5EEAD4" />
      <path d="M52 62 H68" stroke="#5EEAD4" strokeWidth="2.4" strokeLinecap="round" />
    </>
  ),
  'skin-alien': (c) => (
    <>
      <path d="M33 48 L20 40 L34 58 Z" fill={c} />
      <path d="M87 48 L100 40 L86 58 Z" fill={c} />
      <ellipse cx="60" cy="50" rx="27" ry="29" fill={c} />
      <ellipse cx="48" cy="54" rx="7.5" ry="6" fill={INK} transform="rotate(20 48 54)" />
      <ellipse cx="72" cy="54" rx="7.5" ry="6" fill={INK} transform="rotate(-20 72 54)" />
      <circle cx="46" cy="52" r="1.7" fill="#fff" />
      <circle cx="74" cy="52" r="1.7" fill="#fff" />
      <path d="M54 66 Q60 69 66 66" stroke="#2F7D32" strokeWidth="2" fill="none" strokeLinecap="round" />
    </>
  ),
  'skin-panda': (c) => (
    <>
      <circle cx="33" cy="36" r="8" fill="#1F2937" />
      <circle cx="87" cy="36" r="8" fill="#1F2937" />
      <circle cx="60" cy="50" r="28" fill={c} stroke="#CBD5E1" strokeWidth="1.5" />
      <ellipse cx="47" cy="53" rx="7" ry="9" fill="#1F2937" transform="rotate(-25 47 53)" />
      <ellipse cx="73" cy="53" rx="7" ry="9" fill="#1F2937" transform="rotate(25 73 53)" />
      <circle cx="47" cy="53" r="3" fill="#fff" />
      <circle cx="73" cy="53" r="3" fill="#fff" />
      <circle cx="47.6" cy="53.4" r="1.6" fill={INK} />
      <circle cx="72.4" cy="53.4" r="1.6" fill={INK} />
      <ellipse cx="60" cy="62" rx="4.5" ry="3.2" fill={INK} />
      <path d="M60 65 V67 Q56 71 53 68 M60 67 Q64 71 67 68" stroke={INK} strokeWidth="1.8" fill="none" strokeLinecap="round" />
    </>
  ),
};

/** Tête de base, ronde, avec des oreilles sur les côtés. */
const DefaultHead = ({ color }: { color: string }) => (
  <>
    <circle cx="32" cy="52" r="5.5" fill={color} />
    <circle cx="88" cy="52" r="5.5" fill={color} />
    <circle cx="60" cy="50" r="28" fill={color} />
    <circle cx="42" cy="61" r="4.6" fill="#F43F5E" opacity="0.28" />
    <circle cx="78" cy="61" r="4.6" fill="#F43F5E" opacity="0.28" />
    <Eyes />
    <path d="M51 63 Q60 71 69 63" stroke={INK} strokeWidth="2.4" fill="none" strokeLinecap="round" />
  </>
);

/** Fonds : couleurs unies, ou petits motifs provisoires (dégradés, étoiles). `id` sert aux dégradés. */
const BACKGROUNDS: Record<string, (id: string) => ReactNode> = {
  'bg-gris': () => <rect width="120" height="120" fill="#E2E8F0" />,
  'bg-ciel': () => <rect width="120" height="120" fill="#BAE6FD" />,
  'bg-menthe': () => <rect width="120" height="120" fill="#BBF7D0" />,
  'bg-peche': () => <rect width="120" height="120" fill="#FED7AA" />,
  'bg-lilas': () => <rect width="120" height="120" fill="#DDD6FE" />,
  'bg-marine': () => <rect width="120" height="120" fill="#1E3A5F" />,
  'bg-nuit': (id) => (
    <>
      <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#0F172A" />
        <stop offset="1" stopColor="#3730A3" />
      </linearGradient>
      <rect width="120" height="120" fill={`url(#${id})`} />
      {[[14, 14, 1.8], [96, 10, 1.4], [108, 40, 1.8], [10, 52, 1.2], [84, 24, 1.2], [26, 34, 1.4]].map(([x, y, r]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r={r} fill="#FEF3C7" />
      ))}
    </>
  ),
  'bg-flammes': (id) => (
    <>
      <linearGradient id={id} x1="0" y1="1" x2="0" y2="0">
        <stop offset="0" stopColor="#DC2626" />
        <stop offset="1" stopColor="#FDBA74" />
      </linearGradient>
      <rect width="120" height="120" fill={`url(#${id})`} />
      <path d="M0 120 L8 84 L18 108 L30 72 L42 106 L56 78 L68 108 L82 70 L94 106 L106 82 L120 112 V120 Z" fill="#F97316" opacity="0.7" />
    </>
  ),
  'bg-or': (id) => (
    <>
      <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#FEF3C7" />
        <stop offset="0.5" stopColor="#FBBF24" />
        <stop offset="1" stopColor="#B7791F" />
      </linearGradient>
      <rect width="120" height="120" fill={`url(#${id})`} />
    </>
  ),
  'bg-rose': () => <rect width="120" height="120" fill="#FBCFE8" />,
  'bg-citron': () => <rect width="120" height="120" fill="#FEF08A" />,
  'bg-points': () => (
    <>
      <rect width="120" height="120" fill="#FDE68A" />
      {[0, 1, 2, 3, 4, 5].flatMap((r) =>
        [0, 1, 2, 3, 4, 5].map((c) => <circle key={`${r}-${c}`} cx={10 + c * 20 + (r % 2) * 10} cy={10 + r * 20} r="4" fill="#FCD34D" />),
      )}
    </>
  ),
  'bg-ocean': (id) => (
    <>
      <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#A5F3FC" />
        <stop offset="1" stopColor="#0EA5E9" />
      </linearGradient>
      <rect width="120" height="120" fill={`url(#${id})`} />
      <path d="M0 96 Q15 88 30 96 T60 96 T90 96 T120 96 V120 H0 Z" fill="#0284C7" opacity="0.65" />
      <path d="M0 108 Q15 100 30 108 T60 108 T90 108 T120 108 V120 H0 Z" fill="#0369A1" opacity="0.75" />
    </>
  ),
  'bg-neige': (id) => (
    <>
      <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#BFDBFE" />
        <stop offset="1" stopColor="#F1F5F9" />
      </linearGradient>
      <rect width="120" height="120" fill={`url(#${id})`} />
      {[[10, 12, 2.4], [30, 28, 1.8], [52, 8, 2.2], [74, 22, 1.6], [96, 10, 2.4], [110, 34, 1.8], [18, 52, 1.6], [104, 60, 2], [8, 84, 2], [112, 90, 1.6], [24, 106, 2.2], [92, 108, 2]].map(([x, y, r]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r={r} fill="#fff" />
      ))}
      <path d="M0 112 Q30 100 60 108 T120 106 V120 H0 Z" fill="#fff" />
    </>
  ),
  'bg-coucher': (id) => (
    <>
      <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#7C3AED" />
        <stop offset="0.55" stopColor="#F472B6" />
        <stop offset="1" stopColor="#FB923C" />
      </linearGradient>
      <rect width="120" height="120" fill={`url(#${id})`} />
      <circle cx="60" cy="104" r="24" fill="#FDE68A" opacity="0.92" />
    </>
  ),
  'bg-circuit': () => (
    <>
      <rect width="120" height="120" fill="#0F172A" />
      <g stroke="#22D3EE" strokeWidth="1.4" fill="none" opacity="0.45" strokeLinecap="round">
        <path d="M0 20 H24 L34 30 H60" />
        <path d="M120 28 H96 L86 18 H70" />
        <path d="M0 96 H18 L28 106 H52" />
        <path d="M120 100 H100 L90 110 H72" />
        <path d="M14 0 V14 M106 0 V10 M10 120 V110 M110 120 V114" />
      </g>
      {[[60, 30], [70, 18], [52, 106], [72, 110], [24, 20], [96, 28]].map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="2.4" fill="#22D3EE" opacity="0.7" />
      ))}
    </>
  ),
  'bg-espace': (id) => (
    <>
      <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#0B1026" />
        <stop offset="1" stopColor="#312E81" />
      </linearGradient>
      <rect width="120" height="120" fill={`url(#${id})`} />
      {[[12, 14, 1.4], [40, 8, 1], [66, 20, 1.2], [20, 40, 1], [104, 52, 1.4], [8, 78, 1.2], [100, 96, 1], [30, 104, 1.4], [78, 110, 1]].map(([x, y, r]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r={r} fill="#FEF3C7" />
      ))}
      <circle cx="98" cy="24" r="10" fill="#F28C1B" />
      <ellipse cx="98" cy="24" rx="16" ry="4" fill="none" stroke="#FDBA74" strokeWidth="1.8" transform="rotate(-20 98 24)" />
    </>
  ),
};

const TORSO = 'M16 120 C16 94 36 84 60 84 C84 84 104 94 104 120 Z';

interface OutfitProps {
  skin: string;
  clip: string;
}

/** Tenues : `behind` est dessiné derrière le corps (cape), `front` par-dessus. */
const OUTFITS: Record<string, { behind?: ReactNode; front: (p: OutfitProps) => ReactNode }> = {
  'outfit-tshirt': {
    front: () => (
      <>
        <path d={TORSO} fill="#F28C1B" />
        <path d="M46 84 Q60 99 74 84 Z" fill="#000" opacity="0.14" />
      </>
    ),
  },
  'outfit-sweat': {
    front: () => (
      <>
        <path d={TORSO} fill="#64748B" />
        <path d="M38 87 Q60 112 82 87 Q78 79 60 79 Q42 79 38 87 Z" fill="#4B5A6E" />
        <path d="M46 86 Q60 100 74 86 Z" fill="#000" opacity="0.16" />
        <path d="M54 97 V111 M66 97 V111" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
        <rect x="40" y="107" width="40" height="13" rx="5" fill="#000" opacity="0.14" />
      </>
    ),
  },
  'outfit-costume': {
    front: () => (
      <>
        <path d={TORSO} fill="#1F2937" />
        <path d="M47 84 L60 108 L73 84 Z" fill="#fff" />
        <path d="M56 90 H64 L66 111 L60 117 L54 111 Z" fill="#DC2626" />
        <path d="M47 84 L58 112 M73 84 L62 112" stroke="#0F172A" strokeWidth="2" />
      </>
    ),
  },
  'outfit-blouse': {
    front: () => (
      <>
        <path d={TORSO} fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="1.5" />
        <path d="M46 84 L56 100 L60 88 Z M74 84 L64 100 L60 88 Z" fill="#E2E8F0" stroke="#CBD5E1" strokeWidth="1.2" />
        <rect x="74" y="102" width="15" height="13" rx="2" fill="none" stroke="#CBD5E1" strokeWidth="1.5" />
        <path d="M80 99 V106" stroke="#2563EB" strokeWidth="2" strokeLinecap="round" />
      </>
    ),
  },
  'outfit-armure': {
    front: () => (
      <>
        <path d={TORSO} fill="#94A3B8" />
        <ellipse cx="25" cy="100" rx="13" ry="9" fill="#CBD5E1" stroke="#64748B" strokeWidth="1.5" />
        <ellipse cx="95" cy="100" rx="13" ry="9" fill="#CBD5E1" stroke="#64748B" strokeWidth="1.5" />
        <path d="M44 86 Q60 96 76 86 L76 120 L44 120 Z" fill="#B6C2D1" stroke="#64748B" strokeWidth="1.5" />
        <path d="M60 94 L67 104 L60 114 L53 104 Z" fill="#F28C1B" />
        <circle cx="48" cy="92" r="1.8" fill="#64748B" />
        <circle cx="72" cy="92" r="1.8" fill="#64748B" />
      </>
    ),
  },
  'outfit-cape': {
    behind: (
      <>
        <path d="M6 120 C10 94 28 78 60 76 C92 78 110 94 114 120 Z" fill="#DC2626" />
        <path d="M6 120 C20 108 34 104 60 104 C86 104 100 108 114 120 Z" fill="#F28C1B" opacity="0.9" />
      </>
    ),
    front: () => (
      <>
        <path d={TORSO} fill="#374151" />
        <circle cx="60" cy="88" r="4.5" fill="#F2B01E" stroke="#B7791F" strokeWidth="1.2" />
      </>
    ),
  },
  'outfit-maillot': {
    front: ({ clip }) => (
      <>
        <path d={TORSO} fill="#16A34A" />
        <clipPath id={clip}>
          <path d={TORSO} />
        </clipPath>
        <g clipPath={`url(#${clip})`}>
          {[28, 52, 76, 100].map((x) => (
            <rect key={x} x={x - 6} y="80" width="12" height="40" fill="#fff" opacity="0.9" />
          ))}
        </g>
        <path d="M46 84 Q60 98 74 84 Z" fill="#000" opacity="0.18" />
        <text x="60" y="116" textAnchor="middle" fontSize="15" fontWeight="800" fill="#14532D" fontFamily="Poppins, sans-serif">
          10
        </text>
      </>
    ),
  },
  'outfit-salopette': {
    front: () => (
      <>
        <path d={TORSO} fill="#FBBF24" />
        <path d="M44 86 L52 88 L50 104 L40 104 Z M76 86 L68 88 L70 104 L80 104 Z" fill="#3B82F6" />
        <path d="M37 100 H83 L88 120 H32 Z" fill="#3B82F6" />
        <rect x="53" y="106" width="14" height="9" rx="1.5" fill="none" stroke="#2563EB" strokeWidth="1.6" />
        <circle cx="45" cy="101" r="2.2" fill="#FACC15" />
        <circle cx="75" cy="101" r="2.2" fill="#FACC15" />
      </>
    ),
  },
  'outfit-noel': {
    front: () => (
      <>
        <path d={TORSO} fill="#DC2626" />
        <path d="M46 84 Q60 99 74 84 Z" fill="#7F1D1D" opacity="0.5" />
        <path
          d={`M16 104 ${Array.from({ length: 11 }, (_, i) => `L${24 + i * 8} ${i % 2 ? 104 : 98}`).join(' ')} V108 H16 Z`}
          fill="#fff"
        />
        {[[34, 114], [60, 116], [86, 114], [47, 110], [73, 110]].map(([x, y]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="2.2" fill="#fff" />
        ))}
      </>
    ),
  },
  'outfit-code': {
    front: () => (
      <>
        <path d={TORSO} fill="#1E293B" />
        <path d="M46 84 Q60 99 74 84 Z" fill="#000" opacity="0.3" />
        <text x="60" y="110" textAnchor="middle" fontSize="15" fontWeight="800" fill="#F28C1B" fontFamily="ui-monospace, Consolas, monospace">
          {'</>'}
        </text>
      </>
    ),
  },
  'outfit-toge': {
    front: () => (
      <>
        <path d={TORSO} fill="#111827" />
        <path d="M48 85 L43 120 H53 L58 90 Z M72 85 L77 120 H67 L62 90 Z" fill="#FACC15" />
        <path d="M46 84 Q60 99 74 84 Z" fill="#000" opacity="0.35" />
      </>
    ),
  },
  'outfit-astronaute': {
    front: () => (
      <>
        <path d={TORSO} fill="#F1F5F9" stroke="#CBD5E1" strokeWidth="1.5" />
        <rect x="45" y="99" width="30" height="15" rx="3.5" fill="#CBD5E1" />
        <circle cx="52" cy="106" r="2.3" fill="#EF4444" />
        <circle cx="60" cy="106" r="2.3" fill="#3B82F6" />
        <circle cx="68" cy="106" r="2.3" fill="#22C55E" />
        <circle cx="28" cy="106" r="5.5" fill="#F28C1B" />
        <path d="M44 84 Q60 94 76 84" stroke="#94A3B8" strokeWidth="4" fill="none" strokeLinecap="round" />
      </>
    ),
  },
  'outfit-tablier': {
    front: () => (
      <>
        <path d={TORSO} fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="1.5" />
        <path d="M46 86 L74 86 L86 120 H34 Z" fill="#0EA5A4" />
        <path d="M46 86 L40 92 M74 86 L80 92" stroke="#0B7F7E" strokeWidth="2.4" strokeLinecap="round" />
        <rect x="50" y="104" width="20" height="11" rx="2" fill="#0B7F7E" opacity="0.55" />
      </>
    ),
  },
};

/**
 * Chapeaux. La tête est un cercle (centre 60,50, rayon 28, sommet à y = 22, yeux vers y = 48-56) :
 * chaque chapeau doit recouvrir tout le haut du crâne (sommet et côtés jusqu'à y ≈ 40) sans cacher les yeux.
 */
const HATS: Record<string, () => ReactNode> = {
  'hat-aucun': () => null,
  'hat-casquette': () => (
    <>
      <clipPath id="clip-casquette">
        <path d="M30 42 C28 6 92 6 90 42 Z" />
      </clipPath>
      <path d="M30 42 C28 6 92 6 90 42 Z" fill="#2563EB" />
      {/* coutures : découpées dans le dôme pour ne pas dépasser */}
      <g clipPath="url(#clip-casquette)" stroke="#1D4ED8" strokeWidth="1.2" fill="none" opacity="0.6">
        <path d="M60 10 V42" />
        <path d="M47 10 Q41 26 40 42 M73 10 Q79 26 80 42" />
      </g>
      <circle cx="60" cy="13" r="2.8" fill="#1E40AF" />
      {/* visière vue de face */}
      <path d="M28 40 Q60 33 92 40 Q86 48 60 48 Q34 48 28 40 Z" fill="#1D4ED8" />
    </>
  ),
  'hat-bonnet': () => (
    <>
      <clipPath id="clip-bonnet">
        <path d="M29 40 C26 4 94 4 91 40 Z" />
      </clipPath>
      <path d="M29 40 C26 4 94 4 91 40 Z" fill="#DC2626" />
      {/* côtes du tricot : découpées dans le dôme pour ne pas dépasser */}
      <g clipPath="url(#clip-bonnet)" stroke="#B91C1C" strokeWidth="1.4" fill="none" opacity="0.7">
        <path d="M60 4 V40" />
        <path d="M46 6 Q40 22 39 40 M74 6 Q80 22 81 40" />
      </g>
      <rect x="27" y="34" width="66" height="12" rx="6" fill="#B91C1C" />
      <circle cx="60" cy="9" r="7" fill="#fff" />
    </>
  ),
  'hat-diplome': () => (
    <>
      {/* calotte sous la planche : couvre le haut du crâne */}
      <path d="M32 40 C30 16 90 16 88 40 Q60 48 32 40 Z" fill="#1F2937" />
      <path d="M16 26 L60 9 L104 26 L60 43 Z" fill="#111827" />
      <path d="M16 26 L60 43 L104 26 L104 29 L60 47 L16 29 Z" fill="#0B1220" />
      <path d="M60 26 L94 28 L94 46" stroke="#F2B01E" strokeWidth="2" fill="none" strokeLinecap="round" />
      <circle cx="94" cy="48" r="3.4" fill="#F2B01E" />
      <circle cx="60" cy="26" r="2.4" fill="#F2B01E" />
    </>
  ),
  'hat-casque-duel': () => (
    <>
      <path d="M52 14 Q56 -2 82 6 Q68 8 66 17 Z" fill="#DC2626" />
      {/* calotte, puis protège-joues ; le visage reste dégagé entre x = 36 et 84 sous y = 44 */}
      <path d="M28 54 C24 2 96 2 92 54 L84 54 L84 44 L36 44 L36 54 Z" fill="#94A3B8" stroke="#64748B" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M32 40 Q60 30 88 40 V45 H32 Z" fill="#7C8CA1" />
      <rect x="36" y="42" width="48" height="4" rx="2" fill={INK} />
    </>
  ),
  'hat-magicien': () => (
    <>
      <path d="M28 42 L64 3 L92 42 Z" fill="#7C3AED" />
      <path d="M44 24 Q62 30 80 24" stroke="#6D28D9" strokeWidth="1.5" fill="none" />
      <ellipse cx="60" cy="40" rx="42" ry="7" fill="#6D28D9" />
      <rect x="38" y="31" width="44" height="6" rx="2" fill="#FBBF24" />
      <circle cx="62" cy="20" r="2.4" fill="#FDE68A" />
      <circle cx="54" cy="26" r="1.6" fill="#FDE68A" />
      <circle cx="68" cy="13" r="1.6" fill="#FDE68A" />
    </>
  ),
  'hat-couronne': () => (
    <>
      {/* coussin rouge sous la couronne : couvre le crâne entre les pointes */}
      <path d="M34 42 C32 14 88 14 86 42 Z" fill="#DC2626" />
      <path d="M33 43 L28 15 L46 28 L60 8 L74 28 L92 15 L87 43 Z" fill="#F2B01E" stroke="#B7791F" strokeWidth="1.5" strokeLinejoin="round" />
      <rect x="33" y="38" width="54" height="6" fill="#E09F13" />
      <circle cx="60" cy="31" r="3.4" fill="#EF4444" />
      <circle cx="43" cy="35" r="2.6" fill="#3B82F6" />
      <circle cx="77" cy="35" r="2.6" fill="#22C55E" />
    </>
  ),
  'hat-beret': () => (
    <>
      <ellipse cx="62" cy="28" rx="34" ry="15" fill="#C0392B" />
      <path d="M32 33 Q62 46 92 33" stroke="#922B21" strokeWidth="3" fill="none" strokeLinecap="round" />
      <rect x="60" y="9" width="4" height="7" rx="2" fill="#922B21" />
    </>
  ),
  'hat-noel': () => (
    <>
      {/* corps rouge : couvre tout le haut du crâne, puis queue qui retombe sur le côté avec son pompon */}
      <path d="M29 42 C26 6 94 6 91 40 Z" fill="#DC2626" />
      <path d="M60 13 Q93 9 93 37" stroke="#DC2626" strokeWidth="11" fill="none" strokeLinecap="round" />
      {/* plis et reflets */}
      <path d="M42 36 Q48 22 62 16" stroke="#B91C1C" strokeWidth="2.2" fill="none" strokeLinecap="round" opacity="0.55" />
      <path d="M68 26 Q84 22 89 36" stroke="#B91C1C" strokeWidth="2" fill="none" strokeLinecap="round" opacity="0.5" />
      <path d="M38 24 Q44 14 56 12" stroke="#F87171" strokeWidth="2.6" fill="none" strokeLinecap="round" opacity="0.7" />
      {/* bande de fourrure : bord ondulé, ombre sous le bord */}
      <rect x="26" y="33" width="68" height="11" rx="5.5" fill="#fff" />
      {[32, 40, 48, 56, 64, 72, 80, 88].map((x) => (
        <circle key={x} cx={x} cy="43" r="4.2" fill="#fff" />
      ))}
      <path d="M30 40 Q60 44 90 40" stroke="#E2E8F0" strokeWidth="2" fill="none" strokeLinecap="round" />
      {/* pompon duveteux */}
      <circle cx="93" cy="42" r="6.8" fill="#fff" />
      <circle cx="88.6" cy="40" r="4.2" fill="#fff" />
      <circle cx="97.6" cy="40" r="4.2" fill="#fff" />
      <circle cx="93" cy="47" r="4.2" fill="#fff" />
      <circle cx="91" cy="40" r="2" fill="#E2E8F0" opacity="0.8" />
    </>
  ),
  'hat-toque': () => (
    <>
      <circle cx="42" cy="28" r="12" fill="#fff" stroke="#CBD5E1" strokeWidth="1.5" />
      <circle cx="78" cy="28" r="12" fill="#fff" stroke="#CBD5E1" strokeWidth="1.5" />
      <circle cx="60" cy="21" r="14" fill="#fff" stroke="#CBD5E1" strokeWidth="1.5" />
      <rect x="34" y="28" width="52" height="17" fill="#fff" />
      <path d="M34 30 V44 M86 30 V44" stroke="#CBD5E1" strokeWidth="1.5" />
      <rect x="34" y="38" width="52" height="7" rx="1.5" fill="#F1F5F9" stroke="#CBD5E1" strokeWidth="1.5" />
    </>
  ),
  'hat-pirate': () => (
    <>
      <path d="M16 40 Q38 6 60 12 Q82 6 104 40 Q82 31 60 35 Q38 31 16 40 Z" fill="#1F2937" stroke="#F2B01E" strokeWidth="2" strokeLinejoin="round" />
      <circle cx="60" cy="23" r="4.6" fill="#fff" />
      <path d="M54 29 L66 35 M66 29 L54 35" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="58.4" cy="22.6" r="1" fill="#1F2937" />
      <circle cx="61.6" cy="22.6" r="1" fill="#1F2937" />
    </>
  ),
  'hat-cowboy': () => (
    <>
      <path d="M35 42 C32 14 46 8 60 13 C74 8 88 14 85 42 Z" fill="#D9A55F" />
      <path d="M36 35 Q60 41 84 35 V40 Q60 46 36 40 Z" fill="#7C4A21" />
      <path d="M10 36 Q24 48 60 46 Q96 48 110 36 Q100 32 92 38 Q60 43 28 38 Q20 32 10 36 Z" fill="#C28E4B" />
    </>
  ),
  'hat-chantier': () => (
    <>
      <clipPath id="clip-chantier">
        <path d="M30 44 C28 10 92 10 90 44 Z" />
      </clipPath>
      <path d="M30 44 C28 10 92 10 90 44 Z" fill="#FACC15" />
      <g clipPath="url(#clip-chantier)">
        <rect x="54" y="8" width="12" height="38" fill="#FDE047" />
        <path d="M54 8 V44 M66 8 V44" stroke="#EAB308" strokeWidth="1.2" />
      </g>
      <rect x="24" y="40" width="72" height="6" rx="3" fill="#EAB308" />
    </>
  ),
  'hat-casque-audio': () => (
    <>
      <path d="M31 56 C28 4 92 4 89 56" stroke="#1F2937" strokeWidth="5" fill="none" strokeLinecap="round" />
      <rect x="22" y="46" width="13" height="20" rx="5" fill="#EF4444" />
      <rect x="85" y="46" width="13" height="20" rx="5" fill="#EF4444" />
      <rect x="22" y="46" width="5" height="20" rx="2.5" fill="#B91C1C" />
      <rect x="93" y="46" width="5" height="20" rx="2.5" fill="#B91C1C" />
    </>
  ),
  'hat-lauriers': () => (
    <>
      {/* feuilles réparties sur un arc autour du haut de la tête, la tête reste visible */}
      {[-170, -150, -130, -110, -90, -70, -50, -30, -10].map((deg) => {
        const rad = (deg * Math.PI) / 180;
        const x = 60 + 31 * Math.cos(rad);
        const y = 50 + 31 * Math.sin(rad);
        return <ellipse key={deg} cx={x} cy={y} rx="6.5" ry="3.2" fill="#4D9A3A" stroke="#357A26" strokeWidth="0.8" transform={`rotate(${deg + 90} ${x} ${y})`} />;
      })}
    </>
  ),
};

const hasImage = (id: string) => IMAGE_LAYERS.has(id);
const LayerImage = ({ id }: { id: string }) => <image href={`/cosmetics/${id}.webp`} x="0" y="0" width="120" height="120" />;

export default function Character({
  skin,
  hat,
  outfit,
  background = 'bg-gris',
  focus = 'full',
  className = 'h-full w-full',
  label,
}: {
  skin: string;
  hat: string;
  outfit: string;
  /** Fond ; gris par défaut. */
  background?: string;
  focus?: CharacterFocus;
  className?: string;
  /** Description pour les lecteurs d'écran ; sans elle, le dessin est décoratif. */
  label?: string;
}) {
  const clip = useId();
  const def = SKINS[skin] ?? SKINS['skin-classique'];
  const color = def.color;
  const tenue = OUTFITS[outfit] ?? OUTFITS['outfit-tshirt'];
  const chapeau = HATS[hat] ?? HATS['hat-aucun'];
  const fond = BACKGROUNDS[background] ?? BACKGROUNDS['bg-gris'];

  return (
    <svg
      viewBox={VIEWBOX[focus]}
      className={className}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {/* Ordre des couches : fond, derrière du corps, cou, tenue, tête, chapeau. Une image remplace le dessin de sa couche. */}
      {hasImage(background) ? <LayerImage id={background} /> : fond(`${clip}-fond`)}
      {!hasImage(outfit) && tenue.behind}
      {!hasImage(skin) && (
        <>
          <rect x="52" y="72" width="16" height="16" fill={def.neck ?? color} />
          <rect x="52" y="72" width="16" height="16" fill="#000" opacity="0.12" />
        </>
      )}
      {hasImage(outfit) ? <LayerImage id={outfit} /> : tenue.front({ skin: color, clip })}
      {hasImage(skin) ? (
        <LayerImage id={skin} />
      ) : (FACES[skin] ?? ((c: string) => <DefaultHead color={c} />))(color)}
      {hasImage(hat) ? <LayerImage id={hat} /> : chapeau()}
    </svg>
  );
}
