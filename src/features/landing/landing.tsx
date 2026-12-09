import { useCallback, useEffect, useRef, useState } from 'react';
import { Brand } from '@/design-system/brand';
import { useLandingScroll } from '@/motion/landing-scroll';
import { useMotionPreference } from '@/motion/use-motion-preference';
import { ConnectMenu, type ConnectProvider } from './connect-menu';
import type { ComponentProps } from 'react';
import { Experience } from './experience';
import { HowItWorks } from './how-it-works';
import { ParticleField } from './particle-field';
import { FaqContact } from './faq-contact';
import { StreamersSay } from './streamers-say';
/* Static Geist 600 for the outlined hero line — variable contours show inner strokes. */
import '@fontsource/geist/latin-600.css';
import './landing.css';

export function Landing({
  connectHref,
  onConnect,
  OverlayDemo,
}: {
  connectHref: string;
  onConnect?: ((provider: ConnectProvider) => Promise<unknown> | null) | undefined;
} & ComponentProps<typeof Experience>) {
  const rootRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [soundOn, setSoundOn] = useState(false);
  const [hasAudio, setHasAudio] = useState(false);
  const reduced = useMotionPreference();
  useLandingScroll(rootRef);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const tryPlay = () => {
      if (reduced) {
        video.pause();
        return;
      }
      void video.play().catch(() => undefined);
    };

    const detectAudio = () => {
      const media = video as HTMLVideoElement & {
        audioTracks?: { length: number };
        mozHasAudio?: boolean;
        webkitAudioDecodedByteCount?: number;
      };
      let detected = false;
      if (media.audioTracks) detected = media.audioTracks.length > 0;
      else if (typeof media.mozHasAudio === 'boolean') detected = media.mozHasAudio;
      else if (typeof media.webkitAudioDecodedByteCount === 'number')
        detected = media.webkitAudioDecodedByteCount > 0;
      setHasAudio((prev) => (prev === detected ? prev : detected));
      if (detected) video.removeEventListener('timeupdate', detectAudio);
    };

    tryPlay();
    video.addEventListener('loadeddata', tryPlay);
    video.addEventListener('canplay', tryPlay);
    video.addEventListener('loadedmetadata', detectAudio);
    // Chromium often only exposes decoded audio after playback progresses.
    video.addEventListener('timeupdate', detectAudio);

    let observer: IntersectionObserver | null = null;
    if ('IntersectionObserver' in window) {
      observer = new IntersectionObserver(
        (entries) => {
          const onScreen = entries.some((entry) => entry.isIntersecting);
          if (onScreen) tryPlay();
          else video.pause();
        },
        { threshold: 0.12, rootMargin: '0px 0px -8% 0px' },
      );
      observer.observe(video);
    }

    return () => {
      observer?.disconnect();
      video.removeEventListener('loadeddata', tryPlay);
      video.removeEventListener('canplay', tryPlay);
      video.removeEventListener('loadedmetadata', detectAudio);
      video.removeEventListener('timeupdate', detectAudio);
    };
  }, [reduced]);

  const toggleShowcaseSound = useCallback(() => {
    const video = videoRef.current;
    if (!video || !hasAudio) return;
    const next = !soundOn;
    video.muted = !next;
    video.volume = 1;
    setSoundOn(next);
    void video.play().catch(() => undefined);
  }, [hasAudio, soundOn]);

  return (
    <div className="landing" ref={rootRef}>
      <div className="landing-shell">
        <header className="landing-nav">
          <a className="landing-nav__brand" href="/" aria-label="Darve home">
            <Brand wordmark />
          </a>
          <nav className="landing-nav__links" aria-label="Primary">
            <div className="landing-nav__center">
              <a href="#how-it-works">The experience</a>
              <a href="#experience">Action</a>
              <a href="#faq">FAQ</a>
              <a href="#contact">Contact</a>
            </div>
            <ConnectMenu connectHref={connectHref} onConnect={onConnect} />
          </nav>
        </header>

        <section className="landing-hero" aria-labelledby="landing-title">
          <ParticleField />
          <div className="landing-hero__content">
            <h1 id="landing-title" className="hero-stage">
              <span className="landing-hero__line">TURN CHAT IDEAS</span>
              <span className="landing-hero__line landing-hero__line--outline">INTO PAID</span>
              <span className="landing-hero__line landing-hero__line--legendary">CHALLENGES</span>
            </h1>
            <p className="landing-hero__description hero-stage">
              <span>Viewers suggest challenges in</span>
              <span>chat and pay to see you do them live.</span>
            </p>
            <div className="darve-showcase-frame hero-stage">
              <div className="darve-showcase-inner">
                <div
                  className={`darve-showcase-sound${soundOn ? ' is-on' : ''}${hasAudio ? ' has-audio' : ''}`}
                >
                  <video
                    ref={videoRef}
                    autoPlay={!reduced}
                    muted={!soundOn}
                    loop
                    playsInline
                    preload="none"
                    src="/videos/darve-showcase.mp4"
                    aria-label="Darve product showcase"
                  />
                  {hasAudio ? (
                    <button
                      type="button"
                      className="darve-showcase-sound__hit"
                      onClick={toggleShowcaseSound}
                      aria-pressed={soundOn}
                      aria-label={soundOn ? 'Mute showcase video' : 'Unmute showcase video'}
                    >
                      <span className="darve-showcase-sound__hint">
                        {soundOn ? 'SOUND ON · CLICK TO MUTE' : 'CLICK FOR SOUND'}
                      </span>
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          </div>
        </section>

        <HowItWorks />
        <Experience OverlayDemo={OverlayDemo} />
        <StreamersSay />
        <FaqContact />
      </div>
    </div>
  );
}
