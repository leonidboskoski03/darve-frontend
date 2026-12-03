const fallbackLabels = {
  round: 'Collection round',
  broadcast: 'Broadcast',
  challenge: 'Challenge',
};

export type SupportContextKind = keyof typeof fallbackLabels;

const localContextTime = new Intl.DateTimeFormat('en', {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function supportContextLabel(context: {
  kind: SupportContextKind;
  label?: string | undefined;
  occurredAt?: string | undefined;
}) {
  const label = context.label || fallbackLabels[context.kind];
  if (context.kind === 'challenge' || !context.occurredAt) return label;
  const time = new Date(context.occurredAt);
  if (Number.isNaN(time.getTime())) return label;
  return label.replace(/ · \d{4}-\d{2}-\d{2}$/, '') + ' · ' + localContextTime.format(time);
}
