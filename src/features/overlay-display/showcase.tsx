import { useEffect, useMemo, useState } from 'react';
import { OverlayDisplay } from './round-display';
import {
  createShowcaseReader,
  showcaseFrame,
  showcaseMoment,
  type ShowcaseLayout,
  type ShowcaseScene,
} from './showcase-data';

/** A registered template shown live with invented data, looping or fixed on one scene. */
export function TemplatePreview({
  templateId,
  scene = 'auto',
  layout,
}: {
  templateId: string;
  scene?: ShowcaseScene | 'auto';
  layout?: ShowcaseLayout;
}) {
  const showcase = useMemo(() => createShowcaseReader(), []);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setTick((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const { current, eligible, collection, funding } = showcaseMoment(tick, scene);
  useEffect(() => {
    showcase.publish(showcaseFrame(templateId, current, eligible, tick + 1, layout), {
      collection,
      funding,
    });
  }, [showcase, templateId, current, eligible, collection, funding, tick, layout]);
  return <OverlayDisplay key={templateId} reader={showcase.reader} />;
}
