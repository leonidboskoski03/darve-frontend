import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { useQuery } from '@tanstack/react-query';
import { ActionLink } from '@/design-system/action-link';
import { Button } from '@/design-system/button';
import { catalogueTemplate } from '@/entities/overlay-template/index';
import {
  canRetryOverlayIssue,
  createOverlayOwner,
  copyOverlayAccessLink,
  overlayMessage,
  type Preferences,
} from '@/services/overlay/index';
import { OverlayParamsSchema, OverlayPreferencesV2InputSchema } from '@/services/contracts/index';
import { createTemplateClient, createTemplateSelectionClient } from '@/services/templates/index';
import type { CreatorSession } from '@/services/creator-session/index';
import {
  colourForTemplate,
  familyForTemplate,
  overlayStyleFamilies,
  type OverlayStyleFamily,
} from './styles-catalog';
import './settings.css';

const STAGE_CARD_WIDTH = 960;
const STAGE_CARD_HEIGHT = 236;
const SCALE_MIN = 0.8;
const SCALE_MAX = 1.5;
const OPACITY_MIN = 0.5;
const OPACITY_MAX = 1;
const MARGIN_X_MAX = 480;
const MARGIN_Y_MAX = 360;

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

function clampStyles(styles: Preferences['styles']): Preferences['styles'] {
  return {
    ...styles,
    scale: clamp(styles.scale, SCALE_MIN, SCALE_MAX),
    opacity: clamp(styles.opacity, OPACITY_MIN, OPACITY_MAX),
    marginX: clamp(styles.marginX, 0, MARGIN_X_MAX),
    marginY: clamp(styles.marginY, 0, MARGIN_Y_MAX),
  };
}

function familyIsOwned(family: OverlayStyleFamily, ownedIds: ReadonlySet<string> | null): boolean {
  if (!ownedIds) return family.owned;
  return family.colours.some((colour) => ownedIds.has(colour.templateId));
}

function stagePreviewUrl(templateId: string) {
  const query = new URLSearchParams({
    template: templateId,
    scene: 'funding',
    controls: '0',
    position: 'top_left',
    mx: '0',
    my: '0',
    // Dark stage kills white corner fringing when the card is scaled over transparent.
    stage: 'dark',
  });
  return `/tests/fixtures/showcase.html?${query.toString()}`;
}

