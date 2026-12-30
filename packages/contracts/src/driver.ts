import { z } from 'zod';

import { requiredText } from './common.js';

/** Telefone com DDD: o que vier com máscara perde tudo que não é dígito; ficam 10 ou 11 dígitos. */
const phone = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s()+-]/g, ''))
  .pipe(z.string().regex(/^\d{10,11}$/, 'telefone com DDD, 10 ou 11 dígitos'));

/** O dono convida o motorista: nome e telefone (POST /account/drivers). */
export const driverInviteSchema = z.object({ name: requiredText(80), phone });
export type DriverInviteInput = z.infer<typeof driverInviteSchema>;

/** Entrada do motorista: telefone e o código de 6 dígitos (POST /public/shops/:slug/driver/verify). */
export const driverVerifySchema = z.object({
  phone,
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'o código tem 6 dígitos'),
});

/** Código gerado para o motorista. O envio é manual (o link do WhatsApp é montado na tela). */
export type DriverInvite = {
  driverId: string;
  name: string;
  /** Só os 4 últimos dígitos aparecem; o resto vira asterisco. */
  phoneMasked: string;
  code: string;
  expiresAt: string;
  expiresInSeconds: number;
};

/** Sessão do motorista: token próprio, de 7 dias, que abre só a rota do dia. */
export type DriverSession = { token: string; expiresIn: number; name: string };

export const maskPhone = (phone: string): string =>
  `${'*'.repeat(Math.max(0, phone.length - 4))}${phone.slice(-4)}`;
