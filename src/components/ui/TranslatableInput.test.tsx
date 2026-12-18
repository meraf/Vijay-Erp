// @vitest-environment jsdom
import userEvent from '@testing-library/user-event';
import { screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { Names } from '@/modules/masterdata/lib/names';
import { renderWithIntl } from '@/test/render';
import { FormField } from './FormField';
import { cleanNames, TranslatableInput } from './TranslatableInput';

function Harness({ initial = {}, spy }: { initial?: Names; spy?: (n: Names) => void }) {
  const [v, setV] = useState<Names>(initial);
  return (
    <FormField label="Name" required>
      <TranslatableInput
        value={v}
        onChange={(n) => {
          setV(n);
          spy?.(n);
        }}
      />
    </FormField>
  );
}

describe('TranslatableInput', () => {
  it('renders four inputs, English required, the rest optional', () => {
    renderWithIntl(<Harness />);
    const en = screen.getByRole('textbox', { name: /English/ });
    expect(en).toBeRequired();
    expect(screen.getByRole('textbox', { name: 'हिन्दी' })).not.toBeRequired();
    expect(screen.getByRole('textbox', { name: 'አማርኛ' })).not.toBeRequired();
    expect(screen.getByRole('textbox', { name: 'Afaan Oromoo' })).not.toBeRequired();
  });

  it('reports each language into the names object', async () => {
    const spy = vi.fn();
    renderWithIntl(<Harness spy={spy} />);
    await userEvent.type(screen.getByRole('textbox', { name: /English/ }), 'Rebar');
    await userEvent.type(screen.getByRole('textbox', { name: 'Afaan Oromoo' }), 'Sibiila');
    expect(spy).toHaveBeenLastCalledWith({ en: 'Rebar', om: 'Sibiila' });
  });

  it('has language tabs for phones and switches the visible panel', async () => {
    renderWithIntl(<Harness />);
    const tabs = screen.getAllByRole('tab');
    expect(tabs).toHaveLength(4);
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    await userEvent.click(tabs[1]);
    expect(tabs[1]).toHaveAttribute('aria-selected', 'true');
  });

  it('cleanNames trims and drops blank optional languages but keeps English', () => {
    expect(cleanNames({ en: '  Bar ', hi: '  ', am: ' ሀ ' })).toEqual({ en: 'Bar', am: 'ሀ' });
    expect(cleanNames({})).toEqual({ en: '' });
  });
});
