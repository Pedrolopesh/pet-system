import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { loadEnv } from '../config/env.js';
import { isTestAddress } from './mail-capture.js';
import { ResendMailer } from './mailer.js';

let dir: string;
let file: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'qa-mail-'));
  file = join(dir, 'emails.jsonl');
});
afterEach(() => rm(dir, { recursive: true, force: true }));

const base = {
  DATABASE_URL: 'postgresql://x',
  JWT_ACCESS_SECRET: 'a'.repeat(32), // scan-allow: fake
};
const mailer = (capture?: string) =>
  new ResendMailer(loadEnv(capture ? { ...base, QA_MAIL_CAPTURE: capture } : base));
const exists = (path: string) =>
  stat(path).then(
    () => true,
    () => false,
  );

describe('captura de e-mail do QA', () => {
  it('com a variável ligada, o código enviado a um .test aparece no arquivo', async () => {
    await mailer(file).send({
      to: 'dono-a@qa.test',
      subject: 'Seu código',
      text: 'Código: 123456',
    });
    const lines = (await readFile(file, 'utf8')).trim().split('\n');
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0]!)).toMatchObject({ to: 'dono-a@qa.test', text: 'Código: 123456' });
    expect((await stat(file)).mode & 0o077).toBe(0);
  });

  it('sem a variável, nada é gravado', async () => {
    await mailer().send({ to: 'dono-a@qa.test', subject: 's', text: 't' });
    expect(await exists(file)).toBe(false);
  });

  it('endereço que não termina em .test nunca é capturado', async () => {
    const m = mailer(file);
    for (const to of ['ana@exemplo.com', 'x@qa.test.com', 'qa.test@exemplo.com', 'x@test']) {
      await m.send({ to, subject: 's', text: 't' });
    }
    expect(await exists(file)).toBe(false);
  });

  it('só reconhece o domínio reservado .test', () => {
    expect(isTestAddress('a@qa.test')).toBe(true);
    expect(isTestAddress('a@qa.TEST')).toBe(true);
    expect(isTestAddress('a@qa.testing')).toBe(false);
  });

  it('a variável precisa ser um caminho absoluto', () => {
    expect(() => loadEnv({ ...base, QA_MAIL_CAPTURE: 'rel.jsonl' })).toThrow();
  });
});
