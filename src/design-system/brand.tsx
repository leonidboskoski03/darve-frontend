import mark from './assets/darve-mark.png';
import markFilled from './assets/darve-logo-96.png';

/** Shared Darve mark. Use `wordmark` for the landing/legal Syne treatment. */
export function Brand({
  wordmark = false,
  filled = false,
}: { wordmark?: boolean; filled?: boolean } = {}) {
  return (
    <span className={wordmark ? 'brand brand--wordmark' : 'brand'}>
      <img
        className={filled ? 'brand-mark brand-mark--filled' : 'brand-mark'}
        src={filled ? markFilled : mark}
        alt=""
        width={32}
        height={32}
      />
      <span>{wordmark ? 'DARVE' : 'Darve'}</span>
    </span>
  );
}
