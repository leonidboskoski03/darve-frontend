import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { createRevealCurtain } from './reveal-curtain';
import { LANDING_EASE } from './landing-text';

gsap.registerPlugin(ScrollTrigger);

/**
 * The Action section's opening: "The next moment is unwritten." holds in the middle of
 * the screen, its lines rise out of their masks and a hand-drawn ellipse rings
 * "written". Scrolling on, the headline leaves while the demo below rises under a liquid
 * curtain that peels away, its pieces arriving as it does; they leave again as the
 * section scrolls out. Must run inside the landing's gsap.context; returns the cleanup
 * for what the context cannot revert (the class, the WebGL curtain).
 */
export function buildExperienceIntro(root: HTMLElement, mobile: boolean) {
  const section = root.querySelector<HTMLElement>('.experience');
  const intro = section?.querySelector<HTMLElement>('.dv65-intro');
  const content = section?.querySelector<HTMLElement>('.dv65-intro__content');
  const reveal = section?.querySelector<HTMLElement>('.dv65-reveal');
  const inner = section?.querySelector<HTMLElement>('.dv65-reveal__inner');
  if (!section || !intro || !content || !reveal || !inner) return () => {};

  // A data attribute, not a class: React owns the section's className and rewrites it.
  section.dataset.staged = '';
  const cleanups: Array<() => void> = [() => delete section.dataset.staged];

  // ── Headline: lines rise, then the ellipse is drawn (and undrawn going back up). ──
  const masks = Array.from(content.querySelectorAll<HTMLElement>('.dv65-line'));
  const lines = masks.map((mask) => mask.firstElementChild).filter(Boolean) as HTMLElement[];
  const ring = content.querySelector<SVGPathElement>('.dv65-ellipse path');
  const labels = Array.from(content.querySelectorAll<HTMLElement>('.dv65-intro__label'));
  gsap.set(lines, { yPercent: 112 });
  gsap.set(labels, { autoAlpha: 0, y: 14 });
  if (ring) gsap.set(ring, { strokeDashoffset: 1 });
  const entry = gsap.timeline({
    paused: true,
    scrollTrigger: {
      trigger: intro,
      start: mobile ? 'top 70%' : 'top 55%',
      toggleActions: 'play none none reverse',
    },
  });
  entry
    .to(lines, { yPercent: 0, duration: 1.05, ease: LANDING_EASE, stagger: 0.14 }, 0)
    .to(labels, { autoAlpha: 1, y: 0, duration: 0.8, ease: LANDING_EASE, stagger: 0.1 }, 0.35)
    // Masks open once the lines are in, so the ellipse can reach past them.
    .set(masks, { overflow: 'visible' }, 1.25);
  if (ring) entry.to(ring, { strokeDashoffset: 0, duration: 1.25, ease: 'power2.inOut' }, 1.15);

  // Leaving: the whole headline lifts, shrinks a little and fades while the demo arrives.
  gsap.to(content, {
    yPercent: -18,
    scale: 0.9,
    autoAlpha: 0,
    ease: 'sine.in',
    force3D: true,
    scrollTrigger: {
      trigger: intro,
      start: () => `top+=${innerHeight * (mobile ? 0.15 : 0.3)} top`,
      end: () => `top+=${innerHeight * (mobile ? 0.6 : 0.95)} top`,
      scrub: true,
      invalidateOnRefresh: true,
    },
  });

  // ── The demo rises under a liquid curtain that peels down off it. ──
  const canvas = reveal.querySelector<HTMLCanvasElement>('.dv65-curtain');
  const bg = getComputedStyle(section).backgroundColor || '#0f1114';
  // The section's 46px hover grid, carried on under the curtain without a seam.
  const curtain = canvas
    ? createRevealCurtain(
        canvas,
        { bg, glow: '#d24aa0' },
        {
          cell: 46,
          offset: () => ({
            x: reveal.offsetLeft + canvas.offsetLeft,
            y: reveal.offsetTop + canvas.offsetTop,
          }),
        },
      )
    : null;
  if (curtain) {
    cleanups.push(() => curtain.dispose());
    curtain.set(0, 0);
    ScrollTrigger.create({
      trigger: reveal,
      start: 'top bottom',
      end: 'top 12%',
      invalidateOnRefresh: true,
      onUpdate: (self) => {
        const progress = self.progress;
        if (progress >= 1) {
          curtain.set(1, 0);
          return;
        }
        // The edge travels from the section's top to just below the screen, so what is on
        // screen is fully uncovered by the end.
        const top = reveal.getBoundingClientRect().top;
        const height = Math.max(1, reveal.offsetHeight);
        const eased = gsap.parseEase('sine.inOut')(progress);
        const screenEdge = top + (innerHeight * 1.04 - top) * eased;
        curtain.set((screenEdge - top) / height, Math.sin(progress * Math.PI) * 0.05);
      },
    });
  }

  // Its pieces arrive as it uncovers them …
  const pieces = [
    ...Array.from(inner.querySelectorAll<HTMLElement>('.dv65-reveal__head > *')),
    ...Array.from(inner.querySelectorAll<HTMLElement>('.challenge')),
    inner.querySelector<HTMLElement>('.dv64-experience-demo'),
  ].filter(Boolean) as HTMLElement[];
  gsap.fromTo(
    pieces,
    { y: mobile ? 40 : 80, autoAlpha: 0 },
    {
      y: 0,
      autoAlpha: 1,
      ease: 'power2.out',
      stagger: 0.06,
      force3D: true,
      scrollTrigger: {
        trigger: reveal,
        start: 'top 92%',
        end: mobile ? 'top 30%' : 'top 22%',
        scrub: 0.6,
        invalidateOnRefresh: true,
      },
    },
  );

  // … and leave together as the section scrolls out.
  gsap.to(inner, {
    y: mobile ? -30 : -70,
    autoAlpha: 0,
    ease: 'sine.in',
    force3D: true,
    scrollTrigger: {
      trigger: reveal,
      start: mobile ? 'bottom 45%' : 'bottom 55%',
      end: 'bottom 5%',
      scrub: 0.6,
      invalidateOnRefresh: true,
    },
  });

  return () => {
    cleanups.forEach((cleanup) => cleanup());
  };
}
