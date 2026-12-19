import { z } from 'zod';

/** Shared by the forms and the routes. Messages are keys under `auth.validation.*`, translated by the form. */
const req = 'auth.validation.required';
export const usernameSchema = z.string().trim().min(3, 'auth.validation.username_short').max(64, 'auth.validation.username_long').regex(/^[A-Za-z0-9._-]+$/, 'auth.validation.username_chars');
export const localeSchema = z.enum(['en', 'hi', 'am', 'om']);

export const loginSchema = z.object({
  username: z.string().trim().min(1, req).max(64, 'auth.validation.username_long'),
  password: z.string().min(1, req).max(200),
  /** Page the person wanted before being sent to sign in; checked again on the server. */
  next: z.string().max(500).optional(),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const changePasswordSchema = z.object({
  current: z.string().min(1, req).max(200),
  next: z.string().min(1, req).max(200),
});
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const setupSchema = z.object({
  fullName: z.string().trim().min(2, req).max(120),
  username: usernameSchema,
  password: z.string().min(1, req).max(200),
  locale: localeSchema.default('en'),
  setupToken: z.string().trim().max(200).optional(),
});
export type SetupInput = z.infer<typeof setupSchema>;
