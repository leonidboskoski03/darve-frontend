import { useState, type ComponentType, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { PageIntro } from '@/design-system/page-intro';
import { Button } from '@/design-system/button';
import {
  canRetryOverlayIssue,
  createOverlayOwner,
  copyOverlayAccessLink,
  overlayMessage,
  type Preferences,
  type Selection,
} from '@/services/overlay/index';
import { createReportingClient } from '@/services/reporting/index';
import { OverlayParamsSchema, OverlayPreferencesV2InputSchema } from '@/services/contracts/index';
import type { CreatorSession } from '@/services/creator-session/index';
import { useOverlaySelection } from './selection-query';
import { StreamStage } from './stream-stage';
import './settings.css';

type LookComponents = {
  Looks: ComponentType<{ session: CreatorSession; disabled: boolean }>;
  preview: (template: Preferences['template']) => ReactNode;
};

export function OverlaySettings({
  session,
  Looks,
  preview,
}: LookComponents & { session: CreatorSession }) {
  const [client] = useState(() => createOverlayOwner(session)),
    [historyClient] = useState(() => createReportingClient(session));
  const [link, setLink] = useState<string | null>(null),
    [showLink, setShowLink] = useState(false),
    [grantId, setGrantId] = useState('');
  const [busy, setBusy] = useState(false),
    [problem, setProblem] = useState<{
      action: 'select' | 'other';
      error: unknown;
    } | null>(null),
    [notice, setNotice] = useState(''),
    [issueFinished, setIssueFinished] = useState(false),
    [issueFailure, setIssueFailure] = useState<{ error: unknown } | null>(null);
  const canRetryIssue = issueFailure !== null && canRetryOverlayIssue(issueFailure.error);
  const issueLocked = issueFinished || (issueFailure !== null && !canRetryIssue);
  const [issueReviewed, setIssueReviewed] = useState(false),
    [revokeReviewed, setRevokeReviewed] = useState(false);
  const [pick, setPick] = useState<{
      displayId: string;
      roundId: string | null;
      challengeId: string | null;
      expectedVersion: number;
    } | null>(null),
    [selectionReviewed, setSelectionReviewed] = useState(false),
    [roundId, setRoundId] = useState('');
  const [cursor, setCursor] = useState<string | undefined>(),
    scope = session.getSnapshot().scope;
  const selection = useOverlaySelection(client, scope);
  const preferences = useQuery(
    {
      queryKey: scope.key(['overlay-preferences']),
      queryFn: ({ signal }) => client.preferences(signal),
      retry: false,
    },
    scope.queryClient,
  );
  const history = useQuery(
    {
      queryKey: scope.key(['overlay-challenges', cursor]),
      queryFn: ({ signal }) => historyClient.history(false, cursor ?? null, signal),
      retry: false,
    },
    scope.queryClient,
  );
  const currentSelection = selection.isSuccess && !selection.isFetching ? selection.data : null;
  const displayId = currentSelection?.displayId;
  const currentPreferences =
    preferences.isSuccess && !preferences.isFetching ? preferences.data : null;
  const currentHistory = history.isSuccess && !history.isFetching ? history.data.data : null;
  const currentPick =
    pick &&
    currentSelection &&
    pick.displayId === displayId &&
    pick.expectedVersion === currentSelection.version &&
    (!pick.challengeId ||
      currentHistory?.items.some(
        (challenge) =>
          challenge.id === pick.challengeId &&
          challenge.roundId === pick.roundId &&
          challenge.contentAvailability === 'available',
      ))
      ? pick
      : null;
  const run = async (
    command: () => Promise<void>,
    action: 'issue' | 'select' | 'other' = 'other',
  ) => {
    if (busy) return;
    setBusy(true);
    if (action === 'issue') setIssueFailure(null);
    setProblem(null);
    setNotice('');
    try {
      await command();
    } catch (error) {
      if (!scope.signal.aborted) {
        if (action === 'issue') setIssueFailure({ error });
        else setProblem({ action, error });
      }
    } finally {
      if (!scope.signal.aborted) setBusy(false);
    }
  };
  const refresh = async () => {
    setPick(null);
    setSelectionReviewed(false);
    setNotice('');
    setProblem(null);
    await Promise.all([selection.refetch(), preferences.refetch(), history.refetch()]);
  };
  const choose = (value: { roundId: string | null; challengeId: string | null }) => {
    if (!currentSelection || currentSelection.displayId !== displayId) return;
    setPick({
      ...value,
      displayId: currentSelection.displayId,
      expectedVersion: currentSelection.version,
    });
    setSelectionReviewed(false);
  };
  return (
    <div className="obs-settings">
      <aside className="obs-mobile-banner" role="note">
        Overlay setup works best on desktop. You&apos;ll paste this URL into OBS.
      </aside>
      <PageIntro
        level={1}
        titleId="obs-look-title"
        title="Design & position"
        lede="Place the overlay, pick a colour, then paste the Browser Source URL into OBS."
      />
      {preferences.isFetching && <p role="status">Checking display appearance…</p>}
      {preferences.isError && (
        <p role="alert">Display appearance is unavailable. Refresh before editing settings.</p>
      )}
      {currentPreferences && (
        <StyleForm
          session={session}
          Looks={Looks}
          preview={preview}
          key={currentPreferences.version}
          value={currentPreferences}
          busy={busy}
          save={(value) =>
            void run(async () => {
              await client.save(value);
              await preferences.refetch();
              setNotice('Display settings confirmed.');
            })
          }
        />
      )}
      <section className="obs-panel" aria-labelledby="obs-link-title">
        <div className="obs-panel__head">
          <h2 id="obs-link-title">Browser Source</h2>
          <p>Private URL for OBS / Streamlabs</p>
        </div>
        <p>
          Paste the original private link into OBS. If the address changes after opening it, the
          shorter address only works in the same OBS browser. Keep the original link private.
        </p>
        <label className="obs-check">
          <input
            type="checkbox"
            checked={issueReviewed}
            disabled={busy || issueLocked}
            onChange={(e) => setIssueReviewed(e.target.checked)}
          />
          I understand this read-only link can display my selected challenge until revoked.
        </label>
        {!issueReviewed && <p id="obs-link-review">Tick the box above to enable link creation.</p>}
        {issueFailure && <p role="alert">{overlayMessage(issueFailure.error, 'issue')}</p>}
        <Button
          aria-describedby={!issueReviewed ? 'obs-link-review' : undefined}
          disabled={!issueReviewed || issueLocked || busy}
          aria-busy={busy}
          onClick={() =>
            void run(async () => {
              const result = await client.issue();
              if (scope.signal.aborted) return;
              setLink(result.presentationUrl);
              setShowLink(false);
              setGrantId(result.id);
              setIssueFinished(true);
              await selection.refetch();
              setNotice(
                'Private link created. Copy it into OBS now; it is not saved in this page.',
              );
            }, 'issue')
          }
        >
          {canRetryIssue ? 'Try creating the OBS link again' : 'Create overlay URL'}
        </Button>
        {link && (
          <details className="obs-fold" open>
            <summary>
              <span className="obs-fold__copy">
                <strong>Copy overlay URL</strong>
                <span>Paste this URL into OBS / Streamlabs as a Browser Source.</span>
              </span>
              <span className="obs-fold__chevron" aria-hidden="true" />
            </summary>
            <div className="obs-fold__body">
              <label>
                Private browser-source URL
                <input
                  aria-label="Private browser-source URL"
                  type={showLink ? 'text' : 'password'}
                  readOnly
                  value={link}
                  onFocus={(e) => e.target.select()}
                />
                <span>
                  Use Copy private OBS link, then paste into the Browser Source URL field. Keep the
                  complete value private.
                </span>
              </label>
              <Button
                tone="secondary"
                onClick={() =>
                  void copyOverlayAccessLink(link).then((copied) => {
                    if (!scope.signal.aborted)
                      setNotice(
                        copied
                          ? 'Private OBS link copied. Paste it into the Browser Source URL field.'
                          : 'Clipboard access is unavailable. Show the private link, select its complete value and copy it manually.',
                      );
                  })
                }
              >
                Copy private OBS link
              </Button>
              <Button
                tone="quiet"
                aria-pressed={showLink}
                onClick={() => setShowLink((value) => !value)}
              >
                {showLink ? 'Hide private link' : 'Show private link'}
              </Button>
            </div>
          </details>
        )}
        <details className="obs-fold">
          <summary>
            <span className="obs-fold__copy">
              <strong>OBS / Streamlabs step-by-step</strong>
              <span>Follow these once to set up your overlay.</span>
            </span>
            <span className="obs-fold__chevron" aria-hidden="true" />
          </summary>
          <div className="obs-fold__body">
            <ol className="obs-steps">
              <li>Open OBS Studio (or Streamlabs Desktop)</li>
              <li>Add a new Browser Source</li>
              <li>Paste the private overlay URL</li>
              <li>
                Set dimensions to <strong>1920 × 1080</strong> (or 1280 × 720)
              </li>
              <li>Check “Refresh browser when scene becomes active”</li>
            </ol>
          </div>
        </details>
      </section>
      <section className="obs-panel" aria-labelledby="obs-selection-title">
        <div className="obs-panel__head">
          <h2 id="obs-selection-title">Display selection</h2>
        </div>
        <p>
          A new collection selects its preparing round on the server. Showing an accepted challenge
          is a separate choice and never moves contributions between challenges.
        </p>
        {selection.isSuccess && selection.data === null && (
          <p>Create an overlay URL to set up your first display.</p>
        )}
        {selection.isFetching && <p role="status">Checking current display selection…</p>}
        {selection.isError && (
          <p role="alert">
            Darve can’t load your display right now. Refresh display and settings to try again.
          </p>
        )}
        {problem?.action === 'select' && (
          <p role="alert">{overlayMessage(problem.error, 'select')}</p>
        )}
        {currentSelection && (
          <>
            <SelectionRead selection={currentSelection} />
            {currentSelection.viewerUrl && (
              <div>
                <label className="ds-field">
                  <span className="ds-field__label">Public viewer link</span>
                  <input className="ds-input" value={currentSelection.viewerUrl} readOnly />
                </label>
                <Button
                  tone="secondary"
                  onClick={() => {
                    const url = currentSelection.viewerUrl;
                    if (url)
                      void copyOverlayAccessLink(url).then((copied) => {
                        setNotice(
                          copied ? 'Viewer link copied.' : 'Select the viewer link to copy it.',
                        );
                      });
                  }}
                >
                  Copy viewer link
                </Button>
                <p>Viewers can open this link to find the open challenge shown on your display.</p>
              </div>
            )}
            <p>
              <a href="/dashboard">View this display on the dashboard</a>
            </p>
          </>
        )}
        <Button
          tone="secondary"
          disabled={busy || selection.isFetching || preferences.isFetching || history.isFetching}
          onClick={() => void refresh()}
        >
          {problem?.action === 'select'
            ? 'Retry display selection'
            : 'Refresh display and settings'}
        </Button>
        {displayId && currentSelection && (
          <>
            <Button
              tone="quiet"
              disabled={busy}
              onClick={() => choose({ roundId: null, challengeId: null })}
            >
              Show idle display
            </Button>
            <div className="obs-inline">
              <label>
                Known collection round ID
                <input
                  value={roundId}
                  onChange={(e) => setRoundId(e.target.value)}
                  disabled={busy}
                />
              </label>
              <Button
                tone="secondary"
                disabled={busy || !OverlayParamsSchema.safeParse({ id: roundId }).success}
                onClick={() => choose({ roundId: roundId.toLowerCase(), challengeId: null })}
              >
                Review round selection
              </Button>
            </div>
            <h3>Accepted challenges</h3>
            {history.isFetching && <p role="status">Checking available challenges…</p>}
            {history.isError && (
              <p role="alert">Challenges are unavailable. Refresh before reviewing a challenge.</p>
            )}
            {currentHistory?.items.length === 0 && <p>No accepted challenges on this page.</p>}
            <ul className="obs-challenges">
              {currentHistory?.items.map((challenge) => (
                <li key={challenge.id}>
                  <div>
                    <strong>
                      {challenge.contentAvailability === 'available'
                        ? challenge.terms.text
                        : 'Unavailable challenge'}
                    </strong>
                    <p>
                      {challenge.terms.goal.currency} · {challenge.funding.state} ·{' '}
                      {challenge.performance.state.replaceAll('_', ' ')}
                    </p>
                  </div>
                  <Button
                    tone="secondary"
                    disabled={busy || challenge.contentAvailability !== 'available'}
                    onClick={() =>
                      choose({ roundId: challenge.roundId, challengeId: challenge.id })
                    }
                  >
                    Review for display
                  </Button>
                </li>
              ))}
            </ul>
            {currentHistory?.nextCursor && (
              <Button
                tone="secondary"
                disabled={busy}
                onClick={() => setCursor(currentHistory.nextCursor!)}
              >
                Next challenges
              </Button>
            )}
            {cursor && (
              <Button tone="quiet" onClick={() => setCursor(undefined)}>
                First challenges
              </Button>
            )}
            {currentPick && (
              <div className="obs-selection-review">
                <h3>Confirm display change</h3>
                <p>
                  {currentPick.challengeId
                    ? `Selected challenge: ${currentPick.challengeId}`
                    : currentPick.roundId
                      ? `Selected round: ${currentPick.roundId}`
                      : 'The display will be idle.'}
                </p>
                <label className="obs-check">
                  <input
                    type="checkbox"
                    checked={selectionReviewed}
                    disabled={busy}
                    onChange={(e) => setSelectionReviewed(e.target.checked)}
                  />
                  Show this selection using the current display version.
                </label>
                <Button
                  disabled={!selectionReviewed || busy}
                  onClick={() =>
                    void run(async () => {
                      setPick(null);
                      setSelectionReviewed(false);
                      try {
                        await client.select(currentPick.displayId, {
                          roundId: currentPick.roundId,
                          challengeId: currentPick.challengeId,
                          expectedVersion: currentPick.expectedVersion,
                        });
                      } finally {
                        await selection.refetch();
                      }
                      setNotice('Display selection confirmed.');
                    }, 'select')
                  }
                >
                  Confirm display selection
                </Button>
              </div>
            )}
          </>
        )}
      </section>
      <section className="obs-danger" aria-labelledby="obs-danger-title">
        <div className="obs-danger__copy">
          <h2 id="obs-danger-title">Danger zone</h2>
          <p>Stops OBS / Streamlabs from reading a Darve overlay URL.</p>
        </div>
        <div>
          <label>
            Known grant ID to revoke
            <input
              value={grantId}
              onChange={(e) => {
                setGrantId(e.target.value);
                setRevokeReviewed(false);
              }}
              disabled={busy}
            />
          </label>
          <label className="obs-check">
            <input
              type="checkbox"
              checked={revokeReviewed}
              onChange={(e) => setRevokeReviewed(e.target.checked)}
              disabled={busy}
            />
            Revoke this link's access, including its active OBS source.
          </label>
          <Button
            tone="secondary"
            disabled={
              busy || !revokeReviewed || !OverlayParamsSchema.safeParse({ id: grantId }).success
            }
            onClick={() =>
              void run(async () => {
                setLink(null);
                await client.revoke(grantId);
                setNotice('This grant is revoked. Its source can no longer read the display.');
                setRevokeReviewed(false);
              })
            }
          >
            Revoke OBS link
          </Button>
        </div>
      </section>
      {problem?.action === 'other' && (
        <p className="obs-toast" role="alert">
          {overlayMessage(problem.error)}
        </p>
      )}
      {notice && (
        <p className="obs-toast" role="status">
          {notice}
        </p>
      )}
    </div>
  );
}

function SelectionRead({ selection }: { selection: Selection }) {
  return (
    <p>
      Current display:{' '}
      {selection.challengeId
        ? `challenge ${selection.challengeId}`
        : selection.roundId
          ? `round ${selection.roundId}`
          : 'idle'}{' '}
      · version {selection.version}
    </p>
  );
}
function StyleForm({
  session,
  Looks,
  preview,
  value,
  busy,
  save,
}: LookComponents & {
  session: CreatorSession;
  value: Preferences;
  busy: boolean;
  save: (value: unknown) => void;
}) {
  const [streamDelaySeconds, setStreamDelaySeconds] = useState(value.streamDelaySeconds ?? 0);
  const [styles, setStyles] = useState(value.styles),
    [reviewed, setReviewed] = useState(false);
  const updateStyles = (next: Preferences['styles']) => {
    setReviewed(false);
    setStyles(next);
  };
  return (
    <section className="obs-panel" aria-labelledby="obs-look-title">
      <div className="obs-look__layout">
        <div className="obs-controls">
          <Looks session={session} disabled={busy} />
          <form
            onSubmit={(e) => {
              e.preventDefault();
              save(
                OverlayPreferencesV2InputSchema.parse({
                  expectedVersion: value.version,
                  styles,
                  streamDelaySeconds,
                }),
              );
            }}
          >
            <div className="obs-sliders">
              <label className="obs-slider">
                <span className="obs-slider__row">
                  <span>Size</span>
                  <span className="obs-slider__value">{styles.scale.toFixed(2)}</span>
                </span>
                <input
                  type="range"
                  aria-label="Size"
                  min={0.25}
                  max={2}
                  step={0.05}
                  disabled={busy}
                  value={styles.scale}
                  onChange={(e) => updateStyles({ ...styles, scale: e.target.valueAsNumber })}
                />
              </label>
              <label className="obs-slider">
                <span className="obs-slider__row">
                  <span>Opacity</span>
                  <span className="obs-slider__value">{styles.opacity.toFixed(2)}</span>
                </span>
                <input
                  type="range"
                  aria-label="Opacity"
                  min={0}
                  max={1}
                  step={0.05}
                  disabled={busy}
                  value={styles.opacity}
                  onChange={(e) => updateStyles({ ...styles, opacity: e.target.valueAsNumber })}
                />
              </label>
            </div>
            <div className="obs-style-grid">
              <label>
                <span id="stream-delay-label">Stream delay (seconds)</span>
                <input
                  type="number"
                  required
                  min={0}
                  max={30}
                  step={1}
                  aria-labelledby="stream-delay-label"
                  aria-describedby="stream-delay-help"
                  value={Number.isNaN(streamDelaySeconds) ? '' : streamDelaySeconds}
                  disabled={busy}
                  onChange={(e) => {
                    setReviewed(false);
                    setStreamDelaySeconds(e.target.valueAsNumber);
                  }}
                />
                <span id="stream-delay-help">How far behind your stream viewers are.</span>
              </label>
              <div className="obs-corners" role="group" aria-label="Corner">
                {(
                  [
                    ['top_left', 'Top left'],
                    ['top_right', 'Top right'],
                    ['bottom_left', 'Bottom left'],
                    ['bottom_right', 'Bottom right'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    className={'obs-corner' + (styles.position === id ? ' is-active' : '')}
                    aria-pressed={styles.position === id}
                    disabled={busy}
                    onClick={() =>
                      updateStyles({
                        ...styles,
                        position: id,
                      })
                    }
                  >
                    {label}
                  </button>
                ))}
              </div>

              {(['marginX', 'marginY'] as const).map((name) => (
                <label key={name}>
                  {
                    {
                      marginX: 'Horizontal margin (px)',
                      marginY: 'Vertical margin (px)',
                    }[name]
                  }
                  <input
                    type="number"
                    required
                    value={styles[name]}
                    min={0}
                    max={name === 'marginX' ? 1920 : 1080}
                    step={1}
                    disabled={busy}
                    onChange={(e) => {
                      setReviewed(false);
                      setStyles({ ...styles, [name]: e.target.valueAsNumber });
                    }}
                  />
                </label>
              ))}
            </div>
            <label className="obs-check">
              <input
                type="checkbox"
                checked={reviewed}
                disabled={busy}
                onChange={(e) => setReviewed(e.target.checked)}
              />
              Apply these settings to the current broadcast display.
            </label>
            <Button type="submit" disabled={busy || !reviewed}>
              Save display settings
            </Button>
          </form>
        </div>
        <StreamStage
          preview={preview(value.template)}
          styles={styles}
          disabled={busy}
          onChange={updateStyles}
        />
      </div>
    </section>
  );
}
