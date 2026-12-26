import type { Metadata } from "next";
import { Abrir } from "./Abrir";

export const metadata: Metadata = { title: "Abrindo o Pet System", robots: { index: false } };

export default function Page() {
  return <Abrir />;
}
