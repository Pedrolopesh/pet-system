"use client";

import { RulesSettingsCard } from "@/components/app/RulesSettingsCard";
import { Skeletons } from "@/components/ui";
import { useSession } from "@/lib/session";

/** Regras da creche (ESTILO-A2 · 08): as mesmas regras de Configurações, numa tela só delas. */
export default function Page() {
  const { me, can } = useSession();
  if (!me) return <Skeletons count={3} height={120} />;
  return <RulesSettingsCard tela creche canEdit={can("manageShop") && !me.shop.isDemo} />;
}
