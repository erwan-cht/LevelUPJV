import { useEffect, type ReactNode } from 'react';
import { ArrowRight, BookOpen, Bot, Briefcase, CalendarClock, Code2, Flag, GraduationCap, LogOut, MessagesSquare, Swords, Users } from 'lucide-react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { forgetNext, homeFor, useAuth } from '../auth';
import { useApi } from '../api';
import Logo from '../components/layout/Logo';
import { countdown } from '../components/sae/saeShared';
import type { ApiUser } from '../types';

interface MineSae {
  items: { teamId: number; sae: { title: string; phase: string; archived: boolean }; nextMilestone: { title: string; dueAt: string } | null; unread: number }[];
}
interface ManagedSae {
  items: { status: string; phase: string; teamCount: number }[];
}

/** Après la connexion : choisir entre LevelUPJV (apprendre) et l'espace SAE (projets avec un client simulé). */
export default function Espace() {
  const { role, logout } = useAuth();
  const navigate = useNavigate();
  const known = role === 'etudiant' || role === 'enseignant';
  const teacher = role === 'enseignant';
  const me = useApi<ApiUser>(known ? '/me' : null);
  const mine = useApi<MineSae>(role === 'etudiant' ? '/sae/mine' : null);
  const managed = useApi<ManagedSae>(teacher ? '/sae/manage' : null);
  useEffect(() => {
    forgetNext();
  }, []);
  if (!role) return <Navigate to="/connexion" replace />;
  if (role === 'admin') return <Navigate to="/admin" replace />;

  // Résumé de l'espace SAE, pour savoir s'il y a quelque chose à faire avant d'entrer.
  let saeSummary: ReactNode = null;
  if (mine.data) {
    const active = mine.data.items.filter((i) => !i.sae.archived && i.sae.phase === 'running');
    const unread = mine.data.items.reduce((n, i) => n + i.unread, 0);
    const next = active
      .flatMap((i) => (i.nextMilestone ? [i.nextMilestone] : []))
      .sort((a, b) => a.dueAt.localeCompare(b.dueAt))[0];
    saeSummary =
      mine.data.items.length === 0 ? (
        'Aucune SAE pour l’instant.'
      ) : (
        <>
          {active.length} projet{active.length > 1 ? 's' : ''} en cours
          {next && ` · ${next.title} ${countdown(next.dueAt)}`}
          {unread > 0 && (
            <strong className="ml-2 rounded-full bg-white px-2 py-0.5 text-xs text-brand-ink">
              {unread} nouveau{unread > 1 ? 'x' : ''} message{unread > 1 ? 's' : ''}
            </strong>
          )}
        </>
      );
  }
  if (managed.data) {
    const live = managed.data.items.filter((s) => s.status === 'PUBLISHED' && s.phase === 'running');
    const teams = live.reduce((n, s) => n + s.teamCount, 0);
    saeSummary = managed.data.items.length === 0 ? 'Aucune SAE : créez la première.' : `${live.length} SAE en cours · ${teams} équipe${teams > 1 ? 's' : ''} à suivre`;
  }
  const levelSummary = teacher ? 'Vos promos, défis, cours et examens' : me.data ? `Niveau ${me.data.level} · ${me.data.points.toLocaleString('fr-FR')} points` : null;

  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-b from-white to-panel">
      <header className="border-b border-slate-200 bg-white/80 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
          <Logo to="/espace" />
          <button
            onClick={() => {
              logout();
              navigate('/connexion');
            }}
            className="flex items-center gap-1.5 rounded-md px-2 py-1 text-sm text-muted hover:bg-red-50 hover:text-red-600"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" /> Déconnexion
          </button>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center px-4 py-10">
        <p className="text-sm font-semibold uppercase tracking-wide text-brand">{teacher ? 'Espace enseignant' : 'Espace étudiant'}</p>
        <h1 className="mt-1 text-3xl font-bold">{me.data ? `Bonjour ${me.data.firstName} !` : 'Bonjour !'}</h1>
        <p className="mt-1 text-muted">Où veux-tu aller aujourd’hui ?</p>

        <div className="mt-8 grid gap-5 md:grid-cols-2">
          <SpaceCard
            to={homeFor(role)}
            icon={GraduationCap}
            label="Apprendre"
            title="LevelUPJV"
            text={teacher ? 'Préparez défis, cours et examens, lancez une arène, répondez au forum.' : 'Entraîne-toi sur les défis, révise tes cours, affronte tes camarades.'}
            features={
              teacher
                ? [
                    { icon: Users, text: 'Mes promos et leurs progrès' },
                    { icon: Code2, text: 'Défis et cours' },
                    { icon: CalendarClock, text: 'Examens et calendrier' },
                  ]
                : [
                    { icon: Code2, text: 'Défis SQL, algo, web' },
                    { icon: BookOpen, text: 'Cours et assistant' },
                    { icon: Swords, text: 'Duels, arène et classement' },
                  ]
            }
            summary={levelSummary}
            className="bg-navy text-white"
            iconClass="bg-white/10 text-brand"
            subClass="text-slate-300"
            summaryClass="bg-white/10"
          />
          <SpaceCard
            to="/sae"
            icon={Briefcase}
            label="Projets"
            title="Espace SAE"
            text={teacher ? 'Déposez un projet et un client simulé, suivez les équipes jusqu’à la note.' : 'Ton projet en équipe, comme en entreprise : un client, des jalons, des imprévus.'}
            features={[
              { icon: Bot, text: teacher ? 'Un client joué par l’IA' : 'Un client joué par l’IA à interroger' },
              { icon: Flag, text: teacher ? 'Jalons et scénario minuté' : 'Des jalons à tenir' },
              { icon: MessagesSquare, text: teacher ? 'Suivi, alertes et notes' : 'Messagerie de l’équipe' },
            ]}
            summary={saeSummary}
            className="bg-gradient-to-br from-brand to-amber-600 text-white"
            iconClass="bg-white/20 text-white"
            subClass="text-white/85"
            summaryClass="bg-black/10"
          />
        </div>
        <p className="mt-6 text-center text-xs text-muted">Pour changer d’espace ensuite : le bouton en haut à droite de chaque page.</p>
      </main>
    </div>
  );
}

