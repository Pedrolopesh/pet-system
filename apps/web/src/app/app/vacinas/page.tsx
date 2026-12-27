"use client";

import { AvisosDeVacina } from "@/components/creche/AvisosDeVacina";
import { VacinasCreche } from "@/components/creche/VacinasCreche";

export default function Page() {
  return <VacinasCreche extra={<AvisosDeVacina />} />;
}
