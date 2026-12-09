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
 * A liquid curtain in the page's own colour filling a screen. Its bottom edge is a
 * domain-warped wave with a glossy lip; inside it the page's grid is bent like seen through
 * water, straightening with distance; below it a couple of faint ripples run over what was
 * just uncovered. As it is pulled up the wave climbs the screen and uncovers what lies
 * beneath. Presentation only, driven by scroll through `set`.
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
  uniform float uWave;
  uniform float uTime;
  uniform vec2 uSize;
  uniform vec2 uOffset;
  uniform float uGrid;
  uniform vec3 uBg;
  uniform vec3 uGlow;
  uniform vec3 uLip;

  // Height of the liquid edge (in pixels) along x: warped swells plus travelling waves.
  // Built from sines only, so the edgeAt helper below draws exactly the same line on the CPU.
  float edgeAt(float x, float t) {
    float u = x / 420.0;
    float qx = sin(u * 1.7 + t * 0.35) * 0.6 + sin(u * 0.83 - t * 0.22 + 1.3) * 0.4;
    float qy = sin(u * 1.13 - t * 0.28 + 2.1) * 0.5 + sin(u * 2.31 + t * 0.17) * 0.5;
    float swell = sin(u * 1.6 + qx * 1.8 + t * 0.3) * 0.5
      + sin(u * 0.71 + qy * 1.5 - t * 0.21 + 0.7) * 0.35
      + sin(u * 3.7 + qx - t * 0.4) * 0.15;
    float waves = sin(u * 5.2 + t * 1.3) * 0.35 + sin(u * 11.0 - t * 1.9 + qx * 3.0) * 0.15;
    return (swell * 0.9 + waves) * 70.0;
  }

  vec3 grid(vec2 px) {
    vec2 cell = mod(px, uGrid);
    float line = (uGrid > 0.0 && (cell.x < 1.0 || cell.y < 1.0)) ? 1.0 : 0.0;
    return mix(uBg, vec3(1.0), line * 0.028);
  }

  void main() {
    vec2 local = vec2(vUv.x * uSize.x, (1.0 - vUv.y) * uSize.y);
    vec2 page = local + uOffset;
    float t = uTime;
    float edge = uEdge * uSize.y + edgeAt(local.x, t) * uWave;
    float depth = edge - local.y;

    // Below the edge: uncovered, apart from faint ripples running over the content.
    if (depth < 0.0) {
      float above = -depth;
      if (above > 220.0 || uWave <= 0.0) discard;
      float ripple = sin(above * 0.09 - t * 5.0) * 0.5 + 0.5;
      float a = ripple * exp(-above / 70.0) * 0.12 * uWave;
      gl_FragColor = vec4(uLip * a, a);
      return;
    }

    // Deep under the curtain: the page colour and a straight grid.
    if (depth > 260.0) {
      gl_FragColor = vec4(grid(page), 1.0);
      return;
    }

    // Near the edge the grid is bent by the waves, as if seen through the liquid.
    float bend = exp(-depth / 90.0) * uWave;
    vec2 warp = vec2(
      edgeAt(local.x + 37.0, t * 1.1) - edgeAt(local.x - 37.0, t * 1.1),
      edgeAt(local.x, t + 0.6)
    ) * 0.35 * bend;
    vec3 colour = grid(page + warp);

    // A glossy lip on the edge, and the logo's purple glowing just beneath it.
    float lip = smoothstep(0.0, 2.0, depth) * exp(-depth / 5.0);
    float glow = exp(-depth / 110.0) * uWave;
    colour = mix(colour, uGlow, glow * 0.32);
    colour = mix(colour, uLip, lip * 0.85 * max(uWave, 0.25));
    float alpha = smoothstep(0.0, 1.5, depth);
    gl_FragColor = vec4(colour * alpha, alpha);
  }
`;

/** The shader's `edgeAt`, for clipping DOM content to the same line. */
function edgeAt(x: number, t: number) {
  const u = x / 420;
  const qx = Math.sin(u * 1.7 + t * 0.35) * 0.6 + Math.sin(u * 0.83 - t * 0.22 + 1.3) * 0.4;
  const qy = Math.sin(u * 1.13 - t * 0.28 + 2.1) * 0.5 + Math.sin(u * 2.31 + t * 0.17) * 0.5;
  const swell =
    Math.sin(u * 1.6 + qx * 1.8 + t * 0.3) * 0.5 +
    Math.sin(u * 0.71 + qy * 1.5 - t * 0.21 + 0.7) * 0.35 +
    Math.sin(u * 3.7 + qx - t * 0.4) * 0.15;
  const waves = Math.sin(u * 5.2 + t * 1.3) * 0.35 + Math.sin(u * 11 - t * 1.9 + qx * 3) * 0.15;
  return (swell * 0.9 + waves) * 70;
}

export type RevealCurtain = {
  /**
   * `progress` 0 = hidden (nothing to cover yet), just above 0 = the whole screen
   * covered, 1 = wiped away; `wave` (0–1) scales the waves and ripples.
   */
  set: (progress: number, wave: number) => void;
  dispose: () => void;
};

export function createRevealCurtain(
  canvas: HTMLCanvasElement,
  colours: { bg: string; glow: string; lip: string },
  /** A background grid to continue under the curtain: cell size and the canvas's offset in it. */
  grid?: { cell: number; offset: () => { x: number; y: number } },
  /**
   * Called on every drawn frame with the edge's height (canvas pixels from the top) at a
   * canvas x, so content laid over the curtain can be cut along the very same line.
   */
  onFrame?: (edge: (x: number) => number) => void,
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
    uWave: { value: 0 },
    uTime: { value: 0 },
    uSize: { value: new Vector2(1, 1) },
    uOffset: { value: new Vector2(0, 0) },
    uGrid: { value: grid?.cell ?? 0 },
    uBg: { value: srgb(colours.bg) },
    uGlow: { value: srgb(colours.glow) },
    uLip: { value: srgb(colours.lip) },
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
    uniforms.uSize.value.set(width, height);
  };
  const render = () => {
    fit();
    const offset = grid?.offset();
    if (offset) uniforms.uOffset.value.set(offset.x, offset.y);
    renderer.render(scene, camera);
    onFrame?.(
      (x) =>
        uniforms.uEdge.value * uniforms.uSize.value.y +
        edgeAt(x, uniforms.uTime.value) * uniforms.uWave.value,
    );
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
    set(progress, wave) {
      const next = progress >= 1 ? 'done' : progress <= 0 ? 'idle' : 'moving';
      // The edge starts below the screen (waves included) and ends above it.
      uniforms.uEdge.value = 1.12 - progress * 1.3;
      uniforms.uWave.value = wave;
      if (next === state && next !== 'moving') return;
      state = next;
      canvas.style.visibility = next === 'moving' ? 'visible' : 'hidden';
      setTicking(next === 'moving');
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
