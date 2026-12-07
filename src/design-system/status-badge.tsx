import type { ReactNode } from 'react';
import { Badge } from './badge';

type StatusBadgeProps = {
  children: ReactNode;
  tone?: 'neutral' | 'info' | 'success' | 'warning' | 'danger';
};

/** Kept for existing callers; new code uses Badge directly. */
export function StatusBadge({ children, tone = 'neutral' }: StatusBadgeProps) {
  return <Badge tone={tone}>{children}</Badge>;
}
