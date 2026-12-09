import { gsap } from 'gsap';
import {
  Color,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';

/** CSS colour as sRGB components: raw shaders write what they get, with no colour management. */
function srgb(css: string) {
  const out = new Color();
  new Color(css).getRGB(out, SRGBColorSpace);
  return new Vector3(out.r, out.g, out.b);
}

/**
 * A soft liquid in the new pick's colour that wells up from a few random points, merges
 * in slow waves until the old card is gone, then ebbs away the same way while the new
 * card animates in underneath. Presentation only: `onCovered` just swaps which demo
 * variant is drawn under it.
 */
const vertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const fragment = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform float uCover;
  uniform float uClear;
  uniform float uTime;
  uniform float uAspect;
  uniform vec2 uSeedA;
  uniform vec2 uSeedB;
  uniform vec2 uSeedC;
  uniform vec3 uInk;

  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float value = 0.0;
    float amplitude = 0.55;
    for (int i = 0; i < 3; i++) {
      value += amplitude * noise(p);
      p = p * 2.03 + vec2(3.1, 7.7);
      amplitude *= 0.45;
    }
    return value;
  }

  // Distance (in card heights) to the nearest of the three wells, softly merged so the
  // pools flow into each other instead of meeting at hard seams.
  float wells(vec2 p) {
    float a = length(p - vec2(uSeedA.x * uAspect, uSeedA.y));
    float b = length(p - vec2(uSeedB.x * uAspect, uSeedB.y));
    float c = length(p - vec2(uSeedC.x * uAspect, uSeedC.y));
    float k = 0.35;
    float ab = -log(exp(-a / k) + exp(-b / k)) * k;
    return -log(exp(-ab / k) + exp(-c / k)) * k;
  }

  void main() {
    vec2 p = vec2(vUv.x * uAspect, vUv.y);
    float t = uTime;
    // Slow travelling waves bend every front, so no two edges move the same way.
    float flow = fbm(p * 1.3 + vec2(t * 0.22, -t * 0.17));
    float wave = sin(p.x * 2.6 + p.y * 3.1 + t * 1.6) * 0.06
      + sin(p.y * 5.0 - p.x * 1.7 - t * 1.1) * 0.04;
    float front = wells(p) + (flow - 0.5) * 0.45 + wave;

    float span = uAspect * 0.42 + 0.9;
    float reach = uCover * span - 0.25;
    float body = smoothstep(reach + 0.03, reach - 0.12, front);
    float ebb = uClear * (span + 0.1) - 0.3;
    body *= smoothstep(ebb - 0.12, ebb + 0.03, front);

    // Deep pick colour with a soft liquid sheen, lighter only along a moving edge.
    float rim = smoothstep(0.14, 0.0, abs(front - reach)) * (1.0 - uClear)
      + smoothstep(0.14, 0.0, abs(front - ebb)) * uClear;
    vec3 deep = mix(vec3(0.035, 0.035, 0.045), uInk, 0.28);
    vec3 colour = mix(deep, uInk * 0.62, smoothstep(0.35, 0.85, flow) * 0.8);
    colour = mix(colour, uInk, rim * 0.55);

    gl_FragColor = vec4(colour * body, body);
  }
