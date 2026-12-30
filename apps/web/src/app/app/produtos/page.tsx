"use client";

import { menuAreasOn } from "@petsystem/contracts";
import { useRouter } from "next/navigation";
import { Suspense, useEffect } from "react";
import { ProductsBoard } from "@/components/app/ProductsBoard";
import { useSession } from "@/lib/session";

/** O cabeçalho ("Produtos", com a contagem e o Vender) mora na própria lista, que sabe os números. */
export default function Page() {
  const { me } = useSession();
  const router = useRouter();
  // PET-177: só de creche, sem Produtos ligada, o endereço vai para Hoje.
  const semProdutos = !!me && !menuAreasOn(me.shop.businessTypes, me.shop.menuOverrides).produtos;
  useEffect(() => {
    if (semProdutos) router.replace("/app/hoje/");
  }, [semProdutos, router]);
  if (semProdutos) return null;
  return (
    <Suspense>
      <ProductsBoard />
    </Suspense>
  );
}
