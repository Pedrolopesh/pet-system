"use client";

import type { ShopBrand } from "@petsystem/contracts";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Icon } from "@/components/Icon";
import { Logo } from "@/components/Logo";
import { Avatar } from "@/components/ui";
import { useBrandTheme } from "@/lib/brand";
import { usePublicarMarca } from "@/lib/marca";
import { initials } from "@/lib/format";
import { lojaLink, useLoja } from "@/lib/loja";
import { CTD_THEME, hasCreche } from "@/lib/theme";

export type PortalShop = Partial<ShopBrand> & { name: string; businessTypes?: readonly string[] };

/** Logo da creche; se o arquivo não carregar, as iniciais do nome. */
function CrecheLogo({ name, src }: { name: string; src: string }) {
  const [failed, setFailed] = useState(false);
  if (failed)
    return (
      <span className="portal-mark" aria-hidden="true">
        {initials(name)}
      </span>
    );
  return <img className="portal-logo" src={src} alt="" onError={() => setFailed(true)} />;
}

/**
 * Moldura das páginas do tutor: marca da loja no topo (logo, capa e cor, quando configurados) e
 * links de agendar e área do tutor. O rodapé do Pet System fica sempre. Nas lojas com creche o topo
 * é preto, com logo e nome da creche à esquerda e o tutor (nome e avatar) à direita.
 */
export function PortalFrame({ shop, slug, tutorName, children }: { shop?: PortalShop; slug: string; tutorName?: string; children: ReactNode }) {
  const loja = useLoja();
  useBrandTheme(shop, shop?.businessTypes);
  usePublicarMarca(shop?.name, shop?.logoUrl);
  const creche = hasCreche(shop?.businessTypes);
  return (
    <div className={`portal${creche ? " creche" : ""}`}>
      <header className="portal-top">
        <div className="wrap portal-bar">
          <div className="portal-brand">
            {creche ? (
              <CrecheLogo name={shop?.name ?? ""} src={shop?.logoUrl ?? CTD_THEME.logo} />
            ) : shop?.logoUrl ? (
              <img className="portal-logo" src={shop.logoUrl} alt="" />
            ) : (
              <span className="portal-mark" aria-hidden="true"><Icon name="paw" size={20} /></span>
            )}
            {creche ? (
              <span className="portal-name">
                <strong>{shop?.name}</strong>
                <small>Portal do tutor</small>
              </span>
            ) : (
              <strong>{shop?.name ?? " "}</strong>
            )}
          </div>
          <nav>
            <Link className="btn sm quiet" href={lojaLink({ ...loja, slug }, "agendar")}><Icon name="calendar" size={16} /> Agendar</Link>
            <Link className="btn sm ghost" href={lojaLink({ ...loja, slug }, "portal")}><Icon name="users" size={16} /> Minha área</Link>
            {creche && tutorName && (
              <span className="portal-tutor">
                <span>{tutorName}</span>
                <Avatar name={tutorName} size={36} />
              </span>
            )}
          </nav>
        </div>
      </header>
      {shop?.coverUrl && (
        <div className="portal-cover">
          <img src={shop.coverUrl} alt="" />
        </div>
      )}
      <main className="wrap portal-main">{children}</main>
      <footer className="portal-foot">
        Agendamento online por <Link href="/"><Logo /></Link>
      </footer>
    </div>
  );
}
