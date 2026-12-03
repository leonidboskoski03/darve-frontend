import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { ContextRemoveButton } from './context-remove-button';
import { ResourcePicker } from './resource-picker';

it('uses the supplied label exactly once in resource options', () => {
  const label = 'Round title · Strategy · 2026-12-03';
  render(
    <ResourcePicker
      items={[{ id: 'resource', label, occurredAt: '2026-12-03T10:00:00Z' }]}
      loading={false}
      fetching={false}
      error={false}
      hasMore={false}
      onMore={() => {}}
      onRetry={() => {}}
      value=""
      onChange={() => {}}
      disabled={false}
    />,
  );
  expect(within(screen.getByRole('combobox')).getByRole('option', { name: label })).toBeVisible();
});

it('requires confirmation and supplies an editable default removal reason', () => {
  const remove = vi.fn();
  render(<ContextRemoveButton label="Round title" disabled={false} onRemove={remove} />);
  fireEvent.click(screen.getByRole('button', { name: 'Remove Round title' }));
  expect(remove).not.toHaveBeenCalled();
  expect(screen.getByRole('textbox', { name: /Reason for removal/ })).toHaveValue(
    'Remove linked context',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(remove).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Remove Round title' }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm removal' }));
  expect(remove).toHaveBeenCalledExactlyOnceWith('Remove linked context');
});

it('distinguishes rounds with the same title and day using local time in the picker', () => {
  const label = 'Test Darve · Counter-Strike · 2026-12-01';
  const format = new Intl.DateTimeFormat('en', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const items = ['2026-12-01T12:05:00Z', '2026-12-01T12:55:00Z'].map((occurredAt, index) => ({
    id: String(index),
    label,
    occurredAt,
  }));
  render(
    <ResourcePicker
      items={items}
      contextKind="round"
      loading={false}
      fetching={false}
      error={false}
      hasMore={false}
      onMore={() => {}}
      onRetry={() => {}}
      value=""
      onChange={() => {}}
      disabled={false}
    />,
  );
  for (const item of items) {
    const name = 'Test Darve · Counter-Strike · ' + format.format(new Date(item.occurredAt));
    expect(screen.getByRole('option', { name })).toBeVisible();
  }
  expect(screen.queryByRole('option', { name: /2026-12-01/ })).not.toBeInTheDocument();
});
