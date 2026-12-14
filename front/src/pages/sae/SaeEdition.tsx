import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Plus, Save, Trash2 } from 'lucide-react';
import { api, useApi } from '../../api';
import PageState from '../../components/PageState';
import { MarkdownEditor } from '../../components/forum/ForumShared';
import { eventKindLabel, fromLocalInput, toLocalInput, type EventKind } from '../../components/sae/saeShared';
import { PageTitle, buttonOutline, buttonPrimary, inputClass } from '../../components/ui';

interface Milestone {
  id?: number;
  title: string;
  description: string;
  dueAt: string;
}
interface SaeEvent {
  id?: number;
  at: string;
  kind: EventKind;
  title: string;
  message: string;
  clientNote: string;
}
interface Form {
  title: string;
  clientName: string;
  brief: string;
  clientBrief: string;
  promo: string;
  groupIds: number[];
  startsAt: string;
  endsAt: string;
  teamSize: number;
  rubric: { label: string; points: number }[];
  milestones: Milestone[];
  events: SaeEvent[];
}
interface Promos {
  promos: { promo: string; groups: { id: number; name: string; students: number }[] }[];
}

const at = (days: number, hour: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
};

/** SAE vierge : début demain matin, quatre semaines, premier message du client au début, grille type. */
const blank = (): Form => ({
  title: '',
  clientName: '',
  brief: '',
  clientBrief: '',
  promo: '',
  groupIds: [],
  startsAt: at(1, 8),
  endsAt: at(29, 18),
  teamSize: 3,
  rubric: [
    { label: 'Réponse au besoin du client', points: 8 },
    { label: 'Qualité du code et du dépôt', points: 6 },
    { label: 'Communication avec le client', points: 6 },
  ],
  milestones: [{ title: 'Maquette validée par le client', description: '', dueAt: at(8, 18) }],
  events: [{ at: at(1, 8), kind: 'MESSAGE', title: 'Premier contact', message: 'Bonjour ! Je suis ravi de travailler avec vous. Quand pouvez-vous me poser vos premières questions ?', clientNote: '' }],
});

