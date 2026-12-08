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
  },
  {
    name: 'GET THE RONALDO 2002 HAIRCUT',
    raised: 460,
    goal: 800,
    pct: 57.5,
    deadline: '24 MIN LEFT',
    seconds: 1440,
  },
  {
    name: 'STREAM IN A DINOSAUR COSTUME',
    raised: 90,
    goal: 150,
    pct: 60,
    deadline: '08 MIN LEFT',
    seconds: 480,
  },
] as const;

/** Concept 70 Experience — challenge select + illustrative OBS preview. Presentation only. */
export type DemoChallenge = { name: string; raised: number; goal: number; seconds: number };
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

      <div className="experience-challenges">
        {CHALLENGES.map((challenge, index) => {
          const active = index === activeChallenge;
          return (
            <button
              key={challenge.name}
              className={`challenge${active ? ' active' : ''}`}
              type="button"
              aria-pressed={active}
              aria-label={`Select challenge: ${challenge.name}`}
              onClick={() => setActiveChallenge(index)}
            >
              <span className="num landing-micro">{String(index + 1).padStart(2, '0')}</span>
              <span className="name">{challenge.name}</span>
              <span className="challenge__action" aria-hidden="true">
                {active ? 'Selected' : 'Select'}
              </span>
            </button>
          );
        })}
      </div>

      <div className="dv64-experience-demo dv-reveal">
        <div className="dv64-demo-stage">
          <div className="dv64-stream-top">
            <span>
              <i /> LIVE STREAM
            </span>
          </div>
          <div className="dv64-game-scene">
            <div className="dv64-scene-grid" />
          </div>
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
    </section>
  );
}
