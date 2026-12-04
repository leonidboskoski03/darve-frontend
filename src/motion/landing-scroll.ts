import { useEffect, type RefObject } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';

gsap.registerPlugin(ScrollTrigger);

/** Dispatched on every Lenis scroll so How It Works stays synced to the same scroll root. */
export const LANDING_SCROLL_EVENT = 'darve:landing-scroll';

/**
 * Concept 70 scroll stack for the public landing:
 * Lenis + GSAP ticker bridge + ScrollTrigger reveals.
 * Presentation only — no business side effects on animation completion.
 */
export function useLandingScroll(rootRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    if (window.location.hash) {
      history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    window.scrollTo(0, 0);

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      root
        .querySelectorAll(
          '.dv-reveal, .hero-stage, .darve-showcase-frame, .dv62-voices-head h2, .dv62-voice-card, .faq-enter-line, .faq-heading h2, .faq-heading-copy, .faq-item, .contact-curtain, .contact-main h2, .contact-aside',
        )
        .forEach((node) => {
          const el = node as HTMLElement;
          el.style.opacity = '1';
          el.style.transform = 'none';
          el.style.clipPath = 'none';
        });
      return;
    }

    root.classList.add('dv-motion');
    document.documentElement.classList.add('lenis', 'lenis-smooth');

    const coarse = window.matchMedia('(pointer: coarse)').matches;
    const lenis = new Lenis({
      // Same Concept 70 feel, slightly less inertia so scroll stays crisp under load.
      autoRaf: false,
      duration: coarse ? 0.95 : 1.05,
      easing: (t) => {
        const x = Math.min(1, Math.max(0, t));
        return 1 - Math.pow(1 - x, 3.15);
      },
      smoothWheel: true,
      wheelMultiplier: coarse ? 0.95 : 1,
      touchMultiplier: coarse ? 1.12 : 1.2,
      syncTouch: false,
    });

    // iOS toolbar resize thrash makes scrubbed timelines hitch — ignore those resizes.
    ScrollTrigger.config({
      ignoreMobileResize: true,
      // Skip mid-scroll callbacks we don't need; scrub still samples every frame.
      limitCallbacks: true,
    });

    lenis.scrollTo(0, { immediate: true });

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
    // Catch up after frame drops without compounding hitchiness.
    gsap.ticker.lagSmoothing(750, 33);

    const ctx = gsap.context(() => {
      const mobile = window.matchMedia('(max-width: 52rem)').matches;
      const frame = root.querySelector<HTMLElement>('.darve-showcase-frame');
      const hero = root.querySelector<HTMLElement>('.landing-hero');
      const startScale = mobile ? 0.99 : 0.982;

      // Keep the video frame out of the hero-stage y/clearProps tween — that was
      // fighting the Plat4m scale scrub (full → small → big flicker).
      const stages = gsap.utils
        .toArray<HTMLElement>(root.querySelectorAll('.hero-stage'))
        .filter((el) => el !== frame);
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

      if (frame && hero) {
        gsap.set(frame, {
          opacity: 0,
          scale: startScale,
          transformOrigin: '50% 50%',
          force3D: true,
        });
        gsap.to(frame, {
          opacity: 1,
          duration: mobile ? 0.7 : 0.95,
          ease: 'power3.out',
          delay: mobile ? 0.17 : 0.27,
        });
        gsap.to(frame, {
          scale: 1,
          ease: 'none',
          scrollTrigger: {
            trigger: hero,
            start: 'top top',
            end: mobile ? 'top+=220 top' : 'top+=360 top',
            scrub: mobile ? 0.35 : 0.45,
            invalidateOnRefresh: true,
            fastScrollEnd: true,
            onRefresh: () => {
              frame.style.willChange = 'transform';
            },
            onLeave: () => {
              frame.style.willChange = 'auto';
            },
            onEnterBack: () => {
              frame.style.willChange = 'transform';
            },
          },
        });
      }

      // Streamers — keep the scroll rise, travel a bit less so it feels cleaner.
      const streamersTitle = root.querySelector<HTMLElement>('.dv62-voices-head h2');
      if (streamersTitle) {
        gsap.set(streamersTitle, { force3D: true });
        gsap.fromTo(
          streamersTitle,
          { opacity: 0, y: mobile ? 64 : 140 },
          {
            opacity: 1,
            y: 0,
            ease: 'none',
            scrollTrigger: {
              trigger: streamersTitle,
              start: 'top bottom+=8%',
              end: mobile ? 'top 56%' : 'top 42%',
              scrub: mobile ? 0.3 : 0.4,
              invalidateOnRefresh: true,
              fastScrollEnd: true,
            },
          },
        );
      }

      const voiceCards = gsap.utils.toArray<HTMLElement>(root.querySelectorAll('.dv62-voice-card'));
      if (voiceCards.length) {
        gsap.fromTo(
          voiceCards,
          { opacity: 0, y: mobile ? 28 : 52 },
          {
            opacity: 1,
            y: 0,
            duration: mobile ? 0.5 : 0.7,
            ease: 'power2.out',
            stagger: mobile ? 0.05 : 0.08,
            force3D: true,
            clearProps: 'transform',
            scrollTrigger: {
              trigger: root.querySelector('.dv62-voices'),
              start: 'top 80%',
              once: true,
              invalidateOnRefresh: true,
            },
          },
        );
      }

      // FAQ — title fades in place (opacity only); then rows slide from the left.
      const faq = root.querySelector<HTMLElement>('.faq-section');
      const faqLine = root.querySelector<HTMLElement>('.faq-enter-line');
      const faqTitle = root.querySelector<HTMLElement>('.faq-heading h2');
      const faqCopy = root.querySelector<HTMLElement>('.faq-heading-copy');
      const faqMicro = faq?.querySelector<HTMLElement>('.landing-micro');
      const faqItems = gsap.utils.toArray<HTMLElement>(root.querySelectorAll('.faq-item'));
      if (faq && faqLine) {
        gsap.fromTo(
          faqLine,
          { scaleX: 0 },
          {
            scaleX: 1,
            ease: 'none',
            scrollTrigger: {
              trigger: faq,
              start: 'top 85%',
              end: 'top 45%',
              scrub: mobile ? 0.25 : 0.35,
              fastScrollEnd: true,
            },
          },
        );
      }
      if (faq) {
        const fadeNodes = [faqMicro, faqTitle, faqCopy].filter(Boolean) as HTMLElement[];
        if (fadeNodes.length) gsap.set(fadeNodes, { opacity: 0 });
        if (faqItems.length) gsap.set(faqItems, { opacity: 0, x: mobile ? -24 : -56 });

        const faqTl = gsap.timeline({
          scrollTrigger: {
            trigger: faq,
            start: 'top 72%',
            once: true,
          },
        });
        if (fadeNodes.length) {
          faqTl.to(fadeNodes, {
            opacity: 1,
            duration: 0.75,
            ease: 'power2.out',
            stagger: 0.06,
          });
        }
        if (faqItems.length) {
          // Middle pace: slower than the first cut, faster than the last slowdown.
          faqTl.to(
            faqItems,
            {
              opacity: 1,
              x: 0,
              duration: mobile ? 0.65 : 0.88,
              ease: 'power2.out',
              stagger: mobile ? 0.07 : 0.095,
              force3D: true,
              clearProps: 'transform',
            },
            '-=0.08',
          );
        }
      }

      // Let’s Talk — clip the inner curtain only; section stays solid magenta (no dark gap).
      const contact = root.querySelector<HTMLElement>('.contact-section');
      const contactCurtain = root.querySelector<HTMLElement>('.contact-curtain');
      const contactBridge = root.querySelector<HTMLElement>('.faq-contact-bridge');
      if (contact && contactCurtain) {
        contact
          .querySelectorAll<HTMLElement>('.landing-micro, .contact-main h2, .contact-aside')
          .forEach((el) => {
            gsap.set(el, { opacity: 1, clearProps: 'transform' });
          });
        gsap.fromTo(
          contactCurtain,
          { clipPath: 'inset(100% 0 0 0)' },
          {
            clipPath: 'inset(0% 0 0% 0)',
            ease: 'none',
            scrollTrigger: {
              trigger: contactBridge ?? contact,
              start: 'top bottom',
              end: mobile ? 'top 48%' : 'top 34%',
              scrub: mobile ? 0.2 : 0.3,
              invalidateOnRefresh: true,
              fastScrollEnd: true,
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
      lenis.scrollTo(section, {
        offset: 0,
        duration: coarse ? 0.95 : 1.2,
        easing: (t: number) => 1 - Math.pow(1 - t, 3),
      });
    };
    root.addEventListener('click', onNavClick);

    let resizeTimer = 0;
    const onResize = () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        ScrollTrigger.refresh();
      }, 140);
    };
    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('orientationchange', onResize, { passive: true });

    // After layout settles (fonts / HIW), refresh triggers so scrubbed sections don’t stick.
    const bootRefresh = window.setTimeout(() => ScrollTrigger.refresh(), 180);

    return () => {
      root.removeEventListener('click', onNavClick);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      window.clearTimeout(resizeTimer);
      window.clearTimeout(bootRefresh);
      cancelAnimationFrame(scrollNotifyFrame);
      ctx.revert();
      gsap.ticker.remove(ticker);
      lenis.destroy();
      root.classList.remove('dv-motion');
      document.documentElement.classList.remove('lenis', 'lenis-smooth');
      ScrollTrigger.getAll().forEach((trigger) => trigger.kill());
    };
  }, [rootRef]);
}
