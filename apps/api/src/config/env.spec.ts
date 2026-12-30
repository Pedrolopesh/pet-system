import { describe, expect, it } from 'vitest';

import { loadEnv } from './env.js';

const SHORT = 'curto-demais'; // scan-allow: fake
const base = { DATABASE_URL: 'postgresql://x', JWT_ACCESS_SECRET: 'a'.repeat(32) }; // scan-allow: fake

describe('loadEnv', () => {
  it('aplica os padrões', () => {
    const env = loadEnv(base);
    expect(env.PORT).toBe(3340);
    expect(env.TRUST_PROXY).toBe(false);
    expect(env.SHOP_TIMEZONE).toBe('America/Sao_Paulo');
  });
  it('recusa segredo curto sem vazar o valor', () => {
    expect(() => loadEnv({ ...base, JWT_ACCESS_SECRET: SHORT })).toThrow(/JWT_ACCESS_SECRET/);
    expect(() => loadEnv({ ...base, JWT_ACCESS_SECRET: SHORT })).not.toThrow(/curto-demais/);
  });

  describe('R2', () => {
    const r2 = {
      R2_ENDPOINT: 'https://conta.r2.cloudflarestorage.com',
      R2_BUCKET: 'marcas',
      R2_ACCESS_KEY_ID: 'id-falso', // scan-allow: fake
      R2_SECRET_ACCESS_KEY: 'chave-falsa', // scan-allow: fake
      R2_PUBLIC_URL: 'https://img.exemplo.com/',
    };
    it('é opcional', () => {
      expect(loadEnv(base).R2_BUCKET).toBeUndefined();
    });
    it('com tudo preenchido, tira a barra do fim do endereço público', () => {
      expect(loadEnv({ ...base, ...r2 }).R2_PUBLIC_URL).toBe('https://img.exemplo.com');
    });
    it('recusa metade configurada, citando só os nomes', () => {
      const partial = { ...base, ...r2, R2_SECRET_ACCESS_KEY: '' };
      expect(() => loadEnv(partial)).toThrow(/R2_SECRET_ACCESS_KEY/);
      expect(() => loadEnv(partial)).not.toThrow(/id-falso/);
    });
  });

  describe('R2 de mídia (diário)', () => {
    const account = {
      R2_ENDPOINT: 'https://conta.r2.cloudflarestorage.com',
      R2_BUCKET: 'marcas',
      R2_ACCESS_KEY_ID: 'id-falso', // scan-allow: fake
      R2_SECRET_ACCESS_KEY: 'chave-falsa', // scan-allow: fake
      R2_PUBLIC_URL: 'https://img.exemplo.com',
    };
    const media = { R2_MEDIA_BUCKET: 'diario', R2_MEDIA_PUBLIC_URL: 'https://midia.exemplo.com/' };
    it('é opcional', () => {
      expect(loadEnv(base).R2_MEDIA_BUCKET).toBeUndefined();
    });
    it('reusa a conta do R2 e tira a barra do fim do endereço público', () => {
      const env = loadEnv({ ...base, ...account, ...media });
      expect(env.R2_MEDIA_BUCKET).toBe('diario');
      expect(env.R2_MEDIA_PUBLIC_URL).toBe('https://midia.exemplo.com');
    });
    it('recusa só uma das duas variáveis', () => {
      expect(() => loadEnv({ ...base, ...account, R2_MEDIA_BUCKET: 'diario' })).toThrow(
        /R2_MEDIA_PUBLIC_URL/,
      );
    });
    it('recusa bucket de mídia sem as chaves da conta', () => {
      expect(() => loadEnv({ ...base, ...media })).toThrow(/R2_ENDPOINT/);
    });
  });

  describe('bucket privado de pets (PET-35)', () => {
    const account = {
      R2_ENDPOINT: 'https://conta.r2.cloudflarestorage.com',
      R2_BUCKET: 'marcas',
      R2_ACCESS_KEY_ID: 'id-falso', // scan-allow: fake
      R2_SECRET_ACCESS_KEY: 'chave-falsa', // scan-allow: fake
      R2_PUBLIC_URL: 'https://img.exemplo.com',
    };
    it('é opcional', () => {
      expect(loadEnv(base).R2_PRIVATE_BUCKET).toBeUndefined();
    });
    it('vale com as chaves da conta', () => {
      expect(loadEnv({ ...base, ...account, R2_PRIVATE_BUCKET: 'privado' }).R2_PRIVATE_BUCKET).toBe(
        'privado',
      );
    });
    it('recusa o bucket sem as chaves da conta', () => {
      expect(() => loadEnv({ ...base, R2_PRIVATE_BUCKET: 'privado' })).toThrow(/R2_ENDPOINT/);
    });
  });

  describe('agente de atendimento (PET-14)', () => {
    it('é opcional: sem chave, o agente é pulado (acuse e fila)', () => {
      const env = loadEnv(base);
      expect(env.SUPPORT_AGENT_API_URL).toBeUndefined();
      expect(env.SUPPORT_AGENT_API_KEY).toBeUndefined();
    });
    it('com a URL e a chave juntas, liga o adaptador', () => {
      const env = loadEnv({
        ...base,
        SUPPORT_AGENT_API_URL: 'https://modelo.exemplo.com/v1/chat',
        SUPPORT_AGENT_API_KEY: 'chave-falsa', // scan-allow: fake
      });
      expect(env.SUPPORT_AGENT_MODEL).toBeUndefined();
    });
    it('recusa metade configurada, citando só os nomes', () => {
      const partial = {
        ...base,
        SUPPORT_AGENT_API_URL: 'https://modelo.exemplo.com/v1/chat',
        SUPPORT_AGENT_API_KEY: '',
      };
      expect(() => loadEnv(partial)).toThrow(/SUPPORT_AGENT_API_KEY/);
      expect(() => loadEnv(partial)).not.toThrow(/modelo\.exemplo/);
    });
  });

  describe('VAPID (push do app do tutor)', () => {
    it('é opcional: sem chave, o push desliga', () => {
      expect(loadEnv(base).VAPID_PUBLIC_KEY).toBeUndefined();
      expect(loadEnv(base).VAPID_PRIVATE_KEY).toBeUndefined();
    });
    it('vazio conta como ausente', () => {
      const env = loadEnv({ ...base, VAPID_PUBLIC_KEY: '' });
      expect(env.VAPID_PUBLIC_KEY).toBeUndefined();
    });
    it('VAPID_SUBJECT é opcional e aceita mailto: ou https', () => {
      expect(loadEnv(base).VAPID_SUBJECT).toBeUndefined();
      expect(loadEnv({ ...base, VAPID_SUBJECT: 'mailto:contato@creche.com.br' }).VAPID_SUBJECT).toBe(
        'mailto:contato@creche.com.br',
      );
      expect(() => loadEnv({ ...base, VAPID_SUBJECT: 'contato' })).toThrow(/VAPID_SUBJECT/);
    });
  });
});
