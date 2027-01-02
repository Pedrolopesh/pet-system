"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** PET-283: o quadro do Hoje é o /app/. O endereço antigo redireciona, com a busca (?entrada=, ?visao=). */
export default function HojePage() {
  const router = useRouter();
  useEffect(() => {
    router.replace(`/app/${window.location.search}`);
  }, [router]);
  return null;
}
