// Points faibles d'un étudiant et ce qu'on lui recommande pour progresser : défis à faire, quiz sur le bon chapitre, page du
// cours. Le calcul de la maîtrise est dans weakness.ts (sans base, testé).
import { Router } from 'express';
import { requireAuth } from './auth.js';
import { bestPage, courseFor, getCourse, type Course, type Subject } from './courses.js';
import { prisma } from './db.js';
import { difficultyLabel, subjectLabel } from './format.js';
import { sections, type Section } from './quiz.js';
import { addEvidence, challengeEvidence, rankNotions, SQL_NOTIONS, sqlNotions, type Evidence } from './weakness.js';

export const weaknessRouter = Router();

/** Réponses de quiz prises en compte : les 90 derniers jours. */
const QUIZ_WINDOW_MS = 90 * 24 * 3600_000;
/** Points faibles détaillés, avec leurs recommandations. */
const MAX_WEAK = 3;
const DIFFICULTY_ORDER: Record<string, number> = { EASY: 0, MEDIUM: 1, HARD: 2 };

/** Notions d'un défi : ses notions SQL, ou sa matière. */
function notionsOf(c: { type: string; subject: string; solutionSql: string | null }): string[] {
  if (c.type === 'SQL' && c.solutionSql) return sqlNotions(c.solutionSql);
  return [`subject:${c.subject}`];
}

/** Chapitre de quiz d'une page ; une page hors chapitre (chapitre trop court pour un quiz) va au chapitre qui la précède. */
function sectionOf(course: Course, page: number): Section | null {
  const list = sections(course);
  return list.find((s) => page >= s.from && page <= s.to) ?? list.filter((s) => s.from <= page).pop() ?? list[0] ?? null;
}

/** Cours, page et chapitre de quiz pour travailler une notion. */
function studyFor(notion: string): { course: Course; page: number; section: Section | null } | null {
  if (notion.startsWith('quiz:')) {
    const [, slug, range] = notion.split(':');
    const course = getCourse(slug);
    if (!course) return null;
    const from = Number(range.split('-')[0]);
    return { course, page: from, section: sections(course).find((s) => s.id === range) ?? null };
  }
  if (SQL_NOTIONS[notion]) {
    const course = courseFor('DATABASES');
    if (!course) return null;
    const page = bestPage(course, SQL_NOTIONS[notion].search, SQL_NOTIONS[notion].search);
    return { course, page, section: sectionOf(course, page) };
  }
  if (notion.startsWith('subject:')) {
    const course = courseFor(notion.slice(8) as Subject);
    return course && { course, page: 1, section: null };
  }
  return null;
}

weaknessRouter.get('/me/weaknesses', requireAuth('STUDENT'), async (req, res) => {
  const userId = req.auth!.sub;
  const [attempts, examAnswers, quizAnswers, published] = await Promise.all([
    prisma.attempt.findMany({ where: { userId }, select: { challengeId: true, status: true, hintsUsed: true }, orderBy: { createdAt: 'asc' } }),
    prisma.examAnswer.findMany({ where: { userId, exam: { status: 'FINISHED' } }, select: { challengeId: true, correct: true } }),
    prisma.quizAnswer.findMany({ where: { userId, createdAt: { gte: new Date(Date.now() - QUIZ_WINDOW_MS) } }, select: { courseSlug: true, page: true, correct: true } }),
    prisma.challenge.findMany({ where: { status: 'PUBLISHED' }, select: { id: true, title: true, type: true, subject: true, difficulty: true, solutionSql: true } }),
  ]);

  const challenges = new Map(published.map((c) => [c.id, { ...c, notions: notionsOf(c) }]));
  const evidence = new Map<string, Evidence>();
  const labels = new Map<string, string>();

  // Défis (entraînement et duels), dans l'ordre des tentatives.
  const byChallenge = new Map<number, typeof attempts>();
  for (const a of attempts) byChallenge.set(a.challengeId, [...(byChallenge.get(a.challengeId) ?? []), a]);
  const solved = new Set<number>();
  for (const [id, list] of byChallenge) {
    const c = challenges.get(id);
    const e = challengeEvidence(list);
    if (!c || !e) continue;
    if (e.ok) solved.add(id);
    for (const n of c.notions) addEvidence(evidence, n, e);
  }

  // Examens terminés : une bonne réponse vaut une réussite, une mauvaise un échec.
  for (const a of examAnswers) {
    const c = challenges.get(a.challengeId);
    if (c) for (const n of c.notions) addEvidence(evidence, n, a.correct ? { ok: 1, ko: 0 } : { ok: 0, ko: 1 });
  }

  // Quiz : une réponse pèse moitié moins qu'un défi ; la notion est le chapitre du cours.
  for (const a of quizAnswers) {
    const course = getCourse(a.courseSlug);
    const section = course && sectionOf(course, a.page);
    if (!course || !section) continue;
    const notion = `quiz:${course.id}:${section.id}`;
    labels.set(notion, `${section.label} (cours ${course.title})`);
    addEvidence(evidence, notion, a.correct ? { ok: 0.5, ko: 0 } : { ok: 0, ko: 0.5 });
  }

  const ranked = rankNotions(evidence, labels);
  const weak = ranked.filter((r) => r.weak).slice(0, MAX_WEAK);

  const recommend = (notion: string) => {
    const list = [...challenges.values()]
      .filter((c) => c.notions.includes(notion) && !solved.has(c.id))
      // Les défis les plus ciblés d'abord (peu d'autres notions à la fois), puis les plus faciles.
      .sort((a, b) => a.notions.length - b.notions.length || DIFFICULTY_ORDER[a.difficulty] - DIFFICULTY_ORDER[b.difficulty] || a.id - b.id)
      .slice(0, 3)
      .map((c) => ({
        id: c.id,
        title: c.title,
        type: c.type,
        subject: subjectLabel[c.subject],
        difficulty: difficultyLabel[c.difficulty],
        tried: byChallenge.has(c.id),
      }));
    const study = studyFor(notion);
    return {
      challenges: list,
      course: study && { id: study.course.id, title: study.course.title, page: study.page },
      quiz: study && { course: study.course.id, section: study.section && { id: study.section.id, label: study.section.label } },
    };
  };

  res.json({
    tracked: { challenges: byChallenge.size, examAnswers: examAnswers.length, quizAnswers: quizAnswers.length },
    notions: ranked,
    weak: weak.map((w) => ({ ...w, ...recommend(w.notion) })),
  });
});
