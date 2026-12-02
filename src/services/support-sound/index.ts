const supportSoundPreference = 'darve:support-sound-muted';
let audio: AudioContext | undefined;
let muted = false;

function unlockSound() {
  if (muted) return;
  try {
    audio ??= new AudioContext();
    if (audio.state === 'suspended') void audio.resume().catch(() => {});
  } catch {
    // The browser can disable audio or require a new gesture.
  }
}

export function connectSupportSound() {
  const activate = (event: Event) => {
    if (event.isTrusted) unlockSound();
  };
  muted = isSupportSoundMuted();
  if (navigator.userActivation?.hasBeenActive) unlockSound();
  const syncPreference = (event: StorageEvent) => {
    if (event.key === supportSoundPreference || event.key === null) muted = isSupportSoundMuted();
  };
  window.addEventListener('storage', syncPreference);
  window.addEventListener('click', activate);
  window.addEventListener('keydown', activate);
  return () => {
    window.removeEventListener('storage', syncPreference);
    window.removeEventListener('click', activate);
    window.removeEventListener('keydown', activate);
  };
}

export function playSupportSound() {
  if (muted || audio?.state !== 'running') return;
  try {
    const oscillator = audio.createOscillator();
    const volume = audio.createGain();
    const start = audio.currentTime;
    oscillator.frequency.setValueAtTime(660, start);
    oscillator.frequency.setValueAtTime(880, start + 0.07);
    volume.gain.setValueAtTime(0.001, start);
    volume.gain.exponentialRampToValueAtTime(0.06, start + 0.025);
    volume.gain.exponentialRampToValueAtTime(0.001, start + 0.18);
    oscillator.connect(volume).connect(audio.destination);
    oscillator.onended = () => {
      oscillator.disconnect();
      volume.disconnect();
    };
    oscillator.start(start);
    oscillator.stop(start + 0.19);
  } catch {
    // Sound is optional. Live updates continue if playback fails.
  }
}

export function setSupportSoundMuted(value: boolean) {
  muted = value;
  try {
    localStorage.setItem(supportSoundPreference, String(value));
  } catch {
    // Keep the preference for this page when browser storage is unavailable.
  }
  if (!value && navigator.userActivation?.hasBeenActive) unlockSound();
}
export function isSupportSoundMuted() {
  try {
    return localStorage.getItem(supportSoundPreference) === 'true';
  } catch {
    return muted;
  }
}
