import { FlaskConical, Sparkles } from 'lucide-react';

// ───────────── Types (reflet de back/src/counterexample.ts) ─────────────

interface Table {
  columns: string[];
  rows: string[][];
}

export interface CounterTable extends Table {
  name: string;
  /** Cellules qui diffèrent du jeu de données du défi. */
  changed: boolean[][];
  /** Lignes absentes du jeu de données du défi. */
  added: boolean[];
  originalRows: number;
}

export interface Counterexample {
  kind: 'order' | 'subset' | 'values' | 'null';
  severity: 'error' | 'warning';
  note: string;
  tables: CounterTable[];
  expected: Table;
  obtained: Table;
  rows: number;
  rowsBefore: number;
  tested: number;
  explainable: boolean;
}

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

function Result({ title, table, tone }: { title: string; table: Table; tone: 'green' | 'red' }) {
  return (
    <div>
      <p className={`mb-1 text-xs font-semibold ${tone === 'green' ? 'text-green-700' : 'text-red-700'}`}>
        {title} · {plural(table.rows.length, 'ligne', 'lignes')}
      </p>
      <div className={`overflow-x-auto rounded border border-slate-200 ${tone === 'green' ? 'bg-green-50' : 'bg-red-50'}`}>
        <table className="w-full text-left font-mono text-xs">
          <thead className="bg-slate-100">
            <tr>
              {table.columns.map((c, i) => (
                <th key={i} className="px-3 py-1.5 font-semibold">{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((r, i) => (
              <tr key={i} className="border-t border-slate-200">
                {r.map((v, j) => (
                  <td key={j} className="px-3 py-1.5">{v}</td>
                ))}
              </tr>
            ))}
            {table.rows.length === 0 && (
              <tr>
                <td colSpan={Math.max(table.columns.length, 1)} className="px-3 py-2 text-muted">Aucune ligne.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/**
 * Contre-exemple trouvé par la plateforme : une petite base, au même schéma que le défi, sur laquelle la requête de
 * l'étudiant ne donne pas le résultat attendu alors qu'elle passait sur le jeu de données.
 */
export default function CounterexamplePanel({
  counter,
  refused,
  busy,
  onReplay,
}: {
  counter: Counterexample;
  /** La réponse a été refusée à cause de ce contre-exemple (sinon : acceptée, avec cette remarque). */
  refused: boolean;
  busy?: boolean;
  /** Rejoue la requête pas à pas sur cette base (absent : pas de bouton). */
  onReplay?: () => void;
}) {
  const edited = counter.tables.some((t) => t.added.some(Boolean) || t.changed.some((r) => r.some(Boolean)));

  return (
    <div role="status" className={`viz-row space-y-3 rounded-lg border-2 p-4 ${refused ? 'border-red-400 bg-red-50/60' : 'border-brand bg-brand-light'}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm font-semibold text-navy">
            <FlaskConical className={`h-4 w-4 shrink-0 ${refused ? 'text-red-600' : 'text-brand'}`} />
            {refused ? 'Contre-exemple : une base où ta requête se trompe' : 'Réponse acceptée, mais regarde cette base'}
          </p>
          {/* Refusée : le message au-dessus du panneau a déjà tout dit. */}
          {!refused && <p className="mt-1 text-sm">Ta requête donne le bon résultat sur le jeu de données du défi. Elle ne le donnerait pas sur la base ci-dessous.</p>}
        </div>
        <p className="shrink-0 rounded bg-white/70 px-2 py-1 font-mono text-[11px] text-muted">
          {plural(counter.tested, 'base essayée', 'bases essayées')} · réduite de {counter.rowsBefore} à {plural(counter.rows, 'ligne', 'lignes')}
        </p>
      </div>

      <p className="text-xs italic text-muted">{counter.note}</p>

      <div className="grid gap-3 md:grid-cols-2">
        {counter.tables.map((t) => (
          <div key={t.name}>
            <p className="mb-1 text-xs font-semibold">
              {t.name}
              <span className="ml-2 font-normal text-muted">
                {plural(t.rows.length, 'ligne', 'lignes')} (sur {t.originalRows} dans le défi)
              </span>
            </p>
            <div className="overflow-x-auto rounded border border-slate-200 bg-white">
              <table className="w-full text-left font-mono text-xs">
                <thead className="bg-slate-100">
                  <tr>
                    {t.columns.map((c) => (
                      <th key={c} className="px-3 py-1.5 font-semibold">{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {t.rows.map((r, i) => (
                    <tr key={i} className={`border-t border-slate-200 ${t.added[i] ? 'bg-brand/15' : ''}`}>
                      {r.map((v, j) => (
                        <td key={j} className={`px-3 py-1.5 ${t.changed[i]?.[j] ? 'bg-brand/25 font-semibold' : ''}`}>{v}</td>
                      ))}
                    </tr>
                  ))}
                  {t.rows.length === 0 && (
                    <tr>
                      <td colSpan={Math.max(t.columns.length, 1)} className="px-3 py-2 font-sans text-muted">Table vide.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </div>
      {edited && (
        <p className="flex items-center gap-2 text-[11px] text-muted">
          <span className="inline-block h-3 w-3 rounded-sm bg-brand/40" /> valeur modifiée ou ligne ajoutée par rapport au jeu de données du défi
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <Result title="ATTENDU SUR CETTE BASE" table={counter.expected} tone="green" />
        <Result title="CE QUE RENVOIE TA REQUÊTE" table={counter.obtained} tone="red" />
      </div>

      {counter.explainable && onReplay && (
        <button onClick={onReplay} disabled={busy} className="inline-flex items-center gap-2 rounded-md bg-navy px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60">
          <Sparkles className="h-4 w-4" /> Voir l’exécution pas à pas sur cette base
        </button>
      )}
    </div>
  );
}
