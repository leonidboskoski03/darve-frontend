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
 * A curtain in the page's own colour laid over a section. Its top edge is a slow liquid
 * wave with a faint glow; moving the edge down uncovers the section beneath. Presentation
 * only, driven by scroll through `set`.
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
  uniform float uEdge;
  uniform float uAmp;
  uniform float uTime;
  uniform float uAspect;
  uniform float uPixel;
  uniform vec3 uBg;
  uniform vec3 uGlow;
  uniform vec2 uSize;
  uniform vec2 uOffset;
  uniform float uGrid;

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

  void main() {
    float x = vUv.x * uAspect;
    float y = 1.0 - vUv.y;
    float t = uTime;
    // Long rolling waves plus a slow drifting swell: the edge is never a straight line.
    float swell = noise(vec2(x * 1.4 + t * 0.18, t * 0.12)) - 0.5;
    float wave = sin(x * 2.3 + t * 0.9) * 0.55 + sin(x * 5.1 - t * 1.4 + 1.7) * 0.25 + swell * 1.2;
    float edge = uEdge + wave * uAmp;
    float soft = uPixel * 3.0;
    float cover = smoothstep(edge - soft, edge + soft, y);

    // A thin glow rides just under the edge and fades into the page colour.
    float below = max(y - edge, 0.0);
    float glow = exp(-below / (uPixel * 70.0)) * cover * clamp(uAmp * 12.0, 0.0, 1.0);
    // The page's faint grid continues under the curtain, aligned to the section's.
    vec2 px = vec2(vUv.x * uSize.x, y * uSize.y) + uOffset;
    vec2 cell = mod(px, uGrid);
    float line = (uGrid > 0.0 && (cell.x < 1.0 || cell.y < 1.0)) ? 1.0 : 0.0;
    vec3 base = mix(uBg, vec3(1.0), line * 0.028);
    vec3 colour = mix(base, uGlow, glow * 0.35);

    gl_FragColor = vec4(colour * cover, cover);
  }
`;

export type RevealCurtain = {
  /**
   * `edge` is how far down the section the curtain has been pulled (0 = covers all,
   * 1 = gone); `wave` scales the edge's ripple (0 = flat).
   */
  set: (edge: number, wave: number) => void;
  dispose: () => void;
};

export function createRevealCurtain(
  canvas: HTMLCanvasElement,
  colours: { bg: string; glow: string },
  /** A background grid to continue under the curtain: cell size and the canvas's offset in it. */
  grid?: { cell: number; offset: () => { x: number; y: number } },
): RevealCurtain | null {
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
  renderer.setPixelRatio(1);

  const uniforms = {
    uEdge: { value: 0 },
    uAmp: { value: 0 },
    uTime: { value: 0 },
    uAspect: { value: 1 },
    uPixel: { value: 0.001 },
    uBg: { value: srgb(colours.bg) },
    uGlow: { value: srgb(colours.glow) },
    uSize: { value: new Vector2(1, 1) },
    uOffset: { value: new Vector2(0, 0) },
    uGrid: { value: grid?.cell ?? 0 },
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
    renderer.setSize(width, height, false);
    uniforms.uAspect.value = width / height;
    uniforms.uPixel.value = 1 / height;
    uniforms.uSize.value.set(width, height);
    const offset = grid?.offset();
    if (offset) uniforms.uOffset.value.set(offset.x, offset.y);
  };
  const render = () => {
    fit();
    renderer.render(scene, camera);
  };

  // The waves keep moving only while the edge is on its way.
  let ticking = false;
  const tick = (_time: number, delta: number) => {
    uniforms.uTime.value += Math.min(delta, 50) / 1000;
    render();
  };
  const setTicking = (on: boolean) => {
    if (on === ticking) return;
    ticking = on;
    if (on) gsap.ticker.add(tick);
    else gsap.ticker.remove(tick);
  };

  let state = '';
  return {
    set(edge, wave) {
      const done = edge >= 1;
      const next = done ? 'done' : edge <= 0 && wave <= 0 ? 'closed' : 'moving';
      uniforms.uEdge.value = edge;
      uniforms.uAmp.value = wave;
      if (next === state && next !== 'moving') return;
      state = next;
      canvas.style.visibility = done ? 'hidden' : 'visible';
      setTicking(next === 'moving');
      if (next === 'closed') render();
    },
    dispose() {
      setTicking(false);
      geometry.dispose();
      material.dispose();
      renderer.dispose();
      canvas.style.removeProperty('visibility');
    },
  };
}
