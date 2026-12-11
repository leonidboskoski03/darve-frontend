import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useInfiniteQuery, useMutation } from '@tanstack/react-query';
import { ArrowLeft, RotateCcw, Settings } from 'lucide-react';
import { IconButton } from '@/design-system/icon-button';
import { Button } from '@/design-system/button';
import {
  CollectionError,
  uncertainCommand,
  type CollectionClient,
  type Discovery,
  type StartAttempt,
} from '@/services/collection/index';
import type { Connection } from '@/services/creator-access/index';
import type { CreatorSnapshot } from '@/services/creator-session/index';
import { collectionErrorMessage } from './error-message';
import { launchLabels, providerName } from './launch-labels';
import { LaunchSteps, type LaunchStep } from './launch-steps';
import type { StreamDefaults } from './stream-defaults';
import { useDisplayClock } from './use-display-clock';

const accountName = (row: Connection) =>
  row.channels.map((channel) => channel.displayName ?? 'Connected channel').join(', ') ||
  'Connected account';

const freshDiscovery = (page: Discovery, now: number) =>
  page.discovery.complete &&
  ['live', 'offline', 'ambiguous'].includes(page.discovery.state) &&
  page.discovery.freshUntil !== null &&
  Math.max(0, now - page.receivedAt) <
    Date.parse(page.discovery.freshUntil) - Date.parse(page.serverTime);

/** While the streamer is offline Darve looks again on its own; nobody needs to press refresh. */
const OFFLINE_RECHECK_MS = 5000;
const LOOKUP_LIMIT = 3;

/**
 * Runs Start from the saved stream settings without a form: finds the account and live
 * stream, sends Start once, and shows each step as it happens.
 */
