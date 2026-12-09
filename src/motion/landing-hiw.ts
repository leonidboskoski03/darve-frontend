import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { CustomEase } from 'gsap/CustomEase';
import { CustomWiggle } from 'gsap/CustomWiggle';
import { LANDING_EASE, LANDING_EASE_IN_OUT, maskRevealLines } from './landing-text';

gsap.registerPlugin(ScrollTrigger, CustomEase, CustomWiggle);

/*
 * How It Works build-up. Each step's DOM scene (features/landing/hiw-scenes.tsx) is
 * rewound to empty and assembled piece by piece while its stage scrolls through the
 * viewport — scrubbed, so the build follows the reader's scroll like an agent putting a
 * screen together. Counters write text through proxies, so scrolling back un-builds
 * cleanly; the returned restore puts every rewritten text back for reduced motion.
 * Presentation only: no business side effects hang off any of it.
 */

const SHAKE = 'dv-shake';
let shakeEase = '';
function shake() {
  if (!shakeEase) {
    CustomWiggle.create(SHAKE, { wiggles: 6, type: 'easeOut' });
    shakeEase = SHAKE;
  }
  return shakeEase;
}

type Hooks = {
  one: (hook: string) => HTMLElement | null;
  all: (hook: string) => HTMLElement[];
};

function hooks(root: ParentNode): Hooks {
  return {
    one: (hook) => root.querySelector<HTMLElement>(`[data-hiw="${hook}"]`),
    all: (hook) => Array.from(root.querySelectorAll<HTMLElement>(`[data-hiw="${hook}"]`)),
  };
}

type Build = {
  tl: gsap.core.Timeline;
  blur: (px: number) => string;
  restore: Array<() => void>;
};

/** Hidden → shown with blur, lift and fade: the default "piece arrives" move. */
function arrive(
  build: Build,
  targets: gsap.TweenTarget,
  position: gsap.Position,
  vars: gsap.TweenVars = {},
  from: gsap.TweenVars = {},
) {
  build.tl.fromTo(
    targets,
    { autoAlpha: 0, y: 18, filter: build.blur(10), ...from },
    {
      autoAlpha: 1,
      y: 0,
      x: 0,
      filter: build.blur(0),
      duration: 0.6,
      ease: LANDING_EASE,
      stagger: 0.14,
      ...vars,
    },
    position,
  );
}

/** A number that steps through values on the timeline; text is restored on revert. */
function counter(
  build: Build,
  element: HTMLElement | null,
  steps: readonly number[],
  positions: readonly gsap.Position[],
  format: (value: number) => string,
  duration = 0.5,
  ease: string = LANDING_EASE_IN_OUT,
) {
  if (!element || steps.length < 2) return;
  const original = element.textContent;
  build.restore.push(() => {
    element.textContent = original;
  });
  const proxy = { value: steps[0]! };
  element.textContent = format(proxy.value);
  steps.slice(1).forEach((value, index) => {
    build.tl.to(
      proxy,
      {
        value,
        duration,
        ease,
        onUpdate: () => {
          element.textContent = format(proxy.value);
        },
      },
      positions[index],
    );
  });
}

/** Quick light-strike on a button: a shine sweeps across while it flickers bright. */
function lightning(build: Build, button: HTMLElement | null, position: gsap.Position) {
  if (!button) return;
  const shine = button.querySelector<HTMLElement>('[data-hiw="shine"]');
  if (shine) {
    build.tl.fromTo(
      shine,
      { xPercent: -180, autoAlpha: 1 },
      { xPercent: 320, autoAlpha: 1, duration: 0.55, ease: LANDING_EASE_IN_OUT },
      position,
    );
  }
  build.tl.to(
    button,
    {
      keyframes: [
        { filter: `brightness(1.9) ${build.blur(1.2)}`, scale: 1.06, duration: 0.07 },
        { filter: `brightness(1) ${build.blur(0)}`, scale: 1, duration: 0.07 },
        { filter: `brightness(1.55) ${build.blur(0.6)}`, duration: 0.06 },
        { filter: `brightness(1) ${build.blur(0)}`, duration: 0.24 },
      ],
      ease: LANDING_EASE,
    },
    position,
  );
}

