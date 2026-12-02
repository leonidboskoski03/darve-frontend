import { useState } from 'react';
import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';
import { Check, RefreshCw, Save } from 'lucide-react';
import { Button } from '@/design-system/button';
import { LoadingState } from '@/design-system/loading-state';
import { ContentState } from '@/design-system/content-state';
import {
  type CollectionClient,
  type StartAttempt,
  type Discovery,
  CollectionError,
  uncertainCommand,
} from '@/services/collection/index';
import type { Connection } from '@/services/creator-access/index';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import { createOverlayOwner } from '@/services/overlay/index';
import { OverlayPreferencesV2InputSchema } from '@/services/contracts/index';
import { CollectionProblem } from './error';
import { useDisplayClock } from './use-display-clock';

const freshDiscovery = (page: Discovery, now: number) =>
  page.discovery.complete &&
  ['live', 'offline', 'ambiguous'].includes(page.discovery.state) &&
  page.discovery.freshUntil !== null &&
  Math.max(0, now - page.receivedAt) <
    Date.parse(page.discovery.freshUntil) - Date.parse(page.serverTime);

export function StartSettings({
  session,
  client,
  snapshot,
  connection,
  onStarted,
  onLocked,
  onActiveConflict,
}: {
  session: CreatorSession;
  client: CollectionClient;
  snapshot: CreatorSnapshot;
  connection: Connection;
  onStarted: (roundId: string) => void;
  onLocked: (locked: boolean) => void;
  onActiveConflict: () => void;
}) {
  const { now } = useDisplayClock();
  const [overlay] = useState(() => createOverlayOwner(session));
  const preferences = useQuery({
    queryKey: snapshot.scope.key(['overlay-preferences']),
    queryFn: ({ signal }) => overlay.preferences(signal),
    retry: false,
    networkMode: 'always',
  });
  const [broadcastId, setBroadcastId] = useState('');
  const [duration, setDuration] = useState(30);
  const [delayOverride, setDelayOverride] = useState<number | null>(null);
  const streamDelaySeconds = delayOverride ?? preferences.data?.streamDelaySeconds ?? 0;
  const [context, setContext] = useState('');
  const [pin, setPin] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [attempt] = useState<StartAttempt | null>(null);
  const [uncertain, setUncertain] = useState(false);
  const [saveBusy, setSaveBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [committed, setCommitted] = useState<{
    broadcastId: string;
    duration: number;
    delay: number;
    context: string;
    pin: boolean;
  } | null>(null);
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
  async function persistStreamDelay() {
    const current = preferences.data;
    if (!current) return;
    const delay = Number.isFinite(streamDelaySeconds)
      ? Math.min(30, Math.max(0, Math.round(streamDelaySeconds)))
      : 0;
    if ((current.streamDelaySeconds ?? 0) === delay) return;
    await overlay.save(
      OverlayPreferencesV2InputSchema.parse({
        expectedVersion: current.version,
        styles: current.styles,
        streamDelaySeconds: delay,
      }),
    );
    await preferences.refetch();
  }

  function submit(value: StartAttempt) {
    lookup.reset();
    void (async () => {
      try {
        await persistStreamDelay();
      } catch {
        /* keep Start available; delay save can be retried from OBS */
      }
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
    })();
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
  const draft = {
    broadcastId: selected?.id ?? broadcastId,
    duration,
    delay: Number.isFinite(streamDelaySeconds)
      ? Math.min(30, Math.max(0, Math.round(streamDelaySeconds)))
      : 0,
    context,
    pin,
  };
  // First stable snapshot once prefs + a stream pick are ready.
  if (committed === null && preferences.isSuccess && !preferences.isFetching && draft.broadcastId) {
    setCommitted(draft);
  }
  const dirty =
    committed !== null &&
    (draft.broadcastId !== committed.broadcastId ||
      draft.duration !== committed.duration ||
      draft.delay !== committed.delay ||
      draft.context !== committed.context ||
      draft.pin !== committed.pin);

  async function saveSettings() {
    if (!dirty) return;
    setSaveError(null);
    setSaveBusy(true);
    try {
      await persistStreamDelay();
      if (!snapshot.scope.signal.aborted) setCommitted(draft);
    } catch {
      if (!snapshot.scope.signal.aborted) setSaveError('Couldn’t save. Try again.');
    } finally {
      if (!snapshot.scope.signal.aborted) setSaveBusy(false);
    }
  }

  return (
    <div className="collection-setup__block collection-settings">
      <div className="collection-panel__heading">
        <p className="collection-setup__label" id="settings-title">
          Live stream
        </p>
        <Button
          tone="quiet"
          busy={streams.isFetching}
          disabled={locked}
          onClick={() => {
            void streams.refetch();
          }}
        >
          <RefreshCw size={16} aria-hidden="true" />
          Refresh
        </Button>
      </div>
      {streams.isPending ? (
        <LoadingState label="Checking live streams" />
      ) : streams.isError ? (
        <CollectionProblem error={streams.error} />
      ) : (
        <>
          {live.length === 0 ? (
            <ContentState
              kind="unavailable"
              title={
                pages.some((page) => page.discovery.state === 'offline')
                  ? 'Your stream is offline'
                  : 'No live stream found'
              }
            >
              <p>
                Go live on{' '}
                {connection.provider === 'youtube'
                  ? 'YouTube'
                  : connection.provider === 'kick'
                    ? 'Kick'
                    : 'Twitch'}
                , then refresh.
              </p>
            </ContentState>
          ) : (
            <label className="ds-field">
              <span className="sr-only">Live broadcast</span>
              <select
                className="ds-input"
                value={selected?.id ?? ''}
                disabled={locked}
                onChange={(event) => setBroadcastId(event.target.value)}
                aria-labelledby="settings-title"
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
            </label>
          )}
          {!fresh && live.length > 0 ? (
            <p className="collection-warning" role="status">
              Stream info is out of date. Refresh before starting.
            </p>
          ) : null}
          {streams.hasNextPage ? (
            <Button
              tone="secondary"
              busy={streams.isFetchingNextPage}
              disabled={locked}
              onClick={() => {
                void streams.fetchNextPage();
              }}
            >
              Load more streams
            </Button>
          ) : null}
          {!permitted ? (
            <p className="collection-warning">
              Fix permissions in <a href="/integrations">Connections</a> before collecting.
            </p>
          ) : null}
        </>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void saveSettings();
        }}
      >
        <fieldset disabled={locked} className="collection-fieldset">
          <label htmlFor="collection-duration" className="collection-duration-label">
            Duration <output htmlFor="collection-duration">{duration}s</output>
          </label>
          <input
            id="collection-duration"
            type="range"
            min="0"
            max="60"
            step="1"
            value={duration}
            style={{ ['--range-progress' as string]: `${(duration / 60) * 100}%` }}
            onChange={(event) => setDuration(Number(event.target.value))}
          />
          <div className="collection-range-labels">
            <span>0s</span>
            <span>30s</span>
            <span>60s</span>
          </div>

          <details
            className="collection-more"
            open={moreOpen}
            onToggle={(event) => setMoreOpen(event.currentTarget.open)}
          >
            <summary>
              <span>More options</span>
              <span className="collection-more__hint">Delay, context, pin</span>
            </summary>
            <div className="collection-more__body">
              <label className="ds-field" htmlFor="stream-delay">
                <span className="ds-field__label" id="stream-delay-label">
                  Stream delay (seconds)
                </span>
                <input
                  id="stream-delay"
                  className="ds-input"
                  type="number"
                  required
                  min={0}
                  max={30}
                  step={1}
                  disabled={locked || preferences.isFetching}
                  aria-labelledby="stream-delay-label"
                  aria-describedby="stream-delay-help"
                  value={Number.isNaN(streamDelaySeconds) ? '' : streamDelaySeconds}
                  onChange={(event) => setDelayOverride(event.target.valueAsNumber)}
                />
                <span id="stream-delay-help" className="collection-muted">
                  How far behind viewers are.
                </span>
              </label>
              <label className="ds-field">
                <span className="ds-field__label">
                  Stream context <span className="collection-muted">Optional</span>
                </span>
                <textarea
                  className="ds-input"
                  rows={2}
                  maxLength={1000}
                  value={context}
                  onChange={(event) => setContext(event.target.value)}
                  placeholder="Helps interpret viewer ideas."
                />
              </label>
              {connection.provider === 'twitch' ? (
                <label className="collection-checkbox">
                  <input
                    type="checkbox"
                    checked={pin}
                    onChange={(event) => setPin(event.target.checked)}
                  />
                  <span>Replace an existing pinned chat message</span>
                </label>
              ) : null}
            </div>
          </details>
        </fieldset>
        <CollectionProblem error={start.error} />
        {!uncertain && startCode === 'PAYMENT_SETUP_REQUIRED' ? (
          <a href="/account/payments">Open payout settings</a>
        ) : null}
        {uncertain && attempt ? (
          <div className="collection-uncertain">
            <p>Start is unconfirmed. Keep this page open to check or retry the same request.</p>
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
              Check Start result
            </Button>
            <Button
              tone="secondary"
              busy={start.isPending}
              disabled={lookup.isPending || lookupFound}
              onClick={() => submit(attempt)}
            >
              Retry Start
            </Button>
            {lookup.isSuccess && lookup.data === null ? (
              <p role="status">No round visible yet. It may still finish.</p>
            ) : null}
            <CollectionProblem error={lookup.error} />
          </div>
        ) : null}
        <div className={'collection-save-bar' + (dirty ? ' is-dirty' : '')}>
          {dirty ? (
            <p className="collection-save-bar__hint" role="status">
              Unsaved changes — save before you start.
            </p>
          ) : saveError ? (
            <p className="collection-save-bar__hint collection-save-bar__hint--error" role="status">
              {saveError}
            </p>
          ) : null}
          <Button
            type="submit"
            tone="secondary"
            busy={saveBusy}
            disabled={!dirty || locked || saveBusy || preferences.isFetching}
            className="collection-save"
          >
            {dirty ? <Save size={16} aria-hidden="true" /> : <Check size={16} aria-hidden="true" />}
            {dirty ? 'Save settings' : 'Saved'}
          </Button>
        </div>
      </form>
    </div>
  );
}
