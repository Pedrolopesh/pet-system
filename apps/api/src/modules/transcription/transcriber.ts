import { readFile } from 'node:fs/promises';

import { Inject, Injectable } from '@nestjs/common';

import { ENV, type Env } from '../../config/env.js';

/**
 * Camada isolada de transcrição (PET-234): o único ponto do sistema que fala com o serviço externo.
 * Trocar de serviço é trocar a classe registrada em TranscriptionModule; telas, rotas e banco não mudam.
 * O erro que sai daqui nunca leva a chave nem o conteúdo do áudio.
 */
export abstract class Transcriber {
  /** false quando não há chave no servidor: nada é enviado e o recurso fica indisponível. */
  abstract readonly ready: boolean;
  /** Devolve o texto do áudio que está em disco. Lança erro se o serviço falhar. */
  abstract transcribe(filePath: string, contentType: string): Promise<string>;
}

const ENDPOINT = 'https://api.openai.com/v1/audio/transcriptions';
const MODEL = 'whisper-1';
const TIMEOUT_MS = 30_000;

const FILE_EXT: Record<string, string> = {
  'audio/webm': 'webm',
  'audio/mp4': 'm4a',
  'audio/mpeg': 'mp3',
  'audio/ogg': 'ogg',
  'audio/wav': 'wav',
};

/** Whisper da OpenAI (API paga por minuto). A chave vem de TRANSCRIPTION_API_KEY. */
@Injectable()
export class WhisperTranscriber extends Transcriber {
  private readonly key: string | undefined;
  /** Tempo máximo de cada chamada; os testes usam um valor curto. */
  timeoutMs = TIMEOUT_MS;

  constructor(@Inject(ENV) env: Env) {
    super();
    this.key = env.TRANSCRIPTION_API_KEY;
  }

  get ready(): boolean {
    return Boolean(this.key);
  }

  async transcribe(filePath: string, contentType: string): Promise<string> {
    if (!this.key) throw new Error('Transcrição sem chave configurada');
    const form = new FormData();
    const bytes = await readFile(filePath);
    form.append('file', new Blob([bytes], { type: contentType }), `audio.${FILE_EXT[contentType] ?? 'webm'}`);
    form.append('model', MODEL);
    form.append('language', 'pt');
    form.append('response_format', 'json');
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.key}` },
      body: form,
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (!res.ok) throw new Error(`Serviço de transcrição respondeu ${res.status}`);
    const body = (await res.json()) as { text?: unknown };
    if (typeof body.text !== 'string') throw new Error('Resposta do serviço de transcrição sem texto');
    return body.text.trim();
  }
}
