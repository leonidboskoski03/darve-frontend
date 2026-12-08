import { useCallback, useId, useRef, useState } from 'react';
import { Check, Copy, Eye, EyeOff, RefreshCw, Settings } from 'lucide-react';
import { Button } from '@/design-system/button';
import { Dialog } from '@/design-system/dialog';
import { Tooltip } from '@/design-system/tooltip';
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
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const linkInputId = useId();
  const confirmationId = useId();
  const replaceTrigger = useRef<HTMLButtonElement>(null);
  const focusCancel = useCallback((node: HTMLButtonElement | null) => {
    node?.focus();
  }, []);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'unavailable'>('idle');
  const copyAttempt = useRef(0);
  const [confirmReplacement, setConfirmReplacement] = useState(false);
  const [grant, setGrant] = useState<Grant | null>(null);
  const [previousGrantId, setPreviousGrantId] = useState<string | null>(null);
  const [showUrl, setShowUrl] = useState(false);
  const [busy, setBusy] = useState(false);
  const [issueFailure, setIssueFailure] = useState<{ error: unknown } | null>(null);
  const [problem, setProblem] = useState('');
  const [previousRevoked, setPreviousRevoked] = useState(false);
  const issueLocked = issueFailure !== null && !canRetryOverlayIssue(issueFailure.error);
  const blocked = busy || disabled;

  const run = async (command: () => Promise<void>) => {
    if (blocked) return;
    setBusy(true);
    setProblem('');
    setPreviousRevoked(false);
    try {
      await command();
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  };

  const revokePrevious = async (id: string) => {
    try {
      await client.revoke(id);
      return !signal.aborted;
    } catch {
      if (!signal.aborted)
        setProblem('Darve couldn’t confirm revocation. The previous URL may still work.');
      return false;
    }
  };

  const resetCopy = () => {
    copyAttempt.current += 1;
    setCopyState('idle');
  };

  const copy = async (value: string) => {
    const attempt = ++copyAttempt.current;
    const copied = await copyOverlayAccessLink(value);
    if (!signal.aborted && attempt === copyAttempt.current)
      setCopyState(copied ? 'copied' : 'unavailable');
  };

  const issue = () =>
    run(async () => {
      setIssueFailure(null);
      let next: Grant;
      try {
        next = await client.issue();
      } catch (error) {
        if (!signal.aborted) setIssueFailure({ error });
        return;
      }
      if (signal.aborted) return;

      const revoked = grant ? await revokePrevious(grant.id) : false;
      if (signal.aborted) return;
      resetCopy();
      setGrant(next);
      setShowUrl(false);
      setConfirmReplacement(false);
      setPreviousGrantId(grant && !revoked ? grant.id : null);
      setPreviousRevoked(revoked);
      onIssued();
    });

  const dismiss = () => {
    if (busy) return;
    resetCopy();
    setOpen(false);
    setConfirmReplacement(false);
    setShowUrl(false);
    setPreviousRevoked(false);
    const previousTrigger = trigger.current;
    requestAnimationFrame(() => previousTrigger?.focus());
  };

  return (
    <div className="obs-browser-source">
      <Tooltip label="OBS link settings">
        <Button
          aria-label="OBS link settings"
          aria-haspopup="dialog"
          tone="secondary"
          className="obs-link-icon"
          disabled={blocked}
          onClick={(event) => {
            trigger.current = event.currentTarget;
            setOpen(true);
            if (!grant && !issueFailure) void issue();
          }}
        >
          <Settings size={18} aria-hidden="true" />
        </Button>
      </Tooltip>
      {previousGrantId && !open && (
        <p role="status" className="sr-only">
          Open OBS link settings to finish revoking the previous URL.
        </p>
      )}
      {open && (
        <Dialog open title="Overlay URL" className="obs-url-dialog" onDismiss={dismiss}>
          <div className="obs-link-dialog">
            {grant ? (
              <>
                <div className="obs-link-field">
                  <label className="ds-field__label" htmlFor={linkInputId}>
                    OBS link
                  </label>
                  <div className="obs-link-value">
                    <input
                      id={linkInputId}
                      className="ds-input"
                      type={showUrl ? 'text' : 'password'}
                      autoComplete="off"
                      readOnly
                      value={grant.presentationUrl}
                      onFocus={(event) => event.currentTarget.select()}
                    />
                    <Tooltip label={showUrl ? 'Hide private URL' : 'Show private URL'}>
                      <Button
                        tone="secondary"
                        className="obs-link-icon"
                        aria-label={showUrl ? 'Hide private link' : 'Show private link'}
                        aria-pressed={showUrl}
                        onClick={() => setShowUrl(!showUrl)}
                      >
                        {showUrl ? (
                          <EyeOff size={18} aria-hidden="true" />
                        ) : (
                          <Eye size={18} aria-hidden="true" />
                        )}
                      </Button>
                    </Tooltip>
                    <Tooltip label="Get a new link and disable this one.">
                      <Button
                        tone="secondary"
                        className="obs-link-icon obs-replace-link"
                        data-replaced={previousRevoked || undefined}
                        ref={replaceTrigger}
                        aria-label="Replace URL"
                        aria-expanded={confirmReplacement}
                        aria-controls={confirmReplacement ? confirmationId : undefined}
                        aria-disabled={blocked || issueLocked || Boolean(previousGrantId)}
                        onClick={() => {
                          if (blocked || issueLocked || previousGrantId) return;
                          setPreviousRevoked(false);
                          setConfirmReplacement(true);
                        }}
                      >
                        <RefreshCw
                          size={18}
                          aria-hidden="true"
                          className="obs-replace-link__arrows"
                        />
                        {previousRevoked && (
                          <Check size={18} aria-hidden="true" className="obs-replace-link__check" />
                        )}
                      </Button>
                    </Tooltip>
                  </div>
                </div>
                <div className="obs-browser-actions obs-link-tools">
                  <Button
                    className="obs-copy-link"
                    aria-disabled={busy}
                    onClick={() => {
                      if (!busy) void copy(grant.presentationUrl);
                    }}
                  >
                    <span aria-live="polite">{copyState === 'copied' ? 'Copied' : 'Copy'}</span>
                    {copyState === 'copied' ? (
                      <Check size={16} aria-hidden="true" />
                    ) : (
                      <Copy size={16} aria-hidden="true" />
                    )}
                  </Button>
                  {confirmReplacement && (
                    <section
                      className="obs-replacement-confirm"
                      aria-labelledby={confirmationId + '-title'}
                      id={confirmationId}
                    >
                      <h3 id={confirmationId + '-title'}>Replace link?</h3>
                      <p>The old link will stop working.</p>

                      <div className="obs-browser-actions">
                        <Button
                          aria-busy={busy}
                          aria-disabled={blocked || issueLocked}
                          onClick={() => {
                            if (!issueLocked) void issue();
                          }}
                        >
                          Yes
                        </Button>
                        <Button
                          ref={focusCancel}
                          tone="secondary"
                          disabled={busy}
                          onClick={() => {
                            setConfirmReplacement(false);
                            replaceTrigger.current?.focus();
                          }}
                        >
                          No
                        </Button>
                      </div>
                    </section>
                  )}
                </div>
                {copyState === 'unavailable' && (
                  <p role="status">
                    Clipboard access is unavailable. Show the private link and copy it manually.
                  </p>
                )}
              </>
            ) : (
              <>
                {busy ? (
                  <p role="status">Creating OBS link…</p>
                ) : (
                  <div className="obs-browser-actions">
                    <Button disabled={blocked || issueLocked} onClick={() => void issue()}>
                      {issueFailure && !issueLocked ? 'Retry getting OBS link' : 'Create link'}
                    </Button>
                  </div>
                )}
              </>
            )}
            {previousGrantId && (
              <div className="obs-browser-actions">
                <Button
                  tone="danger"
                  busy={busy}
                  disabled={blocked}
                  onClick={() =>
                    void run(async () => {
                      if (await revokePrevious(previousGrantId)) {
                        setPreviousGrantId(null);
                        setPreviousRevoked(true);
                      }
                    })
                  }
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
            <span role="status" className="sr-only">
              {previousRevoked ? 'Previous URL revoked.' : ''}
            </span>
          </div>
        </Dialog>
      )}
    </div>
  );
}
