// @vitest-environment jsdom
import userEvent from '@testing-library/user-event';
import { screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '@/test/render';
import { Button } from './Button';
import { ConfirmDialog, ConfirmProvider, useConfirm } from './ConfirmDialog';

function Asker({ onAnswer }: { onAnswer: (answer: boolean) => void }) {
  const confirm = useConfirm();
  return (
    <Button onClick={async () => onAnswer(await confirm({ title: 'Delete batch?', description: 'This cannot be undone.', tone: 'danger', confirmLabel: 'Delete' }))}>
      Ask
    </Button>
  );
}

describe('useConfirm', () => {
  it('resolves true on confirm', async () => {
    const onAnswer = vi.fn();
    renderWithIntl(
      <ConfirmProvider>
        <Asker onAnswer={onAnswer} />
      </ConfirmProvider>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Ask' }));
    expect(screen.getByRole('dialog', { name: 'Delete batch?' })).toHaveAccessibleDescription('This cannot be undone.');
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(onAnswer).toHaveBeenCalledWith(true));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('resolves false on cancel and on Escape', async () => {
    const onAnswer = vi.fn();
    renderWithIntl(
      <ConfirmProvider>
        <Asker onAnswer={onAnswer} />
      </ConfirmProvider>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Ask' }));
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(onAnswer).toHaveBeenLastCalledWith(false));

    await userEvent.click(screen.getByRole('button', { name: 'Ask' }));
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(onAnswer).toHaveBeenCalledTimes(2));
    expect(onAnswer).toHaveBeenLastCalledWith(false);
  });

  it('focuses Cancel first for a danger question (cancel precedes confirm in the DOM)', async () => {
    renderWithIntl(
      <ConfirmProvider>
        <Asker onAnswer={() => {}} />
      </ConfirmProvider>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Ask' }));
    const buttons = screen.getAllByRole('button').filter((b) => b.closest('[role="dialog"]'));
    expect(buttons[0]).toHaveTextContent('Cancel');
  });

  it('throws a clear error outside the provider', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => renderWithIntl(<Asker onAnswer={() => {}} />)).toThrow('confirm_provider_missing');
    spy.mockRestore();
  });
});

describe('ConfirmDialog (controlled)', () => {
  it('stays open with a busy confirm button until the async handler settles', async () => {
    let finish: () => void = () => {};
    const onConfirm = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    function Host() {
      const [open, setOpen] = useState(true);
      return <ConfirmDialog open={open} onOpenChange={setOpen} onConfirm={onConfirm} description="Remove it?" />;
    }
    renderWithIntl(<Host />);
    expect(screen.getByRole('dialog', { name: 'Are you sure?' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Confirm' })).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    finish();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