/** Créer (/sae/nouvelle) ou modifier (/sae/:id/modifier) une SAE. */
export default function SaeEdition() {
  const { id } = useParams();
  const navigate = useNavigate();
  const promos = useApi<Promos>('/sae/manage');
  const existing = useApi<{ sae: Form & { id: number } }>(id ? `/sae/manage/${id}` : null);
  const [form, setForm] = useState<Form | null>(id ? null : blank());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (existing.data) {
      const s = existing.data.sae;
      setForm({
        title: s.title,
        clientName: s.clientName,
        brief: s.brief,
        clientBrief: s.clientBrief,
        promo: s.promo,
        groupIds: s.groupIds,
        startsAt: s.startsAt,
        endsAt: s.endsAt,
        teamSize: s.teamSize,
        rubric: s.rubric,
        milestones: s.milestones,
        events: s.events.map(({ id: eid, at: when, kind, title, message, clientNote }) => ({ id: eid, at: when, kind, title, message, clientNote })),
      });
    }
  }, [existing.data]);

  // Une seule promo : choisie d'office.
  useEffect(() => {
    if (form && !form.promo && promos.data?.promos.length === 1) setForm({ ...form, promo: promos.data.promos[0].promo });
  }, [promos.data, form]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));
  const setItem = <K extends 'milestones' | 'events' | 'rubric'>(k: K, i: number, patch: Partial<Form[K][number]>) =>
    setForm((f) => (f ? { ...f, [k]: (f[k] as Form[K][number][]).map((x, j) => (j === i ? { ...x, ...patch } : x)) } : f));
  const removeItem = (k: 'milestones' | 'events' | 'rubric', i: number) => setForm((f) => (f ? { ...f, [k]: (f[k] as unknown[]).filter((_, j) => j !== i) } : f));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setBusy(true);
    setError(null);
    try {
      if (id) {
        await api(`/sae/manage/${id}`, { method: 'PUT', body: form });
        navigate(`/sae/${id}`);
      } else {
        const r = await api<{ id: number }>('/sae/manage', { body: form });
        navigate(`/sae/${r.id}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Enregistrement impossible.');
      setBusy(false);
    }
  };

  const groups = promos.data?.promos.find((p) => p.promo === form?.promo)?.groups ?? [];
  const total = form?.rubric.reduce((s, r) => s + (Number(r.points) || 0), 0) ?? 0;

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <Link to={id ? `/sae/${id}` : '/sae'} className="inline-flex items-center gap-1 text-sm text-muted hover:text-brand-ink">
        <ArrowLeft className="h-4 w-4" /> Retour
      </Link>
      <PageTitle title={id ? 'Modifier la SAE' : 'Nouvelle SAE'} subtitle="Le sujet est montré aux étudiants ; la fiche du client et le scénario restent secrets et guident l’IA." />

      <PageState loading={(promos.loading && !promos.data) || (!!id && !form && !existing.error)} error={promos.error ?? existing.error} onRetry={() => void promos.reload()}>
        {form && (
          <form onSubmit={submit} className="space-y-5">
            <Section n={1} title="Le projet" hint="Ce que les étudiants voient : titre, dates, sujet.">
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="Titre" className="md:col-span-2">
                  <input value={form.title} onChange={(e) => set('title', e.target.value)} required minLength={5} maxLength={120} placeholder="Site vitrine pour la boulangerie Dupain" className={inputClass} />
                </Field>
                <Field label="Promo">
                  <select value={form.promo} onChange={(e) => setForm({ ...form, promo: e.target.value, groupIds: [] })} required className={inputClass}>
                    <option value="">Choisir…</option>
                    {promos.data?.promos.map((p) => (
                      <option key={p.promo}>{p.promo}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Étudiants par équipe">
                  <input type="number" min={1} max={8} value={form.teamSize} onChange={(e) => set('teamSize', Number(e.target.value))} className={inputClass} />
                </Field>
                <fieldset className="md:col-span-2">
                  <legend className="mb-1 text-sm font-medium">Groupes concernés</legend>
                  <p className="mb-2 text-xs text-muted">Pour un sujet différent pour les alternants, créez une seconde SAE sur leurs groupes.</p>
                  {groups.length === 0 ? (
                    <p className="text-xs text-muted">Choisissez d’abord la promo.</p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {groups.map((g) => (
                        <label key={g.id} className={`flex cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 text-sm ${form.groupIds.includes(g.id) ? 'border-brand bg-brand-light' : 'border-slate-300 bg-white'}`}>
                          <input
                            type="checkbox"
                            checked={form.groupIds.includes(g.id)}
                            onChange={(e) => set('groupIds', e.target.checked ? [...form.groupIds, g.id] : form.groupIds.filter((x) => x !== g.id))}
                          />
                          {g.name} <span className="text-xs text-muted">({g.students})</span>
                        </label>
                      ))}
                    </div>
                  )}
                </fieldset>
                <Field label="Début">
                  <input type="datetime-local" value={toLocalInput(form.startsAt)} onChange={(e) => set('startsAt', fromLocalInput(e.target.value))} required className={inputClass} />
                </Field>
                <Field label="Fin (rendu final)">
                  <input type="datetime-local" value={toLocalInput(form.endsAt)} onChange={(e) => set('endsAt', fromLocalInput(e.target.value))} required className={inputClass} />
                </Field>
              </div>
              <div className="mt-4 text-sm">
                <p className="mb-1 font-medium">Sujet donné aux étudiants</p>
                <MarkdownEditor id="sae-sujet" value={form.brief} onChange={(v) => set('brief', v)} rows={10} placeholder={'## Contexte\nLa boulangerie Dupain veut…\n\n## Attendus\n- …'} />
              </div>
            </Section>

            <Section n={2} title="Le client" hint="Joué par l’IA. Sa fiche reste secrète : elle guide ses réponses, sans jamais donner de code.">
              <div className="grid gap-4">
                <Field label="Nom du client affiché">
                  <input value={form.clientName} onChange={(e) => set('clientName', e.target.value)} maxLength={60} placeholder="Mme Dupain" className={inputClass} />
                </Field>
                <Field label="Fiche du client (secrète)" hint="Qui il est, son entreprise, son caractère, ses vrais besoins, ce qu’il ne dit pas tout de suite. L’IA ne donne jamais de code.">
                  <textarea
                    value={form.clientBrief}
                    onChange={(e) => set('clientBrief', e.target.value)}
                    rows={7}
                    maxLength={8000}
                    placeholder="Tu es Mme Dupain, 52 ans, gérante de la boulangerie depuis 20 ans. Pressée, peu à l’aise avec l’informatique. Tu veux surtout que les horaires soient visibles sur téléphone. Tu n’aimes pas le noir. Tu ne parles de la commande en ligne que si on te demande ce que tu voudrais plus tard."
                    className={inputClass}
                  />
                </Field>
              </div>
            </Section>

            <Section
              n={3}
              title="Jalons"
              hint="Les échéances intermédiaires, affichées sur la frise des équipes."
              action={
                <button type="button" onClick={() => set('milestones', [...form.milestones, { title: '', description: '', dueAt: form.endsAt }])} className={`${buttonOutline} px-3 py-1 text-xs`}>
                  <Plus className="h-3.5 w-3.5" /> Jalon
                </button>
              }
            >
              <ul className="space-y-3">
                {form.milestones.map((m, i) => (
                  <li key={m.id ?? `n${i}`} className="grid gap-2 rounded-xl border border-slate-200 bg-page p-3 md:grid-cols-[1fr_14rem_auto]">
                    <input aria-label="Titre du jalon" value={m.title} onChange={(e) => setItem('milestones', i, { title: e.target.value })} placeholder="Maquette validée" className={inputClass} />
                    <input aria-label="Échéance" type="datetime-local" value={toLocalInput(m.dueAt)} onChange={(e) => setItem('milestones', i, { dueAt: fromLocalInput(e.target.value) })} className={inputClass} />
                    <RemoveButton onClick={() => removeItem('milestones', i)} />
                    <input aria-label="Description du jalon" value={m.description} onChange={(e) => setItem('milestones', i, { description: e.target.value })} placeholder="Ce qui est attendu (facultatif)" className={`${inputClass} md:col-span-3`} />
                  </li>
                ))}
              </ul>
            </Section>

            <Section
              n={4}
              title="Scénario minuté"
              hint="Chaque événement arrive à la même date pour toutes les équipes : le client envoie son message, puis applique la consigne cachée."
              action={
                <button
                  type="button"
                  onClick={() => set('events', [...form.events, { at: form.startsAt, kind: 'REQUIREMENT_CHANGE', title: '', message: '', clientNote: '' }])}
                  className={`${buttonOutline} px-3 py-1 text-xs`}
                >
                  <Plus className="h-3.5 w-3.5" /> Événement
                </button>
              }
            >
              <ul className="space-y-3">
                {form.events.map((ev, i) => (
                  <li key={ev.id ?? `n${i}`} className="grid gap-2 rounded-xl border border-slate-200 bg-page p-3 md:grid-cols-[14rem_12rem_1fr_auto]">
                    <input aria-label="Date de l’événement" type="datetime-local" value={toLocalInput(ev.at)} onChange={(e) => setItem('events', i, { at: fromLocalInput(e.target.value) })} className={inputClass} />
                    <select aria-label="Type" value={ev.kind} onChange={(e) => setItem('events', i, { kind: e.target.value as EventKind })} className={inputClass}>
                      {(Object.keys(eventKindLabel) as EventKind[]).map((k) => (
                        <option key={k} value={k}>
                          {eventKindLabel[k]}
                        </option>
                      ))}
                    </select>
                    <input aria-label="Titre de l’événement" value={ev.title} onChange={(e) => setItem('events', i, { title: e.target.value })} placeholder="Commande en ligne" className={inputClass} />
                    <RemoveButton onClick={() => removeItem('events', i)} />
                    <textarea aria-label="Message du client" value={ev.message} onChange={(e) => setItem('events', i, { message: e.target.value })} rows={2} placeholder="Message du client aux équipes" className={`${inputClass} md:col-span-4`} />
                    <input
                      aria-label="Consigne cachée"
                      value={ev.clientNote}
                      onChange={(e) => setItem('events', i, { clientNote: e.target.value })}
                      placeholder="Consigne cachée pour l’IA à partir de cette date (facultatif)"
                      className={`${inputClass} md:col-span-4`}
                    />
                  </li>
                ))}
              </ul>
            </Section>

            <Section
              n={5}
              title={`Grille d’évaluation · ${total} points`}
              hint="Visible des étudiants dès le début ; leur note apparaît une fois la SAE terminée."
              action={
                <button type="button" onClick={() => set('rubric', [...form.rubric, { label: '', points: 4 }])} className={`${buttonOutline} px-3 py-1 text-xs`}>
                  <Plus className="h-3.5 w-3.5" /> Critère
                </button>
              }
            >
              <ul className="space-y-2">
                {form.rubric.map((r, i) => (
                  <li key={i} className="grid grid-cols-[1fr_6rem_auto] gap-2">
                    <input aria-label="Critère" value={r.label} onChange={(e) => setItem('rubric', i, { label: e.target.value })} className={inputClass} />
                    <input aria-label="Points" type="number" min={1} max={100} value={r.points} onChange={(e) => setItem('rubric', i, { points: Number(e.target.value) })} className={inputClass} />
                    <RemoveButton onClick={() => removeItem('rubric', i)} />
                  </li>
                ))}
              </ul>
            </Section>

            {error && (
              <p role="alert" className="rounded bg-red-50 px-3 py-2 text-sm text-red-800">
                {error}
              </p>
            )}
            <button type="submit" disabled={busy} className={buttonPrimary}>
              <Save className="h-4 w-4" aria-hidden="true" /> {busy ? 'Enregistrement…' : id ? 'Enregistrer' : 'Créer la SAE (en préparation)'}
            </button>
          </form>
        )}
      </PageState>
    </div>
  );
}

function Field({ label, hint, className = '', children }: { label: string; hint?: string; className?: string; children: ReactNode }) {
  return (
    <label className={`block text-sm ${className}`}>
      <span className="mb-1 block font-medium">{label}</span>
      {hint && <span className="mb-1 block text-xs text-muted">{hint}</span>}
      {children}
    </label>
  );
}

function RemoveButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label="Retirer" className="flex items-center justify-center rounded-md border border-slate-300 px-2 text-red-600 hover:border-red-600">
      <Trash2 className="h-4 w-4" />
    </button>
  );
}

function Section({ n, title, hint, action, children }: { n: number; title: string; hint: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
      <div className="mb-4 flex items-start gap-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand text-sm font-bold text-white">{n}</span>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold">{title}</h2>
          <p className="text-xs text-muted">{hint}</p>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
