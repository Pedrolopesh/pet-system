import type { BusinessType } from '@petsystem/contracts';
import { describe, expect, it } from 'vitest';

import type { Env } from '../../config/env.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import { SAMPLE_EMPLOYEES } from './catalog-data.js';
import { SampleDataService } from './sample-data.service.js';

type Row = Record<string, unknown>;

/**
 * A seed só toca o banco no fim, num $transaction com os createMany já montados. Com um Prisma
 * falso que guarda os dados, o teste confere a agenda sem subir banco.
 */
async function fill(types: BusinessType[], seed = 7) {
  const created = new Map<string, Row[]>();
  const model = (name: string) => ({
    createMany: ({ data }: { data: Row[] }) => {
      created.set(name, data);
      return Promise.resolve({ count: data.length });
    },
  });
  const prisma = {
    $transaction: () => Promise.resolve(undefined),
    shop: { update: () => Promise.resolve({}) },
    ...Object.fromEntries(
      [
        'employee',
        'product',
        'client',
        'pet',
        'sale',
        'saleItem',
        'appointment',
        'medicalRecord',
        'prescriptionItem',
        'vaccination',
        'note',
        'stockMovement',
        'supportConversation',
        'supportMessage',
      ].map((m) => [m, model(m)]),
    ),
  };
  const env = { SHOP_TIMEZONE: 'America/Sao_Paulo' } as unknown as Env;
  const service = new SampleDataService(
    prisma as unknown as PrismaService,
    env,
  );
  await service.fill('shop-1', new Date('2026-12-18T12:00:00-03:00'), types, seed);
  return {
    appointments: created.get('appointment') ?? [],
    employees: created.get('employee') ?? [],
    products: created.get('product') ?? [],
  };
}

/** Pares (pet, serviço) com atendimentos a menos de 30 minutos de distância. */
function repetidosEmMenosDe30Min(rows: Row[]): string[] {
  const porPar = new Map<string, Date[]>();
  for (const a of rows) {
    const chave = `${String(a.petId)}|${String(a.serviceId)}`;
    const lista = porPar.get(chave) ?? [];
    lista.push(a.startsAt as Date);
    porPar.set(chave, lista);
  }
  const ruins: string[] = [];
  for (const [chave, horarios] of porPar) {
    horarios.sort((x, y) => x.getTime() - y.getTime());
    for (let i = 1; i < horarios.length; i++) {
      if (horarios[i]!.getTime() - horarios[i - 1]!.getTime() < 30 * 60_000)
        ruins.push(`${chave}: ${horarios[i - 1]!.toISOString()} e ${horarios[i]!.toISOString()}`);
    }
  }
  return ruins;
}

describe('agenda de demonstração da creche (PET-65)', () => {
  it('loja de demonstração (os três tipos): a agenda não tem eventos de clínica', async () => {
    const { appointments, employees } = await fill(['petshop', 'creche', 'clinica']);
    const vet = employees.find(
      (e) => e.name === SAMPLE_EMPLOYEES.find((x) => x.role === 'veterinario')!.name,
    )!;
    expect(vet).toBeTruthy();
    const daClinica = appointments.filter((a) => a.employeeId === vet.id);
    expect(daClinica).toHaveLength(0);
  });

  it('loja de demonstração: nenhum pet repete o mesmo serviço em horários a menos de 30 minutos', async () => {
    const { appointments } = await fill(['petshop', 'creche', 'clinica']);
    expect(appointments.length).toBeGreaterThan(0);
    expect(repetidosEmMenosDe30Min(appointments)).toEqual([]);
  });

  it('a creche continua na agenda: só a diária, sem profissional', async () => {
    const { appointments, products, employees } = await fill(['petshop', 'creche', 'clinica']);
    const diarias = products.filter(
      (p) => p.category === 'servico' && ['Diária de Creche', 'Meia Diária de Creche'].includes(String(p.name)),
    );
    const ids = new Set(diarias.map((p) => p.id));
    const daCreche = appointments.filter((a) => ids.has(String(a.serviceId)));
    expect(daCreche.length).toBeGreaterThan(0);
    expect(daCreche.every((a) => a.employeeId === null)).toBe(true);
    expect(employees.some((e) => e.name === 'Caio Martins')).toBe(true); // banho e tosa continuam
  });

  it('loja só de clínica: a agenda continua com o veterinário, igual hoje', async () => {
    const { appointments, employees } = await fill(['clinica']);
    const vet = employees.find((e) => e.role === 'veterinario' || String(e.name).includes('Helena'))!;
    expect(appointments.filter((a) => a.employeeId === vet.id).length).toBeGreaterThan(0);
  });

  it('loja só de pet shop: banho e tosa continuam na agenda e sem clínica', async () => {
    const { appointments, employees } = await fill(['petshop']);
    expect(employees.some((e) => e.role === 'veterinario')).toBe(false);
    expect(appointments.length).toBeGreaterThan(0);
    expect(appointments.every((a) => a.employeeId !== null)).toBe(true);
    expect(repetidosEmMenosDe30Min(appointments)).toEqual([]);
  });
});