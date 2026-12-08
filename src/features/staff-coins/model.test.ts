import { expect, it } from 'vitest';
import { euroToMinor } from './model';

it('B15-08 parses a staff card price in euro into cents', () => {
  expect(euroToMinor('7.99')).toBe('799');
  expect(euroToMinor('11,9')).toBe('1190');
  expect(euroToMinor('12')).toBe('1200');
  for (const bad of ['0.49', '1000.01', '7.999', '-1', 'abc', ''])
    expect(euroToMinor(bad)).toBeNull();
});
