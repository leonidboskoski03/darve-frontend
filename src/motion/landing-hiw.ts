import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { CustomEase } from 'gsap/CustomEase';
import { CustomWiggle } from 'gsap/CustomWiggle';
import { LANDING_EASE, LANDING_EASE_IN_OUT, maskRevealLines } from './landing-text';

gsap.registerPlugin(ScrollTrigger, CustomEase, CustomWiggle);

/*
 * How It Works build-up. Each step's DOM scene (features/landing/hiw-scenes.tsx) is
 * rewound to empty and assembled piece by piece while the reader scrolls. The step pins
 * once it is centred, so the build plays out in front of the reader instead of racing past
 * them. Scrubbed, so scrolling back un-builds cleanly; counters write text through proxies
 * and the returned restore puts every rewritten text back for reduced motion.
 * Presentation only: no business side effects hang off any of it.
 */

const SETTLE = 'dv-settle';
let settleEase = '';
/** A gentle two-beat settle after a piece lands — a nudge, not a shake. */
function settle() {
  if (!settleEase) {
    CustomWiggle.create(SETTLE, { wiggles: 2, type: 'easeOut' });
    settleEase = SETTLE;
  }
  return settleEase;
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
  /** Clock-driven loops (not scroll): played while the scene is on screen, paused otherwise. */
  live: gsap.core.Timeline[];
};

/** Offset of an element inside an ancestor, in the ancestor's own (untransformed) pixels. */
function offsetWithin(element: HTMLElement, ancestor: HTMLElement) {
  let x = 0;
  let y = 0;
  let node: HTMLElement | null = element;
  while (node && node !== ancestor) {
    x += node.offsetLeft;
    y += node.offsetTop;
    node = node.offsetParent as HTMLElement | null;
  }
  return { x, y };
}

