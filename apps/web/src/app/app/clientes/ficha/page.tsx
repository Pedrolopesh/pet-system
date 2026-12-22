"use client";

import { Suspense } from "react";
import { FichaPet } from "@/components/creche/FichaPet";

export default function Page() {
  return (
    <Suspense>
      <FichaPet />
    </Suspense>
  );
}