function StreamStage({
  templateId,
  styles,
  disabled,
  onChange,
}: {
  templateId: string;
  styles: Preferences['styles'];
  disabled?: boolean;
  onChange: (next: Preferences['styles']) => void;
}) {
  const shellRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<null | {
    pointerId: number;
    startX: number;
    startY: number;
    startMarginX: number;
    startMarginY: number;
  }>(null);
  const [dragging, setDragging] = useState(false);
  const [fitScale, setFitScale] = useState(0.2);

  useLayoutEffect(() => {
    const shell = shellRef.current;
    if (!shell) return;
    const update = () => {
      const width = shell.clientWidth;
      // Fill the shell exactly — headroom left a visible empty band under the card.
      if (width > 0) setFitScale(width / STAGE_CARD_WIDTH);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(shell);
    return () => observer.disconnect();
  }, [templateId, styles.scale]);

  const x = `${(clamp(styles.marginX, 0, MARGIN_X_MAX) / 1920) * 100}%`;
  const y = `${(clamp(styles.marginY, 0, MARGIN_Y_MAX) / 1080) * 100}%`;
  const inset: CSSProperties = {
    top_left: { top: y, left: x, right: 'auto', bottom: 'auto', transformOrigin: 'top left' },
    top_right: { top: y, right: x, left: 'auto', bottom: 'auto', transformOrigin: 'top right' },
    bottom_left: {
      bottom: y,
      left: x,
      top: 'auto',
      right: 'auto',
      transformOrigin: 'bottom left',
    },
    bottom_right: {
      bottom: y,
      right: x,
      top: 'auto',
      left: 'auto',
      transformOrigin: 'bottom right',
    },
  }[styles.position];

  const endDrag = (event: ReactPointerEvent) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setDragging(false);
    try {
      (event.currentTarget as HTMLElement).releasePointerCapture(event.pointerId);
    } catch {
      /* already released */
    }
  };

  const onPointerMove = (event: ReactPointerEvent) => {
    const drag = dragRef.current;
    const field = fieldRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !field) return;
    const rect = field.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const dx = ((event.clientX - drag.startX) / rect.width) * 1920;
    const dy = ((event.clientY - drag.startY) / rect.height) * 1080;
    const signX = styles.position.endsWith('right') ? -1 : 1;
    const signY = styles.position.startsWith('bottom') ? -1 : 1;
    onChange(
      clampStyles({
        ...styles,
        marginX: drag.startMarginX + dx * signX,
        marginY: drag.startMarginY + dy * signY,
      }),
    );
  };

  const startDrag = (event: ReactPointerEvent) => {
    if (disabled || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startMarginX: styles.marginX,
      startMarginY: styles.marginY,
    };
    setDragging(true);
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  };

  return (
    <div className="obs-stage">
      <div className="obs-stage__canvas" aria-label="Stream preview 1920 by 1080">
        <p className="obs-stage__hint">Drag overlay to move · use Size for scale</p>
        <span className="obs-stage__res" aria-hidden="true">
          1920 × 1080
        </span>
        <div className="obs-stage__field" ref={fieldRef}>
          <div
            className={
              'obs-stage__card' +
              (disabled ? ' is-disabled' : '') +
              (dragging ? ' is-dragging' : '')
            }
            style={{
              top: inset.top,
              left: inset.left,
              right: inset.right,
              bottom: inset.bottom,
              opacity: styles.opacity,
            }}
            onPointerDown={startDrag}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          >
            <div
              className="obs-stage__scale"
              ref={shellRef}
              style={{
                transform: `scale(${styles.scale})`,
                transformOrigin: inset.transformOrigin,
              }}
            >
              <iframe
                className="obs-stage__frame"
                key={templateId}
                src={stagePreviewUrl(templateId)}
                title="Overlay placement preview"
                loading="lazy"
                tabIndex={-1}
                style={{
                  width: STAGE_CARD_WIDTH,
                  height: STAGE_CARD_HEIGHT,
                  left: 0,
                  top: 0,
                  transform: `scale(${fitScale})`,
                  transformOrigin: 'top left',
                }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function OverlaySettings({
  session,
  shopTemplate = null,
  onClearShopTemplate,
}: {
  session: CreatorSession;
  shopTemplate?: string | null;
  onClearShopTemplate?: () => void;
}) {
  const [client] = useState(() => createOverlayOwner(session));
  const templates = useMemo(() => createTemplateClient(session), [session]);
  const selector = useMemo(
    () =>
      createTemplateSelectionClient(session, (id, version) =>
        Boolean(catalogueTemplate(id, version)),
      ),
    [session],
  );
  const selectionState = useSyncExternalStore(selector.subscribe, selector.getSnapshot);
  const [link, setLink] = useState<string | null>(null),
    [showLink, setShowLink] = useState(false),
    [grantId, setGrantId] = useState('');
  const [busy, setBusy] = useState(false),
    [problem, setProblem] = useState<{
      action: 'other';
      error: unknown;
    } | null>(null),
    [notice, setNotice] = useState(''),
    [issueFinished, setIssueFinished] = useState(false),
    [issueFailure, setIssueFailure] = useState<{ error: unknown } | null>(null);
  const canRetryIssue = issueFailure !== null && canRetryOverlayIssue(issueFailure.error);
  const issueLocked = issueFinished || (issueFailure !== null && !canRetryIssue);
  const [issueReviewed, setIssueReviewed] = useState(false),
    [revokeReviewed, setRevokeReviewed] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const id = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(id);
  }, [copied]);
  const scope = session.getSnapshot().scope;
  const selection = useQuery(
    {
      queryKey: scope.key(['overlay-selection']),
      queryFn: ({ signal }) => client.currentSelection(signal),
      retry: false,
    },
    scope.queryClient,
  );
  const preferences = useQuery(
    {
      queryKey: scope.key(['overlay-preferences']),
      queryFn: ({ signal }) => client.preferences(signal),
      retry: false,
    },
    scope.queryClient,
  );
  const templateResources = useQuery({
    queryKey: templates.scope.key(['templates', 'resources']),
    queryFn: ({ signal }) => templates.resources(signal),
    retry: false,
  });
  const templateSelection = useQuery({
    queryKey: templates.scope.key(['templates', 'selection']),
    queryFn: ({ signal }) => selector.read(signal),
    retry: false,
  });
  const currentPreferences =
    preferences.isSuccess && !preferences.isFetching ? preferences.data : null;
  const run = async (command: () => Promise<void>, action: 'issue' | 'other' = 'other') => {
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
        else setProblem({ action: 'other', error });
      }
    } finally {
      if (!scope.signal.aborted) setBusy(false);
    }
  };
  const activeTemplateId =
    templateSelection.data?.data.templateId ??
    currentPreferences?.template.templateId ??
    'darve_compact';

  useEffect(() => {
    if (selectionState.phase !== 'review' || !selectionState.attempt) return;
    void selector.select(true).then(() => {
      void preferences.refetch();
      void templateSelection.refetch();
    });
  }, [selectionState.phase, selectionState.attempt, selector, preferences, templateSelection]);

  useEffect(() => {
    if (!shopTemplate || !templateResources.data || !templateSelection.data) return;
    const owned = templateResources.data.entitlements.data.templates.some(
      (item) => item.id === shopTemplate && item.owned,
    );
    if (!owned || templateSelection.data.data.templateId === shopTemplate) {
      onClearShopTemplate?.();
      return;
    }
    try {
      selector.prepare(templateResources.data, templateSelection.data, shopTemplate);
    } catch {
      /* unsupported / already selected */
    }
    onClearShopTemplate?.();
  }, [shopTemplate, templateResources.data, templateSelection.data, selector, onClearShopTemplate]);

  return (
    <div className="obs-settings">
      <aside className="obs-mobile-banner" role="note">
        Overlay setup works best on desktop — you&apos;ll paste this URL into OBS.
      </aside>
      <header className="obs-intro">
        <p>Place the overlay, pick a colour, then paste the Browser Source URL into OBS.</p>
      </header>

      <section className="obs-panel" aria-labelledby="obs-look-title">
        <div className="obs-panel__head">
          <h2 id="obs-look-title">Design &amp; position</h2>
        </div>
        {preferences.isFetching && <p role="status">Loading…</p>}
        {preferences.isError && <p role="alert">Couldn’t load overlay settings.</p>}
        {currentPreferences && (
          <StyleForm
            key={`${currentPreferences.version}:${activeTemplateId}`}
            value={currentPreferences}
            activeTemplateId={activeTemplateId}
            ownedTemplateIds={
              templateResources.data
                ? new Set(
                    templateResources.data.entitlements.data.templates
                      .filter((item) => item.owned)
                      .map((item) => item.id),
                  )
                : null
            }
            colourBusy={
              busy ||
              templateResources.isFetching ||
              templateSelection.isFetching ||
              selectionState.phase === 'sending'
            }
            onPickColour={(templateId) => {
              const resources = templateResources.data;
              const value = templateSelection.data;
              if (!resources || !value || value.data.templateId === templateId) return;
              try {
                selector.prepare(resources, value, templateId);
              } catch {
                /* unsupported / already selected */
              }
            }}
            busy={busy}
            save={(value) =>
              void run(async () => {
                await client.save(value);
                await preferences.refetch();
                setNotice('Saved');
              })
            }
          />
        )}

        <div className="obs-panel__block" aria-labelledby="obs-link-title">
          <div className="obs-panel__head">
            <h2 id="obs-link-title">Browser Source</h2>
            <p>Private URL for OBS / Streamlabs</p>
          </div>

          {!link && (
            <>
              <label className={'obs-confirm' + (issueReviewed ? ' is-on' : '')}>
                <input
                  type="checkbox"
                  checked={issueReviewed}
                  disabled={busy || issueLocked}
                  onChange={(e) => setIssueReviewed(e.target.checked)}
                />
                <span className="obs-confirm__box" aria-hidden="true" />
                <span className="obs-confirm__copy">
                  <span className="obs-confirm__title">Keep this link private</span>
                  <span className="obs-confirm__hint">
                    Only paste it into your own OBS / Streamlabs Browser Source
                  </span>
                </span>
              </label>
              {issueFailure && <p role="alert">{overlayMessage(issueFailure.error, 'issue')}</p>}
              <div className="obs-actions">
                <Button
                  disabled={!issueReviewed || issueLocked || busy}
                  aria-busy={busy}
                  onClick={() =>
                    void run(async () => {
                      const result = await client.issue();
                      if (scope.signal.aborted) return;
                      setLink(result.presentationUrl);
                      setShowLink(true);
                      setGrantId(result.id);
                      setIssueFinished(true);
                      setNotice('');
                      await selection.refetch();
                    }, 'issue')
                  }
                >
                  {canRetryIssue ? 'Try again' : 'Create overlay URL'}
                </Button>
                {!issueReviewed && !issueLocked ? (
                  <p className="obs-actions__hint" id="obs-issue-hint">
                    Check “Keep this link private” to enable Create overlay URL.
                  </p>
                ) : issueLocked && !canRetryIssue ? (
                  <p className="obs-actions__hint" role="status">
                    This create attempt is finished. Refresh the page if you need a new link.
                  </p>
                ) : null}
              </div>
            </>
          )}

          {link && (
            <>
              <div className="obs-folds">
                <details className="obs-fold" open>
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
                    <label className="obs-url-field">
                      <span>Darve overlay (paste as a Browser Source)</span>
                      <span className="obs-url-field__row">
                        <input
                          aria-label="Private browser-source URL"
                          type={showLink ? 'text' : 'password'}
                          readOnly
                          value={link}
                          onFocus={(e) => e.target.select()}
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
                                setNotice('Couldn’t copy — select the URL and copy it.');
                              }
                            })
                          }
                        >
                          {copied ? 'Copied' : 'Copy'}
                        </Button>
                      </span>
                    </label>
                    <button
                      type="button"
                      className="obs-url-toggle"
                      aria-pressed={showLink}
                      onClick={() => setShowLink((value) => !value)}
                    >
                      {showLink ? 'Hide URL' : 'Show URL'}
                    </button>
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

              <div className="obs-turnoff">
                {!revokeReviewed ? (
                  <button
                    type="button"
                    className="obs-turnoff__quiet"
                    disabled={busy || !OverlayParamsSchema.safeParse({ id: grantId }).success}
                    onClick={() => setRevokeReviewed(true)}
                  >
                    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                      <path
                        fill="currentColor"
                        d="M12 3a1 1 0 0 1 1 1v8a1 1 0 1 1-2 0V4a1 1 0 0 1 1-1zm5.66 3.34a1 1 0 0 1 1.41 1.42 8 8 0 1 1-14.14 0 1 1 0 1 1 1.41-1.42 6 6 0 1 0 11.32 0z"
                      />
                    </svg>
                    Turn off link
                  </button>
                ) : (
                  <div className="obs-turnoff__confirm">
                    <span>Stop OBS from reading Darve?</span>
                    <button
                      type="button"
                      className="obs-turnoff__quiet obs-turnoff__quiet--danger"
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          setLink(null);
                          setIssueFinished(false);
                          setIssueReviewed(false);
                          await client.revoke(grantId);
                          setNotice('');
                          setRevokeReviewed(false);
                          setGrantId('');
                        })
                      }
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      className="obs-turnoff__quiet"
                      disabled={busy}
                      onClick={() => setRevokeReviewed(false)}
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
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

