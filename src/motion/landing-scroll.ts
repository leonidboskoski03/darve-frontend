import { useEffect, type RefObject } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import { useMotionPreference } from './use-motion-preference';
import 'lenis/dist/lenis.css';

gsap.registerPlugin(ScrollTrigger);

/** Dispatched on every Lenis scroll so How It Works stays synced to the same scroll root. */
export const LANDING_SCROLL_EVENT = 'darve:landing-scroll';

/**
 * Concept 70 scroll stack for the public landing:
 * Lenis (duration 1.15) + GSAP ticker bridge + ScrollTrigger reveals.
 * Presentation only — no business side effects on animation completion.
 */
export function useLandingScroll(rootRef: RefObject<HTMLElement | null>) {
  const reduced = useMotionPreference();
  useEffect(() => {
    const root = rootRef.current;
    if (!root || reduced) return;

    root.classList.add('dv-motion');
    document.documentElement.classList.add('lenis', 'lenis-smooth');

    const lenis = new Lenis({
      // Exact Concept 70 inertia — gsap.ticker is the only RAF driver (autoRaf stays false).
      autoRaf: false,
      duration: 1.15,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      touchMultiplier: 1.35,
      syncTouch: false,
    });

    // Coalesce scroll fan-out to one frame — keeps HIW/timeline cheap under Lenis.
    let scrollNotifyFrame = 0;
    const notifyScroll = () => {
      if (scrollNotifyFrame) return;
      scrollNotifyFrame = requestAnimationFrame(() => {
        scrollNotifyFrame = 0;
        window.dispatchEvent(new Event(LANDING_SCROLL_EVENT));
        ScrollTrigger.update();
      });
    };
    lenis.on('scroll', notifyScroll);

    const ticker = (time: number) => {
      lenis.raf(time * 1000);
    };
    gsap.ticker.add(ticker);

    const ctx = gsap.context(() => {
      const mobile = window.matchMedia('(max-width: 52rem)').matches;
      const stages = root.querySelectorAll<HTMLElement>('.hero-stage');
      if (stages.length) {
        gsap.set(stages, { opacity: 0, y: mobile ? 16 : 36 });
        gsap.to(stages, {
          opacity: 1,
          y: 0,
          duration: mobile ? 0.7 : 0.95,
          ease: 'power3.out',
          stagger: mobile ? 0.06 : 0.11,
          delay: 0.05,
          clearProps: 'transform',
        });
      }

      const reveals = gsap.utils.toArray<HTMLElement>(root.querySelectorAll('.dv-reveal'));
      reveals.forEach((el, i) => {
        // First-fold rail must not start translated — that left a dead gap under the hero on phones.
        if (el.matches('.landing-rail')) {
          gsap.set(el, { opacity: 1, y: 0, clearProps: 'transform' });
          return;
        }
        const fromY = mobile ? 18 : el.matches('.dv63-heading, h2') ? 56 : 40;
        gsap.fromTo(
          el,
          { opacity: 0, y: fromY },
          {
            opacity: 1,
            y: 0,
            duration: mobile ? 0.7 : 0.95,
            ease: 'power3.out',
            clearProps: 'transform',
            scrollTrigger: {
              trigger: el,
              start: mobile ? 'top 92%' : 'top 88%',
              end: 'top 55%',
              toggleActions: 'play none none none',
              once: true,
            },
            delay: Math.min(0.12, (i % 3) * 0.03),
          },
        );
      });

      const frame = root.querySelector('.darve-showcase-frame');
      const hero = root.querySelector('.landing-hero');
      if (frame && hero && !mobile) {
        gsap.fromTo(
          frame,
          { y: 28 },
          {
            y: -18,
            ease: 'none',
            scrollTrigger: {
              trigger: hero,
              start: 'top top',
              end: 'bottom top',
              scrub: true,
            },
          },
        );
      }

      const bigTitles = gsap.utils.toArray<HTMLElement>(
        root.querySelectorAll(
          '.dv63-heading h2, .experience > h2, .dv62-voices-head h2, .faq-heading h2, .contact-main h2',
        ),
      );
      bigTitles.forEach((title) => {
        gsap.fromTo(
          title,
          { opacity: 0, y: mobile ? 24 : 72 },
          {
            opacity: 1,
            y: 0,
            duration: mobile ? 0.75 : 1.05,
            ease: 'power3.out',
            clearProps: 'transform',
            scrollTrigger: {
              trigger: title,
              start: 'top 92%',
              once: true,
            },
          },
        );
      });

      const challenges = gsap.utils.toArray<HTMLElement>(
        root.querySelectorAll('.experience .challenge'),
      );
      if (challenges.length) {
        gsap.fromTo(
          challenges,
          { opacity: 0, y: 28 },
          {
            opacity: 1,
            y: 0,
            duration: 0.75,
            ease: 'power3.out',
            stagger: 0.09,
            clearProps: 'transform',
            scrollTrigger: {
              trigger: root.querySelector('.experience'),
              start: 'top 75%',
              once: true,
            },
          },
        );
      }
    }, root);

    const onNavClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const link = target.closest('a[href^="#"]');
      if (!(link instanceof HTMLAnchorElement)) return;
      const id = link.getAttribute('href');
      if (!id || id === '#') return;
      const section = root.querySelector(id);
      if (!(section instanceof HTMLElement)) return;
      event.preventDefault();
      lenis.scrollTo(section, { offset: 0 });
    };
    root.addEventListener('click', onNavClick);

    return () => {
      root.removeEventListener('click', onNavClick);
      cancelAnimationFrame(scrollNotifyFrame);
      ctx.revert();
      gsap.ticker.remove(ticker);
      lenis.destroy();
      root.classList.remove('dv-motion');
      document.documentElement.classList.remove('lenis', 'lenis-smooth');
    };
  }, [rootRef, reduced]);
}
