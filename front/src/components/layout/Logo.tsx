import { Link } from 'react-router-dom';

export default function Logo({ to = '/', badge }: { to?: string; badge?: string }) {
  return (
    <Link to={to} className="flex shrink-0 items-center gap-1 text-lg font-semibold">
      <img src="/logo_levelupjv_sans_fond.png" alt="" className="h-8 w-auto" />
      <span>
        Level<span className="text-brand">UP</span>JV
      </span>
      {badge && (
        <span className="ml-1 hidden rounded bg-navy px-1.5 py-0.5 text-[11px] font-medium text-white sm:inline">
          {badge}
        </span>
      )}
    </Link>
  );
}
