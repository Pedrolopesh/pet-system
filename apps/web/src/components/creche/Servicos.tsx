"use client";

import {
  type BillingType,
  MONTHLY_VALIDITY_DAYS,
  type Product,
  type ProductInput,
  type ServiceLine,
} from "@petsystem/contracts";
import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/app/PageHeader";
import { Skeletons } from "@/components/ui";
import { productsApi } from "@/lib/api";
import { brl } from "@/lib/format";
import { friendly } from "@/lib/messages";
import { useSession } from "@/lib/session";
import { useToast } from "@/lib/toast";
import { ActionButton, Drawer } from "./Drawer";

/** "servicos": diárias e pernoite. "pacotes": pacotes, mensais e transporte por trecho. */
type Mode = "servicos" | "pacotes";
const KINDS: Record<Mode, BillingType[]> = {
  servicos: ["diaria", "pernoite"],
  pacotes: ["pacote", "mensal", "transporte"],
};
const LINE_LABEL: Record<ServiceLine, string> = {
  creche: "Creche",
  hospedagem: "Hospedagem",
  transporte: "Transporte",
};
const HOW: Record<BillingType, string> = {
  diaria: "Por dia",
  pernoite: "Por noite",
  transporte: "Por trecho",
  pacote: "Pacote de diárias",
  mensal: "Mensal",
};
const reais = (c: number) => (c / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const parse = (v: string): number | null => {
  const n = Number(v.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) && v.trim() !== "" ? Math.round(n * 100) : null;
};

type Draft = {
  id: string | null;
  name: string;
  line: ServiceLine;
  billing: BillingType;
  price: string;
  online: boolean;
  slot: boolean;
  active: boolean;
  packageDays: string;
  validityDays: string;
};
const blank = (mode: Mode): Draft => ({
  id: null,
  name: "",
  line: mode === "servicos" ? "creche" : "transporte",
  billing: mode === "servicos" ? "diaria" : "transporte",
  price: "",
  online: true,
  slot: mode === "servicos",
  active: true,
  packageDays: "10",
  validityDays: "60",
});

export function ServicosCreche({ mode }: { mode: Mode }) {
  const toast = useToast();
  const { can } = useSession();
  const canEdit = can("manageShop");
  const [all, setAll] = useState<Product[] | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"todos" | ServiceLine>("todos");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    () =>
      productsApi.list({ category: "servico", includeInactive: true }).then(
        (l) => (setAll(l), setError("")),
        (e) => setError(friendly(e)),
      ),
    [],
  );
  useEffect(() => {
    void load();
  }, [load]);

  const rows = (all ?? []).filter((p) => p.billingType && KINDS[mode].includes(p.billingType));
  const count = (l: ServiceLine) => rows.filter((p) => p.serviceLine === l).length;
  const shown = rows.filter((p) => tab === "todos" || p.serviceLine === tab);
  const title = mode === "servicos" ? "Serviços e preços" : "Pacotes e transporte";

  const edit = (p: Product) =>
    setDraft({
      id: p.id,
      name: p.name,
      line: p.serviceLine ?? "creche",
      billing: p.billingType ?? "diaria",
      price: reais(p.price),
      online: p.onlineBooking,
      slot: p.occupiesSlot,
      active: p.active,
      packageDays: String(p.packageDays ?? ""),
      validityDays: String(p.validityDays ?? ""),
    });

  async function save(active = draft?.active) {
    if (!draft) return;
    if (!draft.name.trim()) return toast("Preencha o nome do serviço.", "error");
    const price = parse(draft.price);
    if (price === null) return toast("Informe o preço, por exemplo 80,00.", "error");
    const validity = draft.validityDays.trim();
    const validDays = /^\d+$/.test(validity) && +validity >= 1 && +validity <= 3650;
    if ((draft.billing === "mensal" && validity && !validDays) || (draft.billing === "pacote" && !draft.id && !validDays))
      return toast("A validade vai de 1 a 3650 dias. Digite só números, por exemplo 60.", "error");
    if (draft.billing === "pacote" && !draft.id && !/^\d+$/.test(draft.packageDays.trim()))
      return toast("Informe quantas diárias tem o pacote, só números, por exemplo 10.", "error");
    setBusy(true);
    try {
      if (draft.id) {
        await productsApi.update(draft.id, {
          name: draft.name,
          price,
          onlineBooking: draft.online,
          occupiesSlot: draft.slot,
          active,
          // Vazio volta ao valor de partida.
          ...(draft.billing === "mensal" ? { validityDays: validity ? Number(validity) : null } : {}),
        });
      } else {
        const body: ProductInput = {
          name: draft.name,
          category: "servico",
          price,
          cost: 0,
          stock: null,
          durationMinutes: draft.line === "transporte" ? 60 : 540,
          onlineBooking: draft.online,
          billingType: draft.billing,
          serviceLine: draft.line,
          occupiesSlot: draft.line !== "transporte" && draft.slot,
          ...(draft.billing === "pacote"
            ? { packageDays: Number(draft.packageDays), validityDays: Number(draft.validityDays) }
            : {}),
        };
        await productsApi.create(body);
      }
      toast("Serviço salvo.", "ok");
      setDraft(null);
      await load();
    } catch (e) {
      toast(friendly(e), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="cr">
      <PageHeader
        title={title}
        subtitle={
          mode === "servicos"
            ? "Creche e hospedagem, com preço por dia ou por noite"
            : "Pacotes de diárias, mensais e transporte por trecho"
        }
      >
        {canEdit ? (
          <button type="button" className="btn" onClick={() => setDraft(blank(mode))}>
            {mode === "servicos" ? "Novo serviço" : "Novo item"}
          </button>
        ) : (
          <span className="cr-pill">Só dono e gerente editam</span>
        )}
      </PageHeader>
      {error && (
        <p className="cr-error" role="alert">
          {error}
        </p>
      )}
      {!all ? (
        <Skeletons count={4} height={56} />
      ) : (
        <section className="cr-card">
          <div className="cal-layers" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "todos"}
              className={tab === "todos" ? "on" : ""}
              onClick={() => setTab("todos")}
            >
              Todos {rows.length}
            </button>
            {(["creche", "hospedagem", "transporte"] as ServiceLine[]).filter(count).map((l) => (
              <button
                key={l}
                type="button"
                role="tab"
                aria-selected={tab === l}
                className={tab === l ? "on" : ""}
                onClick={() => setTab(l)}
              >
                {LINE_LABEL[l]} {count(l)}
              </button>
            ))}
          </div>
          {shown.length === 0 ? (
            <p className="cr-sub">Nenhum item cadastrado aqui.</p>
          ) : (
            <table className="sv-table">
              <thead>
                <tr>
                  <th>Linha</th>
                  <th>Nome</th>
                  <th>Como cobra</th>
                  <th>Preço</th>
                  <th>Situação</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {shown.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <i className="cr-pill warn">{LINE_LABEL[p.serviceLine ?? "creche"]}</i>
                    </td>
                    <td>
                      <strong>{p.name}</strong>
                      {p.billingType === "pacote" && p.packageDays ? (
                        <small>
                          {" "}
                          · {p.packageDays} diárias, {p.validityDays} dias
                        </small>
                      ) : null}
                      {p.billingType === "mensal" && <small> · vale {p.validityDays} dias</small>}
                    </td>
                    <td>{HOW[p.billingType ?? "diaria"]}</td>
                    <td>
                      <b>{brl(p.price)}</b>
                    </td>
                    <td>
                      <i className={`cr-pill ${p.active ? "ok" : ""}`}>{p.active ? "Ativo" : "Pausado"}</i>
                    </td>
                    <td>
                      {canEdit && (
                        <button type="button" className="btn ghost sm" onClick={() => edit(p)}>
                          Editar
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="cr-sub">Preço de alta temporada ainda não existe: cada serviço tem um preço só.</p>
        </section>
      )}

      <Drawer
        open={!!draft}
        title={draft?.id ? "Editar" : mode === "servicos" ? "Novo serviço" : "Novo item"}
        onClose={() => setDraft(null)}
        footer={
          draft && (
            <>
              {draft.id && (
                <ActionButton className="btn ghost" busy={busy} onClick={() => void save(!draft.active)}>
                  {draft.active ? "Pausar" : "Reativar"}
                </ActionButton>
              )}
              <button type="button" className="btn ghost" onClick={() => setDraft(null)}>
                Cancelar
              </button>
              <ActionButton busy={busy} disabled={!draft.name.trim()} onClick={() => void save()}>
                Salvar
              </ActionButton>
            </>
          )
        }
      >
        {draft && (
          <div className="tq-stack">
            {!draft.id && mode === "servicos" && (
              <div className="tq-kind" role="radiogroup" aria-label="Linha">
                {(["creche", "hospedagem"] as ServiceLine[]).map((l) => (
                  <button
                    key={l}
                    type="button"
                    role="radio"
                    aria-checked={draft.line === l}
                    className={draft.line === l ? "on" : ""}
                    onClick={() => setDraft({ ...draft, line: l, billing: l === "creche" ? "diaria" : "pernoite" })}
                  >
                    {LINE_LABEL[l]}
                  </button>
                ))}
              </div>
            )}
            {!draft.id && mode === "pacotes" && (
              <div className="tq-kind" role="radiogroup" aria-label="Tipo">
                <button
                  type="button"
                  role="radio"
                  aria-checked={draft.billing === "transporte"}
                  className={draft.billing === "transporte" ? "on" : ""}
                  onClick={() => setDraft({ ...draft, line: "transporte", billing: "transporte", slot: false })}
                >
                  Transporte
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={draft.billing === "pacote"}
                  className={draft.billing === "pacote" ? "on" : ""}
                  onClick={() => setDraft({ ...draft, line: "creche", billing: "pacote", slot: true })}
                >
                  Pacote de diárias
                </button>
              </div>
            )}
            <label className="field">
              <span>Nome que o tutor vê</span>
              <input
                className="input"
                maxLength={80}
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              />
            </label>
            <label className="field">
              <span>Preço (R$)</span>
              <input
                className="input"
                inputMode="decimal"
                value={draft.price}
                onChange={(e) => setDraft({ ...draft, price: e.target.value })}
              />
            </label>
            {!draft.id && draft.billing === "pacote" && (
              <div className="cr-two">
                <label className="field">
                  <span>Diárias no pacote</span>
                  <input
                    className="input"
                    inputMode="numeric"
                    value={draft.packageDays}
                    onChange={(e) => setDraft({ ...draft, packageDays: e.target.value })}
                  />
                </label>
                <label className="field">
                  <span>Validade (dias)</span>
                  <input
                    className="input"
                    inputMode="numeric"
                    value={draft.validityDays}
                    onChange={(e) => setDraft({ ...draft, validityDays: e.target.value })}
                  />
                </label>
              </div>
            )}
            {draft.billing === "mensal" && (
              <label className="field">
                <span>Validade (dias)</span>
                <input
                  className="input"
                  inputMode="numeric"
                  placeholder={String(MONTHLY_VALIDITY_DAYS)}
                  value={draft.validityDays}
                  onChange={(e) => setDraft({ ...draft, validityDays: e.target.value })}
                />
                <small>Vale para as próximas vendas.</small>
              </label>
            )}
            <label className="tq-svc">
              <input
                type="checkbox"
                checked={draft.online}
                onChange={(e) => setDraft({ ...draft, online: e.target.checked })}
              />
              <span>
                <strong>Aparece para o tutor</strong>
                <small>Ligado: o tutor pode escolher no orçamento</small>
              </span>
            </label>
            {draft.line !== "transporte" && (
              <label className="tq-svc">
                <input
                  type="checkbox"
                  checked={draft.slot}
                  onChange={(e) => setDraft({ ...draft, slot: e.target.checked })}
                />
                <span>
                  <strong>Conta vaga</strong>
                  <small>Cada diária ocupa uma vaga do dia</small>
                </span>
              </label>
            )}
            {draft.id && (
              <p className="cr-sub">
                Situação: {draft.active ? "ativo" : "pausado"}. Pausar não mexe nas reservas já feitas.
              </p>
            )}
          </div>
        )}
      </Drawer>
    </div>
  );
}
