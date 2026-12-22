"use client";

import { Suspense } from "react";
import { PageHeader } from "@/components/app/PageHeader";
import { ProductsBoard } from "@/components/app/ProductsBoard";

export default function Page() {
  return (
    <>
      <PageHeader
        title="Produtos e serviços"
        subtitle="Cada item tem preço e forma de cobrança. Filtre por categoria ou linha do serviço."
      />
      <Suspense>
        <ProductsBoard />
      </Suspense>
    </>
  );
}
