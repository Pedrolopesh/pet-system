/** Texto para comparar em buscas: minúsculo e sem acento ("pacoca" acha "Paçoca"). */
export function fold(text: string | null | undefined): string {
  return (text ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}
