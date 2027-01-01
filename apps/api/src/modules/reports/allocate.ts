/**
 * Reparte `total` entre itens na proporção de `weights`, em números inteiros (centavos).
 *
 * Usa o método dos maiores restos: cada item recebe o piso da sua cota proporcional e os
 * centavos que sobram para fechar `total` vão para os itens com maior resto (empate pelo
 * índice). Assim a soma das cotas é sempre `total`, mesmo quando a divisão não é exata.
 * Se todos os pesos forem zero, reparte igualmente entre os itens.
 */
export function allocateProportionally(weights: number[], total: number): number[] {
  if (weights.length === 0) return [];

  const sumWeights = weights.reduce((sum, w) => sum + w, 0);
  const effectiveWeights = sumWeights === 0 ? weights.map(() => 1) : weights;
  const effectiveSum = sumWeights === 0 ? weights.length : sumWeights;

  // Comparar restos inteiros evita que erros de ponto flutuante desfaçam um empate.
  const divisor = BigInt(effectiveSum);
  const numerators = effectiveWeights.map((w) => BigInt(w) * BigInt(total));
  const floors = numerators.map((n) => Number(n / divisor));
  let remaining = total - floors.reduce((sum, f) => sum + f, 0);

  const order = numerators
    .map((n, index) => ({ index, remainder: Number(n % divisor) }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);

  for (const { index } of order) {
    if (remaining === 0) break;
    floors[index] = (floors[index] ?? 0) + 1;
    remaining -= 1;
  }
  return floors;
}
