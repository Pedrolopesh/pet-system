import { Inject, Injectable } from '@nestjs/common';

import { ENV, type Env } from '../../config/env.js';

export type ProviderTurn = { role: 'user' | 'assistant'; content: string };

export type ProviderInput = { system: string; messages: ProviderTurn[] };

/**
 * Provedor de modelo do agente do portal (PET-36). Devolve o texto da resposta ou LANÇA erro quando
 * o provedor falha: o serviço transforma o erro em mensagem amigável e não grava nada no histórico.
 */
export abstract class AssistantProvider {
  abstract reply(input: ProviderInput): Promise<string>;

  /** Há como responder nesta instalação? */
  ready(): boolean {
    return true;
  }
}

/** Anthropic (Claude) pela API de mensagens. A chave fica só no ambiente do servidor. */
@Injectable()
export class AnthropicAssistantProvider extends AssistantProvider {
  static readonly TIMEOUT_MS = 20_000;

  constructor(@Inject(ENV) private readonly env: Env) {
    super();
  }

  override ready(): boolean {
    return Boolean(this.env.ANTHROPIC_API_KEY);
  }

  async reply(input: ProviderInput): Promise<string> {
    const key = this.env.ANTHROPIC_API_KEY;
    if (!key) throw new Error('ANTHROPIC_API_KEY ausente');
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': key,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: this.env.ANTHROPIC_MODEL,
        max_tokens: 600,
        system: input.system,
        messages: input.messages,
      }),
      signal: AbortSignal.timeout(AnthropicAssistantProvider.TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`provedor respondeu ${res.status}`);
    const body = (await res.json()) as { content?: { type?: string; text?: string }[] };
    const text = (body.content ?? [])
      .filter((part) => part.type === 'text' && typeof part.text === 'string')
      .map((part) => part.text)
      .join('')
      .trim();
    if (!text) throw new Error('resposta vazia do provedor');
    return text;
  }
}
