import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, Copy, MonitorPlay, RefreshCw, Settings2 } from 'lucide-react';
import { Button } from '@/design-system/button';
import { IconButton, IconLink } from '@/design-system/icon-button';
import { NavigationLink } from '@/design-system/navigation-link';
import { ReadyRow, type ReadyState } from '@/design-system/ready-row';
import { templateFamily } from '@/entities/overlay-template/index';
import {
  copyOverlayAccessLink,
  createOverlayOwner,
  type Preferences,
} from '@/services/overlay/index';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import './dashboard-overlay.css';

/** Width of the template card frame the preview renders into (same as the OBS settings stage). */
const CARD_WIDTH = 960;
const CARD_HEIGHT = 236;

function useOverlayState(session: CreatorSession, scope: CreatorSnapshot['scope']) {
  const [client] = useState(() => createOverlayOwner(session));
  const preferences = useQuery({
    queryKey: scope.key(['overlay-preferences']),
    queryFn: ({ signal }) => client.preferences(signal),
    retry: false,
    networkMode: 'always',
  });
  const selection = useQuery({
    queryKey: scope.key(['overlay-selection']),
    queryFn: ({ signal }) => client.currentSelection(signal),
    retry: false,
    networkMode: 'always',
  });
  // Keep the last answer on screen while re-checking, so a refresh doesn't blank the card.
  const template = !preferences.isError ? preferences.data?.template : undefined;
  const selected = !selection.isError ? selection.data : undefined;
  return { client, preferences, selection, template, selected };
}

function templateName(template: Preferences['template']) {
  return templateFamily(template.templateId)?.family.label ?? template.templateId;
}

/** Checklist row: is an overlay display set up with a usable template? */
export function OverlayReadiness({
  session,
  scope,
  onState,
}: {
  session: CreatorSession;
  scope: CreatorSnapshot['scope'];
  onState: (state: ReadyState) => void;
}) {
  const { preferences, selection, template, selected } = useOverlayState(session, scope);
  const state: ReadyState =
    preferences.isPending || selection.isPending
      ? 'checking'
      : preferences.isError || selection.isError
        ? 'unknown'
        : template?.available && selected
          ? 'ready'
          : 'todo';
  useEffect(() => onState(state), [state, onState]);
  return (
    <ReadyRow
      icon={MonitorPlay}
      title="OBS overlay"
      state={state}
      detail={
        state === 'checking'
          ? 'Checking your overlay…'
          : state === 'unknown'
            ? 'Status unavailable right now'
            : state === 'ready'
              ? `${templateName(template!)} template set`
              : !selected
                ? 'Add Darve to OBS'
                : 'Pick an available template'
      }
      action={{ to: '/obs', label: state === 'unknown' ? 'Check' : 'Set up' }}
    />
  );
}

/** Scales the fixed-size template card down to the preview box width. */
function PreviewStage({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.3);
  useLayoutEffect(() => {
    const node = box.current;
    if (!node) return;
    const fit = () => {
      const width = node.clientWidth;
      if (width > 0) setScale((width * 0.84) / CARD_WIDTH);
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return (
    <div className="dash-overlay__stage" ref={box}>
      <span className="dash-overlay__stream" aria-hidden="true">
        Your stream
      </span>
      <div
        className="dash-overlay__frame"
        aria-hidden="true"
        inert
        style={{ width: CARD_WIDTH, height: CARD_HEIGHT, transform: `scale(${scale})` }}
      >
        {children}
      </div>
    </div>
  );
}

/**
 * The overlay at a glance: a sample of the chosen template, what this display shows now, and
 * the two things a streamer needs before going live (the OBS link and the setup page).
 */
export function DashboardOverlay({
  session,
  scope,
  preview,
}: {
  session: CreatorSession;
  scope: CreatorSnapshot['scope'];
  /** Renders a sample of the template; supplied by the route so this feature stays independent. */
  preview?: (template: Preferences['template']) => ReactNode;
}) {
  const { client, preferences, selection, template, selected } = useOverlayState(session, scope);
  const [copy, setCopy] = useState<'idle' | 'busy' | 'copied' | 'missing' | 'failed'>('idle');
  const sample = template && preview ? preview(template) : null;

  const copyLink = async () => {
    setCopy('busy');
    try {
      const link = await client.currentLink();
      if (!link) return setCopy('missing');
      setCopy((await copyOverlayAccessLink(link.presentationUrl)) ? 'copied' : 'failed');
    } catch {
      setCopy('failed');
    }
  };
  useEffect(() => {
    if (copy !== 'copied') return;
    const timer = window.setTimeout(() => setCopy('idle'), 2500);
    return () => window.clearTimeout(timer);
  }, [copy]);

  return (
    <section className="ds-panel dash-overlay" aria-labelledby="dash-overlay-title">
      <header className="dash-overlay__head">
        <h2 id="dash-overlay-title">Stream overlay</h2>
        <span className="dash-overlay__tools">
          <IconButton
            label="Check OBS settings"
            busy={preferences.isFetching || selection.isFetching}
            onClick={() => {
              void preferences.refetch();
              void selection.refetch();
            }}
          >
            <RefreshCw size={15} aria-hidden="true" />
          </IconButton>
          <IconLink label="Open OBS setup" href="/obs">
            <Settings2 size={15} aria-hidden="true" />
          </IconLink>
        </span>
      </header>
      {sample ? (
        <PreviewStage>{sample}</PreviewStage>
      ) : (
        <div className="dash-overlay__stage dash-overlay__stage--empty">
          <MonitorPlay size={22} aria-hidden="true" />
          <span>{preferences.isPending ? 'Loading your overlay…' : 'No overlay preview yet'}</span>
        </div>
      )}
      <dl className="dash-overlay__facts" aria-live="polite">
        <div>
          <dt>Template</dt>
          <dd>
            {preferences.isPending
              ? 'Checking…'
              : template
                ? templateName(template) + (template.available ? '' : ' (unavailable)')
                : 'Unavailable'}
          </dd>
        </div>
        <div>
          <dt>Showing</dt>
          <dd>
            {selection.isPending ? (
              'Checking…'
            ) : selection.isError ? (
              'Unavailable'
            ) : !selected ? (
              'Not set up yet'
            ) : selected.challengeId ? (
              <NavigationLink to={'/challenges/' + selected.challengeId}>
                Open displayed challenge
              </NavigationLink>
            ) : selected.roundId ? (
              <NavigationLink to={'/collection/' + selected.roundId}>
                Open displayed round
              </NavigationLink>
            ) : (
              'Standby'
            )}
          </dd>
        </div>
      </dl>
      <Button
        tone="secondary"
        className="dash-overlay__copy"
        busy={copy === 'busy'}
        disabled={!selected}
        onClick={() => void copyLink()}
      >
        {copy === 'copied' ? (
          <Check size={15} aria-hidden="true" />
        ) : (
          <Copy size={15} aria-hidden="true" />
        )}
        {copy === 'copied' ? 'Copied' : 'Copy OBS link'}
      </Button>
      {copy === 'missing' || copy === 'failed' ? (
        <p className="dash-overlay__note" role="status">
          {copy === 'missing'
            ? 'No OBS link yet. Create one in OBS setup.'
            : 'The link couldn’t be copied. Open OBS setup to copy it there.'}
        </p>
      ) : null}
    </section>
  );
}
