import { expect, test } from 'vitest';
import { resolveWizardStep } from './steps';

const newAccount = { termsAccepted: false, overlayExists: false, payoutsConnected: false };

test('opens the first unfinished step when the URL has no valid step', () => {
  expect(resolveWizardStep(null, newAccount)).toBe('welcome');
  const accepted = { ...newAccount, termsAccepted: true };
  expect(resolveWizardStep('2', accepted)).toBe('overlay');
  expect(resolveWizardStep(null, { ...accepted, overlayExists: true })).toBe('payouts');
  expect(
    resolveWizardStep('unknown', { ...accepted, overlayExists: true, payoutsConnected: true }),
  ).toBe('ready');
});

test('terms gate later steps and explicit earlier steps remain available for Back', () => {
  for (const step of ['overlay', 'payouts', 'ready']) {
    expect(resolveWizardStep(step, newAccount)).toBe('terms');
  }
  expect(resolveWizardStep('welcome', newAccount)).toBe('welcome');
  expect(resolveWizardStep('ready', { ...newAccount, termsAccepted: true })).toBe('ready');
  expect(resolveWizardStep('terms', { ...newAccount, termsAccepted: true })).toBe('terms');
});
