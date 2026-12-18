// @vitest-environment jsdom
import userEvent from '@testing-library/user-event';
import { screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '@/test/render';
import { NumberField, type NumberFieldProps } from './NumberField';

function Harness({ initial, spy, ...props }: Partial<NumberFieldProps> & { initial?: string; spy?: (v: string) => void }) {
  const [value, setValue] = useState(initial ?? '');
  return (
    <NumberField
      aria-label="Weight"
      {...props}
      value={value}
      onValueChange={(v) => {
        setValue(v);
        spy?.(v);
      }}
    />
  );
}

describe('NumberField', () => {
  it('keeps a decimal string, ignores letters and uses a decimal keypad', async () => {
    renderWithIntl(<Harness />);
    const input = screen.getByLabelText('Weight');
    expect(input).toHaveAttribute('inputmode', 'decimal');
    await userEvent.type(input, '12a.345');
    expect(input).toHaveValue('12.345');
  });

  it('refuses extra decimals and reports it', async () => {
    const onReject = vi.fn();
    renderWithIntl(<Harness onReject={onReject} initial="1.234" />);
    const input = screen.getByLabelText('Weight');
    await userEvent.type(input, '5');
    expect(input).toHaveValue('1.234');
    expect(onReject).toHaveBeenCalled();
    expect(input).toHaveAttribute('aria-invalid', 'true');
  });

  it('parses a pasted European number', async () => {
    const spy = vi.fn();
    renderWithIntl(<Harness spy={spy} />);
    await userEvent.click(screen.getByLabelText('Weight'));
    await userEvent.paste('1.234,5');
    expect(spy).toHaveBeenLastCalledWith('1234.5');
  });

  it('blocks a minus sign unless negatives are allowed', async () => {
    renderWithIntl(<Harness />);
    const input = screen.getByLabelText('Weight');
    await userEvent.type(input, '-7');
    expect(input).toHaveValue('7');
  });

  it('cleans a dangling point on blur and renders the unit', async () => {
    renderWithIntl(<Harness unit="kg" initial="5." />);
    const input = screen.getByLabelText('Weight');
    await userEvent.click(input);
    await userEvent.tab();
    expect(input).toHaveValue('5');
    expect(screen.getByText('kg')).toBeInTheDocument();
  });
});
