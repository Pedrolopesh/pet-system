"use client";

import type { ShopBrand } from "@petsystem/contracts";
import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "@/components/Icon";
import { Logo } from "@/components/Logo";
import { useBrandTheme } from "@/lib/brand";

export type PortalShop = Partial<ShopBrand> & { name: string };

/**
 * Moldura das páginas do tutor: marca da loja no topo (logo, capa e cor, quando configurados) e
 * links de agendar e área do tutor. O rodapé do Pet System fica sempre.
 */
export function PortalFrame({ shop, slug, children }: { shop?: PortalShop; slug: string; children: ReactNode }) {
  useBrandTheme(shop?.brandColor);
  return (
    <div className="portal">
      <header className="portal-top">
        <div className="wrap portal-bar">
          <div className="portal-brand">
            {shop?.logoUrl ? (
              <img className="portal-logo" src={shop.logoUrl} alt="" />
            ) : (
              <span className="portal-mark" aria-hidden="true"><Icon name="paw" size={20} /></span>
            )}
            <strong>{shop?.name ?? " "}</strong>
          </div>
          <nav>
            <Link className="btn sm quiet" href={`/agendar/?loja=${slug}`}><Icon name="calendar" size={16} /> Agendar</Link>
            <Link className="btn sm ghost" href={`/portal/?loja=${slug}`}><Icon name="users" size={16} /> Minha área</Link>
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