function SpaceCard(p: {
  to: string;
  icon: typeof Briefcase;
  label: string;
  title: string;
  text: string;
  features: { icon: typeof Briefcase; text: string }[];
  summary: ReactNode;
  className: string;
  iconClass: string;
  subClass: string;
  summaryClass: string;
}) {
  const Icon = p.icon;
  return (
    <Link to={p.to} className={`group flex flex-col rounded-2xl p-7 shadow-lg transition duration-200 hover:-translate-y-1 hover:shadow-xl ${p.className}`}>
      <div className="flex items-center gap-3">
        <span className={`flex h-12 w-12 items-center justify-center rounded-xl ${p.iconClass}`}>
          <Icon className="h-6 w-6" aria-hidden="true" />
        </span>
        <span>
          <span className={`block text-xs font-semibold uppercase tracking-wide ${p.subClass}`}>{p.label}</span>
          <span className="block text-2xl font-bold">{p.title}</span>
        </span>
      </div>
      <p className={`mt-4 text-sm ${p.subClass}`}>{p.text}</p>
      <ul className="mt-5 space-y-2.5">
        {p.features.map(({ icon: F, text }) => (
          <li key={text} className="flex items-center gap-2.5 text-sm">
            <F className="h-4 w-4 shrink-0 opacity-80" aria-hidden="true" /> {text}
          </li>
        ))}
      </ul>
      <div className="mt-auto pt-6">
        {p.summary && <p className={`mb-4 rounded-lg px-3 py-2 text-sm ${p.summaryClass}`}>{p.summary}</p>}
        <span className="inline-flex items-center gap-1.5 font-semibold">
          Entrer <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
        </span>
      </div>
    </Link>
  );
}
