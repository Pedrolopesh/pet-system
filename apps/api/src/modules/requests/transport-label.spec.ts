import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { transportLabel } from './transport-label.js';

describe('rótulo do transporte na tabela de preços da reserva', () => {
  it('diz por trecho, mesmo em creche com o nome antigo', () => {
    expect(transportLabel('Transporte Ida e Volta (por dia)')).toBe('Transporte (por trecho)');
    expect(transportLabel('Van')).toBe('Van (por trecho)');
    expect(transportLabel('Transporte (por trecho)')).toBe('Transporte (por trecho)');
  });

  it('o catálogo de exemplo já usa o nome por trecho', () => {
    const src = readFileSync(join(import.meta.dirname, '../demo/catalog-data.ts'), 'utf8');
    expect(src).toContain("name: 'Transporte (por trecho)'");
    expect(src).not.toContain('Ida e Volta (por dia)');
  });

  it('nos dados de exemplo a pergunta já respondida não fica pendente', () => {
    const src = readFileSync(join(import.meta.dirname, '../demo/sample-data.service.ts'), 'utf8');
    const i = src.indexOf("body: 'Quanto custa a diária de creche?'");
    expect(src.slice(i, i + 80)).toContain('needsReply: false');
  });
});
