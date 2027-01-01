import { PET_PHOTO_URL_TTL_SECONDS } from '@petsystem/contracts';

import { PrivateStorage } from '../src/modules/pet-photo/private-storage.js';

export const FAKE_PRIVATE_URL = 'https://privado.exemplo.com';

/**
 * Bucket privado em memória no lugar do R2. Só serve por link assinado: a URL leva a validade e,
 * sem ela, o acesso é negado (como no bucket de verdade). Simula R2 fora do ar.
 */
export class FakePrivateStorage extends PrivateStorage {
  readonly files = new Map<string, { body: Buffer; contentType: string }>();
  ready = true;
  failPut = false;
  /** Enquanto ligado, toda exclusão falha (R2 fora do ar). */
  failRemove = false;
  /** Validade pedida em cada link assinado, em segundos (para conferir o teto de 1 h). */
  readonly ttls: number[] = [];

  put(key: string, body: Buffer, contentType: string): Promise<void> {
    if (this.failPut) return Promise.reject(new Error('R2 fora do ar'));
    this.files.set(key, { body, contentType });
    return Promise.resolve();
  }

  remove(key: string): Promise<void> {
    if (this.failRemove) return Promise.reject(new Error('R2 fora do ar'));
    this.files.delete(key);
    return Promise.resolve();
  }

  signedUrl(key: string, ttlSeconds: number = PET_PHOTO_URL_TTL_SECONDS): Promise<string> {
    this.ttls.push(ttlSeconds);
    return Promise.resolve(
      `${FAKE_PRIVATE_URL}/${key}?X-Amz-Expires=${ttlSeconds}&X-Amz-Signature=fake`,
    );
  }

  keyOfUrl(url: string): string {
    return new URL(url).pathname.slice(1);
  }

  /** O que o bucket serve para uma URL: sem assinatura é negado (null), e sem objeto também. */
  serve(url: string): { body: Buffer; contentType: string } | null {
    const parsed = new URL(url);
    if (!parsed.searchParams.get('X-Amz-Signature')) return null;
    return this.files.get(parsed.pathname.slice(1)) ?? null;
  }

  list(prefix: string): string[] {
    return [...this.files.keys()].filter((key) => key.startsWith(prefix)).sort();
  }

  reset(): void {
    this.files.clear();
    this.ready = true;
    this.failPut = false;
    this.failRemove = false;
    this.ttls.length = 0;
  }
}
