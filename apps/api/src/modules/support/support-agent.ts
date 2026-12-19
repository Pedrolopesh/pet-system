import { Inject, Injectable } from '@nestjs/common';

import { ENV, type Env } from '../../config/env.js';

/** O que o agente pode usar para responder: só o dado cadastrado da própria loja. */
export type SupportAgentInput = {
  shopName: string;
  /** Dados cadastrados da creche (serviços com preço e lugares de transporte), lidos na hora. */
  facts: string[];
  message: string;
};

/**
 * Adaptador do provedor de modelo do atendimento (PET-14). Devolve a resposta em texto ou `null`
 * quando não responde com certeza (tema fora do cadastro, dúvida de vaga, problema, sugestão) ou
 * quando o provedor falha: nesses casos o tutor recebe o acuse fixo e a mensagem vai para a fila.
 * A chave fica só no ambiente (OpenBao), nunca no código nem no repositório.
 */
export abstract class SupportAgent {
  abstract reply(input: SupportAgentInput): Promise<string | null>;
}

/** Chave do provedor configurada? Sem URL e chave juntas o agente é pulado (acuse e fila). */
export const agentConfigured = (env: Pick<Env, 'SUPPORT_AGENT_API_URL' | 'SUPPORT_AGENT_API_KEY'>): boolean =>
  Boolean(env.SUPPORT_AGENT_API_URL && env.SUPPORT_AGENT_API_KEY);

/**
 * Adaptador genérico: POST JSON com o prompt e espera `{ answer: string | null }`. Qualquer falha
 * (rede, status, formato) vira `null` — o card nunca trava por causa do provedor.
 */
@Injectable()
export class HttpSupportAgent extends SupportAgent {
  private static readonly TIMEOUT_MS = 15_000;

  constructor(@Inject(ENV) private readonly env: Env) {
    super();
  }

  async reply(input: SupportAgentInput): Promise<string | null> {
    const { SUPPORT_AGENT_API_URL: url, SUPPORT_AGENT_API_KEY: key } = this.env;
    if (!url || !key) return null;
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify({
          model: this.env.SUPPORT_AGENT_MODEL,
          messages: [
            {
              role: 'system',
              content:
                `Você é o atendente virtual da creche ${input.shopName}. Responda em português,` +
                ' em uma ou duas frases, usando APENAS os dados cadastrados abaixo.' +
                ' Vaga em tempo real, desconto, regra não cadastrada, problema e sugestão não são' +
                ' sua: devolva {"answer": null} para esses casos.' +
                `\n\nDados cadastrados:\n${input.facts.join('\n') || '(nenhum dado cadastrado)'}`,
            },
            { role: 'user', content: input.message },
          ],
        }),
        signal: AbortSignal.timeout(HttpSupportAgent.TIMEOUT_MS),
      });
      if (!res.ok) return null;
      const body = (await res.json()) as { answer?: unknown };
      return typeof body.answer === 'string' && body.answer.trim() ? body.answer.trim() : null;
    } catch {
      return null;
    }
  }
}