// @vitest-environment jsdom
import userEvent from '@testing-library/user-event';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithIntl } from '@/test/render';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './Tabs';

function Example() {
  return (
    <Tabs defaultValue="details">
      <TabsList aria-label="Sections">
        <TabsTrigger value="details">Details</TabsTrigger>
        <TabsTrigger value="history">History</TabsTrigger>
        <TabsTrigger value="files" disabled>
          Files
        </TabsTrigger>
      </TabsList>
      <TabsContent value="details">Details panel</TabsContent>
      <TabsContent value="history">History panel</TabsContent>
    </Tabs>
  );
}

describe('Tabs', () => {
  it('shows the default panel and marks the selected tab', () => {
    renderWithIntl(<Example />);
    expect(screen.getByRole('tab', { name: 'Details' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Details panel')).toBeVisible();
    expect(screen.queryByText('History panel')).not.toBeInTheDocument();
  });

  it('switches panel on click', async () => {
    renderWithIntl(<Example />);
    await userEvent.click(screen.getByRole('tab', { name: 'History' }));
    expect(screen.getByText('History panel')).toBeVisible();
    expect(screen.queryByText('Details panel')).not.toBeInTheDocument();
  });

  it('moves with the arrow keys and skips disabled tabs', async () => {
    renderWithIntl(<Example />);
    screen.getByRole('tab', { name: 'Details' }).focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'History' })).toHaveAttribute('aria-selected', 'true');
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Details' })).toHaveAttribute('aria-selected', 'true');
  });

  it('tabs keep the 44 px touch height', () => {
    renderWithIntl(<Example />);
    expect(screen.getByRole('tab', { name: 'Details' })).toHaveClass('min-h-touch');
  });
});