export function LaunchSequence({
  client,
  snapshot,
  defaults,
  startAllowed,
  onStarted,
  onCancel,
  onActiveConflict,
  onEditSettings,
}: {
  client: CollectionClient;
  snapshot: CreatorSnapshot;
  defaults: StreamDefaults;
  /** False until the server confirmed no other collection is running. */
  startAllowed: boolean;
  onStarted: (roundId: string) => void;
  onCancel: () => void;
  onActiveConflict: () => void;
  onEditSettings: () => void;
}) {
  const labels = launchLabels(defaults.provider);
  const name = providerName(defaults.provider);
  const { now } = useDisplayClock();
  const [connectionId, setConnectionId] = useState('');
  const [broadcastId, setBroadcastId] = useState('');
  const [attempt, setAttempt] = useState<StartAttempt | null>(null);
  const [uncertain, setUncertain] = useState(false);
  const [lookups, setLookups] = useState(0);
  // Once Start is sent the stream list stops re-checking itself.
  const sent = useRef(false);

  const accounts = useInfiniteQuery({
    queryKey: snapshot.scope.key(['creator-connections']),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) => client.connections(pageParam, signal),
    getNextPageParam: (page) => page.nextCursor,
    retry: false,
  });
  // Load every page of accounts so the choice below is complete.
  useEffect(() => {
    if (accounts.hasNextPage && !accounts.isFetchingNextPage) void accounts.fetchNextPage();
  }, [accounts]);
  const rows = new Map<string, Connection>();
  for (const page of accounts.data?.pages ?? [])
    for (const row of page.items)
      if ((rows.get(row.id)?.version ?? 0) <= row.version) rows.set(row.id, row);
  const matching = [...rows.values()].filter((row) => row.provider === defaults.provider);
  const accountsLoaded = accounts.isSuccess && !accounts.hasNextPage;
  const connection =
    matching.find((row) => row.id === connectionId) ??
    (matching.length === 1 ? matching[0] : undefined);
  const permitted =
    !!connection &&
    !connection.reauthorizationRequired &&
    !['revoked', 'disconnected', 'unconfigured', 'missing', 'reauthorization_required'].includes(
      connection.grantState,
    );

  const streams = useInfiniteQuery({
    queryKey: snapshot.scope.key(['collection-streams', connection?.id, connection?.version]),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) => client.broadcasts(connection!.id, pageParam, signal),
    getNextPageParam: (page) => page.nextCursor,
    enabled: permitted,
    retry: false,
    refetchOnWindowFocus: false,
    // Offline: look again every few seconds. Stale details: refresh right away.
    refetchInterval: (query) => {
      const pages = query.state.data?.pages;
      if (!pages || sent.current || query.state.error) return false;
      if (!pages.some((page) => page.items.some((item) => item.status === 'live')))
        return OFFLINE_RECHECK_MS;
      return pages.every((page) => freshDiscovery(page, performance.now())) ? false : 1000;
    },
  });
  useEffect(() => {
    if (streams.hasNextPage && !streams.isFetchingNextPage) void streams.fetchNextPage();
  }, [streams]);
  const pages = streams.data?.pages ?? [];
  const live = [
    ...new Map(pages.flatMap((page) => page.items).map((item) => [item.id, item])).values(),
  ].filter((item) => item.status === 'live');
  const broadcast =
    live.find((item) => item.id === broadcastId) ?? (live.length === 1 ? live[0] : undefined);
  const fresh = pages.length > 0 && pages.every((page) => freshDiscovery(page, now));
  const streamsSettled = streams.isSuccess && !streams.hasNextPage && !streams.isFetching;

  const start = useMutation({
    // Reuses an unclear attempt (same idempotency key) or prepares a new one.
    mutationFn: (existing: StartAttempt | null) => {
      const next =
        existing ??
        client.prepareStart({
          connectionId: connection!.id,
          broadcastId: broadcast!.id,
          collectionDurationSeconds: defaults.duration,
          announcementPinMode:
            connection!.provider === 'twitch' && defaults.pin ? 'replace_existing' : 'off',
          ...(defaults.context.trim() ? { streamerContext: defaults.context.trim() } : {}),
        });
      setAttempt(next);
      return client.start(next);
    },
    retry: false,
    networkMode: 'always',
  });
  const lookup = useMutation({
    mutationFn: (value: StartAttempt) => client.startResult(value),
    retry: false,
    networkMode: 'always',
  });

  function send(existing: StartAttempt | null) {
    sent.current = true;
    lookup.reset();
    start.mutate(existing, {
      onError: (error) => {
        if (snapshot.scope.signal.aborted) return;
        const held = uncertain || uncertainCommand(error);
        setUncertain(held);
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

  // Everything is confirmed: send Start once, without asking again.
  const ready = startAllowed && !!connection && permitted && !!broadcast && fresh && streamsSettled;
  const launch = useEffectEvent(() => {
    if (!sent.current) send(null);
  });
  useEffect(() => {
    if (ready && !attempt) launch();
  }, [ready, attempt]);

  // Unclear result (network or server error): ask the server whether it started, then resend
  // the same request (same idempotency key, so it can never start twice).
  const confirm = useEffectEvent(() => {
    if (!attempt) return;
    setLookups((count) => count + 1);
    lookup.mutate(attempt, {
      onSuccess: (roundId) => {
        if (snapshot.scope.signal.aborted) return;
        if (roundId) onStarted(roundId);
        else send(attempt);
      },
    });
  });
  const checking = uncertain && !!attempt && !start.isPending && !lookup.isPending;
  useEffect(() => {
    if (!checking || lookups >= LOOKUP_LIMIT) return;
    const timer = window.setTimeout(confirm, 1500);
    return () => window.clearTimeout(timer);
  }, [checking, lookups]);

  const startError = uncertain ? null : start.error;
  const startCode = start.error instanceof CollectionError ? start.error.problem.code : null;
  const gaveUp = checking && lookups >= LOOKUP_LIMIT;
  const retry = () => {
    sent.current = false;
    start.reset();
    lookup.reset();
    setUncertain(false);
    setLookups(0);
    setAttempt(null);
  };

  const accountStep: LaunchStep = accounts.isError
    ? {
        id: 'account',
        label: labels.account,
        state: 'blocked',
        detail: collectionErrorMessage(accounts.error),
        action: (
          <Button tone="secondary" onClick={() => void accounts.refetch()}>
            Try again
          </Button>
        ),
      }
    : !accountsLoaded
      ? {
          id: 'account',
          label: labels.account,
          state: 'active',
          detail: 'Checking your connections',
        }
      : matching.length === 0
        ? {
            id: 'account',
            label: labels.account,
            state: 'blocked',
            detail: `No ${name} account is connected.`,
            action: <a href="/integrations">Connect {name}</a>,
          }
        : !connection
          ? {
              id: 'account',
              label: labels.account,
              state: 'blocked',
              detail: 'Choose the account you are streaming on.',
              action: (
                <span className="launch-choice">
                  {matching.map((row) => (
                    <button key={row.id} type="button" onClick={() => setConnectionId(row.id)}>
                      {accountName(row)}
                    </button>
                  ))}
                </span>
              ),
            }
          : !permitted
            ? {
                id: 'account',
                label: labels.account,
                state: 'blocked',
                detail: `${accountName(connection)} needs its permissions renewed.`,
                action: <a href="/integrations">Open Connections</a>,
              }
            : {
                id: 'account',
                label: labels.account,
                state: 'done',
                detail: accountName(connection),
              };

  const accountDone = accountStep.state === 'done';
  const streamStep: LaunchStep = !accountDone
    ? { id: 'stream', label: labels.stream, state: 'pending' }
    : streams.isError
      ? {
          id: 'stream',
          label: labels.stream,
          state: 'blocked',
          detail: collectionErrorMessage(streams.error),
          action: (
            <Button tone="secondary" onClick={() => void streams.refetch()}>
              Try again
            </Button>
          ),
        }
      : !streamsSettled && live.length === 0
        ? {
            id: 'stream',
            label: labels.stream,
            state: 'active',
            detail: `Asking ${name} for your broadcast`,
          }
        : live.length === 0
          ? {
              id: 'stream',
              label: labels.stream,
              state: 'waiting',
              // One steady sentence: the dots show Darve keeps looking, nothing resizes.
              detail: `You're offline on ${name}. Go live and Darve picks it up automatically`,
            }
          : !broadcast
            ? {
                id: 'stream',
                label: labels.stream,
                state: 'blocked',
                detail: 'You have more than one live stream. Which one is this?',
                action: (
                  <span className="launch-choice">
                    {live.map((item) => (
                      <button key={item.id} type="button" onClick={() => setBroadcastId(item.id)}>
                        {item.providerBroadcastId ?? item.id}
                      </button>
                    ))}
                  </span>
                ),
              }
            : !fresh
              ? {
                  id: 'stream',
                  label: labels.stream,
                  state: 'active',
                  detail: 'Refreshing stream details',
                }
              : {
                  id: 'stream',
                  label: labels.stream,
                  state: 'done',
                  detail: (
                    <>
                      <span className="launch-live">Live</span>{' '}
                      {broadcast.providerBroadcastId ?? broadcast.id}
                      {broadcast.chatReadiness.state === 'ready' ? ' · chat reader ready' : ''}
                    </>
                  ),
                };

  const startStep: LaunchStep =
    streamStep.state !== 'done'
      ? { id: 'start', label: labels.start, state: 'pending' }
      : startError
        ? {
            id: 'start',
            label: labels.start,
            state: 'blocked',
            detail: collectionErrorMessage(startError),
            action: (
              <span className="launch-choice">
                {startCode === 'PAYMENT_SETUP_REQUIRED' ? (
                  <a href="/account/payments">Open payout settings</a>
                ) : null}
                <Button tone="secondary" onClick={retry}>
                  <RotateCcw size={14} aria-hidden="true" />
                  Try again
                </Button>
              </span>
            ),
          }
        : gaveUp
          ? {
              id: 'start',
              label: labels.start,
              state: 'blocked',
              detail: 'The server has not confirmed this start yet. It may still finish.',
              action: (
                <Button tone="secondary" onClick={() => setLookups(0)}>
                  Check again
                </Button>
              ),
            }
          : !startAllowed
            ? {
                id: 'start',
                label: labels.start,
                state: 'active',
                detail: 'Making sure no other collection is running',
              }
            : {
                id: 'start',
                label: labels.start,
                state: 'active',
                detail: uncertain
                  ? 'Connection hiccup. Confirming with the server'
                  : `${defaults.duration}s round${connection?.provider === 'twitch' && defaults.pin ? ' · pin replaces' : ''}`,
              };

  const steps: LaunchStep[] = [
    accountStep,
    streamStep,
    startStep,
    { id: 'chat', label: labels.chat, state: 'pending' },
  ];
  const blocked = steps.find((step) => step.state === 'blocked');
  const waiting = streamStep.state === 'waiting';

  return (
    <LaunchSteps
      title={
        blocked
          ? 'Darve needs you'
          : waiting
            ? 'Waiting for your stream'
            : 'Starting your collection'
      }
      lead={
        blocked
          ? 'One thing to sort out, then Darve continues on its own.'
          : waiting
            ? 'Darve keeps watching. The collection starts as soon as you are live.'
            : 'Darve is checking everything with the server. This takes a few seconds.'
      }
      steps={steps}
      bar={
        <>
          <Button tone="quiet" disabled={start.isPending} onClick={onCancel}>
            <ArrowLeft size={15} aria-hidden="true" />
            Back
          </Button>
          {!attempt ? (
            <IconButton label="Stream settings" onClick={onEditSettings}>
              <Settings size={18} aria-hidden="true" />
            </IconButton>
          ) : null}
        </>
      }
    />
  );
}
