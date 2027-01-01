import { describe, expect, it } from 'vitest';

import { authorizedSchema, petEditSchema } from './index.js';

describe('petEditSchema (PET-246)', () => {
  const ok = (v: unknown) => petEditSchema.safeParse(v).success;

  it('corpo vazio é aceito e nada é preenchido por padrão', () => {
    expect(petEditSchema.parse({})).toEqual({});
  });
  it('nome do pet: obrigatório quando vem, até 40', () => {
    expect(ok({ name: '' })).toBe(false);
    expect(ok({ name: '   ' })).toBe(false);
    expect(ok({ name: 'x'.repeat(40) })).toBe(true);
    expect(ok({ name: 'x'.repeat(41) })).toBe(false);
  });
  it('raça até 40', () => {
    expect(ok({ breed: 'x'.repeat(40) })).toBe(true);
    expect(ok({ breed: 'x'.repeat(41) })).toBe(false);
  });
  it('espécie e porte só da lista; porte aceita null', () => {
    expect(ok({ species: 'gato' })).toBe(true);
    expect(ok({ species: 'passaro' })).toBe(false);
    expect(ok({ size: 'grande' })).toBe(true);
    expect(ok({ size: null })).toBe(true);
    expect(ok({ size: 'gigante' })).toBe(false);
  });
  it('tutor: nome obrigatório até 80 e telefone de 10 ou 11 dígitos', () => {
    expect(ok({ tutorName: '' })).toBe(false);
    expect(ok({ tutorName: 'x'.repeat(81) })).toBe(false);
    expect(ok({ tutorName: 'x'.repeat(80) })).toBe(true);
    expect(ok({ tutorPhone: '123456789' })).toBe(false);
    expect(ok({ tutorPhone: '' })).toBe(false);
    expect(petEditSchema.parse({ tutorPhone: '(11) 97777-6666' }).tutorPhone).toBe('11977776666');
    expect(ok({ tutorPhone: '1133334444' })).toBe(true);
  });
});

describe('authorizedSchema: telefone (PET-246)', () => {
  const phone = (v: string) => authorizedSchema.safeParse({ name: 'Camila', phone: v });

  it('vazio, 10 e 11 dígitos passam; 9 é recusado', () => {
    expect(phone('').success).toBe(true);
    expect(phone('1133334444').success).toBe(true);
    expect(phone('(11) 98888-7777').success).toBe(true);
    expect(phone('119888877').success).toBe(false);
    expect(phone('123456789012').success).toBe(false);
  });
  it('sem telefone no corpo vale vazio', () => {
    expect(authorizedSchema.parse({ name: 'Camila' }).phone).toBe('');
  });
});
