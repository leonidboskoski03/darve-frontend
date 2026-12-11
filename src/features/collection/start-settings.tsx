import { useState } from 'react';
import { useInfiniteQuery, useMutation } from '@tanstack/react-query';
import { Play, RefreshCw, ShieldCheck } from 'lucide-react';
import { Button } from '@/design-system/button';
import { IconButton } from '@/design-system/icon-button';
import {
  type CollectionClient,
  type StartAttempt,
  type Discovery,
  CollectionError,
  uncertainCommand,
} from '@/services/collection/index';
import type { Connection } from '@/services/creator-access/index';
import type { CreatorSnapshot } from '@/services/creator-session/index';
import { CollectionProblem } from './error';
import { useDisplayClock } from './use-display-clock';
import type { StreamDefaults } from './stream-defaults';

const durations = [15, 30, 45, 60] as const;

const freshDiscovery = (page: Discovery, now: number) =>
  page.discovery.complete &&
  ['live', 'offline', 'ambiguous'].includes(page.discovery.state) &&
  page.discovery.freshUntil !== null &&
  Math.max(0, now - page.receivedAt) <
    Date.parse(page.discovery.freshUntil) - Date.parse(page.serverTime);

export function StartSettings({
  client,
  snapshot,
  connection,
  onStarted,
  onLocked,
  startAllowed,
  onActiveConflict,
  defaults,
}: {
  client: CollectionClient;
  snapshot: CreatorSnapshot;
  connection: Connection;
  onStarted: (roundId: string) => void;
  onLocked: (locked: boolean) => void;
  startAllowed: boolean;
  onActiveConflict: () => void;
  defaults?: StreamDefaults;
}) {
  const { now } = useDisplayClock();
  // The saved Stream settings length joins the usual chips when it is not one of them.
  const lengthChoices = [...new Set<number>([...durations, defaults?.duration ?? 30])].sort(
    (a, b) => a - b,
  );
  const [broadcastId, setBroadcastId] = useState('');
  const [duration, setDuration] = useState<number>(defaults?.duration ?? 30);
  const [context, setContext] = useState(defaults?.context ?? '');
  const [pin, setPin] = useState(defaults?.pin ?? false);
  const [attempt, setAttempt] = useState<StartAttempt | null>(null);
  const [inputError, setInputError] = useState<unknown>(null);
  const [uncertain, setUncertain] = useState(false);
  const streams = useInfiniteQuery({
    queryKey: snapshot.scope.key(['collection-streams', connection.id, connection.version]),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) => client.broadcasts(connection.id, pageParam, signal),
    getNextPageParam: (page) => page.nextCursor,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const start = useMutation({
    mutationFn: (value: StartAttempt) => client.start(value),
    retry: false,
    networkMode: 'always',
  });
  const lookup = useMutation({
    mutationFn: (value: StartAttempt) => client.startResult(value),
    retry: false,
    networkMode: 'always',
  });
  const startCode = start.error instanceof CollectionError ? start.error.problem.code : null;
  const lookupFound = lookup.isSuccess && lookup.data !== null;
  function submit(value: StartAttempt) {
    lookup.reset();
    start.mutate(value, {
      onError: (error) => {
        if (snapshot.scope.signal.aborted) return;
        const held = uncertain || uncertainCommand(error);
        setUncertain(held);
        onLocked(held);
        if (
          !held &&
          error instanceof CollectionError &&
          error.problem.code === 'COLLECTION_ALREADY_ACTIVE'
        )
          onActiveConflict();
      },
      onSuccess: (read) => {
        if (snapshot.scope.signal.aborted) return;
        snapshot.scope.queryClient.setQueryData(
          snapshot.scope.key(['collection-round', read.round.id]),
          read,
        );
        onStarted(read.round.id);
      },
    });
  }
  const busy = start.isPending || start.isSuccess;
  const locked = busy || uncertain;
  const pages = streams.data?.pages ?? [];
  const broadcasts = new Map(pages.flatMap((page) => page.items).map((item) => [item.id, item]));
  const live = [...broadcasts.values()].filter((item) => item.status === 'live');
  const selected =
    live.find((item) => item.id === broadcastId) ?? (live.length === 1 ? live[0] : undefined);
  const fresh = pages.length > 0 && pages.every((page) => freshDiscovery(page, now));
  const permitted =
    !connection.reauthorizationRequired &&
    !['revoked', 'disconnected', 'unconfigured', 'missing', 'reauthorization_required'].includes(
      connection.grantState,
    );
  const canStart =
    startAllowed &&
    selected &&
    fresh &&
    permitted &&
    !streams.hasNextPage &&
    !streams.isFetching &&
    !streams.isError &&
    duration >= 1 &&
    duration <= 60;
  const providerName =
    connection.provider === 'youtube'
      ? 'YouTube'
      : connection.provider === 'kick'
        ? 'Kick'
        : 'Twitch';
  const reader = selected?.chatReadiness.state;
  return (
    <form
      className="cs-form"
      aria-label="Collection settings"
      onSubmit={(event) => {
        event.preventDefault();
        if (!canStart || locked) return;
        setInputError(null);
        try {
          const next = client.prepareStart({
            connectionId: connection.id,
            broadcastId: selected.id,
            collectionDurationSeconds: duration,
            announcementPinMode:
              connection.provider === 'twitch' && pin ? 'replace_existing' : 'off',
            ...(context.trim() ? { streamerContext: context } : {}),
          });
          setAttempt(next);
          onLocked(true);
          submit(next);
        } catch (error) {
          setInputError(error);
        }
      }}
    >
      <div className="cs-row">
        <span className="cs-label" id="stream-title">
          Live stream
        </span>
        <div className="cs-value">
          {streams.isPending ? (
            <span className="cs-muted">Checking your live streams…</span>
          ) : streams.isError ? (
            <CollectionProblem error={streams.error} />
          ) : live.length === 0 ? (
            <span className="cs-warn">
              {pages.some((page) => page.discovery.state === 'offline')
                ? `You're offline on ${providerName}.`
                : 'No live stream found yet.'}{' '}
              Go live, then refresh.
            </span>
          ) : live.length === 1 ? (
            <span className="cs-live">
              <span className="cs-live__dot" aria-hidden="true" />
              Live · {live[0]!.providerBroadcastId ?? live[0]!.id}
            </span>
          ) : (
            <select
              className="ds-input cs-select"
              aria-label="Live broadcast"
              value={selected?.id ?? ''}
              disabled={locked}
              onChange={(event) => setBroadcastId(event.target.value)}
            >
              <option value="" disabled>
                Choose a live broadcast
              </option>
              {live.map((stream) => (
                <option key={stream.id} value={stream.id}>
                  Live · {stream.providerBroadcastId ?? stream.id}
                </option>
              ))}
            </select>
          )}
          <IconButton
            label="Refresh streams"
            busy={streams.isFetching}
            disabled={locked}
            onClick={() => {
              void streams.refetch();
            }}
          >
            <RefreshCw size={15} aria-hidden="true" />
          </IconButton>
          {streams.hasNextPage ? (
            <Button
              tone="quiet"
              busy={streams.isFetchingNextPage}
              disabled={locked}
              onClick={() => {
                void streams.fetchNextPage();
              }}
            >
              Load more streams
            </Button>
          ) : null}
        </div>
      </div>
      {selected ? (
        <p className="cs-tags">
          <span data-ok={reader === 'ready' || undefined}>
            Chat reader{' '}
            {reader === 'ready' ? 'ready' : reader === 'preparing' ? 'preparing' : 'not confirmed'}
          </span>
          <span data-ok={selected.chatReadiness.announcement.state === 'ready' || undefined}>
            DarveBot notices{' '}
            {selected.chatReadiness.announcement.state === 'ready' ? 'on' : 'unavailable'}
          </span>
        </p>
      ) : null}
      {!fresh && live.length > 0 ? (
        <p className="cs-warn" role="status">
          Stream information is out of date. Refresh before starting.
        </p>
      ) : null}
      {!permitted ? (
        <p className="cs-warn">
          Review this account’s permissions in <a href="/integrations">Connections</a> first.
        </p>
      ) : null}
      <fieldset disabled={locked} className="cs-fieldset">
        <div className="cs-row">
          <span className="cs-label" id="duration-title">
            Duration
          </span>
          <div className="cs-chips" role="radiogroup" aria-labelledby="duration-title">
            {lengthChoices.map((value) => (
              <label key={value} className="cs-chip">
                <input
                  type="radio"
                  name="collection-duration"
                  value={value}
                  checked={duration === value}
                  onChange={() => setDuration(value)}
                />
                <span>{value}s</span>
              </label>
            ))}
          </div>
        </div>
        <details
          className="cs-more"
          open={Boolean(defaults?.context || defaults?.pin) || undefined}
        >
          <summary>More options</summary>
          <label className="ds-field">
            <span className="ds-field__label">
              What are you doing on stream? <span className="cs-muted">Optional</span>
            </span>
            <textarea
              className="ds-input"
              rows={2}
              maxLength={1000}
              value={context}
              onChange={(event) => setContext(event.target.value)}
              placeholder="Helps Darve understand viewer ideas."
            />
          </label>
          {connection.provider === 'twitch' ? (
            <label className="collection-checkbox">
              <input
                type="checkbox"
                checked={pin}
                onChange={(event) => setPin(event.target.checked)}
              />
              <span>
                Allow Darve to replace an existing pinned chat message for this collection.
              </span>
            </label>
          ) : null}
        </details>
      </fieldset>
      <CollectionProblem error={inputError ?? start.error} />
      {!uncertain && startCode === 'PAYMENT_SETUP_REQUIRED' ? (
        <a href="/account/payments">Open payout settings</a>
      ) : null}
      {uncertain && attempt ? (
        <div className="collection-uncertain">
          <p>
            The result is unconfirmed. Keep this page open to check the original request or retry it
            with the same settings.
          </p>
          <Button
            tone="secondary"
            busy={lookup.isPending}
            disabled={start.isPending || lookupFound}
            onClick={() =>
              lookup.mutate(attempt, {
                onSuccess: (roundId) => {
                  if (roundId && !snapshot.scope.signal.aborted) onStarted(roundId);
                },
              })
            }
          >
            Check original Start result
          </Button>
          <Button
            tone="secondary"
            busy={start.isPending}
            disabled={lookup.isPending || lookupFound}
            onClick={() => submit(attempt)}
          >
            Retry the same Start request
          </Button>
          {lookup.isSuccess && lookup.data === null ? (
            <p role="status">
              The server has no visible round for this request yet. It may still finish.
            </p>
          ) : null}
          <CollectionProblem error={lookup.error} />
        </div>
      ) : null}
      <div className="cs-foot">
        <span className="cs-muted">
          <ShieldCheck size={15} aria-hidden="true" />
          Payouts and permissions are checked when you start.
        </span>
        <Button type="submit" busy={start.isPending} disabled={!canStart || locked}>
          <Play size={15} fill="currentColor" aria-hidden="true" />
          Start collection
        </Button>
      </div>
    </form>
  );
}
