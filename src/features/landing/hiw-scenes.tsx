import type { CSSProperties } from 'react';

/*
 * How It Works scenes rebuilt as DOM (they were flat screenshots). Markup holds the
 * finished state, so reduced motion and no-JS show the complete picture; the landing
 * motion adapter (`@/motion/landing-hiw`) rewinds each piece and builds it up on scroll
 * through the `data-hiw` hooks. Everything here is illustrative and aria-hidden: the
 * stage around it carries one descriptive label.
 */

const CHAT = [
  {
    user: 'mossandink',
    color: '#b48cff',
    idea: true,
    text: 'draw a capybara running a coffee shop',
  },
  {
    user: 'pixelotter',
    color: '#6fb6ff',
    idea: true,
    text: 'turn a viewer’s pet into a fantasy boss',
  },
  { user: 'nova_tips', color: '#6fe0a4', idea: false, text: 'this is gonna be good' },
  { user: 'NextLevelTV', color: '#ffc35c', idea: true, text: 'design an underwater train station' },
  { user: 'sketchfox', color: '#c98bff', idea: true, text: 'turn chat emotes into a movie poster' },
  { user: 'inkgoblin', color: '#ff8a8a', idea: true, text: 'eat a spoon of hot sauce' },
  { user: 'kitebyte', color: '#7fd0ff', idea: true, text: 'speedrun a portrait with eyes closed' },
] as const;

const IDEA_COUNT = CHAT.filter((message) => message.idea).length;

const SHORTLIST = [
  { user: 'mossandink', title: 'Draw a capybara running a coffee shop' },
  { user: 'pixelotter', title: 'Turn a viewer’s pet into a fantasy boss' },
  { user: 'NextLevelTV', title: 'Design an underwater train station' },
] as const;

const OTHER = { user: 'sketchfox', title: 'Turn chat emotes into a movie poster' } as const;

const TIMES = ['5 min', '10 min', '15 min', '30 min'] as const;

/* Soft embers that drift out of a landing tip: direction and reach (share of the scene). */
const SPARKS = Array.from({ length: 14 }, (_, index) => {
  const angle = (index / 14) * Math.PI * 2 + (index % 3) * 0.35;
  const reach = 0.07 + ((index * 37) % 10) / 100;
  return {
    dx: (Math.cos(angle) * reach).toFixed(3),
    dy: (Math.sin(angle) * reach * 0.8 - 0.02).toFixed(3),
    size: `${0.55 + ((index * 53) % 7) / 10}cqw`,
  };
});

const TIPS = [
  { user: 'nova_tips', initial: 'N', color: '#5fd39a', amount: '+€5.00' },
  { user: 'kitebyte', initial: 'K', color: '#6fb6ff', amount: '+€10.00' },
  { user: 'mossandink', initial: 'M', color: '#b48cff', amount: '+€17.50' },
] as const;

/** Funding steps the overlay counts through as each tip lands (EUR). */
const RAISED_STEPS = [17.5, 22.5, 32.5, 50] as const;
const GOAL = 50;

function PinIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle cx="8" cy="8" r="2.2" fill="currentColor" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="m4.5 4.5 7 7m0-7-7 7"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

function ChevronIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="M4 6h8l-4 4.5z" />
    </svg>
  );
}

/*
 * A 21×21 code laid out like a real version-1 QR: three finder squares, timing rows and
 * deterministic data modules (fixed seed), so it reads as a QR and never shifts between
 * renders. Illustration only: it encodes nothing.
 */
const QR_SIZE = 21;
const QR_FINDERS = [
  [0, 0],
  [QR_SIZE - 7, 0],
  [0, QR_SIZE - 7],
] as const;
const QR_MODULES = (() => {
  const inFinder = (x: number, y: number) =>
    QR_FINDERS.some(([fx, fy]) => x >= fx - 1 && x <= fx + 7 && y >= fy - 1 && y <= fy + 7);
  let seed = 0x2f6b9d;
  const random = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const modules: { x: number; y: number }[] = [];
  for (let y = 0; y < QR_SIZE; y += 1) {
    for (let x = 0; x < QR_SIZE; x += 1) {
      if (inFinder(x, y)) continue;
      const timing = (x === 6 || y === 6) && (x + y) % 2 === 0;
      if (timing || (x !== 6 && y !== 6 && random() < 0.48)) modules.push({ x, y });
    }
  }
  return modules;
})();

