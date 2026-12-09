import { gsap } from 'gsap';

/**
 * The landing overlay's pick transition: a wave of slats in the new pick's colour rises
 * over the card, the card swaps while it is hidden, and the slats fall away in the same
 * wave while the new card animates in. Transform and opacity only, so it runs on the
 * compositor. Presentation only: `onCovered` just swaps which demo variant is drawn.
 */
export type OverlayWipe = {
  /** A pick during a run retints the slats and swaps to the latest pick instead. */
  play: (colour: string, onCovered: () => void) => void;
  dispose: () => void;
};

const SLATS = 14;

export function createOverlayWipe(host: HTMLElement, card: () => HTMLElement | null): OverlayWipe {
  const layer = document.createElement('div');
  layer.className = 'dv66-wipe';
  layer.setAttribute('aria-hidden', 'true');
  const slats = Array.from({ length: SLATS }, () => {
    const slat = document.createElement('i');
    layer.append(slat);
    return slat;
  });
  host.append(layer);
  gsap.set(slats, { scaleY: 0, transformOrigin: '50% 100%' });

  type Phase = 'idle' | 'covering' | 'clearing';
  let phase: Phase = 'idle';
  let timeline: gsap.core.Timeline | null = null;
  let covered: (() => void) | null = null;

  const tint = (colour: string) => {
    layer.style.setProperty('--dv66-wipe', colour);
  };
  const fadeCard = (opacity: number, duration: number, delay: number) => {
    const element = card();
    if (element)
      gsap.to(element, { opacity, duration, delay, ease: 'sine.inOut', overwrite: true });
  };
  const wave = { each: 0.045, from: 'start' as const };

  // From the bottom normally; a re-pick while the slats fall away floods back from the top.
  const run = (fromTop: boolean) => {
    timeline?.kill();
    layer.style.visibility = 'visible';
    phase = 'covering';
    fadeCard(0, 0.35, 0.3);
    timeline = gsap
      .timeline({
        onComplete: () => {
          phase = 'idle';
          layer.style.visibility = 'hidden';
        },
      })
      // Up from the bottom, left to right.
      .to(slats, {
        scaleY: 1,
        transformOrigin: fromTop ? '50% 0%' : '50% 100%',
        duration: 0.6,
        ease: 'power3.inOut',
        stagger: wave,
      })
      .call(() => {
        phase = 'clearing';
        covered?.();
        covered = null;
        fadeCard(1, 0.5, 0.15);
      })
      // Then away upward in the same wave, uncovering the new card.
      .to(slats, {
        scaleY: 0,
        transformOrigin: '50% 0%',
        duration: 0.75,
        ease: 'power3.inOut',
        stagger: wave,
        delay: 0.08,
      });
  };

  return {
    play(colour, onCovered) {
      covered = onCovered;
      tint(colour);
      // Still rising: the retint is enough, the swap will use the latest pick.
      if (phase === 'covering') return;
      run(phase === 'clearing');
    },
    dispose() {
      timeline?.kill();
      covered = null;
      const element = card();
      if (element) {
        gsap.killTweensOf(element);
        gsap.set(element, { clearProps: 'opacity' });
      }
      layer.remove();
    },
  };
}
