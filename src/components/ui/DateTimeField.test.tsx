// @vitest-environment jsdom
import userEvent from '@testing-library/user-event';
import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '@/test/render';
import { DateField } from './DateField';
import { DateTimeField } from './DateTimeField';

const ADDIS = 'Africa/Addis_Ababa';

describe('DateTimeField', () => {
  it('shows the stored UTC instant as wall time in the plant zone', () => {
    renderWithIntl(<DateTimeField value="2026-12-19T06:30:00.000Z" onChange={() => {}} timeZone={ADDIS} aria-describedby="x" />);
    expect(screen.getByDisplayValue('2026-12-19T09:30')).toBeInTheDocument();
    expect(screen.getByText(`Time zone: ${ADDIS}`)).toBeInTheDocument();
  });

  it('emits a UTC ISO string for what the person typed', () => {
    const onChange = vi.fn();
    renderWithIntl(<DateTimeField value={null} onChange={onChange} timeZone={ADDIS} />);
    fireEvent.change(document.querySelector('input')!, { target: { value: '2026-12-19T09:30' } });
    expect(onChange).toHaveBeenCalledWith('2026-12-19T06:30:00.000Z');
  });

  it('crosses midnight correctly', () => {
    const onChange = vi.fn();
    renderWithIntl(<DateTimeField value={null} onChange={onChange} timeZone={ADDIS} />);
    fireEvent.change(document.querySelector('input')!, { target: { value: '2026-12-20T01:15' } });
    expect(onChange).toHaveBeenCalledWith('2026-12-19T22:15:00.000Z');
  });

  it('emits null when emptied and when cleared with the button', async () => {
    const onChange = vi.fn();
    renderWithIntl(<DateTimeField value="2026-12-19T06:30:00.000Z" onChange={onChange} timeZone={ADDIS} />);
    fireEvent.change(document.querySelector('input')!, { target: { value: '' } });
    expect(onChange).toHaveBeenLastCalledWith(null);
    await userEvent.click(screen.getByRole('button', { name: 'Clear date and time' }));
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it('has no clear button when required, and Now fills the current minute', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-19T10:20:45.000Z'));
    const onChange = vi.fn();
    renderWithIntl(<DateTimeField value={null} onChange={onChange} timeZone={ADDIS} required showNow />);
    expect(screen.queryByRole('button', { name: 'Clear date and time' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Now' }));
    expect(onChange).toHaveBeenCalledWith('2026-12-19T10:20:00.000Z');
    vi.useRealTimers();
  });

  it('applies min and max in the plant zone', () => {
    renderWithIntl(<DateTimeField value={null} onChange={() => {}} timeZone={ADDIS} min="2026-12-19T00:00:00.000Z" max="2026-12-20T00:00:00.000Z" />);
    const input = document.querySelector('input')!;
    expect(input).toHaveAttribute('min', '2026-12-19T03:00');
    expect(input).toHaveAttribute('max', '2026-12-20T03:00');
  });
});

describe('DateField', () => {
  it('passes the plain date through and resolves "today" in the plant zone', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-19T22:30:00.000Z'));
    const onChange = vi.fn();
    renderWithIntl(<DateField value="2026-12-01" onChange={onChange} timeZone={ADDIS} max="today" />);
    const input = document.querySelector('input')!;
    expect(input).toHaveValue('2026-12-01');
    expect(input).toHaveAttribute('max', '2026-12-20');
    fireEvent.change(input, { target: { value: '2026-12-05' } });
    expect(onChange).toHaveBeenCalledWith('2026-12-05');
    vi.useRealTimers();
  });
});
