export type ChallengesView = 'collected' | 'past';

export function challengesViewFromSearch(value: string | null | undefined): ChallengesView {
  return value === 'past' ? 'past' : 'collected';
}
