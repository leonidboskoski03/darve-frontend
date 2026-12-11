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
