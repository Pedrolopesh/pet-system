import type { InstagramQueueItem } from "@petsystem/contracts";
import { describe, expect, it } from "vitest";

import { filterPets, petOptions, staleCount } from "@/lib/instagram";

const pets = [
  { id: "a", name: "Ana", email: "a@exemplo.com", phone: "", notes: "", createdAt: "", pets: [
    { id: "p1", name: "Bidu", species: "cao" as const },
    { id: "p2", name: "Rex", species: "cao" as const },
  ] },
  { id: "b", name: "Beto", email: "b@exemplo.com", phone: "", notes: "", createdAt: "", pets: [
    { id: "p3", name: "Mel", species: "gato" as const },
  ] },
] as unknown as Parameters<typeof petOptions>[0];

const item = (stale: boolean): InstagramQueueItem => ({
  id: "i",
  kind: "story",
  externalId: "1",
  permalink: null,
  caption: "",
  publishedAt: null,
  importedAt: "",
  media: [],
  stale,
});

describe("fila do Instagram", () => {
  it("lista os pets com o tutor e busca por um ou outro", () => {
    expect(petOptions(pets).map((p) => `${p.name}/${p.tutor}`)).toEqual(["Bidu/Ana", "Rex/Ana", "Mel/Beto"]);
    expect(filterPets(petOptions(pets), "mel").map((p) => p.id)).toEqual(["p3"]);
    expect(filterPets(petOptions(pets), "ana")).toHaveLength(2);
    expect(filterPets(petOptions(pets), "  ")).toHaveLength(3);
  });

  it("só conta os parados há mais de 2h para o alerta", () => {
    expect(staleCount([item(false), item(true), item(true)])).toBe(2);
    expect(staleCount([])).toBe(0);
  });
});