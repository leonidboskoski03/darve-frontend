import type { CSSProperties, ReactNode } from 'react';

type SkeletonProps = {
  /** CSS length, e.g. '60%' or '8rem'. Defaults to the full width. */
  width?: string;
  /** CSS length. Defaults to one line of text. */
  height?: string;
  shape?: 'line' | 'block' | 'pill' | 'circle';
  className?: string;
};

/** A shimmering placeholder in the shape of content that is still loading. Decorative only. */
export function Skeleton({ width, height, shape = 'line', className }: SkeletonProps) {
  const style: CSSProperties = {};
  if (width) style.width = width;
  if (height) style.height = height;
  return (
    <span
      className={`ds-skeleton ds-skeleton--${shape}${className ? ' ' + className : ''}`}
      style={style}
      aria-hidden="true"
    />
  );
}

/**
 * Wraps placeholders with one announced label, so screen readers hear "Loading…" once
 * instead of a list of empty shapes.
 */
export function SkeletonGroup({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={'ds-skeleton-group' + (className ? ' ' + className : '')} role="status">
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

/** A few lines of text-shaped placeholders for panels and tables. */
export function SkeletonRows({ label, rows = 3 }: { label: string; rows?: number }) {
  const widths = ['42%', '88%', '70%', '56%', '80%'];
  return (
    <SkeletonGroup label={label} className="ds-skeleton-rows">
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} width={widths[index % widths.length]!} />
      ))}
    </SkeletonGroup>
  );
}
