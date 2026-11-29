import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { type Column, DataTable, Pagination, type SortState, sortRows } from './DataTable';

interface Row {
  id: string;
  name: string;
  age: number;
}
const rows: Row[] = [
  { id: '1', name: 'Mei', age: 30 },
  { id: '2', name: 'Ana', age: 25 },
  { id: '3', name: 'Luca', age: 41 },
];
const columns: Column<Row>[] = [
  { key: 'name', header: 'Name', sortKey: 'name', render: (r) => r.name },
  { key: 'age', header: 'Age', sortKey: 'age', render: (r) => r.age },
];

function Harness() {
  const [sort, setSort] = useState<SortState>({ sort: 'name', order: 'asc' });
  return <DataTable rows={sortRows(rows, sort, (r, k) => r[k as keyof Row])} columns={columns} rowKey={(r) => r.id} sort={sort} onSort={setSort} />;
}

const firstColumn = () => screen.getAllByRole('row').slice(1).map((r) => r.querySelector('td')?.textContent);

describe('DataTable', () => {
  it('sorts by a column and toggles direction', async () => {
    render(<Harness />);
    expect(firstColumn()).toEqual(['Ana', 'Luca', 'Mei']);
    await userEvent.click(screen.getByRole('button', { name: /Name/ }));
    expect(firstColumn()).toEqual(['Mei', 'Luca', 'Ana']);
    expect(screen.getByRole('columnheader', { name: /Name/ })).toHaveAttribute('aria-sort', 'descending');
    await userEvent.click(screen.getByRole('button', { name: /Age/ }));
    expect(firstColumn()).toEqual(['Ana', 'Mei', 'Luca']);
  });

  it('calls onRowClick with the row', async () => {
    const onClick = vi.fn();
    render(<DataTable rows={rows} columns={columns} rowKey={(r) => r.id} onRowClick={onClick} />);
    await userEvent.click(screen.getByText('Luca'));
    expect(onClick).toHaveBeenCalledWith(rows[2]);
  });

  it('shows the empty message and error state', () => {
    const { rerender } = render(<DataTable rows={[]} columns={columns} rowKey={(r) => r.id} empty="No students match" />);
    expect(screen.getByText('No students match')).toBeInTheDocument();
    rerender(<DataTable rows={undefined} columns={columns} rowKey={(r) => r.id} error={new Error('x')} />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });
});

describe('Pagination', () => {
  it('shows the range and moves between pages', async () => {
    const onPage = vi.fn();
    render(<Pagination page={2} pageSize={25} total={60} onPage={onPage} />);
    expect(screen.getByText('26–50 of 60')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(onPage).toHaveBeenCalledWith(3);
  });

  it('disables Next on the last page', () => {
    render(<Pagination page={3} pageSize={25} total={60} onPage={() => {}} />);
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  });
});
