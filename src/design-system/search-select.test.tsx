import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it } from 'vitest';
import { SearchSelect } from './search-select';

const options = [
  { value: 'DE', label: 'Germany' },
  { value: 'PL', label: 'Poland' },
  { value: 'PT', label: 'Portugal' },
];

function Harness({ initial = '' }: { initial?: string }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <span id="label">Country</span>
      <SearchSelect
        value={value}
        options={options}
        onChange={setValue}
        placeholder="Choose your country"
        searchLabel="Search countries"
        emptyLabel="No country"
        aria-labelledby="label"
      />
      <output>{value}</output>
    </>
  );
}

it('filters by name or exact code and picks with the keyboard', async () => {
  const user = userEvent.setup();
  render(<Harness />);
  const control = screen.getByRole('button', { name: 'Country' });
  expect(control).toHaveTextContent('Choose your country');
  await user.click(control);
  const search = screen.getByRole('combobox', { name: 'Search countries' });
  expect(search).toHaveFocus();
  await user.type(search, 'po');
  expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Poland', 'Portugal']);
  await user.keyboard('{ArrowDown}{Enter}');
  expect(screen.getByRole('status')).toHaveTextContent('PT');
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  expect(control).toHaveFocus();
  await user.click(control);
  await user.type(screen.getByRole('combobox'), 'de');
  expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Germany']);
  await user.clear(screen.getByRole('combobox'));
  await user.type(screen.getByRole('combobox'), 'xyz');
  expect(screen.getByText('No country')).toBeVisible();
  await user.keyboard('{Escape}');
  expect(screen.getByRole('status')).toHaveTextContent('PT');
});

it('picks with the pointer and closes on an outside click', async () => {
  const user = userEvent.setup();
  render(<Harness initial="DE" />);
  await user.click(screen.getByRole('button', { name: 'Country' }));
  expect(screen.getByRole('option', { name: 'Germany' })).toHaveAttribute('aria-selected', 'true');
  await user.click(screen.getByRole('option', { name: 'Poland' }));
  expect(screen.getByRole('status')).toHaveTextContent('PL');
  await user.click(screen.getByRole('button', { name: 'Country' }));
  await user.click(document.body);
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
});
