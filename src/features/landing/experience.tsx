import { useEffect, useRef, useState, type ComponentType } from 'react';
import { useMotionPreference } from '@/motion/use-motion-preference';
import './experience.css';

const CHALLENGES = [
  {
    name: 'WIN WITH RANDOMIZED CONTROLS',
    raised: 240,
    goal: 300,
    pct: 80,
    deadline: '12 MIN LEFT',
    seconds: 720,
    by: 'pixel_rider',
    platform: 'twitch',
    platformName: 'Twitch',
    templateId: 'compact_twitch',
    viewers: 2418,
  },
  {
    name: 'GET THE RONALDO 2002 HAIRCUT',
    raised: 460,
    goal: 800,
    pct: 57.5,
    deadline: '24 MIN LEFT',
    seconds: 1440,
    by: 'nightowl',
    platform: 'youtube',
    platformName: 'YouTube',
    templateId: 'compact_youtube',
    viewers: 5730,
  },
  {
    name: 'STREAM IN A DINOSAUR COSTUME',
    raised: 90,
    goal: 150,
    pct: 60,
    deadline: '08 MIN LEFT',
    seconds: 480,
    by: 'mia.plays',
    platform: 'kick',
    platformName: 'Kick',
    templateId: 'compact_kick',
    viewers: 1186,
  },
] as const;

/** What happens on stream, in order; the preview walks through it on every pick. */
const FLOW = ['Chat suggests it', 'You pick it', 'Viewers fund it', 'You play it live'] as const;

const TIPPERS = [
  { user: 'Leo_77', amount: '+€10' },
  { user: 'mia.plays', amount: '+€5' },
  { user: 'nightowl', amount: '+€20' },
] as const;

/** Concept 70 Experience — challenge select + illustrative OBS preview. Presentation only. */
export type DemoChallenge = {
  name: string;
  raised: number;
  goal: number;
  seconds: number;
  /** Overlay colour variant shown for this pick (each platform has its own). */
  templateId: string;
};
export function Experience({
  OverlayDemo,
}: {
  OverlayDemo: ComponentType<{ challenge: DemoChallenge }>;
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

  // The audience keeps trickling in while the preview is on screen.
  const [joined, setJoined] = useState(0);
  const viewers = selected.viewers + joined;
  useEffect(() => {
    if (!demoLive || reduced) return;
    const timer = window.setInterval(() => {
      setJoined((count) => count + 2 + Math.floor(Math.random() * 14));
    }, 900);
    return () => window.clearInterval(timer);
  }, [demoLive, reduced]);
  const chat = [
    { user: 'nightowl', text: '#darve get the ronaldo 2002 haircut' },
    { user: 'pixel_rider', text: '#darve win with randomized controls' },
    { user: 'mia.plays', text: '#darve stream in a dinosaur costume' },
    { user: 'Leo_77', text: 'LETS GOOO', tip: '+€10' },
    { user: selected.by, text: `funding ${selected.name.toLowerCase()}`, tip: '+€5' },
    { user: 'kitebyte', text: 'scanned the QR, ez', tip: '+€20' },
  ];

  return (
    <section
      className={`experience${demoLive ? ' is-demo-live' : ''}`}
      id="experience"
      ref={sectionRef}
      aria-labelledby="experience-title"
    >
      <p className="experience-kicker landing-micro">Action</p>
      <h2 id="experience-title">
        THE NEXT MOMENT
        <br />
        IS <em>UNWRITTEN.</em>
      </h2>

      <div className="experience-body">
        <div className="experience-challenges">
          <p className="experience-hint landing-micro">Pick one and watch your stream react</p>
          {CHALLENGES.map((challenge, index) => {
            const active = index === activeChallenge;
            return (
              <button
                key={challenge.name}
                className={`challenge${active ? ' active' : ''}`}
                type="button"
                aria-pressed={active}
                aria-label={`Select challenge: ${challenge.name}`}
                onClick={() => {
                  setActiveChallenge(index);
                  setJoined(0);
                }}
              >
                <span className="num landing-micro">{String(index + 1).padStart(2, '0')}</span>
                <span className="challenge__body">
                  <span className="name">{challenge.name}</span>
                  <span className="challenge__meta" aria-hidden="true">
                    <span className="challenge__bar">
                      <i style={{ width: `${challenge.pct}%` }} />
                    </span>
                    <span>
                      €{challenge.raised} / €{challenge.goal}
                    </span>
                    <span>{challenge.deadline}</span>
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
                <b>{viewers.toLocaleString('en-US')}</b> watching
              </span>
            </div>
            <div className="dv64-game-scene">
              <div className="dv64-scene-grid" />
            </div>

            {/* Illustrative stream chrome: chat feeding ideas and tips, the flow, tip toasts. */}
            <div className="dv64-chat" aria-hidden="true">
              <span className="dv64-chat__title">Stream chat</span>
              <div className="dv64-chat__feed">
                {/* Two copies roll up as one seamless loop. */}
                <div className="dv64-chat__roll">
                  {[...chat, ...chat].map((line, index) => (
                    <p className="dv64-chat__line" key={index}>
                      <b>{line.user}</b> {line.text}
                      {'tip' in line ? <em>{line.tip}</em> : null}
                    </p>
                  ))}
                </div>
              </div>
            </div>

            <ol className="dv64-flow" aria-hidden="true">
              {FLOW.map((step, index) => (
                <li key={step} style={{ animationDelay: `${index * 0.45}s` }}>
                  <span>{String(index + 1).padStart(2, '0')}</span>
                  {step}
                  {index === 1 ? <small key={selected.name}>{selected.name}</small> : null}
                </li>
              ))}
            </ol>

            <div className="dv64-tips" aria-hidden="true" key={`tips-${selected.name}`}>
              {TIPPERS.map((tip, index) => (
                <span
                  className="dv64-tip"
                  key={tip.user}
                  style={{ animationDelay: `${0.8 + index * 1.6}s` }}
                >
                  <b>{tip.amount}</b> {tip.user} funded it
                </span>
              ))}
            </div>

            <span className="dv64-picked" aria-hidden="true" key={`picked-${selected.name}`}>
              Now live on {selected.platformName}
            </span>

            <OverlayDemo challenge={selected} />
            <div className="dv64-overlay-mock" key={selected.name}>
              <div className="dv64-overlay-mock__top">
                <span className="dv64-overlay-mock__brand">DARVE</span>
                <span className="dv64-overlay-mock__time">{selected.deadline}</span>
              </div>
              <p className="dv64-overlay-mock__title">{selected.name}</p>
              <div className="dv64-overlay-mock__bar" aria-hidden="true">
                <span style={{ width: `${selected.pct}%` }} />
              </div>
              <div className="dv64-overlay-mock__meta">
                <span>
                  €{selected.raised} / €{selected.goal}
                </span>
                <span>{Math.round(selected.pct)}%</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
