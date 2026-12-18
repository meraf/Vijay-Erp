// @vitest-environment jsdom
import userEvent from '@testing-library/user-event';
import { screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '@/test/render';
import { SegmentedControl } from './SegmentedControl';

const options = [
  { value: 'in', label: 'Inward' },
  { value: 'out', label: 'Outward' },
  { value: 'x', label: 'Locked', disabled: true },
];

function Harness({ spy }: { spy?: (v: string) => void }) {
  const [v, setV] = useState('in');
  return (
    <SegmentedControl
      aria-label="Direction"
      value={v}
      onValueChange={(n) => {
        setV(n);
        spy?.(n);
      }}
      options={options}
    />
  );
}

describe('SegmentedControl', () => {
  it('is a radiogroup with the current value checked', () => {
    renderWithIntl(<Harness />);
    expect(screen.getByRole('radiogroup', { name: 'Direction' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Inward' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Outward' })).not.toBeChecked();
  });

  it('selects on click and ignores disabled segments', async () => {
    const spy = vi.fn();
    renderWithIntl(<Harness spy={spy} />);
    await userEvent.click(screen.getByRole('radio', { name: 'Outward' }));
    expect(spy).toHaveBeenCalledWith('out');
    await userEvent.click(screen.getByRole('radio', { name: 'Locked' }));
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('moves focus with arrow keys', async () => {
    renderWithIntl(<Harness />);
    await userEvent.click(screen.getByRole('radio', { name: 'Inward' }));
    await userEvent.keyboard('{ArrowRight}');
    await waitFor(() => expect(screen.getByRole('radio', { name: 'Outward' })).toHaveFocus());
  });

  it('uses 56 px segments by default', () => {
    renderWithIntl(<Harness />);
    expect(screen.getByRole('radio', { name: 'Inward' })).toHaveClass('min-h-[3.5rem]');
  });
});
