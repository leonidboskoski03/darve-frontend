import { useState, type ComponentType, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { PageIntro } from '@/design-system/page-intro';
import { Button } from '@/design-system/button';
import { Dialog } from '@/design-system/dialog';
import {
  canRetryOverlayIssue,
  createOverlayOwner,
  copyOverlayAccessLink,
  overlayMessage,
  type Preferences,
} from '@/services/overlay/index';
import { OverlayPreferencesV2InputSchema } from '@/services/contracts/index';
import type { CreatorSession } from '@/services/creator-session/index';
import { useOverlaySelection } from './selection-query';
import { StreamStage } from './stream-stage';
import './settings.css';

type LookComponents = {
  Looks: ComponentType<{
    session: CreatorSession;
    disabled: boolean;
    onSelecting: (selecting: boolean) => void;
  }>;
  preview: (template: Preferences['template']) => ReactNode;
};

export function OverlaySettings({
  session,
  Looks,
  preview,
}: LookComponents & { session: CreatorSession }) {
  const [client] = useState(() => createOverlayOwner(session));
  const [link, setLink] = useState<string | null>(null),
    [showLink, setShowLink] = useState(false),
    [grantId, setGrantId] = useState('');
  const [busy, setBusy] = useState(false),
    [problem, setProblem] = useState<{ error: unknown } | null>(null),
    [notice, setNotice] = useState(''),
    [issueFinished, setIssueFinished] = useState(false),
    [issueFailure, setIssueFailure] = useState<{ error: unknown } | null>(null);
  const canRetryIssue = issueFailure !== null && canRetryOverlayIssue(issueFailure.error);
  const issueLocked = issueFinished || (issueFailure !== null && !canRetryIssue);
  const [issueReviewed, setIssueReviewed] = useState(false),
    [revokeReviewed, setRevokeReviewed] = useState(false);
  const scope = session.getSnapshot().scope;
  const selection = useOverlaySelection(client, scope);
  const preferences = useQuery(
    {
      queryKey: scope.key(['overlay-preferences']),
      queryFn: ({ signal }) => client.preferences(signal),
      retry: false,
    },
    scope.queryClient,
  );
  const run = async (command: () => Promise<void>, action: 'issue' | 'other' = 'other') => {
    if (busy) return false;
    setBusy(true);
    if (action === 'issue') setIssueFailure(null);
    setProblem(null);
    setNotice('');
    try {
      await command();
      return !scope.signal.aborted;
    } catch (error) {
      if (!scope.signal.aborted) {
        if (action === 'issue') setIssueFailure({ error });
        else setProblem({ error });
      }
      return false;
    } finally {
      if (!scope.signal.aborted) setBusy(false);
    }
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
      <section className="obs-panel" aria-labelledby="obs-look-title">
        {preferences.isFetching && !preferences.data && (
          <p role="status">Checking display appearance…</p>
        )}
        {preferences.isError && (
          <div className="obs-actions">
            <p role="alert">Display appearance is unavailable.</p>
            <Button tone="secondary" onClick={() => void preferences.refetch()}>
              Retry appearance
            </Button>
          </div>
        )}
        {preferences.data && (
          <StyleForm
            session={session}
            Looks={Looks}
            preview={preview}
            value={preferences.data}
            busy={busy}
            refreshing={preferences.isFetching || preferences.isError}
            save={(value) =>
              run(async () => {
                try {
                  await client.save(value);
                } finally {
                  await preferences.refetch();
                }
                setNotice('Display settings confirmed.');
              })
            }
          />
        )}
        <section className="obs-panel__block" aria-labelledby="obs-link-title">
          <div className="obs-panel__head">
            <h2 id="obs-link-title">Browser Source</h2>
            <p>Private URL for OBS / Streamlabs</p>
          </div>
          <p>
            Paste the original private link into OBS. If the address changes after opening it, the
            shorter address only works in the same OBS browser. Keep the original link private.
          </p>
          {!link && (
            <label className="obs-check">
              <input
                type="checkbox"
                checked={issueReviewed}
                disabled={busy || issueLocked}
                onChange={(e) => setIssueReviewed(e.target.checked)}
              />
              I understand this read-only link can display my selected challenge until revoked.
            </label>
          )}
          {!link && !issueReviewed && (
            <p id="obs-link-review">Tick the box above to enable link creation.</p>
          )}
          {issueFailure && (
            <p role="alert">
              {canRetryIssue
                ? overlayMessage(issueFailure.error, 'issue')
                : 'Darve couldn’t confirm whether the link was created. Reload this page if you need to request a new URL.'}
            </p>
          )}
          {!link && (
            <div className="obs-actions">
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
            </div>
          )}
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
                    Use Copy private OBS link, then paste into the Browser Source URL field. Keep
                    the complete value private.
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
          {link && (
            <div className="obs-actions">
              <Button tone="quiet" disabled={busy} onClick={() => setRevokeReviewed(true)}>
                Turn off overlay link
              </Button>
            </div>
          )}
        </section>
      </section>
      {revokeReviewed && (
        <Dialog
          open
          title="Stop OBS from reading Darve?"
          description="This turns off the current overlay URL. You can create a new one later."
          onDismiss={() => {
            if (!busy) setRevokeReviewed(false);
          }}
        >
          <div className="obs-dialog-actions">
            <Button tone="secondary" disabled={busy} onClick={() => setRevokeReviewed(false)}>
              Cancel
            </Button>
            <Button
              tone="danger"
              busy={busy}
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await client.revoke(grantId);
                  if (scope.signal.aborted) return;
                  setLink(null);
                  setGrantId('');
                  setIssueReviewed(false);
                  setIssueFinished(false);
                  setRevokeReviewed(false);
                  setNotice('This grant is revoked. Its source can no longer read the display.');
                })
              }
            >
              Revoke OBS link
            </Button>
          </div>
          {problem && <p role="alert">{overlayMessage(problem.error)}</p>}
        </Dialog>
      )}
      {problem && !revokeReviewed && (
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

function StyleForm({
  session,
  Looks,
  preview,
  value,
  busy,
  refreshing,
  save,
}: LookComponents & {
  session: CreatorSession;
  value: Preferences;
  busy: boolean;
  refreshing: boolean;
  save: (value: unknown) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<Preferences['styles'] | null>(null);
  const [selectingLook, setSelectingLook] = useState(false);
  const styles = draft ?? value.styles;
  const dirty =
    styles.position !== value.styles.position ||
    styles.scale !== value.styles.scale ||
    styles.opacity !== value.styles.opacity ||
    styles.marginX !== value.styles.marginX ||
    styles.marginY !== value.styles.marginY;
  const saveDisabled = busy || refreshing || selectingLook || !dirty;
  return (
    <div className="obs-look__layout">
      <div className="obs-controls">
        <Looks session={session} disabled={busy} onSelecting={setSelectingLook} />
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (saveDisabled) return;
            void save(
              OverlayPreferencesV2InputSchema.parse({
                expectedVersion: value.version,
                styles,
              }),
            ).then((saved) => {
              if (saved) setDraft(null);
            });
          }}
        >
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
                  setDraft({
                    ...styles,
                    position: id,
                    marginX: 24,
                    marginY: 24,
                  })
                }
              >
                {label}
              </button>
            ))}
          </div>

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
                onChange={(e) => setDraft({ ...styles, scale: e.target.valueAsNumber })}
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
                onChange={(e) => setDraft({ ...styles, opacity: e.target.valueAsNumber })}
              />
            </label>
          </div>
          <div className="obs-save">
            <Button type="submit" disabled={saveDisabled}>
              {dirty ? 'Save' : 'Saved ✓'}
            </Button>
          </div>
        </form>
      </div>
      <StreamStage
        preview={preview(value.template)}
        styles={styles}
        disabled={busy}
        onChange={setDraft}
      />
    </div>
  );
}
