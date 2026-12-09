// Arène générée à partir d'un schéma (photo du tableau ou texte) : routes de l'enseignant.
//
//   POST /arena/generate         lit le schéma, invente données et défis, vérifie chaque solution ; raconte l'avancement en direct
//   POST /arena/generated        relit la séance validée par l'enseignant, enregistre les défis et ouvre la salle
//   POST|GET /arena/generate/photo   boîte de dépôt : la photo prise avec le téléphone arrive sur l'écran du vidéoprojecteur
//
// Les défis générés sont enregistrés en brouillon : ils servent à l'arène sans apparaître au catalogue des étudiants.
import type { Request } from 'express';
import { Router } from 'express';
import { openSession, timeLimitOf } from './arena.js';
import { requireAuth } from './auth.js';
import { prisma } from './db.js';
import { GenerationError, generateDraft, parseImage, validateDraft, type Level } from './generator.js';
import { generate, providerInUse } from './llm.js';

export const arenaGenRouter = Router();

const hostOnly = requireAuth('TEACHER', 'ADMIN');
const userOf = (req: Request) => req.auth!.sub;

const PER_HOUR = 12; // générations par enseignant et par heure : le quota du fournisseur d'IA est partagé
const recent = new Map<number, number[]>();

const POINTS: Record<Level, number> = { EASY: 40, MEDIUM: 70, HARD: 100 };
const MINUTES: Record<Level, number> = { EASY: 10, MEDIUM: 15, HARD: 20 };

/** L'IA est-elle activée sur ce serveur ? (L'écran l'annonce avant que l'enseignant ne prenne sa photo.) */
arenaGenRouter.get('/arena/generate/info', hostOnly, (_req, res) => {
  res.json({ enabled: Boolean(providerInUse()) });
});

arenaGenRouter.post('/arena/generate', hostOnly, async (req, res) => {
  const image = req.body?.image ? parseImage(req.body.image) : null;
  const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 4000) : '';
  if (req.body?.image && !image) {
    res.status(400).json({ error: 'Image illisible : envoie un JPEG, un PNG ou un WebP de 4 Mo au plus.' });
    return;
  }
  if (!image && text.length < 5) {
    res.status(400).json({ error: 'Ajoute une photo du schéma, ou décris-le en texte.' });
    return;
  }
  if (!providerInUse()) {
    res.status(503).json({ error: 'L’IA n’est pas activée sur ce serveur (clé GEMINI_API_KEY ou ANTHROPIC_API_KEY manquante).' });
    return;
  }
  const now = Date.now();
  const mine = (recent.get(userOf(req)) ?? []).filter((t) => now - t < 3_600_000);
  if (mine.length >= PER_HOUR) {
    res.status(429).json({ error: `Tu as déjà lancé ${PER_HOUR} générations cette heure-ci. Réessaie un peu plus tard.` });
    return;
  }
  mine.push(now);
  recent.set(userOf(req), mine);

  // Réponse en flux (même format que l'arène) : chaque étape s'affiche dès qu'elle est franchie.
  res.status(200).set({
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();
  const send = (event: object) => res.write(`data: ${JSON.stringify(event)}\n\n`);
  const beat = setInterval(() => res.write(': ping\n\n'), 10_000); // un appel au modèle peut durer : nginx coupe un flux silencieux

  try {
    const draft = await generateDraft(
      { image: image ?? undefined, text, count: Number(req.body?.count) || 5 },
      // Une surcharge passagère du fournisseur ne doit pas faire échouer la séance : deux nouveaux essais avant d'abandonner.
      (system, turns, maxTokens, schema) => generate(system, turns, maxTokens, schema, { timeoutMs: 90_000, retries: 2, temperature: 0.4 }), // 0,4 : moins de fautes de frappe dans les titres
      (progress) => send({ type: 'progress', ...progress }),
    );
    send({ type: 'done', draft });
  } catch (e) {
    send({ type: 'error', text: e instanceof GenerationError ? e.message : 'L’IA est momentanément indisponible. Réessaie dans un instant.' });
  } finally {
    clearInterval(beat);
    res.end();
  }
});

arenaGenRouter.post('/arena/generated', hostOnly, async (req, res) => {
  const draft = validateDraft(req.body);
  if ('error' in draft) {
    res.status(400).json({ error: draft.error });
    return;
  }
  const created = await prisma.$transaction(
    draft.challenges.map((c) =>
      prisma.challenge.create({
        data: {
          title: c.title,
          statement: c.statement,
          type: 'SQL',
          subject: 'DATABASES',
          difficulty: c.difficulty,
          minutes: MINUTES[c.difficulty],
          basePoints: POINTS[c.difficulty],
          status: 'DRAFT', // utilisable en arène, absent du catalogue tant qu'il n'est pas publié
          authorId: userOf(req),
          setupSql: draft.setupSql,
          solutionSql: c.solutionSql,
          starterCode: 'SELECT ',
          settings: { generated: true },
        },
        select: { id: true },
      }),
    ),
  );
  const code = await openSession(userOf(req), created.map((c) => c.id), timeLimitOf(req.body?.timeLimitSec));
  if (!code) {
    res.status(503).json({ error: 'Impossible de créer la salle. Réessaie.' });
    return;
  }
  res.status(201).json({ code });
});

// ───────────── Boîte de dépôt : du téléphone à l'écran ─────────────

const INBOX_TTL = 600_000;
/** Dernière photo déposée par chaque enseignant, en mémoire et pour dix minutes : elle n'est remise qu'une fois. */
const inbox = new Map<number, { image: string; at: number }>();

arenaGenRouter.post('/arena/generate/photo', hostOnly, (req, res) => {
  if (!parseImage(req.body?.image)) {
    res.status(400).json({ error: 'Image illisible : envoie un JPEG, un PNG ou un WebP de 4 Mo au plus.' });
    return;
  }
  for (const [id, entry] of inbox) if (Date.now() - entry.at > INBOX_TTL) inbox.delete(id);
  inbox.set(userOf(req), { image: req.body.image as string, at: Date.now() });
  res.json({ ok: true });
});

arenaGenRouter.get('/arena/generate/photo', hostOnly, (req, res) => {
  const entry = inbox.get(userOf(req));
  inbox.delete(userOf(req));
  res.json({ image: entry && Date.now() - entry.at <= INBOX_TTL ? entry.image : null });
});