function collectScene(scene: HTMLElement, build: Build) {
  const { one, all } = hooks(scene);
  const { tl } = build;
  const card = one('card');
  const chat = one('chat');
  const ring = one('ring');
  const ringWrap = one('ring-wrap');

  arrive(
    build,
    card,
    0,
    { duration: 1, rotation: 0, scale: 1 },
    {
      y: 60,
      rotation: -5,
      scale: 0.93,
      filter: build.blur(16),
    },
  );
  tl.to(card, { rotation: 1.8, ease: shake(), duration: 0.7 }, 0.85);
  arrive(build, all('bit').slice(0, 2), 0.5);
  arrive(build, ringWrap, 0.8, { scale: 1, duration: 0.8 }, { scale: 0.7, y: 0 });
  // The ring draws itself full, then drains as the round counts 60 → 42.
  if (ring) {
    tl.fromTo(
      ring,
      { strokeDashoffset: 60 },
      { strokeDashoffset: 0, duration: 0.9, ease: LANDING_EASE_IN_OUT },
      0.9,
    );
    tl.to(ring, { strokeDashoffset: 18, duration: 7.4, ease: 'none' }, 1.9);
  }
  counter(
    build,
    one('seconds'),
    [60, 42],
    [1.9],
    (value) => String(Math.round(value)),
    7.4,
    'none',
  );
  arrive(build, all('bit').slice(2), 1.4);

  arrive(
    build,
    chat,
    1.6,
    { duration: 1, rotation: 0, scale: 1 },
    {
      x: 90,
      y: 30,
      rotation: 9,
      scale: 1.05,
      filter: build.blur(18),
    },
  );
  tl.to(chat, { x: 7, ease: shake(), duration: 0.6 }, 2.5);
  arrive(build, all('chat-bit'), 2.2);

  // Chat lines land one by one at the bottom of the feed; older lines scroll up and out.
  const ideas = one('ideas');
  const ideaSteps: number[] = [0];
  const ideaPositions: number[] = [];
  all('msg').forEach((message, index) => {
    const at = 2.9 + index * 0.85;
    tl.fromTo(
      message,
      { height: 0, autoAlpha: 0, y: 12, filter: build.blur(6) },
      {
        height: 'auto',
        autoAlpha: 1,
        y: 0,
        filter: build.blur(0),
        duration: 0.5,
        ease: LANDING_EASE,
      },
      at,
    );
    if (message.dataset.idea) {
      ideaSteps.push(ideaSteps.length);
      ideaPositions.push(at + 0.25);
      if (ideas)
        tl.to(
          ideas,
          { scale: 1.45, duration: 0.12, yoyo: true, repeat: 1, ease: LANDING_EASE },
          at + 0.25,
        );
    }
  });
  counter(build, ideas, ideaSteps, ideaPositions, (value) => String(Math.round(value)), 0.2);
}