function QrCode() {
  return (
    <svg className="hs-qr__code" viewBox={`-1 -1 ${QR_SIZE + 2} ${QR_SIZE + 2}`} aria-hidden="true">
      {QR_FINDERS.map(([x, y]) => (
        <g key={`${x}-${y}`} data-hiw="qr-finder">
          <path d={`M${x} ${y}h7v7h-7z M${x + 1} ${y + 1}v5h5v-5z`} fillRule="evenodd" />
          <rect x={x + 2} y={y + 2} width="3" height="3" />
        </g>
      ))}
      {QR_MODULES.map(({ x, y }) => (
        <rect
          key={`${x}-${y}`}
          data-hiw="qr-cell"
          data-d={x + y}
          x={x}
          y={y}
          width="1.02"
          height="1.02"
        />
      ))}
    </svg>
  );
}

function ReviewList({ ghost = false }: { ghost?: boolean }) {
  const rowHook = ghost ? undefined : 'row';
  return (
    <>
      <div className="hs-review__head" data-hiw={ghost ? undefined : 'bit'}>
        <strong className="hs-title">
          Recent Activity <span className="hs-badge">{IDEA_COUNT}</span>
        </strong>
        <span className="hs-pill">Collected challenges ({IDEA_COUNT})</span>
      </div>
      <div className="hs-review__label" data-hiw={ghost ? undefined : 'bit'}>
        Recommended
      </div>
      {SHORTLIST.map((row, index) => (
        <div
          className="hs-row"
          data-hiw={ghost ? (index === 0 ? 'ghost-pick' : 'ghost-row') : rowHook}
          key={row.user}
        >
          <span className="hs-row__n">{index + 1}.</span>
          <span className="hs-row__text">
            <small>{row.user}</small>
            <span>{row.title}</span>
          </span>
          <span
            className="hs-btn hs-btn--primary hs-accept"
            data-hiw={ghost ? (index === 0 ? 'ghost-accept' : undefined) : 'accept'}
          >
            Accept
            <i className="hs-shine" data-hiw={ghost ? undefined : 'shine'} />
          </span>
          <span className="hs-icon">
            <PinIcon />
          </span>
          <span className="hs-icon hs-icon--x">
            <CloseIcon />
          </span>
        </div>
      ))}
      <div
        className="hs-review__label hs-review__label--muted"
        data-hiw={ghost ? undefined : 'bit'}
      >
        All challenges
      </div>
      <div className="hs-row hs-row--muted" data-hiw={ghost ? 'ghost-row' : rowHook}>
        <span className="hs-row__n">4.</span>
        <span className="hs-row__text">
          <small>{OTHER.user}</small>
          <span>{OTHER.title}</span>
        </span>
        <span className="hs-btn hs-btn--primary hs-accept" data-hiw={ghost ? undefined : 'accept'}>
          Accept
          <i className="hs-shine" data-hiw={ghost ? undefined : 'shine'} />
        </span>
        <span className="hs-icon">
          <PinIcon />
        </span>
        <span className="hs-icon hs-icon--x">
          <CloseIcon />
        </span>
      </div>
    </>
  );
}

