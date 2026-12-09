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
 * Colour that spreads over the landing's overlay card like ink in water when the demo
 * switches variant: it seeps out from one point along warped, uneven tendrils (thick in
 * places, a thin veil in others), covers the card, and dissolves in a different pattern
 * to leave the new look behind. Presentation only: the swap callback just changes which
 * demo variant is drawn underneath.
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

  float fbm(vec2 p) {
    float value = 0.0;
    float amplitude = 0.5;
    for (int i = 0; i < 5; i++) {
      value += amplitude * noise(p);
      p = p * 2.03 + vec2(1.7, 9.2);
      amplitude *= 0.5;
    }
    return value;
  }

  void main() {
    vec2 p = vec2(vUv.x * uAspect, vUv.y);
    vec2 seed = vec2(uSeed.x * uAspect, uSeed.y);

    // Domain-warped noise: the slow swirl that makes the edge fluid instead of a circle.
    vec2 q = vec2(
      fbm(p * 2.2 + uTime * 0.14),
      fbm(p * 2.2 + vec2(5.2, 1.3) - uTime * 0.11)
    );
    float warp = fbm(p * 3.0 + q * 2.4 + uTime * 0.06);

    float dist = length(p - seed) / (uAspect * 0.95);
    float front = dist * 0.78 + (warp - 0.5) * 0.62;
    float reach = uCover * 1.3 - 0.14;
    float ink = smoothstep(reach + 0.035, reach - 0.06, front);

    // Clearing uses a different field, so the ink retreats in new shapes.
    float grain = fbm(p * 4.6 + q * 1.6 + 7.0) * 0.9 + dist * 0.22;
    float clearAt = uClear * 1.35 - 0.16;
    float keep = smoothstep(clearAt - 0.05, clearAt + 0.05, grain);
    float body = ink * keep;

    // Uneven density: thick cores, thin veils the card shows through.
    float density = mix(0.38, 0.97, smoothstep(0.28, 0.78, warp));

    // Bright rims on the advancing front and on the dissolving edge.
    float rimFront = exp(-abs(front - reach) * 46.0) * step(0.001, uCover) * (1.0 - uClear);
    float rimClear = exp(-abs(grain - clearAt) * 46.0) * ink * step(0.001, uClear);
    float rim = clamp(rimFront + rimClear, 0.0, 1.0);

    vec3 deep = uInk * 0.42;
    vec3 bright = mix(uInk, vec3(1.0), 0.35);
    vec3 colour = mix(deep, uInk * 1.1, smoothstep(0.25, 0.8, warp));
    colour = mix(colour, bright, rim * 0.85);

    float alpha = clamp(body * density + rim * 0.55 * (1.0 - body * 0.5), 0.0, 1.0);
    gl_FragColor = vec4(colour * alpha, alpha);
  }
`;

export type InkSpread = {
  /** Spreads `ink` over the canvas; `onCovered` fires once while the card is hidden. */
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
  // Only on screen while a spread runs: an idle WebGL canvas can composite as a blank box.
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
    uniforms.uTime.value += delta / 1000;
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
  };

  let timeline: gsap.core.Timeline | null = null;
  let pending: (() => void) | null = null;

  return {
    play(ink, onCovered) {
      // A new pick mid-spread: hand over the card at once and start a fresh spread.
      pending?.();
      timeline?.kill();
      fit();
      uniforms.uInk.value.set(ink);
      uniforms.uSeed.value.set(0.08 + Math.random() * 0.3, 0.2 + Math.random() * 0.6);
      uniforms.uCover.value = 0;
      uniforms.uClear.value = 0;
      let fired = false;
      pending = () => {
        if (fired) return;
        fired = true;
        pending = null;
        onCovered();
      };
      start();
      timeline = gsap
        .timeline({ onComplete: stop })
        .to(uniforms.uCover, { value: 1, duration: 0.95, ease: 'sine.in' }, 0)
        .call(() => pending?.(), [], 0.78)
        .to(uniforms.uClear, { value: 1, duration: 1.15, ease: 'sine.inOut' }, 1.02);
    },
    dispose() {
      timeline?.kill();
      pending = null;
      stop();
      geometry.dispose();
      material.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.style.removeProperty('visibility');
    },
  };
}
