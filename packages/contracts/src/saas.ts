import { z } from 'zod';

import type { ShopBrand } from './brand.js';
import { type MenuOverrides, menuOverridesSchema } from './menu.js';
import type { TransportOrderRole } from './transport.js';

export const BUSINESS_TYPES = ['creche', 'hotel', 'petshop', 'banho', 'clinica'] as const;
export const businessTypeSchema = z.enum(BUSINESS_TYPES);
export type BusinessType = z.infer<typeof businessTypeSchema>;

/** Serviços que a loja presta, pelo tipo de negócio. Card, filtro e opção de um serviço desligado não aparecem. */
export const servicosDaLoja = (types: readonly string[] | undefined) => ({
  creche: !!types?.includes('creche'),
  hotel: !!types?.includes('hotel'),
  banho: !!types?.includes('banho'),
});

/** Visual e rotina de creche (quadro do dia, reservas): vale para creche ou hotel. */
export const temDaycare = (types: readonly string[] | undefined): boolean =>
  !!types?.some((t) => t === 'creche' || t === 'hotel');

export const PLANS = ['teste', 'basico', 'pro'] as const;
export type Plan = (typeof PLANS)[number];

export const USER_ROLES = ['dono', 'gerente', 'atendente'] as const;
export const userRoleSchema = z.enum(USER_ROLES);
export type UserRole = z.infer<typeof userRoleSchema>;

/** Dias de teste grátis de uma loja nova. */
export const TRIAL_DAYS = 14;

/**
 * Limites de cada plano. `null` = ilimitado. O teste tem tudo do Pro.
 * A cobrança ainda não está ligada: trocar de plano é só uma escolha na tela.
 */
export const PLAN_LIMITS: Record<
  Plan,
  { users: number | null; professionals: number | null; reports: boolean; marketing: boolean }
> = {
  teste: { users: null, professionals: null, reports: true, marketing: true },
  basico: { users: 2, professionals: 3, reports: false, marketing: true },
  pro: { users: null, professionals: null, reports: true, marketing: true },
};

export const PLAN_INFO: Record<
  Exclude<Plan, 'teste'>,
  { name: string; price: number; highlights: string[] }
> = {
  basico: {
    name: 'Básico',
    price: 7900,
    highlights: [
      'Caixa, estoque e clientes com pets',
      'Agenda com até 3 profissionais',
      'Até 2 usuários',
    ],
  },
  pro: {
    name: 'Pro',
    price: 14900,
    highlights: [
      'Tudo do Básico',
      'Profissionais e usuários ilimitados',
      'Relatórios completos e exportação',
    ],
  },
};

/** O que cada papel pode fazer. O dono pode tudo. */
export const PERMISSIONS = {
  /** Convidar e remover pessoas, trocar plano e dados da loja. */
  manageAccount: ['dono'],
  /** Cadastrar produtos, preços, equipe e ver relatórios. */
  manageShop: ['dono', 'gerente'],
  /** Encaixar atendimento acima do limite de vagas ou de transporte (com confirmação do aviso). */
  overbook: ['dono', 'gerente'],
  /** Trocar logo, capa e cor da loja. A liberação por pessoa vem no card de Permissões. */
  editBrand: ['dono'],
  /**
   * Montar, editar, publicar, agendar e marcar como publicado. Atendente só monta e exporta:
   * essas duas ficam sem permissão (qualquer pessoa logada da loja).
   */
  publishMarketing: ['dono', 'gerente'],
  /** Conectar e desconectar a conta do Instagram da creche. Liberação por pessoa vem no PET-22. */
  connectInstagram: ['dono'],
  /** Ligar e desligar a transcrição dos áudios do diário (PET-234): envia áudio a um serviço externo. */
  manageTranscription: ['dono'],
  /** Ligar e desligar os momentos e o áudio do diário (PET-236). */
  manageDiaryConfig: ['dono', 'gerente'],
} as const satisfies Record<string, readonly UserRole[]>;

