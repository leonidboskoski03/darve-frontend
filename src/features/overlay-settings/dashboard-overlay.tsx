import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/design-system/button';
import {
  canRetryOverlayIssue,
  copyOverlayAccessLink,
  createOverlayOwner,
  overlayMessage,
} from '@/services/overlay/index';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import './settings.css';

export function DashboardOverlay({
  session,
  scope,
}: {
  session: CreatorSession;
  scope: CreatorSnapshot['scope'];
}) {
  const [client] = useState(() => createOverlayOwner(session));
  const [link, setLink] = useState<string | null>(null);
  const [showLink, setShowLink] = useState(false);
  const [issueFinished, setIssueFinished] = useState(false);
  const [issueFailure, setIssueFailure] = useState<{ error: unknown } | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const id = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(id);
  }, [copied]);
  const preferences = useQuery({
    queryKey: scope.key(['overlay-preferences']),
    queryFn: ({ signal }) => client.preferences(signal),
    retry: false,
    networkMode: 'always',
  });
  const canRetryIssue = issueFailure !== null && canRetryOverlayIssue(issueFailure.error);
  const issueLocked = issueFinished || (issueFailure !== null && !canRetryIssue);

  const createOverlayUrl = async () => {
    if (busy || issueLocked) return;
    setBusy(true);
    setIssueFailure(null);
    setNotice('');
    try {
      const result = await client.issue();
      if (scope.signal.aborted) return;
      setLink(result.presentationUrl);
      setShowLink(true);
      setIssueFinished(true);
    } catch (error) {
      if (!scope.signal.aborted) setIssueFailure({ error });
    } finally {
      if (!scope.signal.aborted) setBusy(false);
    }
  };

  return (
    <section className="dash-panel dash-overlay" aria-labelledby="dash-overlay-title">
      <header className="dash-panel__intro">
        <div className="dash-overlay__heading">
          <h2 id="dash-overlay-title">Overlay (OBS / Streamlabs)</h2>
        </div>
      </header>

      {preferences.isError ? (
        <p className="dash-overlay__status">Couldn’t load overlay settings.</p>
      ) : (
        <div className="obs-folds dash-overlay__folds">
          <details className="obs-fold">
            <summary>
              <span className="obs-fold__icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="18" height="18">
                  <path
                    fill="currentColor"
                    d="M8 7h11a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2zm1 3v7h9v-7H9zm-4-.5V16H4V9.5A2.5 2.5 0 0 1 6.5 7H7v1.5H6.5a1 1 0 0 0-1 1z"
                  />
                </svg>
              </span>
              <span className="obs-fold__copy">
                <strong>Copy overlay URL</strong>
                <span>Paste this URL into OBS / Streamlabs as a Browser Source.</span>
              </span>
              <span className="obs-fold__chevron" aria-hidden="true" />
            </summary>
            <div className="obs-fold__body">
              {link ? (
                <>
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
                            if (scope.signal.aborted) return;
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
                    <p className="dash-overlay__status" role="status">
                      {notice}
                    </p>
                  ) : null}
                </>
              ) : (
                <>
                  {issueFailure ? (
                    <p className="dash-overlay__status" role="alert">
                      {overlayMessage(issueFailure.error, 'issue')}
                    </p>
                  ) : null}
                  <div className="obs-actions">
                    <Button
                      disabled={issueLocked || busy || preferences.isFetching}
                      aria-busy={busy}
                      onClick={() => void createOverlayUrl()}
                    >
                      {canRetryIssue ? 'Try again' : 'Create overlay URL'}
                    </Button>
                    {issueLocked && !canRetryIssue ? (
                      <p className="obs-actions__hint" role="status">
                        This create attempt is finished. Refresh the page if you need a new link.
                      </p>
                    ) : null}
                  </div>
                </>
              )}
            </div>
          </details>

          <details className="obs-fold">
            <summary>
              <span className="obs-fold__icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="18" height="18">
                  <path
                    fill="currentColor"
                    d="M4 5h16a1 1 0 0 1 1 1v11H3V6a1 1 0 0 1 1-1zm-1 13h18v1a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-1z"
                  />
                </svg>
              </span>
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
                <li>Paste the URL from above</li>
                <li>
                  Set dimensions: <strong>1920×1080</strong>
                </li>
                <li>Check “Refresh browser when scene becomes active”</li>
              </ol>
            </div>
          </details>
        </div>
      )}
    </section>
  );
}
