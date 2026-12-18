import type { PERMISSIONS } from "@petsystem/contracts";
import type { IconName } from "@/components/Icon";
import { hasCreche } from "@/lib/theme";

export type NavItem = { href: string; label: string; icon: IconName; needs?: keyof typeof PERMISSIONS; clinic?: true };

/** Páginas que existem hoje. Para pet shop e clínica é o menu inteiro; na creche vão para "Outras áreas". */
export const NAV: NavItem[] = [
  { href: "/app/", label: "Painel", icon: "home" },
  { href: "/app/agenda/", label: "Agenda", icon: "calendar" },
  { href: "/app/diario/", label: "Diário", icon: "camera" },
  { href: "/app/clinica/", label: "Clínica", icon: "stethoscope", clinic: true },
  { href: "/app/vender/", label: "Vender", icon: "cart" },
  { href: "/app/vendas/", label: "Vendas", icon: "receipt" },
  { href: "/app/clientes/", label: "Clientes e pets", icon: "paw" },
  { href: "/app/produtos/", label: "Produtos e serviços", icon: "box" },
  { href: "/app/equipe/", label: "Equipe", icon: "badge" },
  { href: "/app/relatorios/", label: "Relatórios", icon: "chart", needs: "manageShop" },
  { href: "/app/configuracoes/", label: "Configurações", icon: "settings" },
];

/** Item do menu aprovado da creche (PET-24). Sem `href`: ainda não tem tela e aparece como "em breve". */
export type CrecheItem = { label: string; icon: IconName; href?: string };
export type CrecheGroup = { title: string; items: CrecheItem[] };

export const CRECHE_MENU: CrecheGroup[] = [
  {
    title: "Dia a dia",
    items: [
      { label: "Painel", icon: "home", href: "/app/" },
      { label: "Calendário", icon: "calendar" },
      { label: "Avisos", icon: "bell" },
    ],
  },
  {
    title: "Cadastro",
    items: [
      { label: "Serviços e preços", icon: "box" },
      { label: "Pacotes e transporte", icon: "cart" },
      { label: "Vagas por dia", icon: "paw" },
      { label: "Vacinas", icon: "stethoscope" },
    ],
  },
  {
    title: "Gestão",
    items: [
      { label: "Financeiro", icon: "chart" },
      { label: "Marca da creche", icon: "sparkle" },
      { label: "Permissões", icon: "badge" },
    ],
  },
];

/** Páginas atuais visíveis para este usuário, com as permissões e os tipos de negócio de hoje. */
export function visibleNav(businessTypes: readonly string[], can: (p: keyof typeof PERMISSIONS) => boolean): NavItem[] {
  return NAV.filter((n) => (!n.needs || can(n.needs)) && (!n.clinic || businessTypes.includes("clinica")));
}

export type Menu = { creche: false; items: NavItem[] } | { creche: true; groups: CrecheGroup[]; others: NavItem[] };

/**
 * Menu por tipo de negócio. Com creche: o menu aprovado e, abaixo, "Outras áreas" com as páginas atuais
 * (menos o Painel, que já está no aprovado). Sem creche: o menu de sempre.
 */
export function menuFor(businessTypes: readonly string[], can: (p: keyof typeof PERMISSIONS) => boolean): Menu {
  const items = visibleNav(businessTypes, can);
  if (!hasCreche(businessTypes)) return { creche: false, items };
  const approved = new Set(CRECHE_MENU.flatMap((g) => g.items.map((i) => i.href).filter(Boolean)));
  return { creche: true, groups: CRECHE_MENU, others: items.filter((i) => !approved.has(i.href)) };
}
