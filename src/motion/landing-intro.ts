import { gsap } from 'gsap';
import { DrawSVGPlugin } from 'gsap/DrawSVGPlugin';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { createRevealCurtain } from './reveal-curtain';
import { LANDING_EASE } from './landing-text';

gsap.registerPlugin(ScrollTrigger, DrawSVGPlugin);

/**
 * The Action section's opening. A headline screen lies over the pinned demo:
 * "The next moment is unwritten." rises word by word out of masks; then "N" and "U"
 * drop out, "is written." closes the gap and a pen ring is drawn round "written".
 * Only once that has played does scrolling move a liquid wave up the whole screen,
 * wiping the headline screen away to uncover the demo beneath. Must run inside the
 * landing's gsap.context; returns the cleanup for what the context cannot revert.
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
  const labels = Array.from(stage.querySelectorAll<HTMLElement>('.dv65-intro__label'));
  const unMask = headline.querySelector<HTMLElement>('.dv65-un');
  const [u, n] = Array.from(headline.querySelectorAll<HTMLElement>('.dv67-l > span'));
  const is = headline.querySelector<HTMLElement>('.dv65-is');
  const written = headline.querySelector<HTMLElement>('.dv65-written');
  const ring = headline.querySelector<SVGPathElement>('.dv65-ellipse path');
  // "is" and "written." each travel half of the gap "UN" leaves, so the line stays centred.
  const half = () => (unMask?.offsetWidth ?? 0) / 2;

  gsap.set(words, { yPercent: 115 });
  gsap.set(labels, { autoAlpha: 0, y: 14 });
  if (big) gsap.set(big, { yPercent: 115, clipPath: 'inset(-10% -5% 100% -5%)' });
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
  });
  const play = () => entry.timeScale(1).play();
  // Rewinds a little quicker than it writes, so scrolling back never waits on it.
  const rewind = () => {
    played = false;
    entry.timeScale(1.5).reverse();
  };
  // Plays as the headline arrives; rewinds as soon as the scroll goes back up out of the
  // pinned headline screen (and again, if it was replayed, once above the section).
  ScrollTrigger.create({
    trigger: scene,
    start: mobile ? 'top 30%' : 'top 25%',
    onEnter: play,
    onLeaveBack: rewind,
  });
  ScrollTrigger.create({ trigger: scene, start: 'top top', onEnter: play, onLeaveBack: rewind });

  // Word by word out of their masks; "unwritten" rises last the same way. Its mask is a
  // clip that opens as it rises and is dropped after, so the ring can reach past it later.
  entry.to(words, { yPercent: 0, duration: 0.9, ease: 'power3.out', stagger: 0.1 }, 0);
  if (big)
    entry
      .to(
        big,
        {
          yPercent: 0,
          clipPath: 'inset(-10% -5% -10% -5%)',
          duration: 0.9,
          ease: 'power3.out',
        },
        words.length * 0.1,
      )
      .set(big, { clipPath: 'none' }, words.length * 0.1 + 0.95);
  entry.to(labels, { autoAlpha: 1, y: 0, duration: 0.8, ease: LANDING_EASE, stagger: 0.1 }, 0.6);
  // U leaves first, then N, each dropping just past its mask's baseline clip; "is written."
  // eases together over the same moment, starting just after U so nothing ever overlaps.
  if (u) entry.to(u, { yPercent: 86, duration: 0.5, ease: 'power3.in' }, 1.75);
  if (n) entry.to(n, { yPercent: 86, duration: 0.5, ease: 'power3.in' }, 1.89);
  if (is && written)
    entry
      .to(is, { x: () => half(), duration: 1.1, ease: 'power2.inOut' }, 1.95)
      .to(written, { x: () => -half(), duration: 1.1, ease: 'power2.inOut' }, 1.95);
  // The pen starts as soon as the letters are gone, while the words are still settling.
  if (ring) entry.to(ring, { drawSVG: '100%', duration: 1.3, ease: 'power2.inOut' }, 2.42);

  // ── Then scrolling wipes the headline screen away with a wave, uncovering the demo. ──
  const canvas = stage.querySelector<HTMLCanvasElement>('.dv65-curtain');
  // Everything on the headline screen that the wave wipes away.
  const wiped = [content, ...labels];
  const gone = new Set<HTMLElement>();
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
        // The headline stays put and is cut along the liquid's edge as the wave climbs
        // through it, so the wave alone wipes it away.
        (edge) => {
          const box = canvas.getBoundingClientRect();
          for (const piece of wiped) {
            if (gone.has(piece)) continue;
            const own = piece.getBoundingClientRect();
            const dx = own.left - box.left;
            const dy = box.top - own.top;
            const width = own.width;
            const points = [`${-0.25 * width}px -100vh`, `${1.25 * width}px -100vh`];
            for (let i = 32; i >= 0; i -= 1) {
              const x = -0.25 * width + (1.5 * width * i) / 32;
              points.push(`${x.toFixed(1)}px ${(edge(x + dx) + dy).toFixed(1)}px`);
            }
            piece.style.clipPath = `polygon(${points.join(', ')})`;
          }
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
    // At rest the headline is whole, and once the wave has passed it is gone; in between
    // the curtain cuts it frame by frame.
    // Anything the wave (crest and all) has fully passed stays hidden outright, so nothing
    // from the headline screen can ever show over the demo.
    const crest = (1.12 - 1.3 * Math.min(1, p)) * innerHeight + 120;
    const stageTop = stage.getBoundingClientRect().top;
    for (const piece of wiped) {
      const passed = p >= 1 || (p > 0 && crest < piece.getBoundingClientRect().top - stageTop);
      if (passed) {
        gone.add(piece);
        piece.style.clipPath = 'inset(0 0 100% 0)';
      } else {
        gone.delete(piece);
        if (p <= 0) piece.style.removeProperty('clip-path');
      }
    }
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
    wiped.forEach((piece) => piece.style.removeProperty('clip-path'));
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