/** Step 01 — a collection round counting down while chat sends #darve ideas. */
export function CollectScene() {
  return (
    <div className="hs-scene hs-scene--collect" aria-hidden="true">
      <div className="hs-card hs-collect" data-hiw="card">
        <div className="hs-collect__head" data-hiw="bit">
          <strong className="hs-title">Collecting</strong>
          <span className="hs-link">Open collection setup</span>
        </div>
        <p className="hs-muted" data-hiw="bit">
          Ideas from chat appear below when this round finishes.
        </p>
        <div className="hs-ring" data-hiw="ring-wrap">
          <svg className="hs-ring__svg" viewBox="0 0 100 100">
            <circle className="hs-ring__track" cx="50" cy="50" r="44" pathLength="60" />
            <circle
              className="hs-ring__arc"
              data-hiw="ring"
              cx="50"
              cy="50"
              r="44"
              pathLength="60"
              strokeDasharray="60"
              strokeDashoffset="18"
            />
          </svg>
          <span className="hs-ring__value">
            <strong data-hiw="seconds" data-from="60" data-to="42">
              42
            </strong>
            <span>sec left</span>
          </span>
        </div>
        <span className="hs-btn hs-btn--primary hs-btn--block" data-hiw="bit">
          <i className="hs-stop" />
          Stop early
        </span>
        <div className="hs-status" data-hiw="bit">
          <i className="hs-dot hs-dot--green" />
          Twitch · Connected as Avery Draws
        </div>
      </div>

      <div className="hs-card hs-chat" data-hiw="chat">
        <div className="hs-chat__head" data-hiw="chat-bit">
          <strong>Stream chat</strong>
          <span className="hs-live">
            <i className="hs-live__dot" />
            LIVE
          </span>
        </div>
        <div className="hs-chat__pinned" data-hiw="chat-bit">
          <b>Avery Draws</b> Write your challenge now, start with #darve
        </div>
        <div className="hs-chat__feed">
          {CHAT.map((message) => (
            <div
              className="hs-chat__msg"
              data-hiw="msg"
              data-idea={message.idea ? 'true' : undefined}
              key={message.user}
            >
              <span className="hs-chat__line">
                <b style={{ color: message.color }}>{message.user}</b>{' '}
                {message.idea ? <span className="hs-tag">#darve</span> : null} {message.text}
              </span>
            </div>
          ))}
        </div>
        <div className="hs-chat__foot" data-hiw="chat-bit">
          <span data-hiw="ideas">{IDEA_COUNT}</span> ideas captured
        </div>
      </div>
    </div>
  );
}

/** Step 02 — Darve shortlists the round and flags an unsafe idea. */
export function ReviewScene() {
  return (
    <div className="hs-scene hs-scene--review" aria-hidden="true">
      <div className="hs-card hs-review" data-hiw="card">
        <ReviewList />
        <span className="hs-scan" data-hiw="scan" />
      </div>
      <div className="hs-card hs-reject" data-hiw="reject">
        <span className="hs-reject__icon">!</span>
        <span className="hs-reject__text">
          <small>
            inkgoblin · <b>Not recommended</b>
          </small>
          <span className="hs-strike">
            Eat a spoon of hot sauce
            <i data-hiw="strike" />
          </span>
        </span>
        <span className="hs-unsafe" data-hiw="unsafe">
          Unsafe
        </span>
      </div>
    </div>
  );
}

/** Step 03 — the streamer tunes the goal and the window before accepting. */
export function ConfigureScene() {
  return (
    <div className="hs-scene hs-scene--configure" aria-hidden="true">
      <div className="hs-card hs-review hs-review--ghost" data-hiw="ghost">
        <ReviewList ghost />
      </div>
      {/* The streamer's pointer: accepts the top idea, which opens the configure window. */}
      <span className="hs-cursor" data-hiw="cursor">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M4 2.5 19.5 13l-7 1.3 4.2 7.2-2.6 1.5-4.2-7.3L4.8 20z"
            fill="#fff"
            stroke="#12151a"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      <div className="hs-card hs-modal" data-hiw="card">
        <div className="hs-modal__head" data-hiw="part">
          <strong className="hs-title hs-title--lg">Configure challenge</strong>
          <span className="hs-close">
            <CloseIcon />
          </span>
        </div>
        <p className="hs-muted" data-hiw="part">
          Accept one idea from this round.
        </p>
        <div className="hs-quote" data-hiw="part">
          Draw a capybara running a coffee shop
        </div>
        <div className="hs-fields" data-hiw="part">
          <span className="hs-field hs-field--grow">
            <span className="hs-field__label">Funding goal</span>
            <span className="hs-input hs-input--focus">
              €&nbsp;
              <b data-hiw="goal" data-steps="20,75,50">
                50.00
              </b>
              <i className="hs-caret" />
            </span>
          </span>
          <span className="hs-field">
            <span className="hs-field__label">Currency</span>
            <span className="hs-input hs-select">
              EUR
              <ChevronIcon />
            </span>
          </span>
        </div>
        <span className="hs-field__label" data-hiw="part">
          Time for viewers to fund it
        </span>
        <div className="hs-chips" data-hiw="part">
          {TIMES.map((time, index) => (
            <span className={`hs-chip${index === 1 ? ' is-on' : ''}`} data-hiw="chip" key={time}>
              {/* Picking lands like a drop: a swirl fills the chip and a ripple rings out. */}
              <i className="hs-chip__fill" data-hiw="chip-fill" />
              <i className="hs-chip__ripple" data-hiw="chip-ripple" />
              <span className="hs-chip__label">{time}</span>
            </span>
          ))}
          <i className="hs-drop" data-hiw="drop" data-path="0,3,1" />
        </div>
        <div className="hs-actions" data-hiw="part">
          <span className="hs-btn">Cancel</span>
          <span className="hs-btn hs-btn--primary hs-btn--grow" data-hiw="review">
            Review exact terms
            <i className="hs-shine" data-hiw="shine" />
          </span>
        </div>
      </div>
    </div>
  );
}

/** Step 04 — tips fly in, the overlay fills and the challenge is funded. */
export function FundScene() {
  const final = RAISED_STEPS[RAISED_STEPS.length - 1]!;
  return (
    <div className="hs-scene hs-scene--fund" aria-hidden="true">
      <div className="hs-card hs-overlay" data-hiw="card">
        <div className="hs-overlay__main">
          <div className="hs-overlay__top" data-hiw="bit">
            <span className="hs-overlay__label">Darve challenge:</span>
            <strong className="hs-overlay__time" data-hiw="clock" data-from="532" data-to="520">
              8:40
            </strong>
          </div>
          <strong className="hs-overlay__title" data-hiw="bit">
            Draw a capybara running a coffee shop
          </strong>
          <div className="hs-overlay__amount" data-hiw="bit">
            <b>
              <span data-hiw="raised" data-steps={RAISED_STEPS.join(',')}>
                {final.toFixed(2)}
              </span>{' '}
              EUR
            </b>
            <small>of {GOAL.toFixed(2)} EUR</small>
          </div>
          <div className="hs-bar hs-overlay__bar" data-hiw="bit">
            <span data-hiw="bar" data-goal={GOAL} />
          </div>
          <div className="hs-overlay__meta" data-hiw="bit">
            <span>
              <i>Ideas</i> <b>mossandink</b>
            </span>
            <span>
              <i>Latest</i> <b>nova_tips</b>
            </span>
            <span>
              <i>Top</i> <b>kitebyte</b>
            </span>
          </div>
        </div>
        <div className="hs-qr" data-hiw="qr">
          <span className="hs-qr__brand">
            <i className="hs-qr__mark" />
            DARVE
          </span>
          <span className="hs-qr__box">
            <QrCode />
            <i className="hs-qr__scan" data-hiw="qr-scan" />
          </span>
          <span className="hs-qr__label">Scan to fund</span>
        </div>
        <span className="hs-funded" data-hiw="funded">
          Funded
        </span>
        <span className="hs-flash" data-hiw="flash" />
        <span className="hs-sparks" data-hiw="sparks">
          {SPARKS.map((spark, index) => (
            <i
              key={index}
              data-dx={spark.dx}
              data-dy={spark.dy}
              style={{ '--s': spark.size } as CSSProperties}
            />
          ))}
        </span>
      </div>

      {TIPS.map((tip, index) => (
        <div className={`hs-card hs-tip hs-tip--${index + 1}`} data-hiw="tip" key={tip.user}>
          <span className="hs-tip__avatar" style={{ background: tip.color }}>
            {tip.initial}
          </span>
          <b>{tip.amount}</b>
          <span>{tip.user}</span>
        </div>
      ))}

      <div className="hs-phone" data-hiw="phone">
        <span className="hs-phone__notch" />
        <div className="hs-phone__head" data-hiw="phone-bit">
          <span className="hs-tip__avatar hs-phone__avatar">A</span>
          <span>
            <b>Avery Draws</b>
            <small>● LIVE</small>
          </span>
        </div>
        <strong className="hs-phone__title" data-hiw="phone-bit">
          Draw a capybara running a coffee shop
        </strong>
        <div className="hs-phone__progress" data-hiw="phone-bit">
          <span>
            <b data-hiw="phone-raised">€{final.toFixed(2)}</b>
            <small>of €{GOAL.toFixed(2)}</small>
          </span>
          <span className="hs-mono">8:40</span>
          <span className="hs-bar hs-bar--thin">
            <span data-hiw="phone-bar" />
          </span>
        </div>
        <span className="hs-phone__label hs-mono" data-hiw="phone-bit">
          Choose an amount
        </span>
        <strong className="hs-phone__amount" data-hiw="phone-bit">
          €10
        </strong>
        <div className="hs-phone__chips" data-hiw="phone-bit">
          <span>€2</span>
          <span>€5</span>
          <span className="is-on" data-hiw="phone-pick">
            €10
          </span>
        </div>
        <div className="hs-phone__seg" data-hiw="phone-bit">
          <span className="is-on">Stripe</span>
          <span>PayPal</span>
        </div>
        <span className="hs-btn hs-btn--primary hs-btn--block hs-phone__fund" data-hiw="fund">
          Fund €10.00
          <i className="hs-shine" data-hiw="shine" />
        </span>
        <small className="hs-phone__foot" data-hiw="phone-bit">
          Secure payment · No account needed
        </small>
      </div>
    </div>
  );
}
