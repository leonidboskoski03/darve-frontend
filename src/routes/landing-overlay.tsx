import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  createShowcaseReader,
  OverlayDisplay,
  showcaseFrame,
} from '@/features/overlay-display/index';

import type { DemoChallenge } from '@/features/landing/index';
const layout = { position: 'top_left', marginX: 0, marginY: 0 } as const;
const cardWidth = 960;

export function LandingOverlay({ challenge }: { challenge: DemoChallenge }) {
  const host = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  useLayoutEffect(() => {
    const element = host.current;
    if (!element) return;
    const fit = () => setScale(element.clientWidth / cardWidth);
    const resize = new ResizeObserver(fit);
    fit();
    resize.observe(element);
    return () => resize.disconnect();
  }, []);

  const reader = useMemo(() => {
    const preview = createShowcaseReader();
    preview.publish(
      showcaseFrame(challenge.templateId, 'funding', challenge.raised * 100, 1, layout, {
        name: challenge.name,
        goalMinor: challenge.goal * 100,
      }),
      { collection: null, funding: challenge.seconds },
    );
    return preview.reader;
  }, [challenge]);

  return (
    <div className="dv64-overlay-inline" ref={host} aria-hidden="true" inert>
      {scale > 0 && (
        <div
          className="dv64-overlay-inline__card"
          key={challenge.templateId}
          style={{ transform: `scale(${scale})` }}
        >
          <OverlayDisplay reader={reader} />
        </div>
      )}
    </div>
  );
}
