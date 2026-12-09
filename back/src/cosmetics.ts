// Routes du personnage : lecture du catalogue (avec ce qui est débloqué) et enregistrement du choix.
import { Router } from 'express';
import { requireAuth } from './auth.js';
import { syncBadges } from './badges.js';
import {
  CATALOG,
  CATEGORIES,
  checkSelection,
  effectiveSelection,
  isUnlocked,
  unlockHint,
  type Selection,
  type UnlockContext,
} from './cosmeticsCatalog.js';
import { prisma } from './db.js';
import { levelOf } from './format.js';

async function contextFor(userId: number, xp: number) {
  const states = await syncBadges(userId);
  const ctx: UnlockContext = { level: levelOf(xp), badges: new Set(states.filter((s) => s.earned).map((s) => s.slug)) };
  return { ctx, badgeNames: new Map(states.map((s) => [s.slug, s.name])) };
}

export const cosmeticsRouter = Router();

async function payload(userId: number) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const { ctx, badgeNames } = await contextFor(userId, user.xp);
  return {
    selected: effectiveSelection({ skin: user.skinId, hat: user.hatId, outfit: user.outfitId, background: user.backgroundId }),
    showCharacter: user.showCharacter,
    hasPhoto: Boolean(user.avatarUrl),
    level: ctx.level,
    items: CATALOG.map((c) => ({
      id: c.id,
      category: c.category,
      name: c.name,
      unlocked: isUnlocked(c, ctx),
      hint: unlockHint(c, badgeNames),
    })),
  };
}

cosmeticsRouter.get('/cosmetics', requireAuth('STUDENT'), async (req, res) => {
  res.json(await payload(req.auth!.sub));
});

/** Enregistre le personnage : { skin?, hat?, outfit?, background?, showCharacter? }. */
cosmeticsRouter.put('/cosmetics', requireAuth('STUDENT'), async (req, res) => {
  const userId = req.auth!.sub;
  const body = (req.body ?? {}) as Record<string, unknown>;
  const sel: Partial<Selection> = {};
  for (const category of CATEGORIES) {
    if (body[category] === undefined) continue;
    if (typeof body[category] !== 'string') {
      res.status(400).json({ error: 'Choix invalide.' });
      return;
    }
    sel[category] = body[category] as string;
  }
  if (body.showCharacter !== undefined && typeof body.showCharacter !== 'boolean') {
    res.status(400).json({ error: 'Choix invalide.' });
    return;
  }

  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const { ctx } = await contextFor(userId, user.xp);
  const error = checkSelection(sel, ctx);
  if (error) {
    res.status(400).json({ error });
    return;
  }

  await prisma.user.update({
    where: { id: userId },
    data: {
      ...(sel.skin ? { skinId: sel.skin } : {}),
      ...(sel.hat ? { hatId: sel.hat } : {}),
      ...(sel.outfit ? { outfitId: sel.outfit } : {}),
      ...(sel.background ? { backgroundId: sel.background } : {}),
      ...(typeof body.showCharacter === 'boolean' ? { showCharacter: body.showCharacter } : {}),
    },
  });
  res.json(await payload(userId));
});
