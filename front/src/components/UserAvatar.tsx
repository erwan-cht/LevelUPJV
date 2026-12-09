import { User as UserIcon } from 'lucide-react';
import Character from './Character';

export interface CharacterChoice {
  skin: string;
  hat: string;
  outfit: string;
  background?: string;
}

/**
 * Avatar d'un utilisateur : sa photo s'il en a une et n'a pas choisi son personnage,
 * sinon son personnage ; une icône si on ne connaît ni l'un ni l'autre (enseignant, administrateur).
 */
export default function UserAvatar({
  avatarUrl,
  character,
  showCharacter = false,
  className = 'h-8 w-8',
  background = 'bg-slate-200',
  alt = '',
}: {
  avatarUrl?: string | null;
  character?: CharacterChoice | null;
  showCharacter?: boolean;
  /** Taille (classes Tailwind). */
  className?: string;
  background?: string;
  alt?: string;
}) {
  const photo = avatarUrl && !(showCharacter && character);
  return (
    <span className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full ${background} ${className}`}>
      {photo ? (
        <img src={avatarUrl} alt={alt} className="h-full w-full object-cover" />
      ) : character ? (
        <Character {...character} focus="bust" label={alt || undefined} />
      ) : (
        <UserIcon className="h-1/2 w-1/2 text-navy" />
      )}
    </span>
  );
}
