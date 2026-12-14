import { useState } from 'react';
import { Plus } from 'lucide-react';
import { api, useApi } from '../api';
import PageState from '../components/PageState';
import { ExamForm, ExamRow, type PlannedExam } from '../components/PlannedExams';
import { Breadcrumb, Card, CardTitle, PageTitle, buttonPrimary } from '../components/ui';

interface CalendarData {
  me: { promo: string | null; groupId: number | null; groupName: string | null };
  items: PlannedExam[];
  mine: PlannedExam[];
}

const statusBadge: Record<PlannedExam['status'], { label: string; className: string }> = {
  PENDING: { label: 'En attente de validation', className: 'bg-amber-100 text-amber-900' },
  APPROVED: { label: 'Validé', className: 'bg-green-100 text-green-800' },
  REJECTED: { label: 'Refusé', className: 'bg-red-100 text-red-800' },
};

/** Calendrier des examens : ceux de sa promo et de son groupe, validés par un enseignant ; l'étudiant peut en proposer. */
export default function Calendrier() {
  const cal = useApi<CalendarData>('/planned-exams');
  const [proposing, setProposing] = useState(false);
  const [wholePromo, setWholePromo] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const me = cal.data?.me;

  const remove = async (exam: PlannedExam) => {
    try {
      await api(`/planned-exams/${exam.id}`, { method: 'DELETE' });
    } finally {
      void cal.reload();
    }
  };

  return (
    <div className="space-y-5">
      <Breadcrumb items={[{ label: 'Accueil', to: '/' }, { label: 'Calendrier des examens' }]} />
      <PageTitle
        title="Calendrier des examens"
        subtitle={me?.promo ? `Les examens à venir de ${me.groupName ?? me.promo}, validés par tes enseignants.` : 'Les examens à venir de ta promo.'}
      />

      <PageState loading={cal.loading} error={cal.error} onRetry={() => void cal.reload()}>
        <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
          <Card className="min-w-0">
            <CardTitle>À venir</CardTitle>
            {!me?.promo ? (
              <p className="mt-3 text-sm text-muted">Tu n’es inscrit dans aucun groupe : demande à l’administration de t’ajouter à ta promo.</p>
            ) : cal.data?.items.length === 0 ? (
              <p className="mt-3 text-sm text-muted">Aucun examen prévu pour l’instant.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {cal.data?.items.map((e) => (
                  <ExamRow key={e.id} exam={e}>
                    <span className="text-xs text-muted">{e.groupId === null ? 'Toute la promo' : 'Ton groupe'}</span>
                  </ExamRow>
                ))}
              </ul>
            )}
          </Card>

          <div className="space-y-5">
            {me?.promo && (
              <Card>
                <CardTitle>Proposer un examen</CardTitle>
                {notice && (
                  <p role="status" className="mt-3 rounded bg-green-100 px-3 py-2 text-sm text-green-800">
                    {notice}
                  </p>
                )}
                {proposing ? (
                  <div className="mt-3">
                    <ExamForm
                      submitLabel="Envoyer la proposition"
                      extra={
                        <fieldset className="text-sm">
                          <legend className="mb-1 font-medium">Pour qui ?</legend>
                          <label className="mr-4 inline-flex items-center gap-1.5">
                            <input type="radio" name="portee" checked={!wholePromo} onChange={() => setWholePromo(false)} /> Mon groupe
                          </label>
                          <label className="inline-flex items-center gap-1.5">
                            <input type="radio" name="portee" checked={wholePromo} onChange={() => setWholePromo(true)} /> Toute la promo {me.promo}
                          </label>
                        </fieldset>
                      }
                      onSubmit={async (value) => {
                        await api('/planned-exams', { body: { ...value, wholePromo } });
                        setProposing(false);
                        setNotice('Proposition envoyée : elle apparaîtra dans le calendrier quand un enseignant l’aura validée.');
                        void cal.reload();
                      }}
                      onCancel={() => setProposing(false)}
                    />
                  </div>
                ) : (
                  <>
                    <p className="mt-2 text-sm text-muted">Un enseignant t’a annoncé un examen qui n’est pas encore ici ? Propose-le : il apparaîtra dès qu’un enseignant de ta promo l’aura validé.</p>
                    <button
                      onClick={() => {
                        setProposing(true);
                        setNotice(null);
                      }}
                      className={`${buttonPrimary} mt-3 w-full`}
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" /> Proposer un examen
                    </button>
                  </>
                )}
              </Card>
            )}

            {(cal.data?.mine.length ?? 0) > 0 && (
              <Card>
                <CardTitle>Mes propositions</CardTitle>
                <ul className="mt-3 space-y-2">
                  {cal.data?.mine.map((e) => (
                    <ExamRow key={e.id} exam={e}>
                      <span className={`rounded px-2 py-0.5 text-[11px] font-semibold ${statusBadge[e.status].className}`}>{statusBadge[e.status].label}</span>
                      <button onClick={() => void remove(e)} className="rounded border border-slate-300 px-2 py-0.5 text-[11px] hover:bg-slate-50">
                        {e.status === 'PENDING' ? 'Retirer' : 'Effacer'}
                      </button>
                      {e.status === 'REJECTED' && e.rejectReason && <span className="w-full text-[11px] text-red-800">Motif : {e.rejectReason}</span>}
                    </ExamRow>
                  ))}
                </ul>
              </Card>
            )}
          </div>
        </div>
      </PageState>
    </div>
  );
}
