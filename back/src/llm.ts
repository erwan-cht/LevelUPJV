// Accès au modèle de langage, partagé par le tuteur (W-05) et l'assistant de cours.
//
// Fournisseur : Gemini (GEMINI_API_KEY, palier gratuit) ou Claude (ANTHROPIC_API_KEY), au choix via TUTOR_PROVIDER
// (« gemini », « claude » ou « none »). Par défaut, le premier dont la clé est présente.
import Anthropic from '@anthropic-ai/sdk';

/** Image jointe à un message (photo d'un schéma au tableau…) : contenu en base64, sans préfixe « data: ». */
export interface Image {
  mime: 'image/jpeg' | 'image/png' | 'image/webp';
  data: string;
}

export interface Turn {
  role: 'user' | 'assistant';
  content: string;
  /** Images à lire avec le texte (messages de l'utilisateur uniquement). */
  images?: Image[];
}

export interface GenerateOptions {
  /** Délai maximal de l'appel (30 s par défaut). */
  timeoutMs?: number;
  /** Nouveaux essais après une panne passagère du fournisseur (surcharge, quota à la minute, délai dépassé) ; 0 par défaut. */
  retries?: number;
  /** Fantaisie du modèle (Gemini seulement). Par défaut : 0,7 pour une réponse structurée, 0,4 sinon. */
  temperature?: number;
}

/** Pannes qui passent d'elles-mêmes : le fournisseur est surchargé ou a mis trop de temps. */
const TRANSIENT = /\b(429|500|502|503|504)\b|timeout|timed out|aborted|fetch failed/i;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export type Provider = 'gemini' | 'claude';

const CLAUDE_MODEL = 'claude-opus-5-5';
// Identifiant à vérifier dans AI Studio (liste des modèles) : surchargeable sans toucher au code.
const geminiModel = () => process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

/**
 * Modèles Gemini à essayer, dans l'ordre : celui qui est configuré, puis les remplaçants quand il est surchargé (503), que
 * son quota est atteint (429), qu'il a été retiré (404) ou qu'il tarde trop. GEMINI_FALLBACK_MODELS : liste séparée par des
 * virgules, ou « none » pour n'en avoir aucun. Liste par défaut vérifiée le 07/12/2026 (les modèles 2.5 ne sont plus servis).
 */
function geminiModels(): string[] {
  const extra = process.env.GEMINI_FALLBACK_MODELS ?? 'gemini-3.1-flash-lite,gemini-3-flash-preview';
  const fallbacks = extra.trim().toLowerCase() === 'none' ? [] : extra.split(',').map((m) => m.trim()).filter(Boolean);
  return [...new Set([geminiModel(), ...fallbacks])];
}

/** Fournisseur actif : choix explicite, sinon le premier dont la clé est présente ; `null` : pas d'IA. */
export function providerInUse(): Provider | null {
  const wanted = (process.env.TUTOR_PROVIDER ?? '').toLowerCase();
  if (wanted === 'none') return null;
  if (wanted === 'gemini') return process.env.GEMINI_API_KEY ? 'gemini' : null;
  if (wanted === 'claude') return process.env.ANTHROPIC_API_KEY ? 'claude' : null;
  if (process.env.GEMINI_API_KEY) return 'gemini';
  if (process.env.ANTHROPIC_API_KEY) return 'claude';
  return null;
}

