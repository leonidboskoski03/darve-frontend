import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  createShowcaseReader,
  OverlayDisplay,
  showcaseFrame,
} from '@/features/overlay-display/index';
import type { DemoChallenge, DemoFunding } from '@/features/landing/index';
import { createInkSpread, type InkSpread } from '@/motion/ink-spread';
import { animateQr, pulseFunding, revealOverlayText, tiltOnPointer } from '@/motion/landing-demo';
import { useMotionPreference } from '@/motion/use-motion-preference';

const layout = { position: 'top_left', marginX: 0, marginY: 0 } as const;
const cardWidth = 960;

/**
 * The landing's live overlay: the real Darve card fed by the landing's illustrative
 * stream. A new pick spreads its platform colour over the card like ink before the new
 * variant shows; tips pulse the amount; the card leans toward the pointer.
 */
export function LandingOverlay({
  challenge,
  funding,
}: {
  challenge: DemoChallenge;
  funding: DemoFunding;
}) {
  const host = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const ink = useRef<InkSpread | null>(null);
  const reduced = useMotionPreference();
  const [scale, setScale] = useState(0);
  const ready = scale > 0;
  const [shown, setShown] = useState(challenge);
  const visible = reduced ? challenge : shown;
  // While the ink still covers the previous pick, keep drawing that pick's own numbers.
  const current = visible.name === challenge.name;
  const raised = current ? funding.raised : visible.raised;
  const seconds = current ? funding.seconds : visible.seconds;
  const funded = current && funding.funded;

  useLayoutEffect(() => {
    const element = host.current;
    if (!element) return;
    const fit = () => setScale(element.clientWidth / cardWidth);
    const resize = new ResizeObserver(fit);
    fit();
    resize.observe(element);
    return () => resize.disconnect();
  }, []);

  // One reader for the lifetime of the preview: picks and tips publish new frames into it
  // instead of rebuilding the card.
  const preview = useMemo(() => createShowcaseReader(), []);
  useEffect(() => () => preview.reader.dispose(), [preview]);
  useEffect(() => {
    preview.publish(
      showcaseFrame(visible.templateId, funded ? 'funded' : 'funding', raised * 100, 1, layout, {
        name: visible.name,
        goalMinor: visible.goal * 100,
      }),
      { collection: null, funding: seconds },
    );
  }, [preview, visible, raised, seconds, funded]);

  // The ink renderer is created on the first pick (no WebGL context before anyone picks)
  // and released with the preview.
  useEffect(
    () => () => {
      ink.current?.dispose();
      ink.current = null;
    },
    [],
  );

  // A new pick: spread its colour, swap the variant while the card is covered.
  useEffect(() => {
    if (reduced || challenge.name === shown.name) return;
    if (!ink.current && canvas.current) ink.current = createInkSpread(canvas.current);
    const spread = ink.current;
    if (!spread) {
      const frame = requestAnimationFrame(() => setShown(challenge));
      return () => cancelAnimationFrame(frame);
    }
    spread.play(challenge.accent, () => setShown(challenge));
  }, [challenge, shown.name, reduced]);

  // Each variant arrives with its lines rising out of a mask and its QR drawn in.
  useEffect(() => {
    const element = card.current;
    if (reduced || !element || !ready) return;
    let undo: Array<() => void> = [];
    const frame = requestAnimationFrame(() => {
      undo = [revealOverlayText(element), animateQr(element)];
    });
    return () => {
      cancelAnimationFrame(frame);
      undo.forEach((stop) => stop());
    };
  }, [visible.templateId, reduced, ready]);

  // A tip landed on the current pick: pulse the amount and bar.
  const lastRaised = useRef(raised);
  useEffect(() => {
    const element = card.current;
    const grew = current && raised > lastRaised.current;
    lastRaised.current = raised;
    if (reduced || !element || !grew) return;
    return pulseFunding(element);
  }, [raised, current, reduced]);

  useEffect(() => {
    const element = host.current;
    const area = element?.parentElement;
    if (reduced || !element || !area) return;
    return tiltOnPointer(element, area);
  }, [reduced]);

  return (
    <div className="dv64-overlay-inline" ref={host} aria-hidden="true" inert>
      {scale > 0 && (
        <div
          className="dv64-overlay-inline__card"
          ref={card}
          style={{ transform: `scale(${scale})` }}
        >
          <OverlayDisplay reader={preview.reader} />
        </div>
      )}
      <canvas className="dv64-ink" ref={canvas} />
    </div>
  );
}
