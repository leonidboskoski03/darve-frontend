import { useEffect, useState } from 'react';
import { Button } from '@/design-system/button';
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
  onRefresh,
}: {
  client: ReturnType<typeof createOverlayOwner>;
  scope: CreatorSnapshot['scope'];
  onRefresh: () => void;
}) {
  const [lookup, setLookup] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [lookupAttempt, setLookupAttempt] = useState(0);
  const [link, setLink] = useState<string | null>(null);
  const [showLink, setShowLink] = useState(false);
  const [copied, setCopied] = useState(false);
  const [issueFailure, setIssueFailure] = useState<{ error: unknown } | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const canRetryIssue = issueFailure !== null && canRetryOverlayIssue(issueFailure.error);
  const issueLocked = issueFailure !== null && !canRetryIssue;

  useEffect(() => {
    const controller = new AbortController();
    void client.currentLink(controller.signal).then(
      (current) => {
        if (controller.signal.aborted || scope.signal.aborted) return;
        setLink(current?.presentationUrl ?? null);
        setLookup('ready');
      },
      () => {
        if (!controller.signal.aborted && !scope.signal.aborted) setLookup('failed');
      },
    );
    return () => controller.abort();
  }, [client, lookupAttempt, scope.signal]);

  useEffect(() => {
    if (!copied) return;
    const id = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(id);
  }, [copied]);

  async function createOverlayUrl() {
    if (lookup !== 'ready' || busy || issueLocked || link) return;
    setBusy(true);
    setIssueFailure(null);
    try {
      const result = await client.issue({ ifMissing: true });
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

        {lookup === 'loading' ? (
          <p className="wizard__overlay-status" role="status">
            Loading OBS link…
          </p>
        ) : lookup === 'failed' ? (
          <div className="wizard__overlay-create">
            <p className="wizard__overlay-status" role="alert">
              Darve couldn’t load the OBS link.
            </p>
            <div className="obs-actions">
              <Button
                onClick={() => {
                  setLookup('loading');
                  setLookupAttempt((attempt) => attempt + 1);
                }}
              >
                Try again
              </Button>
            </div>
          </div>
        ) : link ? (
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
                  This create attempt is finished. Check OBS settings before creating another link.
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