/** Gemini : API REST, clé dans l'en-tête (jamais dans l'URL, qui finit dans les journaux). */
async function askGemini(system: string, turns: Turn[], maxTokens: number, schema: object | undefined, timeoutMs: number, temperature?: number): Promise<string | null> {
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: system }] },
    contents: turns.map((t) => ({
      role: t.role === 'assistant' ? 'model' : 'user',
      parts: [...(t.images ?? []).map((i) => ({ inlineData: { mimeType: i.mime, data: i.data } })), { text: t.content }],
    })),
    generationConfig: {
      maxOutputTokens: maxTokens,
      temperature: temperature ?? (schema ? 0.7 : 0.4),
      ...(schema ? { responseMimeType: 'application/json', responseSchema: schema } : {}),
    },
  });
  // Le délai vaut pour l'appel entier, remplaçants compris. Un modèle surchargé répond « 503 » tout de suite, ou ne répond
  // pas : chaque modèle n'a droit qu'à une part du délai (un tiers, 8 s au moins) tant qu'un remplaçant reste à essayer.
  const deadline = Date.now() + timeoutMs;
  const models = geminiModels();
  let res: Response | undefined;
  for (let i = 0; !res; i++) {
    const last = i + 1 >= models.length;
    const left = Math.max(1000, deadline - Date.now());
    try {
      const answer = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(models[i])}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY ?? '' },
        body,
        signal: AbortSignal.timeout(last ? left : Math.min(left, Math.max(8000, timeoutMs / 3))),
      });
      if (answer.ok) {
        res = answer;
        break;
      }
      const detail = `Gemini ${answer.status} : ${(await answer.text()).slice(0, 200)}`;
      if (![503, 429, 404].includes(answer.status) || last) throw new Error(detail);
      console.error(`IA (gemini) : ${models[i]} indisponible (${answer.status}), essai avec ${models[i + 1]}`);
    } catch (e) {
      const slow = e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError');
      if (!slow || last || deadline - Date.now() < 2000) throw e;
      console.error(`IA (gemini) : ${models[i]} trop lent, essai avec ${models[i + 1]}`);
    }
  }
  if (!res) throw new Error('Gemini : aucun modèle n’a répondu.');
  const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] };
  const parts = data.candidates?.[0]?.content?.parts ?? [];
  return (
    parts
      .filter((p) => !p.thought)
      .map((p) => p.text ?? '')
      .join('')
      .trim() || null
  );
}

/** Claude : un refus de sécurité donne `null`. */
async function askClaude(system: string, turns: Turn[], maxTokens: number, schema: object | undefined, timeoutMs: number): Promise<string | null> {
  // Une image précède le texte qui la commente ; les autres messages restent de simples chaînes.
  const messages: Anthropic.Beta.BetaMessageParam[] = turns.map((t) =>
    t.images?.length
      ? {
          role: t.role,
          content: [
            ...t.images.map((i): Anthropic.Beta.BetaImageBlockParam => ({ type: 'image', source: { type: 'base64', media_type: i.mime, data: i.data } })),
            { type: 'text', text: t.content },
          ],
        }
      : { role: t.role, content: t.content },
  );
  const response = await new Anthropic().beta.messages.create(
    {
      model: CLAUDE_MODEL,
      max_tokens: maxTokens,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      thinking: { type: 'adaptive' },
      output_config: { effort: 'low' }, // réponses courtes : inutile de réfléchir longtemps
      system: schema ? `${system}

Réponds uniquement avec un objet JSON valide, sans texte autour ni bloc de code.` : system,
      messages,
    },
    { timeout: timeoutMs },
  );
  if (response.stop_reason === 'refusal') return null;
  return (
    response.content
      .flatMap((b) => (b.type === 'text' ? [b.text] : []))
      .join('\n')
      .trim() || null
  );
}

/**
 * Génère une réponse (si `schema` est donné : du JSON conforme, à analyser avec `parseJson`). `null` : pas de fournisseur configuré, ou réponse vide / refusée.
 * Lève une erreur si l'appel échoue (quota, réseau, clé ou modèle invalide…) : à l'appelant de prévoir un repli.
 */
export async function generate(system: string, turns: Turn[], maxTokens = 2000, schema?: object, options: GenerateOptions = {}): Promise<string | null> {
  const provider = providerInUse();
  if (!provider) return null;
  const timeoutMs = options.timeoutMs ?? 30_000;
  for (let attempt = 0; ; attempt++) {
    try {
      return await (provider === 'gemini' ? askGemini(system, turns, maxTokens, schema, timeoutMs, options.temperature) : askClaude(system, turns, maxTokens, schema, timeoutMs));
    } catch (e) {
      const detail = e instanceof Anthropic.APIError ? `${e.status} ${e.message}` : e instanceof Error ? e.message : String(e);
      if (attempt < (options.retries ?? 0) && TRANSIENT.test(detail)) {
        console.error(`IA (${provider}) : panne passagère, nouvel essai (${attempt + 1})…`);
        await sleep(1500 * (attempt + 1));
        continue;
      }
      console.error(`IA (${provider}) indisponible :`, detail);
      throw new Error(detail);
    }
  }
}

/** Analyse une réponse JSON du modèle, même entourée d'un bloc de code ; `null` si elle n'est pas du JSON valide. */
export function parseJson(text: string | null): unknown {
  if (!text) return null;
  const body = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}
