import type { ReactNode } from 'react';
import { useEffect } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { BookOpen, CalendarDays, ClipboardCheck, Code2, Network } from 'lucide-react';
import { forgetNext, homeFor, rememberNext, useAuth } from '../../auth';
import { AdminProvider } from '../../pages/admin/store';
import { MeProvider, useMe } from '../../me';
import AnimatedPoints from '../../fx/AnimatedPoints';
import Header, { studentNav, type NavItem } from '../Header';
import Footer from './Footer';
import NotificationBell from '../NotificationBell';
import UserAvatar from '../UserAvatar';

/** Cadre commun : en-tête, contenu de la page, pied de page. */
function Shell({ header, children }: { header: ReactNode; children: ReactNode }) {
  const { pathname } = useLocation();
  return (
    <div className="flex min-h-screen flex-col">
      {header}
      {/* `key` : chaque changement de page rejoue la petite transition d'entrée */}
      <main key={pathname} className="fx-page-in mx-auto w-full max-w-6xl flex-1 px-4 py-6">
        {children}
      </main>
      <Footer />
    </div>
  );
}

/** En-tête de l'espace étudiant : affiche les points réels de l'étudiant connecté. */
function StudentShell() {
  const { me } = useMe();
  return (
    <Shell header={<Header links={studentNav} chip={me ? <AnimatedPoints value={me.points} /> : '… pts'} profilePath="/profil" settingsPath="/parametres" characterPath="/personnage" switchPath="/espace" spaceLink={{ label: 'SAE', to: '/sae', kind: 'sae' }} avatar={me && <UserAvatar avatarUrl={me.avatarUrl} character={me.character} showCharacter={me.showCharacter} className="h-full w-full" background="bg-transparent" />} extra={<NotificationBell />} />}>
      <Outlet />
    </Shell>
  );
}

/** Espace étudiant : redirige vers la connexion sans jeton, et vers l'accueil du bon rôle sinon. */
export function StudentLayout() {
  const { role } = useAuth();
  const location = useLocation();
  useEffect(() => {
    if (role === 'etudiant') forgetNext(); // la page demandée avant la connexion est atteinte
  }, [role]);
  if (!role) {
    rememberNext(location.pathname + location.search);
    return <Navigate to="/connexion" replace />;
  }
  if (role !== 'etudiant') return <Navigate to={homeFor(role)} replace />;

  return (
    <MeProvider>
      <StudentShell />
    </MeProvider>
  );
}

// Regroupée en sous-menus : neuf entrées à plat débordaient sur le logo.
const teacherNav: NavItem[] = [
  { label: 'Mes promos', to: '/enseignant', end: true },
  {
    label: 'Contenus',
    to: '/enseignant/challenges',
    children: [
      { label: 'Challenges', to: '/enseignant/challenges', icon: Code2, hint: 'Créer et publier des défis' },
      { label: 'Cours', to: '/enseignant/cours', icon: BookOpen, hint: 'Déposer les supports de cours' },
      { label: 'Compétences', to: '/enseignant/competences', icon: Network, hint: 'Le référentiel et les défis liés' },
    ],
  },
  {
    label: 'Examens',
    to: '/enseignant/examens',
    children: [
      { label: 'Examens', to: '/enseignant/examens', icon: ClipboardCheck, hint: 'Préparer, surveiller et corriger' },
      { label: 'Calendrier', to: '/enseignant/calendrier', icon: CalendarDays, hint: 'Dates d’examens et propositions des élèves' },
    ],
  },
  { label: 'Arène', to: '/enseignant/arene' },
  { label: 'Forum', to: '/enseignant/forum' },
  { label: 'Aide', to: '/enseignant/aide' },
];