function StyleForm({
  value,
  activeTemplateId,
  ownedTemplateIds,
  colourBusy,
  onPickColour,
  busy,
  save,
}: {
  value: Preferences;
  activeTemplateId: string;
  ownedTemplateIds: ReadonlySet<string> | null;
  colourBusy: boolean;
  onPickColour: (templateId: string) => void;
  busy: boolean;
  save: (value: unknown) => void;
}) {
  const streamDelaySeconds = value.streamDelaySeconds ?? 0;
  const [styles, setStyles] = useState(() => clampStyles(value.styles));
  const [reviewed, setReviewed] = useState(false);
  const [previewId, setPreviewId] = useState(activeTemplateId);
  const [familyId, setFamilyId] = useState(() => {
    const nextFamily = familyForTemplate(activeTemplateId);
    if (familyIsOwned(nextFamily, ownedTemplateIds)) return nextFamily.id;
    return (
      overlayStyleFamilies.find((family) => familyIsOwned(family, ownedTemplateIds)) ??
      overlayStyleFamilies[0]!
    ).id;
  });
  const [styleMenuOpen, setStyleMenuOpen] = useState(false);
  const styleMenuRef = useRef<HTMLDivElement>(null);

  const updateStyles = (next: Preferences['styles']) => {
    setReviewed(false);
    setStyles(clampStyles(next));
  };

  const ownedFamilies = overlayStyleFamilies.filter((family) =>
    familyIsOwned(family, ownedTemplateIds),
  );
  const activeFamily =
    ownedFamilies.find((family) => family.id === familyId) ??
    ownedFamilies[0] ??
    overlayStyleFamilies[0]!;
  const activeColour = colourForTemplate(activeFamily, previewId);

  useEffect(() => {
    if (!styleMenuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!styleMenuRef.current?.contains(event.target as Node)) setStyleMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setStyleMenuOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [styleMenuOpen]);

  const pickTemplate = (templateId: string) => {
    setPreviewId(templateId);
    setReviewed(false);
    onPickColour(templateId);
  };

  return (
    <div className="obs-look">
      <div className="obs-look__layout">
        <div className="obs-controls">
          <div className="obs-templates">
            <div className="obs-style-block" ref={styleMenuRef}>
              <span className="obs-templates__label" id="obs-style-label">
                Style
              </span>
              <div className="obs-style-row">
                <button
                  type="button"
                  className={'obs-style-trigger' + (styleMenuOpen ? ' is-open' : '')}
                  aria-labelledby="obs-style-label"
                  aria-haspopup="listbox"
                  aria-expanded={styleMenuOpen}
                  disabled={colourBusy}
                  onClick={() => setStyleMenuOpen((open) => !open)}
                >
                  <span className="obs-style-trigger__name">{activeFamily.name}</span>
                  <svg
                    className="obs-style-trigger__chevron"
                    viewBox="0 0 12 8"
                    width="12"
                    height="8"
                    aria-hidden="true"
                  >
                    <path fill="currentColor" d="M1.1 1.4 6 6.3l4.9-4.9" />
                  </svg>
                </button>
                <ActionLink href="/shop" className="obs-shop-link" aria-label="Open Shop">
                  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                    <path
                      fill="currentColor"
                      d="M6 7V6a6 6 0 1 1 12 0v1h2.2c.5 0 .9.4.8.9l-1.5 12A1 1 0 0 1 18.5 21h-13a1 1 0 0 1-1-.9L3 7.9c0-.5.3-.9.8-.9H6zm2 0h8V6a4 4 0 1 0-8 0v1z"
                    />
                  </svg>
                  Shop
                </ActionLink>
              </div>
              {styleMenuOpen && (
                <ul className="obs-style-list" role="listbox" aria-labelledby="obs-style-label">
                  {overlayStyleFamilies.map((family) => {
                    const familyOwned = familyIsOwned(family, ownedTemplateIds);
                    const selected = family.id === activeFamily.id;
                    return (
                      <li key={family.id} role="presentation">
                        <button
                          type="button"
                          role="option"
                          className={
                            'obs-style-option' +
                            (selected ? ' is-selected' : '') +
                            (familyOwned ? '' : ' is-locked')
                          }
                          aria-selected={selected}
                          disabled={!familyOwned || colourBusy}
                          onClick={() => {
                            if (!familyOwned) return;
                            setFamilyId(family.id);
                            setStyleMenuOpen(false);
                            const colour =
                              family.colours.find((item) => item.id === activeColour.id) ??
                              family.colours[0]!;
                            pickTemplate(colour.templateId);
                          }}
                        >
                          <span className="obs-style-option__name">{family.name}</span>
                          {familyOwned ? (
                            selected && <span className="obs-style-option__mark">Active</span>
                          ) : (
                            <span className="obs-style-option__lock">Locked</span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <p className="obs-templates__label">Colour</p>
            <div className="obs-swatches" role="group" aria-label="Colour">
              {activeFamily.colours.map((colour) => (
                <button
                  key={colour.id}
                  type="button"
                  className={'obs-swatch' + (activeColour.id === colour.id ? ' is-active' : '')}
                  aria-label={colour.label}
                  aria-pressed={activeColour.id === colour.id}
                  title={colour.label}
                  disabled={colourBusy}
                  style={{ '--swatch': colour.swatch } as CSSProperties}
                  onClick={() => pickTemplate(colour.templateId)}
                />
              ))}
            </div>
            <p className="obs-variant-name">
              {activeFamily.name} · {activeColour.label}
            </p>
          </div>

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
                  min={SCALE_MIN}
                  max={SCALE_MAX}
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
                  min={OPACITY_MIN}
                  max={OPACITY_MAX}
                  step={0.05}
                  disabled={busy}
                  value={styles.opacity}
                  onChange={(e) => updateStyles({ ...styles, opacity: e.target.valueAsNumber })}
                />
              </label>
            </div>

            <div className="obs-save">
              <label className={'obs-confirm' + (reviewed ? ' is-on' : '')}>
                <input
                  type="checkbox"
                  checked={reviewed}
                  disabled={busy}
                  onChange={(e) => setReviewed(e.target.checked)}
                />
                <span className="obs-confirm__box" aria-hidden="true" />
                <span className="obs-confirm__copy">
                  <span className="obs-confirm__title">Apply this look</span>
                  <span className="obs-confirm__hint">Saves size, place, and opacity for OBS</span>
                </span>
              </label>
              <div className="obs-actions obs-actions--save">
                <Button type="submit" disabled={busy || !reviewed}>
                  Save
                </Button>
                {!reviewed ? (
                  <p className="obs-actions__hint">Check “Apply this look” to enable Save.</p>
                ) : null}
              </div>
            </div>
          </form>
        </div>
        <StreamStage
          templateId={previewId}
          styles={styles}
          disabled={busy}
          onChange={updateStyles}
        />
      </div>
    </div>
  );
}
