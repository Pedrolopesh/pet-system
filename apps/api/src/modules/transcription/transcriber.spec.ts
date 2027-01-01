import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import type { Env } from '../../config/env.js';
import { WhisperTranscriber } from './transcriber.js';

const KEY = ['chave', 'falsa', 'de', 'teste', '123'].join('_');
const make = (key: string | null = KEY) => new WhisperTranscriber({ TRANSCRIPTION_API_KEY: key ?? undefined } as Env);

let dir: string;
let file: string;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'transcriber-'));
  file = join(dir, 'a.webm');
  await writeFile(file, Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3]));
});
afterAll(async () => rm(dir, { recursive: true, force: true }));
afterEach(() => vi.unstubAllGlobals());

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

/** O erro de qualquer falha nunca pode carregar a chave. */
async function failure(t: WhisperTranscriber): Promise<string> {
  try {
    await t.transcribe(file, 'audio/webm');
  } catch (e) {
    return `${(e as Error).name} ${(e as Error).message} ${String((e as Error).stack)}`;
  }
  throw new Error('deveria ter falhado');
}

describe('WhisperTranscriber (PET-234)', () => {
  it('sem chave não está pronto e não chama o serviço', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const t = make(null);
    expect(t.ready).toBe(false);
    await expect(t.transcribe(file, 'audio/webm')).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(make().ready).toBe(true);
  });

  it('200 com texto: devolve o texto limpo e manda a chave só no cabeçalho', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(reply(200, { text: '  A Mel brincou.  ' })));
    vi.stubGlobal('fetch', fetchMock);
    await expect(make().transcribe(file, 'audio/webm')).resolves.toBe('A Mel brincou.');
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.openai.com/v1/audio/transcriptions');
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${KEY}`);
    const form = init.body as FormData;
    expect(form.get('language')).toBe('pt');
    expect(JSON.stringify([...form.keys()])).not.toContain(KEY);
  });

  it('resposta 500 vira erro sem a chave', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(reply(500, { error: { message: `chave ${KEY} inválida` } })));
    const msg = await failure(make());
    expect(msg).toContain('500');
    expect(msg).not.toContain(KEY);
  });

  it('corpo sem "text" vira erro sem a chave', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(reply(200, { outro: 1 })));
    const msg = await failure(make());
    expect(msg).toContain('sem texto');
    expect(msg).not.toContain(KEY);
  });

  it('serviço que demora além do limite é cortado', async () => {
    // O fetch falso só termina quando o sinal de tempo dispara, como o de verdade.
    vi.stubGlobal(
      'fetch',
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new Error('tempo esgotado')));
        }),
    );
    const t = make();
    t.timeoutMs = 50;
    const started = Date.now();
    const msg = await failure(t);
    expect(Date.now() - started).toBeLessThan(5000);
    expect(msg).not.toContain(KEY);
  });
});
