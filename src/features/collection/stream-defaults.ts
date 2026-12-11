import type { Connection } from '@/services/creator-access/index';

/** Defaults for the next collection. Start still confirms the live stream and permissions. */
export type StreamDefaults = {
  provider: Connection['provider'];
  duration: number;
  context: string;
  pin: boolean;
};

export const initialStreamDefaults: StreamDefaults = {
  provider: 'twitch',
  duration: 30,
  context: '',
  pin: false,
};

const providers: readonly StreamDefaults['provider'][] = ['twitch', 'youtube', 'kick'];

/** Accepts stored settings only when every field is valid; anything else falls back to defaults. */
export function parseStreamDefaults(value: unknown): StreamDefaults {
  if (!value || typeof value !== 'object') return initialStreamDefaults;
  const v = value as Record<string, unknown>;
  return providers.includes(v.provider as StreamDefaults['provider']) &&
    Number.isInteger(v.duration) &&
    (v.duration as number) >= 1 &&
    (v.duration as number) <= 60 &&
    typeof v.context === 'string' &&
    v.context.length <= 1000 &&
    typeof v.pin === 'boolean'
    ? {
        provider: v.provider as StreamDefaults['provider'],
        duration: v.duration as number,
        context: v.context,
        pin: v.pin,
      }
    : initialStreamDefaults;
}
