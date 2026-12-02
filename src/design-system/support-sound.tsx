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
      aria-pressed={isMuted}
      onClick={() => {
        const next = !isMuted;
        saveMuted(next);
        setMuted(next);
      }}
    >
      Mute support sounds
    </Button>
  );
}
