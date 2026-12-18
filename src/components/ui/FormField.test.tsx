// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithIntl } from '@/test/render';
import { FormField } from './FormField';
import { Input } from './Input';

describe('FormField', () => {
  it('links label, hint and input', () => {
    renderWithIntl(
      <FormField label="Plate" hint="As on the truck">
        <Input />
      </FormField>,
    );
    const input = screen.getByLabelText('Plate');
    expect(input).toHaveAccessibleDescription('As on the truck');
    expect(input).not.toHaveAttribute('aria-invalid');
  });

  it('translates a full-key error and marks the control invalid', () => {
    renderWithIntl(
      <FormField label="Plate" required error="ui.validation.required">
        <Input />
      </FormField>,
    );
    const input = screen.getByLabelText(/Plate/);
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toBeRequired();
    expect(screen.getByRole('alert')).toHaveTextContent('This field is required');
    expect(input).toHaveAccessibleDescription('This field is required');
  });

  it('looks a bare code up under errors and passes params', () => {
    renderWithIntl(
      <FormField label="A" error="conflict">
        <Input />
      </FormField>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(/changed by someone else/);
  });

  it('falls back to a generic message for an unknown code', () => {
    renderWithIntl(
      <FormField label="A" error="nope_unknown">
        <Input />
      </FormField>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(/not valid/);
  });

  it('interpolates ICU params', () => {
    renderWithIntl(
      <FormField label="A" error="ui.validation.too_many_decimals" errorParams={{ max: 3 }}>
        <Input />
      </FormField>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('maximum 3');
  });
});