function reviewScene(scene: HTMLElement, build: Build) {
  const { one, all } = hooks(scene);
  const { tl } = build;
  const card = one('card');
  const reject = one('reject');
  const scan = one('scan');

  arrive(
    build,
    card,
    0,
    { duration: 1, rotation: 0, scale: 1 },
    {
      y: 50,
      rotation: -3,
      scale: 0.95,
      filter: build.blur(16),
    },
  );
  tl.to(card, { rotation: -1.4, ease: shake(), duration: 0.7 }, 0.85);
  arrive(build, all('bit').slice(0, 2), 0.5);

  // Darve's review pass sweeps the list; each idea resolves as the scan crosses it.
  if (scan) {
    tl.fromTo(
      scan,
      { top: '8%', autoAlpha: 0 },
      { top: '96%', autoAlpha: 1, duration: 4, ease: LANDING_EASE_IN_OUT },
      1,
    );
    tl.to(scan, { autoAlpha: 0, duration: 0.4 }, 5);
  }
  const rows = all('row');
  const labels = all('bit').slice(2);
  rows.forEach((row, index) => {
    const at = 1.3 + index * 0.9;
    arrive(build, row, at, { duration: 0.55 }, { x: -16, y: 8 });
    if (index === 3) arrive(build, labels, at - 0.25);
    lightning(build, row.querySelector<HTMLElement>('[data-hiw="accept"]'), at + 0.45);
  });

  if (reject) {
    arrive(
      build,
      reject,
      5,
      { duration: 0.85, rotation: 0, scale: 1, ease: 'power1.in' },
      {
        x: 110,
        y: 50,
        rotation: 12,
        scale: 1.12,
        filter: build.blur(20),
      },
    );
    tl.to(reject, { x: 12, ease: shake(), duration: 0.8 }, 5.85);
  }
  const strike = one('strike');
  if (strike)
    tl.fromTo(strike, { scaleX: 0 }, { scaleX: 1, duration: 0.6, ease: LANDING_EASE }, 6.1);
  arrive(
    build,
    one('unsafe'),
    6.5,
    { scale: 1, rotation: 0, duration: 0.4, ease: 'power1.in' },
    {
      scale: 2.3,
      rotation: -14,
      y: 0,
    },
  );
  if (reject) tl.to(reject, { rotation: -1.5, ease: shake(), duration: 0.5 }, 6.9);
}

function configureScene(scene: HTMLElement, build: Build) {
  const { one, all } = hooks(scene);
  const { tl } = build;
  const ghost = one('ghost');
  const modal = one('card');

  if (ghost) {
    tl.fromTo(
      ghost,
      { autoAlpha: 0, y: 24 },
      { autoAlpha: 0.9, y: 0, duration: 0.7, ease: LANDING_EASE },
      0,
    );
    tl.to(
      ghost,
      { autoAlpha: 0.32, scale: 0.97, filter: build.blur(2), duration: 0.8, ease: LANDING_EASE },
      0.9,
    );
  }
  arrive(
    build,
    modal,
    0.9,
    { duration: 1, rotation: 0, scale: 1 },
    {
      y: 70,
      rotation: 5,
      scale: 0.9,
      filter: build.blur(18),
    },
  );
  tl.to(modal, { rotation: -1.6, ease: shake(), duration: 0.7 }, 1.75);
  arrive(build, all('part'), 1.5, { stagger: 0.32 });

  // Freedom to choose: the goal is typed up, overshot, settled; the window hops before landing.
  const goal = one('goal');
  const goalSteps = (goal?.dataset.steps ?? '').split(',').map(Number).filter(Number.isFinite);
  counter(build, goal, goalSteps, [3.8, 5.2], (value) => value.toFixed(2), 0.9);

  const chipOn = one('chip-on');
  const chips = all('chip');
  const path = (chipOn?.dataset.path ?? '').split(',').map(Number);
  const finalChip = chips[1];
  if (chipOn && finalChip && path.length) {
    const dx = (index: number) => () => (chips[index]?.offsetLeft ?? 0) - finalChip.offsetLeft;
    tl.fromTo(
      chipOn,
      { x: dx(path[0]!) },
      { x: dx(path[1]!), duration: 0.75, ease: LANDING_EASE_IN_OUT },
      6,
    );
    tl.to(chipOn, { x: dx(path[2]!), duration: 0.75, ease: LANDING_EASE_IN_OUT }, 7);
    tl.to(chipOn, { rotation: 3, ease: shake(), duration: 0.5 }, 7.7);
  }
  const review = one('review');
  lightning(build, review, 8.3);
  if (review)
    tl.to(review, { scale: 0.95, duration: 0.14, yoyo: true, repeat: 1, ease: LANDING_EASE }, 8.65);
}

