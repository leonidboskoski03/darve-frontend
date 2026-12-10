import { gsap } from 'gsap';
import { LANDING_EASE } from './landing-text';

/**
 * Small adapters for the landing's live overlay preview. Each one only moves pixels of
 * the rendered card (no text or data changes), returns its own cleanup, and the caller
 * skips them entirely under reduced motion.
 */

const TEXT = [
  '.obs-header > *',
  '.obs-main > h1',
  '.obs-funding__amounts > *',
  '.obs-meta-line__item',
  '.obs-brand-lockup',
  '.obs-qr__label',
].join(', ');

/** Each line of the card rises out of a fixed mask edge, one after another. */
export function revealOverlayText(card: HTMLElement) {
  const lines = Array.from(card.querySelectorAll<HTMLElement>(TEXT));
  if (!lines.length) return () => {};
  // The clip opens exactly as fast as the line rises, so the edge stays put on screen.
  const tween = gsap.fromTo(
    lines,
    { yPercent: 100, clipPath: 'inset(0% 0% 100% 0%)' },
    {
      yPercent: 0,
      clipPath: 'inset(0% 0% 0% 0%)',
      // Unhurried: it plays while the liquid drains off the card.
      duration: 1.05,
      delay: 0.2,
      ease: LANDING_EASE,
      stagger: 0.085,
      clearProps: 'transform,clipPath',
    },
  );
  return () => {
    tween.kill();
    gsap.set(lines, { clearProps: 'transform,clipPath' });
  };
}

/**
 * The QR code is drawn top to bottom behind a glowing scan line, then the line returns
 * every few seconds as if a phone were reading it.
 */
export function animateQr(card: HTMLElement) {
  const panel = card.querySelector<HTMLElement>('.obs-qr');
  const code = panel?.querySelector<SVGElement>('svg');
  if (!panel || !code) return () => {};
  const panelPosition = panel.style.position;
  if (getComputedStyle(panel).position === 'static') panel.style.position = 'relative';
  const scan = document.createElement('i');
  scan.className = 'dv64-qr-scan';
  scan.setAttribute('aria-hidden', 'true');
  panel.append(scan);
  // Screen rects include the card's scale; divide it out to get the panel's own pixels.
  const scale = card.getBoundingClientRect().width / Math.max(1, card.offsetWidth) || 1;
  const codeBox = code.getBoundingClientRect();
  const panelBox = panel.getBoundingClientRect();
  Object.assign(scan.style, {
    left: `${(codeBox.left - panelBox.left) / scale}px`,
    top: `${(codeBox.top - panelBox.top) / scale}px`,
    width: `${codeBox.width / scale}px`,
    height: `${codeBox.height / scale}px`,
  });
  const line = document.createElement('b');
  scan.append(line);

  const timeline = gsap.timeline();
  timeline
    .fromTo(
      code,
      { clipPath: 'inset(0% 0% 100% 0%)', scale: 0.94 },
      { clipPath: 'inset(0% 0% 0% 0%)', duration: 1.2, ease: 'sine.inOut' },
      0.45,
    )
    .fromTo(
      line,
      { top: '0%', autoAlpha: 1 },
      { top: '100%', duration: 1.2, ease: 'sine.inOut' },
      0.45,
    )
    .to(line, { autoAlpha: 0, duration: 0.3 }, 1.65)
    .to(code, { scale: 1, duration: 0.7, ease: 'back.out(1.6)', clearProps: 'clipPath' }, 1.55);
  const idle = gsap
    .timeline({ repeat: -1, repeatDelay: 4.2, delay: 3 })
    .fromTo(line, { top: '0%', autoAlpha: 0 }, { autoAlpha: 0.85, duration: 0.2 })
    .to(line, { top: '100%', duration: 1.3, ease: 'sine.inOut' }, 0)
    .to(line, { autoAlpha: 0, duration: 0.3 }, 1.1);

  return () => {
    timeline.kill();
    idle.kill();
    gsap.set(code, { clearProps: 'transform,clipPath' });
    scan.remove();
    panel.style.position = panelPosition;
  };
}

/** A tip landed: the amount pops and the bar flashes once. */
export function pulseFunding(card: HTMLElement) {
  const amount = card.querySelector<HTMLElement>('.obs-funding__amounts strong');
  const bar = card.querySelector<HTMLElement>('.obs-progress');
  const timeline = gsap.timeline();
  if (amount)
    timeline.fromTo(
      amount,
      { scale: 1 },
      {
        keyframes: [
          { scale: 1.12, duration: 0.18, ease: 'power2.out' },
          { scale: 1, duration: 0.5, ease: 'back.out(3)' },
        ],
        transformOrigin: '0% 70%',
        clearProps: 'transform',
      },
      0,
    );
  if (bar)
    timeline.fromTo(
      bar,
      { filter: 'brightness(1)' },
      {
        keyframes: [
          { filter: 'brightness(1.9)', duration: 0.15 },
          { filter: 'brightness(1)', duration: 0.7 },
        ],
        clearProps: 'filter',
      },
      0,
    );
  return () => {
    timeline.kill();
  };
}
