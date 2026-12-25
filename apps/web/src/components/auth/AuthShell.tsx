"use client";

import type { PublicShopEntry } from "@petsystem/contracts";
import Link from "next/link";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Logo } from "@/components/Logo";
import { useBrandTheme } from "@/lib/brand";
import { useLojaDoCaminho } from "@/lib/loja";
import { ApiError } from "@/lib/http";
import { publicApi } from "@/lib/tutor";

/**
 * Qual loja o endereço pediu: nenhuma (`/entrar/`), o visual padrão (`/default/entrar/`), uma
 * creche que existe (`/ctd/entrar/`) ou um endereço que não leva a nenhuma loja. A mensagem do
 * último caso é a mesma para qualquer nome, para não revelar quais lojas existem.
 */
export type Entrada =
  | { estado: "nenhuma" | "padrao" | "carregando" | "inexistente" }
  | { estado: "falha"; tentar: () => void }
  | { estado: "loja"; slug: string; shop: PublicShopEntry };

const EntradaContext = createContext<Entrada>({ estado: "nenhuma" });
export const useEntrada = () => useContext(EntradaContext);

/**
 * Moldura das telas de entrada. Sem loja no endereço vale o visual novo da creche (lado preto com
 * a marca e o formulário à direita, cores pelos tokens). Com `/<loja>/entrar/`, a marca da loja
 * entra no lugar. O endereço só escolhe a marca: quem entra continua dependendo da sessão.
 */
export function AuthShell({ children }: { children: ReactNode }) {
  const loja = useLojaDoCaminho();
  const pedida = loja.doCaminho && !loja.padrao && !loja.invalido ? loja.slug : "";
  const [achada, setAchada] = useState<{ slug: string; shop: PublicShopEntry | null; falha: boolean } | null>(null);
  const [tentativa, setTentativa] = useState(0);

  // Só o 404 quer dizer "não existe". Rede fora, 429 e 500 pedem nova tentativa, não o aviso de endereço.
  useEffect(() => {
    if (!pedida) return;
    let vivo = true;
    publicApi.entry(pedida).then(
      (shop) => vivo && setAchada({ slug: pedida, shop, falha: false }),
      (e) => vivo && setAchada({ slug: pedida, shop: null, falha: !(e instanceof ApiError && e.status === 404) }),
    );
    return () => {
      vivo = false;
    };
  }, [pedida, tentativa]);
  const tentar = () => {
    setAchada(null);
    setTentativa((n) => n + 1);
  };

  const resposta = achada?.slug === pedida ? achada : null;
  const entrada: Entrada = loja.invalido
    ? { estado: "inexistente" }
    : loja.padrao
      ? { estado: "padrao" }
      : !pedida
        ? { estado: "nenhuma" }
        : !resposta
          ? { estado: "carregando" }
          : resposta.shop
            ? { estado: "loja", slug: pedida, shop: resposta.shop }
            : resposta.falha
              ? { estado: "falha", tentar }
              : { estado: "inexistente" };
  const shop = entrada.estado === "loja" ? entrada.shop : null;

  useBrandTheme(shop, shop?.businessTypes ?? ["creche"]);
  return (
    <EntradaContext.Provider value={entrada}>
      <main className="auth creche">
        <section className="auth-side" aria-hidden="true">
          <Link href="/" className="back">
            <Logo light />
          </Link>
          <div className="quote">
            <img src="/img/carrinho.webp" alt="" width={570} height={452} />
            <p>Vagas, transporte e diário do pet no mesmo lugar.</p>
            <small>Para creches de pets.</small>
          </div>
        </section>
        <section className="auth-panel">
          <Link href="/" className="mobile-logo">
            <Logo light />
          </Link>
          <div className="auth-box">{children}</div>
        </section>
      </main>
    </EntradaContext.Provider>
  );
}
