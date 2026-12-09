import { useEffect, useState } from 'react';
import { Check, Lock } from 'lucide-react';
import { api, useApi } from '../api';
import Character from '../components/Character';
import PageState from '../components/PageState';
import { useMe } from '../me';
import { Breadcrumb, Card, CardTitle, PageTitle, Tabs, Toggle, buttonOutline, buttonPrimary } from '../components/ui';

type Category = 'skin' | 'hat' | 'outfit' | 'background';
type Selection = Record<Category, string>;

interface Item {
  id: string;
  category: Category;
  name: string;
  unlocked: boolean;
  /** Pour un objet verrouillé : comment l'obtenir. */
  hint: string;
}

interface CosmeticsData {
  selected: Selection;
  showCharacter: boolean;
  hasPhoto: boolean;
  level: number;
  items: Item[];
}

const tabs: { id: Category; label: string }[] = [
  { id: 'skin', label: 'Skin' },
  { id: 'hat', label: 'Chapeau / casque' },
  { id: 'outfit', label: 'Tenue' },
  { id: 'background', label: 'Fond' },
];

/** Personnalisation du personnage : skin, chapeau ou casque, tenue. */
export default function Personnage() {
  const { data, loading, error, reload } = useApi<CosmeticsData>('/cosmetics');
  const { me, refreshMe } = useMe();
  const [draft, setDraft] = useState<Selection | null>(null);
  const [showCharacter, setShowCharacter] = useState(false);
  const [tab, setTab] = useState<Category>('skin');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  // Le brouillon part du choix enregistré.
  useEffect(() => {
    if (data) {
      setDraft(data.selected);
      setShowCharacter(data.showCharacter);
    }
  }, [data]);

  const dirty = Boolean(data && draft) && (JSON.stringify(draft) !== JSON.stringify(data!.selected) || showCharacter !== data!.showCharacter);

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    setMessage(null);
    try {
      await api('/cosmetics', { method: 'PUT', body: { ...draft, showCharacter } });
      await reload();
      refreshMe();
      setMessage({ ok: true, text: 'Ton personnage est enregistré.' });
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : 'Enregistrement impossible.' });
    } finally {
      setSaving(false);
    }
  };

  const unlockedCount = data?.items.filter((i) => i.unlocked).length ?? 0;
  const name = (cat: Category) => data?.items.find((i) => i.id === draft?.[cat])?.name ?? '';

  return (
    <div className="space-y-5">
      <Breadcrumb items={[{ label: 'Accueil', to: '/' }, { label: 'Mon profil', to: '/profil' }, { label: 'Mon personnage' }]} />
      <PageTitle
        title="Mon personnage"
        subtitle={data ? `Choisis ton skin, ton chapeau, ta tenue et ton fond. ${unlockedCount} objets sur ${data.items.length} débloqués : gagne des niveaux et des badges pour en obtenir d’autres.` : 'Choisis ton skin, ton chapeau, ta tenue et ton fond.'}
      />

      <PageState loading={loading && !data} error={data ? null : error} onRetry={reload}>
        {data && draft && (
          <div className="grid items-start gap-5 lg:grid-cols-[320px_1fr]">
            {/* Aperçu */}
            <Card className="lg:sticky lg:top-20">
              <div className="mx-auto aspect-square w-full max-w-64 overflow-hidden rounded-lg bg-white">
                <Character {...draft} label={`Ton personnage : ${name('skin')}, ${name('hat')}, ${name('outfit')}, fond ${name('background')}`} />
              </div>
              <dl className="mt-4 space-y-1 text-xs">
                {tabs.map((t) => (
                  <div key={t.id} className="flex justify-between gap-2">
                    <dt className="text-muted">{t.label}</dt>
                    <dd className="font-semibold">{name(t.id)}</dd>
                  </div>
                ))}
              </dl>

              {data.hasPhoto && (
                <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-200 pt-3 text-xs">
                  <span>Afficher mon personnage à la place de ma photo</span>
                  <Toggle checked={showCharacter} onChange={setShowCharacter} label="Afficher mon personnage à la place de ma photo" />
                </div>
              )}

              <div className="mt-4 flex gap-2">
                <button onClick={save} disabled={!dirty || saving} className={`${buttonPrimary} flex-1 py-2 text-sm`}>
                  {saving ? 'Enregistrement…' : 'Enregistrer'}
                </button>
                <button
                  onClick={() => {
                    setDraft(data.selected);
                    setShowCharacter(data.showCharacter);
                    setMessage(null);
                  }}
                  disabled={!dirty || saving}
                  className={`${buttonOutline} px-3 py-2 text-sm`}
                >
                  Annuler
                </button>
              </div>
              {message && (
                <p role="status" className={`mt-3 rounded-md px-3 py-2 text-xs ${message.ok ? 'bg-green-100 text-green-800' : 'bg-red-50 text-red-800'}`}>
                  {message.text}
                </p>
              )}
            </Card>

            {/* Choix */}
            <Card>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <CardTitle>{tabs.find((t) => t.id === tab)!.label}</CardTitle>
                <Tabs tabs={tabs} value={tab} onChange={setTab} />
              </div>

              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
                {data.items
                  .filter((i) => i.category === tab)
                  .map((i) => {
                    const chosen = draft[tab] === i.id;
                    return (
                      <li key={i.id}>
                        <button
                          type="button"
                          disabled={!i.unlocked}
                          aria-pressed={chosen}
                          onClick={() => {
                            setDraft({ ...draft, [tab]: i.id });
                            setMessage(null);
                          }}
                          className={`relative flex h-full w-full flex-col items-center gap-2 rounded-lg border-2 bg-white p-3 text-center transition ${
                            chosen ? 'border-brand' : 'border-transparent hover:border-slate-300'
                          } ${i.unlocked ? '' : 'cursor-not-allowed'}`}
                        >
                          <span className={`block aspect-square w-full overflow-hidden rounded-md ${i.unlocked ? '' : 'opacity-40 grayscale'}`}>
                            <Character {...draft} {...{ [tab]: i.id }} focus={tab === 'hat' ? 'head' : 'full'} />
                          </span>
                          <span className="text-xs font-semibold">{i.name}</span>
                          {i.unlocked ? (
                            <span className="h-4" />
                          ) : (
                            <span className="flex items-center gap-1 text-[10px] text-muted">
                              <Lock className="h-3 w-3 shrink-0" /> {i.hint}
                            </span>
                          )}
                          {chosen && (
                            <span className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-brand text-white">
                              <Check className="h-3 w-3" />
                            </span>
                          )}
                        </button>
                      </li>
                    );
                  })}
              </ul>
              {me && <p className="mt-4 text-[11px] text-muted">Tu es niveau {data.level}. Les objets « badge » se débloquent en gagnant le badge correspondant (page Succès).</p>}
            </Card>
          </div>
        )}
      </PageState>
    </div>
  );
}
