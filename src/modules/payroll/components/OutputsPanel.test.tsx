// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import errors from '../../../../messages/en/errors.json';
import payroll from '../../../../messages/en/payroll.json';
import payslip from '../../../../messages/en/payslip.json';
import print from '../../../../messages/en/print.json';
import ui from '../../../../messages/en/ui.json';
import type { RunStatus } from '../lib/types';
import { OutputsPanel, type OutputAccess } from './OutputsPanel';

const calls: string[] = [];
function show(access: Partial<OutputAccess>, status: RunStatus = 'locked') {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    calls.push(String(url));
    const data = String(url).includes('bank/summary')
      ? { templates: [{ id: 'standard', name: 'Standard' }], count: 1, total: '900.00', omitted: [] } : {};
    return { ok: !String(url).includes('accounting'), status: 409, headers: new Headers(),
      blob: async () => new Blob(), json: async () => (String(url).includes('accounting') ? { error: { code: 'run_not_final' } } : { ok: true, data }) };
  }));
  render(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ ui, errors, payroll, payslip, print }}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <OutputsPanel runId="r1" status={status} people={[]} userId="u1" {...access} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}
afterEach(() => { cleanup(); calls.length = 0; vi.unstubAllGlobals(); });

describe('payroll outputs', () => {
  it('shows nothing before approval or without permission', () => {
    show({ canExport: true, canPayslips: true }, 'calculated');
    show({});
    show({ canExport: true, canBank: true }, 'calculated');
    expect(screen.queryByText(payroll.outputs.title)).toBeNull();
    expect(calls.some((u) => u.includes('bank/summary'))).toBe(false);
  });
  it('asks for bank figures only with the bank permission', () => {
    show({ canExport: true });
    expect(screen.queryByText(payroll.outputs.bank)).toBeNull();
    expect(calls.some((u) => u.includes('bank/summary'))).toBe(false);
  });
  it('shows a refused download as a sentence', async () => {
    show({ canExport: true });
    fireEvent.click(screen.getByRole('button', { name: payroll.outputs.download }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe(payroll.errors.run_not_final));
  });
});
