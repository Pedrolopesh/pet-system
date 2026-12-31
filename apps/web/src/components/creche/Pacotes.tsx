"use client";

import type { PackageBalanceRow, Pacotes, PackageType } from "@petsystem/contracts";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/app/PageHeader";
import { PetPortrait } from "@/components/design";
import { Icon } from "@/components/Icon";
import { Skeletons } from "@/components/ui";
import { crecheApi } from "@/lib/api";
import { brl } from "@/lib/format";
import { friendly } from "@/lib/messages";
import { useToast } from "@/lib/toast";
import { ActionButton, Drawer } from "./Drawer";
import { PetPicker } from "./PetPicker";

const dm = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
const reais = (cents: number) =>
  (cents / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const parseReais = (v: string): number | null => {
  const n = Number(v.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) && v.trim() !== "" ? Math.round(n * 100) : null;
};
const typeName = (t: PackageType) => (t.kind === "diaria" ? "Diária avulsa" : t.name);

export function PacotesCreche() {
  const toast = useToast();
  const presetPet = useSearchParams().get("pet");
  const [data, setData] = useState<Pacotes | null>(null);
  const [error, setError] = useState("");
  const [onlyLow, setOnlyLow] = useState(false);
  const [sell, setSell] = useState<{ petId: string | null } | null>(presetPet ? { petId: presetPet } : null);

  const load = useCallback(
    () =>
      crecheApi.pacotes().then(
        (d) => (setData(d), setError("")),
        (e) => setError(friendly(e)),
      ),
    [],
  );
  useEffect(() => {
    void load();
  }, [load]);

  const low = data?.balances.filter((b) => b.state !== "ok") ?? [];
  const rows: PackageBalanceRow[] = onlyLow ? low : (data?.balances ?? []);
  const now = data ? new Date(data.now).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "";

  return (
    <div className="cr">
      <PageHeader
        title="Saldos de pacotes"
        subtitle={
          data
            ? `${data.activeCount} ${data.activeCount === 1 ? "pacote ativo" : "pacotes ativos"} · saldos de agora, ${now}`
            : undefined
        }
      >
        <Link className="btn ghost" href="/app/pacotes-e-transporte/">
          Preços e tipos de pacote
        </Link>
        <button type="button" className="btn" onClick={() => setSell({ petId: null })}>
          Vender ou renovar pacote
        </button>
      </PageHeader>
      {error && (
        <p className="cr-error" role="alert">
          {error}
        </p>
      )}
      {!data && !error && <Skeletons count={3} height={100} />}
      {data && (
        <div className="cr-pk-grid">
          <section className="cr-card" aria-labelledby="pk-bal">
            <header>
              <h3 id="pk-bal">Saldo de cada pet</h3>
              <div className="cr-chips">
                <button
                  type="button"
                  className={`cr-chip${!onlyLow ? " on" : ""}`}
                  aria-pressed={!onlyLow}
                  onClick={() => setOnlyLow(false)}
                >
                  Todos · <b>{data.balances.length}</b>
                </button>
                <button
                  type="button"
                  className={`cr-chip${onlyLow ? " on" : ""}`}
                  aria-pressed={onlyLow}
                  onClick={() => setOnlyLow(true)}
                >
                  Para renovar · <b>{low.length}</b>
                </button>
              </div>
            </header>
            {rows.length === 0 ? (
              <div className="cr-empty-box">
                <strong>{onlyLow ? "Nenhum saldo acabando" : "Nenhum pacote vendido ainda"}</strong>
                <p>{onlyLow ? "Todos os pacotes têm diárias de sobra." : "Use Vender pacote para começar."}</p>
              </div>
            ) : (
              <ul className="pk-cards">
                {rows.map((b) => {
                  const mensal = b.left === null || b.total === null;
                  const estado =
                    b.state === "zerado"
                      ? { texto: "Sem saldo", tom: "erro" }
                      : b.state === "acabando"
                        ? { texto: "Acabando", tom: "atencao" }
                        : { texto: "Em dia", tom: "sucesso" };
                  return (
                    <li key={b.petId} className="pk-card">
                      <div className="pk-card-top">
                        <span className="pk-card-who">
                          <strong>{b.petName}</strong>
                          <small>{b.tutorName}</small>
                        </span>
                        <PetPortrait name={b.petName} id={b.petId} breed={b.breed} {...(b.species ? { species: b.species } : {})} size={48} />
                      </div>
                      <p className="pk-card-pacote">
                        {b.packageName}
                        {b.expiresAt ? ` · vale até ${dm(b.expiresAt)}` : ""}
                      </p>
                      <div className="pk-card-saldo">
                        <b className="pk-card-numero">
                          {mensal ? "Mensal" : `${b.left} de ${b.total}`}
                        </b>
                        {!mensal && <small>{b.total === 1 ? "diária" : "diárias"}</small>}
                        <span className={`pk-card-estado ${estado.tom}`}>
                          <Icon name={estado.tom === "sucesso" ? "check" : estado.tom === "erro" ? "close" : "alert"} size={14} />
                          {estado.texto}
                        </span>
                      </div>
                      {!mensal && b.total !== null && b.total > 0 && (
                        <span className="pk-card-barra" aria-hidden="true">
                          {b.total <= 16 ? (
                            Array.from({ length: b.total }, (_, i) => (
                              <i key={i} className={i < (b.left ?? 0) ? `on ${b.state}` : ""} />
                            ))
                          ) : (
                            <i className={`cont ${b.state}`} style={{ width: `${Math.max(2, ((b.left ?? 0) / b.total) * 100)}%` }} />
                          )}
                        </span>
                      )}
                      {b.state !== "ok" && (
                        <button type="button" className="btn pk-card-renovar" onClick={() => setSell({ petId: b.petId })}>
                          Renovar pacote
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
          <section aria-labelledby="pk-types">
            <h3 id="pk-types">Tipos de pacote</h3>
            <div className="cr-stack">
              {data.types.length === 0 && (
                <div className="cr-empty-box">
                  <strong>Nenhum tipo de pacote</strong>
                  <p>Cadastre a diária e os pacotes em Produtos e serviços.</p>
                </div>
              )}
              {data.types.map((t) => (
                <article key={t.productId} className="cr-type">
                  <div>
                    <strong>{typeName(t)}</strong>
                    <small>
                      {t.kind === "diaria"
                        ? "1 diária"
                        : t.kind === "mensal"
                          ? `Mensal · vale ${t.validityDays} dias`
                          : `Vale ${t.validityDays ?? "—"} dias`}
                    </small>
                  </div>
                  <div>
                    <b>{brl(t.price)}</b>
                    <small>
                      {t.pets} {t.pets === 1 ? "pet usa" : "pets usam"}
                    </small>
                  </div>
                </article>
              ))}
              <p className="cr-sub">
                A diária desconta do pacote na entrada. Sem saldo, a visita fica como diária avulsa.
              </p>
            </div>
          </section>
        </div>
      )}
      <SellDrawer
        state={sell}
        types={data?.types.filter((t) => t.kind !== "diaria") ?? []}
        balances={data?.balances ?? []}
        today={data?.today ?? ""}
        onClose={() => setSell(null)}
        onDone={(msg) => {
          setSell(null);
          toast(msg, "ok");
          void load();
        }}
      />
    </div>
  );
}

function SellDrawer({
  state,
  types,
  balances,
  today,
  onClose,
  onDone,
}: {
  state: { petId: string | null } | null;
  types: PackageType[];
  balances: PackageBalanceRow[];
  today: string;
  onClose: () => void;
  onDone: (msg: string) => void;
}) {
  const toast = useToast();
  const [petId, setPetId] = useState<string | null>(null);
  const [petName, setPetName] = useState("");
  const [typeId, setTypeId] = useState<string | null>(null);
  const [price, setPrice] = useState<string | null>(null);
  // 07b: "Já pagou" ou "A receber" é só anotação; não gera cobrança.
  const [paid, setPaid] = useState<"pago" | "a_receber">("pago");
  // A forma de pagamento da venda continua sendo escolhida (alimenta o relatório por forma).
  const [payment, setPayment] = useState<"pix" | "credito" | "debito" | "dinheiro">("pix");
  const [busy, setBusy] = useState(false);
  const [courtesy, setCourtesy] = useState(false);

  const open = state !== null;
  const activePet = petId ?? state?.petId ?? null;
  useEffect(() => {
    if (!state?.petId) return;
    crecheApi.vagasPet(state.petId).then(
      (p) => setPetName(`${p.petName} · ${p.breed || "sem raça"} · tutor ${p.tutorName}`),
      () => setPetName(""),
    );
  }, [state?.petId]);

  const type = types.find((t) => t.productId === typeId) ?? types[0] ?? null;
  const charged = price === null ? (type ? type.price : 0) : (parseReais(price) ?? 0);
  const tooMuch = !!type && charged > type.price;
  // Valor apagado ou R$ 0,00 só passa como cortesia confirmada.
  const zeroed = !!type && !courtesy && charged === 0;

  // Saldo de agora do pet escolhido (sem pacote em vigor = 0) e o que ele passa a ter.
  const current = activePet ? balances.find((b) => b.petId === activePet) : undefined;
  const before = current && current.left !== null ? current.left : 0;
  const after = type && type.kind !== "mensal" ? before + (type.days ?? 0) : null;
  const until = type?.validityDays
    ? new Date(new Date(`${today || "1970-01-01"}T12:00:00Z`).getTime() + type.validityDays * 86_400_000).toLocaleDateString("pt-BR", { timeZone: "UTC" })
    : "Sem vencimento";
  const firstName = petName.split(" · ")[0] ?? "";

  const reset = () => {
    setCourtesy(false);
    setPetId(null);
    setPetName("");
    setTypeId(null);
    setPrice(null);
    setPaid("pago");
    setPayment("pix");
  };
  const close = () => {
    reset();
    onClose();
  };

  async function submit() {
    if (!activePet || !type || busy || tooMuch || zeroed) return;
    setBusy(true);
    try {
      const r = await crecheApi.sellPackage({
        petId: activePet,
        productId: type.productId,
        price: courtesy || price === null ? null : charged,
        courtesy,
        payment,
        paymentStatus: paid,
      });
      reset();
      onDone(
        type.kind === "mensal"
          ? `Mensal vendido para ${r.petName}.`
          : r.available === null
            ? `Pacote vendido para ${r.petName}.`
            : `Pacote vendido. ${r.petName} agora tem saldo de ${r.available} ${r.available === 1 ? "diária" : "diárias"}.`,
      );
    } catch (e) {
      toast(friendly(e), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Drawer
      open={open}
      title="Vender ou renovar pacote"
      onClose={close}
      footer={
        <>
          <button type="button" className="btn ghost" onClick={close}>
            Cancelar
          </button>
          <ActionButton
            busy={busy}
            disabled={!activePet || !type || tooMuch || zeroed}
            onClick={submit}
          >{`Confirmar venda · ${brl(charged)}`}</ActionButton>
        </>
      }
    >
      {activePet && petName ? (
        <div className="cr-split">
          <div>
            <h4>Pet</h4>
            <p>{petName}</p>
          </div>
          {!state?.petId && (
            <button
              type="button"
              className="cr-link"
              onClick={() => {
                setPetId(null);
                setPetName("");
              }}
            >
              Trocar
            </button>
          )}
        </div>
      ) : (
        <PetPicker
          onPick={(h) => {
            setPetId(h.petId);
            setPetName(`${h.petName} · ${h.breed || "sem raça"} · tutor ${h.tutorName}`);
          }}
        />
      )}
      <fieldset className="cr-choices">
        <legend>Pacote</legend>
        {types.length === 0 && <p className="cr-sub">Cadastre um pacote em Produtos e serviços antes de vender.</p>}
        {types.map((t) => (
          <label key={t.productId} className={type?.productId === t.productId ? "on" : ""}>
            <input
              type="radio"
              name="pk"
              checked={type?.productId === t.productId}
              onChange={() => {
                setTypeId(t.productId);
                setPrice(null);
              }}
            />
            <span>
              <strong>{t.name}</strong>
              <small>{t.validityDays ? `Vale ${t.validityDays} dias` : "Sem vencimento"}</small>
            </span>
            <b>{brl(t.price)}</b>
          </label>
        ))}
      </fieldset>
      <div className="cr-two">
        <label className="field">
          <span>Vale até</span>
          <input
            className="input"
            value={until}
            readOnly
          />
        </label>
        <label className="field">
          <span>Valor cobrado</span>
          <input
            className="input"
            inputMode="decimal"
            value={courtesy ? "0,00" : (price ?? (type ? reais(type.price) : ""))}
            disabled={courtesy}
            aria-invalid={tooMuch || zeroed}
            onChange={(e) => setPrice(e.target.value)}
          />
          <small className={tooMuch || zeroed ? "err" : ""} role={zeroed ? "alert" : undefined}>
            {tooMuch
              ? "Não pode passar do preço do pacote"
              : zeroed
                ? "O valor está zerado. Digite o valor cobrado ou marque Cortesia para vender sem cobrar."
                : "Mude aqui se houver desconto"}
          </small>
        </label>
        <label className="cr-check">
          <input type="checkbox" checked={courtesy} onChange={(e) => setCourtesy(e.target.checked)} />
          <span>Cortesia (vender sem cobrar)</span>
        </label>
      </div>
      <fieldset className="cr-choices">
        <legend>Pagamento</legend>
        {(
          [
            ["pago", "Já pagou", "Pix, cartão ou dinheiro"],
            ["a_receber", "A receber", "Fica anotado no pacote"],
          ] as const
        ).map(([v, l, hint]) => (
          <label key={v} className={paid === v ? "on" : ""}>
            <input type="radio" name="pk-pay" checked={paid === v} onChange={() => setPaid(v)} />
            <span>
              <strong>{l}</strong>
              <small>{hint}</small>
            </span>
          </label>
        ))}
        {paid === "pago" && (
          <div className="cr-daypick" role="group" aria-label="Forma de pagamento">
            {(
              [
                ["pix", "Pix"],
                ["credito", "Crédito"],
                ["debito", "Débito"],
                ["dinheiro", "Dinheiro"],
              ] as const
            ).map(([v, l]) => (
              <button
                key={v}
                type="button"
                aria-pressed={payment === v}
                className={`cr-day mini${payment === v ? " on" : ""}`}
                onClick={() => setPayment(v)}
              >
                <strong>{l}</strong>
              </button>
            ))}
          </div>
        )}
      </fieldset>
      {type && activePet && (
        <div className="cr-confirm">
          <p>Ao confirmar</p>
          <div>
            {type.kind === "mensal" ? (
              <>
                <span>Plano do pet</span>
                <b>Mensal, vale {type.validityDays} dias</b>
              </>
            ) : (
              <>
                <span>Saldo {firstName ? `de ${firstName}` : "do pet"}</span>
                <span data-testid="saldo-novo">
                  {before} → <b>{after} {after === 1 ? "diária" : "diárias"}</b>
                </span>
              </>
            )}
          </div>
        </div>
      )}
    </Drawer>
  );
}
