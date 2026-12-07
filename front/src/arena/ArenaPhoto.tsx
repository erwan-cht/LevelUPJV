import { useRef, useState } from 'react';
import { Camera, Check, Loader2 } from 'lucide-react';
import { api } from '../api';
import { toJpeg } from './photo';

/**
 * Page ouverte sur le téléphone de l'enseignant (QR code de « Arène à partir d'un schéma ») : il prend le tableau en photo,
 * elle part vers l'écran du vidéoprojecteur, où la génération démarre toute seule.
 */
export default function ArenaPhoto() {
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [preview, setPreview] = useState('');
  const [error, setError] = useState('');

  const send = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setState('sending');
    try {
      const image = await toJpeg(file);
      setPreview(image);
      await api('/arena/generate/photo', { body: { image } });
      setState('sent');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Envoi impossible.');
      setState('idle');
    }
  };

  return (
    <div className="mx-auto max-w-md space-y-5 py-4 text-center">
      <h1 className="text-xl font-semibold">Photo du schéma</h1>
      <p className="text-sm text-muted">Cadre le schéma dessiné au tableau, bien de face. La photo part vers l’écran où tu as ouvert « Arène à partir d’un schéma ».</p>

      <input ref={input} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => void send(e.target.files?.[0])} />
      <button
        onClick={() => input.current?.click()}
        disabled={state === 'sending'}
        className="inline-flex w-full items-center justify-center gap-3 rounded-xl bg-brand px-6 py-5 text-lg font-bold text-white disabled:opacity-60"
      >
        {state === 'sending' ? <Loader2 className="h-6 w-6 animate-spin" /> : <Camera className="h-6 w-6" />}
        {state === 'sending' ? 'Envoi…' : state === 'sent' ? 'Reprendre la photo' : 'Prendre la photo'}
      </button>

      {error && (
        <p role="alert" className="rounded-md bg-red-100 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      )}
      {state === 'sent' && (
        <p role="status" className="flex items-center justify-center gap-2 rounded-md bg-green-100 px-3 py-2 text-sm font-semibold text-green-800">
          <Check className="h-4 w-4" /> Photo envoyée : regarde l’écran.
        </p>
      )}
      {preview && <img src={preview} alt="Photo envoyée" className="mx-auto max-h-72 rounded-lg border border-slate-200" />}
    </div>
  );
}
