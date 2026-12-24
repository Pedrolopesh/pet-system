"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/Icon";
import { Logo } from "@/components/Logo";
import { Avatar } from "@/components/ui";
import { useBrandTheme } from "@/lib/brand";
import { menuFor, menuPath, NAV, type NavItem } from "@/lib/menu";
import { CTD_THEME } from "@/lib/theme";
import { useSession } from "@/lib/session";

const TITLES: Record<string, string> = {
  ...Object.fromEntries(NAV.map((n) => [n.href, n.label])),
  "/app/clinica/pet/": "Ficha clínica",
  "/app/diario/": "Diário de fotos e vídeos",
  "/app/instagram/": "Instagram",
  "/app/clinica/receita/": "Receita",
  "/app/relatorios/financeiro/": "Financeiro",
};

/** Logo da creche: o da loja, o do tema ou, se o arquivo não carregar, as iniciais do nome. */
function CrecheMark({ name, src }: { name: string; src: string }) {
  const [failed, setFailed] = useState(false);
  if (failed)
    return (
      <span className="creche-mark" aria-hidden="true">
        {name.split(" ").slice(0, 2).map((p) => p[0]).join("").toUpperCase()}
      </span>
    );
  return <img className="creche-mark" src={src} alt="" onError={() => setFailed(true)} />;
}

type Dest = { key: string; label: string; icon: IconName; href: string; match: (path: string) => boolean };