/** Hidden → shown with a soft blur, lift and fade: the default "piece arrives" move. */
function arrive(
  build: Build,
  targets: gsap.TweenTarget,
  position: gsap.Position,
  vars: gsap.TweenVars = {},
  from: gsap.TweenVars = {},
) {
  build.tl.fromTo(
    targets,
    { autoAlpha: 0, y: 14, filter: build.blur(6), ...from },
    {
      autoAlpha: 1,
      y: 0,
      x: 0,
      filter: build.blur(0),
      duration: 0.7,
      ease: LANDING_EASE,
      stagger: 0.16,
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

/** A soft sheen glides across a button while it brightens a touch. */
function sheen(build: Build, button: HTMLElement | null, position: gsap.Position) {
  if (!button) return;
  const shine = button.querySelector<HTMLElement>('[data-hiw="shine"]');
  if (shine) {
    build.tl.fromTo(
      shine,
      { xPercent: -180, autoAlpha: 1 },
      { xPercent: 320, autoAlpha: 1, duration: 0.9, ease: LANDING_EASE_IN_OUT },
      position,
    );
  }
  build.tl.to(
    button,
    {
      keyframes: [
        { filter: 'brightness(1.22)', duration: 0.35 },
        { filter: 'brightness(1)', duration: 0.45 },
      ],
      ease: LANDING_EASE_IN_OUT,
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
    { duration: 1.1, rotation: 0, scale: 1 },
    { y: 44, rotation: -2.5, scale: 0.95, filter: build.blur(10) },
  );
  tl.to(card, { rotation: 0.5, ease: settle(), duration: 0.9 }, 1);
  arrive(build, all('bit').slice(0, 2), 0.6);
  arrive(build, ringWrap, 0.9, { scale: 1, duration: 0.9 }, { scale: 0.8, y: 0 });
  // The round runs on its own clock, not the scroll: the ring fills, then drains while the
  // seconds tick down from 30, and the round starts over.
  const seconds = one('seconds');
  if (ring && seconds) {
    const original = seconds.textContent;
    build.restore.push(() => {
      seconds.textContent = original;
    });
    const clock = { value: 30 };
    const round = gsap.timeline({ paused: true, repeat: -1, repeatDelay: 0.8 });
    round.fromTo(
      ring,
      { strokeDashoffset: 60 },
      { strokeDashoffset: 0, duration: 1.2, ease: LANDING_EASE_IN_OUT },
    );
    round.fromTo(
      clock,
      { value: 30 },
      {
        value: 0,
        duration: 30,
        ease: 'none',
        onUpdate: () => {
          seconds.textContent = String(Math.ceil(clock.value));
        },
      },
      1.2,
    );
    round.to(ring, { strokeDashoffset: 60, duration: 30, ease: 'none' }, 1.2);
    seconds.textContent = '30';
    build.live.push(round);
  }
  arrive(build, all('bit').slice(2), 1.5);

  arrive(
    build,
    chat,
    1.8,
    { duration: 1.1, rotation: 0, scale: 1 },
    { x: 60, y: 24, rotation: 4, scale: 1.02, filter: build.blur(10) },
  );
  tl.to(chat, { x: 2, ease: settle(), duration: 0.8 }, 2.8);
  arrive(build, all('chat-bit'), 2.4);

  // Chat lines land one by one at the bottom of the feed; older lines scroll up and out.
  const ideas = one('ideas');
  const ideaSteps: number[] = [0];
  const ideaPositions: number[] = [];
  all('msg').forEach((message, index) => {
    const at = 3.1 + index * 0.85;
    tl.fromTo(
      message,
      { height: 0, autoAlpha: 0, y: 10, filter: build.blur(4) },
      {
        height: 'auto',
        autoAlpha: 1,
        y: 0,
        filter: build.blur(0),
        duration: 0.55,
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
          { scale: 1.25, duration: 0.15, yoyo: true, repeat: 1, ease: LANDING_EASE_IN_OUT },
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
    { duration: 1.1, rotation: 0, scale: 1 },
    { y: 40, rotation: -1.5, scale: 0.96, filter: build.blur(10) },
  );
  tl.to(card, { rotation: -0.4, ease: settle(), duration: 0.9 }, 1);
  arrive(build, all('bit').slice(0, 2), 0.6);

  // Darve's review pass sweeps the list; each idea resolves as the scan crosses it.
  if (scan) {
    tl.fromTo(
      scan,
      { top: '8%', autoAlpha: 0 },
      { top: '96%', autoAlpha: 1, duration: 4, ease: LANDING_EASE_IN_OUT },
      1.1,
    );
    tl.to(scan, { autoAlpha: 0, duration: 0.5 }, 5.1);
  }
  const rows = all('row');
  const labels = all('bit').slice(2);
  rows.forEach((row, index) => {
    const at = 1.4 + index * 0.9;
    arrive(build, row, at, { duration: 0.65 }, { x: -12, y: 6 });
    // Each idea sits in the spotlight while Darve reviews it, then hands it on.
    tl.fromTo(
      row,
      { backgroundColor: 'rgba(208, 38, 155, 0)', boxShadow: '0 0 0px 0px rgba(208, 38, 155, 0)' },
      {
        keyframes: [
          {
            backgroundColor: 'rgba(208, 38, 155, 0.16)',
            boxShadow: '0 0 26px 2px rgba(208, 38, 155, 0.28)',
            duration: 0.4,
          },
          {
            backgroundColor: 'rgba(208, 38, 155, 0)',
            boxShadow: '0 0 0px 0px rgba(208, 38, 155, 0)',
            duration: 0.7,
          },
        ],
        ease: LANDING_EASE_IN_OUT,
      },
      at + 0.3,
    );
    if (index === 3) arrive(build, labels, at - 0.25);
    sheen(build, row.querySelector<HTMLElement>('[data-hiw="accept"]'), at + 0.5);
  });

  if (reject) {
    arrive(
      build,
      reject,
      5.2,
      { duration: 1, rotation: 0, scale: 1 },
      { x: 70, y: 30, rotation: 5, scale: 1.04, filter: build.blur(10) },
    );
    tl.to(reject, { x: 3, ease: settle(), duration: 0.8 }, 6.1);
  }
  const strike = one('strike');
  if (strike)
    tl.fromTo(strike, { scaleX: 0 }, { scaleX: 1, duration: 0.7, ease: LANDING_EASE }, 6.3);
  arrive(
    build,
    one('unsafe'),
    6.8,
    { scale: 1, rotation: 0, duration: 0.5 },
    { scale: 1.5, rotation: -8, y: 0 },
  );
}

/** Each pick lands like a drop: it falls onto the chip, a ripple rings out and a swirl of
 * magenta fills it while the previous pick drains. */
function dropPicks(scene: HTMLElement, build: Build, from: number) {
  const { one, all } = hooks(scene);
  const { tl } = build;
  const chips = all('chip');
  const drop = one('drop');
  const path = (drop?.dataset.path ?? '').split(',').map(Number);
  if (!drop || path.length !== 3 || !path.every((index) => chips[index])) return;
  const fills = chips.map((chip) => chip.querySelector<HTMLElement>('[data-hiw="chip-fill"]'));
  const ripples = chips.map((chip) => chip.querySelector<HTMLElement>('[data-hiw="chip-ripple"]'));

  const ON = { borderColor: 'rgba(240, 92, 181, 0.7)', color: '#ffffff' };
  const OFF = { borderColor: 'rgba(255, 255, 255, 0.09)', color: '#d6d8de' };
  // The finished markup selects path[2]; the build starts from path[0].
  const start = path[0]!;
  chips.forEach((chip, index) => {
    const on = index === start;
    tl.set(chip, on ? ON : OFF, 0);
    const fill = fills[index];
    if (fill) tl.set(fill, { scale: on ? 1 : 0 }, 0);
  });

  const pick = (to: number, from: number, at: number) => {
    const chip = chips[to]!;
    tl.fromTo(
      drop,
      {
        x: () => chip.offsetLeft + chip.offsetWidth / 2 - drop.offsetWidth / 2,
        y: () => -chip.offsetHeight * 1.4,
        autoAlpha: 0,
        scale: 1,
        scaleY: 1.25,
      },
      { y: () => chip.offsetTop + 2, autoAlpha: 1, scaleY: 1, duration: 0.5, ease: 'power1.in' },
      at,
    );
    tl.to(drop, { autoAlpha: 0, scale: 0.4, duration: 0.25, ease: LANDING_EASE }, at + 0.5);
    const ripple = ripples[to];
    if (ripple)
      tl.fromTo(
        ripple,
        { scale: 0.2, autoAlpha: 0.9 },
        { scale: 2.6, autoAlpha: 0, duration: 0.9, ease: LANDING_EASE },
        at + 0.5,
      );
    const fill = fills[to];
    if (fill)
      tl.fromTo(
        fill,
        { scale: 0, rotation: -90 },
        { scale: 1, rotation: 120, duration: 1, ease: LANDING_EASE_IN_OUT },
        at + 0.5,
      );
    const previous = fills[from];
    if (previous)
      tl.to(
        previous,
        { scale: 0, rotation: 240, duration: 0.8, ease: LANDING_EASE_IN_OUT },
        at + 0.55,
      );
    tl.to(chips[from]!, { ...OFF, duration: 0.5, ease: LANDING_EASE }, at + 0.55);
    tl.to(chip, { ...ON, duration: 0.5, ease: LANDING_EASE }, at + 0.55);
  };
  pick(path[1]!, path[0]!, from);
  pick(path[2]!, path[1]!, from + 1.3);
}

function configureScene(scene: HTMLElement, build: Build) {
  const { one, all } = hooks(scene);
  const { tl } = build;
  const ghost = one('ghost');
  const modal = one('card');
  const picked = one('ghost-pick');
  const accept = one('ghost-accept');
  const cursor = one('cursor');

  // 1 · Recent Activity comes in sharp: this is where the streamer accepts an idea.
  if (ghost) {
    tl.fromTo(
      ghost,
      { autoAlpha: 0, y: 24, filter: build.blur(6) },
      { autoAlpha: 1, y: 0, filter: build.blur(0), duration: 0.9, ease: LANDING_EASE },
      0,
    );
  }
  // The top idea takes the spotlight while the others step back.
  tl.to(all('ghost-row'), { opacity: 0.4, duration: 0.6, ease: LANDING_EASE_IN_OUT }, 0.8);
  if (picked) {
    tl.fromTo(
      picked,
      { backgroundColor: 'rgba(208, 38, 155, 0)', boxShadow: '0 0 0px 0px rgba(208, 38, 155, 0)' },
      {
        backgroundColor: 'rgba(208, 38, 155, 0.16)',
        boxShadow: '0 0 28px 2px rgba(208, 38, 155, 0.3)',
        duration: 0.6,
        ease: LANDING_EASE_IN_OUT,
      },
      0.8,
    );
  }
  // 2 · The pointer glides to Accept and clicks it.
  if (cursor && accept) {
    const target = () => offsetWithin(accept, scene);
    tl.fromTo(
      cursor,
      {
        autoAlpha: 0,
        x: () => scene.clientWidth * 0.82,
        y: () => scene.clientHeight * 0.78,
      },
      {
        autoAlpha: 1,
        x: () => target().x + accept.offsetWidth * 0.55,
        y: () => target().y + accept.offsetHeight * 0.45,
        duration: 1,
        ease: LANDING_EASE_IN_OUT,
      },
      0.9,
    );
    tl.to(cursor, { scale: 0.82, duration: 0.14, yoyo: true, repeat: 1, ease: LANDING_EASE }, 1.95);
    tl.to(
      accept,
      { scale: 0.93, filter: 'brightness(1.35)', duration: 0.14, yoyo: true, repeat: 1 },
      1.95,
    );
    tl.to(cursor, { autoAlpha: 0, y: '+=12', duration: 0.4, ease: LANDING_EASE }, 2.5);
  }
  // 3 · The list steps back and the configure window opens out of the accepted row.
  if (ghost) {
    tl.to(
      ghost,
      { autoAlpha: 0.32, scale: 0.97, filter: build.blur(2), duration: 0.9, ease: LANDING_EASE },
      2.3,
    );
  }
  const T = 2.4;
  arrive(
    build,
    modal,
    T,
    { duration: 1.1, rotation: 0, scale: 1 },
    { y: -40, rotation: 1, scale: 0.86, filter: build.blur(8), transformOrigin: '30% 0%' },
  );
  tl.to(modal, { rotation: -0.4, ease: settle(), duration: 0.9 }, T + 1);
  arrive(build, all('part'), T + 0.6, { stagger: 0.32 });

  // Freedom to choose: the goal is typed up, overshot, settled; the window hops before landing.
  const goal = one('goal');
  const goalSteps = (goal?.dataset.steps ?? '').split(',').map(Number).filter(Number.isFinite);
  counter(build, goal, goalSteps, [T + 2.9, T + 4.3], (value) => value.toFixed(2), 0.9);
  dropPicks(scene, build, T + 5);

  const review = one('review');
  sheen(build, review, T + 7.6);
  if (review)
    tl.to(
      review,
      { scale: 0.97, duration: 0.18, yoyo: true, repeat: 1, ease: LANDING_EASE_IN_OUT },
      T + 8.1,
    );
}

function fundScene(scene: HTMLElement, build: Build) {
  const { one, all } = hooks(scene);
  const { tl } = build;
  const card = one('card');
  const phone = one('phone');
  const flash = one('flash');
  const sparks = Array.from(one('sparks')?.querySelectorAll<HTMLElement>('i') ?? []);
  const bar = one('bar');
  const phoneBar = one('phone-bar');
  const goal = Number(bar?.dataset.goal ?? 50);
  const raisedEl = one('raised');
  const steps = (raisedEl?.dataset.steps ?? '').split(',').map(Number).filter(Number.isFinite);

  arrive(
    build,
    card,
    0,
    { duration: 1.1, rotation: 0, scale: 1 },
    { y: 40, rotation: -2, scale: 0.95, filter: build.blur(10) },
  );
  tl.to(card, { rotation: 0.4, ease: settle(), duration: 0.8 }, 1);
  arrive(build, all('bit'), 0.5, { stagger: 0.12 });
  // The code draws itself: finder squares land first, then the modules ripple in
  // diagonally from the top-left, and a scan line sweeps it once it is whole.
  arrive(
    build,
    all('qr-finder'),
    0.9,
    { scale: 1, duration: 0.5, stagger: 0.12 },
    { scale: 0.4, y: 0 },
  );
  const cells = all('qr-cell');
  if (cells.length) {
    tl.fromTo(
      cells,
      { scale: 0.2, autoAlpha: 0 },
      {
        scale: 1,
        autoAlpha: 1,
        duration: 0.3,
        ease: LANDING_EASE,
        stagger: (_index: number, target: Element) =>
          Number((target as HTMLElement).dataset.d ?? 0) * 0.028,
      },
      1.2,
    );
  }
  const scan = one('qr-scan');
  if (scan)
    tl.fromTo(
      scan,
      { yPercent: -100, autoAlpha: 0 },
      {
        keyframes: [
          { autoAlpha: 1, duration: 0.15 },
          { yPercent: 460, duration: 0.9, ease: LANDING_EASE_IN_OUT },
          { autoAlpha: 0, duration: 0.2 },
        ],
      },
      2.6,
    );
  counter(
    build,
    one('clock'),
    [532, 520],
    [0.2],
    (value) => {
      const seconds = Math.round(value);
      return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    },
    10,
    'none',
  );

  if (phone) {
    arrive(
      build,
      phone,
      1.3,
      { duration: 1.2, rotation: 0 },
      { y: 110, rotation: 6, filter: build.blur(10) },
    );
    tl.to(phone, { rotation: -0.6, ease: settle(), duration: 0.9 }, 2.5);
  }
  arrive(build, all('phone-bit'), 1.9, { stagger: 0.1 });
  const pick = one('phone-pick');
  if (pick)
    tl.to(
      pick,
      { scale: 1.1, duration: 0.2, yoyo: true, repeat: 1, ease: LANDING_EASE_IN_OUT },
      3.3,
    );
  const fund = one('fund');
  arrive(build, fund, 2.7, { scale: 1 }, { scale: 0.94 });
  sheen(build, fund, 3.6);
  if (fund)
    tl.to(
      fund,
      { scale: 0.96, duration: 0.18, yoyo: true, repeat: 1, ease: LANDING_EASE_IN_OUT },
      4,
    );

  // Bars start at the first step; each landing tip pushes them on.
  const startShare = (steps[0] ?? 0) / goal;
  if (bar)
    tl.fromTo(bar, { scaleX: 0 }, { scaleX: startShare, duration: 0.9, ease: LANDING_EASE }, 1);
  if (phoneBar)
    tl.fromTo(
      phoneBar,
      { scaleX: 0 },
      { scaleX: startShare, duration: 0.9, ease: LANDING_EASE },
      2.3,
    );

  const landings: number[] = [];
  all('tip').forEach((tip, index) => {
    const at = 4.5 + index * 1.5;
    const land = at + 0.9;
    landings.push(land);
    // Tips glide in from the phone side, out of focus, and ease into place.
    tl.fromTo(
      tip,
      {
        autoAlpha: 0,
        x: () => scene.clientWidth * (0.5 - index * 0.08),
        y: () => -scene.clientHeight * (0.24 - index * 0.06),
        scale: 1.25,
        rotation: -7 + index * 4,
        filter: build.blur(12),
      },
      {
        autoAlpha: 1,
        x: 0,
        y: 0,
        scale: 1,
        rotation: 0,
        filter: build.blur(0),
        duration: 0.9,
        ease: LANDING_EASE_IN_OUT,
      },
      at,
    );
    tl.to(tip, { rotation: index % 2 ? 1 : -1, ease: settle(), duration: 0.7 }, land);
    if (flash) {
      tl.to(
        flash,
        {
          keyframes: [
            { autoAlpha: 0.55, scale: 1.05, duration: 0.18 },
            { autoAlpha: 0, scale: 1.35, duration: 0.6 },
          ],
          ease: LANDING_EASE,
        },
        land - 0.06,
      );
    }
    // Embers drift out of the hit and fade — soft, uneven, never a straight burst.
    sparks.forEach((spark, sparkIndex) => {
      const dx = Number(spark.dataset.dx ?? 0);
      const dy = Number(spark.dataset.dy ?? 0);
      const drift = 0.8 + ((sparkIndex * 7 + index * 3) % 5) / 10;
      tl.fromTo(
        spark,
        { x: 0, y: 0, scale: 1, autoAlpha: 0 },
        {
          keyframes: [
            { autoAlpha: 0.95, duration: 0.08 },
            {
              x: () => dx * scene.clientWidth * drift,
              y: () => dy * scene.clientWidth * drift,
              scale: 0.35,
              autoAlpha: 0,
              duration: 0.9 + (sparkIndex % 4) * 0.12,
              ease: LANDING_EASE,
            },
          ],
        },
        land + (sparkIndex % 3) * 0.03,
      );
    });
    if (card) tl.to(card, { x: 2, ease: settle(), duration: 0.7 }, land);
    const share = (steps[index + 1] ?? goal) / goal;
    if (bar) tl.to(bar, { scaleX: share, duration: 0.6, ease: LANDING_EASE }, land);
    if (phoneBar) tl.to(phoneBar, { scaleX: share, duration: 0.6, ease: LANDING_EASE }, land);
  });

  counter(build, raisedEl, steps, landings, (value) => value.toFixed(2), 0.6);
  counter(build, one('phone-raised'), steps, landings, (value) => `€${value.toFixed(2)}`, 0.6);

  // Goal hit: one warm bloom of light, the stamp settles, the card holds its glow.
  const done = (landings[landings.length - 1] ?? 7) + 0.7;
  if (flash) {
    tl.to(
      flash,
      {
        keyframes: [
          { autoAlpha: 0.8, scale: 1.2, duration: 0.25 },
          { autoAlpha: 0, scale: 1.9, duration: 0.8 },
        ],
        ease: LANDING_EASE,
      },
      done,
    );
  }
  arrive(
    build,
    one('funded'),
    done + 0.1,
    { scale: 1, rotation: -6, duration: 0.6 },
    { scale: 1.6, rotation: -12, y: 0 },
  );
  if (card) {
    tl.fromTo(
      card,
      { '--hs-glow': 0 },
      { '--hs-glow': 1, duration: 0.9, ease: LANDING_EASE },
      done,
    );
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
  const section = root.querySelector<HTMLElement>('.dv63-how');

  const heading = root.querySelector('.dv63-heading h2');
  if (heading)
    restore.push(
      maskRevealLines(heading, { trigger: heading, start: 'top 85%', stagger: 0.12, once: true }),
    );

  /*
   * Soft glide instead of a hard pin: as a step reaches the middle of the screen it eases
   * down to a fraction of the scroll speed, lingers while its scene builds, then eases back
   * up. A sine-shaped counter-offset does it, with matching room below each step, so there
   * is no moment where the page suddenly sticks or lets go. Busier steps linger longer.
   */
  const LINGER: Record<string, number> = { collect: 1, review: 1.1, configure: 1.55, fund: 1.6 };
  const vh = () => window.innerHeight;
  const glideEase = gsap.parseEase('sine.inOut');
  // The first dot meets the line's tip 30% into its glide; that point is the line's focus.
  const HIT = 0.3;

  const items = Array.from(root.querySelectorAll<HTMLElement>('.dv63-item'));
  const anchorOf = (item: HTMLElement) =>
    [
      item.querySelector<HTMLElement>('.dv63-marker'),
      item.querySelector<HTMLElement>('.dv63-copy h3'),
    ].find((element) => element && element.offsetHeight > 0);
  const kindOf = (item: HTMLElement) => {
    const scene = item.querySelector<HTMLElement>('.hs-scene');
    const kind = scene ? [...scene.classList].find((name) => name.startsWith('hs-scene--')) : '';
    return kind ? kind.replace('hs-scene--', '') : '';
  };
  const liftOf = (item: HTMLElement) => vh() * (mobile ? 0.6 : 0.85) * (LINGER[kindOf(item)] ?? 1);
  const spanOf = (item: HTMLElement) => vh() + liftOf(item);
  // A step's dot, relative to the step's centre, at glide progress t.
  const dotAt = (item: HTMLElement, anchor: HTMLElement, t: number) => {
    const lift = liftOf(item);
    const center = vh() - t * spanOf(item) + lift * glideEase(t);
    return center - item.offsetHeight / 2 + offsetWithin(anchor, item).y + anchor.offsetHeight / 2;
  };

  // Where the line's tip sits, in px: on desktop where the first gliding dot is at HIT; on
  // phones (only the scene glides) a fixed 52% of the viewport.
  let focusY = 0;
  const syncFocus = () => {
    const first = items[0];
    const anchor = first && anchorOf(first);
    focusY = mobile || !first || !anchor ? vh() * 0.52 : dotAt(first, anchor, HIT);
    const share = Math.min(0.7, Math.max(0.25, focusY / vh()));
    focusY = share * vh();
    if (section) section.dataset.hiwFocus = String(share);
  };
  // Glide progress at which a step's own dot reaches the focus (the dot falls monotonically).
  const hitOf = (item: HTMLElement, anchor: HTMLElement) => {
    let low = 0;
    let high = 1;
    for (let step = 0; step < 24; step += 1) {
      const mid = (low + high) / 2;
      if (dotAt(item, anchor, mid) > focusY) low = mid;
      else high = mid;
    }
    return (low + high) / 2;
  };
  ScrollTrigger.addEventListener('refreshInit', syncFocus);
  syncFocus();
  restore.push(() => {
    ScrollTrigger.removeEventListener('refreshInit', syncFocus);
    if (section) delete section.dataset.hiwFocus;
  });

  items.forEach((item) => {
    const stage = item.querySelector<HTMLElement>('.hiw-stage');
    const scene = stage?.querySelector<HTMLElement>('.hs-scene');
    const builder = SCENES[kindOf(item)];
    const copy = Array.from(item.querySelectorAll<HTMLElement>('[data-hiw="copy"]'));
    const anchor = anchorOf(item);
    if (!stage || !scene || !builder) return;

    // Desktop glides the whole step (copy + scene); phones glide just the scene.
    const held = mobile ? stage : item;
    // One stable compositor layer per gliding step: promoting and dropping it as the glide
    // starts and ends changed the text rendering mid-scroll, which read as a flicker.
    held.style.willChange = 'transform';
    restore.push(() => {
      held.style.removeProperty('margin-bottom');
      held.style.removeProperty('will-change');
    });
    const glide = gsap.fromTo(
      held,
      { y: 0 },
      {
        y: () => liftOf(item),
        ease: 'sine.inOut',
        force3D: true,
        scrollTrigger: {
          trigger: held,
          start: 'center bottom',
          end: () => `+=${spanOf(item)}`,
          scrub: true,
          invalidateOnRefresh: true,
          onRefreshInit: () => {
            held.style.marginBottom = `${liftOf(item)}px`;
          },
        },
      },
    );
    const glideStart = () => glide.scrollTrigger?.start ?? 0;

    if (copy.length && anchor) {
      restore.push(
        maskRevealLines(copy, {
          trigger: anchor,
          // Desktop: the moment this step's gliding dot meets the line's tip. Phones: the
          // copy does not glide, so a plain viewport line works.
          start: mobile ? 'center 52%' : () => glideStart() + spanOf(item) * hitOf(item, anchor),
          once: true,
        }),
      );
    }

    /*
     * The scene builds across the slow middle of the glide, forward only: scrolling back
     * never rewinds it, and however fast the page is flung the scene plays at a readable
     * pace (at most PACE timeline seconds per real second) until it catches up.
     */
    const PACE = 1.6;
    const tl = gsap.timeline({ paused: true, defaults: { overwrite: false } });
    const live: gsap.core.Timeline[] = [];
    builder(scene, { tl, blur, restore, live });
    let reached = 0;
    let chase: gsap.core.Tween | null = null;
    const advance = (progress: number) => {
      if (progress <= reached + 0.002) return;
      reached = progress;
      const target = reached * tl.duration();
      const gap = target - tl.time();
      if (gap <= 0) return;
      chase?.kill();
      chase = gsap.to(tl, {
        time: target,
        duration: Math.max(0.5, gap / PACE),
        ease: 'sine.out',
      });
    };
    ScrollTrigger.create({
      trigger: held,
      start: () => glideStart() + spanOf(item) * 0.08,
      end: () => glideStart() + spanOf(item) * 0.74,
      invalidateOnRefresh: true,
      onUpdate: (self) => advance(self.progress),
      onRefresh: (self) => advance(self.progress),
    });
    restore.push(() => {
      chase?.kill();
    });

    // Ambient loops (live dot, ring glow, caret, the round clock) only run on screen.
    ScrollTrigger.create({
      trigger: stage,
      start: 'top bottom',
      end: 'bottom top',
      toggleClass: { targets: scene, className: 'is-live' },
      onToggle: (self) => {
        for (const loop of live) {
          if (self.isActive) loop.play();
          else loop.pause();
        }
      },
    });
    restore.push(() => {
      for (const loop of live) loop.kill();
    });
  });

  return () => {
    restore.forEach((undo) => undo());
  };
}
