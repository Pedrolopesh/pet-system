import type { DueVaccine } from '@petsystem/contracts';

const dmy = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;

export const addDays = (day: string, n: number): string =>
  new Date(Date.parse(`${day}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/**
 * Decide o que o tutor recebe hoje. Um e-mail por dia; só quando alguma vacina ainda não foi
 * avisada nos últimos `repeatDays` dias. Saindo, o e-mail leva todas as pendentes dele, para não
 * virar um e-mail por vacina.
 */
export function vaccinesToSend(
  due: DueVaccine[],
  history: { day: string; vaccinationIds: string[] }[],
  today: string,
  repeatDays: number,
): DueVaccine[] {
  if (history.some((h) => h.day === today)) return [];
  const since = addDays(today, -repeatDays);
  const recent = new Set(history.filter((h) => h.day > since).flatMap((h) => h.vaccinationIds));
  return due.some((v) => !recent.has(v.id)) ? due : [];
}

export function vaccineMailText(
  tutor: string,
  shopName: string,
  vaccines: DueVaccine[],
  link: string | null,
): string {
  const lines = vaccines.map(
    (v) =>
      `- ${v.pet.name}: ${v.vaccine}, ${v.overdue ? 'venceu' : 'vence'} em ${dmy(v.nextDoseAt)}`,
  );
  return [
    `Olá, ${tutor}!`,
    `Vacinas para colocar em dia:\n${lines.join('\n')}`,
    'Depois de aplicar, avise a creche para atualizar a carteira.',
    link ? `Área do tutor: ${link}` : `Veja a carteira no portal da ${shopName}.`,
  ].join('\n\n');
}