function fundScene(scene: HTMLElement, build: Build) {
  const { one, all } = hooks(scene);
  const { tl } = build;
  const card = one('card');
  const phone = one('phone');
  const flash = one('flash');
  const sparks = one('sparks')?.querySelectorAll('i');
  const bar = one('bar');
  const phoneBar = one('phone-bar');
  const goal = Number(bar?.dataset.goal ?? 50);
  const raisedEl = one('raised');
  const steps = (raisedEl?.dataset.steps ?? '').split(',').map(Number).filter(Number.isFinite);

  arrive(
    build,
    card,
    0,
    { duration: 1, rotation: 0, scale: 1 },
    {
      y: 50,
      rotation: -4,
      scale: 0.92,
      filter: build.blur(18),
    },
  );
  tl.to(card, { rotation: 1.4, ease: shake(), duration: 0.6 }, 0.85);
  arrive(build, all('bit'), 0.4, { stagger: 0.12 });
  const cells = all('qr-cell');
  if (cells.length) {
    tl.fromTo(
      cells,
      { scale: 0, autoAlpha: 0 },
      {
        scale: 1,
        autoAlpha: 1,
        duration: 0.3,
        ease: LANDING_EASE,
        stagger: { each: 0.012, from: 'random' },
      },
      0.9,
    );
  }
  counter(
    build,
    one('clock'),
    [532, 520],
    [0.2],
    (value) => {
      const seconds = Math.round(value);
      return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    },
    9.4,
    'none',
  );

  if (phone) {
    arrive(
      build,
      phone,
      1.2,
      { duration: 1.1, rotation: 0 },
      { y: 150, rotation: 16, filter: build.blur(16) },
    );
    tl.to(phone, { rotation: -2.5, ease: shake(), duration: 0.7 }, 2.2);
  }
  arrive(build, all('phone-bit'), 1.8, { stagger: 0.1 });
  const pick = one('phone-pick');
  if (pick)
    tl.to(pick, { scale: 1.18, duration: 0.15, yoyo: true, repeat: 1, ease: LANDING_EASE }, 3.2);
  const fund = one('fund');
  arrive(build, fund, 2.6, { scale: 1 }, { scale: 0.9 });
  lightning(build, fund, 3.6);
  if (fund)
    tl.to(fund, { scale: 0.93, duration: 0.14, yoyo: true, repeat: 1, ease: LANDING_EASE }, 3.85);

  // Bars start at the first step; each landing tip pushes them on.
  const startShare = (steps[0] ?? 0) / goal;
  if (bar)
    tl.fromTo(bar, { scaleX: 0 }, { scaleX: startShare, duration: 0.8, ease: LANDING_EASE }, 0.9);
  if (phoneBar)
    tl.fromTo(
      phoneBar,
      { scaleX: 0 },
      { scaleX: startShare, duration: 0.8, ease: LANDING_EASE },
      2.2,
    );

  const landings: number[] = [];
  all('tip').forEach((tip, index) => {
    const at = 4.3 + index * 1.45;
    const land = at + 0.75;
    landings.push(land);
    // Tips streak in from the phone side, out of focus, and slam into place.
    tl.fromTo(
      tip,
      {
        autoAlpha: 0,
        x: () => scene.clientWidth * (0.62 - index * 0.1),
        y: () => -scene.clientHeight * (0.3 - index * 0.08),
        scale: 1.7,
        rotation: -16 + index * 10,
        filter: build.blur(22),
      },
      {
        autoAlpha: 1,
        x: 0,
        y: 0,
        scale: 1,
        rotation: 0,
        filter: build.blur(0),
        duration: 0.75,
        ease: 'power1.in',
      },
      at,
    );
    tl.to(tip, { rotation: index % 2 ? 4 : -4, ease: shake(), duration: 0.55 }, land);
    if (flash) {
      tl.to(
        flash,
        {
          keyframes: [
            { autoAlpha: 0.95, scale: 1.08, duration: 0.1 },
            { autoAlpha: 0, scale: 1.45, duration: 0.42 },
          ],
          ease: LANDING_EASE,
        },
        land - 0.04,
      );
    }
    if (sparks?.length) {
      tl.to(
        sparks,
        {
          keyframes: [
            { scaleX: 0, autoAlpha: 1, duration: 0.01 },
            { scaleX: 1, duration: 0.18 },
            { autoAlpha: 0, duration: 0.3 },
          ],
          ease: LANDING_EASE,
        },
        land,
      );
    }
    if (card) tl.to(card, { x: 9, ease: shake(), duration: 0.5 }, land);
    const share = (steps[index + 1] ?? goal) / goal;
    if (bar) tl.to(bar, { scaleX: share, duration: 0.5, ease: LANDING_EASE }, land);
    if (phoneBar) tl.to(phoneBar, { scaleX: share, duration: 0.5, ease: LANDING_EASE }, land);
  });

  counter(build, raisedEl, steps, landings, (value) => value.toFixed(2), 0.5);
  counter(build, one('phone-raised'), steps, landings, (value) => `€${value.toFixed(2)}`, 0.5);

  // Goal hit: one big strike of light, the stamp drops, the card holds its glow.
  const done = (landings[landings.length - 1] ?? 7) + 0.55;
  if (flash) {
    tl.to(
      flash,
      {
        keyframes: [
          { autoAlpha: 1, scale: 1.3, duration: 0.14 },
          { autoAlpha: 0, scale: 2.1, duration: 0.6 },
        ],
        ease: LANDING_EASE,
      },
      done,
    );
  }
  arrive(
    build,
    one('funded'),
    done + 0.05,
    { scale: 1, rotation: -6, duration: 0.45, ease: 'power1.in' },
    {
      scale: 2.6,
      rotation: -18,
      y: 0,
    },
  );
  if (card) {
    tl.fromTo(
      card,
      { '--hs-glow': 0 },
      { '--hs-glow': 1, duration: 0.7, ease: LANDING_EASE },
      done,
    );
    tl.to(card, { rotation: -1.2, ease: shake(), duration: 0.6 }, done + 0.4);
  }
}

