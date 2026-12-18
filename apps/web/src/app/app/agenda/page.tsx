"use client";

import { Suspense } from "react";
import { AgendaBoard } from "@/components/app/AgendaBoard";
import { PageHeader } from "@/components/app/PageHeader";

export default function Page() {
  return (
    <>
      <PageHeader title="Agenda" subtitle="Os atendimentos do dia, por profissional." />
      <Suspense>
        <AgendaBoard />
      </Suspense>
    </>
  );
}
