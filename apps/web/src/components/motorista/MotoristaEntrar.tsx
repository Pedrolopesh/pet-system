"use client";

import type { DriverRouteToday, PublicShop } from "@petsystem/contracts";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ClipboardEvent,
  type KeyboardEvent,
} from "react";
import { Icon } from "@/components/Icon";
import { MotoristaRota } from "@/components/motorista/MotoristaRota";
import { useBrandTheme } from "@/lib/brand";
import { useLoja } from "@/lib/loja";
import { friendly } from "@/lib/messages";
import { driverApi, driverToken, phoneForDisplay } from "@/lib/motorista";
import { publicApi } from "@/lib/tutor";
import { initials } from "@/lib/format";
import { CTD_THEME, hasCreche } from "@/lib/theme";

const DIGITS = 6;

/** Telefone e nome vêm no fragmento do link (`#t=...&n=...`), que não chega ao servidor. */
const noopSubscribe = () => () => {};

function readFragment(hash: string): { phone: string; name: string } {
  const params = new URLSearchParams(hash.slice(1));
  return { phone: (params.get("t") ?? "").replace(/\D/g, ""), name: params.get("n") ?? "" };
}

/**
 * Entrada do motorista (PET-170, tela 05): telefone mascarado, seis números e "Entrar". Depois de
 * entrar, o aparelho guarda a sessão própria e mostra só a rota do dia ("sem rota hoje" na V1).
 */
/** Logo da loja; se o arquivo não carregar, as iniciais do nome. */
function Marca({ src, name }: { src: string; name: string }) {
  const [falhou, setFalhou] = useState(false);
  if (falhou)
    return (
      <span className="motorista-marca" aria-hidden="true">
        {initials(name)}
      </span>
    );
  // O erro pode ter acontecido antes de o React ligar o onError (arquivo ausente já em cache).
  const conferir = (img: HTMLImageElement | null) => {
    if (img?.complete && img.naturalWidth === 0 && img.getAttribute("src")) img.decode?.().catch(() => setFalhou(true));
  };
  return <img ref={conferir} src={src} alt="" width={32} height={32} onError={() => setFalhou(true)} />;
}

