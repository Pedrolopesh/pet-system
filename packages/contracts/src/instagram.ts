import { z } from 'zod';

import type { DiaryMedia } from './diary.js';

/**
 * Conexão com o Instagram (PET-13). A creche conecta a conta Business da creche pelo login oficial
 * da Meta (PET-18); o sistema importa stories e posts para uma fila "para marcar" e o tutor vê no
 * diário depois de marcado com o pet dele. Nada aqui carrega o token da conexão: ele fica só no
 * banco da API e nunca sai por nenhuma rota nem aparece no painel.
 */

/** Estados possíveis da conexão. */
export const INSTAGRAM_STATES = ['desconectada', 'aguardando_aprovacao', 'ativa', 'erro'] as const;
export type InstagramState = (typeof INSTAGRAM_STATES)[number];

/** O que a tela da creche mostra em cada estado. */
export const INSTAGRAM_STATE_LABELS: Record<InstagramState, string> = {
  desconectada: 'Desconectada',
  aguardando_aprovacao: 'Aguardando aprovação da Meta',
  ativa: 'Conectada',
  erro: 'A conexão deu erro',
};

/** Intervalo de busca por creche, em minutos: a dona ajusta (30 a 720). O padrão de 120 vem do banco. */
export const INSTAGRAM_MIN_INTERVAL_MINUTES = 30;
export const INSTAGRAM_MAX_INTERVAL_MINUTES = 720;

/** Item na fila "para marcar" mais velho que isso dispara alerta na tela da creche (2h, o ciclo padrão). */
export const INSTAGRAM_ALERT_AFTER_MINUTES = 120;

/** Item na fila "para marcar" (marcados e descartados já saíram da fila). */
export type InstagramQueueItem = {
  id: string;
  kind: 'post' | 'story';
  /** Id do item na Meta. */
  externalId: string;
  permalink: string | null;
  caption: string;
  /** Quando foi publicado na Meta (null quando a Meta não informou). */
  publishedAt: string | null;
  /** Quando entrou na fila. */
  importedAt: string;
  /** A mídia já está no bucket da loja (a URL da Meta expira). */
  media: Omit<DiaryMedia, 'transcript' | 'transcriptState'>[];
  /** Parado na fila há mais de 2 horas: a tela avisa. */
  stale: boolean;
};

/** Conexão como a tela vê (sem o token). */
export type InstagramConnection = {
  state: InstagramState;
  intervalMinutes: number;
  /** true só para o dono fora da demonstração; os demais papéis ficam em modo somente leitura. */
  canEdit: boolean;
};

/** A tela "Instagram" da creche: estado da conexão, a fila e o alerta. */
export type InstagramStatus = InstagramConnection & {
  /** Quando a busca rodou por último (null se nunca rodou nesta loja). */
  lastSyncAt: string | null;
  /** Motivo da última falha da busca, se houve (texto curto, sem token). */
  lastSyncError: string | null;
  queue: InstagramQueueItem[];
};

/** A tela de configurações mostra só a conexão. */
export type InstagramSettings = {
  connection: InstagramConnection;
};

export const instagramConnectInputSchema = z.object({
  /** Código de autorização da Meta (PET-18); opcional enquanto o app está em aprovação. */
  code: z.string().trim().min(1).max(500).optional(),
});
export type InstagramConnectInput = z.infer<typeof instagramConnectInputSchema>;

export const instagramConnectResultSchema = z.object({
  state: z.enum(['aguardando_aprovacao', 'ativa']),
  message: z.string(),
});
export type InstagramConnectResult = z.infer<typeof instagramConnectResultSchema>;

export const instagramSettingsInputSchema = z.object({
  intervalMinutes: z
    .number()
    .int()
    .min(INSTAGRAM_MIN_INTERVAL_MINUTES)
    .max(INSTAGRAM_MAX_INTERVAL_MINUTES),
});
export type InstagramSettingsInput = z.infer<typeof instagramSettingsInputSchema>;

export const instagramMarkSchema = z.object({
  /** Pet da própria creche (a API recusa pet de fora). */
  petId: z.uuid(),
});
export type InstagramMark = z.infer<typeof instagramMarkSchema>;

export type InstagramActionResult = { ok: true };

/** Origem do post do diário: subido pela creche ou importado da fila do Instagram. */
export type DiaryOrigin = 'manual' | 'instagram';