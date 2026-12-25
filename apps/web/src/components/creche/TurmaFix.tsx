"use client";

import { PET_SIZES, SIZE_TURMA, TURMA_LABEL, type PetSize, type TurmaId } from "@petsystem/contracts";
import { useState } from "react";
import { crecheApi } from "@/lib/api";
import { friendly } from "@/lib/messages";
import { useToast } from "@/lib/toast";

/**
 * Corrige a turma do pet na própria tela (PET-120): escolhe a turma (porte) ou informa o peso.
 * Pet sem turma aparece com este controle e a dica.
 */
export function TurmaFix({
  petId,
  petName,
  turma,
  weightKg,
  currentSize,
  startOpen = false,
  readOnly = false,
  onChanged,
}: {
  petId: string;
  petName: string;
  turma: TurmaId | null;
  weightKg: number | null;
  /** Porte escolhido à mão (manda sobre o peso); null = a turma segue peso e idade. */
  currentSize: PetSize | null;
  /** Abre já com o seletor (dentro de um painel que a pessoa mesma abriu). */
  startOpen?: boolean;
  /** Em outro dia o quadro só mostra: a turma aparece, sem ação. */
  readOnly?: boolean;
  onChanged: (msg: string) => void;
}) {
  const toast = useToast();
  // "" = pelo peso e idade. Começa na escolha que já vale, para a tela não esconder o porte à mão.
  const [size, setSize] = useState<PetSize | "">(currentSize ?? "");
  const [weight, setWeight] = useState(weightKg === null ? "" : String(weightKg).replace(".", ","));
  const [busy, setBusy] = useState(false);
  const kg = weight.trim() === "" ? null : Number(weight.replace(",", "."));
  const badWeight = kg !== null && (!Number.isFinite(kg) || kg < 0.1 || kg > 150);
  const dirty = size !== (currentSize ?? "") || kg !== weightKg;
  const [aviso, setAviso] = useState("");
  async function save() {
    if (busy || badWeight) return;
    // Sem turma escolhida e sem peso, não há o que salvar: diz o que falta em vez de ficar parado.
    // Só quando não há nada a desfazer: com porte à mão ou peso salvo, "pelo peso e idade" manda size: null.
    if (size === "" && kg === null && currentSize === null && weightKg === null) {
      setAviso("Informe o peso do pet ou escolha a turma para salvar.");
      return;
    }
    if (!dirty) {
      setAviso("Nada mudou. Altere o peso ou a turma para salvar.");
      return;
    }
    setAviso("");
    setBusy(true);
    try {
      const r = await crecheApi.setSize(petId, {
        // "Pelo peso e idade" desfaz o porte à mão (size: null); sem mudança, não manda nada.
        ...(size !== (currentSize ?? "") ? { size: size === "" ? null : size } : {}),
        ...(kg !== weightKg ? { weightKg: kg } : {}),
      });
      onChanged(r.turma ? `${petName} ficou na turma ${TURMA_LABEL[r.turma]}.` : `${petName} segue sem turma.`);
    } catch (e) {
      toast(friendly(e), "error");
    } finally {
      setBusy(false);
    }
  }
  const [open, setOpen] = useState(startOpen);
  const nome = turma ? TURMA_LABEL[turma] : "sem turma";
  if (!open)
    return (
      <p className="turma-fix-linha" role="group" aria-label={`Turma de ${petName}`}>
        Turma: <strong>{nome}</strong>
        {!readOnly && (
          <>
            {" · "}
            <button type="button" className="cr-link turma-fix-abrir" onClick={() => setOpen(true)}>
              {turma ? "Trocar" : "Definir"}
            </button>
          </>
        )}
      </p>
    );
  return (
    <div className="turma-fix" role="group" aria-label={`Turma de ${petName}`}>
      <p className="turma-fix-titulo">
        Turma: <strong>{nome}</strong>
      </p>
      <label className="field">
        <span>Escolher a turma</span>
        <select className="input" value={size} onChange={(e) => (setSize(e.target.value as PetSize | ""), setAviso(""))}>
          <option value="">Pelo peso e idade</option>
          {PET_SIZES.map((s) => (
            <option key={s} value={s}>
              {TURMA_LABEL[SIZE_TURMA[s]]}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Peso (kg)</span>
        <input
          className="input"
          inputMode="decimal"
          value={weight}
          aria-invalid={badWeight}
          aria-describedby={`turma-dica-${petId}`}
          onChange={(e) => (setWeight(e.target.value), setAviso(""))}
        />
      </label>
      <small id={`turma-dica-${petId}`} className="turma-fix-dica">
        Com o peso, a turma é sugerida pelo porte.
      </small>
      {badWeight && <small className="turma-fix-erro">Use um peso entre 0,1 e 150 kg.</small>}
      {aviso && (
        <small className="turma-fix-erro" role="alert">
          {aviso}
        </small>
      )}
      <button type="button" className="btn quadro-btn turma-fix-salvar" disabled={busy || badWeight} onClick={save}>
        Salvar turma
      </button>
    </div>
  );
}