export function MotoristaEntrar() {
  const loja = useLoja();
  const slug = loja.slug;
  const [shop, setShop] = useState<PublicShop | null>(null);
  const hash = useSyncExternalStore(noopSubscribe, () => window.location.hash, () => "");
  const who = useMemo(() => readFragment(hash), [hash]);
  const [reload, setReload] = useState(0);
  const [digits, setDigits] = useState<string[]>(Array(DIGITS).fill(""));
  const [failed, setFailed] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [askNew, setAskNew] = useState(false);
  const [route, setRoute] = useState<DriverRouteToday | null>(null);
  const [checking, setChecking] = useState(true);
  const cells = useRef<(HTMLInputElement | null)[]>([]);
  useBrandTheme(shop ?? undefined, shop?.businessTypes);

  useEffect(() => {
    if (!slug) return;
    publicApi.shop(slug).then(setShop, () => setShop(null));
  }, [slug]);

  // Confere a sessão guardada no aparelho; `reload` repete a conferência logo depois de entrar.
  useEffect(() => {
    let alive = true;
    void (async () => {
      await Promise.resolve();
      const token = slug ? driverToken.get(slug) : null;
      if (token) {
        try {
          const today = await driverApi.today(token);
          if (alive) setRoute(today);
        } catch {
          driverToken.clear(slug);
        }
      }
      if (alive) setChecking(false);
    })();
    return () => {
      alive = false;
    };
  }, [slug, reload]);

  const code = digits.join("");
  const set = (i: number, v: string) => {
    const next = [...digits];
    next[i] = v;
    setDigits(next);
    setFailed(false);
  };
  const onChange = (i: number, raw: string) => {
    const v = raw.replace(/\D/g, "").slice(-1);
    set(i, v);
    if (v && i < DIGITS - 1) cells.current[i + 1]?.focus();
  };
  const onKey = (i: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !digits[i] && i > 0) cells.current[i - 1]?.focus();
  };
  const onPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, DIGITS);
    if (!pasted) return;
    e.preventDefault();
    setDigits(Array.from({ length: DIGITS }, (_, i) => pasted[i] ?? ""));
    setFailed(false);
    cells.current[Math.min(pasted.length, DIGITS - 1)]?.focus();
  };

  async function enter() {
    if (code.length !== DIGITS || !who.phone) return;
    setBusy(true);
    setMessage("");
    try {
      const session = await driverApi.verify(slug, who.phone, code);
      driverToken.set(slug, session.token);
      setReload((n) => n + 1);
    } catch (err) {
      setFailed(true);
      setAskNew(false);
      setMessage(friendly(err));
    } finally {
      setBusy(false);
    }
  }

  const creche = hasCreche(shop?.businessTypes);
  const shopName = shop?.name ?? "";
  const first = who.name.trim().split(/\s+/)[0] ?? "";

  return (
    <div className={`motorista${creche ? " creche" : ""}`}>
      <header className="motorista-top">
        <Marca key={shop?.logoUrl ?? "padrao"} src={shop?.logoUrl ?? CTD_THEME.logo} name={shopName} />
        <span>
          <strong>{shopName.split(" - ")[0]}</strong>
          <small>{shopName}</small>
        </span>
      </header>
      <main className="motorista-corpo">
        {checking ? (
          <p className="muted">Carregando...</p>
        ) : route ? (
          <MotoristaRota
            token={driverToken.get(slug) ?? ""}
            initial={route}
            onExpired={() => {
              driverToken.clear(slug);
              setRoute(null);
            }}
          />
        ) : !slug || !who.phone ? (
          <section>
            <h1>Entrar como motorista</h1>
            <div className="motorista-erro" role="alert">
              <Icon name="alert" size={18} />
              <p>Abra o link que a creche mandou pelo WhatsApp. Ele traz o seu telefone e a creche certa.</p>
            </div>
          </section>
        ) : (
          <section>
            <h1>Entrar como motorista</h1>
            <p className="muted">
              {shopName.split(" - ")[0] || "A creche"} convidou você{first ? `, ${first}` : ""}, para ver a rota do dia. Digite o
              código de 6 números que chegou no WhatsApp {phoneForDisplay(who.phone)}.
            </p>
            <div className="motorista-codigo" role="group" aria-label="Código de 6 números">
              {digits.map((d, i) => (
                <input
                  key={i}
                  ref={(el) => {
                    cells.current[i] = el;
                  }}
                  className={`motorista-digito${failed ? " erro" : ""}`}
                  inputMode="numeric"
                  autoComplete={i === 0 ? "one-time-code" : "off"}
                  maxLength={1}
                  aria-label={`Número ${i + 1} de ${DIGITS}`}
                  aria-invalid={failed || undefined}
                  value={d}
                  onChange={(e) => onChange(i, e.target.value)}
                  onKeyDown={(e) => onKey(i, e)}
                  onPaste={onPaste}
                />
              ))}
            </div>
            {failed ? (
              <>
                <div className="motorista-erro" role="alert">
                  <Icon name="alert" size={18} />
                  <div>
                    <strong>Código errado ou vencido</strong>
                    <p>{message.includes("Sem conexão") ? message : "O código vale por 10 minutos e só uma vez. Peça um novo e digite os números que chegarem."}</p>
                  </div>
                </div>
                <button type="button" className="btn lg" onClick={() => setAskNew(true)}>
                  Mandar um código novo
                </button>
                {askNew && (
                  <p className="card motorista-aviso" role="status">
                    A creche gera o código novo e manda pelo WhatsApp. Avise por lá que o seu venceu e digite os números que chegarem
                    nesta mesma tela.
                  </p>
                )}
              </>
            ) : (
              <>
                <button type="button" className="btn lg" disabled={busy || code.length !== DIGITS} onClick={() => void enter()}>
                  {busy ? "Conferindo..." : "Entrar"}
                </button>
                <section className="card motorista-aviso">
                  <strong>Primeiro acesso</strong>
                  <p>
                    Depois de entrar, este celular fica conectado. Você vê só a rota do dia: nome do pet, endereço, recado e previsão.
                  </p>
                </section>
              </>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