const SCENES: Record<string, (scene: HTMLElement, build: Build) => void> = {
  collect: collectScene,
  review: reviewScene,
  configure: configureScene,
  fund: fundScene,
};

/**
 * Builds every How It Works scene and the step copy reveals. Call inside the landing's
 * gsap.context; call the returned function after reverting that context.
 */
export function buildHowItWorks(root: HTMLElement, mobile: boolean) {
  const restore: Array<() => void> = [];
  // Phones get half the blur: same look, a fraction of the filter cost.
  const blur = (px: number) => `blur(${mobile ? px / 2 : px}px)`;

  const heading = root.querySelector('.dv63-heading h2');
  if (heading)
    restore.push(maskRevealLines(heading, { trigger: heading, start: 'top 85%', stagger: 0.12 }));

  root.querySelectorAll<HTMLElement>('.dv63-item').forEach((item) => {
    // Copy rises the moment the timeline fill reaches this step's dot (52% of the viewport).
    const copy = Array.from(item.querySelectorAll<HTMLElement>('[data-hiw="copy"]'));
    // Same anchor as the dot: the STEP marker, or the title where phones hide the marker.
    const marker = [
      item.querySelector<HTMLElement>('.dv63-marker'),
      item.querySelector<HTMLElement>('.dv63-copy h3'),
    ].find((element) => element && element.offsetHeight > 0);
    if (copy.length && marker)
      restore.push(maskRevealLines(copy, { trigger: marker, start: 'center 52%' }));

    const stage = item.querySelector<HTMLElement>('.hiw-stage');
    const scene = stage?.querySelector<HTMLElement>('.hs-scene');
    const kind = scene
      ? [...scene.classList].find((name) => name.startsWith('hs-scene--'))
      : undefined;
    const builder = kind ? SCENES[kind.replace('hs-scene--', '')] : undefined;
    if (!stage || !scene || !builder) return;

    const tl = gsap.timeline({
      defaults: { overwrite: false },
      scrollTrigger: {
        trigger: stage,
        start: mobile ? 'top 95%' : 'top 88%',
        end: mobile ? 'center 50%' : 'center 42%',
        scrub: mobile ? 0.6 : 0.9,
        invalidateOnRefresh: true,
      },
    });
    builder(scene, { tl, blur, restore });
    // Ambient loops (live dot, ring glow, caret) only run while the stage is on screen.
    ScrollTrigger.create({
      trigger: stage,
      start: 'top bottom',
      end: 'bottom top',
      toggleClass: { targets: scene, className: 'is-live' },
    });
  });

  return () => {
    restore.forEach((undo) => undo());
  };
}
