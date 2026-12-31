import { z } from 'zod';

import { requiredText } from './common.js';
import type { TransportRoute } from './transport.js';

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
  /** Só dígitos; volta apenas para o dono, para montar o link do WhatsApp. */
  phone: string;
  code: string;
  expiresAt: string;
  expiresInSeconds: number;
};

/** Sessão do motorista: token próprio, de 7 dias, que abre só a rota do dia. */
export type DriverSession = { token: string; expiresIn: number; name: string };

/** Linha do motorista na Equipe: "ativo" depois do primeiro acesso, "convite_enviado" antes. */
export type DriverListItem = {
  id: string;
  name: string;
  phoneMasked: string;
  state: 'ativo' | 'convite_enviado';
};

/** Rota do dia do motorista (PET-196): ida e volta de hoje, com a previsão refeita a cada marcação. */
export type DriverRouteToday = {
  day: string;
  driverName: string;
  goEarly: boolean;
  ida: TransportRoute;
  volta: TransportRoute;
};

export const maskPhone =(phone: string): string =>
  `${'*'.repeat(Math.max(0, phone.length - 4))}${phone.slice(-4)}`;
