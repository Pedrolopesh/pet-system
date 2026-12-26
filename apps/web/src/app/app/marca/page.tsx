"use client";

import type { Account } from "@petsystem/contracts";
import { useCallback, useEffect, useState } from "react";
import { BrandSettingsCard } from "@/components/app/BrandSettingsCard";
import { PageHeader } from "@/components/app/PageHeader";
import { Skeletons } from "@/components/ui";
import { accountApi } from "@/lib/api";
import { friendly } from "@/lib/messages";
import { useSession } from "@/lib/session";
import { soCreche } from "@/lib/theme";

export default function MarcaPage() {
  const { me, can, reload } = useSession();
  const [account, setAccount] = useState<Account | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => accountApi.get().then(setAccount, (e) => setError(friendly(e))), []);
  useEffect(() => {
    void load();
  }, [load]);
  return (
    <div className="cr">
      <PageHeader title={soCreche(me?.shop.businessTypes) ? "Marca da creche" : "Marca da loja"} subtitle="Logo, foto de capa e cor no app da equipe e no portal do tutor" />
      {error && (
        <p className="cr-error" role="alert">
          {error}
        </p>
      )}
      {!account ? (
        <Skeletons count={2} height={140} />
      ) : (
        <BrandSettingsCard
          shop={account.shop}
          canEdit={can("editBrand") && !me?.shop.isDemo}
          onSaved={async () => (await reload(), load())}
        />
      )}
    </div>
  );
}
