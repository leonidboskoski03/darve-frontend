import { useRef, useState } from 'react';
import { BookOpen, Link2, RefreshCw } from 'lucide-react';
import { Button } from '@/design-system/button';
import { Dialog } from '@/design-system/dialog';
import {
  canRetryOverlayIssue,
  copyOverlayAccessLink,
  overlayMessage,
  type createOverlayOwner,
} from '@/services/overlay/index';

type Owner = ReturnType<typeof createOverlayOwner>;
type Grant = Awaited<ReturnType<Owner['issue']>>;

export function BrowserSource({
  client,
  signal,
  onIssued,
  disabled,
}: {
  client: Owner;
  signal: AbortSignal;
  onIssued: () => void;
  disabled: boolean;
}) {
  const [popup, setPopup] = useState<'url' | 'guide' | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const [confirmation, setConfirmation] = useState<'replace' | 'revoke' | null>(null);
  const [grant, setGrant] = useState<Grant | null>(null);
  const [previousGrantId, setPreviousGrantId] = useState<string | null>(null);
  const [showUrl, setShowUrl] = useState(false);
  const [busy, setBusy] = useState(false);
  const [issueFailure, setIssueFailure] = useState<{ error: unknown } | null>(null);
  const [problem, setProblem] = useState('');
  const [notice, setNotice] = useState('');
  const issueLocked = issueFailure !== null && !canRetryOverlayIssue(issueFailure.error);
  const blocked = busy || disabled;

  const run = async (command: () => Promise<void>) => {
    if (blocked) return;
    setBusy(true);
    setProblem('');
    setNotice('');
    try {
      await command();
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  };

  const revokePrevious = async (id: string) => {
    try {
      await client.revoke(id);
      if (signal.aborted) return;
      setPreviousGrantId(null);
      setNotice('Previous URL revoked. Paste the new URL into OBS / Streamlabs.');
    } catch {
      if (!signal.aborted)
        setProblem('Darve couldn’t confirm revocation. The previous URL may still work.');
    }
  };

  const issue = () =>
    run(async () => {
      setIssueFailure(null);
      try {
        const next = await client.issue();
        if (signal.aborted) return;
        setGrant(next);
        setShowUrl(false);
        setConfirmation(null);
        onIssued();
      } catch (error) {
        if (!signal.aborted) setIssueFailure({ error });
        return;
      }
      if (grant) {
        setPreviousGrantId(grant.id);
        await revokePrevious(grant.id);
      } else {
        setNotice('Overlay URL created. Copy it into OBS / Streamlabs.');
      }
    });

  const revoke = (current: Grant) =>
    run(async () => {
      try {
        await client.revoke(current.id);
        if (signal.aborted) return;
        setGrant(null);
        setShowUrl(false);
        setConfirmation(null);
        setNotice('Overlay URL revoked.');
      } catch (error) {
        if (!signal.aborted) setProblem(overlayMessage(error));
      }
    });

  const dismiss = () => {
    if (busy) return;
    setPopup(null);
    setConfirmation(null);
    setShowUrl(false);
    setNotice('');
    const previousTrigger = trigger.current;
    requestAnimationFrame(() => previousTrigger?.focus());
  };

  const title = popup === 'guide' ? 'OBS / Streamlabs step-by-step' : 'Overlay URL';
  const description =
    popup === 'guide'
      ? 'Follow these steps to add Darve to your stream.'
      : 'Use the original private URL in OBS. Anyone with it can show your overlay.';

  return (
    <section className="obs-panel__block" aria-labelledby="obs-link-title">
      <div className="obs-panel__head">
        <h2 id="obs-link-title">Browser Source</h2>
        <p>Private URL for OBS / Streamlabs</p>
      </div>
      <div className="obs-browser-actions">
        <Button
          aria-haspopup="dialog"
          onClick={(event) => {
            trigger.current = event.currentTarget;
            setPopup('url');
          }}
        >
          <Link2 size={16} aria-hidden="true" />
          {grant ? 'Manage overlay URL' : 'Overlay URL'}
        </Button>
        <Button
          tone="secondary"
          aria-haspopup="dialog"
          onClick={(event) => {
            trigger.current = event.currentTarget;
            setPopup('guide');
          }}
        >
          <BookOpen size={16} aria-hidden="true" />
          Setup guide
        </Button>
      </div>
      {previousGrantId && popup !== 'url' && (
        <p role="status">Open Manage overlay URL to finish revoking the previous URL.</p>
      )}
      {popup && (
        <Dialog open title={title} description={description} onDismiss={dismiss}>
          {popup === 'guide' ? (
            <ol className="obs-steps">
              <li>Open OBS Studio or Streamlabs Desktop.</li>
              <li>Add a new Browser Source.</li>
              <li>Copy your private overlay URL and paste it into the URL field.</li>
              <li>
                Set dimensions to <strong>1920 × 1080</strong> or 1280 × 720.
              </li>
              <li>Enable “Refresh browser when scene becomes active”.</li>
            </ol>
          ) : (
            <div className="obs-link-dialog">
              {confirmation && grant ? (
                <>
                  <p>
                    {confirmation === 'replace'
                      ? 'Darve will create a new URL and revoke this one. Update OBS with the new URL to resume the overlay.'
                      : 'This URL will stop working in every browser source that uses it.'}
                  </p>
                  <div className="obs-browser-actions">
                    <Button tone="secondary" disabled={busy} onClick={() => setConfirmation(null)}>
                      Back
                    </Button>
                    {confirmation === 'replace' ? (
                      <Button
                        busy={busy}
                        disabled={blocked || issueLocked}
                        onClick={() => void issue()}
                      >
                        Replace URL
                      </Button>
                    ) : (
                      <Button
                        tone="danger"
                        busy={busy}
                        disabled={blocked}
                        onClick={() => void revoke(grant)}
                      >
                        Revoke URL
                      </Button>
                    )}
                  </div>
                </>
              ) : grant ? (
                <>
                  <label className="ds-field">
                    <span className="ds-field__label">Private browser-source URL</span>
                    <input
                      className="ds-input"
                      type={showUrl ? 'text' : 'password'}
                      autoComplete="off"
                      readOnly
                      value={grant.presentationUrl}
                      onFocus={(event) => event.currentTarget.select()}
                    />
                  </label>
                  <div className="obs-browser-actions">
                    <Button
                      onClick={() => {
                        setNotice('');
                        void copyOverlayAccessLink(grant.presentationUrl).then((copied) => {
                          if (!signal.aborted)
                            setNotice(
                              copied
                                ? 'Private OBS link copied. Paste it into the Browser Source URL field.'
                                : 'Clipboard access is unavailable. Show the private link and copy it manually.',
                            );
                        });
                      }}
                    >
                      Copy private OBS link
                    </Button>
                    <Button
                      tone="quiet"
                      aria-pressed={showUrl}
                      onClick={() => setShowUrl(!showUrl)}
                    >
                      {showUrl ? 'Hide private link' : 'Show private link'}
                    </Button>
                  </div>
                  <div className="obs-browser-actions obs-link-dialog__management">
                    <Button
                      tone="secondary"
                      disabled={blocked || issueLocked || Boolean(previousGrantId)}
                      onClick={() => {
                        setNotice('');
                        setConfirmation('replace');
                      }}
                    >
                      <RefreshCw size={16} aria-hidden="true" /> Replace URL
                    </Button>
                    <Button
                      tone="danger"
                      disabled={blocked || Boolean(previousGrantId)}
                      onClick={() => {
                        setNotice('');
                        setConfirmation('revoke');
                      }}
                    >
                      Revoke URL
                    </Button>
                  </div>
                </>
              ) : (
                <>
                  <p>
                    Copy the URL after creating it. This page can only manage URLs issued during the
                    current visit.
                  </p>
                  <div className="obs-browser-actions">
                    <Button
                      busy={busy}
                      disabled={blocked || issueLocked}
                      onClick={() => void issue()}
                    >
                      {issueFailure && !issueLocked
                        ? 'Try creating the OBS link again'
                        : 'Create overlay URL'}
                    </Button>
                  </div>
                </>
              )}
              {previousGrantId && (
                <div className="obs-browser-actions">
                  <Button
                    tone="danger"
                    busy={busy}
                    disabled={blocked}
                    onClick={() => void run(() => revokePrevious(previousGrantId))}
                  >
                    Retry revoking previous URL
                  </Button>
                </div>
              )}
              {issueFailure && (
                <p role="alert">
                  {issueLocked
                    ? 'Darve couldn’t confirm whether a new URL was created. Reload this page before requesting another URL.'
                    : overlayMessage(issueFailure.error, 'issue')}
                </p>
              )}
              {problem && <p role="alert">{problem}</p>}
              <p role="status" className="obs-link-dialog__notice">
                {notice}
              </p>
            </div>
          )}
        </Dialog>
      )}
    </section>
  );
}
