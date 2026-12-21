"use client";

import { MarketingBoard } from "@/components/app/MarketingBoard";
import { MarketingTips } from "@/components/app/MarketingTips";
import { EmptyState } from "@/components/ui";
import { useSession } from "@/lib/session";

export default function MarketingPage() {
  const { can } = useSession();
  // Marketing é decisão da loja: só dono e gerente. O servidor também barra (403); aqui só
  // evita mostrar uma tela que não funcionaria.
  if (!can("publishMarketing"))
    return (
      <EmptyState
        icon="alert"
        title="Marketing é com o dono e o gerente"
        text="Peça a eles para montar posts e ver as dicas da semana."
      />
    );
  return (
    <div className="stack-page">
      <MarketingTips />
      <MarketingBoard />
    </div>
  );
}
