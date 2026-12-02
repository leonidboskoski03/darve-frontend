export type CollectionLaunchConfig = {
  connectionId: string;
  broadcastId: string;
  collectionDurationSeconds: number;
  announcementPinMode: 'off' | 'replace_existing';
  streamerContext?: string;
};

export function readAutoStartCollection(state: unknown): CollectionLaunchConfig | null {
  if (!state || typeof state !== 'object') return null;
  const value = (state as { autoStartCollection?: unknown }).autoStartCollection;
  if (!value || typeof value !== 'object') return null;
  const config = value as Partial<CollectionLaunchConfig>;
  if (
    typeof config.connectionId !== 'string' ||
    typeof config.broadcastId !== 'string' ||
    typeof config.collectionDurationSeconds !== 'number' ||
    (config.announcementPinMode !== 'off' && config.announcementPinMode !== 'replace_existing')
  ) {
    return null;
  }
  return {
    connectionId: config.connectionId,
    broadcastId: config.broadcastId,
    collectionDurationSeconds: config.collectionDurationSeconds,
    announcementPinMode: config.announcementPinMode,
    ...(typeof config.streamerContext === 'string' && config.streamerContext.trim()
      ? { streamerContext: config.streamerContext.trim() }
      : {}),
  };
}
