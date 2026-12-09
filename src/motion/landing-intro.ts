import { gsap } from 'gsap';
import { DrawSVGPlugin } from 'gsap/DrawSVGPlugin';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { createRevealCurtain } from './reveal-curtain';
import { LANDING_EASE } from './landing-text';

gsap.registerPlugin(ScrollTrigger, DrawSVGPlugin);

/**
 * The Action section's opening. "The next moment is unwritten." arrives mid-screen and
 * then plays on its own: "UN" drops out of its mask, "is written." closes the gap, and a
 * pen ring is drawn round "written". Scrolling on, the headline shrinks up to the top of
 * the screen and the demo is uncovered right under it by a liquid, rippling curtain; its
 * pieces settle as they are uncovered and leave as the section scrolls out. Must run inside
 * the landing's gsap.context; returns the cleanup for what the context cannot revert.
 */
export function buildExperienceIntro(root: HTMLElement, mobile: boolean) {
  const section = root.querySelector<HTMLElement>('.experience');
  const intro = section?.querySelector<HTMLElement>('.dv65-intro');
  const stage = section?.querySelector<HTMLElement>('.dv65-intro__stage');
  const content = section?.querySelector<HTMLElement>('.dv65-intro__content');
  const headline = content?.querySelector<HTMLElement>('.dv65-headline');
  const reveal = section?.querySelector<HTMLElement>('.dv65-reveal');
  const inner = section?.querySelector<HTMLElement>('.dv65-reveal__inner');
  if (!section || !intro || !stage || !content || !headline || !reveal || !inner) return () => {};

  // A data attribute, not a class: React owns the section's className and rewrites it.
  section.dataset.staged = '';
  const cleanups: Array<() => void> = [() => delete section.dataset.staged];

  // ── The headline's own sequence, played when it arrives (rewound going back up). ──
  const masks = Array.from(headline.querySelectorAll<HTMLElement>('.dv65-line'));
  const lines = masks.map((mask) => mask.firstElementChild).filter(Boolean) as HTMLElement[];
  const labels = Array.from(content.querySelectorAll<HTMLElement>('.dv65-intro__label'));
  const unMask = headline.querySelector<HTMLElement>('.dv65-un');
  const un = unMask?.firstElementChild as HTMLElement | null;
  const is = headline.querySelector<HTMLElement>('.dv65-is');
  const written = headline.querySelector<HTMLElement>('.dv65-written');
  const ring = headline.querySelector<SVGPathElement>('.dv65-ellipse path');
  // "is" and "written." each travel half of the gap "UN" leaves, so the line stays centred.
  const half = () => (unMask?.offsetWidth ?? 0) / 2;

  gsap.set(lines, { yPercent: 112 });
  gsap.set(labels, { autoAlpha: 0, y: 14 });
  if (ring) gsap.set(ring, { drawSVG: '0%' });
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
    // The line masks open once the lines are in, so the ring can reach past them.
    .set(masks, { overflow: 'visible' }, 1.25);
  if (un) entry.to(un, { yPercent: 118, duration: 0.75, ease: 'power3.in' }, 1.45);
  if (is && written)
    entry
      .to(is, { x: () => half(), duration: 0.9, ease: 'power3.inOut' }, 2.15)
      .to(written, { x: () => -half(), duration: 0.9, ease: 'power3.inOut' }, 2.15);
  if (ring) entry.to(ring, { drawSVG: '100%', duration: 1.35, ease: 'power2.inOut' }, 3.0);

  // ── Scrolling on: the headline shrinks up to the top and stays as the section's title. ──
  const scale = mobile ? 0.62 : 0.42;
  const topGap = mobile ? 0.06 : 0.05;
  gsap.to(labels, {
    autoAlpha: 0,
    ease: 'none',
    scrollTrigger: {
      trigger: intro,
      start: 'top top',
      end: () => `top+=${innerHeight * 0.25} top`,
      scrub: true,
      invalidateOnRefresh: true,
    },
  });
  gsap.to(headline, {
    scale,
    // From its centred rest to just under the top of the screen.
    y: () => {
      let top = 0;
      for (let node: HTMLElement | null = headline; node && node !== stage;) {
        top += node.offsetTop;
        node = node.offsetParent as HTMLElement | null;
      }
      const centre = top + headline.offsetHeight / 2;
      return innerHeight * topGap + (headline.offsetHeight * scale) / 2 - centre;
    },
    ease: 'power1.inOut',
    force3D: true,
    scrollTrigger: {
      trigger: intro,
      start: () => `top+=${innerHeight * 0.08} top`,
      end: () => `top+=${innerHeight * (mobile ? 0.7 : 0.85)} top`,
      scrub: true,
      invalidateOnRefresh: true,
    },
  });

  // ── The demo is uncovered right under it. ──
  const canvas = reveal.querySelector<HTMLCanvasElement>('.dv65-curtain');
  const bg = getComputedStyle(section).backgroundColor || '#0f1114';
  // The section's 46px hover grid carries on under the curtain, bent by its waves.
  const curtain = canvas
    ? createRevealCurtain(
        canvas,
        { bg, glow: '#9b2bd0', lip: '#e05bb5' },
        {
          cell: 46,
          offset: () => ({
            x: reveal.offsetLeft + canvas.offsetLeft,
            y: reveal.offsetTop + canvas.offsetTop,
          }),
        },
      )
    : null;
  const landsAt = mobile ? 0.22 : 0.26;
  if (curtain) {
    cleanups.push(() => curtain.dispose());
    curtain.set(0, 0);
    ScrollTrigger.create({
      trigger: reveal,
      start: 'top bottom',
      end: `top ${landsAt * 100}%`,
      invalidateOnRefresh: true,
      onUpdate: (self) => {
        const progress = self.progress;
        if (progress >= 1) {
          curtain.set(1, 0);
          return;
        }
        // The edge runs from the block's top to just below the screen, so everything on
        // screen is uncovered by the time the block lands under the headline.
        const top = reveal.getBoundingClientRect().top;
        const height = Math.max(1, reveal.offsetHeight);
        const eased = gsap.parseEase('sine.inOut')(progress);
        const screenEdge = top + (innerHeight * 1.06 - top) * eased;
        curtain.set((screenEdge - top) / height, Math.sin(progress * Math.PI));
      },
    });
  }

  // Its pieces come up through the ripple: stretched and leaning, settling flat.
  const pieces = [
    ...Array.from(inner.querySelectorAll<HTMLElement>('.dv65-reveal__head > *')),
    ...Array.from(inner.querySelectorAll<HTMLElement>('.challenge')),
    inner.querySelector<HTMLElement>('.dv64-experience-demo'),
  ].filter(Boolean) as HTMLElement[];
  gsap.fromTo(
    pieces,
    {
      y: mobile ? 50 : 110,
      skewY: mobile ? 2 : 4,
      scaleY: 1.1,
      autoAlpha: 0,
      transformOrigin: '50% 0%',
    },
    {
      y: 0,
      skewY: 0,
      scaleY: 1,
      autoAlpha: 1,
      ease: 'power2.out',
      stagger: 0.07,
      force3D: true,
      scrollTrigger: {
        trigger: reveal,
        start: 'top 95%',
        end: `top ${landsAt * 100 - 4}%`,
        scrub: 0.5,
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
      scrub: 0.5,
      invalidateOnRefresh: true,
    },
  });

  return () => {
    cleanups.forEach((cleanup) => cleanup());
  };
}