export function AppShell({ children }: { children: ReactNode }) {
  const { me, ready, restore, logout, can } = useSession();
  const pathname = usePathname();
  const router = useRouter();
  const [maisOpen, setMaisOpen] = useState(false);
  const [maisPath, setMaisPath] = useState("");
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  const path = pathname.endsWith("/") ? pathname : `${pathname}/`;
  useBrandTheme(me?.shop.brandColor, me?.shop.businessTypes);

  // Ao trocar de rota, o painel "Mais" fecha (ajuste na renderização, sem efeito).
  if (maisPath !== path) {
    setMaisPath(path);
    if (maisOpen) setMaisOpen(false);
  }

  const menu = menuFor(me?.shop.businessTypes ?? [], can);
  const current = menuPath(menu.creche, path);
  const activeGroup = menu.groups.find((g) => g.items.some((i) => i.href === current))?.title;
  const onReports = path.startsWith("/app/relatorios");
  const onSettings = path.startsWith("/app/configuracoes");

  const destinations: Dest[] = [
    {
      key: "hoje",
      label: "Hoje",
      icon: "hoje",
      href: menu.creche ? "/app/hoje/" : "/app/",
      match: (p) => p === "/app/" || p === "/app/hoje/",
    },
    {
      key: "agenda",
      label: "Agenda",
      icon: "clock",
      href: "/app/agenda/",
      match: (p) => p === "/app/agenda/",
    },
    {
      key: "reservas",
      label: "Reservas",
      icon: "reservas",
      href: menu.creche ? "/app/vagas/" : "/app/agenda/?novo=1",
      match: (p) => ["/app/vagas/", "/app/pedidos/", "/app/calendario/"].includes(p),
    },
    {
      key: "pets",
      label: "Pets e tutores",
      icon: "paw",
      href: "/app/clientes/",
      match: (p) => p === "/app/clientes/",
    },
    {
      key: "vendas",
      label: "Vendas",
      icon: "vendas",
      href: "/app/vendas/",
      match: (p) => p === "/app/vendas/" || p === "/app/vender/",
    },
    {
      key: "mensagens",
      label: "Mensagens",
      icon: "chat",
      href: menu.creche && !can("manageShop") ? "/app/avisos/" : "/app/atendimento/",
      match: (p) => ["/app/atendimento/", "/app/avisos/", "/app/instagram/"].includes(p),
    },
    {
      key: "gestao",
      label: "Gestão",
      icon: "gestao",
      href: "/app/configuracoes/",
      match: (p) => !["/app/", "/app/hoje/", "/app/agenda/", "/app/vagas/", "/app/pedidos/", "/app/calendario/", "/app/clientes/", "/app/vendas/", "/app/vender/", "/app/atendimento/", "/app/avisos/", "/app/instagram/"].includes(p),
    },
  ];
  const activeKey = destinations.find((d) => d.match(path))?.key ?? "hoje";

  useEffect(() => {
    if (!me) void restore();
  }, [me, restore]);
  useEffect(() => {
    if (ready && !me) router.replace(`/entrar/?next=${encodeURIComponent(path)}`);
  }, [ready, me, router, path]);
  useEffect(() => {
    document.title = `${TITLES[path] ?? "Pet System"} · Pet System`;
  }, [path]);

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
      <span>{item.label}</span>
    </Link>
  );

  const menuItems = (
    <>
      {menu.top.map(link)}
      {menu.groups.map((g) => (
        <div key={g.title} className="nav-group" role="group" aria-label={g.title}>
          <button
            type="button"
            className="nav-title group-toggle"
            aria-expanded={(openGroup ?? activeGroup) === g.title}
            onClick={() => setOpenGroup((o) => ((o ?? activeGroup) === g.title ? "" : g.title))}
          >
            <span>{g.title}</span>
            <Icon name="right" size={14} />
          </button>
          {(openGroup ?? activeGroup) === g.title && g.items.map(link)}
        </div>
      ))}
    </>
  );

  return (
    <div className={`shell${menu.creche ? " creche" : ""}${onReports ? " reports-route" : ""}${onSettings ? " settings-route" : ""}`}>
      <header className="topbar">
        {menu.creche ? (
          <Link href="/app/" className="brand">
            <CrecheMark name={me.shop.name} src={me.shop.logoUrl ?? CTD_THEME.logo} />
            <span>
              <strong>{me.shop.name}</strong>
              <small>Painel da creche</small>
            </span>
          </Link>
        ) : (
          <Link href="/app/" className="brand">
            {me.shop.logoUrl ? <img className="shop-logo" src={me.shop.logoUrl} alt={me.shop.name} /> : <Logo light />}
          </Link>
        )}
        <nav className="top-nav" aria-label="Menu do sistema">
          {destinations.map((d) => (
            <Link key={d.key} href={d.href} className={activeKey === d.key ? "active" : ""} aria-current={activeKey === d.key ? "page" : undefined}>
              <Icon name={d.icon} size={20} />
              {d.label}
            </Link>
          ))}
        </nav>
        <div className="topbar-user">
          {me.shop.isDemo ? (
            <span className="badge warn demo" title="Os dados voltam ao original todo dia às 4h">
              <Icon name="sparkle" size={14} /> Demonstração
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
      <main className="content" key={path}>
        {children}
      </main>
      {maisOpen && (
        <div className="mais-panel">
          <nav aria-label="Mais áreas">{menuItems}</nav>
        </div>
      )}
      <nav className="bottom-nav" aria-label="Menu rápido">
        <Link href={destinations[0]!.href} className={activeKey === "hoje" ? "active" : ""} aria-current={activeKey === "hoje" ? "page" : undefined}>
          <Icon name="hoje" size={22} />
          Hoje
        </Link>
        <Link href="/app/agenda/" className={activeKey === "agenda" ? "active" : ""} aria-current={activeKey === "agenda" ? "page" : undefined}>
          <Icon name="clock" size={22} />
          Agenda
        </Link>
        <Link href="/app/vendas/" className={activeKey === "vendas" ? "active" : ""} aria-current={activeKey === "vendas" ? "page" : undefined}>
          <Icon name="vendas" size={22} />
          Vendas
        </Link>
        <button type="button" aria-expanded={maisOpen} onClick={() => setMaisOpen((o) => !o)}>
          <Icon name="menu" size={22} />
          Mais
        </button>
      </nav>
    </div>
  );
}
