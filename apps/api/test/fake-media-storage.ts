import { readFile } from 'node:fs/promises';

import { MediaStorage } from '../src/modules/diary/media-storage.js';

export const FAKE_MEDIA_URL = 'https://midia.exemplo.com';

/** Bucket de mídia em memória no lugar do R2. Simula R2 fora do ar e falha na exclusão. */
export class FakeMediaStorage extends MediaStorage {
  readonly files = new Map<string, { size: number; contentType: string }>();
  ready = true;
  failPut = false;
  /** Quantas exclusões seguintes falham (para testar a nova tentativa). */
  failRemoveTimes = 0;
  removeCalls = 0;

  async put(key: string, filePath: string, size: number, contentType: string): Promise<void> {
    if (this.failPut) throw new Error('R2 fora do ar');
    const body = await readFile(filePath);
    if (body.length !== size) throw new Error('tamanho diferente do declarado');
    this.files.set(key, { size, contentType });
  }

  remove(key: string): Promise<void> {
    this.removeCalls++;
    if (this.failRemoveTimes > 0) {
      this.failRemoveTimes--;
      return Promise.reject(new Error('falha ao apagar'));
    }
    this.files.delete(key);
    return Promise.resolve();
  }

  publicUrl(key: string): string {
    return `${FAKE_MEDIA_URL}/${key}`;
  }

  keyOfUrl(url: string): string {
    return url.slice(FAKE_MEDIA_URL.length + 1);
  }

  /** O que o bucket serve para uma URL pública: null depois que o objeto sai. */
  serve(url: string): { size: number; contentType: string } | null {
    return this.files.get(this.keyOfUrl(url)) ?? null;
  }

  list(prefix: string): string[] {
    return [...this.files.keys()].filter((key) => key.startsWith(prefix)).sort();
  }

  reset(): void {
    this.files.clear();
    this.ready = true;
    this.failPut = false;
    this.failRemoveTimes = 0;
    this.removeCalls = 0;
  }
}
