import { Link } from 'react-router-dom';
import { BookOpen, Code2, Target, Zap } from 'lucide-react';
import { useApi } from '../api';
import PageState from '../components/PageState';
import { Breadcrumb, Card, CardTitle, PageTitle, buttonOutline, buttonPrimary, linkInk } from '../components/ui';

interface Notion {
  notion: string;
  label: string;
  percent: number;
  ok: number;
  ko: number;
  weak: boolean;
}

interface Weak extends Notion {
  challenges: { id: number; title: string; type: string; subject: string; difficulty: string; tried: boolean }[];
  course: { id: string; title: string; page: number } | null;
  quiz: { course: string; section: { id: string; label: string } | null } | null;
}

export interface WeaknessData {
  tracked: { challenges: number; examAnswers: number; quizAnswers: number };
  notions: Notion[];
  weak: Weak[];
}


const barColor = (p: number) => (p < 45 ? 'bg-red-500' : p < 65 ? 'bg-amber-500' : 'bg-green-600');

/** Points faibles : notions les moins maîtrisées, d'après les défis, les examens et les quiz, avec de quoi les travailler. */
export default function PointsFaibles() {
  const data = useApi<WeaknessData>('/me/weaknesses');
  const d = data.data;
  const tracked = d ? d.tracked.challenges + d.tracked.examAnswers + d.tracked.quizAnswers : 0;

  return (
    <div className="space-y-5">
      <Breadcrumb items={[{ label: 'Accueil', to: '/' }, { label: 'Mes points faibles' }]} />
      <PageTitle title="Mes points faibles" subtitle="Les notions où tu bloques le plus, d’après tes défis, tes examens et tes quiz, et de quoi les retravailler." />

      <PageState loading={data.loading} error={data.error} onRetry={() => void data.reload()}>
        {d && tracked === 0 ? (
          <Card>
            <p className="text-sm">Pas encore assez de traces pour repérer tes points faibles. Fais quelques défis ou un quiz, puis reviens ici.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link to="/defis" className={buttonPrimary}>
                <Code2 className="h-4 w-4" aria-hidden="true" /> Faire des défis
              </Link>
              <Link to="/quiz" className={buttonOutline}>
                <Zap className="h-4 w-4" aria-hidden="true" /> Lancer un quiz
              </Link>
            </div>
          </Card>
        ) : (
          d && (
            <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
              <div className="min-w-0 space-y-5">
                {d.weak.length === 0 ? (
                  <Card>
                    <p className="text-sm">Aucun point faible net pour l’instant : continue comme ça ! Les notions ci-contre montrent où tu en es.</p>
                  </Card>
                ) : (
                  d.weak.map((w) => (
                    <Card key={w.notion}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <CardTitle>
                          <span className="inline-flex items-center gap-2">
                            <Target className="h-4 w-4 text-red-500" aria-hidden="true" /> {w.label}
                          </span>
                        </CardTitle>
                        <span className="rounded bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800">Maîtrise {w.percent} %</span>
                      </div>

                      {w.challenges.length > 0 && (
                        <div className="mt-3">
                          <p className="text-xs font-semibold uppercase tracking-wide text-muted">Défis conseillés</p>
                          <ul className="mt-1.5 space-y-1.5">
                            {w.challenges.map((c) => (
                              <li key={c.id}>
                                <Link to={`/defis/${c.id}`} className="flex items-center justify-between gap-2 rounded-md bg-white px-3 py-2 text-sm hover:ring-2 hover:ring-brand/40">
                                  <span className="font-medium">{c.title}</span>
                                  <span className="shrink-0 text-xs text-muted">
                                    {c.difficulty}
                                    {c.tried && ' · à reprendre'}
                                  </span>
                                </Link>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      <div className="mt-3 flex flex-wrap gap-2">
                        {w.quiz && (
                          <Link
                            to={`/quiz?course=${encodeURIComponent(w.quiz.course)}${w.quiz.section ? `&section=${encodeURIComponent(w.quiz.section.id)}` : ''}`}
                            className={`${buttonPrimary} text-xs`}
                          >
                            <Zap className="h-4 w-4" aria-hidden="true" /> Quiz{w.quiz.section ? ` : ${w.quiz.section.label}` : ' sur le cours'}
                          </Link>
                        )}
                        {w.course && (
                          <Link to={`/cours?course=${encodeURIComponent(w.course.id)}&page=${w.course.page}`} className={`${buttonOutline} text-xs`}>
                            <BookOpen className="h-4 w-4" aria-hidden="true" /> Revoir le cours, p. {w.course.page}
                          </Link>
                        )}
                      </div>
                    </Card>
                  ))
                )}
              </div>

              <Card className="h-fit">
                <CardTitle>Toutes mes notions</CardTitle>
                <ul className="mt-3 space-y-2.5">
                  {d.notions.map((n) => (
                    <li key={n.notion} className="text-sm">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="min-w-0 truncate" title={n.label}>
                          {n.label}
                        </span>
                        <span className="shrink-0 text-xs font-semibold">{n.percent} %</span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-valuenow={n.percent} aria-valuemin={0} aria-valuemax={100} aria-label={`Maîtrise : ${n.label}`}>
                        <div className={`h-full ${barColor(n.percent)}`} style={{ width: `${n.percent}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-[11px] text-muted">
                  Calculé sur {d.tracked.challenges} défi{d.tracked.challenges > 1 ? 's' : ''}, {d.tracked.examAnswers} réponse{d.tracked.examAnswers > 1 ? 's' : ''} d’examen et{' '}
                  {d.tracked.quizAnswers} réponse{d.tracked.quizAnswers > 1 ? 's' : ''} de quiz (90 derniers jours). Une notion n’est jugée faible qu’avec assez de traces.
                </p>
                <Link to="/competences" className={`${linkInk} mt-2 inline-block text-xs`}>
                  Voir mon arbre de compétences
                </Link>
              </Card>
            </div>
          )
        )}
      </PageState>
    </div>
  );
}
