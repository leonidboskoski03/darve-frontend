import { useId, useState, type CSSProperties, type ComponentType, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { PageIntro } from '@/design-system/page-intro';
import { Button } from '@/design-system/button';
import { createOverlayOwner, overlayMessage, type Preferences } from '@/services/overlay/index';
import { OverlayPreferencesV2InputSchema } from '@/services/contracts/index';
import type { CreatorSession } from '@/services/creator-session/index';
import { useOverlaySelection } from './selection-query';
import { StreamStage } from './stream-stage';
import { BrowserSource } from './browser-source';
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
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ error: unknown } | null>(null);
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
  const run = async (command: () => Promise<void>) => {
    if (busy) return false;
    setBusy(true);
    setProblem(null);
    try {
      await command();
      return !scope.signal.aborted;
    } catch (error) {
      if (!scope.signal.aborted) setProblem({ error });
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
        info={{
          topic: 'the overlay',
          label:
            'Choose how Darve looks on stream and where it sits. Add the overlay URL to OBS or Streamlabs as a Browser Source.',
        }}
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
        <StyleForm
          session={session}
          Looks={Looks}
          preview={preview}
          value={preferences.data}
          busy={busy}
          refreshing={preferences.isFetching || preferences.isError}
          browserSource={
            <BrowserSource
              client={client}
              signal={scope.signal}
              onIssued={() => {
                void selection.refetch();
              }}
              disabled={busy}
            />
          }
          save={(value) =>
            run(async () => {
              try {
                await client.save(value);
              } finally {
                await preferences.refetch();
              }
            })
          }
        />
      </section>
      {problem && (
        <p className="obs-toast" role="alert">
          {overlayMessage(problem.error)}
        </p>
      )}
    </div>
  );
}

const minimumScale = 0.25;
const maximumScale = 2;

function StyleForm({
  session,
  Looks,
  preview,
  value,
  busy,
  refreshing,
  browserSource,
  save,
}: LookComponents & {
  session: CreatorSession;
  value: Preferences | undefined;
  busy: boolean;
  refreshing: boolean;
  browserSource: ReactNode;
  save: (value: unknown) => Promise<boolean>;
}) {
  const formId = useId();
  const [draft, setDraft] = useState<Preferences['styles'] | null>(null);
  const [saved, setSaved] = useState(false);
  const [selectingLook, setSelectingLook] = useState(false);
  const styles = draft ?? value?.styles;
  const dirty =
    styles &&
    value &&
    (styles.position !== value.styles.position ||
      styles.scale !== value.styles.scale ||
      styles.opacity !== value.styles.opacity ||
      styles.marginX !== value.styles.marginX ||
      styles.marginY !== value.styles.marginY);
  const saveDisabled = busy || refreshing || selectingLook || !dirty;
  const showSaved = saved && !dirty;
  const updateDraft = (next: Preferences['styles']) => {
    setSaved(false);
    setDraft(next);
  };
  return (
    <div className="obs-look__layout">
      <div className="obs-controls">
        {styles && value && (
          <>
            <Looks session={session} disabled={busy} onSelecting={setSelectingLook} />
            <form
              id={formId}
              onSubmit={(e) => {
                e.preventDefault();
                if (saveDisabled) return;
                void save(
                  OverlayPreferencesV2InputSchema.parse({
                    expectedVersion: value.version,
                    styles,
                  }),
                ).then((confirmed) => {
                  if (confirmed) {
                    setDraft(null);
                    setSaved(true);
                  }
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
                      updateDraft({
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
                    min={minimumScale}
                    max={maximumScale}
                    style={
                      {
                        '--obs-range-fill': `${((styles.scale - minimumScale) / (maximumScale - minimumScale)) * 100}%`,
                      } as CSSProperties
                    }
                    step={0.05}
                    disabled={busy}
                    value={styles.scale}
                    onChange={(e) => updateDraft({ ...styles, scale: e.target.valueAsNumber })}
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
                    style={{ '--obs-range-fill': `${styles.opacity * 100}%` } as CSSProperties}
                    onChange={(e) => updateDraft({ ...styles, opacity: e.target.valueAsNumber })}
                  />
                </label>
              </div>
            </form>
          </>
        )}
      </div>
      {value && styles && (
        <StreamStage
          preview={preview(value.template)}
          styles={styles}
          disabled={busy}
          onChange={updateDraft}
        />
      )}
      <div className="obs-save">
        {value && styles && (
          <Button type="submit" form={formId} disabled={saveDisabled}>
            <span aria-live="polite">{showSaved ? 'Saved' : 'Save'}</span>
            {showSaved && <Check size={16} aria-hidden="true" />}
          </Button>
        )}
        {browserSource}
      </div>
    </div>
  );
}
