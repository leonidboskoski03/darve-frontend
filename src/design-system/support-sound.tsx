import { Volume2, VolumeX } from 'lucide-react';
import { useState } from 'react';
import { Button } from './button';
import { IconButton } from './icon-button';

export function SupportSoundToggle({
  readMuted,
  saveMuted,
  compact = false,
}: {
  readMuted: () => boolean;
  saveMuted: (muted: boolean) => void;
  /** Icon only, with the same accessible name shown as a tooltip. */
  compact?: boolean;
}) {
  const [isMuted, setMuted] = useState(readMuted);
  const label = isMuted ? 'Unmute support sounds' : 'Mute support sounds';
  const toggle = () => {
    const next = !isMuted;
    saveMuted(next);
    setMuted(next);
  };
  const icon = isMuted ? (
    <VolumeX size={16} aria-hidden="true" />
  ) : (
    <Volume2 size={16} aria-hidden="true" />
  );
  if (compact)
    return (
      <IconButton label={label} onClick={toggle}>
        {icon}
      </IconButton>
    );
  return (
    <Button tone="quiet" onClick={toggle}>
      {icon}
      {label}
    </Button>
  );
}
