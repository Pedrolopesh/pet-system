"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { areaLembrada, type Area } from "@/lib/install";
import { tokens } from "@/lib/http";

/**
 * Para onde a entrada genérica leva (reserva para quem instalou antes do manifest por área):
 * login de equipe guardado vence; sem ele vale a última área; sem nenhum dos dois, null (a pessoa escolhe).
 */
export function destinoDoIcone(area: Area | null, temLoginDaEquipe: boolean): "/app/" | "/portal/" | null {
  if (temLoginDaEquipe) return "/app/";
  if (area) return area === "app" ? "/app/" : "/portal/";
  return null;
}

const noop = () => () => {};

export function Abrir() {
  const router = useRouter();
  // undefined = ainda no servidor/lendo o aparelho; null = sem pista, a pessoa escolhe.
  const destino = useSyncExternalStore(
    noop,
    () => destinoDoIcone(areaLembrada(), Boolean(tokens.refresh())) ?? "escolher",
    () => undefined,
  );
  useEffect(() => {
    if (destino && destino !== "escolher") router.replace(destino);
  }, [destino, router]);
  if (destino !== "escolher") return <p className="muted small" style={{ padding: 24 }}>Abrindo o Pet System…</p>;
  return (
    <main className="install-escolha" data-testid="escolha-area">
      <h1>Como você usa o Pet System?</h1>
      <Link className="btn" href="/entrar/">Sou da equipe</Link>
      <Link className="btn ghost" href="/portal/">Sou tutor</Link>
    </main>
  );
}
