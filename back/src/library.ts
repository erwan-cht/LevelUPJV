// Bibliothèque de cours : les enseignants déposent leurs cours (PDF) par matière, les étudiants les consultent et y cherchent.
//
// Le dépôt reçoit le PDF brut (Content-Type: application/pdf, 30 Mo au plus) ; le corps n'est lu qu'une fois l'enseignant
// identifié (voir server.ts). Le texte de chaque page est extrait et rangé en base, le PDF sur le disque du serveur.
import fs from 'node:fs/promises';
import type { Request, Response } from 'express';
import { Router } from 'express';
import { requireAuth } from './auth.js';
import { courses, getCourse, outline, searchCourses, slugify, type Subject } from './courses.js';
import { coursesDir, extractPages, pdfPath, refreshCourses } from './courseStore.js';
import { prisma } from './db.js';
import { subjectLabel } from './format.js';

export const libraryRouter = Router();

const staff = requireAuth('TEACHER', 'ADMIN');
const SUBJECTS: Subject[] = ['DATABASES', 'ALGORITHMICS', 'WEB_DEV', 'NETWORKS_SYSTEMS'];
const isSubject = (v: unknown): v is Subject => SUBJECTS.includes(v as Subject);
/** Une page sous ce nombre de caractères est presque vide (diapositive en image, PDF scanné). */
const EMPTY_PAGE = 40;
const emptyPages = (pages: string[]) => pages.filter((t) => t.length < EMPTY_PAGE).length;
const clean = (v: unknown, max: number) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, max);

// ───────────── Consultation (tous les connectés) ─────────────

libraryRouter.get('/courses', requireAuth(), (_req, res) => {
  res.json({
    items: [...courses().values()].map((c) => ({ id: c.id, title: c.title, author: c.author, pages: c.pages.length, subject: c.subject, subjectLabel: subjectLabel[c.subject] })),
  });
});

libraryRouter.get('/courses/search', requireAuth(), (req, res) => {
  res.json({ items: searchCourses([...courses().values()], String(req.query.q ?? '').slice(0, 100)) });
});

/** Cours visible, ou masqué pour un enseignant / administrateur (pour qu'il vérifie son dépôt avant de le montrer). */
async function readable(req: Request) {
  const visible = getCourse(req.params.id);
  if (visible) return { slug: visible.id, pages: visible.pages };
  if (req.auth?.role === 'STUDENT') return null;
  const row = await prisma.course.findUnique({ where: { slug: String(req.params.id) } });
  return row && { slug: row.slug, pages: row.pages };
}

/** Plan du cours (titre des diapositives). */
libraryRouter.get('/courses/:id/outline', requireAuth(), async (req, res) => {
  const c = await readable(req);
  if (!c) {
    res.status(404).json({ error: 'Cours introuvable.' });
    return;
  }
  res.json({ pages: c.pages.length, items: outline({ id: c.slug, title: '', author: '', subject: 'DATABASES', pages: c.pages }) });
});

/** Le PDF. Réservé aux utilisateurs connectés. */
libraryRouter.get('/courses/:id/file', requireAuth(), async (req, res) => {
  const c = await readable(req);
  if (!c) {
    res.status(404).json({ error: 'Cours introuvable.' });
    return;
  }
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.type('application/pdf').sendFile(pdfPath(c.slug), (err) => {
    if (err && !res.headersSent) res.status(404).json({ error: 'Le fichier du cours est introuvable.' });
  });
});

// ───────────── Gestion (enseignants, administrateurs) ─────────────

libraryRouter.get('/courses/manage', staff, async (_req, res) => {
  const rows = await prisma.course.findMany({ orderBy: [{ subject: 'asc' }, { createdAt: 'asc' }], include: { uploadedBy: { select: { firstName: true, lastName: true } } } });
  res.json({
    items: rows.map((r) => ({
      id: r.slug,
      title: r.title,
      author: r.author,
      subject: r.subject,
      subjectLabel: subjectLabel[r.subject],
      pages: r.pages.length,
      emptyPages: emptyPages(r.pages),
      visible: r.visible,
      uploadedBy: r.uploadedBy ? `${r.uploadedBy.firstName} ${r.uploadedBy.lastName}` : null,
      createdAt: r.createdAt,
    })),
  });
});

