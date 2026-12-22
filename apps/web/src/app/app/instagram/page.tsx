"use client";

import { InstagramScreen } from "@/components/app/InstagramScreen";
import { PageHeader } from "@/components/app/PageHeader";

export default function Page() {
  return (
    <div className="instagram-page">
      <PageHeader
        title="Instagram"
        subtitle="Conexão com a conta da creche, fila para marcar e alerta de itens parados."
      />
      <InstagramScreen />
    </div>
  );
}
