import { z } from 'zod';

import { requiredText } from './common.js';
import { BUSINESS_TYPES, type Shop, type UserRole } from './saas.js';

const email = z.string().trim().toLowerCase().pipe(z.email().max(254));
/** Senha: 8 a 128 caracteres (o limite superior evita hash caro de propósito). */
const password = z.string().min(8, 'mínimo de 8 caracteres').max(128);

export const signupSchema = z.object({
  shopName: requiredText(80),
  name: requiredText(80),
  email,
  password,
  /** Tipos de negócio: definem os serviços de exemplo e o que aparece primeiro no menu. */
  businessTypes: z.array(z.enum(BUSINESS_TYPES)).min(1).max(3).default(['petshop']),
  /** Preenche a loja nova com produtos, clientes e vendas de exemplo. */
  withSampleData: z.boolean().default(true),
});
export type SignupInput = z.input<typeof signupSchema>;

export const loginSchema = z.object({ email, password: z.string().min(1).max(128) });
export type LoginInput = z.infer<typeof loginSchema>;

/** Login sem senha: pede o código por e-mail e depois confirma com ele. */
export const staffCodeRequestSchema = z.object({ email });
export const staffCodeVerifySchema = z.object({
  email,
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'o código tem 6 dígitos'),
});

export const refreshSchema = z.object({ refreshToken: z.string().min(10).max(200) });

export type AuthTokens = { accessToken: string; refreshToken: string; expiresIn: number };

export type Me = {
  user: { id: string; name: string; email: string; role: UserRole };
  shop: Shop;
};

export type AuthResponse = AuthTokens & Me;

/** Prévia de um convite (GET /auth/invites/:token): a loja e o papel que o convidado terá. */
export type InvitePreview = { shopName: string; role: string };
