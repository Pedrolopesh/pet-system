import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { InstagramClient, type InstagramItem } from '../src/modules/instagram/instagram.service.js';

const DOWNLOAD_DIR = join(tmpdir(), 'petsystem-instagram-test');

/**
 * Cliente da Meta dos testes (PET-13): nada sai para fora. Os itens vêm prontos, com a mídia
 * escrita em disco como quando a Meta baixaria. Simula a busca do PET-18 e a falha de token.
 */
export class FakeInstagramClient extends InstagramClient {
  approved = true;
  /** Quantas vezes o job chamou a Meta (uma por loja que está na hora de buscar). */
  calls = 0;
  /** Quando definido, a próxima busca falha com este erro (token expirado etc.). */
  failWith: Error | null = null;
  private items: InstagramItem[] = [];

  set(approved: boolean): void {
    this.approved = approved;
  }

  setItems(items: InstagramItem[]): void {
    this.items = items;
  }

  reset(): void {
    this.calls = 0;
    this.failWith = null;
    this.items = [];
    this.approved = true;
  }

  async fetch(): Promise<InstagramItem[]> {
    this.calls++;
    if (this.failWith) throw this.failWith;
    return Promise.resolve(this.items);
  }
}

/** Grava um arquivo "baixado" da Meta em disco e devolve o que o cliente entrega ao serviço. */
export async function downloaded(body: Buffer): Promise<{ path: string; size: number }> {
  await mkdir(DOWNLOAD_DIR, { recursive: true });
  const path = join(DOWNLOAD_DIR, `${randomUUID()}.jpg`);
  await writeFile(path, body, { flag: 'wx', mode: 0o600 });
  return { path, size: body.length };
}