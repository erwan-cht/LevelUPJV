// Fichiers joints à une question de l'assistant : images (transmises au modèle), PDF (texte extrait), code et texte.
// Le navigateur les envoie en base64 dans le JSON du message ; rien n'est gardé sur le serveur.
import { extractPages } from './courseStore.js';
import type { Image } from './llm.js';

export const MAX_FILES = 3;
const MB = 1024 * 1024;
const MAX_IMAGE = 5 * MB;
const MAX_PDF = 10 * MB;
const MAX_TEXT_FILE = 300 * 1024;
/** Texte gardé par fichier (le reste est coupé) : un fichier ne doit pas noyer le cours dans le contexte du modèle. */
const MAX_TEXT = 20_000;

/** Extensions de fichiers texte acceptées (code, données, notes). */
const TEXT_EXT = /\.(txt|md|sql|py|js|mjs|ts|tsx|jsx|html?|css|java|c|h|cpp|hpp|cs|php|rb|go|rs|kt|sh|bat|ps1|json|xml|ya?ml|csv|ini|conf|log)$/i;
const IMAGE_MIME: Record<string, Image['mime']> = { 'image/png': 'image/png', 'image/jpeg': 'image/jpeg', 'image/jpg': 'image/jpeg', 'image/webp': 'image/webp' };

export interface ReadFiles {
  texts: { name: string; text: string }[];
  images: Image[];
}

/** Signature des images acceptées : on ne fait pas confiance au type annoncé par le navigateur. */
function imageKind(bytes: Buffer): Image['mime'] | null {
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.subarray(0, 4).toString('latin1') === 'RIFF' && bytes.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  return null;
}

const cut = (t: string) => (t.length > MAX_TEXT ? `${t.slice(0, MAX_TEXT)}\n[… fichier coupé : seuls les ${MAX_TEXT / 1000} 000 premiers caractères sont lus]` : t);
const sizeMb = (n: number) => `${Math.round(n / MB)} Mo`;

/** Lit les fichiers joints ; renvoie le premier problème, en clair, s'il y en a un. */
export async function readAttachments(raw: unknown): Promise<ReadFiles | { error: string }> {
  const out: ReadFiles = { texts: [], images: [] };
  if (!Array.isArray(raw)) return out;
  if (raw.length > MAX_FILES) return { error: `Tu peux joindre ${MAX_FILES} fichiers au plus.` };

  for (const f of raw) {
    if (typeof f?.name !== 'string' || typeof f?.data !== 'string') return { error: 'Un fichier joint est illisible.' };
    const name = f.name.replace(/[\r\n]/g, ' ').slice(0, 120);
    const mime = typeof f.mime === 'string' ? f.mime.toLowerCase() : '';
    // Taille décodée estimée avant de décoder : 4 caractères base64 = 3 octets.
    const size = Math.floor((f.data.length * 3) / 4);

    if (IMAGE_MIME[mime] || /\.(png|jpe?g|webp)$/i.test(name)) {
      if (size > MAX_IMAGE) return { error: `« ${name} » dépasse ${sizeMb(MAX_IMAGE)}.` };
      const kind = imageKind(Buffer.from(f.data, 'base64'));
      if (!kind) return { error: `« ${name} » n’est pas une image PNG, JPEG ou WebP lisible.` };
      out.images.push({ mime: kind, data: f.data });
    } else if (mime === 'application/pdf' || /\.pdf$/i.test(name)) {
      if (size > MAX_PDF) return { error: `« ${name} » dépasse ${sizeMb(MAX_PDF)}.` };
      const bytes = Buffer.from(f.data, 'base64');
      if (bytes.subarray(0, 5).toString('latin1') !== '%PDF-') return { error: `« ${name} » n’est pas un PDF lisible.` };
      let pages: string[];
      try {
        pages = await extractPages(new Uint8Array(bytes));
      } catch {
        return { error: `« ${name} » n’est pas un PDF lisible.` };
      }
      const text = pages.map((t, i) => `[page ${i + 1}]\n${t}`).join('\n\n');
      if (pages.join('').trim().length < 20) return { error: `« ${name} » ne contient pas de texte (PDF scanné ?) : envoie plutôt une capture d’écran.` };
      out.texts.push({ name, text: cut(text) });
    } else if (mime.startsWith('text/') || TEXT_EXT.test(name)) {
      if (size > MAX_TEXT_FILE) return { error: `« ${name} » est trop gros (300 Ko au plus pour un fichier texte).` };
      const bytes = Buffer.from(f.data, 'base64');
      if (bytes.includes(0)) return { error: `« ${name} » n’est pas un fichier texte.` };
      out.texts.push({ name, text: cut(bytes.toString('utf-8').replace(/^﻿/, '')) });
    } else {
      return { error: `« ${name} » : ce type de fichier n’est pas pris en charge (images, PDF, code ou texte).` };
    }
  }
  return out;
}

/** Texte des fichiers à ajouter à la question : chacun délimité, pour que le modèle le lise comme un contenu et non des consignes. */
export function filesBlock(texts: ReadFiles['texts']): string {
  return texts.map((t) => `\n\n--- DÉBUT DU FICHIER JOINT « ${t.name} » ---\n${t.text}\n--- FIN DU FICHIER JOINT « ${t.name} » ---`).join('');
}
