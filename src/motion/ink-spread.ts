import { gsap } from 'gsap';
import {
  Color,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  WebGLRenderer,
} from 'three';

/**
 * A soft liquid in the new pick's colour that swallows the landing's overlay card from
 * one point (the old card disappears under it), then drains away so the new card, already
 * animating in, shows through. Presentation only: `onCovered` just swaps which demo
 * variant is drawn underneath.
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
  uniform vec2 uSeed;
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

  // Three soft octaves: a slow, liquid edge rather than smoke.
  float fbm(vec2 p) {
    float value = 0.0;
    float amplitude = 0.55;
    for (int i = 0; i < 3; i++) {
      value += amplitude * noise(p);
      p = p * 2.1 + vec2(3.1, 7.7);
      amplitude *= 0.45;
    }
    return value;
  }

  void main() {
    vec2 p = vec2(vUv.x * uAspect, vUv.y);
    vec2 seed = vec2(uSeed.x * uAspect, uSeed.y);
    float flow = fbm(p * 1.6 + vec2(uTime * 0.18, -uTime * 0.12));

    // Distance from where the infection starts, bent by the flow into soft lobes.
    float dist = length(p - seed) / uAspect;
    float front = dist + (flow - 0.5) * 0.28;
    float reach = uCover * 1.3 - 0.05;
    float body = smoothstep(reach + 0.02, reach - 0.09, front);

    // Draining starts where it started and ebbs outward in the same soft lobes.
    float ebb = uClear * 1.45 - 0.12;
    body *= smoothstep(ebb - 0.1, ebb + 0.02, front + (flow - 0.5) * 0.18);

    // Deep pick colour inside, a gentle lighter glow along the moving edge.
    float edge = smoothstep(0.16, 0.0, abs(front - reach)) * (1.0 - uClear);
    vec3 deep = uInk * 0.22 + vec3(0.03, 0.03, 0.04);
    vec3 colour = mix(deep, uInk * 0.55, smoothstep(0.3, 0.8, flow));
    colour = mix(colour, uInk, edge * 0.7);

    float alpha = clamp(body * 0.97 + edge * body * 0.03, 0.0, 1.0);
    gl_FragColor = vec4(colour * alpha, alpha);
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

export function createInkSpread(canvas: HTMLCanvasElement): InkSpread | null {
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
    uSeed: { value: new Vector2(0.2, 0.5) },
    uInk: { value: new Color('#a00070') },
  };
  const material = new ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    uniforms,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const geometry = new PlaneGeometry(2, 2);
  const scene = new Scene();
  scene.add(new Mesh(geometry, material));
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const fit = () => {
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    // A soft effect: render below device resolution to keep it cheap.
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
    renderer.setSize(width, height, false);
    uniforms.uAspect.value = width / height;
  };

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
    if (!running) return;
    running = false;
    gsap.ticker.remove(draw);
    renderer.clear();
    canvas.style.visibility = 'hidden';
    phase = 'idle';
  };

  type Phase = 'idle' | 'covering' | 'clearing';
  let phase: Phase = 'idle';
  let timeline: gsap.core.Timeline | null = null;
  let covered: (() => void) | null = null;
  const tint = (ink: string, duration: number) => {
    const target = new Color(ink);
    gsap.to(uniforms.uInk.value, {
      r: target.r,
      g: target.g,
      b: target.b,
      duration,
      ease: 'sine.inOut',
      overwrite: true,
    });
  };
  const drain = (tl: gsap.core.Timeline, at: number) => {
    tl.call(
      () => {
        phase = 'clearing';
        covered?.();
        covered = null;
      },
      [],
      at,
    ).to(uniforms.uClear, { value: 1, duration: 1, ease: 'sine.inOut' }, at);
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
        tint(ink, 0.35);
        return;
      }
      timeline?.kill();
      fit();
      start();
      if (phase === 'clearing') {
        // Already draining: flood back over the card in the new colour, then drain again.
        phase = 'covering';
        tint(ink, 0.3);
        timeline = gsap.timeline({ onComplete: stop });
        timeline.to(uniforms.uClear, { value: 0, duration: 0.35, ease: 'sine.out' }, 0);
        drain(timeline, 0.35);
        return;
      }
      phase = 'covering';
      gsap.killTweensOf(uniforms.uInk.value);
      uniforms.uInk.value.set(ink);
      uniforms.uSeed.value.set(0.06 + Math.random() * 0.22, 0.25 + Math.random() * 0.5);
      uniforms.uCover.value = 0;
      uniforms.uClear.value = 0;
      timeline = gsap.timeline({ onComplete: stop });
      timeline.to(uniforms.uCover, { value: 1, duration: 0.7, ease: 'sine.inOut' }, 0);
      drain(timeline, 0.7);
    },
    dispose() {
      timeline?.kill();
      gsap.killTweensOf(uniforms.uInk.value);
      covered = null;
      stop();
      geometry.dispose();
      material.dispose();
      renderer.dispose();
      canvas.style.removeProperty('visibility');
    },
  };
}
