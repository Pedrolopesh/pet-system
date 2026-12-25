/** Texto para comparar em buscas: minúsculo e sem acento ("pacoca" acha "Paçoca"). */
export function fold(text: string | null | undefined): string {
  return (text ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}

/** Verdadeiro quando `text` contém `term`, sem diferenciar acento nem caixa. */
export function matches(text: string | null | undefined, term: string): boolean {
  return fold(text).includes(fold(term));
}
