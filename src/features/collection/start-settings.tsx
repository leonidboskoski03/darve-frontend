import { useState } from 'react';
import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';
import { Check, Play, Save } from 'lucide-react';
import { Button } from '@/design-system/button';
import {
  type CollectionClient,
  type StartAttempt,
  CollectionError,
  uncertainCommand,
} from '@/services/collection/index';
import type { Connection } from '@/services/creator-access/index';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import { createOverlayOwner } from '@/services/overlay/index';
import { OverlayPreferencesV2InputSchema } from '@/services/contracts/index';
import { CollectionProblem } from './error';
import type { CollectionLaunchConfig } from './launch-config';

export function StartSettings({
  session,
  client,
  snapshot,
  connection,
  onLaunch,
  onStarted,
  onLocked,
  onActiveConflict,
}: {
  session: CreatorSession;
  client: CollectionClient;
  snapshot: CreatorSnapshot;
  connection: Connection;
  onLaunch: (config: CollectionLaunchConfig) => void;
  onStarted: (roundId: string) => void;
  onLocked: (locked: boolean) => void;
  onActiveConflict: () => void;
}) {
  const [overlay] = useState(() => createOverlayOwner(session));
  const preferences = useQuery({
    queryKey: snapshot.scope.key(['overlay-preferences']),
    queryFn: ({ signal }) => overlay.preferences(signal),
    retry: false,
    networkMode: 'always',
  });
  const [duration, setDuration] = useState(30);
  const [delayOverride, setDelayOverride] = useState<number | null>(null);
  const streamDelaySeconds = delayOverride ?? preferences.data?.streamDelaySeconds ?? 0;
  const [context, setContext] = useState('');
  const [pin, setPin] = useState(false);
  const [attempt] = useState<StartAttempt | null>(null);
  const [uncertain, setUncertain] = useState(false);
  const [saveBusy, setSaveBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [delayError, setDelayError] = useState<string | null>(null);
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
          const roundId = read.round.id;
          snapshot.scope.queryClient.setQueryData(
            snapshot.scope.key(['collection-round', roundId]),
            read,
          );
          snapshot.scope.queryClient.setQueryData(
            snapshot.scope.key(['collection-current']),
            roundId,
          );
        },
      });
    })();
  }
  const busy = start.isPending;
  const locked = busy || uncertain;
  const pages = streams.data?.pages ?? [];
  const broadcasts = new Map(pages.flatMap((page) => page.items).map((item) => [item.id, item]));
  const live = [...broadcasts.values()].filter((item) => item.status === 'live');
  const selected = live[0];
  const permitted =
    !connection.reauthorizationRequired &&
    !['revoked', 'disconnected', 'unconfigured', 'missing', 'reauthorization_required'].includes(
      connection.grantState,
    );
  const draft = {
    broadcastId: selected?.id ?? '',
    duration,
    delay: Number.isFinite(streamDelaySeconds)
      ? Math.min(30, Math.max(0, Math.round(streamDelaySeconds)))
      : 0,
    context,
    pin,
  };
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
  const progress = Math.min(100, Math.max(0, (duration / 60) * 100));
  const liveReady = Boolean(selected?.id) && permitted && !streams.isPending && !streams.isError;
  const canStart = liveReady && !locked && !saveBusy && !preferences.isFetching;

  function validateDelay() {
    if (!Number.isFinite(streamDelaySeconds)) {
      setDelayError('Enter a stream delay between 0 and 30 seconds.');
      return false;
    }
    if (streamDelaySeconds < 0 || streamDelaySeconds > 30) {
      setDelayError('Stream delay must be between 0 and 30 seconds.');
      return false;
    }
    setDelayError(null);
    return true;
  }

  async function saveSettings() {
    if (!dirty || locked || saveBusy) return;
    if (!validateDelay()) return;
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

  function beginStart() {
    if (!canStart || !selected) return;
    if (!validateDelay()) return;
    setSaveError(null);
    if (dirty) setCommitted(draft);
    void (async () => {
      try {
        await persistStreamDelay();
      } catch {
        /* delay can be retried from OBS */
      }
      if (snapshot.scope.signal.aborted) return;
      onLaunch({
        connectionId: connection.id,
        broadcastId: selected.id,
        collectionDurationSeconds: duration,
        announcementPinMode: pin ? 'replace_existing' : 'off',
        ...(context.trim() ? { streamerContext: context.trim() } : {}),
      });
    })();
  }

  return (
    <div className="collection-settings">
      {!permitted ? (
        <p className="collection-warning">
          Fix permissions in <a href="/integrations">Connections</a> before collecting.
        </p>
      ) : null}
      {streams.isError ? <CollectionProblem error={streams.error} /> : null}

      <form
        className="collection-settings__form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void saveSettings();
        }}
      >
        <section
          className="collection-settings__section"
          aria-labelledby="collection-duration-title"
        >
          <div className="collection-settings__section-head">
            <div>
              <h3 id="collection-duration-title" className="collection-settings__section-title">
                Round length
              </h3>
              <p className="collection-settings__section-help">
                How long chat can send <strong>#darve</strong> ideas.
              </p>
            </div>
            <output className="collection-duration-badge" htmlFor="collection-duration">
              {duration}
              <span>s</span>
            </output>
          </div>
          <div className="collection-settings__block collection-settings__duration">
            <label htmlFor="collection-duration" className="sr-only">
              Duration in seconds
            </label>
            <input
              id="collection-duration"
              className="collection-duration-range"
              type="range"
              min={0}
              max={60}
              step={1}
              value={duration}
              disabled={locked}
              style={{ ['--range-progress' as string]: `${progress}%` }}
              onChange={(event) => setDuration(Number(event.target.value))}
            />
            <div className="collection-range-labels" aria-hidden="true">
              <span>0s</span>
              <span>30s</span>
              <span>60s</span>
            </div>
          </div>
        </section>

        <section
          className="collection-settings__section"
          aria-labelledby="collection-options-title"
        >
          <div className="collection-settings__section-head">
            <div>
              <h3 id="collection-options-title" className="collection-settings__section-title">
                Options
              </h3>
              <p className="collection-settings__section-help">Fine-tune delay and context.</p>
            </div>
          </div>

          <div className="collection-settings__row">
            <label className="ds-field collection-settings__delay" htmlFor="stream-delay">
              <span className="ds-field__label">Stream delay</span>
              <input
                id="stream-delay"
                className="ds-input"
                type="number"
                min={0}
                max={30}
                step={1}
                disabled={locked || preferences.isFetching}
                value={Number.isNaN(streamDelaySeconds) ? '' : streamDelaySeconds}
                onChange={(event) => {
                  setDelayOverride(event.target.valueAsNumber);
                  setDelayError(null);
                }}
                aria-invalid={delayError ? true : undefined}
                aria-describedby={
                  delayError ? 'stream-delay-error' : 'stream-delay-unit stream-delay-hint'
                }
              />
              <span id="stream-delay-unit" className="collection-field-suffix">
                seconds
              </span>
              {delayError ? (
                <span id="stream-delay-error" className="ds-field__error" role="alert">
                  {delayError}
                </span>
              ) : (
                <span id="stream-delay-hint" className="ds-field__hint">
                  0–30
                </span>
              )}
            </label>

            <label className="ds-field collection-settings__context">
              <span className="ds-field__label">
                Stream context
                <span className="collection-field-optional">Optional</span>
              </span>
              <input
                className="ds-input"
                type="text"
                maxLength={1000}
                disabled={locked}
                value={context}
                onChange={(event) => setContext(event.target.value)}
                placeholder="What you’re streaming right now"
              />
            </label>
          </div>

          {connection.provider === 'twitch' ? (
            <label className="collection-checkbox collection-settings__pin">
              <input
                type="checkbox"
                checked={pin}
                disabled={locked}
                onChange={(event) => setPin(event.target.checked)}
              />
              <span>Replace an existing pinned chat message</span>
            </label>
          ) : null}
        </section>

        <div className="collection-settings__actions">
          {!streams.isPending && !streams.isError && !selected ? (
            <p className="collection-settings__ready is-warn" role="status">
              Go live on this account, then start.
            </p>
          ) : dirty ? (
            <p className="collection-save-bar__hint" role="status">
              Unsaved changes
            </p>
          ) : saveError ? (
            <p className="collection-save-bar__hint collection-save-bar__hint--error" role="status">
              {saveError}
            </p>
          ) : (
            <span className="collection-settings__actions-spacer" aria-hidden="true" />
          )}

          <div className={'collection-settings__actions-buttons' + (dirty ? ' is-dirty' : '')}>
            <Button
              type="submit"
              tone="secondary"
              busy={saveBusy}
              disabled={!dirty || locked || saveBusy || preferences.isFetching}
              className="collection-save"
            >
              {dirty ? (
                <Save size={16} aria-hidden="true" />
              ) : (
                <Check size={16} aria-hidden="true" />
              )}
              {dirty ? 'Save' : 'Saved'}
            </Button>

            <Button
              type="button"
              className="collection-start-inline"
              busy={start.isPending}
              disabled={!canStart}
              onClick={beginStart}
            >
              <Play size={16} aria-hidden="true" />
              Start collection
            </Button>
          </div>
        </div>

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
                    if (roundId && !snapshot.scope.signal.aborted) {
                      snapshot.scope.queryClient.setQueryData(
                        snapshot.scope.key(['collection-current']),
                        roundId,
                      );
                      onStarted(roundId);
                    }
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
      </form>
    </div>
  );
}
