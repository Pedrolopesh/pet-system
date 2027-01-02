"use client";

import type { DriverInvite } from "@petsystem/contracts";
import { driverInviteSchema } from "@petsystem/contracts";
import { useState, type FormEvent } from "react";
import { Icon } from "@/components/Icon";
import { Modal } from "@/components/Modal";
import { driversApi } from "@/lib/api";
import { friendly } from "@/lib/messages";
import { driverEntryUrl, driverWhatsappUrl } from "@/lib/motorista";
import { useSession } from "@/lib/session";

/**
 * Painel "Convidar pessoa" da Equipe (PET-170, tela 13) com o papel Motorista: nome e celular, e o
 * código de 6 números com o link do WhatsApp pronto. O envio é manual: a creche toca no link.
 * "Mandar um código novo" gera outro código e invalida o anterior.
 */
export function ConvidarMotorista({
  open,
  onClose,
  onInvited,
  initial,
}: {
  open: boolean;
  onClose: () => void;
  onInvited: () => void;
  /** Código recém-gerado para um motorista já cadastrado: o painel abre direto no resultado. */
  initial?: DriverInvite | null;
}) {
  const { me } = useSession();
  const [form, setForm] = useState({ name: "", phone: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  // `initial` só vale na montagem: quem usa o painel troca a `key` para abrir com outro código.
  const [result, setResult] = useState<DriverInvite | null>(initial ?? null);
  const slug = me?.shop.slug ?? "";

  async function copyLink(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setError("");
    } catch {
      setError("Não consegui copiar. Selecione o link e copie à mão, ou use o botão do WhatsApp.");
    }
  }

  function close() {
    setCopied(false);
    setResult(null);
    setError("");
    setForm({ name: "", phone: "" });
    onClose();
  }

  async function run(action: () => Promise<DriverInvite>) {
    setBusy(true);
    setError("");
    setCopied(false);
    try {
      setResult(await action());
      onInvited();
    } catch (err) {
      setError(friendly(err));
    } finally {
      setBusy(false);
    }
  }

  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    const parsed = driverInviteSchema.safeParse(form);
    if (!parsed.success) {
      setError(
        form.name.trim()
          ? "Digite o celular com DDD, 10 ou 11 números. Exemplo: (11) 98765-4321."
          : "Preencha o nome do motorista.",
      );
      return;
    }
    void run(() => driversApi.invite(parsed.data));
  };

  const entry =
    result && slug && typeof window !== "undefined"
      ? driverEntryUrl(window.location.origin, slug, result.phone, result.name)
      : "";
  const wa = result && entry ? driverWhatsappUrl(me?.shop.name ?? "creche", result.name, result.phone, result.code, entry) : "";

  return (
    <Modal open={open} title="Convidar pessoa" onClose={close}>
      {!result ? (
        <form className="convite-motorista" onSubmit={submit} noValidate>
          <label className="field">
            <span>Nome</span>
            <input
              className="input"
              maxLength={80}
              autoComplete="off"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </label>
          <label className="field">
            <span>Celular com DDD</span>
            <input
              className="input"
              inputMode="tel"
              autoComplete="off"
              placeholder="(11) 98765-4321" /* scan-allow: placeholder de telefone (dado falso) */
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
            <small className="muted">O convite vai pelo WhatsApp. O motorista entra com um código, sem senha.</small>
          </label>
          <div className="field">
            <span>Papel</span>
            <div className="chips" role="group" aria-label="Papel">
              <button type="button" className="chip active" aria-pressed="true">
                Motorista
              </button>
            </div>
          </div>
          <section className="card ve-motorista" aria-label="O que o motorista vê">
            <strong>O motorista vê</strong>
            <p>A rota do dia, com nome do pet, endereço, recado e previsão. Marca saí, peguei, entreguei e pular.</p>
            <p className="muted">Não vê preços, financeiro, fichas nem telefones dos tutores.</p>
          </section>
          {error && (
            <p className="error com-icone" role="alert">
              <Icon name="alert" size={16} /> {error}
            </p>
          )}
          <div className="convite-acoes">
            <button type="button" className="btn ghost" onClick={close}>
              Cancelar
            </button>
            <button type="submit" className="btn" disabled={busy}>
              {busy ? "Gerando..." : "Enviar convite"}
            </button>
          </div>
        </form>
      ) : (
        <div className="convite-motorista" aria-live="polite">
          <p>
            Código de <strong>{result.name}</strong> ({result.phoneMasked}). Vale por {Math.round(result.expiresInSeconds / 60)}{" "}
            minutos e só pode ser usado uma vez.
          </p>
          <p className="convite-codigo" aria-label={`Código ${result.code.split("").join(" ")}`}>
            {result.code.split("").map((d, i) => (
              <span key={i}>{d}</span>
            ))}
          </p>
          {wa ? (
            <a className="btn lg" href={wa} target="_blank" rel="noreferrer">
              <Icon name="chat" size={18} /> Mandar pelo WhatsApp
            </a>
          ) : (
            <p className="error com-icone" role="alert">
              <Icon name="alert" size={16} /> Defina o endereço da sua página em Configurações para montar o link do WhatsApp.
            </p>
          )}
          {entry && (
            <button type="button" className="btn ghost" onClick={() => void copyLink(entry)}>
              <Icon name="copy" size={16} /> {copied ? "Link copiado" : "Copiar link"}
            </button>
          )}
          <button type="button" className="btn ghost" disabled={busy} onClick={() => void run(() => driversApi.reissue(result.driverId))}>
            {busy ? "Gerando..." : "Mandar um código novo"}
          </button>
          {error && (
            <p className="error com-icone" role="alert">
              <Icon name="alert" size={16} /> {error}
            </p>
          )}
          <p className="muted small">Um código novo invalida o anterior.</p>
        </div>
      )}
    </Modal>
  );
}
