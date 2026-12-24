"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/Icon";
import { Logo } from "@/components/Logo";
import { Overlay } from "@/components/Overlay";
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

/** PET-54: o grupo aberto do menu fica salvo no navegador, para sobreviver a um recarregamento. */
const GROUP_KEY = "petsystem.menu.grupo";
function readGroup(): string | null {
  try {
    return window.localStorage.getItem(GROUP_KEY) || null;
  } catch {
    return null;
  }
}
function saveGroup(title: string | null) {
  try {
    window.localStorage.setItem(GROUP_KEY, title ?? "");
  } catch {
    /* armazenamento indisponível: o menu segue funcionando sem salvar */
  }
}

export function AppShell({ children }: { children: ReactNode }) {
  const { me, ready, restore, logout, can } = useSession();
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  /** PET-85: painel de desktop (abre sobre a tela, ancorado à direita); no celular quem abre é o drawer. */
  const [overlayOpen, setOverlayOpen] = useState(false);
  const menuBtn = useRef<HTMLButtonElement>(null);
  const [now] = useState(() => Date.now());
  const path = pathname.endsWith("/") ? pathname : `${pathname}/`;
  useBrandTheme(me?.shop.brandColor, me?.shop.businessTypes);

  const menu = menuFor(me?.shop.businessTypes ?? [], can);
  const current = menuPath(menu.creche, path);
  /** PET-65: a rota de relatórios marca a casca para os alvos de clique medirem 40 px. */
  const onReports = path.startsWith("/app/relatorios");
  /** PET-82: a rota de configurações marca a casca para os alvos medirem 40 px em 1440 e 1024 px. */
  const onSettings = path.startsWith("/app/configuracoes");
  /** Título do grupo que contém a tela em uso; null quando a tela está no topo do menu. */
  const pathGroup =
    me
      ? menu.groups.find((g) => g.items.some((i) => i.href === current))?.title ?? null
      : null;

  /** Grupo aberto do menu da creche: um por vez, com o da área atual (PET-55, critério 7). */
  const [openGroup, setOpenGroup] = useState<string | null>(
    // sem grupo da área atual, volta o grupo que ficou aberto na última visita (o menu só aparece depois do login, no cliente)
    () => pathGroup ?? (typeof window === "undefined" ? null : readGroup()),
  );
  // Trocar de tela (ou a sessão chegar) abre o grupo da área atual: ajuste de estado no render,
  // o padrão do React para "resetar quando as props mudam".
  const [lastPath, setLastPath] = useState(path);
  const [hadMe, setHadMe] = useState(!!me);
  if (lastPath !== path || !!me !== hadMe) {
    setLastPath(path);
    setHadMe(!!me);
    // PET-85: navegar fecha o painel (além do clique no item, cobre voltar/avançar do navegador)
    setOverlayOpen(false);
    if (pathGroup) setOpenGroup(pathGroup);
  }

  useEffect(() => {
    saveGroup(openGroup);
  }, [openGroup]);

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
    <Link key={item.href} href={item.href} onClick={() => { setOpen(false); setOverlayOpen(false); }} className={`item${current === item.href ||(item.href === "/app/clinica/" && path.startsWith("/app/clinica/")) ? " active" : ""}${item.href === "/app/vender/" ? " cta" : ""}`}>
      <Icon name={item.icon} size={20} />
      <span>{item.label}</span>
    </Link>
  );

  /** PET-85: a mesma lista de itens (menuFor) alimenta o drawer do celular e o painel do desktop. */
  const menuItems = (
    <>
      {menu.top.map(link)}
      {menu.groups.map((g) => (
        <div key={g.title} className="nav-group" role="group" aria-label={g.title}>
          <button
            type="button"
            className="nav-title group-toggle"
            aria-expanded={openGroup === g.title}
            onClick={() => setOpenGroup((o) => (o === g.title ? null : g.title))}
          >
            <span>{g.title}</span>
            <Icon name="right" size={14} />
          </button>
          {openGroup === g.title && g.items.map(link)}
        </div>
      ))}
    </>
  );

  /** No celular (<960px) o botão abre o drawer de sempre; no desktop, o painel da PET-85. */
  const toggleMenu = () => {
    if ((window.matchMedia?.("(max-width: 960px)").matches ?? true)) setOpen((o) => !o);
    else setOverlayOpen(true);
  };

  return (
    <>
    <div className={`shell${open ? " open" : ""}${menu.creche ? " creche" : ""}${onReports ? " reports-route" : ""}${onSettings ? " settings-route" : ""}`}>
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
        <nav>{menuItems}</nav>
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
          <button ref={menuBtn} className="icon-btn menu" aria-label="Abrir menu" aria-expanded={overlayOpen || open} onClick={toggleMenu}>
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
            <Link className={`btn sm${menu.creche ? " ghost" : ""}`} href="/app/vender/"><Icon name="plus" size={16} /> Venda</Link>
          )}
        </header>
        <main className="content" key={path}>
          {children}
        </main>
      </div>
    </div>
    <Overlay open={overlayOpen} onClose={() => setOverlayOpen(false)} title="Menu" returnFocus={menuBtn}>
      <nav>{menuItems}</nav>
    </Overlay>
    </>
  );
}
