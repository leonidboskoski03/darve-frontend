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
    const draw = () => {
      context.clearRect(0, 0, width, height);
      // The grid itself: hairlines that fade out toward the section's edges.
      context.beginPath();
      for (let x = 0.5; x < width; x += CELL) {
        context.moveTo(x, 0);
        context.lineTo(x, height);
      }
      for (let y = 0.5; y < height; y += CELL) {
        context.moveTo(0, y);
        context.lineTo(width, y);
      }
      context.strokeStyle = 'rgba(255, 255, 255, 0.028)';
      context.lineWidth = 1;
      context.stroke();

      const colour = accentRef.current;
      for (const [key, strength] of lit) {
        const x = (key % columns()) * CELL;
        const y = Math.floor(key / columns()) * CELL;
        context.globalAlpha = strength * 0.13;
        context.fillStyle = colour;
        context.fillRect(x + 1, y + 1, CELL - 1, CELL - 1);
        context.globalAlpha = strength * 0.5;
        context.strokeStyle = colour;
        context.strokeRect(x + 0.5, y + 0.5, CELL, CELL);
      }
      context.globalAlpha = 1;
    };

    const loop = (now: number) => {
      const delta = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
      last = now;
      for (const [key, strength] of lit) {
        const next = strength - delta * FADE;
        if (next <= 0) lit.delete(key);
        else lit.set(key, next);
      }
      draw();
      frame = lit.size ? requestAnimationFrame(loop) : 0;
      if (!frame) last = 0;
    };

    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      width = area.clientWidth;
      height = area.clientHeight;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      lit.clear();
      draw();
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
    area.addEventListener('pointermove', onMove);
    return () => {
      observer.disconnect();
      area.removeEventListener('pointermove', onMove);
      cancelAnimationFrame(frame);
    };
  }, [reduced]);

  return <canvas className="dv64-hover-grid" ref={canvasRef} aria-hidden="true" />;
}
