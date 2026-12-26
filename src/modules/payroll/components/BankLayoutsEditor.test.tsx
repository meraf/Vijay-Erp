// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import payroll from '../../../../messages/en/payroll.json';
import ui from '../../../../messages/en/ui.json';
import { DEFAULT_BANK_TEMPLATES } from '../lib/bank';
import { BankLayoutsEditor } from './BankLayoutsEditor';

afterEach(cleanup);

describe('bank layout editor', () => {
  it('adds a column to a layout', () => {
    const onChange = vi.fn();
    render(
      <NextIntlClientProvider locale="en" messages={{ ui, payroll }}>
        <BankLayoutsEditor value={DEFAULT_BANK_TEMPLATES} onChange={onChange} disabled={false} />
      </NextIntlClientProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: payroll.bank.addColumn }));
    expect(onChange.mock.calls[0]![0][0].columns).toHaveLength(DEFAULT_BANK_TEMPLATES[0]!.columns.length + 1);
  });
});
