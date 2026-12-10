import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';

gsap.registerPlugin(ScrollTrigger, SplitText);

/** Quadratic ease-out (GSAP power1) — the landing's one easing voice. */
export const LANDING_EASE = 'power1.out';
export const LANDING_EASE_IN_OUT = 'power1.inOut';

/* Every reveal re-splits after fonts load and on resize; one batched refresh covers them all. */
let refreshQueued = 0;
function queueRefresh() {
  if (refreshQueued) return;
  refreshQueued = window.setTimeout(() => {
    refreshQueued = 0;
    ScrollTrigger.refresh();
  }, 120);
}

type MaskRevealOptions = {
  trigger: Element;
  /** A ScrollTrigger start: a string, or a function returning an absolute scroll position. */
  start?: ScrollTrigger.Vars['start'];
  stagger?: number;
  delay?: number;
  /** Play forward on enter; by default it also rewinds when scrolled back above the start. */
  once?: boolean;
};

/**
 * Masked line reveal: the targets are split into lines, each line sits in its own
 * overflow-clipped wrapper, and the text rides up from below the wrapper's edge in a
 * stagger. Lines are re-measured after web fonts load and when the text width changes,
 * so they always match the real wrap. Returns a disposer that restores the original markup;
 * the caller runs it on cleanup (re-splits happen outside any gsap.context).
 */
export function maskRevealLines(targets: Element | Element[], options: MaskRevealOptions) {
  const list = (Array.isArray(targets) ? targets : [targets]).filter(Boolean) as HTMLElement[];
  if (!list.length) return () => {};
  let split: SplitText | null = null;
  let reveal: gsap.core.Tween | null = null;
  let width = -1;
  let alive = true;

  const teardown = () => {
    reveal?.scrollTrigger?.kill();
    reveal?.kill();
    reveal = null;
    split?.revert();
    split = null;
  };

  const build = () => {
    if (!alive) return;
    teardown();
    width = list[0]!.clientWidth;
    // aria 'none': the split lines keep the real text, so the accessible name stays intact.
    split = SplitText.create(list, {
      type: 'lines',
      mask: 'lines',
      linesClass: 'dv-line',
      aria: 'none',
    });
    reveal = gsap.from(split.lines, {
      yPercent: 118,
      rotate: 1.2,
      transformOrigin: '0% 100%',
      duration: 0.95,
      ease: LANDING_EASE,
      stagger: options.stagger ?? 0.085,
      delay: options.delay ?? 0,
      scrollTrigger: {
        trigger: options.trigger,
        start: options.start ?? 'top 82%',
        toggleActions: options.once ? 'play none none none' : 'play none none reverse',
      },
    });
  };

  let timer = 0;
  const onResize = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      if (list[0]!.clientWidth === width) return;
      build();
      queueRefresh();
    }, 180);
  };

  build();
  void document.fonts?.ready.then(() => {
    if (!alive) return;
    build();
    queueRefresh();
  });
  window.addEventListener('resize', onResize, { passive: true });

  return () => {
    alive = false;
    window.clearTimeout(timer);
    window.removeEventListener('resize', onResize);
    teardown();
  };
}

/**
 * Load-time word reveal for the hero: every word rises out of its own clipped wrapper,
 * line after line. Words (not characters) keep the display face's kerning intact.
 * Returns a disposer that restores the original markup.
 */
export function maskRevealWords(groups: HTMLElement[][], options: { delay?: number } = {}) {
  const splits: SplitText[] = [];
  const tl = gsap.timeline({ delay: options.delay ?? 0.1 });
  let at = 0;
  groups.forEach((lines) => {
    lines.forEach((line) => {
      const split = SplitText.create(line, {
        type: 'words',
        mask: 'words',
        wordsClass: 'dv-word',
        aria: 'none',
      });
      splits.push(split);
      tl.from(
        split.words,
        {
          yPercent: 115,
          rotate: 2,
          transformOrigin: '0% 100%',
          duration: 1.1,
          ease: LANDING_EASE,
          stagger: 0.08,
        },
        at,
      );
      at += 0.16;
    });
    at += 0.12;
  });
  return () => {
    tl.kill();
    splits.forEach((split) => split.revert());
  };
}
