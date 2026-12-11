export const providerName = (provider: string) =>
  provider === 'youtube' ? 'YouTube' : provider === 'kick' ? 'Kick' : 'Twitch';

/** The four steps from Start to collecting; the live view finishes the last one. */
export const launchLabels = (provider: string) => ({
  account: `Finding your ${providerName(provider)} account`,
  stream: 'Finding your live stream',
  start: 'Starting the collection',
  chat: 'Connecting Darve to your chat',
});
