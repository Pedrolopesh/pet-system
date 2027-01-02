import { menuAreasOn, type MenuArea, type MenuOverrides, type PERMISSIONS } from "@petsystem/contracts";
import type { IconName } from "@/components/Icon";
import { hasCreche } from "@/lib/theme";

export type NavItem = {
  href: string;
  label: string;
  icon: IconName;
  needs?: keyof typeof PERMISSIONS;
  creche?: true;
  /** PET-143: área que o dono liga e desliga em Configurações. Sem área, o item sempre aparece. */
  area?: MenuArea;
};

/** Páginas que existem hoje. Para pet shop e clínica é o menu inteiro; na creche só uma parte. */
export const NAV: NavItem[] = [
  { href: "/app/", label: "Painel", icon: "home" },
  { href: "/app/rota/", label: "Rota do dia", icon: "arrow", creche: true },
  { href: "/app/reservas/", label: "Reservas", icon: "reservas", creche: true, area: "reservas" },
  { href: "/app/vagas/", label: "Agenda de vagas", icon: "reservas", creche: true, area: "reservas" },
  { href: "/app/pedidos/", label: "Pedidos de reserva", icon: "receipt", creche: true, area: "reservas" },
  { href: "/app/calendario/", label: "Calendário", icon: "calendar", creche: true, area: "calendario" },
  { href: "/app/avisos/", label: "Avisos", icon: "chat", creche: true, area: "avisos" },
  { href: "/app/servicos/", label: "Serviços e preços", icon: "box", creche: true, needs: "manageShop", area: "pacotes" },
  { href: "/app/pacotes-e-transporte/", label: "Pacotes e transporte", icon: "arrow", creche: true, needs: "manageShop", area: "pacotes" },
  { href: "/app/pacotes/", label: "Saldos de pacotes", icon: "badge", creche: true, area: "pacotes" },
  { href: "/app/vagas-por-dia/", label: "Vagas por dia", icon: "check", creche: true, area: "reservas" },
  { href: "/app/vacinas/", label: "Vacinas", icon: "stethoscope", creche: true, area: "vacinas" },
  { href: "/app/financeiro/", label: "Financeiro", icon: "chart", creche: true, needs: "manageShop", area: "financeiro" },
  { href: "/app/regras/", label: "Regras da creche", icon: "settings", creche: true, needs: "manageShop" },
  { href: "/app/marca/", label: "Marca da creche", icon: "sparkle", creche: true, needs: "editBrand" },
  { href: "/app/permissoes/", label: "Permissões", icon: "badge", creche: true, needs: "manageShop", area: "equipe" },
  { href: "/app/agenda/", label: "Agenda", icon: "clock" },
  { href: "/app/diario/", label: "Diário", icon: "camera", area: "diario" },
  { href: "/app/clinica/", label: "Clínica", icon: "stethoscope", area: "clinica" },
  { href: "/app/vender/", label: "Vender", icon: "cart", area: "vendas" },
  { href: "/app/produtos/", label: "Produtos e serviços", icon: "box", area: "produtos" },
  { href: "/app/vendas/", label: "Vendas", icon: "vendas", area: "vendas" },
  { href: "/app/clientes/", label: "Clientes e pets", icon: "paw" },
  { href: "/app/equipe/", label: "Equipe", icon: "badge", area: "equipe" },
  { href: "/app/instagram/", label: "Instagram", icon: "camera", creche: true, area: "instagram" },
  { href: "/app/marketing/", label: "Marketing", icon: "sparkle", needs: "publishMarketing", area: "marketing" },
  { href: "/app/atendimento/", label: "Atendimento", icon: "chat", needs: "manageShop" },
  { href: "/app/relatorios/", label: "Relatórios", icon: "chart", needs: "manageShop", area: "relatorios" },
  { href: "/app/configuracoes/", label: "Configurações", icon: "settings" },
];

/**
 * Menu da creche (PET-61, refinamento do PET-55): sete itens à vista, o resto em grupos que abrem e
 * fecham, com o grupo da área atual sempre aberto. Vender, Clínica e as áreas sem tela (Serviços e
 * preços, Pacotes, Vagas, Vacinas, Marca, Permissões) saem do menu — as rotas continuam existindo e
 * cada item volta ao menu no card que entregar a tela correspondente.
 */
/* PET-94 (revisão de experiência): no máximo sete linhas à vista com todos os grupos fechados;
   Equipe e Produtos e serviços vão para o grupo Administração, que abre na área em uso. */
/* PET-17 (revisão de experiência): com o grupo da área aberto, no máximo sete links à vista:
   quatro no topo e grupos de até três itens. */
