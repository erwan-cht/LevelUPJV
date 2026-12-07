import { useEffect, useState } from 'react';
import { Camera, Mic, Play, Swords } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { api, useApi } from '../api';
import { Breadcrumb, PageTitle } from '../components/ui';

interface Item {
  id: number;
  title: string;
  difficulty: string;
  minutes: number;
}

const LIMITS = [
  { sec: 120, label: '2 min' },
  { sec: 180, label: '3 min' },
  { sec: 240, label: '4 min' },
  { sec: 300, label: '5 min' },
  { sec: 480, label: '8 min' },
];

/** Préparation d'une arène : choix des défis et du temps, puis ouverture de la salle. */
export default function ArenaLauncher() {
  const navigate = useNavigate();
  const list = useApi<{ items: Item[] }>('/arena/challenges');
  const open = useApi<{ items: { code: string; status: string; participants: number; challenges: number }[] }>('/arena/mine');
  const duels = useApi<{ items: { id: number; status: 'ACTIVE' | 'PENDING'; challenger: string; opponent: string; title: string; difficulty: string; remainingSec: number }[] }>('/duels/live');
  const reloadDuels = duels.reload;
  useEffect(() => {
    const t = window.setInterval(() => void reloadDuels(), 5000); // les duels démarrent et finissent sans prévenir
    return () => window.clearInterval(t);
  }, [reloadDuels]);
  const [picked, setPicked] = useState<number[]>([]);
  const [limit, setLimit] = useState(240);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const toggle = (id: number) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length < 8 ? [...p, id] : p));

  const create = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await api<{ code: string }>('/arena', { body: { challengeIds: picked, timeLimitSec: limit } });
      navigate(`/enseignant/arene/${res.code}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Création impossible.');
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <Breadcrumb items={[{ label: 'Accueil', to: '/enseignant' }, { label: 'Arène live' }]} />
      <PageTitle title="Arène live" subtitle="Lance une séance en amphi : les étudiants rejoignent avec un QR code, résolvent les mêmes défis en même temps et le classement s’affiche en direct." />

      {open.data && open.data.items.length > 0 && (
        <section className="rounded-lg border border-brand bg-brand-light p-4">
          <p className="mb-2 text-sm font-semibold">Séance en cours</p>
          <ul className="space-y-2">
            {open.data.items.map((s) => (
              <li key={s.code} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span>
                  <span className="mr-2 rounded bg-brand px-2 py-0.5 font-bold tracking-widest text-white">{s.code}</span>
                  {s.participants} joueur(s) · {s.challenges} défi(s)
                </span>
                <Link to={`/enseignant/arene/${s.code}`} className="font-medium text-brand-ink hover:underline">
                  Reprendre l’écran
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-navy bg-white p-5">
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold uppercase tracking-wide">À partir d’un schéma</h2>
          <p className="mt-1 text-sm text-muted">Prends en photo le schéma dessiné au tableau (ou décris-le) : la plateforme crée la base, les données et des défis dont chaque solution a été exécutée.</p>
        </div>
        <Link to="/enseignant/arene/generer" className="inline-flex shrink-0 items-center gap-2 rounded-lg border-2 border-brand px-4 py-2 text-sm font-bold text-brand-ink hover:bg-brand-light">
          <Camera className="h-4 w-4" /> Créer depuis une photo
        </Link>
      </section>

      <section className="rounded-lg border border-navy bg-white p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wide">Duels en direct</h2>
        <p className="mt-1 text-sm text-muted">Projette un duel entre deux étudiants : leurs requêtes s’écrivent à l’écran et la partie est commentée à voix haute.</p>
        {duels.data && duels.data.items.length === 0 && <p className="mt-3 text-sm text-muted">Aucun duel en cours. Dès que deux étudiants s’affrontent, leur duel apparaît ici.</p>}
        <ul className="mt-3 space-y-2">
          {duels.data?.items.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2 text-sm">
              <span className="min-w-0">
                <span className="font-semibold">{d.challenger}</span> contre <span className="font-semibold">{d.opponent}</span>
                <span className="text-muted"> · {d.title} · {d.difficulty}</span>
                <span className={`ml-2 rounded px-1.5 py-0.5 text-[11px] font-bold text-white ${d.status === 'ACTIVE' ? 'bg-red-600' : 'bg-slate-500'}`}>
                  {d.status === 'ACTIVE' ? `en cours · ${Math.floor(d.remainingSec / 60)}:${String(d.remainingSec % 60).padStart(2, '0')}` : 'en attente'}
                </span>
              </span>
              <Link to={`/enseignant/arene/duel/${d.id}`} className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-navy px-3 py-1.5 text-xs font-bold text-white">
                <Mic className="h-4 w-4" /> Commenter en direct
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-5 rounded-lg border border-navy bg-white p-5">
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wide">1. Choisis les défis (dans l’ordre où tu les cliques)</h2>
          {list.loading && <p className="mt-2 text-sm text-muted">Chargement…</p>}
          {list.error && <p role="alert" className="mt-2 text-sm text-red-700">{list.error}</p>}
          {list.data && list.data.items.length === 0 && <p className="mt-2 text-sm text-muted">Aucun défi SQL publié et corrigé automatiquement.</p>}
          <ul className="mt-3 grid gap-2 md:grid-cols-2">
            {list.data?.items.map((c) => {
              const n = picked.indexOf(c.id) + 1;
              return (
                <li key={c.id}>
                  <button
                    onClick={() => toggle(c.id)}
                    aria-pressed={n > 0}
                    className={`flex w-full items-center gap-3 rounded-lg border-2 px-3 py-2 text-left text-sm ${n > 0 ? 'border-brand bg-brand-light' : 'border-slate-200 hover:border-slate-400'}`}
                  >
                    <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${n > 0 ? 'bg-brand text-white' : 'bg-slate-200'}`}>{n > 0 ? n : ''}</span>
                    <span className="min-w-0 flex-1 truncate font-medium">{c.title}</span>
                    <span className="shrink-0 text-xs text-muted">{c.difficulty}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        <fieldset>
          <legend className="text-sm font-semibold uppercase tracking-wide">2. Temps par défi</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {LIMITS.map((l) => (
              <button
                key={l.sec}
                onClick={() => setLimit(l.sec)}
                aria-pressed={limit === l.sec}
                className={`rounded-md border px-4 py-1.5 text-sm font-semibold ${limit === l.sec ? 'border-navy bg-navy text-white' : 'border-slate-300'}`}
              >
                {l.label}
              </button>
            ))}
          </div>
        </fieldset>

        {error && (
          <p role="alert" className="rounded-md bg-red-100 px-3 py-2 text-sm text-red-800">
            {error}
          </p>
        )}

        <button onClick={create} disabled={busy || picked.length === 0} className="inline-flex items-center gap-2 rounded-lg bg-brand px-6 py-3 text-base font-bold text-white disabled:opacity-50">
          {busy ? <Swords className="h-5 w-5 animate-pulse" /> : <Play className="h-5 w-5" />} Ouvrir la salle ({picked.length} défi{picked.length > 1 ? 's' : ''})
        </button>
      </section>
    </div>
  );
}
