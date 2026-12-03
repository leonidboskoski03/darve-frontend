const fallbackLabels = {
  round: 'Collection round',
  broadcast: 'Broadcast',
  challenge: 'Challenge',
};

export function supportContextLabel(context: {
  kind: keyof typeof fallbackLabels;
  label?: string | undefined;
}) {
  return context.label || fallbackLabels[context.kind];
}
