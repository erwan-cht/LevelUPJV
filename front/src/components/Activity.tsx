import type { ActivityDay } from '../types';
import { Card, CardTitle } from './ui';

const CHART_HEIGHT = 112; // px pour la barre la plus haute

export default function Activity({ days }: { days: ActivityDay[] }) {
  const max = Math.max(...days.map((d) => d.points), 1);
  const total = days.reduce((sum, d) => sum + d.points, 0);
  const best = days.reduce((a, b) => (b.points > a.points ? b : a));
  const bestLabel = best.isToday ? "aujourd'hui" : best.label.toLowerCase();

  return (
    <Card>
      <div className="mb-4 flex items-center justify-between">
        <CardTitle>Mon activité</CardTitle>
        <span className="text-xs text-muted">7 derniers jours</span>
      </div>

      {/* Une seule couleur forte : aujourd'hui. Les autres jours restent neutres. */}
      <div className="flex items-end justify-around gap-2 border-b border-navy/10 px-2 pb-2">
        {days.map((d, i) => (
          <div key={i} className="flex w-10 min-w-0 flex-col items-center">
            <span className={`mb-1 font-mono text-[11px] tabular-nums ${d.isToday ? 'font-medium text-navy' : 'text-muted'}`}>{d.points}</span>
            <div
              className={`w-full rounded-t ${d.isToday ? 'bg-brand' : 'bg-slate-300'}`}
              style={{ height: Math.max(2, (d.points / max) * CHART_HEIGHT) }}
            />
          </div>
        ))}
      </div>
      <div className="flex justify-around gap-2 px-2 pt-2">
        {days.map((d, i) => (
          <span key={i} className={`w-10 text-center text-xs ${d.isToday ? 'font-medium text-navy' : 'text-muted'}`}>
            {d.label}
          </span>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap justify-between gap-2 rounded-lg bg-white px-3 py-2 text-xs">
        <span>
          <span className="font-mono font-medium tabular-nums">{total} pts</span> gagnés cette semaine
        </span>
        <span className="text-muted">Meilleur jour : {bestLabel}</span>
      </div>
    </Card>
  );
}
