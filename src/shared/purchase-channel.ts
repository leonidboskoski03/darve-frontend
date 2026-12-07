/**
 * The Stripe checkout runs in its own tab. When it returns and the purchase is
 * settled, that tab tells the shop tab it came from (same browser, same origin)
 * and closes. Only the purchase id and outcome travel; the shop tab reads the
 * result from the backend itself.
 */
export type PurchaseReturn = { id: string; outcome: 'success' | 'cancel' };

const CHANNEL = 'darve-template-purchase';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function readPurchaseReturn(value: unknown): PurchaseReturn | null {
  if (typeof value !== 'object' || value === null) return null;
  const { id, outcome } = value as Record<string, unknown>;
  return typeof id === 'string' && uuid.test(id) && (outcome === 'success' || outcome === 'cancel')
    ? { id, outcome }
    : null;
}

export function announcePurchase(message: PurchaseReturn) {
  if (typeof BroadcastChannel === 'undefined') return;
  const channel = new BroadcastChannel(CHANNEL);
  channel.postMessage(message);
  channel.close();
}

export function listenForPurchases(onReturn: (message: PurchaseReturn) => void) {
  if (typeof BroadcastChannel === 'undefined') return () => undefined;
  const channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = (event: MessageEvent) => {
    const message = readPurchaseReturn(event.data);
    if (message) onReturn(message);
  };
  return () => channel.close();
}
