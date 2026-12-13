import { BrandStorage } from '../src/modules/brand/brand-storage.js';

export const FAKE_PUBLIC_URL = 'https://imagens.exemplo.com';

/** Bucket em memória no lugar do R2. Dá para simular o R2 fora do ar ou falha na exclusão. */
export class FakeBrandStorage extends BrandStorage {
  readonly files = new Map<string, { body: Buffer; contentType: string }>();
  ready = true;
  failPut = false;
  failRemove = false;

  put(key: string, body: Buffer, contentType: string): Promise<void> {
    if (this.failPut) return Promise.reject(new Error('R2 fora do ar'));
    this.files.set(key, { body, contentType });
    return Promise.resolve();
  }

  remove(key: string): Promise<void> {
    if (this.failRemove) return Promise.reject(new Error('falha ao apagar'));
    this.files.delete(key);
    return Promise.resolve();
  }

  publicUrl(key: string): string {
    return `${FAKE_PUBLIC_URL}/${key}`;
  }

  keyOf(url: string): string | null {
    return url.startsWith(`${FAKE_PUBLIC_URL}/`) ? url.slice(FAKE_PUBLIC_URL.length + 1) : null;
  }

  /** Arquivos guardados numa pasta (ex.: shops/{id}/brand/). */
  list(prefix: string): string[] {
    return [...this.files.keys()].filter((key) => key.startsWith(prefix)).sort();
  }

  reset(): void {
    this.files.clear();
    this.ready = true;
    this.failPut = false;
    this.failRemove = false;
  }
}
