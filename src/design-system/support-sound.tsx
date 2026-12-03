import { Volume2, VolumeX } from 'lucide-react';
import { useState } from 'react';
import { Button } from './button';

export function SupportSoundToggle({
  readMuted,
  saveMuted,
}: {
  readMuted: () => boolean;
  saveMuted: (muted: boolean) => void;
}) {
  const [isMuted, setMuted] = useState(readMuted);
  return (
    <Button
      tone="quiet"
      onClick={() => {
        const next = !isMuted;
        saveMuted(next);
        setMuted(next);
      }}
    >
      {isMuted ? (
        <VolumeX size={16} aria-hidden="true" />
      ) : (
        <Volume2 size={16} aria-hidden="true" />
      )}
      {isMuted ? 'Unmute support sounds' : 'Mute support sounds'}
    </Button>
  );
}
