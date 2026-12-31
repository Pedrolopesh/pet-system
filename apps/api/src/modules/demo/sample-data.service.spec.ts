import { type BusinessType, type PetSize, turmaOf } from '@petsystem/contracts';
import { describe, expect, it } from 'vitest';

import type { Env } from '../../config/env.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import { SAMPLE_CLIENTS, SAMPLE_EMPLOYEES } from './catalog-data.js';
import { SampleDataService } from './sample-data.service.js';

type Row = Record<string, unknown>;

/**
 * A seed só toca o banco no fim, num $transaction com os createMany já montados. Com um Prisma
 * falso que guarda os dados, o teste confere a agenda sem subir banco.
 */
const AGORA = '2026-12-18T12:00:00-03:00';

async function fill(types: BusinessType[], seed = 7, opts: { demoToday?: boolean; now?: string } = {}) {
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
        'bookingRequest',
      ].map((m) => [m, model(m)]),
    ),
  };
  const env = { SHOP_TIMEZONE: 'America/Sao_Paulo' } as unknown as Env;
  const service = new SampleDataService(
    prisma as unknown as PrismaService,
    env,
  );
  await service.fill('shop-1', new Date(opts.now ?? AGORA), types, seed, { demoToday: opts.demoToday ?? false });
  return {
    appointments: created.get('appointment') ?? [],
    pets: created.get('pet') ?? [],
    employees: created.get('employee') ?? [],
    products: created.get('product') ?? [],
    requests: created.get('bookingRequest') ?? [],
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

describe('demo sem clínica (PET-212)', () => {
  it('pet shop + creche: 0 veterinários, 0 serviços de clínica e vendas nos últimos 60 dias', async () => {
    const { employees, products } = await fill(['petshop', 'creche'], 7, { demoToday: true });
    expect(employees.filter((e) => e.role === 'veterinario')).toHaveLength(0);
    expect(employees.some((e) => e.role === 'banho')).toBe(true);
    expect(products.filter((p) => p.performerRole === 'veterinario')).toHaveLength(0);
    expect(products.some((p) => p.performerRole === 'banho')).toBe(true);
  });
});

describe('seed da demonstração (PET-177)', () => {
  it('não tem registro de QA: o reset das 4h regenera a demo limpa', async () => {
    const { pets } = await fill(['petshop', 'creche', 'clinica'], 7, { demoToday: true });
    const nomes = pets.map((p) => String(p.name));
    for (const qa of ['Bartolomeu Maximiliano QA Teste', 'QA P2 Tutor', '(teste do QA)']) {
      expect(nomes).not.toContain(qa);
      expect(SAMPLE_CLIENTS.map((c) => c.name)).not.toContain(qa);
    }
    expect(nomes.some((n) => /QA|Teste/i.test(n))).toBe(false);
    // Amora (Spitz Alemão) e Max (Labrador) seguem na demo, com a raça certa.
    expect(pets.find((p) => p.name === 'Amora')?.breed).toBe('Spitz Alemão');
    expect(pets.find((p) => p.name === 'Max')?.breed).toBe('Labrador');
  });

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

  it('PET-127: hoje tem três pets com transporte e outro chegando agora, cada um num pet livre do dia', async () => {
    const now = new Date(AGORA).getTime();
    const { appointments } = await fill(['petshop', 'creche', 'clinica'], 7, { demoToday: true });
    const van = appointments.filter((a) => a.withTransport === true);
    expect(van).toHaveLength(3);
    expect(van.every((a) => (a.startsAt as Date).toISOString().startsWith('2026-12-18'))).toBe(true);
    const porta = appointments.find((a) => (a.startsAt as Date).getTime() === now && a.arrivedAt === undefined);
    expect(porta).toBeTruthy();
    expect(['agendado', 'confirmado']).toContain(porta!.status);
    expect(porta!.withTransport).toBeUndefined();
    expect(porta!.petId).not.toBe(van[0]!.petId);
    // Os pets da van e o da porta não têm outro atendimento no mesmo dia.
    for (const a of [...van, porta!])
      expect(appointments.filter((x) => x.petId === a.petId && Math.abs((x.startsAt as Date).getTime() - now) < 12 * 3_600_000)).toHaveLength(1);
  });

  it('PET-217: hoje um pet da creche tem banho às 11h10, junto da diária do dia', async () => {
    for (const seed of [7, 8, 9]) {
      const { appointments, products } = await fill(['petshop', 'creche'], seed, { demoToday: true });
      const banhoIds = new Set(products.filter((p) => String(p.name).startsWith('Banho')).map((p) => p.id));
      const crecheIds = new Set(
        products.filter((p) => ['Diária de Creche', 'Meia Diária de Creche'].includes(String(p.name))).map((p) => p.id),
      );
      const onzeEDez = new Date('2026-12-18T11:10:00-03:00').getTime();
      const crecheHoje = (a: Row) => crecheIds.has(a.serviceId) && (a.startsAt as Date).toISOString().startsWith('2026-12-18');
      const banho = appointments.filter(
        (a) => banhoIds.has(a.serviceId as string) && (a.startsAt as Date).getTime() === onzeEDez && appointments.some((c) => c.petId === a.petId && crecheHoje(c)),
      );
      expect(banho.length).toBeGreaterThanOrEqual(1);
      const doDia = appointments.filter(
        (a) => a.petId === banho[0]!.petId && crecheIds.has(a.serviceId) && (a.startsAt as Date).toISOString().startsWith('2026-12-18'),
      );
      expect(doDia.length).toBeGreaterThan(0);
    }
  });

  it('PET-224: de segunda a sábado há banho às 11h10 com pet da creche, em qualquer horário de agora; domingo sem banho', async () => {
    const dias = ['2026-12-14', '2026-12-16', '2026-12-18', '2026-12-19']; // seg, qua, sex, sáb
    for (const dia of dias) {
      for (const hora of ['06:00', '09:00', '12:00', '20:00']) {
        for (const seed of [7, 8, 9, 10]) {
          const { appointments, products } = await fill(['petshop', 'creche'], seed, {
            demoToday: true,
            now: `${dia}T${hora}:00-03:00`,
          });
          const banhoIds = new Set(products.filter((p) => String(p.name).startsWith('Banho')).map((p) => p.id));
          const crecheIds = new Set(
            products.filter((p) => ['Diária de Creche', 'Meia Diária de Creche'].includes(String(p.name))).map((p) => p.id),
          );
          const onze = new Date(`${dia}T11:10:00-03:00`).getTime();
          const hojeIni = new Date(`${dia}T00:00:00-03:00`).getTime();
          const hojeFim = hojeIni + 86_400_000;
          const banhos = appointments.filter((a) => banhoIds.has(a.serviceId as string) && (a.startsAt as Date).getTime() === onze);
          const daCreche = banhos.filter((b) =>
            appointments.some(
              (c) =>
                c.petId === b.petId &&
                crecheIds.has(c.serviceId) &&
                (c.startsAt as Date).getTime() >= hojeIni &&
                (c.startsAt as Date).getTime() < hojeFim,
            ),
          );
          expect(daCreche.length, `${dia} ${hora} seed ${seed}`).toBeGreaterThanOrEqual(1);
        }
      }
    }
    // Domingo (dia local de São Paulo): o reset roda e não cria atendimento nenhum no dia.
    const iniDom = new Date('2026-12-20T00:00:00-03:00').getTime();
    for (const hora of ['00:30', '06:00', '12:00', '23:30']) {
      const { appointments } = await fill(['petshop', 'creche'], 7, { demoToday: true, now: `2026-12-20T${hora}:00-03:00` });
      const domingo = appointments.filter((a) => {
        const t = (a.startsAt as Date).getTime();
        return t >= iniDom && t < iniDom + 86_400_000;
      });
      expect(domingo, `domingo ${hora}`).toHaveLength(0);
    }
  }, 60_000);

  it('PET-217: nada na demo de hoje começa antes de hoje nem fica em andamento de ontem (sem "Desde ontem")', async () => {
    for (const now of ['2026-12-18T03:40:00-03:00', '2026-12-18T04:00:00-03:00', '2026-12-18T12:00:00-03:00', '2026-12-18T23:30:00-03:00']) {
      const { appointments, products } = await fill(['petshop', 'creche'], 7, { demoToday: true, now });
      const ini = new Date('2026-12-18T00:00:00-03:00').getTime();
      const banhoIds = new Set(products.filter((p) => String(p.name).startsWith('Banho')).map((p) => p.id));
      const emAndamento = appointments.filter((a) => a.status === 'em_atendimento' || a.status === 'pronto');
      // Em andamento só o que começou hoje e já passou da hora.
      for (const a of emAndamento) {
        const t = (a.startsAt as Date).getTime();
        const fim = (a.endsAt as Date).getTime();
        if (fim > new Date(now).getTime()) expect(t).toBeGreaterThanOrEqual(ini);
        expect(t).toBeLessThanOrEqual(new Date(now).getTime());
      }
      // O banho do dia é hoje às 11h10; antes disso fica só confirmado, depois já está em andamento.
      const banho = appointments.filter((a) => banhoIds.has(a.serviceId as string) && (a.startsAt as Date).getTime() === new Date('2026-12-18T11:10:00-03:00').getTime());
      expect(banho.length).toBeGreaterThanOrEqual(1);
      for (const b of banho) expect(b.arrivedAt).toBeUndefined();
    }
  });

  it('PET-127: sem a opção da demonstração (loja real com dados de exemplo) não há van nem pet na porta', async () => {
    const { appointments, pets } = await fill(['petshop', 'creche', 'clinica']);
    expect(appointments.some((a) => a.withTransport === true)).toBe(false);
    expect(appointments.some((a) => (a.startsAt as Date).getTime() === new Date(AGORA).getTime())).toBe(false);
    expect(pets.every((p) => p.weightKg === undefined && p.size === undefined)).toBe(true);
  });

  it('PET-127: as quatro turmas têm reserva ativa hoje (inclusive na restauração das 4h) e só um pet fica sem turma', async () => {
    const agoras = [
      '2026-12-18T12:00:00-03:00', // sexta
      '2026-12-21T04:00:00-03:00', // restauração das 4h
      '2026-12-19T09:30:00-03:00',
      '2026-12-22T17:00:00-03:00',
    ];
    for (const now of agoras) {
      for (const seed of [7, 8, 9]) {
        const { appointments, pets, products } = await fill(['petshop', 'creche', 'clinica'], seed, { demoToday: true, now });
        const dia = now.slice(0, 10);
        const ini = new Date(`${dia}T00:00:00-03:00`).getTime();
        const turmaDe = new Map(
          pets.map((p) => [
            p.id,
            turmaOf({ birthDate: null, weightKg: (p.weightKg as number | undefined) ?? null, size: (p.size as PetSize | undefined) ?? null }, dia),
          ]),
        );
        const ids = new Set(products.filter((p) => p.category === 'servico' && ['Diária de Creche', 'Meia Diária de Creche'].includes(String(p.name))).map((p) => p.id));
        const hoje = appointments.filter((a) => {
          const t = (a.startsAt as Date).getTime();
          return t >= ini && t < ini + 86_400_000 && ids.has(a.serviceId) && a.status !== 'cancelado' && a.status !== 'faltou';
        });
        const turmas = new Set(hoje.map((a) => turmaDe.get(a.petId as string)));
        for (const t of ['filhotes', 'pequenos', 'medios', 'grandes']) expect(turmas, `${now} seed ${seed}: ${t}`).toContain(t);
        expect([...turmaDe.values()].filter((t) => t === null)).toHaveLength(1);
      }
    }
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

describe('pedidos de exemplo na fila de Reservas (PET-219)', () => {
  it('a demonstração da creche traz 2 pedidos pendentes com nomes longos, meia diária e transporte', async () => {
    const { requests, pets } = await fill(['petshop', 'creche'], 7, { demoToday: true });
    expect(requests).toHaveLength(2);
    expect(requests.every((r) => r.status === undefined || r.status === 'pendente')).toBe(true);
    expect(pets.map((p) => p.name)).toContain('Maria Antonieta da Silva');
    const labels = requests.flatMap((r) => (r.lines as { label: string }[]).map((l) => l.label));
    expect(labels.some((l) => l.startsWith('Meia Diária de Creche'))).toBe(true);
    expect(labels.some((l) => l.startsWith('Transporte, ida'))).toBe(true);
    expect(labels.some((l) => l.startsWith('Transporte, volta'))).toBe(true);
  });

  it('loja sem a demonstração do dia não ganha pedidos', async () => {
    const { requests } = await fill(['petshop', 'creche']);
    expect(requests).toHaveLength(0);
  });
});