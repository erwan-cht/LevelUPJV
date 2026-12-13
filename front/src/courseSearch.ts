import { useEffect, useState } from 'react';
import { api } from './api';

/** Une page de cours qui contient le texte cherché. */
export interface CourseHit {
  id: string;
  title: string;
  page: number;
  snippet: string;
}

/**
 * Recherche dans le texte de tous les cours, à partir de 2 caractères et 300 ms après la dernière frappe.
 * `hits` vaut null tant qu'il n'y a rien à chercher.
 */
export function useCourseSearch(q: string): { hits: CourseHit[] | null; searching: boolean } {
  const [hits, setHits] = useState<CourseHit[] | null>(null);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const text = q.trim();
    if (text.length < 2) {
      setHits(null);
      setSearching(false);
      return;
    }
    let cancelled = false;
    const t = window.setTimeout(() => {
      setSearching(true);
      api<{ items: CourseHit[] }>(`/courses/search?q=${encodeURIComponent(text)}`)
        .then((r) => !cancelled && setHits(r.items))
        .catch(() => !cancelled && setHits([]))
        .finally(() => !cancelled && setSearching(false));
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [q]);

  return { hits, searching };
}
