"use client";

import type { Financial, FinancialLine } from "@petsystem/contracts";
import { FINANCIAL_LINES, LABELS } from "@petsystem/contracts";
import { useEffect, useState, type CSSProperties } from "react";
import { PageHeader } from "@/components/app/PageHeader";
import { BarChart } from "@/components/BarChart";
import { Icon } from "@/components/Icon";
import { StatCard } from "@/components/ui";
import { reportsApi } from "@/lib/api";
import { download, toCsv } from "@/lib/csv";
import { brl, dayLabel } from "@/lib/format";
import { friendly } from "@/lib/messages";

const PERIODS: { value: Financial["period"]; label: string }[] = [
  { value: "7", label: "7 dias" },
  { value: "30", label: "30 dias" },
  { value: "90", label: "90 dias" },
  { value: "mes", label: "Este mês" },
];

const LINE_ICONS: Record<FinancialLine, string> = {
  creche: "paw",
  hospedagem: "home",
  transporte: "arrow",
  venda: "cart",
};

export function FinanceiroPorServico() {
  const [period, setPeriod] = useState<Financial["period"]>("mes");
  const [result, setResult] = useState<{ period: Financial["period"]; data: Financial } | null>(null);
  const [error, setError] = useState("");
  const data = result?.period === period ? result.data : null;

  useEffect(() => {
    reportsApi.financial(period).then(
      (d) => setResult({ period, data: d }),
      (e) => setError(friendly(e)),
    );
  }, [period]);

  const lineRevenue = (line: FinancialLine) => data?.lines.find((l) => l.line === line)?.revenue ?? 0;
  const maxLine = Math.max(1, ...(data?.lines.map((l) => l.revenue) ?? [1]));

  function exportCsv() {
    if (!data) return;
    const rows: (string | number)[][] = [
      ["Financeiro"],
      ["Período", data.period === "mes" ? "Este mês" : `${data.period} dias`],
      [],
      ["Linha", "Receita (R$)"],
      ...FINANCIAL_LINES.map((l) => [LABELS.financialLine[l], (lineRevenue(l) / 100).toFixed(2).replace(".", ",")]),
      ["Total", (data.revenue / 100).toFixed(2).replace(".", ",")],
      [],
      ["Custo dos itens vendidos (R$)", (data.cost / 100).toFixed(2).replace(".", ",")],
      ["Lucro bruto (R$)", (data.grossProfit / 100).toFixed(2).replace(".", ",")],
      [],
      ["Dia", "Receita (R$)", "Vendas"],
      ...data.byDay.map((d) => [d.day, (d.revenue / 100).toFixed(2).replace(".", ","), d.sales]),
    ];
    download(`financeiro-${data.period}.csv`, toCsv(rows));
  }

  return (
    <div className="stack-page reports">
      <PageHeader title="Financeiro por serviço" subtitle="Quanto entrou em creche, hospedagem, transporte e vendas no período." />
      <div className="toolbar">
        <div className="chips" role="group" aria-label="Período">
          {PERIODS.map((p) => (
            <button key={p.value} className="chip" aria-pressed={period === p.value} onClick={() => setPeriod(p.value)}>
              {p.label}
            </button>
          ))}
        </div>
        <button className="btn ghost sm" disabled={!data} onClick={exportCsv}>
          <Icon name="download" size={16} /> Exportar CSV
        </button>
      </div>
      {error && <p className="error">{error}</p>}
      <div className="stats">
        {data ? (
          <>
            <StatCard icon="chart" label="Receita" value={brl(data.revenue)} hint="soma das linhas de baixo" />
            <StatCard
              index={1}
              icon="box"
              tone="info"
              label="Custo dos itens vendidos"
              value={brl(data.cost)}
              hint="custo registrado nas vendas"
            />
            <StatCard
              index={2}
              icon="sparkle"
              tone="ok"
              label="Lucro bruto"
              value={brl(data.grossProfit)}
              hint="receita − custo dos itens"
            />
          </>
        ) : (
          <div className="skeleton" style={{ height: 142 }} />
        )}
      </div>
      <section className="card panel rise">
        <h3>Receita por linha de serviço</h3>
        {data ? (
          <ul className="cats">
            {FINANCIAL_LINES.map((line, i) => (
              <li key={line}>
                <span>
                  <Icon name={LINE_ICONS[line] as "paw"} size={14} /> {LABELS.financialLine[line]}
                </span>
                <div className="track">
                  <span style={{ "--w": lineRevenue(line) / maxLine, "--i": i } as CSSProperties} />
                </div>
                <strong className="num">{brl(lineRevenue(line))}</strong>
              </li>
            ))}
          </ul>
        ) : (
          <div className="skeleton" style={{ height: 180 }} />
        )}
      </section>
      <section className="card panel rise">
        <h3>Receita por dia</h3>
        {data ? (
          <BarChart key={period} points={data.byDay} height={220} />
        ) : (
          <div className="skeleton" style={{ height: 260 }} />
        )}
      </section>
      {data && (
        <p className="muted small">
          <Icon name="alert" size={13} /> Sem despesas lançáveis nesta versão: o lucro bruto não é o resultado real do
          negócio. Período: {dayLabel(data.byDay[0]?.day ?? "")} até hoje.
        </p>
      )}
    </div>
  );
}
