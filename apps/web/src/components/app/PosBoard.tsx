"use client";

import { fold } from "@/lib/search";
import type { Appointment, Category, Client, Employee, Payment, Product, Sale } from "@petsystem/contracts";
import { CATEGORIES, LABELS, parseMoney, PAYMENTS } from "@petsystem/contracts";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { Icon } from "@/components/Icon";
import { SaleReceipt } from "@/components/app/SaleReceipt";
import { Modal } from "@/components/Modal";
import { EmptyState, Skeletons } from "@/components/ui";
import { agendaApi, clientsApi, employeesApi, productsApi, salesApi } from "@/lib/api";
import { hhmm, minuteOfDay, toDay } from "@/lib/dates";
import { brl } from "@/lib/format";
import { friendly } from "@/lib/messages";
import { useToast } from "@/lib/toast";

type Line = { product: Product; qty: number };

export function PosBoard() {
  const toast = useToast();
  const params = useSearchParams();
  const router = useRouter();
  const [products, setProducts] = useState<Product[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [toBill, setToBill] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [category, setCategory] = useState<Category | "all">("all");
  const [cart, setCart] = useState<Line[]>([]);
  const [petId, setPetId] = useState("");
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [clientId, setClientId] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [payment, setPayment] = useState<Payment>("pix");
  const [discountText, setDiscountText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<Sale | null>(null);
  const [cartOpen, setCartOpen] = useState(false);

  useEffect(() => {
    Promise.all([productsApi.list(), clientsApi.list(), employeesApi.list(), agendaApi.list(toDay(new Date()))])
      .then(([p, c, e, a]) => {
        setProducts(p);
        setClients(c);
        const active = e.filter((x) => x.active);
        setEmployees(active);
        setEmployeeId(active.find((x) => x.role === "atendente" || x.role === "gerente")?.id ?? active[0]?.id ?? "");
        // Para cobrar: atendimentos de hoje que já começaram (em atendimento, prontos ou concluídos) e ainda sem venda.
        setToBill(a.filter((x) => !x.saleId && ["em_atendimento", "pronto", "concluido"].includes(x.status)));
      }, (err) => setError(friendly(err)))
      .finally(() => setLoading(false));
  }, []);

  // Veio da agenda com "Cobrar no caixa": já coloca o atendimento no carrinho.
  useEffect(() => {
    const id = params.get("atendimento");
    if (!id || loading) return;
    agendaApi.get(id).then((a) => {
      if (!a.saleId) addAppointment(a);
      router.replace("/app/vender/");
    }, (err) => toast(friendly(err), "error"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, loading]);

  const visible = useMemo(() => {
    const term = fold(q);
    return products.filter((p) => (category === "all" || p.category === category) && (!term || fold(p.name).includes(term)));
  }, [products, category, q]);
  const inCart = (p: Product) => cart.find((l) => l.product.id === p.id)?.qty ?? 0;
  const available = (p: Product) => (p.stock === null ? Infinity : p.stock - inCart(p));
  const subtotal = cart.reduce((s, l) => s + l.product.price * l.qty, 0);
  const discount = discountText.trim() ? parseMoney(discountText) : 0;
  const discountInvalid = discount === null || discount > subtotal;
  const total = subtotal - (discountInvalid ? 0 : (discount ?? 0));
  const items = cart.reduce((s, l) => s + l.qty, 0);
  const hasPackage = cart.some((l) => l.product.category === "servico" && (l.product.billingType === "pacote" || l.product.billingType === "mensal"));
  const clientPets = clients.find((c) => c.id === clientId)?.pets ?? [];

  const lowCount = products.filter((p) => p.stock !== null && p.stock <= p.minStock).length;
  const clientName = clients.find((c) => c.id === clientId)?.name ?? "Cliente avulso";
  const employeeName = employees.find((e) => e.id === employeeId)?.name ?? "";

  function novaVenda() {
    setCart([]);
    setAppointments([]);
    setDiscountText("");
    setClientId("");
    setPetId("");
    setError("");
    setQ("");
    setCategory("all");
  }
  function add(p: Product) {
    if (available(p) <= 0) return toast(`Sem estoque de ${p.name}.`, "error");
    setCart((c) => (c.some((l) => l.product.id === p.id) ? c.map((l) => (l.product.id === p.id ? { ...l, qty: l.qty + 1 } : l)) : [...c, { product: p, qty: 1 }]));
  }
  function change(line: Line, delta: number) {
    if (delta > 0 && available(line.product) <= 0) return;
    setCart((c) => c.map((l) => (l === line ? { ...l, qty: l.qty + delta } : l)).filter((l) => l.qty > 0));
    if (delta > 0) return;
    // Tirou o serviço do carrinho: o atendimento correspondente volta para "cobrar" e não sai como pago.
    setAppointments((all) => {
      let sobra = all.filter((a) => a.service.id === line.product.id).length - (line.qty + delta);
      return [...all].reverse().filter((a) => a.service.id !== line.product.id || sobra-- <= 0).reverse();
    });
  }
  function addAppointment(a: Appointment) {
    if (appointments.some((x) => x.id === a.id)) return;
    const service = products.find((p) => p.id === a.service.id);
    if (!service) return toast("O serviço deste atendimento está desativado.", "error");
    // Uma venda é de um tutor só: juntar o de outro trocaria o cliente sem ninguém perceber.
    const dono = appointments[0]?.client.id ?? (cart.length ? clientId : "");
    if (dono && dono !== a.client.id) return toast(`${a.pet.name} é de outro tutor. Feche esta venda antes de cobrar.`, "error");
    setAppointments((all) => [...all, a]);
    add(service);
    setClientId(a.client.id);
    if (a.employee) setEmployeeId(a.employee.id);
  }

  async function finish() {
    setError("");
    if (!employeeId) return setError("Escolha quem está atendendo.");
    if (discountInvalid) return setError("O desconto não pode ser maior que o subtotal. Corrija o valor do desconto.");
    if (hasPackage && !clientId) return setError("Pacote e plano precisam do cliente. Escolha o cliente da venda.");
    if (hasPackage && !petId) return setError("Escolha o pet que vai usar o pacote ou o plano.");
    setBusy(true);
    try {
      const sale = await salesApi.create({
        items: cart.map((l) => ({ productId: l.product.id, qty: l.qty })),
        clientId: clientId || null,
        employeeId,
        payment,
        discount: discount ?? 0,
        petId: hasPackage ? petId : null,
        appointmentIds: appointments.map((a) => a.id),
      });
      setProducts((all) => all.map((p) => {
        const l = cart.find((x) => x.product.id === p.id);
        return l && p.stock !== null ? { ...p, stock: p.stock - l.qty } : p;
      }));
      setToBill((all) => all.filter((a) => !appointments.some((x) => x.id === a.id)));
      setDone(sale);
      setCart([]);
      setAppointments([]);
      setDiscountText("");
      setClientId("");
      setPetId("");
      setCartOpen(false);
    } catch (err) {
      setError(friendly(err));
      productsApi.list().then(setProducts, () => null);
    } finally {
      setBusy(false);
    }
  }

  const pending = toBill.filter((a) => !appointments.some((x) => x.id === a.id));

  return (
    <div className="pos">
      <section className="catalog">
        {pending.length > 0 && (
          <div className="to-bill card rise">
            <strong><Icon name="calendar" size={18} /> Atendimentos de hoje para cobrar</strong>
            <div className="chips">
              {pending.map((a) => (
                <button key={a.id} className="chip" onClick={() => addAppointment(a)}>
                  {hhmm(minuteOfDay(a.startsAt))} · {a.pet.name} · {a.service.name}
                </button>
              ))}
            </div>
          </div>
        )}
        <header className="pos-head">
          <div className="search">
            <Icon name="search" size={18} />
            <input className="input" type="search" placeholder="Buscar produto ou serviço" aria-label="Buscar produto" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="pos-title">
            <h1>Vender</h1>
            <p>Produtos e serviços do balcão.</p>
          </div>
          <button type="button" className="btn ghost pos-new" onClick={novaVenda}><Icon name="plus" size={18} /> Nova venda</button>
        </header>
        <div className="pos-sec">
          <h2>Produtos</h2>
          {!loading && <span className="muted">{products.length} {products.length === 1 ? "item" : "itens"}{lowCount > 0 ? `, ${lowCount} acabando` : ""}. Toque em Adicionar.</span>}
        </div>
        <div className="chips scroll-x" role="group" aria-label="Categoria">
          <button className="chip" aria-pressed={category === "all"} onClick={() => setCategory("all")}>Tudo</button>
          {CATEGORIES.map((c) => (
            <button key={c} className="chip" aria-pressed={category === c} onClick={() => setCategory(c)}>{LABELS.category[c]}</button>
          ))}
        </div>
        {loading ? (
          <div className="prod-lista"><Skeletons count={7} height={64} /></div>
        ) : visible.length ? (
          <ul className="prod-lista">
            {visible.map((p, i) => {
              const low = p.stock !== null && p.stock <= p.minStock;
              const out = available(p) <= 0;
              return (
                <li key={p.id} className={`prod-linha rise${out ? " out" : ""}${inCart(p) ? " picked" : ""}`} style={{ "--i": Math.min(i, 12) } as CSSProperties}>
                  <div className="prod-info">
                    <strong className="name">{p.name}</strong>
                    {p.stock === null ? (
                      <small className="muted">{LABELS.category[p.category]}</small>
                    ) : low ? (
                      <small className="prod-baixo"><Icon name="alert" size={14} /> {available(p)} un., acabando</small>
                    ) : (
                      <small className="muted">{LABELS.category[p.category]}, {available(p)} un.</small>
                    )}
                  </div>
                  <button type="button" className="prod-add" disabled={out} aria-label={`Adicionar ${p.name}`} onClick={() => add(p)}>
                    {inCart(p) > 0 ? `Adicionar · ${inCart(p)} no carrinho` : "Adicionar"}
                  </button>
                  <span className="prod-preco num">{brl(p.price)}</span>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState icon="search" title="Nada encontrado" text="Tente outro nome ou outra categoria." />
        )}
      </section>

      <aside className={`cart card${cartOpen ? " open" : ""}`} aria-label="Carrinho">
        <button className="cart-toggle" aria-expanded={cartOpen} onClick={() => setCartOpen((o) => !o)}>
          <span><Icon name="cart" size={18} /> {items} {items === 1 ? "item" : "itens"}</span>
          <strong className="num">{brl(total)}</strong>
        </button>
        <div className="cart-body">
          <div className="pos-sec cart-sec"><h2>Carrinho</h2><span className="cart-count num">{items}</span></div>
          <div className="cart-who">
            <strong>{clientName}</strong>
            <span className="muted">Atendente: {employeeName || "escolha abaixo"}</span>
          </div>
          {appointments.length > 0 && (
            <p className="billing-note">
              <Icon name="calendar" size={16} /> Cobrando {appointments.length === 1 ? "o atendimento" : "os atendimentos"} de {appointments.map((a) => a.pet.name).join(", ")}
            </p>
          )}
          {cart.length ? (
            <ul className="lines">
              {cart.map((l) => (
                <li key={l.product.id}>
                  <div className="ln">
                    <strong>{l.product.name}</strong>
                    <small className="muted num">{brl(l.product.price)} cada</small>
                  </div>
                  <div className="stepper">
                    <button className="icon-btn" aria-label={`Tirar um ${l.product.name}`} onClick={() => change(l, -1)}><Icon name={l.qty === 1 ? "trash" : "minus"} size={16} /></button>
                    <span className="num">{l.qty}</span>
                    <button className="icon-btn" aria-label={`Mais um ${l.product.name}`} disabled={available(l.product) <= 0} onClick={() => change(l, 1)}><Icon name="plus" size={16} /></button>
                  </div>
                  <strong className="num sum">{brl(l.product.price * l.qty)}</strong>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon="cart" title="Carrinho vazio" text="Toque nos produtos ou num atendimento de hoje." />
          )}
          <div className="form">
            <label className="field"><span>Cliente</span>
              <select className="select" value={clientId} disabled={appointments.length > 0} onChange={(e) => { setClientId(e.target.value); setPetId(""); }}>
                <option value="">Cliente avulso</option>
                {clients.map((c) => <option key={c.id} value={c.id}>{c.name}{c.pets.length ? ` · ${c.pets.map((p) => p.name).join(", ")}` : ""}</option>)}
              </select>
            </label>
            {appointments.length > 0 && <small className="muted">Para trocar o cliente, tire os atendimentos do carrinho.</small>}
            {hasPackage && (
              <label className="field"><span>Pet que vai usar o pacote ou o plano</span>
                <select className="select" value={petId} onChange={(e) => setPetId(e.target.value)} aria-invalid={!petId}>
                  <option value="">{clientId ? "Escolha o pet" : "Escolha o cliente primeiro"}</option>
                  {clientPets.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </label>
            )}
            <label className="field"><span>Atendente</span>
              <select className="select" value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} required>
                {employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
              </select>
            </label>
            <div className="field">
              <span>Pagamento</span>
              <div className="pay" role="group" aria-label="Forma de pagamento">
                {PAYMENTS.map((p) => (
                  <button key={p} type="button" aria-pressed={payment === p} onClick={() => setPayment(p)}>{LABELS.payment[p]}</button>
                ))}
              </div>
            </div>
            <label className="field"><span>Desconto (R$)</span>
              <input className="input" inputMode="decimal" placeholder="0,00" aria-invalid={discountText !== "" && discountInvalid} value={discountText} onChange={(e) => setDiscountText(e.target.value)} />
            </label>
          </div>
          <dl className="totals">
            <div><dt>Subtotal</dt><dd className="num">{brl(subtotal)}</dd></div>
            {!!discount && !discountInvalid && <div><dt>Desconto</dt><dd className="num">− {brl(discount)}</dd></div>}
            <div className="grand"><dt>Total</dt><dd className="num">{brl(total)}</dd></div>
          </dl>
          {error && <p className="error" role="alert">{error}</p>}
          {!cart.length && (
            <p id="pos-vazio-msg" className="error com-icone" role="status"><Icon name="alert" size={16} />Adicione um item para fechar a venda</p>
          )}
          <button className="btn lg finish" disabled={!cart.length || busy} aria-describedby={!cart.length ? "pos-vazio-msg" : undefined} onClick={finish}>
            {busy ? "Fechando..." : `Fechar venda · ${brl(total)}`}
          </button>
        </div>
      </aside>

      <Modal
        open={done !== null}
        title="Venda concluída"
        onClose={() => setDone(null)}
        footer={
          <>
            <Link className="btn ghost" href="/app/vendas/">Ver vendas</Link>
            <button className="btn" autoFocus onClick={() => setDone(null)}>Nova venda</button>
          </>
        }
      >
        {done && <SaleReceipt sale={done} />}
      </Modal>
    </div>
  );
}
