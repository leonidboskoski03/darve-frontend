import { gsap } from 'gsap';
import { DrawSVGPlugin } from 'gsap/DrawSVGPlugin';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { createRevealCurtain } from './reveal-curtain';
import { LANDING_EASE } from './landing-text';

gsap.registerPlugin(ScrollTrigger, DrawSVGPlugin);

/**
 * The Action section's opening. A headline screen lies over the pinned demo:
 * "The next moment is" rises word by word out of masks while "unwritten" lands from
 * screen size into its place; then "N" and "U" drop out, "is written." closes the gap
 * and a pen ring is drawn round "written". Only once that has played does scrolling
 * move a liquid wave up the whole screen, wiping the headline screen away to uncover the
 * demo beneath. Must run inside the landing's gsap.context; returns the cleanup for what
 * the context cannot revert.
 */
export function buildExperienceIntro(root: HTMLElement, mobile: boolean) {
  const section = root.querySelector<HTMLElement>('.experience');
  const scene = section?.querySelector<HTMLElement>('.dv67-scene');
  const stage = section?.querySelector<HTMLElement>('.dv65-intro__stage');
  const content = section?.querySelector<HTMLElement>('.dv65-intro__content');
  const headline = content?.querySelector<HTMLElement>('.dv65-headline');
  const reveal = section?.querySelector<HTMLElement>('.dv65-reveal');
  const inner = section?.querySelector<HTMLElement>('.dv65-reveal__inner');
  if (!section || !scene || !stage || !content || !headline || !reveal || !inner) return () => {};

  // A data attribute, not a class: React owns the section's className and rewrites it.
  section.dataset.staged = '';
  const cleanups: Array<() => void> = [() => delete section.dataset.staged];

  // ── The headline's own sequence, played as it arrives (rewound going back up). ──
  const words = Array.from(headline.querySelectorAll<HTMLElement>('.dv67-w > span'));
  const big = headline.querySelector<HTMLElement>('.dv67-big');
  const labels = Array.from(content.querySelectorAll<HTMLElement>('.dv65-intro__label'));
  const unMask = headline.querySelector<HTMLElement>('.dv65-un');
  const [u, n] = Array.from(headline.querySelectorAll<HTMLElement>('.dv67-l > span'));
  const is = headline.querySelector<HTMLElement>('.dv65-is');
  const written = headline.querySelector<HTMLElement>('.dv65-written');
  const ring = headline.querySelector<SVGPathElement>('.dv65-ellipse path');
  // "is" and "written." each travel half of the gap "UN" leaves, so the line stays centred.
  const half = () => (unMask?.offsetWidth ?? 0) / 2;
  // Where "unwritten" sits inside the stage (layout only, so its own transform never counts).
  const offsetIn = (element: HTMLElement) => {
    let left = 0;
    let top = 0;
    for (let node: HTMLElement | null = element; node && node !== stage;) {
      left += node.offsetLeft;
      top += node.offsetTop;
      node = node.offsetParent as HTMLElement | null;
    }
    return { left, top };
  };

  gsap.set(words, { yPercent: 115 });
  gsap.set(labels, { autoAlpha: 0, y: 14 });
  if (big) gsap.set(big, { autoAlpha: 0 });
  if (ring) gsap.set(ring, { drawSVG: '0%' });

  let played = false;
  const entry = gsap.timeline({
    paused: true,
    onComplete: () => {
      played = true;
      follow();
    },
    onReverseComplete: () => {
      played = false;
    },
    scrollTrigger: {
      trigger: scene,
      start: mobile ? 'top 30%' : 'top 25%',
      toggleActions: 'play none none reverse',
      onLeaveBack: () => {
        played = false;
      },
    },
  });

  if (big) {
    // "Unwritten" fills the screen, then settles into its place in the line.
    entry.fromTo(
      big,
      {
        x: () => stage.clientWidth / 2 - (offsetIn(big).left + big.offsetWidth / 2),
        y: () => stage.clientHeight / 2 - (offsetIn(big).top + big.offsetHeight / 2),
        scale: () => Math.min(6, (stage.clientWidth * 0.94) / Math.max(1, big.offsetWidth)),
        autoAlpha: 0,
      },
      {
        keyframes: [
          { autoAlpha: 1, duration: 0.35, ease: 'none' },
          { x: 0, y: 0, scale: 1, duration: 1.45, ease: 'expo.inOut' },
        ],
        transformOrigin: '50% 50%',
        immediateRender: false,
      },
      0,
    );
  }
  // The rest of the line rises word by word around it as it lands.
  entry.to(words, { yPercent: 0, duration: 0.9, ease: 'power3.out', stagger: 0.1 }, 1.15);
  entry.to(labels, { autoAlpha: 1, y: 0, duration: 0.8, ease: LANDING_EASE, stagger: 0.1 }, 1.7);
  // N leaves first, then U; "is written." eases together over the same moment, starting
  // just after N so nothing ever overlaps.
  if (n) entry.to(n, { yPercent: 120, duration: 0.6, ease: 'power3.in' }, 2.75);
  if (u) entry.to(u, { yPercent: 120, duration: 0.6, ease: 'power3.in' }, 2.91);
  if (is && written)
    entry
      .to(is, { x: () => half(), duration: 1.25, ease: 'power2.inOut' }, 2.97)
      .to(written, { x: () => -half(), duration: 1.25, ease: 'power2.inOut' }, 2.97);
  if (ring) entry.to(ring, { drawSVG: '100%', duration: 1.35, ease: 'power2.inOut' }, 4.15);

  // ── Then scrolling wipes the headline screen away with a wave, uncovering the demo. ──
  const canvas = stage.querySelector<HTMLCanvasElement>('.dv65-curtain');
  const bg = getComputedStyle(section).backgroundColor || '#0f1114';
  const curtain = canvas
    ? createRevealCurtain(
        canvas,
        { bg, glow: '#9b2bd0', lip: '#e05bb5' },
        {
          cell: 46,
          // The section's 46px hover grid carries on under the curtain.
          offset: () => {
            const box = canvas.getBoundingClientRect();
            const base = section.getBoundingClientRect();
            return { x: box.left - base.left, y: box.top - base.top };
          },
        },
      )
    : null;
  if (curtain) cleanups.push(() => curtain.dispose());

  const shown = { p: 0 };
  let target = 0;
  const apply = () => {
    const p = shown.p;
    // The demo exists only once the wave starts moving; until then the grid stays live.
    reveal.style.visibility = p > 0 ? 'visible' : 'hidden';
    curtain?.set(p, Math.sin(Math.min(1, p) * Math.PI));
    // The headline lifts away and fades as the wave climbs toward it.
    // (gone before the crest reaches it, so it never hangs over the uncovered demo).
    const lift = gsap.parseEase('power1.in')(gsap.utils.clamp(0, 1, (p - 0.03) / 0.37));
    gsap.set(content, { y: -lift * innerHeight * 0.3, autoAlpha: 1 - lift });
  };
  let chase: gsap.core.Tween | null = null;
  // The wave only follows the scroll once the headline has played (or the scroll has gone
  // past the whole scene); it eases after the scroll, so a fast flick never jumps.
  const follow = () => {
    const goal = played || target >= 1 ? target : 0;
    if (goal === shown.p) return;
    chase?.kill();
    chase = gsap.to(shown, {
      p: goal,
      duration: Math.max(0.35, Math.abs(goal - shown.p) * 1.3),
      ease: 'sine.out',
      onUpdate: apply,
    });
  };
  apply();
  ScrollTrigger.create({
    trigger: scene,
    start: () => `top+=${innerHeight * (mobile ? 0.15 : 0.25)} top`,
    end: () => `top+=${innerHeight * (mobile ? 0.95 : 1.15)} top`,
    invalidateOnRefresh: true,
    onUpdate: (self) => {
      target = self.progress;
      follow();
    },
    onRefresh: (self) => {
      target = self.progress;
      follow();
    },
  });
  cleanups.push(() => {
    chase?.kill();
    reveal.style.removeProperty('visibility');
  });

  // The demo leaves as the section scrolls out.
  gsap.to(inner, {
    y: mobile ? -30 : -70,
    autoAlpha: 0,
    ease: 'sine.in',
    force3D: true,
    scrollTrigger: {
      trigger: scene,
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
