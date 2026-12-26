"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { areaLembrada, type Area } from "@/lib/install";
import { tokens } from "@/lib/http";

/** Para onde o ícone do app leva: a área em que a pessoa esteve por último; sem isso, quem tem login de equipe vai ao painel e o resto, ao portal. */
export function destinoDoIcone(area: Area | null, temLoginDaEquipe: boolean): "/app/" | "/portal/" {
  if (area) return area === "app" ? "/app/" : "/portal/";
  return temLoginDaEquipe ? "/app/" : "/portal/";
}

/** Endereço de entrada do aplicativo instalado (start_url do manifest). */
export function Abrir() {
  const router = useRouter();
  useEffect(() => {
    router.replace(destinoDoIcone(areaLembrada(), Boolean(tokens.refresh())));
  }, [router]);
  return <p className="muted small" style={{ padding: 24 }}>Abrindo o Pet System…</p>;
}
