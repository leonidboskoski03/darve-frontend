import { render, screen } from '@testing-library/react';
import { Check } from 'lucide-react';
import { describe, expect, it } from 'vitest';
import { Badge } from './badge';
import { StatusBadge } from './status-badge';

describe('Badge', () => {
  it('keeps the words as the meaning, with a decorative icon and dot', () => {
    const { container } = render(
      <Badge tone="success" icon={Check} dot size="sm">
        Owned
      </Badge>,
    );
    const badge = screen.getByText('Owned');
    expect(badge).toHaveClass('ds-badge', 'ds-badge--success', 'ds-badge--sm');
    expect(container.querySelector('.ds-badge__dot')).toHaveAttribute('aria-hidden', 'true');
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('keeps StatusBadge callers on the same look', () => {
    render(<StatusBadge tone="warning">Unavailable</StatusBadge>);
    expect(screen.getByText('Unavailable')).toHaveClass('ds-badge', 'ds-badge--warning');
  });
});
