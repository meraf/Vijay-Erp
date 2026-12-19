import type { ErrorText } from './use-api-error';

/** Form-level error box. `role=alert` makes screen readers announce it. */
export function FormAlert({ error }: { error: ErrorText | null }) {
  if (!error) return null;
  return (
    <div role="alert" className="rounded-md border border-danger bg-danger-soft px-3 py-2 text-sm font-medium text-danger">
      <p>{error.message}</p>
      {error.detail ? <p className="mt-1 font-normal">{error.detail}</p> : null}
    </div>
  );
}
