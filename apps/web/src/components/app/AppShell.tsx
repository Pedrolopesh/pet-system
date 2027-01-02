"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Icon } from "@/components/Icon";
import { Logo } from "@/components/Logo";
import { Avatar } from "@/components/ui";
import { useBrandTheme } from "@/lib/brand";
import { usePublicarMarca } from "@/lib/marca";
import { initials } from "@/lib/format";
import { destinosFor, destOf, menuFor, menuPath, NAV, porAssunto, visibleNav, type DestKey, type NavItem } from "@/lib/menu";
import { soCreche } from "@/lib/theme";
import type { IconName } from "@/components/Icon";
import { useSession } from "@/lib/session";

const TITLES: Record<string, string> = {
  ...Object.fromEntries(NAV.map((n) => [n.href, n.label])),
  "/app/clinica/pet/": "Ficha clínica",
  "/app/diario/": "Diário de fotos e vídeos",
  "/app/configuracoes/momentos/": "Momentos e áudio do diário",
  "/app/instagram/": "Instagram",
  "/app/clinica/receita/": "Receita",
  "/app/relatorios/financeiro/": "Financeiro",
};

/** Nome do destino Vendas quando só sobram outras telas dele. */
const SOBRA: Record<string, string> = { "/app/vender/": "Vender", "/app/produtos/": "Produtos", "/app/relatorios/": "Relatórios" };

/** Logo da creche: o da loja, o do tema ou, se o arquivo não carregar, as iniciais do nome. */
function CrecheMark({ name, src }: { name: string; src: string | null }) {
  const [failed, setFailed] = useState(false);
  // Sem logo próprio: iniciais da loja, nunca o logo de outra creche (PET-246).
  if (failed || !src)
    return (
      <span className="creche-mark" aria-hidden="true">
        {initials(name)}
      </span>
    );
  return <img className="creche-mark" src={src} alt="" onError={() => setFailed(true)} />;
}

/** PET-213: rótulos e ordem das subabas da creche. */
const SUB_ROTULO: Record<string, string> = { "/app/": "Quadro do dia", "/app/rota/": "Rota do dia", "/app/clientes/": "Pets e tutores" };
const SUB_ORDEM: Partial<Record<DestKey, string[]>> = {
  hoje: ["/app/", "/app/rota/"],
  pets: ["/app/clientes/", "/app/vacinas/", "/app/diario/"],
};
function subTelas(items: NavItem[], dest: DestKey, creche: boolean): NavItem[] {
  const ordem = creche ? SUB_ORDEM[dest] : undefined;
  if (!ordem) return items;
  const lista = ordem.map((h) => items.find((i) => i.href === h)).filter((i): i is NavItem => !!i);
  // Telas do destino fora da ordem (ex.: Clínica) seguem depois, sem sumir; o painel antigo (/app/) sai.
  return [...lista, ...items.filter((i) => !ordem.includes(i.href) && i.href !== "/app/")];
}
/** Subaba ativa; o painel antigo (/app/) acende Quadro do dia e a ficha do pet acende Pets e tutores. */
function subAtiva(href: string, path: string, dest: DestKey): boolean {
  if (path === href || (href === "/app/clinica/" && path.startsWith("/app/clinica/"))) return true;
  return dest === "pets" && href === "/app/clientes/" && path.startsWith("/app/clientes/");
}

