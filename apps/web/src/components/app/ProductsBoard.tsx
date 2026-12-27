"use client";

import { fold } from "@/lib/search";
import type { BillingType, Category, Product, ServiceLine, StockAdjust } from "@petsystem/contracts";
import { BILLING_TYPES, CATEGORIES, LABELS, parseMoney, PERFORMER_ROLES, SERVICE_LINES, toMoneyInput } from "@petsystem/contracts";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { PageHeader } from "@/components/app/PageHeader";
import { PriceTag } from "@/components/design";
import { Icon } from "@/components/Icon";
import { Modal } from "@/components/Modal";
import { EmptyState, Skeletons } from "@/components/ui";
import { productsApi } from "@/lib/api";
import { brl } from "@/lib/format";
import { friendly } from "@/lib/messages";
import { type BillingForm, billingForm, billingPayload, billingSummary, EMPTY_BILLING, LINE_FOR } from "@/lib/services";
import { useSession } from "@/lib/session";
import { useToast } from "@/lib/toast";

const EMPTY = { name: "", category: "racao" as Category, price: "", cost: "", stock: "0", minStock: "0", duration: "60", online: false, performer: "" };

export function ProductsBoard() {
  const params = useSearchParams();
  const { can } = useSession();
  const manage = can("manageShop");
  const toast = useToast();
  const [list, setList] = useState<Product[] | null>(null);
  const [q, setQ] = useState("");
  const [category, setCategory] = useState<Category | "all">("all");
  const [line, setLine] = useState<ServiceLine | "all">("all");
  const [bill, setBill] = useState<BillingForm>(EMPTY_BILLING);
  const [onlyLow, setOnlyLow] = useState(params.get("baixo") === "1");
  const [showInactive, setShowInactive] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [formError, setFormError] = useState("");
  const [nameError, setNameError] = useState("");
  const [saving, setSaving] = useState(false);
  const [adjusting, setAdjusting] = useState<Product | null>(null);
  const [adj, setAdj] = useState({ qty: "1", reason: "entrada" as StockAdjust["reason"] });
  const [adjError, setAdjError] = useState("");

  useEffect(() => {
    productsApi.list({ includeInactive: true }).then(setList, (e) => toast(friendly(e), "error"));
  }, [toast]);

  const isLow = (p: Product) => p.stock !== null && p.stock <= p.minStock;
  const visible = useMemo(() => {
    const term = fold(q);
    return (list ?? []).filter(
      (p) =>
        (showInactive || p.active) &&
        (category === "all" || p.category === category) &&
        (category !== "servico" || line === "all" || p.serviceLine === line) &&
        (!onlyLow || isLow(p)) &&
        (!term || fold(p.name).includes(term)),
    );
  }, [list, q, category, line, onlyLow, showInactive]);
  const margin = (p: Product) => (p.price ? Math.round(((p.price - p.cost) / p.price) * 100) : 0);
  const replace = (p: Product) => setList((all) => all?.map((x) => (x.id === p.id ? p : x)) ?? null);

  function openForm(p?: Product) {
    setEditing(p ?? null);
    setForm(
      p
        ? { name: p.name, category: p.category, price: toMoneyInput(p.price), cost: toMoneyInput(p.cost), stock: String(p.stock ?? 0), minStock: String(p.minStock), duration: String(p.durationMinutes ?? 60), online: p.onlineBooking, performer: p.performerRole ?? "" }
        : EMPTY,
    );
    setBill(p ? billingForm(p) : EMPTY_BILLING);
    setFormError("");
    setNameError("");
    setFormOpen(true);
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    const name = form.name.trim();
    if (!name) return setNameError("Preencha o nome do produto.");
    setNameError("");
    const price = parseMoney(form.price);
    const cost = parseMoney(form.cost);
    if (price === null) return setFormError("Informe o preço no formato 12,90.");
    if (cost === null) return setFormError("Informe o custo no formato 12,90 (use 0 se não houver).");
    const service = form.category === "servico";
    const minStock = service ? 0 : Math.max(0, Math.trunc(Number(form.minStock) || 0));
    const durationMinutes = service ? Math.max(10, Math.trunc(Number(form.duration) || 60)) : null;
    const onlineBooking = service && form.online;
    const performerRole = service && form.performer ? (form.performer as (typeof PERFORMER_ROLES)[number]) : null;
    // Forma de cobrança e linha só existem nos serviços.
    const billing = service ? billingPayload(bill) : {};
    setSaving(true);
    setFormError("");
    try {
      if (editing) {
        replace(await productsApi.update(editing.id, { name,category: form.category, price, cost, minStock, durationMinutes, onlineBooking, performerRole, ...billing }));
        toast("Produto atualizado.");
      } else {
        const created = await productsApi.create({
          name,
          category: form.category,
          price,
          cost,
          stock: service ? null : Math.max(0, Math.trunc(Number(form.stock) || 0)),
          minStock,
          durationMinutes,
          onlineBooking,
          performerRole,
          ...billing,
        });
        setList((all) => [...(all ?? []), created].sort((a, b) => a.name.localeCompare(b.name)));
        toast(service ? "Serviço cadastrado. Ele já aparece na agenda." : "Produto cadastrado.");
      }
      setFormOpen(false);
    } catch (err) {
      setFormError(friendly(err));
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(p: Product) {
    try {
      const updated = await productsApi.update(p.id, { active: !p.active });
      replace(updated);
      setFormOpen(false);
      toast(updated.active ? "Produto reativado." : "Produto desativado. Ele some do caixa e da agenda.");
    } catch (err) {
      toast(friendly(err), "error");
    }
  }

  async function saveAdjust(e: FormEvent) {
    e.preventDefault();
    const p = adjusting!;
    const n = Math.trunc(Number(adj.qty));
    if (!n) return setAdjError("Informe uma quantidade.");
    const delta = adj.reason === "entrada" ? Math.abs(n) : adj.reason === "perda" ? -Math.abs(n) : n;
    try {
      const updated = await productsApi.adjust(p.id, { delta, reason: adj.reason });
      replace(updated);
      toast(`Estoque de ${p.name}: ${updated.stock} un.`);
      setAdjusting(null);
    } catch (err) {
      setAdjError(friendly(err));
    }
  }

  const set = (k: Exclude<keyof typeof EMPTY, "online">, v: string) => setForm((f) => ({ ...f, [k]: v }));

  // Quem está no mínimo (ou zerado) sobe para "Acabando". O mínimo vem do cadastro: nada de sugestão inventada.
  const acabando = visible.filter((p) => p.active && p.stock !== null && isLow(p));
  const emEstoque = visible.filter((p) => p.stock !== null && !acabando.includes(p));
  const servicos = visible.filter((p) => p.stock === null);
  const ativos = (list ?? []).filter((p) => p.active);
  const baixos = ativos.filter((p) => p.stock !== null && isLow(p)).length;
  const resumo = `${ativos.length} ${ativos.length === 1 ? "item" : "itens"}, ${baixos} acabando`;

  const row = (p: Product) => {
    const baixo = p.active && p.stock !== null && isLow(p);
    const detalhe =
      p.stock === null
        ? `${p.serviceLine ? `${LABELS.category[p.category]} · ${LABELS.serviceLine[p.serviceLine]}` : LABELS.category[p.category]}, ${p.durationMinutes ?? 60} min`
        : baixo
          ? `${p.stock === 0 ? "Acabou" : `${p.stock} un.`}${p.minStock > 0 ? `, peça ${p.stock === 0 ? "" : "mais "}${p.minStock}` : ""}`
          : `${LABELS.category[p.category]}, ${p.stock} un.`;
    return (
      <li key={p.id} className={`prod-row${p.active ? "" : " off"}`}>
        <div className="prod-info">
          {manage ? (
            <button type="button" className="prod-nome" title={p.name} aria-label={`Editar ${p.name}`} onClick={() => openForm(p)}>{p.name}</button>
          ) : (
            <strong className="prod-nome" title={p.name}>{p.name}</strong>
          )}
          <span className={`prod-sub${baixo ? " warn" : ""}`}>
            {baixo && <Icon name="alert" size={14} />}
            {detalhe}
            {!p.active && " · desativado"}
            {p.billingType ? ` · ${billingSummary(p)}` : ""}
          </span>
        </div>
        <span className="prod-margem num" data-hide-mobile>margem {margin(p)}%</span>
        <PriceTag value={brl(p.price)} />
        {manage && p.stock !== null && (
          <button className={`btn ghost sm prod-repor${baixo ? "" : " discreto"}`} aria-label={`Ajustar estoque de ${p.name}`} title="Repor ou ajustar o estoque" onClick={() => (setAdjusting(p), setAdj({ qty: "1", reason: "entrada" }), setAdjError(""))}><Icon name="restock" size={16} /> Repor estoque</button>
        )}
      </li>
    );
  };

  return (
    <div className="stack-page products">
      <PageHeader title="Produtos" subtitle={resumo}>
        <Link className="btn ghost" href="/app/vender/">
          <Icon name="cart" size={18} /> Vender
        </Link>
        {manage && (
          <button type="button" className="btn prod-novo-top" onClick={() => openForm()}><Icon name="plus" size={18} /> Novo produto</button>
        )}
      </PageHeader>
      <div className="toolbar">
        <div className="search">
          <Icon name="search" size={18} />
          <input className="input" type="search" placeholder="Buscar produto" aria-label="Buscar produto" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      <div className="prod-chips">
        <div className="chips scroll-x" role="group" aria-label="Categoria">
          <button className="chip" aria-pressed={category === "all"} onClick={() => setCategory("all")}>Tudo</button>
          {CATEGORIES.map((c) => <button key={c} className="chip" aria-pressed={category === c} onClick={() => setCategory(c)}>{LABELS.category[c]}</button>)}
        </div>
        <button type="button" className="chip prod-filtro" aria-label="Mais filtros" aria-expanded={filtersOpen} aria-pressed={onlyLow || showInactive} onClick={() => setFiltersOpen((o) => !o)}>
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M3 5h14M5.5 10h9M8 15h4" /></svg>
        </button>
      </div>
      {(filtersOpen || category === "servico") && (
        <div className="toolbar">
          {category === "servico" && (
            <div className="chips scroll-x" role="group" aria-label="Linha do serviço">
              <button className="chip" aria-pressed={line === "all"} onClick={() => setLine("all")}>Todas as linhas</button>
              {SERVICE_LINES.map((l) => <button key={l} className="chip" aria-pressed={line === l} onClick={() => setLine(l)}>{LABELS.serviceLine[l]}</button>)}
            </div>
          )}
          {filtersOpen && (
            <div className="chips scroll-x" role="group" aria-label="Mais filtros">
              <button className="chip" aria-pressed={onlyLow} onClick={() => setOnlyLow(!onlyLow)}><Icon name="alert" size={14} /> Estoque baixo</button>
              <button className="chip" aria-pressed={showInactive} onClick={() => setShowInactive(!showInactive)}>Mostrar desativados</button>
            </div>
          )}
        </div>
      )}
      <section className="prod-list" aria-label="Lista de produtos">
        {!list ? (
          <div style={{ padding: 20, display: "grid", gap: 10 }}><Skeletons count={8} height={44} /></div>
        ) : visible.length ? (
          <>
            {acabando.length > 0 && (
              <>
                <h3 className="prod-grupo warn">Acabando</h3>
                <ul className="prod-ul">{acabando.map(row)}</ul>
              </>
            )}
            {emEstoque.length > 0 && (
              <>
                <h3 className="prod-grupo">Em estoque</h3>
                <ul className="prod-ul">{emEstoque.map(row)}</ul>
              </>
            )}
            {servicos.length > 0 && (
              <>
                <h3 className="prod-grupo">Serviços</h3>
                <ul className="prod-ul">{servicos.map(row)}</ul>
              </>
            )}
          </>
        ) : list.length ? (
          <EmptyState icon="search" title="Nada com esses filtros" text="Tente outra busca ou limpe os filtros." />
        ) : (
          <EmptyState icon="box" title="Nenhum produto ainda" text="Cadastre produtos e serviços para vender e agendar.">
            {manage && <button className="btn sm" onClick={() => openForm()}>Cadastrar</button>}
          </EmptyState>
        )}
      </section>
      {manage && (
        <div className="prod-novo">
          <button className="btn" onClick={() => openForm()}><Icon name="plus" size={18} /> Novo produto</button>
        </div>
      )}

      <Modal
        open={formOpen}
        title={editing ? "Editar" : "Novo produto ou serviço"}
        onClose={() => setFormOpen(false)}
        footer={
          <>
            {editing && editing.stock !== null && <button className="btn ghost prod-repor-modal" type="button" onClick={() => (setFormOpen(false), setAdjusting(editing), setAdj({ qty: "1", reason: "entrada" }), setAdjError(""))}>Repor estoque</button>}
            {editing && <button className="btn quiet" type="button" onClick={() => toggleActive(editing)}>{editing.active ? "Desativar" : "Reativar"}</button>}
            <button className="btn" form="product-form" disabled={saving}>{saving ? "Salvando..." : "Salvar"}</button>
          </>
        }
      >
        <form id="product-form" className="form-grid" noValidate onSubmit={save}>
          <label className="field full"><span>Nome</span><input className="input" required maxLength={80} aria-invalid={!!nameError} value={form.name} onChange={(e) => { set("name", e.target.value); setNameError(""); }} />{nameError && <small className="error" role="alert">{nameError}</small>}</label>
          <label className="field"><span>Categoria</span>
            <select className="select" value={form.category} onChange={(e) => set("category", e.target.value)}>
              {CATEGORIES.map((c) => <option key={c} value={c}>{LABELS.category[c]}</option>)}
            </select>
          </label>
          <label className="field"><span>Preço (R$)</span><input className="input" inputMode="decimal" placeholder="0,00" required value={form.price} onChange={(e) => set("price", e.target.value)} /></label>
          <label className="field"><span>Custo (R$)</span><input className="input" inputMode="decimal" placeholder="0,00" required value={form.cost} onChange={(e) => set("cost", e.target.value)} /></label>
          {form.category === "servico" ? (
            <>
              <label className="field"><span>Forma de cobrança</span>
                <select
                  className="select"
                  value={bill.billingType}
                  onChange={(e) => {
                    const billingType = e.target.value as BillingType;
                    setBill((b) => ({ ...b, billingType, serviceLine: LINE_FOR[billingType] }));
                  }}
                >
                  {BILLING_TYPES.map((b) => <option key={b} value={b}>{LABELS.billingType[b]}</option>)}
                </select>
              </label>
              <label className="field"><span>Linha</span>
                <select className="select" value={bill.serviceLine} onChange={(e) => setBill((b) => ({ ...b, serviceLine: e.target.value as ServiceLine }))}>
                  {SERVICE_LINES.map((l) => <option key={l} value={l}>{LABELS.serviceLine[l]}</option>)}
                </select>
              </label>
              {bill.billingType === "pacote" && (
                <>
                  <label className="field"><span>Diárias no pacote</span><input className="input" type="number" min={1} max={365} step={1} required value={bill.packageDays} onChange={(e) => setBill((b) => ({ ...b, packageDays: e.target.value }))} /></label>
                  <label className="field"><span>Validade em dias</span><input className="input" type="number" min={1} max={3650} step={1} placeholder="Sem prazo" value={bill.validityDays} onChange={(e) => setBill((b) => ({ ...b, validityDays: e.target.value }))} /></label>
                </>
              )}
              {bill.billingType === "mensal" && (
                <label className="field"><span>Validade em dias</span><input className="input" type="number" min={1} max={3650} step={1} placeholder="30" value={bill.validityDays} onChange={(e) => setBill((b) => ({ ...b, validityDays: e.target.value }))} /></label>
              )}
              {bill.billingType === "mensal" && (
                <label className="field"><span>Dias por semana</span><input className="input" type="number" min={1} max={7} step={1} placeholder="Uso livre" value={bill.daysPerWeek} onChange={(e) => setBill((b) => ({ ...b, daysPerWeek: e.target.value }))} /></label>
              )}
              {bill.billingType === "transporte" && <p className="muted small full">O preço é por trecho: ida e volta são dois trechos.</p>}
              <label className="field"><span>Duração na agenda (min)</span><input className="input" type="number" min={10} max={720} step={5} value={form.duration} onChange={(e) => set("duration", e.target.value)} /></label>
              <label className="field"><span>Quem faz</span>
                <select className="select" value={form.performer} onChange={(e) => set("performer", e.target.value)}>
                  <option value="">Sem profissional (ex.: diária de creche)</option>
                  {PERFORMER_ROLES.map((r) => <option key={r} value={r}>{LABELS.role[r]}</option>)}
                </select>
              </label>
              <label className="check-row full">
                <input type="checkbox" checked={form.online} onChange={(e) => setForm((f) => ({ ...f, online: e.target.checked }))} />
                Disponível no agendamento online
              </label>
            </>
          ) : (
            <>
              {!editing && <label className="field"><span>Estoque inicial</span><input className="input" type="number" min={0} step={1} value={form.stock} onChange={(e) => set("stock", e.target.value)} /></label>}
              <label className="field"><span>Estoque mínimo</span><input className="input" type="number" min={0} step={1} value={form.minStock} onChange={(e) => set("minStock", e.target.value)} /></label>
            </>
          )}
          {formError && <p className="error full" role="alert">{formError}</p>}
        </form>
      </Modal>

      <Modal open={adjusting !== null} title="Ajustar estoque" onClose={() => setAdjusting(null)} footer={<button className="btn" form="adjust-form">Confirmar ajuste</button>}>
        {adjusting && (
          <form id="adjust-form" className="form-grid" onSubmit={saveAdjust}>
            <p className="full"><strong>{adjusting.name}</strong><br /><span className="muted">Estoque atual: {adjusting.stock} un.</span></p>
            <div className="field full">
              <span>Motivo</span>
              <div className="chips" role="group" aria-label="Motivo">
                {(["entrada", "perda", "correcao"] as const).map((r) => (
                  <button key={r} type="button" className="chip" aria-pressed={adj.reason === r} onClick={() => setAdj({ ...adj, reason: r })}>
                    {r === "entrada" ? "Entrada (compra)" : r === "perda" ? "Perda / avaria" : "Correção (+/−)"}
                  </button>
                ))}
              </div>
            </div>
            <label className="field full">
              <span>Quantidade</span>
              <input className="input" type="number" step={1} min={adj.reason === "correcao" ? undefined : 1} required value={adj.qty} onChange={(e) => setAdj({ ...adj, qty: e.target.value })} />
              {adj.reason === "correcao" && <small className="muted">Use número negativo para tirar do estoque.</small>}
            </label>
            {adjError && <p className="error full" role="alert">{adjError}</p>}
          </form>
        )}
      </Modal>
    </div>
  );
}