const CRECHE_TOP_HREFS = ["/app/"];
const CRECHE_GROUP_HREFS: { title: string; hrefs: string[] }[] = [
  { title: "Dia a dia", hrefs: ["/app/", "/app/rota/", "/app/agenda/", "/app/diario/", "/app/reservas/", "/app/calendario/"] },
  {
    title: "Cadastro",
    hrefs: [
      "/app/clientes/",
      "/app/servicos/",
      "/app/pacotes-e-transporte/",
      "/app/pacotes/",
      "/app/vagas-por-dia/",
      "/app/vacinas/",
    ],
  },
  {
    title: "Gestão",
    hrefs: ["/app/financeiro/", "/app/equipe/", "/app/regras/", "/app/marca/", "/app/permissoes/", "/app/configuracoes/"],
  },
  { title: "Comunicação", hrefs: ["/app/avisos/", "/app/atendimento/", "/app/instagram/", "/app/marketing/"] },
];

/** Telas sem item no menu da creche marcam o item de onde se chega nelas. */
export function menuPath(creche: boolean, path: string): string {
  return creche && path.startsWith("/app/relatorios/") ? "/app/financeiro/" : path;
}
/* ---------- Design A: os sete destinos do topo e as telas de cada um ---------- */
export type DestKey = "hoje" | "agenda" | "reservas" | "pets" | "vendas" | "mensagens" | "gestao";
export const DESTINOS: { key: DestKey; label: string; icon: IconName }[] = [
  { key: "hoje", label: "Hoje", icon: "hoje" },
  { key: "agenda", label: "Agenda", icon: "clock" },
  { key: "reservas", label: "Reservas", icon: "reservas" },
  { key: "pets", label: "Pets e tutores", icon: "paw" },
  { key: "vendas", label: "Vendas", icon: "vendas" },
  { key: "mensagens", label: "Mensagens", icon: "chat" },
  { key: "gestao", label: "Gestão", icon: "gestao" },
];

/** A que destino cada tela pertence. Tela fora da lista cai em Gestão. */
const DEST_OF: Record<string, DestKey> = {
  "/app/": "hoje",
  "/app/rota/": "hoje",
  "/app/agenda/": "agenda",
  "/app/reservas/": "reservas",
  "/app/vagas/": "reservas",
  "/app/pedidos/": "reservas",
  "/app/calendario/": "reservas",
  "/app/vagas-por-dia/": "reservas",
  "/app/servicos/": "gestao",
  "/app/pacotes-e-transporte/": "gestao",
  "/app/pacotes/": "gestao",
  "/app/clientes/": "pets",
  "/app/vacinas/": "pets",
  "/app/diario/": "pets",
  "/app/clinica/": "pets",
  "/app/vendas/": "vendas",
  "/app/vender/": "vendas",
  "/app/financeiro/": "vendas",
  "/app/produtos/": "vendas",
  "/app/relatorios/": "vendas",
  "/app/avisos/": "mensagens",
  "/app/atendimento/": "mensagens",
  "/app/marketing/": "mensagens",
  "/app/instagram/": "mensagens",
  "/app/equipe/": "gestao",
  "/app/marca/": "gestao",
  "/app/permissoes/": "gestao",
  "/app/configuracoes/": "gestao",
};

/** Os sete destinos do desenho aprovado valem para todo tipo de negócio, creche inclusive. */
export const destinosFor = (_creche: boolean) => DESTINOS;

/** Na creche, Financeiro e Relatórios ficam em Gestão; Vender e Vendas ficam em Vendas. */
export function destOf(path: string, creche = false): DestKey {
  if (creche && (path.startsWith("/app/financeiro/") || path.startsWith("/app/relatorios/"))) return "gestao";
  if (path === "/app/") return "hoje";
  const hit = Object.keys(DEST_OF).find((h) => h !== "/app/" && path.startsWith(h));
  return hit ? DEST_OF[hit]! : "gestao";
}

/** Limite do critério: itens à vista com todos os grupos fechados. */
export const CRECHE_MAX_VISIBLE = 7;

export type CrecheGroup = { title: string; items: NavItem[] };
/** Mesmo formato para todo tipo de negócio: itens à vista e grupos que abrem e fecham. */
export type Menu = { creche: boolean; top: NavItem[]; groups: CrecheGroup[] };

/* Revisão de experiência do PET-100: pet shop e clínica também ficam com no máximo sete itens à
   vista; o resto vai para o grupo Gestão, que abre na área em uso. */
const PADRAO_TOP_HREFS = ["/app/", "/app/agenda/", "/app/vender/"];
const PADRAO_GROUP_HREFS: { title: string; hrefs: string[] }[] = [
  { title: "Pets", hrefs: ["/app/clientes/", "/app/diario/", "/app/clinica/"] },
  { title: "Loja", hrefs: ["/app/vendas/", "/app/produtos/", "/app/relatorios/"] },
  { title: "Gestão", hrefs: ["/app/equipe/", "/app/atendimento/", "/app/marketing/", "/app/configuracoes/"] },
];

