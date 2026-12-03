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
