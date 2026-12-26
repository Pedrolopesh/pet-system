/** O transporte é cobrado por trecho (ida ou volta): o rótulo da tabela de preços diz isso, mesmo em nomes antigos. */
export function transportLabel(name: string): string {
  const base = name
    .replace(/\(\s*por dia\s*\)/gi, '')
    .replace(/\bida e volta\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (/por trecho/i.test(base)) return base;
  return `${base || 'Transporte'} (por trecho)`;
}
