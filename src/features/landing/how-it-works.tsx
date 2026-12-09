import { useEffect, useRef } from 'react';
import { LANDING_SCROLL_EVENT } from '@/motion/landing-scroll';
import { useMotionPreference } from '@/motion/use-motion-preference';
import { CollectScene, ConfigureScene, FundScene, ReviewScene } from './hiw-scenes';
import './how-it-works.css';
import './hiw-scenes.css';

const HIW_STEPS = [
  {
    marker: 'STEP 01',
    title: 'START A COLLECTION',
    body: 'The streamer starts a 30-second challenge collection from the DARVE dashboard. Viewers submit ideas using #darve in connected live chat.',
    side: 'left' as const,
    label: 'Darve collection counting down while chat sends #darve challenge ideas',
    Scene: CollectScene,
  },
  {
    marker: 'STEP 02',
    title: 'DARVE FILTERING',
    body: 'DARVE AI reviews submissions for safety, creativity, engagement, and funding potential, then creates a shortlist.',
    side: 'right' as const,
    label: 'Darve recommending the best chat challenges and flagging an unsafe one',
    Scene: ReviewScene,
  },
  {
    marker: 'STEP 03',
    title: 'PICK YOUR CHALLENGE',
    body: 'The streamer chooses a challenge and sets its funding goal and deadline.',
    side: 'left' as const,
    label: 'Configure challenge window with a €50 funding goal and a 10 minute timer',
    Scene: ConfigureScene,
  },
  {
    marker: 'STEP 04',
    title: 'FUNDING',
    body: 'Viewers contribute through a link or QR code. The OBS overlay shows progress, and if the goal is hit before the deadline, the streamer performs it live.',
    side: 'right' as const,
    label:
      'Viewer tips landing on the Darve overlay until the challenge is funded, with the donation page on a phone',
    Scene: FundScene,
  },
] as const;

