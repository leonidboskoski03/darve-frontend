import './pager.css';

/** Prev, numbered pages and Next for a list shown a few rows at a time. Hidden for one page. */
export function Pager({
  page,
  pageCount,
  onPage,
  label,
  className,
}: {
  /** Zero-based current page. */
  page: number;
  pageCount: number;
  onPage: (next: number) => void;
  /** Accessible name of the page navigation, e.g. "Past challenge pages". */
  label: string;
  className?: string;
}) {
  if (pageCount <= 1) return null;
  return (
    <nav className={['ds-pager', className].filter(Boolean).join(' ')} aria-label={label}>
      <button
        type="button"
        className="ds-pager__btn"
        disabled={page <= 0}
        onClick={() => onPage(page - 1)}
      >
        Prev
      </button>
      <ol className="ds-pager__pages">
        {Array.from({ length: pageCount }, (_, index) => (
          <li key={index}>
            <button
              type="button"
              className={'ds-pager__page' + (index === page ? ' is-active' : '')}
              aria-current={index === page ? 'page' : undefined}
              aria-label={`Page ${index + 1}`}
              onClick={() => onPage(index)}
            >
              {index + 1}
            </button>
          </li>
        ))}
      </ol>
      <button
        type="button"
        className="ds-pager__btn"
        disabled={page >= pageCount - 1}
        onClick={() => onPage(page + 1)}
      >
        Next
      </button>
    </nav>
  );
}
