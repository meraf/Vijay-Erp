import { escapeLike } from './shared';

/** `%text%` pattern for ILIKE with the user's own % and _ neutralised. */
export const escapeLikeParam = (value: string) => `%${escapeLike(value)}%`;
