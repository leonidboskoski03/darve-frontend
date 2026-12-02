/** Design-lane shared coin balance so Shop chip + Coins page stay in sync. */

type Listener = () => void;

let balance: string | null = null;
const listeners = new Set<Listener>();

export function readCoinBalance() {
  return balance;
}

export function writeCoinBalance(next: string) {
  if (balance === next) return;
  balance = next;
  for (const listener of listeners) listener();
}

export function subscribeCoinBalance(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
