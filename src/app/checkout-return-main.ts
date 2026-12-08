import { announcePurchase, readPurchaseReturn } from '@/shared/purchase-channel';

/**
 * Stripe's success/cancel URL for look purchases. Loads no app: it hands the
 * purchase id and outcome to the shop tab that opened the checkout and closes.
 * If this tab cannot close (the checkout ran in the shop tab itself because
 * pop-ups were blocked), it continues to the shop, which verifies the purchase.
 */
const query = new URLSearchParams(window.location.search);
const purchase = readPurchaseReturn({
  id: query.get('purchase'),
  outcome: query.get('checkout') === 'cancel' ? 'cancel' : 'success',
});
const shop = () => {
  const next = new URL('/shop', window.location.origin);
  if (purchase) {
    next.searchParams.set('purchase', purchase.id);
    next.searchParams.set('checkout', purchase.outcome);
  }
  window.location.replace(next.href);
};
if (purchase) announcePurchase(purchase);
window.close();
// Still open after a moment: closing was refused, so show the result in the shop here.
window.setTimeout(() => {
  if (!window.closed) shop();
}, 300);