export const can = (role: UserRole, action: keyof typeof PERMISSIONS): boolean =>
  (PERMISSIONS[action] as readonly UserRole[]).includes(role);

/**
 * Ações que o dono pode liberar para uma pessoa específica (além do papel). Na V1 só a marca.
 * Somar um item novo é só incluir a chave aqui e conferir na rota; a tabela guarda texto.
 */
export const GRANTABLE_PERMISSIONS = ['editBrand'] as const;
export const grantablePermissionSchema = z.enum(GRANTABLE_PERMISSIONS);
export type GrantablePermission = z.infer<typeof grantablePermissionSchema>;

export const isGrantable = (action: string): action is GrantablePermission =>
  (GRANTABLE_PERMISSIONS as readonly string[]).includes(action);

/** Liberação de um item para uma pessoa (POST /account/permissions). */
export const permissionGrantCreateSchema = z.object({
  userId: z.uuid(),
  permission: grantablePermissionSchema,
});
export type PermissionGrantCreate = z.infer<typeof permissionGrantCreateSchema>;

/** Liberação gravada (GET e POST /account/permissions). */
export type PermissionGrant = {
  id: string;
  userId: string;
  userName: string;
  permission: GrantablePermission;
  createdAt: string;
};

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'horário HH:MM');

export const shopSettingsSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    businessTypes: z.array(businessTypeSchema).min(1).max(5),
    opensAt: time,
    closesAt: time,
    menuOverrides: menuOverridesSchema,
  })
  .partial()
  .refine((s) => !s.opensAt || !s.closesAt || s.opensAt < s.closesAt, {
    path: ['closesAt'],
    message: 'o fechamento precisa ser depois da abertura',
  });
export type ShopSettings = z.infer<typeof shopSettingsSchema>;

export const planChangeSchema = z.object({ plan: z.enum(['basico', 'pro']) });

export const inviteCreateSchema = z.object({ role: z.enum(['gerente', 'atendente']) });

/** Troca de papel de um membro (PATCH /account/members/:id): mesmos papéis do convite. */
export const memberRoleSchema = z.object({ role: z.enum(['gerente', 'atendente']) });
export const inviteAcceptSchema = z.object({
  token: z.string().min(20).max(100),
  name: z.string().trim().min(1).max(80),
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  password: z.string().min(8, 'mínimo de 8 caracteres').max(128),
});
export type InviteAccept = z.infer<typeof inviteAcceptSchema>;

export type Shop = {
  id: string;
  name: string;
  isDemo: boolean;
  businessTypes: BusinessType[];
  plan: Plan;
  trialEndsAt: string | null;
  opensAt: string;
  closesAt: string;
  slug: string | null;
  bookingEnabled: boolean;
  bookingNoticeHours: number;
  cancelNoticeHours: number;
  bookingWindowDays: number;
  /** PET-192: configuração do transporte por loja (janelas, ritmo, aviso e quem muda a ordem). */
  transportPickupStart: string;
  transportPickupEnd: string;
  transportReturnStart: string;
  transportReturnEnd: string;
  transportMinutesPerStop: number;
  transportWarnStops: number;
  transportLateMinutes: number;
  transportOrderRoles: TransportOrderRole[];
  transportEmailWithoutPush: boolean;
  transportGoEarly: boolean;
  /** PET-143: áreas do menu que o dono ligou ou desligou; o resto segue o tipo de negócio. */
  menuOverrides?: MenuOverrides;
} & ShopBrand;

export type Member = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  lastLoginAt: string | null;
};
export type InviteLink = { id: string; role: UserRole; token: string; expiresAt: string };
export type PendingInvite = { id: string; role: UserRole; expiresAt: string };
export type Account = {
  shop: Shop;
  members: Member[];
  invites: PendingInvite[];
  usage: { users: number; professionals: number };
};