/** Concept 70 How It Works — zigzag timeline with scroll-synced center rail. Presentation only. */
export function HowItWorks() {
  const sectionRef = useRef<HTMLElement>(null);
  const fillRef = useRef<HTMLDivElement>(null);
  const reduced = useMotionPreference();

  useEffect(() => {
    const section = sectionRef.current;
    const fill = fillRef.current;
    if (!section || !fill || reduced) return;

    const items = [...section.querySelectorAll<HTMLElement>('.dv63-item')];
    const dots = items.map((item) => item.querySelector<HTMLElement>('.dv63-dot'));
    let frame = 0;
    let lastCurrent = Number.NaN;

    // Dot ↔ marker alignment is layout-stable while scrolling — only remeasure on resize.
    const syncDotsToMarkers = () => {
      items.forEach((item) => {
        const dot = item.querySelector<HTMLElement>('.dv63-dot');
        // Phones hide the STEP marker; the dot then lines up with the step title instead.
        const marker = [
          item.querySelector<HTMLElement>('.dv63-marker'),
          item.querySelector<HTMLElement>('.dv63-copy h3'),
        ].find((element) => element && element.offsetHeight > 0);
        if (!dot || !marker) return;
        const itemRect = item.getBoundingClientRect();
        const markerRect = marker.getBoundingClientRect();
        dot.style.top = `${markerRect.top - itemRect.top + markerRect.height / 2}px`;
      });
    };

    const updateTimeline = () => {
      const timeline = section.querySelector('.dv63-timeline');
      const track = timeline?.querySelector('.dv63-track');
      if (!timeline || !track || !items.length) return;

      const rail = track.getBoundingClientRect();
      // The motion adapter publishes where a gliding step's dot meets the line (share of
      // the viewport), so the tip lands on the dot instead of overshooting it.
      const focus = window.innerHeight * (Number(section.dataset.hiwFocus) || 0.52);
      const centers = dots.map((dot) => {
        if (!dot) return 0;
        const rect = dot.getBoundingClientRect();
        return rect.top + rect.height / 2;
      });
      let current = -1;
      centers.forEach((center, index) => {
        if (center <= focus + 0.5) current = index;
      });
      /*
       * The tip never runs past the dot it has reached: while a lit dot glides up past the
       * focus line the tip rides along with it, then stretches toward the next dot and
       * meets it exactly as that dot reaches the focus line. The last dot ends the line.
       */
      let tip = 0;
      if (current >= 0) {
        const here = centers[current]!;
        const next = centers[current + 1];
        if (next === undefined) tip = here;
        else {
          const reach = Math.min(1, Math.max(0, (focus - here) / Math.max(1, next - here)));
          tip = here + (focus - here) * reach;
        }
      }
      const height = Math.max(0, Math.min(rail.height, tip - rail.top));
      fill.style.height = (current < 0 ? 0 : height) + 'px';
      // Fill tracks every frame; class churn only when the active step changes.
      if (current === lastCurrent) return;
      const previous = lastCurrent;
      lastCurrent = current;
      items.forEach((item, index) => {
        const passed = index <= current;
        item.classList.toggle('is-past', passed && index !== current);
        item.classList.toggle('is-active', index === current);
        // Lit only while the fill has reached it, so scrolling back dims it again.
        item.classList.toggle('dv64-dot-lit', passed);
        // The frame the fill tip reaches a dot, it flares once.
        if (index === current && !Number.isNaN(previous) && current > previous) {
          item.classList.remove('dv64-dot-hit');
          void item.offsetWidth;
          item.classList.add('dv64-dot-hit');
        }
      });
    };

    const scheduleTimeline = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        updateTimeline();
      });
    };

    const onResize = () => {
      syncDotsToMarkers();
      lastCurrent = Number.NaN;
      scheduleTimeline();
    };

    // The light flowing down the line only runs while the section is on screen.
    const flow = new IntersectionObserver(([entry]) => {
      section.classList.toggle('is-flowing', Boolean(entry?.isIntersecting));
    });
    flow.observe(section);

    syncDotsToMarkers();
    updateTimeline();
    const settle = window.setTimeout(onResize, 50);
    // Same frame as the scroll (Lenis has already moved the page and the glides), so the
    // line's tip never trails its dot by a frame.
    window.addEventListener(LANDING_SCROLL_EVENT, updateTimeline);
    // Fallback when Lenis is off (reduced motion) — coalesced with the custom event.
    window.addEventListener('scroll', scheduleTimeline, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });
    return () => {
      flow.disconnect();
      section.classList.remove('is-flowing');
      window.clearTimeout(settle);
      cancelAnimationFrame(frame);
      window.removeEventListener(LANDING_SCROLL_EVENT, updateTimeline);
      window.removeEventListener('scroll', scheduleTimeline);
      window.removeEventListener('resize', onResize);
      fill.style.removeProperty('height');
      section.querySelectorAll('.dv63-item').forEach((item) => {
        item.classList.remove('is-past', 'is-active', 'dv64-dot-lit', 'dv64-dot-hit');
      });
    };
  }, [reduced]);

  return (
    <section className="dv63-how" id="how-it-works" ref={sectionRef} aria-labelledby="hiw-title">
      <div className="dv63-top">
        <span className="landing-micro">A CHALLENGE, FROM START TO FINISH</span>
      </div>
      <div className="dv63-heading">
        <h2 id="hiw-title" className="dv-mask-lines">
          HOW IT
          <br />
          <em>WORKS.</em>
        </h2>
      </div>
      <div className="dv63-timeline">
        <div className="dv63-track" aria-hidden="true">
          <div className="dv63-track-fill" ref={fillRef} id="dv63-fill" />
        </div>
        {HIW_STEPS.map((step, index) => (
          <article
            key={step.marker}
            className={`dv63-item${index % 2 === 1 ? ' dv63-item--flip' : ''}`}
            data-phase={index}
          >
            <span className="dv63-dot" aria-hidden="true" />
            <div className="dv63-side">
              <div className="dv63-marker" data-hiw="copy">
                {step.marker}
              </div>
              <div className="dv63-copy">
                <h3 data-hiw="copy">{step.title}</h3>
                <p data-hiw="copy">{step.body}</p>
              </div>
            </div>
            <div className={`hiw-stage hiw-stage--${step.side}`} role="img" aria-label={step.label}>
              <step.Scene />
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
