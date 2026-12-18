// @vitest-environment jsdom
import userEvent from '@testing-library/user-event';
import { act, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '@/test/render';
import { Toaster } from './Toast';
import { dismissAllToasts, toast } from './use-toast';

afterEach(() => {
  act(() => dismissAllToasts());
});

describe('Toast', () => {
  it('renders a toast raised from anywhere, with title and description', () => {
    renderWithIntl(<Toaster />);
    act(() => {
      toast({ title: 'Saved', description: 'Supplier updated', tone: 'success' });
    });
    expect(screen.getAllByText('Saved').length).toBeGreaterThan(0);
    expect(screen.getByText('Supplier updated')).toBeInTheDocument();
  });

  it('can be dismissed with the translated dismiss button', async () => {
    renderWithIntl(<Toaster />);
    act(() => {
      toast({ title: 'Saved' });
    });
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByRole('button', { name: 'Dismiss' })).not.toBeInTheDocument();
  });

  it('runs the action callback', async () => {
    const onClick = vi.fn();
    renderWithIntl(<Toaster />);
    act(() => {
      toast({ title: 'Deleted', action: { label: 'Undo', onClick } });
    });
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('keeps at most four toasts, dropping the oldest', () => {
    renderWithIntl(<Toaster />);
    act(() => {
      for (let i = 1; i <= 6; i += 1) toast({ title: `Message ${i}`, duration: Infinity });
    });
    expect(screen.getAllByRole('button', { name: 'Dismiss' })).toHaveLength(4);
    expect(screen.queryByText('Message 1')).not.toBeInTheDocument();
    expect(screen.getAllByText('Message 6').length).toBeGreaterThan(0);
  });

  it('closes itself after its duration', () => {
    vi.useFakeTimers();
    try {
      renderWithIntl(<Toaster />);
      act(() => {
        toast({ title: 'Short', duration: 1000 });
      });
      expect(screen.getByRole('button', { name: 'Dismiss' })).toBeInTheDocument();
      act(() => {
        vi.advanceTimersByTime(1500);
      });
      expect(screen.queryByRole('button', { name: 'Dismiss' })).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});
