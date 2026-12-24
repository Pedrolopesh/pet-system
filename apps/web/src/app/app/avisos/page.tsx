"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { AvisosCreche } from "@/components/creche/Avisos";

/** `?dia=AAAA-MM-DD` vem do Calendário ("Avisar tutores") e preenche a data. */
function Avisos() {
  const day = useSearchParams().get("dia") ?? "";
  return <AvisosCreche initialDay={/^\d{4}-\d{2}-\d{2}$/.test(day) ? day : ""} />;
}

export default function Page() {
  return (
    <Suspense>
      <Avisos />
    </Suspense>
  );
}
