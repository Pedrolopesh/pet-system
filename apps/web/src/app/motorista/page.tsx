import type { Metadata } from "next";
import { Suspense } from "react";
import { MotoristaEntrar } from "@/components/motorista/MotoristaEntrar";

export const metadata: Metadata = { title: "Motorista", robots: { index: false } };

export default function Page() {
  return (
    <Suspense>
      <MotoristaEntrar />
    </Suspense>
  );
}
