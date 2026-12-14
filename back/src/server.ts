import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import { requireAuth } from './auth.js';
import { startCourses } from './courseStore.js';
import { api } from './routes.js';
import { gitHttp } from './saeGit.js';

const app = express();
// Seule la génération d'arène reçoit une photo (schéma au tableau) : elle a droit à un corps de requête plus gros, lu
// seulement une fois l'enseignant identifié (un inconnu ne fait pas analyser 6 Mo au serveur).
app.use('/api/arena/generate', requireAuth('TEACHER', 'ADMIN'), express.json({ limit: '6mb' }));
// Dépôt d'un cours : le PDF arrive brut (30 Mo au plus), lu lui aussi seulement après l'identification de l'enseignant.
app.use('/api/courses/upload', requireAuth('TEACHER', 'ADMIN'), express.raw({ type: 'application/pdf', limit: '30mb' }));
// Assistant : la question peut porter des fichiers joints (images, PDF, code, en base64) ; lus après l'identification.
// Le navigateur limite les fichiers à 15 Mo par message, soit environ 20 Mo une fois en base64.
app.use('/api/chat', requireAuth(), express.json({ limit: '24mb' }));
// Dépôts git des équipes de SAE (git clone / push) : le corps est un flux git, transmis tel quel à `git http-backend`.
app.use('/git', (req, res) => void gitHttp(req, res).catch((e) => {
  console.error(e);
  if (!res.headersSent) res.status(500).type('text/plain').send('Erreur du serveur git.\n');
}));
app.use(express.json({ limit: '100kb' }));

app.get('/api/health', (_req, res) => res.json({ ok: true }));
app.use('/api', api);

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Route inconnue.' });
});

// Gestion d'erreur : on ne renvoie jamais la trace au client.
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  // Corps refusé à la lecture (trop gros, JSON invalide) : c'est une erreur de la requête, pas du serveur.
  const status = (err as { status?: number; type?: string })?.status;
  if (status === 413) {
    res.status(413).json({ error: 'Le fichier ou le message envoyé est trop volumineux.' });
    return;
  }
  if (status === 400 && (err as { type?: string }).type === 'entity.parse.failed') {
    res.status(400).json({ error: 'Requête mal formée.' });
    return;
  }
  console.error(err);
  res.status(500).json({ error: 'Erreur interne du serveur.' });
});

const port = Number(process.env.PORT ?? 3001);
// Écoute en local uniquement : en production, c'est nginx qui expose l'API.
const host = process.env.HOST ?? '127.0.0.1';
app.listen(port, host, () => console.log(`API LevelUPJV : http://${host}:${port}/api`));
void startCourses();
