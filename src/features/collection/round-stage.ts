import type { RoundDto } from '@/services/collection/index';

/** A closed round whose ideas the streamer can now pick from. */
export function reviewable(round: RoundDto) {
  if (round.reviewState) return round.reviewState === 'ready' || round.reviewState === 'fallback';
  return round.state === 'closed' && round.analysis?.state === 'succeeded';
}
