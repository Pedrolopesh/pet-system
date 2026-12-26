"use client";

import { MENU_AREA_LABELS, menuAreasOn, menuDefaults, type MenuArea, type Shop } from "@petsystem/contracts";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { accountApi } from "@/lib/api";
import { menuAreasOf } from "@/lib/menu";
import { friendly } from "@/lib/messages";
import { useToast } from "@/lib/toast";

/**
 * PET-143: "O que aparece no menu". Cada área opcional liga ou desliga na hora e o menu muda sem sair
 * da conta. Desligar só esconde: os dados e as permissões por pessoa ficam como estão. Hoje, Agenda,
 * Pets e Configurações não aparecem aqui porque não desligam.
 */
export function MenuSettingsCard({
  shop,
  canEdit,
  onSaved,
  open = true,
  onToggle,
}: {
  shop: Shop;
  canEdit: boolean;
  onSaved: () => Promise<void> | void;
  open?: boolean;
  onToggle?: () => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState<MenuArea | null>(null);
  const [error, setError] = useState("");
  const areas = menuAreasOf(shop.businessTypes);
  const on = menuAreasOn(shop.businessTypes, shop.menuOverrides);
  // "Recomendado" é o que o tipo de negócio da loja liga por padrão.
  const recomendadas = menuDefaults(shop.businessTypes);

  async function change(area: MenuArea, value: boolean) {
    setBusy(area);
    setError("");
    try {
      await accountApi.updateShop({ menuOverrides: { [area]: value } });
      await onSaved();
      toast(value ? `${MENU_AREA_LABELS[area]} aparece no menu.` : `${MENU_AREA_LABELS[area]} saiu do menu. Nada foi apagado.`);
    } catch (err) {
      setError(friendly(err));
    } finally {
      setBusy(null);
    }
  }

  const titulo = (
    <span className="acc-title">
      <h3>O que aparece no menu</h3>
      <p className="muted small">Cada loja vê primeiro o que usa. Ligue o resto quando precisar; desligar só esconde, não apaga nada.</p>
    </span>
  );

  return (
    <section className="card panel rise" id="menu">
      <header>
        {onToggle ? (
          <button type="button" className="acc-head" aria-expanded={open} onClick={onToggle}>
            {titulo}
            <Icon name="chevron" size={18} />
          </button>
        ) : (
          titulo
        )}
      </header>
      {open && (
        <div className="form-grid">
          {shop.isDemo && <p className="muted small full">Na demonstração o menu fica como está.</p>}
          <div className="menu-linhas full">
            {areas.map((a) => (
              <label key={a} className="menu-linha">
                <span className="menu-nome">{MENU_AREA_LABELS[a]}</span>
                {recomendadas[a] && <span className="badge ok">recomendado</span>}
                <input
                  type="checkbox"
                  disabled={!canEdit || busy !== null}
                  checked={on[a]}
                  onChange={(e) => void change(a, e.target.checked)}
                />
              </label>
            ))}
          </div>
          {error && (
            <p className="error full" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
