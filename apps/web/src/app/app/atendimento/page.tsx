"use client";

import { SupportBoard } from "@/components/app/SupportBoard";
import { PageHeader } from "@/components/app/PageHeader";

export default function Page() {
  return (
    <div className="atendimento-page">
      <PageHeader
        title="Atendimento"
        subtitle="Conversas dos tutores: o assistente responde o cadastro da creche; o que fica pendente é seu."
      />
      <SupportBoard />
    </div>
  );
}
