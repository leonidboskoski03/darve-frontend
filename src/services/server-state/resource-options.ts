import { useInfiniteQuery, type QueryKey } from '@tanstack/react-query';

type ResourcePage = {
  items: { id: string; label: string; occurredAt: string }[];
  nextOffset: number | null;
};

export function useResourceOptions(
  queryKey: QueryKey,
  load: (offset: number, signal: AbortSignal) => Promise<ResourcePage>,
  enabled: boolean,
) {
  const query = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam, signal }) => load(pageParam, signal),
    initialPageParam: 0,
    getNextPageParam: (last) => last.nextOffset ?? undefined,
    gcTime: 0,
    retry: false,
    enabled,
  });
  return {
    items: query.data?.pages.flatMap((page) => page.items) ?? [],
    loading: query.isPending,
    fetching: query.isFetching,
    error: query.isError,
    hasMore: query.hasNextPage,
    onMore: () => void query.fetchNextPage(),
    onRetry: () => void (query.isFetchNextPageError ? query.fetchNextPage() : query.refetch()),
  };
}
