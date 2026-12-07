import { getToken } from '../api';

/**
 * Réduit une photo avant l'envoi : 1 800 px de grand côté suffisent pour lire une écriture au tableau, et l'image passe
 * de plusieurs mégaoctets à quelques centaines de kilooctets. Renvoie une adresse « data:image/jpeg;base64,… ».
 */
export async function toJpeg(file: Blob, maxSide = 1800, quality = 0.85): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Ce navigateur ne sait pas préparer l’image.');
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', quality);
}

/**
 * Envoie une requête et lit la réponse au fil de l'eau (événements « data: {…} » séparés par une ligne vide), pour afficher
 * chaque étape d'un long traitement dès qu'elle est franchie.
 */
export async function postStream<T>(path: string, body: unknown, onEvent: (event: T) => void): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken() ?? ''}` },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error('Serveur injoignable.');
  }
  if (!res.ok || !res.body) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error ?? (res.status === 413 ? 'Image trop lourde pour le serveur.' : 'Erreur du serveur.'));
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let cut: number;
    while ((cut = buffer.indexOf('\n\n')) >= 0) {
      const line = buffer.slice(0, cut).split('\n').find((l) => l.startsWith('data: '));
      buffer = buffer.slice(cut + 2);
      if (line) onEvent(JSON.parse(line.slice(6)) as T);
    }
  }
}
