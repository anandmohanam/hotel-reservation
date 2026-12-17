import type { PaginationMeta } from '../types/api';

type PageItem = number | 'gap';

/** First, last, and a window around the current page, with gaps in between: 1 … 4 5 6 … 12 */
function pageItems(current: number, total: number): PageItem[] {
  const pages = new Set([1, total, current - 1, current, current + 1]);
  // Near the edges show a few more numbers instead of a lonely gap.
  if (current <= 3) [2, 3, 4].forEach((p) => pages.add(p));
  if (current >= total - 2) [total - 1, total - 2, total - 3].forEach((p) => pages.add(p));
  const sorted = [...pages].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);

  const items: PageItem[] = [];
  sorted.forEach((p, i) => {
    const prev = sorted[i - 1];
    if (prev !== undefined && p - prev > 1) items.push('gap');
    items.push(p);
  });
  return items;
}

/** Renders server-provided pagination metadata; page changes trigger a new server request. */
export function Pagination({ meta, onPageChange }: { meta: PaginationMeta; onPageChange: (page: number) => void }) {
  if (meta.total === 0) return null;
  const from = (meta.page - 1) * meta.limit + 1;
  const to = Math.min(meta.page * meta.limit, meta.total);
  const go = (page: number) => {
    if (page === meta.page || page < 1 || page > meta.totalPages) return;
    onPageChange(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <nav className="pagination" aria-label="Pagination">
      <span className="pagination-summary">
        Showing <strong>{from}</strong> to <strong>{to}</strong> of <strong>{meta.total}</strong> results
      </span>
      <ul className="pager">
        <li>
          <button
            type="button"
            className="page-btn"
            aria-label="Previous page"
            disabled={meta.page <= 1}
            onClick={() => go(meta.page - 1)}
          >
            ‹
          </button>
        </li>
        {pageItems(meta.page, meta.totalPages).map((item, i) =>
          item === 'gap' ? (
            <li key={`gap-${i}`} className="page-gap" aria-hidden>
              …
            </li>
          ) : (
            <li key={item}>
              <button
                type="button"
                className={`page-btn ${item === meta.page ? 'is-active' : ''}`}
                aria-label={`Page ${item}`}
                aria-current={item === meta.page ? 'page' : undefined}
                onClick={() => go(item)}
              >
                {item}
              </button>
            </li>
          ),
        )}
        <li>
          <button
            type="button"
            className="page-btn"
            aria-label="Next page"
            disabled={meta.page >= meta.totalPages}
            onClick={() => go(meta.page + 1)}
          >
            ›
          </button>
        </li>
      </ul>
    </nav>
  );
}
