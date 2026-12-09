import { useEffect, useRef, useState, type ComponentType, type CSSProperties } from 'react';
import { useMotionPreference } from '@/motion/use-motion-preference';
import { HoverGrid } from './hover-grid';
import { SlotNumber } from './slot-number';
import './experience.css';

const CHALLENGES = [
  {
    name: 'WIN WITH RANDOMIZED CONTROLS',
    raised: 240,
    goal: 300,
    seconds: 720,
    by: 'pixel_rider',
    platform: 'twitch',
    platformName: 'Twitch',
    templateId: 'compact_twitch',
    accent: '#9146ff',
    viewers: 2418,
  },
  {
    name: 'GET THE RONALDO 2002 HAIRCUT',
    raised: 460,
    goal: 800,
    seconds: 1440,
    by: 'nightowl',
    platform: 'youtube',
    platformName: 'YouTube',
    templateId: 'compact_youtube',
    accent: '#ff2e3f',
    viewers: 5730,
  },
  {
    name: 'STREAM IN A DINOSAUR COSTUME',
    raised: 90,
    goal: 150,
    seconds: 480,
    by: 'mia.plays',
    platform: 'kick',
    platformName: 'Kick',
    templateId: 'compact_kick',
    accent: '#53fc18',
    viewers: 1186,
  },
] as const;

type Challenge = (typeof CHALLENGES)[number];

/** What happens on stream, in order. */
const FLOW = ['Chat suggests it', 'You pick it', 'Viewers fund it', 'You play it live'] as const;

/*
 * The illustrative stream. Lines are only ever appended (the oldest scroll away), so the
 * chat never loops or rewrites what is on screen. Tips in the chat are what fill the
 * overlay's bar; once a pick is funded the card holds, then a new round starts.
 */
const CHATTERS = ['Leo_77', 'kitebyte', 'mia.plays', 'nightowl', 'pixel_rider', 'nova_tips'];
const CHATTER = [
  '#darve make it harder',
  'LETS GOOO',
  'no way he does this',
  '#darve speedrun it blindfolded',
  'chat we are so close',
  'this is the best stream',
  'W streamer',
  '#darve one more round',
  'scanned the QR, ez',
  'i need to see this',
  'clip it clip it',
  'the overlay is clean',
];
/** Tip sizes as a share of the goal, so every pick fills at a similar pace. */
const TIP_SHARES = [0.04, 0.025, 0.07, 0.035, 0.05];
/** Messages the funded card stays up before the next round of funding starts. */
const FUNDED_HOLD = 6;

type Line = { id: number; user: string; text: string; tip?: number };
type Toast = { id: number; user: string; amount: number; at: number };
type Money = { raised: number; funded: boolean; toast: Toast | null };
type Stream = {
  tick: number;
  next: number;
  challenge: Challenge;
  raised: number;
  fundedFor: number;
  toast: Toast | null;
};

const isTip = (id: number) => id % 2 === 1;
const tipAmount = (id: number, goal: number) =>
  Math.max(1, Math.round(goal * TIP_SHARES[(id >> 1) % TIP_SHARES.length]!));
const userAt = (id: number) => CHATTERS[(id * 5 + 3) % CHATTERS.length]!;
const chatter = (id: number, challenge: Challenge): Line => ({
  id,
  user: userAt(id),
  text:
    id % 7 === 3 ? `#darve ${challenge.name.toLowerCase()}` : CHATTER[(id * 7) % CHATTER.length]!,
});
const FEED = 9;

export type DemoChallenge = {
  name: string;
  raised: number;
  goal: number;
  seconds: number;
  /** Overlay colour variant shown for this pick (each platform has its own). */
  templateId: string;
  /** The platform colour that spreads over the card when this pick is chosen. */
  accent: string;
};
/** Live numbers of the illustrative stream for the selected pick. */
export type DemoFunding = { raised: number; seconds: number; funded: boolean };

