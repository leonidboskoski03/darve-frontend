import { useEffect, useRef } from 'react';
import { useMotionPreference } from '@/motion/use-motion-preference';

const CELL = 46;
/** How fast a lit cell fades back into the grid, per second. */
const FADE = 1.25;

/**
 * A faint grid behind the Action section. Cells under the pointer light up in the
 * selected pick's colour and fade back slowly, leaving a soft trail. Decorative only;
 * draws nothing but the still grid under reduced motion and stops when nothing is lit.
 */
export function HoverGrid({ accent }: { accent: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const accentRef = useRef(accent);
  const reduced = useMotionPreference();

  useEffect(() => {
    accentRef.current = accent;
  }, [accent]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const area = canvas?.parentElement;
    const context = canvas?.getContext('2d');
    if (!canvas || !area || !context) return;

    let width = 0;
    let height = 0;
    const lit = new Map<number, number>();
    let frame = 0;
    let last = 0;

    const columns = () => Math.ceil(width / CELL) + 1;
    const cellOf = (key: number) => ({
      x: (key % columns()) * CELL,
      y: Math.floor(key / columns()) * CELL,
    });
    // Only the cells that change are repainted; the grid lines are a CSS background.
    const paint = (key: number, strength: number) => {
      const { x, y } = cellOf(key);
      // Each cell owns exactly its square, so repainting one never clips a neighbour.
      context.clearRect(x, y, CELL, CELL);
      if (strength <= 0) return;
      const colour = accentRef.current;
      context.globalAlpha = strength * 0.13;
      context.fillStyle = colour;
      context.fillRect(x + 1, y + 1, CELL - 2, CELL - 2);
      context.globalAlpha = strength * 0.5;
      context.strokeStyle = colour;
      context.lineWidth = 1;
      context.strokeRect(x + 0.5, y + 0.5, CELL - 1, CELL - 1);
      context.globalAlpha = 1;
    };

    const loop = (now: number) => {
      const delta = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
      last = now;
      for (const [key, strength] of lit) {
        const next = strength - delta * FADE;
        if (next <= 0) lit.delete(key);
        else lit.set(key, next);
        paint(key, next);
      }
      frame = lit.size ? requestAnimationFrame(loop) : 0;
      if (!frame) last = 0;
    };
    const clearAll = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      last = 0;
      lit.clear();
      context.clearRect(0, 0, width, height);
    };

    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      width = area.clientWidth;
      height = area.clientHeight;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      clearAll();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(area);
    resize();

    if (reduced) return () => observer.disconnect();

    const light = (column: number, row: number, strength: number) => {
      if (column < 0 || row < 0) return;
      const key = row * columns() + column;
      lit.set(key, Math.max(lit.get(key) ?? 0, strength));
    };
    const onMove = (event: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      const column = Math.floor((event.clientX - box.left) / CELL);
      const row = Math.floor((event.clientY - box.top) / CELL);
      light(column, row, 1);
      light(column + 1, row, 0.35);
      light(column - 1, row, 0.35);
      light(column, row + 1, 0.35);
      light(column, row - 1, 0.35);
      if (!frame) frame = requestAnimationFrame(loop);
    };
    // A hidden tab freezes the fade; start clean when the page comes back.
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') clearAll();
    };
    area.addEventListener('pointermove', onMove);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      observer.disconnect();
      area.removeEventListener('pointermove', onMove);
      document.removeEventListener('visibilitychange', onVisibility);
      cancelAnimationFrame(frame);
    };
  }, [reduced]);

  return <canvas className="dv64-hover-grid" ref={canvasRef} aria-hidden="true" />;
}
