import { Fragment, useState } from 'react';
import { TrendingUp } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { RankingEntry } from '../types';
import { Avatar, Card, CardTitle, Delta, Tabs, formatNumber, linkInk } from './ui';

type Scope = 'promo' | 'groupe';

export default function Ranking({ promo, groupe }: { promo: RankingEntry[]; groupe: RankingEntry[] }) {
  const [scope, setScope] = useState<Scope>('promo');
  const entries = scope === 'promo' ? promo : groupe;

  const meIndex = entries.findIndex((e) => e.isMe);
  const me = entries[meIndex];
  const ahead = meIndex > 0 ? entries[meIndex - 1] : undefined;
  const gap = me && ahead && ahead.rank === me.rank - 1 ? ahead.points - me.points : undefined;

  return (
    <Card>
      <div className="mb-4 flex items-center justify-between">
        <CardTitle>Classement</CardTitle>
        <Tabs
          tabs={[
            { id: 'promo', label: 'Promo' },
            { id: 'groupe', label: 'Groupe' },
          ]}
          value={scope}
          onChange={setScope}
        />
      </div>

      <ol className="space-y-1">
        {entries.map((e, i) => {
          const skipped = i > 0 && e.rank - entries[i - 1].rank > 1;
          return (
            <Fragment key={e.rank}>
              {skipped && (
                <li aria-hidden className="py-1 text-center text-xs leading-none text-muted">
                  · · ·
                </li>
              )}
              <li
                className={`flex h-10 items-center gap-3 rounded-lg px-3 text-sm ${
                  e.isMe ? 'border border-brand bg-brand-light' : 'bg-white'
                }`}
              >
                <span className="w-6 font-mono text-xs text-muted tabular-nums">{e.rank}</span>
                <Avatar initials={e.initials} color={e.isMe ? 'bg-brand text-navy!' : 'bg-navy'} />
                <span className={`flex-1 truncate text-xs ${e.isMe ? 'font-medium' : ''}`}>{e.name}</span>
                <span className="font-mono text-xs tabular-nums">{formatNumber(e.points)} pts</span>
                <span className="w-8 text-right">
                  <Delta value={e.delta} />
                </span>
              </li>
            </Fragment>
          );
        })}
      </ol>

      {gap !== undefined && ahead && (
        <p className="mt-3 flex items-center gap-2 rounded-lg bg-white px-3 py-2 text-xs">
          <TrendingUp className="h-4 w-4 shrink-0 text-muted" strokeWidth={1.5} />
          <span>
            À <span className="font-mono font-medium tabular-nums">{gap} pts</span> de {ahead.name.split(' ')[0]} (#{ahead.rank}) : un défi
            facile suffit
          </span>
        </p>
      )}

      <Link to="/classement" className={`mt-4 inline-block text-xs ${linkInk}`}>
        Voir le classement complet →
      </Link>
    </Card>
  );
}
