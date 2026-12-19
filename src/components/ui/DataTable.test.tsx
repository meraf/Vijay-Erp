// @vitest-environment jsdom
import userEvent from '@testing-library/user-event';
import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '@/test/render';
import { DataTable, type DataColumn } from './DataTable';

interface Row {
  id: string;
  name: string;
  qty: string;
}
const data: Row[] = [
  { id: '1', name: 'Charlie', qty: '10.500' },
  { id: '2', name: 'alpha', qty: '9.000' },
  { id: '3', name: 'Bravo', qty: '100.250' },
  { id: '4', name: 'Delta', qty: '2.000' },
  { id: '5', name: 'Echo', qty: '10.250' },
];
const columns: DataColumn<Row>[] = [
  { id: 'name', header: 'Name', cell: (r) => r.name, accessor: (r) => r.name, sortable: true },
  { id: 'qty', header: 'Quantity', cell: (r) => r.qty, accessor: (r) => r.qty, sortable: true, sortType: 'decimal', align: 'end' },
];

const firstColumn = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell')[0]!.textContent);

afterEach(() => vi.unstubAllGlobals());

describe('DataTable', () => {
  it('sorts text ascending, descending and back to the original order', async () => {
    renderWithIntl(<DataTable label="Items" columns={columns} rows={data} getRowId={(r) => r.id} pagination={false} />);
    const sortByName = screen.getByRole('button', { name: 'Sort by Name' });
    await userEvent.click(sortByName);
    expect(firstColumn()).toEqual(['alpha', 'Bravo', 'Charlie', 'Delta', 'Echo']);
    expect(screen.getByRole('columnheader', { name: /Name/ })).toHaveAttribute('aria-sort', 'ascending');
    await userEvent.click(sortByName);
    expect(firstColumn()).toEqual(['Echo', 'Delta', 'Charlie', 'Bravo', 'alpha']);
    await userEvent.click(sortByName);
    expect(firstColumn()).toEqual(['Charlie', 'alpha', 'Bravo', 'Delta', 'Echo']);
  });

  it('compares quantity strings as decimals, not as text', async () => {
    renderWithIntl(<DataTable label="Items" columns={columns} rows={data} getRowId={(r) => r.id} pagination={false} />);
    await userEvent.click(screen.getByRole('button', { name: 'Sort by Quantity' }));
    expect(firstColumn()).toEqual(['Delta', 'alpha', 'Echo', 'Charlie', 'Bravo']);
  });

  it('pages the rows and moves with the pager', async () => {
    renderWithIntl(<DataTable label="Items" columns={columns} rows={data} getRowId={(r) => r.id} defaultPageSize={2} />);
    expect(firstColumn()).toEqual(['Charlie', 'alpha']);
    expect(screen.getByText('1–2 of 5')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(firstColumn()).toEqual(['Bravo', 'Delta']);
    await userEvent.click(screen.getByRole('button', { name: 'Last page' }));
    expect(firstColumn()).toEqual(['Echo']);
    expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled();
  });

  it('server-driven mode shows the rows it is given and reports sort and page changes', async () => {
    const onSortChange = vi.fn();
    const onPageChange = vi.fn();
    renderWithIntl(
      <DataTable manual label="Items" columns={columns} rows={data.slice(0, 2)} getRowId={(r) => r.id} total={40} page={1} pageSize={2} onSortChange={onSortChange} onPageChange={onPageChange} sort={null} />,
    );
    expect(firstColumn()).toEqual(['Charlie', 'alpha']);
    expect(screen.getByText('1–2 of 40')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Sort by Name' }));
    expect(onSortChange).toHaveBeenCalledWith({ id: 'name', dir: 'asc' });
    await userEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(onPageChange).toHaveBeenCalledWith(2);
  });

  it('renders cards instead of a table in cards layout, with the first column as the title', () => {
    renderWithIntl(<DataTable label="Items" layout="cards" columns={columns} rows={data} getRowId={(r) => r.id} />);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    const cards = within(screen.getByRole('list', { name: 'Items' })).getAllByRole('listitem');
    expect(cards).toHaveLength(5);
    expect(within(cards[0]!).getByText('Charlie')).toBeInTheDocument();
    expect(within(cards[0]!).getByText('Quantity')).toBeInTheDocument();
    expect(within(cards[0]!).getByText('10.500')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Sort by' })).toBeInTheDocument();
  });

  it('switches to cards on a narrow screen (auto layout)', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: true, media: query, addEventListener: () => {}, removeEventListener: () => {} }));
    renderWithIntl(<DataTable label="Items" columns={columns} rows={data} getRowId={(r) => r.id} />);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Items' })).toBeInTheDocument();
  });

  it('sorts cards through the Sort by control', async () => {
    renderWithIntl(<DataTable label="Items" layout="cards" columns={columns} rows={data} getRowId={(r) => r.id} pagination={false} />);
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Sort by' }), 'name');
    const titles = within(screen.getByRole('list', { name: 'Items' }))
      .getAllByRole('listitem')
      .map((li) => li.querySelector('div.text-lg')?.textContent);
    expect(titles).toEqual(['alpha', 'Bravo', 'Charlie', 'Delta', 'Echo']);
  });

  it('shows the empty, loading and error states', async () => {
    const onRetry = vi.fn();
    const { rerender } = renderWithIntl(<DataTable label="Items" columns={columns} rows={[]} getRowId={(r) => r.id} />);
    expect(screen.getByText('Nothing to show')).toBeInTheDocument();
    rerender(<DataTable label="Items" columns={columns} rows={[]} getRowId={(r) => r.id} loading />);
    expect(screen.getByRole('status', { name: 'Loading data…' })).toBeInTheDocument();
    rerender(<DataTable label="Items" columns={columns} rows={[]} getRowId={(r) => r.id} error="Server unreachable" onRetry={onRetry} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Server unreachable');
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('selects rows and the whole page', async () => {
    const onSelectionChange = vi.fn();
    renderWithIntl(<DataTable label="Items" columns={columns} rows={data} getRowId={(r) => r.id} selectable onSelectionChange={onSelectionChange} defaultPageSize={2} />);
    await userEvent.click(screen.getAllByRole('checkbox', { name: 'Select row' })[0]!);
    expect(onSelectionChange).toHaveBeenLastCalledWith(['1']);
    expect(screen.getByText('1 row selected')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select all rows on this page' }));
    expect(onSelectionChange).toHaveBeenLastCalledWith(['1', '2']);
  });

  it('hides a column from the Columns menu', async () => {
    renderWithIntl(<DataTable label="Items" columns={columns} rows={data} getRowId={(r) => r.id} />);
    await userEvent.click(screen.getByRole('button', { name: 'Show or hide columns' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Quantity' }));
    expect(screen.queryByRole('columnheader', { name: /Quantity/ })).not.toBeInTheDocument();
  });

  it('runs onRowClick for the row but not for buttons inside it', async () => {
    const onRowClick = vi.fn();
    const onEdit = vi.fn();
    renderWithIntl(<DataTable label="Items" columns={columns} rows={data.slice(0, 1)} getRowId={(r) => r.id} onRowClick={onRowClick} rowActions={() => <button onClick={onEdit}>Edit</button>} />);
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(onEdit).toHaveBeenCalled();
    expect(onRowClick).not.toHaveBeenCalled();
    await userEvent.click(screen.getByText('Charlie'));
    expect(onRowClick).toHaveBeenCalledWith(data[0]);
  });
});
