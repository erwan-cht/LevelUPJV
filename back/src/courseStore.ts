// Bibliothèque de cours côté base : lecture des cours visibles, reprise des anciens cours du dossier, extraction du texte
// d'un PDF déposé. Le PDF lui-même est rangé dans COURSES_DIR/<slug>.pdf (hors du dépôt).
import path from 'node:path';
import { extractText, getDocumentProxy } from 'unpdf';
import { readCourseDir, setCourses, type Subject } from './courses.js';
import { prisma } from './db.js';

export const coursesDir = (): string => path.resolve(process.env.COURSES_DIR ?? '../data/cours');
export const pdfPath = (slug: string): string => path.join(coursesDir(), `${slug}.pdf`);

/** Recharge en mémoire les cours visibles, du plus ancien au plus récent (le premier d'une matière est son cours par défaut). */
export async function refreshCourses(): Promise<void> {
  const rows = await prisma.course.findMany({ where: { visible: true }, orderBy: { createdAt: 'asc' } });
  setCourses(rows.map((r) => ({ id: r.slug, title: r.title, author: r.author, subject: r.subject as Subject, pages: r.pages })));
}

/** Reprend en base les cours préparés avant la bibliothèque (<id>.json + <id>.pdf) qui n'y sont pas encore. */
export async function importLegacyCourses(): Promise<number> {
  const legacy = readCourseDir(coursesDir());
  if (!legacy.length) return 0;
  const known = new Set((await prisma.course.findMany({ select: { slug: true } })).map((c) => c.slug));
  const missing = legacy.filter((c) => !known.has(c.id));
  for (const c of missing) {
    await prisma.course.create({ data: { slug: c.id, title: c.title, author: c.author, subject: c.subject, pages: c.pages } });
  }
  return missing.length;
}

/** Texte de chaque page d'un PDF (même traitement que scripts/ingest-course.ts). */
export async function extractPages(bytes: Uint8Array): Promise<string[]> {
  const pdf = await getDocumentProxy(bytes);
  const { text } = await extractText(pdf, { mergePages: false });
  return (text as string[]).map((t) => t.replace(/\s+\n/g, '\n').trim());
}

/** Au démarrage : reprise des anciens cours puis mise en mémoire. Une erreur n'empêche pas l'API de démarrer. */
export async function startCourses(): Promise<void> {
  try {
    const n = await importLegacyCourses();
    if (n) console.log(`Cours : ${n} ancien(s) cours repris en base`);
  } catch (e) {
    console.error('Cours : reprise des anciens cours impossible', e);
  }
  try {
    await refreshCourses();
  } catch (e) {
    console.error('Cours : lecture impossible', e);
  }
}
