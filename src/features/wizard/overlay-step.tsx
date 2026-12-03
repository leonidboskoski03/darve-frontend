import { useEffect, useState } from 'react';
import { NavigationLink } from '@/design-system/navigation-link';
import { Button } from '@/design-system/button';
import { LoadingState } from '@/design-system/loading-state';
import {
  canRetryOverlayIssue,
  copyOverlayAccessLink,
  overlayMessage,
  type createOverlayOwner,
} from '@/services/overlay/index';
import type { CreatorSnapshot } from '@/services/creator-session/index';

export function OverlayStep({
  client,
  scope,
  status,
  onRefresh,
}: {
  client: ReturnType<typeof createOverlayOwner>;
  scope: CreatorSnapshot['scope'];
  status: 'loading' | 'unavailable' | 'existing' | 'new';
  onRefresh: () => void;
}) {
  const [link, setLink] = useState<string | null>(null);
  const [showLink, setShowLink] = useState(false);
  const [copied, setCopied] = useState(false);
  const [issueFailure, setIssueFailure] = useState<{ error: unknown } | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const canRetryIssue = issueFailure !== null && canRetryOverlayIssue(issueFailure.error);
  const issueLocked = issueFailure !== null && !canRetryIssue;

  useEffect(() => {
    if (!copied) return;
    const id = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(id);
  }, [copied]);

  async function createOverlayUrl() {
    if (busy || issueLocked || status !== 'new') return;
    setBusy(true);
    setIssueFailure(null);
    try {
      const result = await client.issue();
      if (scope.signal.aborted) return;
      setLink(result.presentationUrl);
      onRefresh();
    } catch (error) {
      if (!scope.signal.aborted) {
        setIssueFailure({ error });
        if (!canRetryOverlayIssue(error)) onRefresh();
      }
    } finally {
      if (!scope.signal.aborted) setBusy(false);
    }
  }

  return (
    <>
      <div className="wizard__panel">
        <div className="wizard__panel-head">
          <strong>Copy overlay URL</strong>
          <span>Paste this URL into OBS / Streamlabs as a Browser Source.</span>
        </div>

        {link ? (
          <div className="wizard__overlay-link">
            <label className="obs-url-field">
              <span>Darve overlay (paste as a Browser Source)</span>
              <span className="obs-url-field__row">
                <input
                  aria-label="Private browser-source URL"
                  type={showLink ? 'text' : 'password'}
                  readOnly
                  value={link}
                  onFocus={(event) => event.target.select()}
                />
                <Button
                  tone="secondary"
                  className={copied ? 'obs-copy is-copied' : 'obs-copy'}
                  onClick={() =>
                    void copyOverlayAccessLink(link).then((ok) => {
                      if (scope?.signal.aborted) return;
                      if (ok) {
                        setCopied(true);
                        setNotice('Copied');
                      } else {
                        setCopied(false);
                        setNotice('Couldn’t copy. Select the URL and copy it.');
                      }
                    })
                  }
                >
                  {copied ? 'Copied' : 'Copy'}
                </Button>
              </span>
            </label>
            <p className="obs-url-privacy">
              Keep this link private. Anyone with it can show your overlay.
            </p>
            <button
              type="button"
              className="obs-url-toggle"
              aria-pressed={showLink}
              onClick={() => setShowLink((value) => !value)}
            >
              {showLink ? 'Hide URL' : 'Show URL'}
            </button>
            {notice ? (
              <p className="wizard__overlay-status" role="status">
                {notice}
              </p>
            ) : null}
          </div>
        ) : status === 'loading' ? (
          <LoadingState label="Checking OBS display" />
        ) : status === 'unavailable' ? (
          <>
            <p role="status">OBS display status is unavailable.</p>
            <Button tone="secondary" onClick={onRefresh}>
              Check OBS status again
            </Button>
          </>
        ) : status === 'existing' ? (
          <>
            <p>
              An OBS display already exists. Manage its private browser-source access in OBS
              settings.
            </p>
            <NavigationLink className="wizard__btn wizard__btn--secondary" to="/obs">
              Open OBS settings
            </NavigationLink>
          </>
        ) : (
          <div className="wizard__overlay-create">
            {issueFailure ? (
              <p className="wizard__overlay-status" role="alert">
                {overlayMessage(issueFailure.error, 'issue')}
              </p>
            ) : null}
            <div className="obs-actions">
              <Button
                disabled={issueLocked || busy}
                aria-busy={busy}
                onClick={() => void createOverlayUrl()}
              >
                {canRetryIssue ? 'Try again' : 'Create overlay URL'}
              </Button>
              {issueLocked ? (
                <p className="obs-actions__hint" role="status">
                  This create attempt is finished. Open OBS settings to check private access.
                </p>
              ) : null}
            </div>
          </div>
        )}
      </div>

      <div className="wizard__panel">
        <div className="wizard__panel-head">
          <strong>OBS / Streamlabs step-by-step</strong>
          <span>Follow these steps to set up your overlay.</span>
        </div>
        <ol className="wizard__steps">
          <li>Open OBS Studio (or Streamlabs Desktop)</li>
          <li>Add a new Browser Source</li>
          <li>Paste the URL from above</li>
          <li>
            Set dimensions: <strong>1920×1080</strong>
          </li>
          <li>Check &quot;Refresh browser when scene becomes active&quot;</li>
        </ol>
      </div>
    </>
  );
}