`;

export type InkSpread = {
  /** Warms the shader up so the first pick does not stall on compilation. */
  warm: () => void;
  /**
   * Swallows the card in `ink`, calls `onCovered` once it is hidden, then drains. A pick
   * during a run retints it and swaps to the latest pick instead of stacking runs.
   */
  play: (ink: string, onCovered: () => void) => void;
  dispose: () => void;
};

const COVER = 1.05;
const DRAIN = 1.55;

/**
 * `card` is the element the liquid swallows: it fades out under the ink as the pools
 * close over it (so nothing of the old pick shows through) and back in as they drain.
 */
export function createInkSpread(
  canvas: HTMLCanvasElement,
  card: () => HTMLElement | null,
): InkSpread | null {
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({
      canvas,
      alpha: true,
      antialias: false,
      premultipliedAlpha: true,
      powerPreference: 'low-power',
    });
  } catch {
    return null;
  }
  renderer.setClearColor(0x000000, 0);
  // Only on screen while a run is going: an idle WebGL canvas can composite as a blank box.
  canvas.style.visibility = 'hidden';

  const uniforms = {
    uCover: { value: 0 },
    uClear: { value: 0 },
    uTime: { value: 0 },
    uAspect: { value: 4 },
    uSeedA: { value: new Vector2(0.2, 0.5) },
    uSeedB: { value: new Vector2(0.5, 0.5) },
    uSeedC: { value: new Vector2(0.8, 0.5) },
    uInk: { value: srgb('#a00070') },
  };
  const material = new ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    uniforms,
    transparent: true,
    premultipliedAlpha: true,
    depthTest: false,
    depthWrite: false,
  });
  const geometry = new PlaneGeometry(2, 2);
  const scene = new Scene();
  scene.add(new Mesh(geometry, material));
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

  let fitted = '';
  const fit = () => {
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    const key = `${width}x${height}`;
    if (key === fitted) return;
    fitted = key;
    // A soft effect: no need for more than CSS resolution.
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    uniforms.uAspect.value = width / height;
  };

  type Phase = 'idle' | 'covering' | 'clearing';
  let phase: Phase = 'idle';
  let running = false;
  const draw = (_time: number, delta: number) => {
    uniforms.uTime.value += Math.min(delta, 50) / 1000;
    renderer.render(scene, camera);
  };
  const start = () => {
    if (running) return;
    running = true;
    canvas.style.visibility = 'visible';
    gsap.ticker.add(draw);
  };
  const stop = () => {
    phase = 'idle';
    if (!running) return;
    running = false;
    gsap.ticker.remove(draw);
    renderer.clear();
    canvas.style.visibility = 'hidden';
  };

  let timeline: gsap.core.Timeline | null = null;
  let covered: (() => void) | null = null;
  const tint = (ink: string, duration: number) => {
    const target = srgb(ink);
    gsap.to(uniforms.uInk.value, {
      x: target.x,
      y: target.y,
      z: target.z,
      duration,
      ease: 'sine.inOut',
      overwrite: true,
    });
  };
  // Three wells across the card's width, each somewhere random in its own third.
  const scatter = () => {
    const wells = [uniforms.uSeedA.value, uniforms.uSeedB.value, uniforms.uSeedC.value];
    const order = [0, 1, 2].sort(() => Math.random() - 0.5);
    wells.forEach((well, index) => {
      const slot = order[index]!;
      well.set((slot + 0.15 + Math.random() * 0.7) / 3, 0.15 + Math.random() * 0.7);
    });
  };
  const fadeCard = (opacity: number, duration: number, delay: number) => {
    const element = card();
    if (!element) return;
    gsap.to(element, { opacity, duration, delay, ease: 'sine.inOut', overwrite: true });
  };
  const drain = (tl: gsap.core.Timeline, at: number) => {
    tl.call(
      () => {
        phase = 'clearing';
        covered?.();
        covered = null;
        fadeCard(1, DRAIN * 0.5, DRAIN * 0.12);
      },
      [],
      at,
    ).to(uniforms.uClear, { value: 1, duration: DRAIN, ease: 'sine.inOut' }, at + 0.12);
  };

  return {
    warm() {
      fit();
      renderer.compile(scene, camera);
      renderer.render(scene, camera);
      renderer.clear();
    },
    play(ink, onCovered) {
      covered = onCovered;
      if (phase === 'covering') {
        // Still spreading: just take the new colour; the swap will use the latest pick.
        tint(ink, 0.4);
        return;
      }
      timeline?.kill();
      fit();
      start();
      if (phase === 'clearing') {
        // Already draining: flood back over the card in the new colour, then drain again.
        phase = 'covering';
        tint(ink, 0.35);
        fadeCard(0, 0.3, 0);
        timeline = gsap.timeline({ onComplete: stop });
        timeline.to(uniforms.uClear, { value: 0, duration: 0.45, ease: 'sine.out' }, 0);
        drain(timeline, 0.45);
        return;
      }
      phase = 'covering';
      gsap.killTweensOf(uniforms.uInk.value);
      uniforms.uInk.value.copy(srgb(ink));
      scatter();
      uniforms.uCover.value = 0;
      uniforms.uClear.value = 0;
      // The old card dims away as the pools close over it.
      fadeCard(0, COVER * 0.5, COVER * 0.4);
      timeline = gsap.timeline({ onComplete: stop });
      timeline.to(uniforms.uCover, { value: 1, duration: COVER, ease: 'sine.inOut' }, 0);
      drain(timeline, COVER);
    },
    dispose() {
      timeline?.kill();
      gsap.killTweensOf(uniforms.uInk.value);
      const element = card();
      if (element) {
        gsap.killTweensOf(element);
        gsap.set(element, { clearProps: 'opacity' });
      }
      covered = null;
      stop();
      geometry.dispose();
      material.dispose();
      renderer.dispose();
      canvas.style.removeProperty('visibility');
    },
  };
}
