import { describe, expect, it } from 'vitest';

import { driverInviteSchema, driverVerifySchema, maskPhone } from './driver.js';

describe('contratos do motorista', () => {
  it('aceita telefone com DDD de 10 ou 11 dígitos e tira a máscara', () => {
    expect(driverInviteSchema.parse({ name: ' Ana ', phone: '(11) 98765-4321' })).toEqual({
      name: 'Ana',
      phone: '11987654321',
    });
    expect(driverInviteSchema.safeParse({ name: 'Ana', phone: '1134567890' }).success).toBe(true);
  });

  it('recusa telefone curto, longo ou com letras e nome vazio', () => {
    for (const phone of ['119876543', '119876543210', '11abcdefghi'])
      expect(driverInviteSchema.safeParse({ name: 'Ana', phone }).success).toBe(false);
    expect(driverInviteSchema.safeParse({ name: ' ', phone: '11987654321' }).success).toBe(false);
  });

  it('o código tem 6 dígitos', () => {
    expect(driverVerifySchema.safeParse({ phone: '11987654321', code: '123456' }).success).toBe(
      true,
    );
    expect(driverVerifySchema.safeParse({ phone: '11987654321', code: '12345' }).success).toBe(
      false,
    );
  });

  it('mascara tudo menos os 4 últimos dígitos', () => {
    expect(maskPhone('11987654321')).toBe('*******4321');
    expect(maskPhone('1134567890')).toBe('******7890');
  });
});
