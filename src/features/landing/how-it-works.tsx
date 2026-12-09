import { useEffect, useRef } from 'react';
import { LANDING_SCROLL_EVENT } from '@/motion/landing-scroll';
import { useMotionPreference } from '@/motion/use-motion-preference';
import './how-it-works.css';

type HiwLayer = {
  src: string;
  width: number;
  height: number;
  className: string;
};

const HIW_STEPS = [
  {
    marker: 'STEP 01',
    title: 'START A COLLECTION',
    body: 'The streamer starts a 30-second challenge collection from the DARVE dashboard. Viewers submit ideas using #darve in connected live chat.',
    side: 'left' as const,
    label: 'Darve collection running while chat sends #darve challenge ideas',
    layers: [
      {
        src: '/images/how-it-works/hiw-s1-collecting.webp',
        width: 680,
        height: 940,
        className: 'hiw-layer--s1-collecting',
      },
      {
        src: '/images/how-it-works/hiw-s1-chat.webp',
        width: 666,
        height: 838,
        className: 'hiw-layer--s1-chat',
      },
    ] satisfies HiwLayer[],
  },
  {
    marker: 'STEP 02',
    title: 'DARVE FILTERING',
    body: 'DARVE AI reviews submissions for safety, creativity, engagement, and funding potential, then creates a shortlist.',
    side: 'right' as const,
    label: 'Darve recommending the best chat challenges and flagging an unsafe one',
    layers: [
      {
        src: '/images/how-it-works/hiw-s2-list.webp',
        width: 1200,
        height: 742,
        className: 'hiw-layer--s2-list',
      },
      {
        src: '/images/how-it-works/hiw-s2-rejected.webp',
        width: 842,
        height: 134,
        className: 'hiw-layer--s2-rejected',
      },
    ] satisfies HiwLayer[],
  },
  {
    marker: 'STEP 03',
    title: 'PICK YOUR CHALLENGE',
    body: 'The streamer chooses a challenge and sets its funding goal and deadline.',
    side: 'left' as const,
    label: 'Configure challenge window with a €50 funding goal and a 10 minute timer',
    layers: [
      {
        src: '/images/how-it-works/hiw-s2-list.webp',
        width: 1200,
        height: 742,
        className: 'hiw-layer--s3-bg',
      },
      {
        src: '/images/how-it-works/hiw-s3-modal.webp',
        width: 1040,
        height: 792,
        className: 'hiw-layer--s3-modal',
      },
    ] satisfies HiwLayer[],
  },
  {
    marker: 'STEP 04',
    title: 'FUNDING',
    body: 'Viewers contribute through a link or QR code. The OBS overlay shows progress, and if the goal is hit before the deadline, the streamer performs it live.',
    side: 'right' as const,
    label: 'Darve overlay with a QR code, viewer tips, and the donation page on a phone',
    layers: [
      {
        src: '/images/how-it-works/hiw-s4-overlay.webp',
        width: 1002,
        height: 366,
        className: 'hiw-layer--s4-overlay',
      },
      {
        src: '/images/how-it-works/hiw-s4-tip1.webp',
        width: 392,
        height: 96,
        className: 'hiw-layer--s4-tip1',
      },
      {
        src: '/images/how-it-works/hiw-s4-tip2.webp',
        width: 398,
        height: 96,
        className: 'hiw-layer--s4-tip2',
      },
      {
        src: '/images/how-it-works/hiw-s4-phone.webp',
        width: 520,
        height: 1080,
        className: 'hiw-layer--s4-phone',
      },
    ] satisfies HiwLayer[],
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
        const marker = item.querySelector<HTMLElement>('.dv63-marker');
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
      const focus = window.innerHeight * 0.52;
      const centers = dots.map((dot) => {
        if (!dot) return 0;
        const rect = dot.getBoundingClientRect();
        return rect.top + rect.height / 2;
      });
      const first = centers[0]!;
      // Follow the focus past the last step so the fill reaches the track bottom.
      const tip = Math.max(first, Math.min(rail.bottom, focus));
      const height = Math.max(0, Math.min(rail.height, tip - rail.top));
      fill.style.height = (focus < first ? 0 : height) + 'px';

      let current = -1;
      centers.forEach((center, index) => {
        if (center <= focus + 0.5) current = index;
      });
      // Fill tracks every frame; class churn only when the active step changes.
      if (current === lastCurrent) return;
      lastCurrent = current;
      items.forEach((item, index) => {
        const passed = index <= current;
        item.classList.toggle('is-past', passed && index !== current);
        item.classList.toggle('is-active', index === current);
        if (passed) item.classList.add('dv64-dot-lit');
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

    // Cards + glow: show once when ~15% of the step is in view; never hide again.
    const revealIo =
      'IntersectionObserver' in window
        ? new IntersectionObserver(
            (entries) => {
              for (const entry of entries) {
                if (!entry.isIntersecting) continue;
                const item = entry.target as HTMLElement;
                item.classList.add('dv64-revealed');
                revealIo?.unobserve(item);
              }
            },
            { threshold: 0.1, rootMargin: '0px 0px -10% 0px' },
          )
        : null;
    items.forEach((item) => revealIo?.observe(item));

    syncDotsToMarkers();
    updateTimeline();
    const settle = window.setTimeout(onResize, 50);
    window.addEventListener(LANDING_SCROLL_EVENT, scheduleTimeline);
    // Fallback when Lenis is off (reduced motion) — coalesced with the custom event.
    window.addEventListener('scroll', scheduleTimeline, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });
    return () => {
      window.clearTimeout(settle);
      cancelAnimationFrame(frame);
      revealIo?.disconnect();
      window.removeEventListener(LANDING_SCROLL_EVENT, scheduleTimeline);
      window.removeEventListener('scroll', scheduleTimeline);
      window.removeEventListener('resize', onResize);
      fill.style.removeProperty('height');
      section.querySelectorAll('.dv63-item').forEach((item) => {
        item.classList.remove('is-past', 'is-active', 'dv64-revealed', 'dv64-dot-lit');
      });
    };
  }, [reduced]);

  return (
    <section className="dv63-how" id="how-it-works" ref={sectionRef} aria-labelledby="hiw-title">
      <div className="dv63-top">
        <span className="landing-micro">A CHALLENGE, FROM START TO FINISH</span>
      </div>
      <div className="dv63-heading">
        <h2 id="hiw-title">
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
              <div className="dv63-marker">{step.marker}</div>
              <div className="dv63-copy">
                <h3>{step.title}</h3>
                <p>{step.body}</p>
              </div>
            </div>
            <div className={`hiw-stage hiw-stage--${step.side}`} role="img" aria-label={step.label}>
              {step.layers.map((layer) => (
                <img
                  key={layer.className}
                  className={`hiw-layer ${layer.className}`}
                  src={layer.src}
                  alt=""
                  width={layer.width}
                  height={layer.height}
                  loading="lazy"
                  decoding="async"
                />
              ))}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
