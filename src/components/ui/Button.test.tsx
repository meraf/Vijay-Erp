// @vitest-environment jsdom
import userEvent from '@testing-library/user-event';
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '@/test/render';
import { Button } from './Button';
import { IconButton } from './IconButton';

describe('Button', () => {
  it('fires onClick and defaults to type=button', async () => {
    const onClick = vi.fn();
    renderWithIntl(<Button onClick={onClick}>Save</Button>);
    const button = screen.getByRole('button', { name: 'Save' });
    expect(button).toHaveAttribute('type', 'button');
    await userEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('loading disables the button, sets aria-busy and ignores clicks', async () => {
    const onClick = vi.fn();
    renderWithIntl(
      <Button loading onClick={onClick}>
        Save
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Save' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('meets the 44 px touch target through min-height classes', () => {
    renderWithIntl(<Button size="sm">Go</Button>);
    expect(screen.getByRole('button')).toHaveClass('min-h-touch');
  });

  it('IconButton exposes its label as the accessible name', () => {
    renderWithIntl(<IconButton label="Delete row" icon={<span>x</span>} />);
    expect(screen.getByRole('button', { name: 'Delete row' })).toBeInTheDocument();
  });
});
