"use client";

import { AvisosDeVacina } from "@/components/creche/AvisosDeVacina";
import { PetsTutores } from "@/components/creche/PetsTutores";

export default function Page() {
  return <PetsTutores initialFilter="vacina_vencida" title="Vacinas" extra={<AvisosDeVacina />} />;
}