function TeacherShell() {
  const { me } = useMe();
  return (
    <Shell header={<Header links={teacherNav} chip={me?.shortName ?? '…'} badge="Enseignant" home="/enseignant" settingsPath="/enseignant/parametres" switchPath="/espace" spaceLink={{ label: 'SAE', to: '/sae', kind: 'sae' }} avatarUrl={me?.avatarUrl} />}>
      <Outlet />
    </Shell>
  );
}

/** Espace enseignant : navigation dédiée, réservé au rôle enseignant. */
export function TeacherLayout() {
  const { role } = useAuth();
  const location = useLocation();
  useEffect(() => {
    if (role === 'enseignant') forgetNext(); // la page demandée avant la connexion est atteinte
  }, [role]);
  if (!role) {
    // Lien scanné avec un téléphone déconnecté (envoi de la photo d'un schéma) : on y revient après la connexion.
    rememberNext(location.pathname + location.search);
    return <Navigate to="/connexion" replace />;
  }
  if (role !== 'enseignant') return <Navigate to={homeFor(role)} replace />;

  return (
    <MeProvider>
      <TeacherShell />
    </MeProvider>
  );
}

const adminNav: NavItem[] = [
  { label: 'Comptes', to: '/admin', end: true },
  { label: 'Promotions', to: '/admin/promotions' },
  { label: 'Contenus', to: '/admin/contenus' },
  { label: 'Référentiel', to: '/admin/referentiel' },
  { label: 'Calendrier', to: '/admin/calendrier' },
  { label: 'Forum', to: '/admin/forum' },
];

function AdminShell() {
  const { me } = useMe();
  return (
    <Shell header={<Header links={adminNav} chip={me ? `${me.firstName} ${me.lastName}` : '…'} badge="Admin" home="/admin" settingsPath="/admin/parametres" avatarUrl={me?.avatarUrl} />}>
      <AdminProvider>
        <Outlet />
      </AdminProvider>
    </Shell>
  );
}

/** Espace administrateur : gestion des comptes, promotions, contenus et référentiel. */
export function AdminLayout() {
  const { role } = useAuth();
  if (!role) return <Navigate to="/connexion" replace />;
  if (role !== 'admin') return <Navigate to={homeFor(role)} replace />;

  return (
    <MeProvider>
      <AdminShell />
    </MeProvider>
  );
}

/** En-tête de l'espace SAE : ses propres menus, et le passage vers LevelUPJV. */
function SaeShell({ teacher }: { teacher: boolean }) {
  const { me } = useMe();
  const links: NavItem[] = teacher
    ? [
        { label: 'Mes SAE', to: '/sae', end: true },
        { label: 'Nouvelle SAE', to: '/sae/nouvelle' },
      ]
    : [{ label: 'Mes SAE', to: '/sae', end: true }];
  return (
    <Shell
      header={
        <Header
          links={links}
          chip={me ? `${me.firstName} ${me.lastName[0] ?? ''}.` : '…'}
          badge="SAE"
          home="/sae"
          settingsPath={teacher ? '/enseignant/parametres' : '/parametres'}
          switchPath="/espace"
          spaceLink={{ label: 'LevelUPJV', to: teacher ? '/enseignant' : '/', kind: 'levelupjv' }}
          avatarUrl={me?.avatarUrl}
          extra={teacher ? undefined : <NotificationBell />}
        />
      }
    >
      <Outlet />
    </Shell>
  );
}

/** Espace SAE : étudiants et enseignants (l'administrateur reste dans son espace). */
export function SaeLayout() {
  const { role } = useAuth();
  const location = useLocation();
  useEffect(() => {
    if (role === 'etudiant' || role === 'enseignant') forgetNext(); // la page demandée avant la connexion est atteinte
  }, [role]);
  if (!role) {
    rememberNext(location.pathname + location.search);
    return <Navigate to="/connexion" replace />;
  }
  if (role === 'admin') return <Navigate to={homeFor(role)} replace />;
  return (
    <MeProvider>
      <SaeShell teacher={role === 'enseignant'} />
    </MeProvider>
  );
}
