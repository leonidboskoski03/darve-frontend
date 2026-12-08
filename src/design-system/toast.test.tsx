import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Toaster } from './toast';
import { clearToasts, showToast } from './toast-store';
import { Skeleton, SkeletonRows } from './skeleton';

afterEach(() => {
  act(() => {
    clearToasts();
  });
  vi.useRealTimers();
});

describe('toasts', () => {
  it('shows a toast in a polite live region and closes it on request', async () => {
    const user = userEvent.setup();
    render(<Toaster />);
    act(() => {
      showToast({ title: 'Colour added', body: 'The latest values are loading below.' });
    });
    const region = screen.getByRole('region', { name: 'Notifications' });
    expect(region.querySelector('ol')).toHaveAttribute('aria-live', 'polite');
    expect(screen.getByText('Colour added')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Dismiss notification' }));
    expect(screen.queryByText('Colour added')).toBeNull();
  });

  it('closes success toasts by itself but keeps errors until closed', () => {
    vi.useFakeTimers();
    render(<Toaster />);
    act(() => {
      showToast({ title: 'Saved' });
      showToast({ title: 'Failed', tone: 'error' });
    });
    expect(screen.getByRole('alert')).toHaveTextContent('Failed');
    act(() => {
      vi.advanceTimersByTime(6000);
    });
    expect(screen.queryByText('Saved')).toBeNull();
    expect(screen.getByText('Failed')).toBeVisible();
  });

  it('keeps at most three and does not stack the same message', () => {
    render(<Toaster />);
    act(() => {
      for (const title of ['One', 'Two', 'Two', 'Three', 'Four']) showToast({ title });
    });
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Two',
      'Three',
      'Four',
    ]);
  });
});

describe('skeletons', () => {
  it('announces one label and hides the shapes', () => {
    const { container } = render(
      <>
        <SkeletonRows label="Reading prices…" rows={4} />
        <Skeleton shape="pill" width="4rem" />
      </>,
    );
    expect(screen.getByRole('status')).toHaveTextContent('Reading prices…');
    const shapes = container.querySelectorAll('.ds-skeleton');
    expect(shapes).toHaveLength(5);
    for (const shape of shapes) expect(shape).toHaveAttribute('aria-hidden', 'true');
  });
});
