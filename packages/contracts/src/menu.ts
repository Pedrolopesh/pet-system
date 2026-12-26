import { z } from 'zod';

/**
 * PET-143: áreas do menu que o dono liga e desliga. Hoje, Agenda, Pets e Configurações não estão
 * aqui de propósito: não desligam.
 */
export const MENU_AREAS = [
  'reservas',
  'pacotes',
  'vacinas',
  'diario',
  'avisos',
  'calendario',
  'equipe',
  'relatorios',
  'financeiro',
  'vendas',
  'produtos',
  'instagram',
  'marketing',
  'clinica',
] as const;
export type MenuArea = (typeof MENU_AREAS)[number];
export const menuAreaSchema = z.enum(MENU_AREAS);

/** Só o que o dono mudou: área ausente segue o padrão do tipo de negócio. */
export const menuOverridesSchema = z.partialRecord(menuAreaSchema, z.boolean());
export type MenuOverrides = Partial<Record<MenuArea, boolean>>;

/** Rótulo de cada área na seção "O que aparece no menu". */
export const MENU_AREA_LABELS: Record<MenuArea, string> = {
  reservas: 'Reservas e pedidos',
  pacotes: 'Pacotes e transporte',
  vacinas: 'Vacinas',
  diario: 'Diário',
  avisos: 'Avisos',
  calendario: 'Calendário',
  equipe: 'Equipe',
  relatorios: 'Relatórios',
  financeiro: 'Financeiro',
  vendas: 'Vender e Vendas',
  produtos: 'Produtos',
  instagram: 'Instagram',
  marketing: 'Marketing',
  clinica: 'Clínica',
};

const CRECHE_LIGADAS: MenuArea[] = [
  'reservas',
  'pacotes',
  'vacinas',
  'diario',
  'avisos',
  'calendario',
  'equipe',
  'relatorios',
  'financeiro',
];

/**
 * Padrão de cada área para os tipos da loja: a soma do que cada tipo usa. Sem creche, o menu de
 * sempre (tudo, menos Clínica, que só entra com o tipo clínica).
 */
export function menuDefaults(types: readonly string[]): Record<MenuArea, boolean> {
  const on = new Set<MenuArea>(types.includes('creche') ? CRECHE_LIGADAS : MENU_AREAS);
  if (types.includes('petshop')) {
    on.add('vendas');
    on.add('produtos');
    // Pet shop sozinho já vê Marketing hoje: quem soma pet shop à creche não o perde.
    on.add('marketing');
  }
  if (types.includes('clinica')) on.add('clinica');
  else on.delete('clinica');
  return Object.fromEntries(MENU_AREAS.map((a) => [a, on.has(a)])) as Record<MenuArea, boolean>;
}

/** Valor final de cada área: o padrão do tipo, trocado pelo que o dono escolheu. */
export function menuAreasOn(types: readonly string[], overrides?: MenuOverrides | null): Record<MenuArea, boolean> {
  const base = menuDefaults(types);
  for (const a of MENU_AREAS) {
    const v = overrides?.[a];
    if (typeof v === 'boolean') base[a] = v;
  }
  return base;
}
