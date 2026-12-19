/** Every master data rule failure. `code` is translated as `masterdata.errors.<code>`; `apiRoute` maps it to the envelope. */
export class MasterdataError extends Error {
  constructor(public readonly code: string, public readonly params: Record<string, unknown> = {}, public readonly status = 422) {
    super(code);
    this.name = 'MasterdataError';
  }
}