/** Dépôt d'un cours : PDF brut dans le corps, titre / auteur / matière dans l'adresse. */
libraryRouter.post('/courses/upload', staff, async (req: Request, res: Response) => {
  const title = clean(req.query.title, 120);
  const author = clean(req.query.author, 80);
  const subject = req.query.subject;
  const body = req.body as unknown;
  if (!title) {
    res.status(400).json({ error: 'Donne un titre au cours.' });
    return;
  }
  if (!isSubject(subject)) {
    res.status(400).json({ error: 'Choisis la matière du cours.' });
    return;
  }
  if (!Buffer.isBuffer(body) || body.subarray(0, 5).toString('latin1') !== '%PDF-') {
    res.status(400).json({ error: 'Le fichier n’est pas un PDF.' });
    return;
  }

  let pages: string[];
  try {
    pages = await extractPages(new Uint8Array(body));
  } catch {
    res.status(400).json({ error: 'Ce PDF est illisible (fichier abîmé ou protégé).' });
    return;
  }
  if (!pages.length) {
    res.status(400).json({ error: 'Ce PDF ne contient aucune page.' });
    return;
  }

  await fs.mkdir(coursesDir(), { recursive: true });
  const taken = new Set((await prisma.course.findMany({ select: { slug: true } })).map((c) => c.slug));
  const slug = slugify(title, taken);
  await fs.writeFile(pdfPath(slug), body);
  try {
    await prisma.course.create({ data: { slug, title, author, subject, pages, uploadedById: req.auth!.sub } });
  } catch (e) {
    await fs.rm(pdfPath(slug), { force: true }); // pas de fichier orphelin
    throw e;
  }
  await refreshCourses();
  res.json({ id: slug, pages: pages.length, emptyPages: emptyPages(pages) });
});

libraryRouter.patch('/courses/:id', staff, async (req, res) => {
  const row = await prisma.course.findUnique({ where: { slug: String(req.params.id) } });
  if (!row) {
    res.status(404).json({ error: 'Cours introuvable.' });
    return;
  }
  const data: { visible?: boolean; title?: string; author?: string; subject?: Subject } = {};
  if (typeof req.body?.visible === 'boolean') data.visible = req.body.visible;
  if (req.body?.title !== undefined) {
    const t = clean(req.body.title, 120);
    if (!t) {
      res.status(400).json({ error: 'Le titre ne peut pas être vide.' });
      return;
    }
    data.title = t;
  }
  if (req.body?.author !== undefined) data.author = clean(req.body.author, 80);
  if (req.body?.subject !== undefined) {
    if (!isSubject(req.body.subject)) {
      res.status(400).json({ error: 'Matière inconnue.' });
      return;
    }
    data.subject = req.body.subject;
  }
  await prisma.course.update({ where: { id: row.id }, data });
  await refreshCourses();
  res.json({ ok: true });
});

libraryRouter.delete('/courses/:id', staff, async (req, res) => {
  const row = await prisma.course.findUnique({ where: { slug: String(req.params.id) } });
  if (!row) {
    res.status(404).json({ error: 'Cours introuvable.' });
    return;
  }
  await prisma.course.delete({ where: { id: row.id } });
  await fs.rm(pdfPath(row.slug), { force: true });
  // L'ancien <slug>.json (cours d'avant la bibliothèque) serait repris au prochain démarrage : on le retire aussi.
  await fs.rm(pdfPath(row.slug).replace(/\.pdf$/, '.json'), { force: true });
  await refreshCourses();
  res.json({ ok: true });
});
