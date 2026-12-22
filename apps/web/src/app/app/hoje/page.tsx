"use client";

import { Suspense } from "react";
import { HojeCreche } from "@/components/creche/Hoje";

export default function HojePage() {
  return (
    <Suspense>
      <HojeCreche />
    </Suspense>
  );
}
