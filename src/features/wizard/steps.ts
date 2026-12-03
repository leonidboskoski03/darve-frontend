export const wizardSteps = ['welcome', 'terms', 'overlay', 'payouts', 'ready'] as const;
export type WizardStep = (typeof wizardSteps)[number];

export function isWizardStep(value: string | null): value is WizardStep {
  return wizardSteps.some((step) => step === value);
}

export function resolveWizardStep(
  requested: string | null,
  progress: { termsAccepted: boolean; overlayExists: boolean; payoutsConnected: boolean },
): WizardStep {
  if (isWizardStep(requested)) {
    if (progress.termsAccepted || requested === 'welcome' || requested === 'terms')
      return requested;
    return 'terms';
  }
  if (!progress.termsAccepted) return 'welcome';
  if (!progress.overlayExists) return 'overlay';
  if (!progress.payoutsConnected) return 'payouts';
  return 'ready';
}
