"use client";

import { Suspense } from "react";
import { ClientsBoard } from "@/components/app/ClientsBoard";
import { PageHeader } from "@/components/app/PageHeader";

export default function Page() {
  return (
    <>
      <PageHeader title="Clientes e pets" subtitle="Tutores e pets cadastrados, com contato e histórico." />
      <Suspense>
        <ClientsBoard />
      </Suspense>
    </>
  );
}
