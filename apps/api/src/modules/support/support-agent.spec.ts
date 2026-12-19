import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Env } from '../../config/env.js';
import { agentConfigured, HttpSupportAgent, type SupportAgentInput } from './support-agent.js';

const env = (over: Partial<Env> = {}): Env =>
  ({
    SUPPORT_AGENT_API_URL: 'https://modelo.exemplo.com/v1/chat',
    SUPPORT_AGENT_API_KEY: 'chave-falsa', // scan-allow: fake
    ...over,
  }) as Env;

const input: SupportAgentInput = {
  shopName: 'Creche Sol',
  facts: ['Diária de Creche: R$ 75,00 (diária, linha creche)'],
  message: 'quanto custa a diária?',
};

describe('agente de atendimento (PET-14)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('sem URL ou sem chave o adaptador não liga', () => {
    expect(agentConfigured(env())).toBe(true);
    expect(agentConfigured(env({ SUPPORT_AGENT_API_URL: undefined }))).toBe(false);
    expect(agentConfigured(env({ SUPPORT_AGENT_API_KEY: undefined }))).toBe(false);
  });

  it('manda o prompt com os dados cadastrados e devolve a resposta', async () => {
    let sentUrl = '';
    let sentBody = '';
    const fetchMock = vi.fn((url: string | URL, init?: RequestInit) => {
      sentUrl = String(url);
      sentBody = typeof init?.body === 'string' ? init.body : '';
      return Promise.resolve(
        new Response(JSON.stringify({ answer: 'A diária sai por R$ 75,00.' }), { status: 200 }),
      );
    });
    vi.stubGlobal('fetch', fetchMock);
    const answer = await new HttpSupportAgent(env()).reply(input);
    expect(answer).toBe('A diária sai por R$ 75,00.');
    expect(sentUrl).toBe('https://modelo.exemplo.com/v1/chat');
    const body = JSON.parse(sentBody) as {
      messages: { role: string; content: string }[];
    };
    expect(body.messages[0]!.content).toContain('Diária de Creche: R$ 75,00');
    expect(body.messages[1]!.content).toBe('quanto custa a diária?');
  });

  it('resposta null do provedor (fora do cadastro) vira null', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(JSON.stringify({ answer: null }), { status: 200 }))),
    );
    expect(await new HttpSupportAgent(env()).reply(input)).toBeNull();
  });

  it('falha de rede ou status ruim vira null: o card nunca trava', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new Error('rede caiu'))),
    );
    expect(await new HttpSupportAgent(env()).reply(input)).toBeNull();
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response('erro', { status: 500 }))),
    );
    expect(await new HttpSupportAgent(env()).reply(input)).toBeNull();
  });

  it('sem chave configurada não faz chamada nenhuma', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const agent = new HttpSupportAgent(env({ SUPPORT_AGENT_API_KEY: undefined }));
    expect(await agent.reply(input)).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});