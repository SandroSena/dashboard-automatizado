import { z } from 'zod';

/** Nome exibido na saudação e nas telas do casal ("Bom dia, Laura"). */
export const displayNameSchema = z.string().trim().min(1).max(60);

/** Senha: mínimo 10 caracteres, sem regras de composição (OWASP ASVS). */
export const passwordSchema = z.string().min(10).max(128);

/**
 * Corpo de `POST /api/auth/sign-up/email` (Better Auth). O campo `name` do Better Auth é o
 * `display_name` do usuário. `inviteToken` libera o cadastro de quem não está na allowlist.
 */
export const signUpBodySchema = z.object({
  name: displayNameSchema,
  email: z.email(),
  password: passwordSchema,
  inviteToken: z.string().min(1).optional(),
});
export type SignUpBody = z.infer<typeof signUpBodySchema>;

export const signInBodySchema = z.object({
  email: z.email(),
  password: z.string().min(1),
  rememberMe: z.boolean().optional(),
});
export type SignInBody = z.infer<typeof signInBodySchema>;
