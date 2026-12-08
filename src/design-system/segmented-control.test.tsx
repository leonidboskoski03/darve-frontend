import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { SegmentedControl } from './segmented-control';

const options = [
  { value: 'auto', label: 'Auto' },
  { value: 'funding', label: 'Funding' },
  { value: 'off', label: 'Off', disabled: true },
  { value: 'funded', label: 'Funded' },
] as const;

function Harness() {
  const [value, setValue] = useState<(typeof options)[number]['value']>('auto');
  return (
    <>
      <SegmentedControl
        label="Preview moment"
        options={options}
        value={value}
        onChange={setValue}
      />
      <output>{value}</output>
    </>
  );
}

describe('SegmentedControl', () => {
  it('is a named group of pressed/unpressed buttons', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const group = screen.getByRole('group', { name: 'Preview moment' });
    expect(screen.getByRole('button', { name: 'Auto' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Funding' }));
    expect(screen.getByRole('button', { name: 'Funding' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Auto' })).toHaveAttribute('aria-pressed', 'false');
    expect(group.querySelectorAll('[aria-pressed="true"]')).toHaveLength(1);
  });

  it('moves with arrow keys, skips disabled options and wraps around', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Funding' }));
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('status')).toHaveTextContent('funded');
    expect(screen.getByRole('button', { name: 'Funded' })).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('status')).toHaveTextContent('auto');
    await user.keyboard('{ArrowLeft}');
    expect(screen.getByRole('status')).toHaveTextContent('funded');
  });
});
