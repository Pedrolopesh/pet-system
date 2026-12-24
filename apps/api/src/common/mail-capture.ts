import { appendFile } from 'node:fs/promises';
import { isAbsolute } from 'node:path';

import type { Mail } from './mailer.js';

/** Domínio reservado (RFC 2606): nunca é entregue de verdade. É o único que a captura aceita. */
export const isTestAddress = (address: string): boolean => /@[^@\s]+\.test$/i.test(address.trim());

/**
 * Captura de e-mail para o QA (PET-124). Só grava quando QA_MAIL_CAPTURE aponta para um arquivo
 * (caminho absoluto) E o destinatário termina em `.test`. Não há rota nem tela que leia o arquivo.
 * Devolve true quando capturou (e o e-mail não deve ir ao provedor).
 */
export async function captureTestMail(
  file: string | undefined,
  message: Mail,
  now: Date = new Date(),
): Promise<boolean> {
  if (!file || !isAbsolute(file) || !isTestAddress(message.to)) return false;
  const line = JSON.stringify({
    at: now.toISOString(),
    to: message.to,
    subject: message.subject,
    text: message.text,
  });
  await appendFile(file, `${line}\n`, { mode: 0o600 });
  return true;
}
