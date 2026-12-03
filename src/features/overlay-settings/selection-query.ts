import { useQuery } from '@tanstack/react-query';
import type { CreatorSnapshot } from '@/services/creator-session/index';
import type { createOverlayOwner } from '@/services/overlay/index';

export function useOverlaySelection(
  client: ReturnType<typeof createOverlayOwner>,
  scope: CreatorSnapshot['scope'],
  enabled = true,
) {
  return useQuery(
    {
      queryKey: scope.key(['overlay-selection']),
      queryFn: ({ signal }) => client.currentSelection(signal),
      retry: false,
      enabled,
    },
    scope.queryClient,
  );
}
