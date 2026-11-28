import { useState } from 'react';
import SubjectLogo from './SubjectLogo';
import { Link } from 'react-router-dom';
import type { Challenge, ChallengeStatus, Subject } from '../types';
import { Card, CardTitle, ProgressBar, Tabs, linkInk } from './ui';

const tabs: { id: ChallengeStatus; label: string }[] = [
  { id: 'en-cours', label: 'En cours' },
  { id: 'recommande', label: 'Recommandés' },
  { id: 'termine', label: 'Terminés' },
];

export default function MyChallenges({ challenges }: { challenges: Challenge[] }) {
  const [tab, setTab] = useState<ChallengeStatus>('en-cours');
  const visible = challenges.filter((c) => c.status === tab);

  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <CardTitle>Mes défis</CardTitle>
        <Tabs tabs={tabs} value={tab} onChange={setTab} />
      </div>

      <ul className="space-y-2">
        {visible.map((c) => (
          <ChallengeRow key={c.id} challenge={c} />
        ))}
        {visible.length === 0 && <li className="text-sm text-muted">Aucun défi ici pour le moment</li>}
      </ul>

      <Link to="/defis" className={`mt-4 inline-block text-xs ${linkInk}`}>
        Voir tous les défis →
      </Link>
    </Card>
  );
}

function ChallengeRow({ challenge: c }: { challenge: Challenge }) {
  const pct = Math.round((c.testsPassed / c.testsTotal) * 100);
  const notStarted = c.testsPassed === 0;
  const done = c.status === 'termine';
  const action = done ? 'Revoir' : notStarted ? 'Commencer' : 'Reprendre';

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-lg bg-white p-3 sm:flex-nowrap">
      <SubjectLogo subject={c.category as Subject} />

      {/* Sur mobile, le titre prend toute la ligne ; progression et bouton passent dessous */}
      <div className="min-w-0 flex-1 basis-[calc(100%-3.25rem)] sm:basis-auto">
        <p className="truncate text-sm font-medium">{c.title}</p>
        <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
          <span className={`h-2 w-2 rounded-full ${c.categoryColor}`} />
          {c.category} · <span className="text-navy">{c.difficulty}</span>
        </p>
      </div>

      <div className="flex-1 sm:w-32 sm:flex-none">
        <div className="mb-1 flex justify-between text-xs text-muted">
          <span className={notStarted ? '' : 'font-mono tabular-nums'}>{notStarted ? 'Nouveau' : `${c.testsPassed}/${c.testsTotal} tests`}</span>
          <span className="font-mono tabular-nums">{pct}%</span>
        </div>
        <ProgressBar value={c.testsPassed} max={c.testsTotal} color={done ? 'bg-green-600' : 'bg-navy'} />
      </div>

      <span className="w-20 shrink-0 text-right font-mono text-sm font-medium tabular-nums">+{c.points} pts</span>

      <Link
        to={`/defis/${c.id}`}
        className="flex h-9 w-24 shrink-0 items-center justify-center rounded-lg bg-navy text-xs font-medium text-white transition-colors duration-150 hover:bg-navy-light"
      >
        {action}
      </Link>
    </li>
  );
}
