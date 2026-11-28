import { Play, User as UserIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { User } from '../types';
import { rankTrend } from '../format';
import { ProgressBar, formatNumber } from './ui';

export default function HeroCard({
  user,
  resumeTitle,
  resumeId,
}: {
  user: User & { lastName?: string };
  resumeTitle: string;
  resumeId?: number;
}) {
  const xpLeft = user.xpNextLevel - user.xp;
  const rankTone = user.rankDelta > 0 ? 'text-green-400' : user.rankDelta < 0 ? 'text-red-300' : 'text-slate-300';
  const todayTone = user.pointsToday > 0 ? 'text-green-400' : 'text-slate-300';

  return (
    <section className="rounded-xl bg-navy p-6 text-white md:p-8">
      <div className="flex flex-col gap-6 md:flex-row md:items-center">
        {/* Avatar + niveau */}
        <div className="relative mx-auto shrink-0 md:mx-0">
          <div className="flex h-28 w-28 items-center justify-center overflow-hidden rounded-full bg-slate-200">
            {user.avatarUrl ? <img src={user.avatarUrl} alt="" className="h-full w-full object-cover" /> : <UserIcon className="h-16 w-16 fill-navy text-navy" />}
          </div>
          <span className="absolute right-0 bottom-1 flex h-8 w-8 items-center justify-center rounded-full border-2 border-navy bg-brand font-mono text-xs font-medium text-navy tabular-nums">
            {user.level}
          </span>
        </div>

        {/* Infos et progression */}
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-medium">
            {user.firstName} {user.lastName}
          </h1>
          <p className="mt-1 text-sm text-slate-300">
            {user.formation} · {user.league}
          </p>

          <div className="mt-5 max-w-md">
            <div className="mb-2 flex items-baseline justify-between text-sm">
              <span className="font-medium text-brand">Niveau {user.level}</span>
              <span className="font-mono text-xs text-slate-300 tabular-nums">
                {formatNumber(user.xp)} / {formatNumber(user.xpNextLevel)} XP
              </span>
            </div>
            <ProgressBar value={user.xp} max={user.xpNextLevel} color="bg-brand" track="bg-navy-light" height="h-2" />
            <p className="mt-2 text-xs text-slate-300">
              Plus que <span className="font-medium text-white">{formatNumber(xpLeft)} XP</span> avant le niveau {user.level + 1},
              soit un défi moyen
            </p>
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              to={resumeId ? `/defis/${resumeId}` : '/defis'}
              className="flex h-10 min-w-0 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-medium text-navy transition-colors duration-150 hover:bg-brand-hover"
            >
              <Play className="h-3.5 w-3.5 shrink-0 fill-current" />
              <span className="truncate">Reprendre : {resumeTitle}</span>
            </Link>
            <Link
              to="/defis"
              className="flex h-10 items-center rounded-lg border border-white/25 px-4 text-sm font-medium transition-colors duration-150 hover:bg-white/10"
            >
              Parcourir les défis
            </Link>
          </div>
        </div>

        {/* Statistiques */}
        <div className="flex gap-3 self-start md:self-auto">
          <Stat label="Points" value={formatNumber(user.points)} sub={`+${formatNumber(user.pointsToday)} aujourd'hui`} tone={todayTone} />
          <Stat label="Rang promo" value={`#${user.promoRank}`} sub={rankTrend(user.rankDelta)} tone={rankTone} />
        </div>
      </div>
    </section>
  );
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub: string; tone: string }) {
  return (
    <div className="min-w-32 rounded-lg bg-navy-light px-4 py-3">
      <p className="text-xs text-slate-300">{label}</p>
      <p className="mt-1 font-mono text-2xl font-medium tabular-nums">{value}</p>
      <p className={`mt-1 text-xs ${tone}`}>{sub}</p>
    </div>
  );
}
