import { useEffect, useMemo, useState } from 'react';
import {
  OverlayDisplay,
  createShowcaseReader,
  showcaseFrame,
  showcaseMoment,
  showcaseScenes,
  type ShowcaseScene,
} from '@/features/overlay-display/index';
import {
  registeredTemplates,
  templateColours,
  templateFamilies,
  type TemplateColour,
} from '@/entities/overlay-template/index';
import './showcase.css';

/*
 * Local OBS template showcase with invented data only. It feeds contract-valid
 * frames to the real OBS display, so every template renders exactly as it would
 * on stream. Query: ?template=<id>&scene=<auto|collecting|funding|funded|complete>
 * and controls=0 for a clean transparent OBS browser source.
 */
type Scene = ShowcaseScene;
const scenes = showcaseScenes;

type Colour = TemplateColour;
const colours = templateColours;
const families = templateFamilies;
const sceneLabels: Record<Scene, string> = {
  collecting: 'Collecting',
  funding: 'Funding',
  funded: 'Goal',
  complete: 'Complete',
};

export function Showcase() {
  const params = new URLSearchParams(window.location.search);
  const templates = registeredTemplates();
  const [templateId, setTemplateId] = useState(
    templates.some((value) => value.id === params.get('template'))
      ? params.get('template')!
      : 'neon_pulse',
  );
  const requested = params.get('scene');
  const [auto, setAuto] = useState(!scenes.includes(requested as Scene));
  const [scene, setScene] = useState<Scene>(
    scenes.includes(requested as Scene) ? (requested as Scene) : 'collecting',
  );
  const [tick, setTick] = useState(0);
  const controls = params.get('controls') !== '0';
  const family =
    families.find((value) => Object.values(value.ids).includes(templateId)) ?? families[0]!;
  const colour = (Object.entries(family.ids).find(([, id]) => id === templateId)?.[0] ??
    'default') as Colour;
  const showcase = useMemo(() => createShowcaseReader(), []);

  useEffect(() => {
    const timer = window.setInterval(() => setTick((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const { current, eligible, collection, funding } = showcaseMoment(tick, auto ? 'auto' : scene);

  useEffect(() => {
    showcase.publish(showcaseFrame(templateId, current, eligible, tick + 1), {
      collection,
      funding,
    });
  }, [showcase, templateId, current, eligible, collection, funding, tick]);

  return (
    <div className={controls ? 'showcase showcase-framed' : 'showcase'}>
      {controls && (
        <header className="showcase-controls" aria-label="Template showcase controls">
          <p className="showcase-title">
            OBS templates <span>invented data · experimental styles not approved</span>
          </p>
          <div className="showcase-row" role="group" aria-label="Template">
            {families.map((value) => (
              <button
                key={value.label}
                type="button"
                aria-pressed={value === family}
                onClick={() => setTemplateId(value.ids[colour])}
              >
                {value.label}
              </button>
            ))}
          </div>
          <div className="showcase-row" role="group" aria-label="Colour">
            {colours.map((value) => (
              <button
                key={value.id}
                type="button"
                aria-pressed={value.id === colour}
                onClick={() => setTemplateId(family.ids[value.id])}
              >
                {value.label}
              </button>
            ))}
          </div>
          <div className="showcase-row" role="group" aria-label="Scene">
            <button type="button" aria-pressed={auto} onClick={() => setAuto(true)}>
              Auto
            </button>
            {scenes.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={!auto && value === scene}
                onClick={() => {
                  setAuto(false);
                  setScene(value);
                }}
              >
                {sceneLabels[value]}
              </button>
            ))}
          </div>
        </header>
      )}
      <OverlayDisplay key={templateId} reader={showcase.reader} />
    </div>
  );
}
