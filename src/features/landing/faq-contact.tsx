import { useId, useState } from 'react';
import { Brand } from '@/design-system/brand';
import './faq-contact.css';

const FAQ_ITEMS = [
  {
    q: 'What is Darve?',
    a: 'Darve is an interactive platform that connects live streamers with their audiences through viewer-suggested challenges, crowdfunded donations, and real-time content creation.',
  },
  {
    q: 'Does Darve replace Streamlabs or OBS?',
    a: 'No. DARVE is designed to complement broadcasting software, with a browser-overlay experience for displaying challenges and funding progress.',
  },
  {
    q: 'Does Darve require installation?',
    a: 'DARVE is designed as a web-based experience, with an OBS-style browser overlay for displaying challenge information. Availability of integrations depends on the product rollout.',
  },
  {
    q: 'How are payments handled?',
    a: "Payment arrangements depend on the streamer's configured payment setup. At this stage, refunds are handled manually by the streamer. Automated refunds and escrow are planned for a future version.",
  },
  {
    q: "Can I control Darve from my phone while I'm streaming?",
    a: 'Yes. Open your Darve dashboard on your phone and run everything from there: start a collection, pick a challenge, and watch funding live, without alt-tabbing out of your game.',
  },
  {
    q: 'Do I approve challenges before they go live?',
    a: 'Yes. As a Streamer, you have complete control over which challenges are presented to your audience. You can review suggestions, edit them, or decline anything that makes you uncomfortable.',
  },
  {
    q: 'Does Darve take a percentage?',
    a: "Darve takes a 10% platform fee on tips and payouts. Stripe or PayPal's own processing fees may also apply. Check the current terms before launching a funded challenge.",
  },
  {
    q: 'How does Darve increase engagement?',
    a: 'By giving viewers a direct, interactive way to influence the stream through challenges, Darve creates "must-watch" moments that keep audiences engaged longer and incentivize crowd-funded participation.',
  },
  {
    q: 'How can I get help or contact Darve?',
    a: "You can reach our support team anytime by emailing support@darve.app. We're here to help with any questions, issues, or feedback you might have!",
  },
  {
    q: 'What happens if a challenge is not funded?',
    a: 'At this stage, refunds are handled manually by the streamer. Automated refunds and escrow are planned for a future version.',
  },
] as const;

/** One question as a drawer: the panel's height eases open and shut instead of snapping. */
function FaqItem({ question, answer }: { question: string; answer: string }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <div className={`faq-item${open ? ' is-open' : ''}`}>
      <button
        type="button"
        className="faq-summary"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="faq-q">{question}</span>
        <span aria-hidden="true" className="faq-plus" />
      </button>
      <div className="faq-panel" id={panelId} role="region" aria-label={question} inert={!open}>
        <div className="faq-panel__inner">
          <p className="faq-answer">{answer}</p>
        </div>
      </div>
    </div>
  );
}

/** Concept 70 FAQ, contact, and footer — presentation only. */
export function FaqContact() {
  return (
    <>
      <section className="faq-section" id="faq" aria-labelledby="faq-title">
        <span className="faq-enter-line" aria-hidden="true" />
        <div className="faq-heading">
          <div className="faq-intro">
            <span className="landing-micro">FREQUENTLY ASKED QUESTIONS</span>
            <h2 id="faq-title">
              GOOD
              <br />
              <span>QUESTIONS.</span>
            </h2>
          </div>
          <p className="faq-heading-copy">
            Curious? We&apos;ve got answers.
            <br />
            Everything worth knowing about Darve.
          </p>
        </div>
        <div className="faq-list">
          {FAQ_ITEMS.map((item) => (
            <FaqItem key={item.q} question={item.q} answer={item.a} />
          ))}
        </div>
      </section>

      {/* Magenta bridge so last FAQ isn’t glued to Let’s Talk. */}
      <div className="faq-contact-bridge" aria-hidden="true" />

      <section className="contact-section" id="contact" aria-labelledby="contact-title">
        {/* Curtain clips this shell only — section bg stays magenta so no dark gap. */}
        <div className="contact-curtain">
          <div className="landing-micro">HAVE SOMETHING IN MIND?</div>
          <div className="contact-main">
            <div>
              <h2 id="contact-title">
                LET&apos;S
                <br />
                <span>TALK.</span>
              </h2>
            </div>
            <div className="contact-aside">
              <a className="contact-email" href="mailto:support@darve.app">
                <span>Get in touch</span>
                <strong>support@darve.app</strong>
                <span aria-hidden="true" className="contact-arrow">
                  ↗
                </span>
              </a>
              <div aria-label="Social media" className="landing-socials" role="group">
                <a
                  aria-label="Darve on X"
                  href="https://x.com/darvegg"
                  rel="noopener noreferrer"
                  target="_blank"
                >
                  <svg aria-hidden="true" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M18.9 2H22l-6.8 7.8L23 22h-6.1l-4.8-7.4L5.6 22H2.4l7.3-8.5L2 2h6.3l4.3 6.7L18.9 2Zm-1.1 18h1.7L7.4 3.9H5.6L17.8 20Z" />
                  </svg>
                </a>
                <a
                  aria-label="Darve on YouTube"
                  href="https://www.youtube.com/@darveapp"
                  rel="noopener noreferrer"
                  target="_blank"
                >
                  <svg aria-hidden="true" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M21.6 7.2a2.8 2.8 0 0 0-2-2C17.9 4.7 12 4.7 12 4.7s-5.9 0-7.6.5a2.8 2.8 0 0 0-2 2A29 29 0 0 0 2 12a29 29 0 0 0 .4 4.8 2.8 2.8 0 0 0 2 2c1.7.5 7.6.5 7.6.5s5.9 0 7.6-.5a2.8 2.8 0 0 0 2-2A29 29 0 0 0 22 12a29 29 0 0 0-.4-4.8ZM10 15.5v-7l6 3.5-6 3.5Z" />
                  </svg>
                </a>
                <a
                  aria-label="Darve on Instagram"
                  href="https://www.instagram.com/darve.gg/"
                  rel="noopener noreferrer"
                  target="_blank"
                >
                  <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
                    <rect
                      x="3"
                      y="3"
                      width="18"
                      height="18"
                      rx="5"
                      stroke="currentColor"
                      strokeWidth="2"
                    />
                    <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="2" />
                    <circle cx="17.5" cy="6.5" r="1.3" fill="currentColor" />
                  </svg>
                </a>
                <a
                  aria-label="Darve on TikTok"
                  href="https://www.tiktok.com/@darvegg"
                  rel="noopener noreferrer"
                  target="_blank"
                >
                  <svg aria-hidden="true" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M15 2h3c.3 2.5 1.7 4 4 4.3v3.2a10 10 0 0 1-4-1.1V16a7 7 0 1 1-7-7v3.4a3.6 3.6 0 1 0 3.6 3.6V2H15Z" />
                  </svg>
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>

      <footer className="landing-footer">
        <a className="footer-brand" href="/" aria-label="Darve home">
          <Brand wordmark />
        </a>
        <div className="footer-lower">
          <span className="footer-copy">© 2026 DARVE</span>
          <nav className="landing-legal" aria-label="Legal">
            <a href="/legal/terms">Terms and Conditions</a>
            <span aria-hidden="true" className="landing-legal__sep" />
            <a href="/privacy">Privacy Policy</a>
            <span aria-hidden="true" className="landing-legal__sep" />
            <a href="/safety">Safety Guidelines</a>
          </nav>
        </div>
      </footer>
    </>
  );
}