export function AppShell({ children }: { children: ReactNode }) {
  const { me, ready, restore, logout, can } = useSession();
  const pathname = usePathname();
  const router = useRouter();
  const [maisOpen, setMaisOpen] = useState(false);
  const [maisPath, setMaisPath] = useState("");
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [gestaoGroup, setGestaoGroup] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  const path = pathname.endsWith("/") ? pathname : `${pathname}/`;
  useBrandTheme(me?.shop, me?.shop.businessTypes);
  usePublicarMarca(me?.shop.name, me?.shop.logoUrl);

  // Ao trocar de rota, o painel "Mais" fecha (ajuste na renderização, sem efeito).
  if (maisPath !== path) {
    setMaisPath(path);
    if (maisOpen) setMaisOpen(false);
    setGestaoGroup(null);
  }

  const menu = menuFor(me?.shop.businessTypes ?? [], can, me?.shop.menuOverrides);
  const current = menuPath(menu.creche, path);
  const onReports = path.startsWith("/app/relatorios");
  const onSettings = path.startsWith("/app/configuracoes");

  const types = me?.shop.businessTypes ?? [];
  const hrefOf: Record<DestKey, string> = {
    hoje: "/app/",
    agenda: "/app/agenda/",
    reservas: menu.creche ? "/app/reservas/" : "/app/agenda/?novo=1",
    pets: "/app/clientes/",
    vendas: "/app/vendas/",
    mensagens: menu.creche && !can("manageShop") ? "/app/avisos/" : "/app/atendimento/",
    gestao: "/app/configuracoes/",
  };
  const navItems = visibleNav(types, can, me?.shop.menuOverrides);
  const firstOf = (key: DestKey) => navItems.find((i) => destOf(i.href, menu.creche) === key)?.href;
  // PET-143: destino sem nenhuma tela ligada (Vendas numa creche, por exemplo) não aparece. O link
  // vai para a tela padrão do destino ou, se ela estiver desligada, para a primeira que sobrou.
  const OPCIONAIS: DestKey[] = menu.creche ? ["reservas", "vendas", "mensagens"] : ["vendas", "mensagens"];
  const destinations = destinosFor(menu.creche)
    .map((d) => {
      const padrao = hrefOf[d.key];
      const some = OPCIONAIS.includes(d.key) && !navItems.some((i) => i.href === padrao);
      const href = some ? firstOf(d.key) : padrao;
      // Sem a tela Vendas, o destino não leva esse nome: ele se chama pelo que sobrou.
      const label = d.key === "vendas" && some && href ? (SOBRA[href] ?? d.label) : d.label;
      return { ...d, href, label };
    })
    .filter((d): d is typeof d & { href: string } => !!d.href);
  const activeKey = destOf(path, menu.creche);
  // A barra de baixo decide pela área: Vendas só com a tela Vendas ligada; senão entra Pets.
  const vendasOn = navItems.some((i) => i.href === "/app/vendas/");
  const soCrecheLoja = soCreche(types);
  const labelOf = (i: NavItem) =>
    menu.creche && i.href === "/app/clientes/"
      ? "Pets e tutores"
      : i.href === "/app/marca/" && !soCrecheLoja
        ? "Marca da loja"
        : i.label;
  // Três atalhos fixos na barra de baixo, pelo tipo principal da loja e pelo que está ligado:
  // creche = Hoje, Reservas e Pets; os outros = Hoje, Agenda e Vendas (ou Pets, com Vendas desligada).
  const reservasDest = destinations.find((d) => d.key === "reservas");
  const atalhos: { key: DestKey; href: string; label: string; icon: IconName }[] = [
    { key: "hoje", href: destinations[0]!.href, label: "Hoje", icon: "hoje" },
    menu.creche && reservasDest
      ? { key: "reservas", href: reservasDest.href, label: "Reservas", icon: "reservas" }
      : { key: "agenda", href: "/app/agenda/", label: "Agenda", icon: "clock" },
    menu.creche || !vendasOn
      ? { key: "pets", href: "/app/clientes/", label: "Pets", icon: "paw" }
      : { key: "vendas", href: "/app/vendas/", label: "Vendas", icon: "vendas" },
  ];
  const noAtalhos = (k: DestKey) => atalhos.some((a) => a.key === k);
  // Telas de cada destino (abas no computador). Em Hoje não há faixa: o Painel fica na marca e no Mais.
  // PET-213: na creche, Hoje tem só Quadro do dia e Rota do dia, e Pets tem ordem fixa.
  const screens = subTelas(navItems.filter((i) => destOf(i.href, menu.creche) === activeKey), activeKey, menu.creche);
  const labelSub = (i: NavItem) => (menu.creche ? SUB_ROTULO[i.href] : undefined) ?? labelOf(i);
  // PET-177: Gestão vira menu lateral com os 4 grupos recolhíveis; só o grupo da tela atual fica aberto.
  const gestaoGroups = activeKey === "gestao" ? porAssunto("gestao", screens, soCrecheLoja) : [];
  const gestaoAtual = gestaoGroups.find((g) => g.items.some((i) => path === i.href || (i.href === "/app/clinica/" && path.startsWith("/app/clinica/")))) ?? gestaoGroups[0];
  const gestaoAberto = gestaoGroup ?? gestaoAtual?.title ?? null;
  // Celular: o Mais traz o Painel e, por destino, as telas que a barra de baixo não alcança.
  // Na creche o "/app/" é o Hoje, que já está na barra de baixo: não repete no Mais.
  const painel = menu.creche ? undefined : navItems.find((i) => i.href === "/app/");
  const maisGroups = destinations
    .filter((d) => d.key !== "hoje" && !(d.key === "agenda" && noAtalhos("agenda")))
    .map((d) => ({ key: d.key, title: d.label, items: navItems.filter((i) => destOf(i.href, menu.creche) === d.key) }))
    .filter((g) => g.items.length > 0);
  // Rota do dia é do destino Hoje, mas a barra de baixo não a alcança: entra no Mais.
  const hojeExtras = navItems.filter(
    (i) => destOf(i.href, menu.creche) === "hoje" && i.href !== "/app/",
  );
  if (hojeExtras.length) maisGroups.unshift({ key: "hoje", title: "Hoje", items: hojeExtras });

  useEffect(() => {
    if (!me) void restore();
  }, [me, restore]);
  useEffect(() => {
    if (ready && !me) router.replace(`/entrar/?next=${encodeURIComponent(path)}`);
  }, [ready, me, router, path]);
  useEffect(() => {
    document.title = `${(menu.creche && path === "/app/" ? "Hoje" : TITLES[path]) ?? "Pet System"} · Pet System`;
  }, [path, menu.creche]);

  if (!me)
    return (
      <div className="boot" aria-busy="true">
        <Logo />
      </div>
    );

  const trialDays =
    me.shop.plan === "teste" && me.shop.trialEndsAt
      ? Math.ceil((new Date(me.shop.trialEndsAt).getTime() - now) / 86_400_000)
      : null;

  const link = (item: NavItem) => (
    <Link
      key={item.href}
      href={item.href}
      onClick={() => setMaisOpen(false)}
      className={`item${current === item.href || (item.href === "/app/clinica/" && path.startsWith("/app/clinica/")) ? " active" : ""}`}
    >
      <Icon name={item.icon} size={20} />
      <span>{labelOf(item)}</span>
    </Link>
  );

  const menuItems = (
    <>
      {painel && link(painel)}
      {maisGroups.map((g) => (
        <div key={g.key} className="nav-group" role="group" aria-label={g.title}>
          <button
            type="button"
            className="nav-title group-toggle"
            aria-expanded={(openGroup ?? activeKey) === g.key}
            onClick={() => setOpenGroup((o) => ((o ?? activeKey) === g.key ? "" : g.key))}
          >
            <span>{g.title}</span>
            <Icon name="right" size={14} />
          </button>
          {(openGroup ?? activeKey) === g.key &&
            porAssunto(g.key, g.items, soCrecheLoja).map((a) => (
              <div key={a.title ?? "todas"} className="assunto" role={a.title ? "group" : undefined} aria-label={a.title ?? undefined}>
                {a.title && <p className="assunto-titulo">{a.title}</p>}
                {a.items.map(link)}
              </div>
            ))}
        </div>
      ))}
    </>
  );

  return (
    <div className={`shell${menu.creche ? " creche" : ""}${onReports ? " reports-route" : ""}${onSettings ? " settings-route" : ""}${activeKey === "gestao" ? " gestao-route" : ""}`}>
      <header className="topbar">
        {menu.creche ? (
          <Link href="/app/" className="brand" aria-label={me.shop.name}>
            <CrecheMark name={me.shop.name} src={me.shop.logoUrl ?? null} />
            <span className="brand-text">
              <strong>{me.shop.name}</strong>
              <small>{soCrecheLoja ? "Painel da creche" : "Painel da loja"}</small>
            </span>
          </Link>
        ) : (
          <Link href="/app/" className="brand" aria-label={me.shop.name}>
            {me.shop.logoUrl ? <img className="shop-logo" src={me.shop.logoUrl} alt={me.shop.name} /> : <Logo light />}
          </Link>
        )}
        <nav className="top-nav" aria-label="Menu do sistema">
          {destinations.map((d) => (
            <Link key={d.key} href={d.href} title={d.label} className={activeKey === d.key ? "active" : ""} aria-current={activeKey === d.key ? "page" : undefined}>
              <Icon name={d.icon} size={20} />
              <span className="nav-label">{d.label}</span>
            </Link>
          ))}
        </nav>
        <div className="topbar-user">
          {me.shop.isDemo ? (
            <span className="badge warn demo" title="Os dados voltam ao original todo dia às 4h">
              <Icon name="sparkle" size={14} /> <span className="demo-long">Demonstração</span>
              <span className="demo-short" aria-hidden="true">Demo</span>
            </span>
          ) : trialDays !== null ? (
            <Link href="/app/configuracoes/" className={`badge ${trialDays <= 3 ? "danger" : "warn"} demo`}>
              {trialDays > 0 ? `Teste: ${trialDays} ${trialDays === 1 ? "dia" : "dias"}` : "Teste encerrado"}
            </Link>
          ) : null}
          <span className="who-name">
            {me.user.name}
            <small>{me.shop.name}</small>
          </span>
          <Avatar name={me.user.name} size={36} />
          <button
            className="icon-btn"
            aria-label="Sair"
            title="Sair"
            onClick={async () => {
              await logout();
              router.push("/");
            }}
          >
            <Icon name="logout" size={18} />
          </button>
        </div>
      </header>
      {activeKey === "gestao" && gestaoGroups.length > 0 ? (
        <aside className="gestao-menu" aria-label="Menu de Gestão">
          {gestaoGroups.map((g) => (
            <div key={g.title ?? "todas"} className="gestao-grupo">
              <button
                type="button"
                className="gestao-grupo-titulo"
                aria-expanded={gestaoAberto === g.title}
                onClick={() => setGestaoGroup((o) => (o ?? gestaoAtual?.title) === g.title ? "" : g.title)}
              >
                <span>{g.title ?? "Gestão"}</span>
                <Icon name="right" size={14} />
              </button>
              {gestaoAberto === g.title &&
                g.items.map((s) => {
                  const on = path === s.href || (s.href === "/app/clinica/" && path.startsWith("/app/clinica/"));
                  return (
                    <Link key={s.href} href={s.href} className={on ? "active" : ""} aria-current={on ? "page" : undefined}>
                      <Icon name={s.icon} size={18} />
                      <span>{labelOf(s)}</span>
                    </Link>
                  );
                })}
            </div>
          ))}
        </aside>
      ) : (
        screens.length > 1 && !(menu.creche && activeKey === "reservas") && (
          <nav className="sub-nav" aria-label={`Telas de ${destinations.find((d) => d.key === activeKey)?.label}`}>
            {porAssunto(activeKey, screens, soCrecheLoja).map((a) => (
              <div key={a.title ?? "todas"} className="sub-nav-assunto" role={a.title ? "group" : undefined} aria-label={a.title ?? undefined}>
                {a.title && <span className="sub-nav-assunto-titulo">{a.title}</span>}
                {a.items.map((s) => {
                  const on = subAtiva(s.href, path, activeKey);
                  return (
                    <Link key={s.href} href={s.href} className={on ? "active" : ""} aria-current={on ? "page" : undefined}>
                      {labelSub(s)}
                    </Link>
                  );
                })}
              </div>
            ))}
          </nav>
        )
      )}
      <main className="content" key={path}>
        {children}
      </main>
      {maisOpen && (
        <div className="mais-panel">
          <nav aria-label="Mais áreas">{menuItems}</nav>
        </div>
      )}
      <nav className="bottom-nav" aria-label="Menu rápido">
        {atalhos.map((a) => (
          <Link key={a.key} href={a.href} className={activeKey === a.key ? "active" : ""} aria-current={activeKey === a.key ? "page" : undefined}>
            <Icon name={a.icon} size={22} />
            {a.label}
          </Link>
        ))}
        <button type="button" aria-expanded={maisOpen} onClick={() => setMaisOpen((o) => !o)}>
          <Icon name="menu" size={22} />
          Mais
        </button>
      </nav>
    </div>
  );
}
