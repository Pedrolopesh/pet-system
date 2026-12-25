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
  onChanged,
}: {
  petId: string;
  petName: string;
  turma: TurmaId | null;
  weightKg: number | null;
  /** Porte escolhido à mão (manda sobre o peso); null = a turma segue peso e idade. */
  currentSize: PetSize | null;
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
  async function save() {
    if (busy || badWeight || !dirty) return;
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
  return (
    <div className="turma-fix" role="group" aria-label={`Turma de ${petName}`}>
      <p className="turma-fix-titulo">
        Turma: <strong>{turma ? TURMA_LABEL[turma] : "sem turma"}</strong>
      </p>
      {!turma && <p className="turma-fix-dica">Informe o peso ou escolha a turma para este pet.</p>}
      <label className="field">
        <span>Escolher a turma</span>
        <select className="input" value={size} onChange={(e) => setSize(e.target.value as PetSize | "")}>
          <option value="">{turma || currentSize ? "Pelo peso e idade" : "Escolher a turma"}</option>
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
          onChange={(e) => setWeight(e.target.value)}
        />
      </label>
      {badWeight && <small className="turma-fix-erro">Use um peso entre 0,1 e 150 kg.</small>}
      <button type="button" className="btn ghost quadro-btn" disabled={busy || badWeight || !dirty} onClick={save}>
        Salvar turma
      </button>
    </div>
  );
}