/** Páginas atuais visíveis para este usuário, com as permissões e os tipos de negócio de hoje. */
/** Produtos de pet shop ficam fora do menu de quem tem creche. Vender e Vendas voltaram: o desenho aprovado tem o destino Vendas. */
export const FORA_DA_CRECHE: string[] = [];

export function visibleNav(
  businessTypes: readonly string[],
  can: (p: keyof typeof PERMISSIONS) => boolean,
  overrides?: MenuOverrides | null,
): NavItem[] {
  // PET-143: o padrão vem da soma dos tipos da loja; o que o dono ligou ou desligou vale por cima.
  const areas = menuAreasOn(businessTypes, overrides);
  const creche = hasCreche(businessTypes);
  return (
    NAV.filter(
      (n) =>
        (!n.needs || can(n.needs)) &&
        (!n.area || areas[n.area]) &&
        (!n.creche || creche) &&
        !(creche && FORA_DA_CRECHE.includes(n.href)),
    )
      // PET-283: na creche o "/app/" é o quadro do Hoje; o nome "Painel" não sobra ao lado dele.
      .map((n) => (creche && n.href === "/app/" ? { ...n, label: "Hoje", icon: "paw" as const } : n))
  );
}

/** Áreas que o dono pode ligar e desligar nesta loja: só as que têm alguma tela para o tipo dela. */
export function menuAreasOf(businessTypes: readonly string[]): MenuArea[] {
  const creche = hasCreche(businessTypes);
  const areas = new Set<MenuArea>();
  for (const n of NAV) if (n.area && (creche || !n.creche)) areas.add(n.area);
  return [...areas];
}

/**
 * Menu por tipo de negócio. Com creche: itens do topo e grupos, só com páginas que funcionam e com
 * permissão. Sem creche: o menu de sempre, igual ao de hoje.
 */
export function menuFor(
  businessTypes: readonly string[],
  can: (p: keyof typeof PERMISSIONS) => boolean,
  overrides?: MenuOverrides | null,
): Menu {
  const items = visibleNav(businessTypes, can, overrides);
  const byHref = new Map(items.map((i) => [i.href, i]));
  const pick = (hrefs: readonly string[]) => hrefs.map((h) => byHref.get(h)).filter((i): i is NavItem => !!i);
  if (!hasCreche(businessTypes))
    return {
      creche: false,
      top: pick(PADRAO_TOP_HREFS),
      groups: PADRAO_GROUP_HREFS.map((g) => ({ title: g.title, items: pick(g.hrefs) })),
    };
  return {
    creche: true,
    top: pick(CRECHE_TOP_HREFS),
    groups: CRECHE_GROUP_HREFS.map((g) => ({
      title: g.title,
      items: pick(g.hrefs).map((i) => (i.href === "/app/clientes/" ? { ...i, label: "Pets e tutores" } : i)),
    })),
  };
}

/* ---------- PET-121: Gestão organizada por assunto ---------- */
const GESTAO_ASSUNTOS: { title: string; hrefs: string[] }[] = [
  { title: "Dinheiro", hrefs: ["/app/financeiro/", "/app/relatorios/"] },
  { title: "Equipe", hrefs: ["/app/equipe/", "/app/permissoes/"] },
  { title: "Serviços e pacotes", hrefs: ["/app/servicos/", "/app/pacotes-e-transporte/", "/app/pacotes/"] },
  { title: "A creche", hrefs: ["/app/regras/", "/app/marca/", "/app/configuracoes/"] },
];

/**
 * Em Gestão, separa as telas por assunto (Dinheiro, Equipe, A creche). Nos outros destinos, ou quando
 * só um assunto tem tela, devolve um grupo sem título: cabeçalho que não organiza nada não aparece.
 */
export function porAssunto(destino: DestKey, items: NavItem[], soCreche = true): { title: string | null; items: NavItem[] }[] {
  if (destino !== "gestao") return [{ title: null, items }];
  const grupos: { title: string | null; items: NavItem[] }[] = GESTAO_ASSUNTOS.map((g) => ({
    // PET-143: "A creche" só quando a creche é o único tipo da loja.
    title: g.title === "A creche" && !soCreche ? "Sua loja" : g.title,
    items: items.filter((i) => g.hrefs.includes(i.href)),
  }));
  const resto = items.filter((i) => !GESTAO_ASSUNTOS.some((g) => g.hrefs.includes(i.href)));
  if (resto.length) grupos.push({ title: "Outros", items: resto });
  const cheios = grupos.filter((g) => g.items.length > 0);
  return cheios.length > 1 ? cheios : [{ title: null, items }];
}
