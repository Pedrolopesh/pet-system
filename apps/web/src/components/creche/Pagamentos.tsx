"use client";

import { PAYMENT_METHOD_LABEL, type PaymentMethod, type RequestView } from "@petsystem/contracts";
import { useState, type FormEvent } from "react";
import { Modal } from "@/components/Modal";
import { crecheApi } from "@/lib/api";
import { brl } from "@/lib/format";
import { friendly } from "@/lib/messages";
import { useSession } from "@/lib/session";
import { useToast } from "@/lib/toast";

const dm = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
const total = (r: RequestView) => r.proposal && r.status === "confirmada" ? r.proposal.total : r.total;

/** PET-6: o que falta receber e o que já foi anotado. Só dono e gerente registram. */
export function Pagamentos({ items, today, onSaved }: { items: RequestView[]; today: string; onSaved: () => unknown }) {
  const { can } = useSession();
  const toast = useToast();
  const [item, setItem] = useState<RequestView | null>(null);
  const [form, setForm] = useState({ amount: "", day: today, method: "pix" as PaymentMethod, receipt: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [undoing, setUndoing] = useState<RequestView | null>(null);
  if (!items.length) return null;

  const open = (r: RequestView) => {
    setItem(r);
    setError("");
    setForm({ amount: (total(r) / 100).toFixed(2).replace(".", ","), day: today, method: "pix", receipt: "" });
  };

  async function undo() {
    if (!undoing || busy) return;
    setBusy(true);
    try {
      await crecheApi.desfazerPagamento(undoing.id);
      toast("Pagamento desfeito.", "ok");
      await onSaved();
    } catch (err) {
      toast(friendly(err), "error");
    } finally {
      setUndoing(null);
      setBusy(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!item || busy) return;
    const amount = Math.round(Number(form.amount.replace(/\./g, "").replace(",", ".")) * 100);
    if (!(amount > 0)) return setError("Diga o valor recebido.");
    if (form.receipt.trim().length < 3) return setError("Escreva o identificador do comprovante.");
    setBusy(true);
    setError("");
    try {
      await crecheApi.registrarPagamento(item.id, { amount, day: form.day, method: form.method, receipt: form.receipt });
      setItem(null);
      toast("Pagamento registrado.", "ok");
      await onSaved();
    } catch (err) {
      setError(friendly(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="cr-card" aria-label="Pagamentos">
      <h3>Pagamentos</h3>
      <ul className="tq-pagamentos">
        {items.map((r) => (
          <li key={r.id}>
            <span>
              <strong>{r.petName}</strong>
              <small>{r.title} · {brl(total(r))}</small>
            </span>
            {r.payment ? (
              <span className="tq-pago">
                <i className="cr-pill ok">Pago em {dm(r.payment.day)}</i>
                {can("manageShop") && (
                  <button type="button" className="btn sm ghost" aria-label={`Desfazer pagamento de ${r.petName}, ${r.title}`} onClick={() => setUndoing(r)}>
                    Desfazer
                  </button>
                )}
              </span>
            ) : can("manageShop") ? (
              <button type="button" className="btn sm ghost" aria-label={`Registrar pagamento de ${r.petName}, ${r.title}`} onClick={() => open(r)}>
                Registrar pagamento
              </button>
            ) : (
              <i className="cr-pill warn">Aguardando pagamento</i>
            )}
          </li>
        ))}
      </ul>
      <Modal
        open={undoing !== null}
        title="Desfazer pagamento"
        onClose={() => setUndoing(null)}
        footer={<button type="button" className="btn" disabled={busy} onClick={() => void undo()}>{busy ? "Desfazendo..." : "Desfazer pagamento"}</button>}
      >
        {undoing && <p>A anotação de {brl(undoing.payment?.amount ?? total(undoing))} de {undoing.petName} · {undoing.title} será apagada e o pedido volta a aguardar pagamento. Nenhum dinheiro é devolvido por aqui.</p>}
      </Modal>
      <Modal
        open={item !== null}
        title="Registrar pagamento"
        onClose={() => setItem(null)}
        footer={<button className="btn" form="pagamento-form" disabled={busy}>{busy ? "Registrando..." : "Registrar pagamento"}</button>}
      >
        {item && (
          <form id="pagamento-form" className="tq-pagamento-form" onSubmit={submit} noValidate>
            <p className="muted">{item.petName} · {item.title}. O dinheiro vai direto para a sua conta; aqui fica só a anotação.</p>
            <label className="field">
              <span>Valor recebido (R$)</span>
              <input className="input" inputMode="decimal" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
            </label>
            <label className="field">
              <span>Data do pagamento</span>
              <input className="input" type="date" max={today} value={form.day} onChange={(e) => setForm({ ...form, day: e.target.value })} />
            </label>
            <label className="field">
              <span>Forma</span>
              <select className="select" value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value as PaymentMethod })}>
                {Object.entries(PAYMENT_METHOD_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <label className="field">
              <span>Identificador do comprovante</span>
              <input className="input" maxLength={80} value={form.receipt} onChange={(e) => setForm({ ...form, receipt: e.target.value })} />
              <small className="muted">No Pix, o código da transação que aparece no comprovante.</small>
            </label>
            {error && <p className="cr-error" role="alert">{error}</p>}
          </form>
        )}
      </Modal>
    </section>
  );
}
