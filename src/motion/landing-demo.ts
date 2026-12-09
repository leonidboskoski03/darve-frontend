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
      duration: 0.75,
      ease: LANDING_EASE,
      stagger: 0.055,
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
      { clipPath: 'inset(0% 0% 0% 0%)', duration: 0.9, ease: 'sine.inOut' },
      0.15,
    )
    .fromTo(
      line,
      { top: '0%', autoAlpha: 1 },
      { top: '100%', duration: 0.9, ease: 'sine.inOut' },
      0.15,
    )
    .to(line, { autoAlpha: 0, duration: 0.25 }, 1.05)
    .to(code, { scale: 1, duration: 0.6, ease: 'back.out(2)', clearProps: 'clipPath' }, 1);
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

/**
 * The card leans a few degrees toward the pointer while it is over (or near) the card,
 * with a faint glare following it, and settles back when the pointer leaves.
 */
export function tiltOnPointer(card: HTMLElement, area: HTMLElement) {
  gsap.set(card, { transformPerspective: 1100, transformOrigin: '50% 50%' });
  const rotateX = gsap.quickTo(card, 'rotationX', { duration: 0.7, ease: 'power3.out' });
  const rotateY = gsap.quickTo(card, 'rotationY', { duration: 0.7, ease: 'power3.out' });
  const glare = gsap.quickTo(card, '--dv64-glare', { duration: 0.5, ease: 'power2.out' });
  const MAX = 5;
  const NEAR = 40;

  const onMove = (event: PointerEvent) => {
    const box = card.getBoundingClientRect();
    const inside =
      event.clientX > box.left - NEAR &&
      event.clientX < box.right + NEAR &&
      event.clientY > box.top - NEAR &&
      event.clientY < box.bottom + NEAR;
    if (!inside) {
      rotateX(0);
      rotateY(0);
      glare(0);
      return;
    }
    const nx = Math.max(-1, Math.min(1, ((event.clientX - box.left) / box.width) * 2 - 1));
    const ny = Math.max(-1, Math.min(1, ((event.clientY - box.top) / box.height) * 2 - 1));
    rotateY(nx * MAX);
    rotateX(-ny * MAX * 0.8);
    card.style.setProperty('--dv64-glare-x', `${((nx + 1) / 2) * 100}%`);
    card.style.setProperty('--dv64-glare-y', `${((ny + 1) / 2) * 100}%`);
    glare(1);
  };
  const onLeave = () => {
    rotateX(0);
    rotateY(0);
    glare(0);
  };
  area.addEventListener('pointermove', onMove);
  area.addEventListener('pointerleave', onLeave);
  return () => {
    area.removeEventListener('pointermove', onMove);
    area.removeEventListener('pointerleave', onLeave);
    gsap.killTweensOf(card);
    gsap.set(card, { clearProps: 'transform,--dv64-glare' });
  };
}
