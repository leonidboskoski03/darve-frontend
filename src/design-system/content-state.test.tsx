import { render, screen } from '@testing-library/react';
import { Palette } from 'lucide-react';
import { describe, expect, it } from 'vitest';
import { ContentState } from './content-state';

describe('ContentState', () => {
  it('uses the chosen heading level, icon and compact size with an action', () => {
    const { container } = render(
      <ContentState
        kind="empty"
        level={2}
        title="No staff colours yet"
        icon={Palette}
        compact
        action={<a href="/add">Add one</a>}
      >
        Each look offers its built-in colours only.
      </ContentState>,
    );
    expect(screen.getByRole('heading', { level: 2, name: 'No staff colours yet' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Add one' })).toBeVisible();
    expect(container.firstElementChild).toHaveClass('ds-content-state--compact');
    expect(container.querySelector('.ds-content-state__icon')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
  });

  it('defaults to a level 3 heading', () => {
    render(
      <ContentState kind="error" title="Could not load">
        Try again.
      </ContentState>,
    );
    expect(screen.getByRole('heading', { level: 3, name: 'Could not load' })).toBeVisible();
  });
});