/** Concept 70 Experience — challenge select + illustrative OBS preview. Presentation only. */
export function Experience({
  OverlayDemo,
}: {
  OverlayDemo: ComponentType<{ challenge: DemoChallenge; funding: DemoFunding }>;
}) {
  const sectionRef = useRef<HTMLElement>(null);
  const [activeChallenge, setActiveChallenge] = useState(0);
  const [demoLive, setDemoLive] = useState(false);
  const reduced = useMotionPreference();

  useEffect(() => {
    const section = sectionRef.current;
    if (!section || reduced || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(
      (entries) => {
        setDemoLive(entries.some((entry) => entry.isIntersecting));
      },
      { threshold: [0, 0.12, 0.2], rootMargin: '-10% 0px -10% 0px' },
    );
    observer.observe(section);
    return () => observer.disconnect();
  }, [reduced]);

  const selected = CHALLENGES[activeChallenge]!;
  // The stream's running state lives in a ref the clock and the picks update; React state
  // below mirrors it for rendering.
  const stream = useRef<Stream>({
    tick: 0,
    next: FEED,
    challenge: CHALLENGES[0],
    raised: CHALLENGES[0].raised,
    fundedFor: -1,
    toast: null,
  });
  const [feed, setFeed] = useState<Line[]>(() =>
    Array.from({ length: FEED }, (_, id) => chatter(id, CHALLENGES[0])),
  );
  const [tick, setTick] = useState(0);
  const [pickedAt, setPickedAt] = useState(0);
  const [money, setMoney] = useState<Money>({
    raised: CHALLENGES[0].raised,
    funded: false,
    toast: null,
  });

  useEffect(() => {
    if (!demoLive || reduced) return;
    const timer = window.setInterval(() => {
      const state = stream.current;
      state.tick += 1;
      setTick(state.tick);
      // Two messages every three seconds.
      if (state.tick % 3 === 0) return;
      const id = state.next;
      state.next += 1;
      const challenge = state.challenge;
      let line = chatter(id, challenge);
      if (state.fundedFor >= 0) {
        state.fundedFor += 1;
        if (state.fundedFor >= FUNDED_HOLD) {
          state.fundedFor = -1;
          state.raised = challenge.raised;
        }
      } else if (isTip(id)) {
        const amount = tipAmount(id, challenge.goal);
        state.raised = Math.min(challenge.goal, state.raised + amount);
        if (state.raised >= challenge.goal) state.fundedFor = 0;
        line = { id, user: userAt(id), text: 'funded the challenge', tip: amount };
        state.toast = { id, user: line.user, amount, at: state.tick };
      }
      setFeed((lines) => [...lines.slice(1 - FEED), line]);
      setMoney({ raised: state.raised, funded: state.fundedFor >= 0, toast: state.toast });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [demoLive, reduced]);

  const since = tick - pickedAt;
  const { raised, funded } = money;
  const funding: DemoFunding = {
    raised,
    funded,
    seconds: Math.max(0, selected.seconds - since),
  };
  let viewers: number = selected.viewers;
  for (let step = 1; step <= since; step += 1) viewers += 3 + ((step * 7919) % 13);
  // The latest tip shows as a toast for a couple of seconds after it lands.
  const toast = money.toast && tick - money.toast.at <= 2 ? money.toast : null;

  const pick = (index: number) => {
    if (index === activeChallenge) return;
    const challenge = CHALLENGES[index]!;
    const state = stream.current;
    state.challenge = challenge;
    state.raised = challenge.raised;
    state.fundedFor = -1;
    state.toast = null;
    setMoney({ raised: challenge.raised, funded: false, toast: null });
    setPickedAt(state.tick);
    setActiveChallenge(index);
  };

  return (
    <section
      className={`experience${demoLive ? ' is-demo-live' : ''}`}
      id="experience"
      ref={sectionRef}
      aria-labelledby="experience-title"
      style={{ '--dv64-accent': selected.accent } as CSSProperties}
    >
      <HoverGrid accent={selected.accent} />
      <div className="dv67-scene">
        {/* The headline screen lies over the demo until a liquid wave wipes it away. */}
        <div className="dv65-intro__stage">
          <canvas className="dv65-curtain" aria-hidden="true" />
          <div className="dv65-intro__content">
            <h2 id="experience-title" className="dv65-headline">
              <span className="dv65-line">
                <span className="dv67-w">
                  <span>THE</span>
                </span>{' '}
                <span className="dv67-w">
                  <span>NEXT</span>
                </span>{' '}
                <span className="dv67-w">
                  <span>MOMENT</span>
                </span>
              </span>{' '}
              <span className="dv65-line">
                <span className="dv67-w dv65-is">
                  <span>IS</span>
                </span>{' '}
                <em className="dv67-big">
                  {/* "U" and "N" drop out of their own masks; "written." then closes the gap. */}
                  <span className="dv65-un">
                    <span className="dv67-l">
                      <span>U</span>
                    </span>
                    <span className="dv67-l">
                      <span>N</span>
                    </span>
                  </span>
                  <span className="dv65-written">
                    <span className="dv65-circled">
                      WRITTEN
                      <svg
                        className="dv65-ellipse"
                        viewBox="0 0 400 140"
                        preserveAspectRatio="none"
                        aria-hidden="true"
                        focusable="false"
                      >
                        {/* Drawn from the pen's tail above the R, round and back. */}
                        <path d="M152 30C120 36 80 46 60 60C30 80 40 106 80 116C150 134 300 130 350 108C396 86 392 40 345 26C280 6 130 10 70 32C14 52 20 96 62 112" />
                      </svg>
                    </span>
                    .
                  </span>
                </em>
              </span>
            </h2>
          </div>
          <div className="dv65-intro__label dv65-intro__cue" aria-hidden="true">
            <span className="dv68-mouse">
              <i />
            </span>
            <span className="landing-micro">Scroll to see it live</span>
          </div>
        </div>

        <div className="dv65-reveal">
          <div className="dv65-reveal__inner">
            <header className="dv65-reveal__head">
              <h3>Choose a challenge. See it land on stream.</h3>
            </header>
            <div className="experience-body">
              <div className="experience-challenges">
                {CHALLENGES.map((challenge, index) => {
                  const active = index === activeChallenge;
                  const shownRaised = active ? raised : challenge.raised;
                  return (
                    <button
                      key={challenge.name}
                      className={`challenge${active ? ' active' : ''}`}
                      type="button"
                      aria-pressed={active}
                      aria-label={`Select challenge: ${challenge.name}`}
                      onClick={() => pick(index)}
                    >
                      <span className="num landing-micro">
                        {String(index + 1).padStart(2, '0')}
                      </span>
                      <span className="challenge__body">
                        <span className="name">{challenge.name}</span>
                        <span className="challenge__meta" aria-hidden="true">
                          <span className="challenge__bar">
                            <i style={{ width: `${(shownRaised / challenge.goal) * 100}%` }} />
                          </span>
                        </span>
                      </span>
                      <span className="challenge__action" aria-hidden="true">
                        {active ? 'Selected' : 'Select'}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="dv64-experience-demo">
                <div className="dv64-demo-stage" data-platform={selected.platform}>
                  <div className="dv64-stream-top">
                    <span>
                      <i /> LIVE ON <b className="dv64-platform">{selected.platformName}</b>
                    </span>
                    <span className="dv64-viewers" aria-hidden="true">
                      <SlotNumber value={viewers} /> watching
                    </span>
                  </div>
                  <div className="dv64-game-scene">
                    <div className="dv64-scene-grid" />
                  </div>

                  {/* Illustrative stream chrome: a chat that never loops, the flow, tip toasts. */}
                  <div className="dv64-chat" aria-hidden="true">
                    <span className="dv64-chat__title">Stream chat</span>
                    <div className="dv64-chat__feed">
                      {feed.map((line) => (
                        <p className="dv64-chat__line" key={line.id}>
                          <b>{line.user}</b> {line.text}
                          {line.tip ? <em>+€{line.tip}</em> : null}
                        </p>
                      ))}
                    </div>
                  </div>

                  <ol
                    className="dv64-flow"
                    aria-hidden="true"
                    data-funded={funded ? '' : undefined}
                  >
                    {FLOW.map((step, index) => (
                      <li key={step} style={{ animationDelay: `${index * 0.45}s` }}>
                        <span>{String(index + 1).padStart(2, '0')}</span>
                        {step}
                        {index === 1 ? <small key={selected.name}>{selected.name}</small> : null}
                      </li>
                    ))}
                  </ol>

                  <div className="dv64-tips" aria-hidden="true">
                    {toast ? (
                      <span className="dv64-tip" key={toast.id}>
                        <b>+€{toast.amount}</b> {toast.user} funded it
                      </span>
                    ) : null}
                    {funded ? (
                      <span className="dv64-tip dv64-tip--goal" key="goal">
                        Goal reached · going live
                      </span>
                    ) : null}
                  </div>

                  <span className="dv64-picked" aria-hidden="true" key={`picked-${selected.name}`}>
                    Now live on {selected.platformName}
                  </span>

                  <OverlayDemo challenge={selected} funding={funding} />
                  <div className="dv64-overlay-mock">
                    <div className="dv64-overlay-mock__top">
                      <span className="dv64-overlay-mock__brand">DARVE</span>
                      <span className="dv64-overlay-mock__time">
                        {String(Math.ceil(funding.seconds / 60)).padStart(2, '0')} MIN LEFT
                      </span>
                    </div>
                    <p className="dv64-overlay-mock__title">{selected.name}</p>
                    <div className="dv64-overlay-mock__bar" aria-hidden="true">
                      <span style={{ width: `${(raised / selected.goal) * 100}%` }} />
                    </div>
                    <div className="dv64-overlay-mock__meta">
                      <span>
                        €{raised} / €{selected.goal}
                      </span>
                      <span>{Math.round((raised / selected.goal) * 100)}%</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className="dv67-hold" aria-hidden="true" />
      </div>
    </section>
  );
}
