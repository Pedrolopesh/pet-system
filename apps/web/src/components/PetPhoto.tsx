"use client";

import { PET_PHOTO_MAX_BYTES, PET_PHOTO_TYPES } from "@petsystem/contracts";
import { useRef, useState } from "react";
import { Icon } from "@/components/Icon";

const SPECIES_ICON = { cao: "🐶", gato: "🐱", outro: "🐾" } as const;

/** Foto do pet por link temporário; sem foto, o ícone padrão da espécie. */
export function PetAvatar({ photoUrl, species, name }: { photoUrl: string | null; species: keyof typeof SPECIES_ICON; name: string }) {
  if (photoUrl) {
    return <img className="pet-photo" src={photoUrl} alt={`Foto de ${name}`} width={56} height={56} />;
  }
  return <span className="pet-photo pet-photo-empty" aria-hidden="true">{SPECIES_ICON[species]}</span>;
}

/** Erro de formato ou tamanho antes de enviar; a API confere de novo. */
export function checkPetPhoto(file: { type: string; size: number }): string | null {
  if (!(PET_PHOTO_TYPES as readonly string[]).includes(file.type)) return "Use uma foto JPEG, PNG ou WebP.";
  if (file.size > PET_PHOTO_MAX_BYTES) return "A foto passa de 5 MB. Escolha uma menor.";
  return null;
}

/** Botão Enviar/Trocar foto. `onPick` envia o arquivo; erros voltam em `onError`. */
export function PetPhotoButton({ hasPhoto, petName, onPick, onError }: { hasPhoto: boolean; petName: string; onPick: (file: File) => Promise<void>; onError: (message: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  async function change(file: File | undefined) {
    if (input.current) input.current.value = "";
    if (!file) return;
    const problem = checkPetPhoto(file);
    if (problem) return onError(problem);
    setBusy(true);
    try {
      await onPick(file);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <input ref={input} type="file" hidden accept={PET_PHOTO_TYPES.join(",")} aria-label={`Foto de ${petName}`} onChange={(e) => void change(e.target.files?.[0])} />
      <button type="button" className="btn sm ghost pet-photo-btn" disabled={busy} onClick={() => input.current?.click()}>
        <Icon name="camera" size={16} /> {busy ? "Enviando…" : hasPhoto ? "Trocar foto" : "Enviar foto"}
      </button>
    </>
  );
}
