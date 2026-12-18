"use client";

import type { ReactNode } from "react";
import { useSession } from "@/lib/session";
import { layoutFor, type Layout } from "@/lib/theme";

/** Layout da loja logada (padrão enquanto a sessão não carrega). */
export function useLayout(): Layout {
  const { me } = useSession();
  return layoutFor(me?.shop.businessTypes);
}

/**
 * Cabeçalho do layout novo da creche: título, subtítulo e, à direita, as ações da tela.
 * Em loja sem creche não desenha nada: a tela fica como sempre foi.
 */
export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  if (useLayout() !== "creche") return null;
  return (
    <header className="page-head">
      <div>
        <h2>{title}</h2>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {children && <div className="page-actions">{children}</div>}
    </header>
  );
}
