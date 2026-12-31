import { shortVaccineName, type VaccineStatus } from '@petsystem/contracts';

/** Vacina aplicada no pet (só o que a regra precisa). */
export type VaccineRow = { vaccine: string; appliedAt: Date; nextDoseAt: Date | null };

const DAY_MS = 86_400_000;
/** Vence "em breve" se faltam até 30 dias (o desenho pede 30, não 7). */
export const SOON_DAYS = 30;

const day = (d: Date): string => d.toISOString().slice(0, 10);
const diffDays = (to: string, from: string): number =>
  Math.round(
    (new Date(`${to}T00:00:00Z`).getTime() - new Date(`${from}T00:00:00Z`).getTime()) / DAY_MS,
  );

/** "02/12" a partir de AAAA-MM-DD. */
const dm = (iso: string): string => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/**
 * Situação da carteira para a entrada. Vale a última dose de cada vacina; entre as que têm próxima
 * dose marcada, manda a que vence primeiro (ou já venceu).
 */
export function vaccineStatus(rows: VaccineRow[], today: string): VaccineStatus {
  if (!rows.length)
    return {
      state: 'sem_registro',
      label: 'Sem carteira',
      vaccine: null,
      dueDay: null,
      days: null,
    };
  const latest = new Map<string, VaccineRow>();
  for (const r of rows) {
    const key = r.vaccine.trim().toLowerCase();
    const cur = latest.get(key);
    if (!cur || r.appliedAt > cur.appliedAt) latest.set(key, r);
  }
  const due = [...latest.values()]
    .filter((r) => r.nextDoseAt)
    .map((r) => ({
      vaccine: r.vaccine,
      dueDay: day(r.nextDoseAt!),
      days: diffDays(day(r.nextDoseAt!), today),
    }))
    .sort((a, b) => a.days - b.days);
  const first = due[0];
  if (!first)
    return { state: 'em_dia', label: 'Vacinas em dia', vaccine: null, dueDay: null, days: null };
  if (first.days < 0)
    return {
      state: 'vencida',
      label: `${shortVaccineName(first.vaccine)} vencida`,
      vaccine: first.vaccine,
      dueDay: first.dueDay,
      days: first.days,
    };
  if (first.days <= SOON_DAYS)
    return {
      state: 'vence_em_breve',
      label:
        first.days === 0
          ? `${first.vaccine} vence hoje`
          : first.days === 1
            ? `${first.vaccine} vence amanhã`
            : `${first.vaccine} vence em ${first.days} dias`,
      vaccine: first.vaccine,
      dueDay: first.dueDay,
      days: first.days,
    };
  return { state: 'em_dia', label: 'Vacinas em dia', vaccine: null, dueDay: null, days: null };
}

/** Texto do alerta de vacina vencida: "Antirrábica vencida desde 02/12 (há 13 dias)". */
export const expiredText = (s: VaccineStatus): string =>
  s.state === 'vencida' && s.dueDay && s.days !== null
    ? `${s.vaccine} vencida desde ${dm(s.dueDay)} (há ${-s.days} ${-s.days === 1 ? 'dia' : 'dias'})`
    : '';

/** "4 anos", "8 meses" ou "" sem data de nascimento. */
export function ageText(birth: Date | null, today: string): string {
  if (!birth) return '';
  const b = day(birth);
  let months =
    (Number(today.slice(0, 4)) - Number(b.slice(0, 4))) * 12 +
    (Number(today.slice(5, 7)) - Number(b.slice(5, 7)));
  if (Number(today.slice(8, 10)) < Number(b.slice(8, 10))) months -= 1;
  if (months < 0) return '';
  if (months < 12) return `${months} ${months === 1 ? 'mês' : 'meses'}`;
  const years = Math.floor(months / 12);
  return `${years} ${years === 1 ? 'ano' : 'anos'}`;
}

/** Converte "HH:mm" do dia local da loja em instante (o fuso do Brasil não tem horário de verão). */
export function atLocalTime(startOfDay: Date, hhmm: string): Date {
  const [h = '0', m = '0'] = hhmm.split(':');
  return new Date(startOfDay.getTime() + (Number(h) * 60 + Number(m)) * 60_000);
}

export function hhmmOf(date: Date, tz: string): string {
  return new Intl.DateTimeFormat('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: tz,
  }).format(date);
}
