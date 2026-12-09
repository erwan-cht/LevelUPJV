import { Link } from 'react-router-dom';
import { Avatar } from './ui';

export default function DuelBanner({ players, count }: { players: { initials: string; color: string }[]; count: number }) {
  return (
    <section className="flex flex-col gap-4 rounded-xl border border-navy/10 bg-white p-6 sm:flex-row sm:items-center">
      <div className="flex-1">
        <h2 className="text-lg font-medium">Duel en temps réel</h2>
        <p className="mt-1 max-w-md text-sm text-muted">
          Affronte un camarade sur le même exercice : le plus rapide à réussir tous les tests remporte les points.
        </p>
      </div>

      <div className="flex items-center gap-4">
        <div className="flex -space-x-2">
          {players.map((p) => (
            <Avatar key={p.initials} initials={p.initials} color={p.color} className="ring-2 ring-white" />
          ))}
        </div>
        <span className="flex items-center gap-2 text-xs text-muted">
          <span className="h-2 w-2 rounded-full bg-green-600" />
          <span>
            <span className="font-mono tabular-nums text-navy">{count}</span> en ligne
          </span>
        </span>
        <Link
          to="/duels"
          className="flex h-10 items-center rounded-lg bg-navy px-5 text-sm font-medium text-white transition-colors duration-150 hover:bg-navy-light"
        >
          Lancer un duel
        </Link>
      </div>
    </section>
  );
}
