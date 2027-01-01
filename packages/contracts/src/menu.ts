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
 * Padrão de cada área para os tipos da loja: a soma do que cada tipo usa. Creche e hotel usam o menu
 * de creche; pet shop liga venda, estoque e marketing; banho e tosa liga a venda; clínica liga o prontuário.
 */
export function menuDefaults(types: readonly string[]): Record<MenuArea, boolean> {
  const daycare = types.some((t) => t === 'creche' || t === 'hotel');
  const sempre: MenuArea[] = ['avisos', 'calendario', 'equipe', 'relatorios', 'financeiro'];
  const on = new Set<MenuArea>(daycare ? CRECHE_LIGADAS : sempre);
  if (!daycare) {
    on.add('diario');
    on.add('instagram');
    on.add('marketing');
  }
  if (types.includes('petshop')) {
    on.add('vendas');
    on.add('produtos');
    on.add('marketing');
  }
  // É por Vender que banho e consulta são cobrados quando não há creche nem hotel.
  if ((types.includes('banho') || types.includes('clinica')) && !daycare) on.add('vendas');
  if (types.includes('clinica')) {
    on.add('clinica');
    on.add('vacinas');
  }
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
