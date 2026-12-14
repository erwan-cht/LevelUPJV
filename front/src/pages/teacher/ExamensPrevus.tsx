import { useState } from 'react';
import { Check, Pencil, Trash2, X } from 'lucide-react';
import { api, useApi } from '../../api';
import PageState from '../../components/PageState';
import { ExamForm, ExamRow, type PlannedExam } from '../../components/PlannedExams';
import { Card, CardTitle, PageTitle, inputClass } from '../../components/ui';

interface Target {
  promo: string;
  groups: { id: number; name: string }[];
}

interface ManageData {
  targets: Target[];
  pending: PlannedExam[];
  upcoming: PlannedExam[];
}

const small = 'inline-flex items-center gap-1 rounded border px-2 py-1 text-xs';

/** Promo et groupe visés par un examen (groupe vide : toute la promo). */
function ScopeFields({ targets, promo, groupId, onChange }: { targets: Target[]; promo: string; groupId: number | null; onChange: (promo: string, groupId: number | null) => void }) {
  const groups = targets.find((t) => t.promo === promo)?.groups ?? [];
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="block text-sm">
        <span className="mb-1 block font-medium">Promo</span>
        <select value={promo} onChange={(e) => onChange(e.target.value, null)} className={inputClass}>
          {targets.map((t) => (
            <option key={t.promo} value={t.promo}>
              {t.promo}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm">
        <span className="mb-1 block font-medium">Groupe</span>
        <select value={groupId ?? ''} onChange={(e) => onChange(promo, e.target.value ? Number(e.target.value) : null)} className={inputClass}>
          <option value="">Toute la promo</option>
          {groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

/** Examens prévus : propositions des étudiants à valider, ajout direct, modification et suppression. */
export default function ExamensPrevus() {
  const data = useApi<ManageData>('/planned-exams/manage');
  const targets = data.data?.targets ?? [];
  const [scope, setScope] = useState<{ promo: string; groupId: number | null } | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Examen en cours de modification, avec sa portée ; `approve` : la modification valide aussi la proposition.
  const [editing, setEditing] = useState<{ exam: PlannedExam; promo: string; groupId: number | null; approve: boolean } | null>(null);
  const [rejecting, setRejecting] = useState<{ id: number; reason: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null);

  const addScope = scope ?? (targets[0] ? { promo: targets[0].promo, groupId: null } : null);

  const run = async (action: () => Promise<unknown>, done?: string) => {
    setError(null);
    setNotice(null);
    try {
      await action();
      if (done) setNotice(done);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action impossible.');
    } finally {
      void data.reload();
    }
  };

  const editForm = (exam: PlannedExam) =>
    editing?.exam.id === exam.id && (
      <li key={exam.id} className="rounded-md border border-brand bg-white p-3">
        <ExamForm
          initial={exam}
          submitLabel={editing.approve ? 'Valider avec ces modifications' : 'Enregistrer'}
          extra={<ScopeFields targets={targets} promo={editing.promo} groupId={editing.groupId} onChange={(promo, groupId) => setEditing({ ...editing, promo, groupId })} />}
          onSubmit={async (value) => {
            await api(`/planned-exams/${exam.id}`, {
              method: 'PATCH',
              body: { ...value, promo: editing.promo, groupId: editing.groupId, ...(editing.approve ? { action: 'approve' } : {}) },
            });
            setEditing(null);
            setNotice(editing.approve ? 'Examen validé : il apparaît dans le calendrier des étudiants.' : 'Examen modifié.');
            void data.reload();
          }}
          onCancel={() => setEditing(null)}
        />
      </li>
    );

  return (
    <div className="space-y-5">
      <PageTitle title="Examens prévus" subtitle="Le calendrier des examens de vos promos : validez les propositions des étudiants ou ajoutez vous-même un examen." />

      {notice && (
        <p role="status" className="rounded bg-green-100 px-3 py-2 text-sm text-green-800">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      )}

      <PageState loading={data.loading} error={data.error} onRetry={() => void data.reload()}>
        {targets.length === 0 ? (
          <Card>
            <p className="text-sm text-muted">Vous n’avez encore aucun groupe : un administrateur doit vous rattacher à une promo pour gérer ses examens.</p>
          </Card>
        ) : (
          <div className="grid gap-5 lg:grid-cols-[400px_1fr]">
            <Card>
              <CardTitle>Ajouter un examen</CardTitle>
              <div className="mt-4">
                {addScope && (
                  <ExamForm
                    key={formKey}
                    submitLabel="Ajouter au calendrier"
                    extra={<ScopeFields targets={targets} promo={addScope.promo} groupId={addScope.groupId} onChange={(promo, groupId) => setScope({ promo, groupId })} />}
                    onSubmit={async (value) => {
                      await api('/planned-exams/manage', { body: { ...value, promo: addScope.promo, groupId: addScope.groupId } });
                      setFormKey((k) => k + 1);
                      setNotice('Examen ajouté : il apparaît dans le calendrier des étudiants.');
                      void data.reload();
                    }}
                  />
                )}
              </div>
            </Card>

            <div className="min-w-0 space-y-5">
              <Card>
                <CardTitle>
                  Propositions des étudiants {data.data && data.data.pending.length > 0 && <span className="ml-1 rounded-full bg-amber-500 px-2 py-0.5 text-xs text-white">{data.data.pending.length}</span>}
                </CardTitle>
                {data.data?.pending.length === 0 ? (
                  <p className="mt-3 text-sm text-muted">Aucune proposition en attente.</p>
                ) : (
                  <ul className="mt-3 space-y-2">
                    {data.data?.pending.map((e) =>
                      editForm(e) || (
                        <ExamRow key={e.id} exam={e} scope>
                          {rejecting?.id === e.id ? (
                            <span className="flex flex-wrap items-center gap-1.5">
                              <label className="sr-only" htmlFor={`motif-${e.id}`}>
                                Motif du refus
                              </label>
                              <input
                                id={`motif-${e.id}`}
                                value={rejecting.reason}
                                onChange={(ev) => setRejecting({ id: e.id, reason: ev.target.value })}
                                maxLength={200}
                                placeholder="Motif (facultatif)"
                                className="w-40 rounded border border-slate-300 px-2 py-1 text-xs"
                              />
                              <button
                                onClick={() => void run(() => api(`/planned-exams/${e.id}`, { method: 'PATCH', body: { action: 'reject', reason: rejecting.reason } }), 'Proposition refusée.').then(() => setRejecting(null))}
                                className={`${small} border-red-600 bg-red-600 font-semibold text-white`}
                              >
                                Refuser
                              </button>
                              <button onClick={() => setRejecting(null)} className={`${small} border-slate-300`}>
                                Annuler
                              </button>
                            </span>
                          ) : (
                            <>
                              <button
                                onClick={() => void run(() => api(`/planned-exams/${e.id}`, { method: 'PATCH', body: { action: 'approve' } }), 'Examen validé : il apparaît dans le calendrier des étudiants.')}
                                className={`${small} border-green-700 bg-green-700 font-semibold text-white`}
                              >
                                <Check className="h-3.5 w-3.5" aria-hidden="true" /> Valider
                              </button>
                              <button onClick={() => setEditing({ exam: e, promo: e.promo, groupId: e.groupId, approve: true })} className={`${small} border-slate-300`}>
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Corriger
                              </button>
                              <button onClick={() => setRejecting({ id: e.id, reason: '' })} className={`${small} border-red-600 text-red-600`}>
                                <X className="h-3.5 w-3.5" aria-hidden="true" /> Refuser
                              </button>
                            </>
                          )}
                          {e.proposedBy && <span className="w-full text-right text-[11px] text-muted">Proposé par {e.proposedBy}</span>}
                        </ExamRow>
                      ),
                    )}
                  </ul>
                )}
              </Card>

              <Card>
                <CardTitle>Calendrier</CardTitle>
                {data.data?.upcoming.length === 0 ? (
                  <p className="mt-3 text-sm text-muted">Aucun examen à venir.</p>
                ) : (
                  <ul className="mt-3 space-y-2">
                    {data.data?.upcoming.map((e) =>
                      editForm(e) || (
                        <ExamRow key={e.id} exam={e} scope>
                          <button onClick={() => setEditing({ exam: e, promo: e.promo, groupId: e.groupId, approve: false })} className={`${small} border-slate-300`} aria-label={`Modifier ${e.title}`}>
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          {confirmDelete === e.id ? (
                            <>
                              <button onClick={() => void run(() => api(`/planned-exams/${e.id}`, { method: 'DELETE' }), 'Examen supprimé.').then(() => setConfirmDelete(null))} className={`${small} border-red-600 bg-red-600 font-semibold text-white`}>
                                Supprimer
                              </button>
                              <button onClick={() => setConfirmDelete(null)} className={`${small} border-slate-300`}>
                                Annuler
                              </button>
                            </>
                          ) : (
                            <button onClick={() => setConfirmDelete(e.id)} className={`${small} border-red-600 text-red-600`} aria-label={`Supprimer ${e.title}`}>
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          )}
                          {e.proposedByStudent && e.proposedBy && <span className="w-full text-right text-[11px] text-muted">Proposé par {e.proposedBy}{e.reviewedBy && `, validé par ${e.reviewedBy}`}</span>}
                        </ExamRow>
                      ),
                    )}
                  </ul>
                )}
              </Card>
            </div>
          </div>
        )}
      </PageState>
    </div>
  );
}
