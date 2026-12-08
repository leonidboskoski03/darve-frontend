import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { Preferences } from '@/services/overlay/index';

const STAGE_CARD_WIDTH = 960;
const STAGE_CARD_HEIGHT = 236;

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

export function StreamStage({
  preview,
  styles,
  disabled,
  onChange,
}: {
  preview: ReactNode;
  styles: Preferences['styles'];
  disabled?: boolean;
  onChange: (next: Preferences['styles']) => void;
}) {
  const keyboardHint = useId();
  const shellRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<null | {
    pointerId: number;
    startX: number;
    startY: number;
    startMarginX: number;
    startMarginY: number;
  }>(null);
  const [dragging, setDragging] = useState(false);
  const [fitScale, setFitScale] = useState(0.2);

  useLayoutEffect(() => {
    const shell = shellRef.current;
    if (!shell) return;
    const update = () => {
      const width = shell.clientWidth;
      // Fill the shell exactly — headroom left a visible empty band under the card.
      if (width > 0) setFitScale(width / STAGE_CARD_WIDTH);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(shell);
    return () => observer.disconnect();
  }, []);

  const x = `${(clamp(styles.marginX || 0, 0, 1920) / 1920) * 100}%`;
  const y = `${(clamp(styles.marginY || 0, 0, 1080) / 1080) * 100}%`;
  const inset: CSSProperties = {
    top_left: { top: y, left: x, right: 'auto', bottom: 'auto', transformOrigin: 'top left' },
    top_right: { top: y, right: x, left: 'auto', bottom: 'auto', transformOrigin: 'top right' },
    bottom_left: {
      bottom: y,
      left: x,
      top: 'auto',
      right: 'auto',
      transformOrigin: 'bottom left',
    },
    bottom_right: {
      bottom: y,
      right: x,
      top: 'auto',
      left: 'auto',
      transformOrigin: 'bottom right',
    },
  }[styles.position];

  const endDrag = (event: ReactPointerEvent) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setDragging(false);
    try {
      (event.currentTarget as HTMLElement).releasePointerCapture(event.pointerId);
    } catch {
      /* already released */
    }
  };

  const signX = styles.position.endsWith('right') ? -1 : 1;
  const signY = styles.position.startsWith('bottom') ? -1 : 1;
  const move = (marginX: number, marginY: number) => {
    onChange({
      ...styles,
      marginX: clamp(Math.round(marginX), 0, 1920),
      marginY: clamp(Math.round(marginY), 0, 1080),
    });
  };

  const onPointerMove = (event: ReactPointerEvent) => {
    const drag = dragRef.current;
    const field = fieldRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !field) return;
    const rect = field.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const dx = ((event.clientX - drag.startX) / rect.width) * 1920;
    const dy = ((event.clientY - drag.startY) / rect.height) * 1080;
    move(drag.startMarginX + dx * signX, drag.startMarginY + dy * signY);
  };

  const startDrag = (event: ReactPointerEvent) => {
    if (disabled || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startMarginX: styles.marginX || 0,
      startMarginY: styles.marginY || 0,
    };
    setDragging(true);
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  };

  return (
    <div className="obs-preview">
      <div
        className="obs-preview__canvas"
        role="group"
        aria-label="Stream preview 1920 by 1080"
        aria-describedby={keyboardHint}
        tabIndex={0}
        onKeyDown={(event) => {
          const step = event.shiftKey ? 10 : 1;
          const direction = {
            ArrowLeft: [-step, 0],
            ArrowRight: [step, 0],
            ArrowUp: [0, -step],
            ArrowDown: [0, step],
          }[event.key];
          if (disabled || !direction) return;
          event.preventDefault();
          move(styles.marginX + direction[0]! * signX, styles.marginY + direction[1]! * signY);
        }}
      >
        <span className="sr-only" id={keyboardHint}>
          Use arrow keys to move the overlay. Hold Shift to move ten pixels at a time.
        </span>
        <p className="obs-preview__hint">Drag overlay to move · use Size for scale</p>
        <span className="obs-preview__res" aria-hidden="true">
          1920 × 1080
        </span>
        <div className="obs-preview__field" ref={fieldRef}>
          <div
            className={
              'obs-preview__card' +
              (disabled ? ' is-disabled' : '') +
              (dragging ? ' is-dragging' : '')
            }
            style={{
              top: inset.top,
              left: inset.left,
              right: inset.right,
              bottom: inset.bottom,
              opacity: styles.opacity,
            }}
            onPointerDown={startDrag}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onLostPointerCapture={endDrag}
          >
            <div
              className="obs-preview__scale"
              ref={shellRef}
              style={{
                transform: `scale(${styles.scale})`,
                transformOrigin: inset.transformOrigin,
              }}
            >
              {preview && (
                <div
                  className="obs-preview__frame"
                  aria-hidden="true"
                  inert
                  style={{
                    width: STAGE_CARD_WIDTH,
                    height: STAGE_CARD_HEIGHT,
                    transform: `scale(${fitScale})`,
                    transformOrigin: 'top left',
                  }}
                >
                  {preview}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
