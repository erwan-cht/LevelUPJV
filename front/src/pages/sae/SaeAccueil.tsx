import { Link } from 'react-router-dom';
import { ArrowRight, Briefcase, Flag, Plus, Users } from 'lucide-react';
import { useApi } from '../../api';
import { useAuth } from '../../auth';
import PageState from '../../components/PageState';
import { ClientAvatar, MemberStack, PhaseBadge, StatusBadge, TimeProgress, countdown, type Phase, type SaeStatus } from '../../components/sae/saeShared';
import { PageTitle, buttonPrimary } from '../../components/ui';

/** Accueil de l'espace SAE : mes équipes (étudiant) ou mes SAE (enseignant). */
export default function SaeAccueil() {
  const { role } = useAuth();
  return role === 'enseignant' ? <TeacherHome /> : <StudentHome />;
}

function Empty({ text, action }: { text: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border-2 border-dashed border-slate-300 bg-white/60 px-6 py-16 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-light text-brand">
        <Briefcase className="h-7 w-7" aria-hidden="true" />
      </span>
      <p className="mt-4 max-w-md text-sm text-muted">{text}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

interface MyTeam {
  teamId: number;
  teamName: string;
  members: string[];
  sae: { id: number; title: string; clientName: string; startsAt: string; endsAt: string; phase: Phase; archived: boolean };
  nextMilestone: { title: string; dueAt: string } | null;
  milestones: { title: string; dueAt: string }[];
  unread: number;
}

function StudentHome() {
  const list = useApi<{ items: MyTeam[] }>('/sae/mine');
  return (
    <div className="space-y-6">
      <PageTitle title="Mes SAE" subtitle="Tes projets en équipe : le client, les échéances et la messagerie." />
      <PageState loading={list.loading && !list.data} error={list.error} onRetry={() => void list.reload()}>
        {list.data?.items.length === 0 ? (
          <Empty text="Aucune SAE pour l’instant. Ton enseignant te placera dans une équipe au début du projet ; tu la retrouveras ici." />
        ) : (
          <ul className="space-y-4">
            {list.data?.items.map((t) => (
              <li key={t.teamId}>
                <Link
                  to={`/sae/equipe/${t.teamId}`}
                  className={`group block overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200 transition hover:shadow-md hover:ring-brand/50 ${t.sae.archived ? 'opacity-70' : ''}`}
                >
                  <div className="flex flex-wrap items-start gap-4 p-6">
                    <ClientAvatar name={t.sae.clientName} size="lg" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-lg font-semibold">{t.sae.title}</h2>
                        <PhaseBadge phase={t.sae.phase} />
                        {t.unread > 0 && (
                          <span className="rounded-full bg-brand px-2.5 py-0.5 text-xs font-bold text-white">
                            {t.unread} nouveau{t.unread > 1 ? 'x' : ''}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-sm text-muted">Client : {t.sae.clientName}</p>
                      <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
                        <MemberStack names={t.members} />
                        <span className="text-muted">
                          <Users className="mr-1 inline h-3.5 w-3.5" aria-hidden="true" />
                          {t.teamName}
                        </span>
                      </div>
                    </div>
                    <span className="hidden items-center gap-1 self-center text-sm font-semibold text-brand-ink sm:flex">
                      Ouvrir <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
                    </span>
                  </div>
                  <div className="border-t border-slate-100 bg-page px-6 py-4">
                    <TimeProgress startsAt={t.sae.startsAt} endsAt={t.sae.endsAt} milestones={t.milestones} />
                    {t.nextMilestone && (
                      <p className="mt-3 flex items-center gap-1.5 text-sm">
                        <Flag className="h-4 w-4 text-brand" aria-hidden="true" />
                        Prochain jalon : <strong>{t.nextMilestone.title}</strong>
                        <span className="rounded-full bg-brand-light px-2 py-0.5 text-xs font-semibold text-brand-ink">{countdown(t.nextMilestone.dueAt)}</span>
                      </p>
                    )}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </PageState>
    </div>
  );
}

interface SaeItem {
  id: number;
  title: string;
  promo: string;
  groups: string[];
  author: string;
  status: SaeStatus;
  phase: Phase;
  startsAt: string;
  endsAt: string;
  teamCount: number;
}

function TeacherHome() {
  const list = useApi<{ items: SaeItem[]; promos: { promo: string }[] }>('/sae/manage');
  const newButton = (
    <Link to="/sae/nouvelle" className={buttonPrimary}>
      <Plus className="h-4 w-4" aria-hidden="true" /> Nouvelle SAE
    </Link>
  );
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageTitle title="Mes SAE" subtitle="Déposez un sujet et un client simulé, formez les équipes, suivez-les jusqu’à la note." />
        {newButton}
      </div>
      <PageState loading={list.loading && !list.data} error={list.error} onRetry={() => void list.reload()}>
        {list.data && list.data.promos.length === 0 && (
          <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">Vous n’avez aucun groupe : demandez à l’administrateur de vous rattacher à un groupe pour créer une SAE.</p>
        )}
        {list.data?.items.length === 0 ? (
          <Empty text="Aucune SAE pour l’instant. Décrivez le projet, le client que l’IA jouera et les imprévus de votre scénario." action={newButton} />
        ) : (
          <ul className="grid gap-4 md:grid-cols-2">
            {list.data?.items.map((s) => (
              <li key={s.id}>
                <Link to={`/sae/${s.id}`} className="group flex h-full flex-col rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 transition hover:shadow-md hover:ring-brand/50">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={s.status} />
                    {s.status !== 'DRAFT' && <PhaseBadge phase={s.phase} />}
                    <span className="ml-auto text-xs text-muted">{s.promo}</span>
                  </div>
                  <h2 className="mt-3 text-lg font-semibold">{s.title}</h2>
                  <p className="mt-0.5 text-sm text-muted">{s.groups.join(' · ')}</p>
                  <div className="mt-4">
                    <TimeProgress startsAt={s.startsAt} endsAt={s.endsAt} />
                  </div>
                  <div className="mt-auto flex items-center justify-between pt-4 text-sm">
                    <span className="text-muted">
                      <Users className="mr-1 inline h-4 w-4" aria-hidden="true" />
                      {s.teamCount} équipe{s.teamCount > 1 ? 's' : ''} · {s.author}
                    </span>
                    <span className="flex items-center gap-1 font-semibold text-brand-ink">
                      Suivre <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
                    </span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </PageState>
    </div>
  );
}
