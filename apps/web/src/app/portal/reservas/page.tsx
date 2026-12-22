import type { Metadata } from "next";
import { Suspense } from "react";
import { TutorReservas } from "@/components/portal/TutorReservas";

export const metadata: Metadata = { title: "Reservas", robots: { index: false } };

export default function Page() {
  return (
    <Suspense>
      <TutorReservas />
    </Suspense>
  );
}
