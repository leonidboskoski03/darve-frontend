import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.resetModules();
});

it('plays only after activation and respects the persisted mute preference', async () => {
  const start = vi.fn();
  class TestAudioContext {
    state = 'running';
    currentTime = 0;
    destination = {};
    createOscillator() {
      return {
        frequency: { setValueAtTime: vi.fn() },
        connect: (node: unknown) => node,
        start,
        stop: vi.fn(),
      };
    }
    createGain() {
      return {
        gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
        connect: vi.fn(),
      };
    }
  }
  const userActivation = { hasBeenActive: false };
  vi.stubGlobal('navigator', { userActivation });
  vi.stubGlobal('AudioContext', TestAudioContext);
  const { connectSupportSound, isSupportSoundMuted, playSupportSound, setSupportSoundMuted } =
    await import('./index');
  const disconnect = connectSupportSound();
  playSupportSound();
  expect(start).not.toHaveBeenCalled();
  disconnect();

  userActivation.hasBeenActive = true;
  const stop = connectSupportSound();
  try {
    playSupportSound();
    expect(start).toHaveBeenCalledOnce();
    setSupportSoundMuted(true);
    expect(isSupportSoundMuted()).toBe(true);
    playSupportSound();
    expect(start).toHaveBeenCalledOnce();
    setSupportSoundMuted(false);
    playSupportSound();
    expect(start).toHaveBeenCalledTimes(2);
  } finally {
    stop();
  }
});

it('keeps connection and playback safe when the browser blocks Web Audio', async () => {
  vi.stubGlobal('navigator', { userActivation: { hasBeenActive: true } });
  vi.stubGlobal(
    'AudioContext',
    class {
      constructor() {
        throw new Error('Audio unavailable');
      }
    },
  );
  const { connectSupportSound, playSupportSound } = await import('./index');
  const stop = connectSupportSound();
  expect(playSupportSound).not.toThrow();
  stop();
});
