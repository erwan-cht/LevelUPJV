import { Link } from 'react-router-dom';
import { Briefcase, Flag, Plus, Users } from 'lucide-react';
import { useApi } from '../../api';
import { useAuth } from '../../auth';
import PageState from '../../components/PageState';
import { PhaseBadge, StatusBadge, countdown, formatDateTime, type Phase, type SaeStatus } from '../../components/sae/saeShared';
import { Card, PageTitle, buttonPrimary } from '../../components/ui';
import { formatDay } from '../../format';

/** Accueil de l'espace SAE : mes équipes (étudiant) ou mes SAE (enseignant). */
export default function SaeAccueil() {
  const { role } = useAuth();
  return role === 'enseignant' ? <TeacherHome /> : <StudentHome />;
}

interface MyTeam {
  teamId: number;
  teamName: string;
  members: string[];
  sae: { id: number; title: string; clientName: string; startsAt: string; endsAt: string; phase: Phase; archived: boolean };
  nextMilestone: { title: string; dueAt: string } | null;
  unread: number;
}

function StudentHome() {
  const list = useApi<{ items: MyTeam[] }>('/sae/mine');
  return (
    <div className="space-y-5">
      <PageTitle title="Mes SAE" subtitle="Ton projet en équipe : le sujet, les échéances et la messagerie avec le client." />
      <PageState loading={list.loading && !list.data} error={list.error} onRetry={() => void list.reload()}>
        {list.data?.items.length === 0 ? (
          <Card>
            <p className="flex items-center gap-2 text-sm text-muted">
              <Briefcase className="h-4 w-4" aria-hidden="true" /> Aucune SAE pour l’instant : ton enseignant te placera dans une équipe quand le projet commencera.
            </p>
          </Card>
        ) : (
          <ul className="grid gap-4 md:grid-cols-2">
            {list.data?.items.map((t) => (
              <li key={t.teamId}>
                <Link to={`/sae/equipe/${t.teamId}`} className={`block h-full rounded-xl bg-white p-5 shadow-sm hover:ring-2 hover:ring-brand/40 ${t.sae.archived ? 'opacity-70' : ''}`}>
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="font-semibold">{t.sae.title}</h2>
                    <PhaseBadge phase={t.sae.phase} />
                  </div>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-muted">
                    <Users className="h-3.5 w-3.5" aria-hidden="true" /> {t.teamName} · {t.members.join(', ')}
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    Du {formatDay(t.sae.startsAt)} au {formatDay(t.sae.endsAt)} · client : {t.sae.clientName}
                  </p>
                  {t.nextMilestone && (
                    <p className="mt-3 flex items-center gap-1.5 text-sm">
                      <Flag className="h-4 w-4 text-brand" aria-hidden="true" />
                      Prochain jalon : <strong>{t.nextMilestone.title}</strong>, {countdown(t.nextMilestone.dueAt)}
                    </p>
                  )}
                  {t.unread > 0 && (
                    <p className="mt-3 inline-flex rounded-full bg-brand px-2.5 py-0.5 text-xs font-bold text-white">
                      {t.unread > 1 ? `${t.unread} nouveaux messages` : '1 nouveau message'} de {t.sae.clientName}
                    </p>
                  )}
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
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageTitle title="Mes SAE" subtitle="Déposez un sujet et un client simulé, formez les équipes, suivez-les jusqu’à la note." />
        <Link to="/sae/nouvelle" className={buttonPrimary}>
          <Plus className="h-4 w-4" aria-hidden="true" /> Nouvelle SAE
        </Link>
      </div>
      <PageState loading={list.loading && !list.data} error={list.error} onRetry={() => void list.reload()}>
        {list.data && list.data.promos.length === 0 && (
          <p className="rounded bg-amber-50 px-3 py-2 text-sm text-amber-900">Vous n’avez aucun groupe : demandez à l’administrateur de vous rattacher à un groupe pour créer une SAE.</p>
        )}
        {list.data?.items.length === 0 ? (
          <Card>
            <p className="text-sm text-muted">Aucune SAE pour l’instant.</p>
          </Card>
        ) : (
          <ul className="space-y-2">
            {list.data?.items.map((s) => (
              <li key={s.id}>
                <Link to={`/sae/${s.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg bg-white p-4 hover:ring-2 hover:ring-brand/40">
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{s.title}</span>
                    <span className="block text-xs text-muted">
                      {s.groups.join(', ')} · du {formatDateTime(s.startsAt)} au {formatDay(s.endsAt)} · {s.author}
                    </span>
                  </span>
                  <span className="text-xs text-muted">
                    {s.teamCount} équipe{s.teamCount > 1 ? 's' : ''}
                  </span>
                  <StatusBadge status={s.status} />
                  {s.status !== 'DRAFT' && <PhaseBadge phase={s.phase} />}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </PageState>
    </div>
  );
}
