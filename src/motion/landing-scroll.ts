import { useEffect, type RefObject } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import { useMotionPreference } from './use-motion-preference';
import { buildHowItWorks } from './landing-hiw';
import { buildExperienceIntro } from './landing-intro';
import { LANDING_EASE, maskRevealLines, maskRevealWords } from './landing-text';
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
  const reduced = useMotionPreference();
  useEffect(() => {
    const root = rootRef.current;
    if (!root || reduced) return;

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

    // Scroll-linked motion must update in the same frame Lenis moves the page: deferring
    // it a frame made gliding steps (which counter-move against the scroll) jump back and
    // forth on fast scrolls. Lenis emits at most once per ticker frame.
    const notifyScroll = () => {
      ScrollTrigger.update();
      window.dispatchEvent(new Event(LANDING_SCROLL_EVENT));
    };
    lenis.on('scroll', notifyScroll);

    const ticker = (time: number) => {
      lenis.raf(time * 1000);
    };
    gsap.ticker.add(ticker);

    let restoreHowItWorks = () => {};
    let restoreIntro = () => {};
    const disposers: Array<() => void> = [];
    const ctx = gsap.context(() => {
      const mobile = window.matchMedia('(max-width: 52rem)').matches;
      const frame = root.querySelector<HTMLElement>('.darve-showcase-frame');
      const hero = root.querySelector<HTMLElement>('.landing-hero');
      // Plat4m-style: the video sits a size smaller in its rings and grows to full width
      // by the time 85% of it is on screen.
      const startScale = mobile ? 0.96 : 0.88;

      // Hero headline and subcopy: each word rises out of its own mask, line by line.
      const heroLines = Array.from(root.querySelectorAll<HTMLElement>('.landing-hero__line'));
      const heroCopy = Array.from(
        root.querySelectorAll<HTMLElement>('.landing-hero__description > span'),
      );
      if (heroLines.length) disposers.push(maskRevealWords([heroLines, heroCopy]));

      if (frame && hero) {
        gsap.set(frame, {
          opacity: 0,
          scale: startScale,
          transformOrigin: '50% 0%',
          force3D: true,
        });
        gsap.to(frame, {
          opacity: 1,
          duration: 1.1,
          ease: LANDING_EASE,
          delay: mobile ? 0.5 : 0.75,
        });
        gsap.to(frame, {
          scale: 1,
          ease: 'sine.inOut',
          scrollTrigger: {
            // From the very top of the page until the frame nearly meets the top edge: a long,
            // even grow that only settles once the video fills the view.
            trigger: frame,
            start: 0,
            end: 'top 4%',
            scrub: mobile ? 0.8 : 1.2,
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

      restoreHowItWorks = buildHowItWorks(root, mobile);
      restoreIntro = buildExperienceIntro(root, mobile);

      // Streamers — masked line reveal, same move as the How It Works headings.
      const streamersTitle = root.querySelector<HTMLElement>('.dv62-voices-head h2');
      if (streamersTitle) {
        disposers.push(
          maskRevealLines(streamersTitle, {
            trigger: streamersTitle,
            start: 'top 85%',
            stagger: 0.12,
          }),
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

      // Footer — Let's Talk rises out of its line masks, then the contact pieces and the
      // footer row build in after it.
      if (contact) {
        const title = contact.querySelector<HTMLElement>('.contact-main h2');
        if (title) {
          disposers.push(
            maskRevealLines(title, { trigger: contact, start: 'top 58%', stagger: 0.14 }),
          );
        }
        const contactTl = gsap.timeline({
          defaults: { ease: LANDING_EASE },
          scrollTrigger: {
            trigger: contact,
            start: 'top 52%',
            toggleActions: 'play none none reverse',
          },
        });
        const micro = contact.querySelector('.landing-micro');
        const email = contact.querySelector('.contact-email');
        const socials = contact.querySelectorAll('.landing-socials a');
        if (micro)
          contactTl.from(micro, { autoAlpha: 0, y: 14, filter: 'blur(8px)', duration: 0.7 }, 0);
        if (email) {
          contactTl.from(
            email,
            { autoAlpha: 0, y: 30, filter: 'blur(10px)', duration: 0.85 },
            0.25,
          );
          const arrow = email.querySelector('.contact-arrow');
          if (arrow) contactTl.from(arrow, { x: -14, y: 14, autoAlpha: 0, duration: 0.6 }, 0.7);
        }
        if (socials.length) {
          contactTl.from(
            socials,
            {
              autoAlpha: 0,
              y: 18,
              scale: 0.6,
              rotation: -18,
              filter: 'blur(6px)',
              duration: 0.6,
              stagger: 0.09,
            },
            0.55,
          );
        }
      }
      const footer = root.querySelector<HTMLElement>('.landing-footer');
      if (footer) {
        const footerTl = gsap.timeline({
          defaults: { ease: LANDING_EASE },
          scrollTrigger: {
            trigger: footer,
            start: 'top 94%',
            toggleActions: 'play none none reverse',
          },
        });
        const brand = footer.querySelector('.footer-brand');
        const lower = footer.querySelectorAll('.footer-copy, .landing-legal a');
        if (brand)
          footerTl.from(
            brand,
            { autoAlpha: 0, yPercent: 40, filter: 'blur(12px)', duration: 0.9 },
            0,
          );
        if (lower.length) {
          footerTl.from(
            lower,
            { autoAlpha: 0, y: 12, filter: 'blur(6px)', duration: 0.6, stagger: 0.08 },
            0.3,
          );
        }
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
      ctx.revert();
      restoreHowItWorks();
      restoreIntro();
      disposers.forEach((dispose) => dispose());
      gsap.ticker.remove(ticker);
      lenis.destroy();
      root.classList.remove('dv-motion');
      document.documentElement.classList.remove('lenis', 'lenis-smooth');
    };
  }, [rootRef, reduced]);
}
