import type { Sale } from "@petsystem/contracts";
import { LABELS } from "@petsystem/contracts";
import { Icon } from "@/components/Icon";
import { brl } from "@/lib/format";

/** Recibo da venda fechada: itens, e o subtotal e o desconto quando houve desconto. */
export function SaleReceipt({ sale }: { sale: Sale }) {
  return (
    <div className="receipt">
      <span className="ok-ic"><Icon name="check" size={30} /></span>
      <p className="muted">Venda #{sale.number} · {LABELS.payment[sale.payment]}</p>
      <p className="big num">{brl(sale.total)}</p>
      <ul>
        {sale.items.map((i) => (
          <li key={i.productId}><span>{i.qty}× {i.name}</span><span className="num">{brl(i.unitPrice * i.qty)}</span></li>
        ))}
      </ul>
      {sale.discount > 0 && (
        <ul>
          <li><span>Subtotal</span><span className="num">{brl(sale.total + sale.discount)}</span></li>
          <li><span>Desconto</span><span className="num">− {brl(sale.discount)}</span></li>
        </ul>
      )}
      {sale.client && <p className="muted">Cliente: {sale.client.name}</p>}
    </div>
  );
}
