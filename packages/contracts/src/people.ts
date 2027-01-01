import { z } from 'zod';

import { optionalText, requiredText } from './common.js';

export const SPECIES = ['cao', 'gato', 'outro'] as const;
export const ROLES = ['gerente', 'atendente', 'banho', 'veterinario', 'cuidador', 'motorista'] as const;

/**
 * Tipo de negócio a que a função pertence (PET-212). Gerente, atendente e motorista valem para
 * todos os tipos (null). O profissional não tem campo próprio: o vínculo vem sempre da função.
 */
export const ROLE_BUSINESS_TYPE: Record<(typeof ROLES)[number], 'petshop' | 'creche' | 'banho' | 'clinica' | null> = {
  gerente: null,
  atendente: null,
  motorista: null,
  banho: 'banho',
  veterinario: 'clinica',
  cuidador: 'creche',
};

/** A função aparece na agenda e no ranking quando o tipo dela está ligado na loja (ou vale para todos). */
export function roleInBusinessTypes(
  role: (typeof ROLES)[number],
  businessTypes: readonly string[] | undefined,
): boolean {
  const type = ROLE_BUSINESS_TYPE[role];
  return !type || !businessTypes || businessTypes.includes(type);
}

/** Telefone brasileiro: só dígitos, 10 ou 11 (com DDD). Vazio é permitido. */
const phone = z
  .string()
  .trim()
  .transform((v) => v.replace(/\D/g, ''))
  .refine((v) => v === '' || /^\d{10,11}$/.test(v), 'telefone com DDD, 10 ou 11 dígitos')
  .default('');

const optionalEmail = z
  .string()
  .trim()
  .toLowerCase()
  .refine((v) => v === '' || z.email().safeParse(v).success, 'e-mail inválido')
  .default('');

/** Query de GET /clients e GET /employees: busca por nome. */
export const searchSchema = z.object({ q: z.string().trim().max(80).optional() });

/** Query de DELETE /clients/:id: `confirm=true` apaga o cliente com atendimentos no futuro. */
export const clientRemoveQuerySchema = z.object({ confirm: z.string().optional() });

export const petInputSchema = z.object({
  id: z.uuid().optional(),
  name: requiredText(40),
  species: z.enum(SPECIES),
  breed: optionalText(40),
  /** Endereço de busca deste pet (PET-193); vazio usa o endereço do tutor. */
  pickupAddress: optionalText(200),
});

export const clientInputSchema = z.object({
  name: requiredText(80),
  phone,
  email: optionalEmail,
  notes: optionalText(500),
  /** Endereço de busca do tutor (PET-193): texto livre, usado quando o pet não tem o próprio. */
  pickupAddress: optionalText(200),
  pets: z.array(petInputSchema).max(20).default([]),
});
export type ClientInput = z.input<typeof clientInputSchema>;

export const employeeInputSchema = z.object({
  name: requiredText(80),
  role: z.enum(ROLES),
  active: z.boolean().default(true),
});
export type EmployeeInput = z.input<typeof employeeInputSchema>;

/** Foto do pet (PET-35): formatos aceitos, tamanho máximo do envio e lado maior depois de reduzida. */
export const PET_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const PET_PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const PET_PHOTO_MAX_SIDE = 800;
/** Validade do link assinado da foto, em segundos (no máximo 1 hora). */
export const PET_PHOTO_URL_TTL_SECONDS = 3600;

export type Pet = {
  id: string;
  name: string;
  species: (typeof SPECIES)[number];
  breed: string;
  /** Endereço de busca do pet; null quando usa o endereço do tutor. */
  pickupAddress: string | null;
  /** Link assinado e temporário da foto; null quando o pet não tem foto. */
  photoUrl: string | null;
};

/** Saldo de pacote ou mensal do pet; null se não tem nenhum. */
export type PetBalanceSummary = { available: number } | null;

export type Client = {
  id: string;
  name: string;
  phone: string;
  email: string;
  notes: string;
  /** Endereço de busca do tutor (PET-191). */
  pickupAddress: string;
  pets: Pet[];
  createdAt: string;
  /** Soma dos saldos dos pets do tutor (compras válidas). */
  balance: number;
};

export type ClientDetail = Client & {
  stats: { purchases: number; spent: number; lastPurchaseAt: string | null };
};

/** Quantas conversas de atendimento (PET-14) a conta tem: a confirmação de exclusão mostra a contagem. */
export type ClientSupportCount = { conversations: number };

export type Employee = {
  id: string;
  name: string;
  role: (typeof ROLES)[number];
  active: boolean;
  salesThisMonth: number;
  revenueThisMonth: number;
};
