"use client";

import type { PublicShopEntry } from "@petsystem/contracts";
import Link from "next/link";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { PetPortrait } from "@/components/design";
import { Logo } from "@/components/Logo";
import { initials } from "@/lib/format";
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

/** Logo e nome da creche (ou o logo do Pet System quando o endereço não traz creche). */
export function Marca({ shop, light }: { shop: PublicShopEntry | null; light: boolean }) {
  const [falhou, setFalhou] = useState(false);
  if (!shop) return <Logo light={light} />;
  // Sem logo próprio: iniciais da loja, nunca o logo de outra creche (PET-271).
  const src = shop.logoUrl;
  return (
    <span className="auth-marca">
      {falhou || !src ? (
        <span className="auth-marca-mark" aria-hidden="true">
          {initials(shop.name)}
        </span>
      ) : (
        <img src={src} alt="" width={44} height={44} onError={() => setFalhou(true)} />
      )}
      <strong>{shop.name}</strong>
    </span>
  );
}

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
    // A leitura de entrada é a certa; se o servidor ainda não a tem (404), cai na leitura do agendamento.
    publicApi
      .entry(pedida)
      .catch((e: unknown) => (e instanceof ApiError && e.status === 404 ? publicApi.shop(pedida) : Promise.reject(e)))
      .then(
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

  useBrandTheme(shop, shop?.businessTypes ?? ["creche", "hotel"]);
  return (
    <EntradaContext.Provider value={entrada}>
      <main className="auth creche">
        <section className="auth-side" aria-hidden="true">
          {shop ? (
            <span className="back">
              <Marca shop={shop} light />
            </span>
          ) : (
            <Link href="/" className="back">
              <Logo light />
            </Link>
          )}
          <div className="quote">
            <h2>Entrar no Pet System</h2>
            <p>Painel da creche, agenda e portal do tutor.</p>
            <small>Entre com e-mail e senha ou com um código enviado por e-mail.</small>
          </div>
          <div className="auth-pets">
            <PetPortrait name="Bolinha" id="auth-1" size={120} />
            <PetPortrait name="Nina" id="auth-2" species="gato" size={120} />
            <PetPortrait name="Thor" id="auth-3" size={120} />
          </div>
        </section>
        <section className="auth-panel">
          {shop ? (
            <span className="mobile-logo">
              <Marca shop={shop} light={false} />
            </span>
          ) : (
            <Link href="/" className="mobile-logo">
              <Logo />
            </Link>
          )}
          <div className="auth-box">{children}</div>
          {shop && (
            <Link href="/" className="auth-pet-foot">
              Feito com Pet System
            </Link>
          )}
        </section>
      </main>
    </EntradaContext.Provider>
  );
}
