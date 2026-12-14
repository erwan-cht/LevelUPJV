import { Link } from 'react-router-dom';
import { Target } from 'lucide-react';
import { useApi } from '../api';
import type { WeaknessData } from '../pages/PointsFaibles';
import { Card, CardTitle, linkInk } from './ui';

/** Accueil : le point faible principal de l'étudiant et le premier défi conseillé (rien tant qu'il n'y en a pas). */
export default function WeakSpot() {
  const data = useApi<WeaknessData>('/me/weaknesses');
  const top = data.data?.weak[0];
  if (!top) return null;
  const next = top.challenges[0];

  return (
    <Card>
      <CardTitle>
        <span className="inline-flex items-center gap-2">
          <Target className="h-4 w-4 text-red-500" aria-hidden="true" /> À retravailler
        </span>
      </CardTitle>
      <p className="mt-2 text-sm">
        <span className="font-medium">{top.label}</span> <span className="text-xs text-muted">· maîtrise {top.percent} %</span>
      </p>
      {next && (
        <Link to={`/defis/${next.id}`} className="mt-2 block rounded-md bg-white px-3 py-2 text-sm hover:ring-2 hover:ring-brand/40">
          Défi conseillé : <span className="font-medium">{next.title}</span>
        </Link>
      )}
      <Link to="/points-faibles" className={`${linkInk} mt-3 inline-block text-sm`}>
        Voir mes points faibles
      </Link>
    </Card>
  );
}
