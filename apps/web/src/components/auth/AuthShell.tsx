"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/Logo";
import { useBrandTheme } from "@/lib/brand";

/**
 * Moldura das telas de entrada. A loja não é conhecida antes do login, então o visual novo da
 * creche vale sempre: lado preto com a marca e o formulário à direita, com as cores pelos tokens.
 */
export function AuthShell({ children }: { children: ReactNode }) {
  useBrandTheme(null, ["creche"]);
  return (
    <main className="auth creche">
      <section className="auth-side" aria-hidden="true">
        <Link href="/" className="back">
          <Logo light />
        </Link>
        <div className="quote">
          <img src="/img/carrinho.webp" alt="" width={570} height={452} />
          <p>Agenda, caixa, estoque e pets no mesmo lugar.</p>
          <small>Para pet shops, creches e clínicas veterinárias.</small>
        </div>
      </section>
      <section className="auth-panel">
        <Link href="/" className="mobile-logo">
          <Logo light />
        </Link>
        <div className="auth-box">{children}</div>
      </section>
    </main>
  );
}
