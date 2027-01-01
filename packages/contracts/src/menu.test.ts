import { describe, expect, it } from 'vitest';

import { MENU_AREAS, menuAreasOn, menuDefaults, menuOverridesSchema } from './menu.js';
import { shopSettingsSchema } from './saas.js';

describe('menu por tipo de negócio (PET-143)', () => {
  it('só creche: liga o que a creche usa e desliga Vendas, Produtos, Instagram, Marketing e Clínica', () => {
    const d = menuDefaults(['creche']);
    for (const a of ['reservas', 'pacotes', 'vacinas', 'diario', 'avisos', 'calendario', 'equipe', 'relatorios', 'financeiro'] as const) {
      expect(d[a], a).toBe(true);
    }
    for (const a of ['vendas', 'produtos', 'instagram', 'marketing', 'clinica'] as const) expect(d[a], a).toBe(false);
  });

  it('o padrão é a soma do que cada tipo usa', () => {
    const d = menuDefaults(['creche', 'petshop']);
    expect(d.vendas && d.produtos && d.financeiro && d.reservas).toBe(true);
    // quem já vê Marketing como pet shop não o perde ao somar a creche
    expect(d.marketing).toBe(true);
    expect(menuDefaults(['creche']).marketing).toBe(false);
    expect(menuDefaults(['petshop', 'creche', 'clinica']).marketing).toBe(true);
    expect(d.clinica).toBe(false);
    const c = menuDefaults(['creche', 'clinica']);
    expect(c.clinica).toBe(true);
    expect(c.vendas).toBe(false);
  });

  it('sem creche nem hotel: o que é de creche some; cada tipo liga o que usa', () => {
    expect(menuDefaults(['petshop']).clinica).toBe(false);
    expect(menuDefaults(['petshop']).marketing).toBe(true);
    expect(menuDefaults(['clinica']).clinica).toBe(true);
    expect(MENU_AREAS.filter((a) => !menuDefaults(['petshop'])[a])).toEqual(['reservas', 'pacotes', 'vacinas', 'clinica']);
    expect(menuDefaults(['banho']).vendas).toBe(true);
    expect(menuDefaults(['banho']).produtos).toBe(false);
    expect(menuDefaults(['clinica']).vacinas).toBe(true);
    expect(menuDefaults(['hotel']).reservas).toBe(true);
  });

  it('o que o dono escolheu vale por cima do padrão', () => {
    expect(menuAreasOn(['creche'], { vendas: true }).vendas).toBe(true);
    expect(menuAreasOn(['creche', 'petshop'], { vendas: false }).vendas).toBe(false);
    expect(menuAreasOn(['creche'], null).vendas).toBe(false);
  });

  it('Hoje, Agenda, Pets e Configurações não desligam', () => {
    expect(menuOverridesSchema.safeParse({ hoje: false }).success).toBe(false);
    expect(menuOverridesSchema.safeParse({ agenda: false }).success).toBe(false);
    expect(menuOverridesSchema.safeParse({ pets: false }).success).toBe(false);
    expect(menuOverridesSchema.safeParse({ configuracoes: false }).success).toBe(false);
    expect(shopSettingsSchema.safeParse({ menuOverrides: { vendas: true } }).success).toBe(true);
  });
});
