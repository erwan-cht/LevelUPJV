import { useEffect } from 'react';
import { ArrowRight, Briefcase, GraduationCap, LogOut } from 'lucide-react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { forgetNext, homeFor, useAuth } from '../auth';
import { useApi } from '../api';
import Logo from '../components/layout/Logo';
import type { ApiUser } from '../types';

/** Après la connexion : choisir entre LevelUPJV (apprendre) et l'espace SAE (projets avec un client simulé). */
export default function Espace() {
  const { role, logout } = useAuth();
  const navigate = useNavigate();
  const me = useApi<ApiUser>(role === 'etudiant' || role === 'enseignant' ? '/me' : null);
  useEffect(() => forgetNext(), []);
  if (!role) return <Navigate to="/connexion" replace />;
  if (role === 'admin') return <Navigate to="/admin" replace />;

  const teacher = role === 'enseignant';
  const choices = [
    {
      to: homeFor(role),
      icon: GraduationCap,
      title: 'LevelUPJV',
      text: teacher ? 'Vos promos, défis, cours, examens, arène et forum.' : 'Défis, cours, quiz, assistant, duels et forum : pour apprendre et t’entraîner.',
      tone: 'bg-navy text-white',
      sub: 'text-slate-300',
    },
    {
      to: '/sae',
      icon: Briefcase,
      title: 'Espace SAE',
      text: teacher
        ? 'Déposez une SAE, formez les équipes, suivez leurs échanges avec le client simulé et notez.'
        : 'Ton projet en équipe : le sujet, les jalons et la messagerie avec le client.',
      tone: 'bg-white text-navy border border-slate-200',
      sub: 'text-muted',
    },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-panel">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
          <Logo to="/espace" />
          <button
            onClick={() => {
              logout();
              navigate('/connexion');
            }}
            className="flex items-center gap-1.5 text-sm text-muted hover:text-red-600"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" /> Déconnexion
          </button>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center px-4 py-10">
        <h1 className="text-2xl font-semibold">{me.data ? `Bonjour ${me.data.firstName} !` : 'Bonjour !'}</h1>
        <p className="mt-1 text-sm text-muted">Où veux-tu aller ?</p>
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          {choices.map(({ to, icon: Icon, title, text, tone, sub }) => (
            <Link key={to} to={to} className={`group flex min-h-[12rem] flex-col justify-between rounded-xl p-6 shadow-sm transition-transform hover:-translate-y-0.5 hover:shadow-md ${tone}`}>
              <div>
                <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-brand/15 text-brand">
                  <Icon className="h-6 w-6" aria-hidden="true" />
                </span>
                <h2 className="mt-4 text-xl font-semibold">{title}</h2>
                <p className={`mt-1 text-sm ${sub}`}>{text}</p>
              </div>
              <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-brand">
                Entrer <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </span>
            </Link>
          ))}
        </div>
        <p className="mt-6 text-xs text-muted">Tu peux changer d’espace à tout moment depuis le menu de ton compte, en haut à droite.</p>
      </main>
    </div>
  );
}
