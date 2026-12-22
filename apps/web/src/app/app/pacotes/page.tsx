"use client";

import { Suspense } from "react";
import { PacotesCreche } from "@/components/creche/Pacotes";

export default function Page() {
  return (
    <Suspense>
      <PacotesCreche />
    </Suspense>
  );
}
