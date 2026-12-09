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
  const [showUrl, setShowUrl] = useState(false);
  const [busy, setBusy] = useState(false);
  const [issueFailure, setIssueFailure] = useState<{ error: unknown } | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [previousRevoked, setPreviousRevoked] = useState(false);
  const issueLocked = issueFailure !== null && !canRetryOverlayIssue(issueFailure.error);
  const blocked = busy || disabled;

  const run = async (command: () => Promise<void>) => {
    if (blocked) return;
    setBusy(true);
    setPreviousRevoked(false);
    try {
      await command();
    } finally {
      if (!signal.aborted) setBusy(false);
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

  const load = () =>
    run(async () => {
      setLoadFailed(false);
      try {
        const current = await client.currentLink();
        if (signal.aborted) return;
        const next = current ?? (await client.issue({ ifMissing: true }));
        if (signal.aborted) return;
        setGrant(next);
        if (!current) onIssued();
      } catch {
        if (!signal.aborted) setLoadFailed(true);
      }
    });

  const replace = () =>
    run(async () => {
      setIssueFailure(null);
      try {
        const next = await client.issue();
        if (signal.aborted) return;
        resetCopy();
        setGrant(next);
        setShowUrl(false);
        setConfirmReplacement(false);
        setPreviousRevoked(true);
        replaceTrigger.current?.focus();
        onIssued();
      } catch (error) {
        if (!signal.aborted) setIssueFailure({ error });
      }
    });

  const dismiss = () => {
    if (busy) return;
    resetCopy();
    setOpen(false);
    setGrant(null);
    setIssueFailure(null);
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
            void load();
          }}
        >
          <Settings size={18} aria-hidden="true" />
        </Button>
      </Tooltip>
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
                        aria-disabled={blocked || issueLocked}
                        onClick={() => {
                          if (blocked || issueLocked) return;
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
                            if (!issueLocked) void replace();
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
                {busy && <p role="status">Loading OBS link…</p>}
                {loadFailed && (
                  <>
                    <p role="alert">Darve couldn’t load the OBS link.</p>
                    <div className="obs-browser-actions">
                      <Button disabled={blocked} onClick={() => void load()}>
                        Try again
                      </Button>
                    </div>
                  </>
                )}
              </>
            )}
            {issueFailure && (
              <p role="alert">
                {issueLocked
                  ? 'Darve couldn’t confirm whether a new URL was created. Close and reopen these settings to check the current link.'
                  : overlayMessage(issueFailure.error, 'issue')}
              </p>
            )}
            <span role="status" className="sr-only">
              {previousRevoked ? 'Previous URL revoked.' : ''}
            </span>
          </div>
        </Dialog>
      )}
    </div>
  );
}
