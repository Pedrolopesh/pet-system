"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Icon } from "@/components/Icon";
import { Logo } from "@/components/Logo";
import { Avatar } from "@/components/ui";
import { useBrandTheme } from "@/lib/brand";
import { menuFor, NAV, type NavItem } from "@/lib/menu";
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

export function AppShell({ children }: { children: ReactNode }) {
  const { me, ready, restore, logout, can } = useSession();
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [now] = useState(() => Date.now());
  const path = pathname.endsWith("/") ? pathname : `${pathname}/`;
  useBrandTheme(me?.shop.brandColor, me?.shop.businessTypes);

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

  const menu = menuFor(me.shop.businessTypes, can);
  const link = (item: NavItem) => (
    <Link key={item.href} href={item.href} onClick={() => setOpen(false)} className={`item${path === item.href || (item.href === "/app/clinica/" && path.startsWith("/app/clinica/")) ? " active" : ""}${item.href === "/app/vender/" ? " cta" : ""}`}>
      <Icon name={item.icon} size={20} />
      <span>{item.label}</span>
    </Link>
  );

  return (
    <div className={`shell${open ? " open" : ""}${menu.creche ? " creche" : ""}`}>
      <aside className="side" aria-label="Menu do sistema">
        {menu.creche ? (
          <Link href="/app/" className="brand creche-brand">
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
        <nav>
          {menu.creche ? (
            <>
              {menu.groups.map((g) => (
                <div key={g.title} className="nav-group" role="group" aria-label={g.title}>
                  <p className="nav-title">{g.title}</p>
                  {g.items.map((item) =>
                    item.href ? (
                      link({ href: item.href, label: item.label, icon: item.icon })
                    ) : (
                      <button key={item.label} type="button" className="item soon" title="Em breve">
                        <Icon name={item.icon} size={20} />
                        <span>{item.label}</span>
                        <em>em breve</em>
                      </button>
                    ),
                  )}
                </div>
              ))}
              {menu.others.length > 0 && (
                <div className="nav-group" role="group" aria-label="Outras áreas">
                  <p className="nav-title">Outras áreas</p>
                  {menu.others.map(link)}
                </div>
              )}
            </>
          ) : (
            menu.items.map(link)
          )}
        </nav>
        <div className="who">
          <Avatar name={me.user.name} size={36} />
          <div className="who-text">
            <strong>{me.shop.name}</strong>
            <small>{me.user.name}</small>
          </div>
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
      </aside>
      <div className="scrim" onClick={() => setOpen(false)} />

      <div className="main">
        <header className="topbar">
          <button className="icon-btn menu" aria-label="Abrir menu" onClick={() => setOpen((o) => !o)}>
            <Icon name="menu" />
          </button>
          <h1>{TITLES[path] ?? "Pet System"}</h1>
          {me.shop.isDemo ? (
            <span className="badge warn demo" title="Os dados voltam ao original todo dia às 4h">
              <Icon name="sparkle" size={14} /> Demonstração
            </span>
          ) : trialDays !== null ? (
            <Link href="/app/configuracoes/" className={`badge ${trialDays <= 3 ? "danger" : "warn"} demo`}>
              {trialDays > 0 ? `Teste: ${trialDays} ${trialDays === 1 ? "dia" : "dias"}` : "Teste encerrado"}
            </Link>
          ) : null}
          {path !== "/app/agenda/" && (
            <Link className="btn sm ghost hide-sm" href="/app/agenda/?novo=1"><Icon name="calendar" size={16} /> Agendar</Link>
          )}
          {path !== "/app/vender/" && (
            <Link className="btn sm" href="/app/vender/"><Icon name="plus" size={16} /> Venda</Link>
          )}
        </header>
        <main className="content" key={path}>
          {children}
        </main>
      </div>
    </div>
  );
}
