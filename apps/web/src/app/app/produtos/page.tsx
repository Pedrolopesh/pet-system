"use client";

import { Suspense } from "react";
import { ProductsBoard } from "@/components/app/ProductsBoard";

/** O cabeçalho ("Produtos", com a contagem e o Vender) mora na própria lista, que sabe os números. */
export default function Page() {
  return (
    <Suspense>
      <ProductsBoard />
    </Suspense>
  );
}
