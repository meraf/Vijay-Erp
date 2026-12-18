/** Shared class strings so every input looks and sizes the same (min height from the density token, >= 44 px). */
export const controlBase =
  'w-full min-h-control rounded-md border bg-card px-3 text-base text-foreground shadow-sm transition-colors ' +
  'placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-60 disabled:bg-muted ' +
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background';

export const controlBorder = (invalid: boolean) =>
  invalid ? 'border-danger' : 'border-input hover:border-border-strong';
