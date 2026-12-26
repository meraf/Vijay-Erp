// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import errors from '../../../../messages/en/errors.json';
import payroll from '../../../../messages/en/payroll.json';
import ui from '../../../../messages/en/ui.json';
import { ConfirmProvider } from '@/components/ui';
import type { RunDetail } from '../lib/types';
import { RunScreen, type RunAccess } from './RunScreen';

const names = { en: 'Abebe', hi: '', am: '', om: '' };
const person = { employeeId: 'e1', code: 'EMP-1', names };
const access: RunAccess = { canRun: true, canApprove: true, canLock: true, canProfiles: true, canViewAttendance: true, canApproveAttendance: true, userId: 'u1' };
const detail = (over: Partial<RunDetail> = {}): RunDetail => ({
  period: { id: 'p1', name: 'March', from: '2026-03-01', to: '2026-03-31', status: 'processing', ended: true },
  run: {
    id: 'r1', number: 'PR-1', status: 'calculated', totals: { employees: 1, gross: '1000.00', deductions: '100.00', net: '900.00', employer: '0.00', fingerprint: 'x' },
    calculatedAt: null, lockedAt: null, calculatedBy: null, firstApprovedById: null, firstApprovedBy: null, approvedBy: null, approvedAt: null,
  },
  exclusions: [], unverified: [], missing: [], unapplied: [], previous: null,
  lines: [{ ...person, gross: '1000.00', deductions: '100.00', net: '900.00', employer: '0.00', flags: [], componentNames: {}, previous: null, steps: [],
    attendance: { regular: 0, overtime: 0, night: 0, payableDays: '31', periodDays: '31' } }],
  config: { mode: 'half_up', places: 2, hoursPerDay: '8', periodType: 'monthly', currencyDisplay: 'code', secondApprover: false, currencyCode: 'ETB', currencySymbol: 'Br' },
  ...over,
});

const calls: { url: string; body: unknown }[] = [];
function show(data: RunDetail, who: Partial<RunAccess> = {}) {
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') calls.push({ url, body: JSON.parse(String(init.body)) });
    return { ok: true, status: 200, json: async () => ({ ok: true, data: init?.method === 'POST' ? {} : data }) };
  }));
  render(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ ui, errors, payroll }}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <ConfirmProvider><RunScreen periodId="p1" {...access} {...who} /></ConfirmProvider>
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}
const button = (name: string) => screen.findByRole('button', { name });
afterEach(() => { cleanup(); calls.length = 0; vi.unstubAllGlobals(); });

describe('payroll run screen', () => {
  it('approves only after a confirmation', async () => {
    show(detail());
    fireEvent.click(await button('Approve'));
    expect(calls.filter((c) => c.url.includes('approve'))).toHaveLength(0);
    const all = await screen.findAllByRole('button', { name: 'Approve' });
    fireEvent.click(all[all.length - 1]!);
    await waitFor(() => expect(calls.find((c) => c.url.includes('approve'))?.body).toEqual({ id: 'r1' }));
  });

  it('keeps approval off while the period is unfinished or a day is unverified', async () => {
    show(detail({ period: { ...detail().period, ended: false }, unverified: [{ ...person, key: 'e1:2026-03-11', workDate: '2026-03-11', flags: ['missing_out'] }] }));
    expect(await button('Approve')).toBeDisabled();
    expect(screen.getByText(/has not finished/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open that day' }).getAttribute('href')).toContain('/attendance?date=2026-03-11');
  });

  it('needs a reason before a day can be left out', async () => {
    show(detail({ unverified: [{ ...person, key: 'e1:2026-03-11', workDate: '2026-03-11', flags: ['pending_approval'] }] }));
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Leave this day out of pay' }));
    expect(await button('Calculate again')).toBeDisabled();
    // The first "Reason" box is the shared one, the last belongs to the day.
    const boxes = screen.getAllByRole('textbox', { name: 'Reason' });
    fireEvent.change(boxes[boxes.length - 1]!, { target: { value: 'no out punch' } });
    await waitFor(async () => expect(await button('Calculate again')).toBeEnabled());
    fireEvent.click(await button('Calculate again'));
    await waitFor(() => expect(calls.find((c) => c.url === '/api/payroll/runs')?.body).toEqual({ periodId: 'p1', exclusions: [{ key: 'e1:2026-03-11', reason: 'no out punch' }] }));
  });

  it('shows a reader the figures and no actions', async () => {
    show(detail(), { canRun: false, canApprove: false, canLock: false });
    expect(await screen.findByText('PR-1')).toBeInTheDocument();
    for (const name of ['Approve', 'Lock', 'Calculate again', 'Check attendance again']) expect(screen.queryByRole('button', { name })).toBeNull();
    expect(calls).toHaveLength(0);
  });

  it('still shows which days were left out, and why, after approval', async () => {
    show(detail({ run: { ...detail().run!, status: 'locked' }, exclusions: [{ key: 'e1:2026-03-11', reason: 'no out punch' }] }));
    expect(await screen.findByText('Days left out of pay')).toBeInTheDocument();
    expect(screen.getByText(/EMP-1 Abebe .* no out punch/)).toBeInTheDocument();
  });

  it('offers locking once approved, and the second approval to someone else only', async () => {
    const base = detail();
    show(detail({ run: { ...base.run!, status: 'under_review', firstApprovedById: 'u1', firstApprovedBy: 'Me' }, config: { ...base.config, secondApprover: true } }));
    expect(await button('Give second approval')).toBeDisabled();
    cleanup();
    show(detail({ run: { ...base.run!, status: 'approved' } }));
    expect(await button('Lock')).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Calculate again' })).toBeNull();
  });
});
