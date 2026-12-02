import mark from './assets/darve-mark.png';

/** Shared Darve mark. Use `wordmark` for the landing/legal Syne treatment. */
export function Brand({ wordmark = false }: { wordmark?: boolean } = {}) {
  return (
    <span className={wordmark ? 'brand brand--wordmark' : 'brand'}>
      <img className="brand-mark" src={mark} alt="" width={32} height={32} />
      <span>Darve</span>
    </span>
  );
}
