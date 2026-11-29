import { type ReactNode, useEffect, useState } from 'react';
import { FaSearch, FaSort, FaSortDown, FaSortUp } from 'react-icons/fa';
import { EmptyState, ErrorState, Spinner } from './basic';

export interface Column<T> {
  key: string;
  header: ReactNode;
  render: (row: T) => ReactNode;
  /** When set, the header is clickable and sorts by this key. */
  sortKey?: string;
  className?: string;
}

export interface SortState {
  sort: string;
  order: 'asc' | 'desc';
}

export function DataTable<T>({
  rows,
  columns,
  rowKey,
  sort,
  onSort,
  onRowClick,
  loading,
  error,
  empty = 'Nothing to show yet',
  caption,
}: {
  rows: T[] | undefined;
  columns: Column<T>[];
  rowKey: (row: T) => string;
  sort?: SortState;
  onSort?: (s: SortState) => void;
  onRowClick?: (row: T) => void;
  loading?: boolean;
  error?: unknown;
  empty?: ReactNode;
  caption?: string;
}) {
  if (error) return <ErrorState error={error} />;
  if (loading && !rows) return <Spinner />;

  const toggle = (key: string) => {
    if (!onSort) return;
    onSort({ sort: key, order: sort?.sort === key && sort.order === 'asc' ? 'desc' : 'asc' });
  };

  return (
    <div className="table-wrap">
      <table className="table">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr>
            {columns.map((c) => (
              <th
                key={c.key}
                className={c.className}
                aria-sort={
                  c.sortKey && sort?.sort === c.sortKey ? (sort.order === 'asc' ? 'ascending' : 'descending') : undefined
                }
              >
                {c.sortKey && onSort ? (
                  <button type="button" onClick={() => toggle(c.sortKey!)}>
                    {c.header}
                    {sort?.sort === c.sortKey ? sort.order === 'asc' ? <FaSortUp /> : <FaSortDown /> : <FaSort opacity={0.35} />}
                  </button>
                ) : (
                  c.header
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows?.map((row) => (
            <tr
              key={rowKey(row)}
              className={onRowClick ? 'clickable' : undefined}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
            >
              {columns.map((c) => (
                <td key={c.key} className={c.className}>
                  {c.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {rows?.length === 0 && <EmptyState>{empty}</EmptyState>}
    </div>
  );
}

export function Pagination({
  page,
  pageSize,
  total,
  onPage,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPage: (page: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total === 0) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <div className="pagination">
      <span>
        {from}–{to} of {total}
      </span>
      <div className="row">
        <button type="button" className="btn btn-secondary btn-sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          Previous
        </button>
        <span>
          Page {page} of {pages}
        </span>
        <button type="button" className="btn btn-secondary btn-sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>
          Next
        </button>
      </div>
    </div>
  );
}

export function SearchInput({
  value,
  onChange,
  placeholder = 'Search…',
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="search">
      <FaSearch aria-hidden />
      <input
        className="input"
        type="search"
        value={value}
        placeholder={placeholder}
        aria-label={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

export function useDebounced<T>(value: T, ms = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

/** State for a server-side list: search (debounced), sort and page. Changing search/sort resets the page. */
export function useListState(initialSort: SortState, pageSize = 25) {
  const [search, setSearchRaw] = useState('');
  const [sort, setSortRaw] = useState(initialSort);
  const [page, setPage] = useState(1);
  const debouncedSearch = useDebounced(search);
  return {
    search,
    setSearch: (s: string) => {
      setSearchRaw(s);
      setPage(1);
    },
    sort,
    setSort: (s: SortState) => {
      setSortRaw(s);
      setPage(1);
    },
    page,
    setPage,
    pageSize,
    params: { search: debouncedSearch, sort: sort.sort, order: sort.order, page, pageSize },
  };
}

/** Client-side sort helper for small, already-loaded lists. */
export function sortRows<T>(rows: T[], sort: SortState, value: (row: T, key: string) => string | number | null | undefined) {
  const dir = sort.order === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const va = value(a, sort.sort) ?? '';
    const vb = value(b, sort.sort) ?? '';
    if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir;
    return String(va).localeCompare(String(vb)) * dir;
  });
}
