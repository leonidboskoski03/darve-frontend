/** The message for a Stripe account link that came back unfinished, by its return reason. */
export function stripeReturnNotice(hash: string): string | null {
  switch (hash) {
    case '#stripe-account-ineligible':
      return "This Stripe account can't accept payments yet. Finish setup in Stripe or link another account.";
    case '#stripe-account-in-use':
      return 'This Stripe account is already linked to another Darve account. Disconnect it there first, or link a different Stripe account.';
    case '#stripe-link-failed':
      return "Linking your Stripe account didn't finish. Please try again.";
    default:
      return null;
  }
}
