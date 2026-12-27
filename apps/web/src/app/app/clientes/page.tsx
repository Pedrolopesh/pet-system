"use client";

import { Suspense } from "react";
import { ClientsBoard } from "@/components/app/ClientsBoard";
import { PageHeader, useLayout } from "@/components/app/PageHeader";
import { PetsTutores } from "@/components/creche/PetsTutores";

export default function Page() {
  if (useLayout() === "creche") return <PetsTutores fichaAoLado />;
  return (
    <>
      <PageHeader title="Clientes e pets" subtitle="Tutores e pets cadastrados, com contato e histórico." />
      <Suspense>
        <ClientsBoard />
      </Suspense>
    </>
  );
}
