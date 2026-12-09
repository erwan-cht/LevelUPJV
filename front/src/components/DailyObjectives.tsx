import { Check } from 'lucide-react';
import type { DailyObjective, StreakDay } from '../types';
import { Card, CardTitle } from './ui';

export default function DailyObjectives({
  objectives,
  streak,
  streakDays,
}: {
  objectives: DailyObjective[];
  streak: StreakDay[];
  streakDays: number;
}) {
  const done = objectives.filter((o) => o.done).length;
  const todayValidated = streak.some((d) => d.state === 'today');

  return (
    <Card>
      <div className="mb-4 flex items-center justify-between">
        <CardTitle>Objectifs du jour</CardTitle>
        <span className="font-mono text-xs text-muted tabular-nums">
          {done} / {objectives.length}
        </span>
      </div>

      <ul className="space-y-1">
        {objectives.map((o) => (
          <li key={o.label} className="flex h-10 items-center gap-3 rounded-lg bg-white px-3 text-xs">
            <span
              className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                o.done ? 'border-green-600 bg-green-600' : 'border-slate-300'
              }`}
              aria-label={o.done ? 'Terminé' : 'À faire'}
            >
              {o.done && <Check className="h-3 w-3 text-white" strokeWidth={3} />}
            </span>
            <span className={`flex-1 truncate ${o.done ? 'text-muted line-through' : ''}`}>{o.label}</span>
            <span className="font-mono text-muted tabular-nums">+{o.xp} XP</span>
          </li>
        ))}
      </ul>

      {/* Série : jours validés en navy, aujourd'hui seul en orange */}
      <ul className="mt-5 flex justify-between px-1">
        {streak.map((d, i) => (
          <li key={i} className="flex flex-col items-center gap-1">
            <span
              className={`flex h-5 w-5 items-center justify-center rounded-full border-2 ${
                d.state === 'done'
                  ? 'border-navy bg-navy text-white'
                  : d.state === 'today'
                    ? 'border-brand bg-brand text-navy'
                    : 'border-slate-300 bg-white'
              }`}
            >
              {d.state !== 'todo' && <Check className="h-3 w-3" strokeWidth={3} />}
            </span>
            <span className={`text-xs ${d.state === 'today' ? 'font-medium text-navy' : 'text-muted'}`}>{d.label}</span>
          </li>
        ))}
      </ul>

      <div className="mt-3 flex justify-between text-xs text-muted">
        <span>
          Série en cours : <span className="font-mono tabular-nums text-navy">{streakDays}</span> jours
        </span>
        {todayValidated && <span>Aujourd'hui validé</span>}
      </div>
    </Card>
  );
}
