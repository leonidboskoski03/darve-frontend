import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import './streamers-say.css';

const GAP = 18;
const DRAG_THRESHOLD = 6;

type Voice = { id: string; className: string; person: string; body: ReactNode };

const VOICES: readonly Voice[] = [
  {
    id: 'marko',
    className: 'dv62-voice-photo',
    person: 'MARKO RISTIĆ · GAMING',
    body: (
      <div className="dv62-avatar-art dv62-avatar-art--centered">
        <strong>
          LIVE
          <br />
          ON AIR
        </strong>
      </div>
    ),
  },
  {
    id: 'ana',
    className: 'dv62-voice-quote',
    person: 'ANA KOVAČ · VARIETY',
    body: (
      <>
        <span className="dv62-quote-mark">“</span>
        <p>
          My chat doesn&apos;t just react anymore. They actually get to decide what happens next.
        </p>
      </>
    ),
  },
  {
    id: 'luka',
    className: 'dv62-voice-dark',
    person: 'LUKA HORVAT · LIVE',
    body: (
      <p>
        LESS SCROLLING
        <br />
        MORE <em>CHAOS</em>
      </p>
    ),
  },
  {
    id: 'nikola',
    className: 'dv62-voice-quote',
    person: 'NIKOLA JANKOVIĆ · GAMING',
    body: (
      <>
        <span className="dv62-quote-mark">“</span>
        <p>It&apos;s the kind of audience interaction I&apos;ve always wanted in my streams.</p>
      </>
    ),
  },
  {
    id: 'ivana',
    className: 'dv62-voice-photo dv62-voice-photo-alt',
    person: 'IVANA MARIĆ · VARIETY',
    body: (
      <div className="dv62-avatar-art">
        <strong>
          THE
          <br />
          MOMENT
        </strong>
      </div>
    ),
  },
  {
    id: 'stefan',
    className: 'dv62-voice-quote',
    person: 'STEFAN PETROVIĆ · LIVE',
    body: (
      <>
        <span className="dv62-quote-mark">“</span>
        <p>The best part? The challenge isn&apos;t mine. The whole community made it happen.</p>
      </>
    ),
  },
];

function Arrow({ direction }: { direction: 'left' | 'right' }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none">
      <path
        d={direction === 'left' ? 'M19 12H5m6-6-6 6 6 6' : 'M5 12h14m-6-6 6 6-6 6'}
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Concept 70 “What streamers say” — illustrative carousel only.
 * Drag follows the pointer and snaps to a card; a card can be picked by click, tap or keyboard.
 */
export function StreamersSay() {
  const trackRef = useRef<HTMLDivElement>(null);
  const windowRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const drag = useRef({ pointer: -1, startX: 0, base: 0, moved: false });

  const metrics = useCallback(() => {
    const track = trackRef.current;
    const win = windowRef.current;
    const first = track?.firstElementChild;
    if (!track || !win || !first) return { step: 1, max: 0 };
    // The window carries padding (room for the selected card's glow); measure inside it.
    const style = getComputedStyle(win);
    const inner = win.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    return {
      step: first.getBoundingClientRect().width + GAP,
      max: Math.max(0, track.scrollWidth - inner),
    };
  }, []);

  const offsetFor = useCallback(
    (index: number) => {
      const { step, max } = metrics();
      return Math.min(max, index * step);
    },
    [metrics],
  );

  const place = useCallback((offset: number, animate: boolean) => {
    const track = trackRef.current;
    if (!track) return;
    track.classList.toggle('is-dragging', !animate);
    track.style.transform = `translate3d(${-offset}px, 0, 0)`;
  }, []);

  useEffect(() => {
    place(offsetFor(active), true);
    const onResize = () => place(offsetFor(active), true);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [active, offsetFor, place]);

  const select = (index: number) => {
    const count = VOICES.length;
    setActive(((index % count) + count) % count);
  };

  return (
    <section className="dv62-voices" id="streamers" aria-labelledby="streamers-title">
      <div className="dv62-voices-head">
        <div>
          <h2 id="streamers-title" className="dv-mask-lines">
            WHAT STREAMERS
            <br />
            <em>SAY.</em>
          </h2>
          <p className="dv62-voices-label">Illustrative examples</p>
        </div>
        <div className="dv62-voice-controls">
          <button
            type="button"
            aria-label="Previous creator reaction"
            onClick={() => select(active - 1)}
          >
            <Arrow direction="left" />
          </button>
          <button
            type="button"
            aria-label="Next creator reaction"
            onClick={() => select(active + 1)}
          >
            <Arrow direction="right" />
          </button>
        </div>
      </div>

      <div
        className="dv62-voice-window"
        ref={windowRef}
        role="region"
        aria-roledescription="carousel"
        aria-label="Creator reactions"
        onKeyDown={(event) => {
          if (event.key === 'ArrowRight') select(active + 1);
          else if (event.key === 'ArrowLeft') select(active - 1);
          else return;
          event.preventDefault();
        }}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          drag.current = {
            pointer: event.pointerId,
            startX: event.clientX,
            base: offsetFor(active),
            moved: false,
          };
        }}
        onPointerMove={(event) => {
          const state = drag.current;
          if (state.pointer !== event.pointerId) return;
          const delta = event.clientX - state.startX;
          if (!state.moved && Math.abs(delta) < DRAG_THRESHOLD) return;
          if (!state.moved) {
            state.moved = true;
            event.currentTarget.setPointerCapture(event.pointerId);
          }
          const { max } = metrics();
          // Rubber-band past either end instead of a hard stop.
          let offset = state.base - delta;
          if (offset < 0) offset *= 0.35;
          if (offset > max) offset = max + (offset - max) * 0.35;
          place(offset, false);
        }}
        onPointerUp={(event) => {
          const state = drag.current;
          if (state.pointer !== event.pointerId) return;
          drag.current.pointer = -1;
          if (!state.moved) return;
          const delta = event.clientX - state.startX;
          const { step, max } = metrics();
          const lastReachable = Math.ceil(max / step);
          const raw = (state.base - delta) / step;
          // A short flick still advances one card in the flick's direction.
          const next =
            Math.abs(delta) > 40 ? (delta < 0 ? Math.ceil(raw) : Math.floor(raw)) : Math.round(raw);
          const clamped = Math.max(0, Math.min(lastReachable, next));
          if (clamped === active) place(offsetFor(active), true);
          else setActive(clamped);
        }}
        onPointerCancel={() => {
          drag.current.pointer = -1;
          place(offsetFor(active), true);
        }}
        onClickCapture={(event) => {
          // A drag that ends over a card is not a pick.
          if (drag.current.moved) {
            event.stopPropagation();
            drag.current.moved = false;
          }
        }}
      >
        <div className="dv62-voice-track" ref={trackRef}>
          {VOICES.map((voice, index) => (
            <article
              key={voice.id}
              className={`dv62-voice-card ${voice.className}${index === active ? ' is-selected' : ''}`}
              role="group"
              aria-roledescription="slide"
              aria-label={`${index + 1} of ${VOICES.length}: ${voice.person}`}
              aria-current={index === active ? 'true' : undefined}
              tabIndex={0}
              onClick={() => select(index)}
              onFocus={() => {
                if (drag.current.pointer === -1) setActive(index);
              }}
            >
              {voice.body}
              <div className="dv62-voice-person">
                <small>{voice.person}</small>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
