import { useSyncExternalStore } from 'react';
import {
  readOpenRound,
  subscribeOpenRound,
  writeOpenRound,
} from '@/services/stream-settings/index';

/** The round this creator started and has not picked from yet (see the storage service). */
export function useOpenRound(userId: string | null) {
  const roundId = useSyncExternalStore(subscribeOpenRound, () =>
    userId ? readOpenRound(userId) : null,
  );
  const set = (next: string | null) => {
    if (userId) writeOpenRound(userId, next);
  };
  return [roundId, set] as const;
}
