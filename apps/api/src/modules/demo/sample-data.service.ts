import { randomUUID } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';
import {
  type AppointmentStatus,
  brl,
  type BusinessType,
  type PetSize,
  SUPPORT_ACK_TEXT,
  type TurmaId,
  turmaOf,
} from '@petsystem/contracts';

import { localDay } from '../../common/time.js';
import { ENV, type Env } from '../../config/env.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  PAYMENT_WEIGHTS,
  SAMPLE_CASES,
  SAMPLE_CLIENTS,
  SAMPLE_EMPLOYEES,
  SAMPLE_NOTES,
  SAMPLE_PRODUCTS,
  SAMPLE_VACCINES,
} from './catalog-data.js';
import { int, pickWeighted, seeded } from './rng.js';

const DAYS = 60;

/** PET-224: aumente a cada mudança nos dados de exemplo; a API refaz a demo na subida se diferir da gravada. */
export const DEMO_SEED_VERSION = 2;
const ALL: BusinessType[] = ['petshop', 'creche', 'clinica'];
/** Peso e porte em ciclo (filhotes, pequenos, médios e grandes). O porte vale mais que a idade sorteada. */
const TURMA_SAMPLE: { weightKg: number; size: PetSize }[] = [
  { weightKg: 4, size: 'filhote' },
  { weightKg: 7, size: 'pequeno' },
  { weightKg: 15, size: 'medio' },
  { weightKg: 28, size: 'grande' },
];
/** Pet de ordem n (0 = primeiro) na demonstração: o primeiro fica sem peso nem porte (Sem turma). */
const sizingOf = (n: number) => (n === 0 ? null : TURMA_SAMPLE[(n - 1) % TURMA_SAMPLE.length]!);

/**
 * Instante de um horário local da loja. Os dados de exemplo usam o fuso de Brasília (UTC−3, sem
 * horário de verão desde 2019).
 */
const at = (day: string, hour: number, minute = 0): Date =>
  new Date(`${day}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00-03:00`);

/**
 * Preenche uma loja com dados de exemplo coerentes com o tipo de negócio: produtos, serviços,
 * equipe, clientes com pets, 60 dias de vendas e a agenda de 14 dias atrás até 7 dias à frente.
 */
@Injectable()
export class SampleDataService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async fill(
    shopId: string,
    now: Date,
    types: BusinessType[] = ALL,
    seed = 7,
    opts: { demoToday?: boolean } = {},
  ): Promise<void> {
    const rand = seeded(seed);
    const tz = this.env.SHOP_TIMEZONE;
    // Banho e tosa tem tipo próprio, mas os exemplos antigos vêm marcados como pet shop.
    const has = (b?: BusinessType) => !b || types.includes(b) || (b === 'petshop' && types.includes('banho'));

    // Loja só de creche não vende ração nem acessórios grandes: fica com petiscos e higiene.
    const retailOk = (category: string) =>
      types.includes('petshop') ||
      types.includes('clinica') ||
      ['petisco', 'higiene'].includes(category);
    const products = SAMPLE_PRODUCTS.filter((p) =>
      p.category === 'servico' ? has(p.business) : retailOk(p.category),
    ).map((p) => ({ ...p, id: randomUUID(), sold: 0 }));
    const employees = SAMPLE_EMPLOYEES.filter((e) => has(e.business)).map((e) => ({
      ...e,
      id: randomUUID(),
    }));
    const sellers = employees.filter((e) => e.role === 'gerente' || e.role === 'atendente');
    const clients = SAMPLE_CLIENTS.map((c, i) => ({
      ...c,
      id: randomUUID(),
      phone: `489${String(91000000 + i * 7919).padStart(8, '0')}`,
      email: `${c.name
        .split(' ')[0]!
        .toLowerCase()
        .normalize('NFD')
        .replace(/[^a-z]/g, '')}${i}@exemplo.com`,
      createdAt: new Date(now.getTime() - int(rand, 20, 120) * 86_400_000),
      petIds: c.pets.map(() => randomUUID()),
    }));
    const servicesOf = (b: BusinessType) =>
      products.filter((p) => p.category === 'servico' && p.business === b);

    // ---------- vendas dos últimos 60 dias ----------
    const sales: Prisma.SaleCreateManyInput[] = [];
    const items: Prisma.SaleItemCreateManyInput[] = [];
    let number = 1;
    for (let d = DAYS - 1; d >= 0; d--) {
      const day = localDay(new Date(now.getTime() - d * 86_400_000), tz);
      const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
      const busy = weekday === 6 ? 1.6 : weekday === 0 ? 0.6 : 1;
      const trend = 0.75 + (0.5 * (DAYS - d)) / DAYS;
      const count = Math.round(int(rand, 4, 10) * busy * trend);
      for (let s = 0; s < count; s++) {
        const when = at(day, int(rand, 9, 18), int(rand, 0, 59));
        if (when > now) continue;
        const saleId = randomUUID();
        const lines = new Map<number, number>();
        for (let k = int(rand, 1, 3); k > 0; k--) {
          const idx = pickWeighted(
            rand,
            products.map((p, i) => [i, p.weight] as [number, number]),
          );
          const cheap = products[idx]!.price < 1000;
          lines.set(idx, (lines.get(idx) ?? 0) + int(rand, 1, cheap ? 6 : 2));
        }
        let subtotal = 0;
        let cost = 0;
        for (const [idx, qty] of lines) {
          const p = products[idx]!;
          p.sold += qty;
          subtotal += p.price * qty;
          cost += p.cost * qty;
          items.push({
            saleId,
            productId: p.id,
            name: p.name,
            category: p.category,
            qty,
            unitPrice: p.price,
            unitCost: p.cost,
          });
        }
        const discount = rand() < 0.12 ? Math.round((subtotal * int(rand, 5, 10)) / 100) : 0;
        const service = [...lines.keys()]
          .map((i) => products[i]!)
          .find((p) => p.category === 'servico');
        const specialist = service && employees.find((e) => e.business === service.business);
        const employee = specialist ?? sellers[int(rand, 0, sellers.length - 1)]!;
        sales.push({
          id: saleId,
          shopId,
          number: number++,
          at: when,
          clientId: rand() < 0.7 ? clients[int(rand, 0, clients.length - 1)]!.id : null,
          employeeId: employee.id,
          payment: pickWeighted(rand, PAYMENT_WEIGHTS),
          subtotal,
          discount,
          total: subtotal - discount,
          cost,
        });
      }
    }

    // ---------- agenda: 14 dias atrás até 7 dias à frente ----------
    const appointments: Prisma.AppointmentCreateManyInput[] = [];
    const pick = () => {
      const c = clients[int(rand, 0, clients.length - 1)]!;
      return { client: c, petId: c.petIds[int(rand, 0, c.petIds.length - 1)]! };
    };
    const statusFor = (start: Date, end: Date): AppointmentStatus => {
      if (end <= now) return rand() < 0.08 ? 'faltou' : rand() < 0.05 ? 'cancelado' : 'concluido';
      if (start <= now) return rand() < 0.5 ? 'em_atendimento' : 'pronto';
      return rand() < 0.45 ? 'confirmado' : 'agendado';
    };
    for (let d = -14; d <= 7; d++) {
      const day = localDay(new Date(now.getTime() + d * 86_400_000), tz);
      if (new Date(`${day}T12:00:00Z`).getUTCDay() === 0) continue; // domingo fechado
      // Profissionais com agenda própria (banho/tosa e clínica): horários em sequência, sem sobrepor.
      // PET-65: a agenda da loja com creche só traz serviços da V1 (creche, hospedagem, banho e
      // tosa), então a coluna de clínica (veterinário) não entra na agenda de quem tem creche.
      const withCreche = types.includes('creche');
      for (const pro of employees.filter(
        (e) => e.role === 'banho' || (e.role === 'veterinario' && !withCreche),
      )) {
        const offer = servicesOf(pro.business!);
        let minute = 8 * 60 + int(rand, 0, 2) * 30;
        while (minute < 17 * 60) {
          const service = offer[int(rand, 0, offer.length - 1)]!;
          const start = at(day, Math.floor(minute / 60), minute % 60);
          const end = new Date(start.getTime() + service.durationMinutes! * 60_000);
          // Dias que já passaram ficam cheios; os próximos têm folga para testar o agendamento online.
          if (rand() < (d > 0 ? 0.4 : 0.8)) {
            const { client, petId } = pick();
            appointments.push({
              id: randomUUID(),
              shopId,
              clientId: client.id,
              petId,
              serviceId: service.id,
              employeeId: pro.id,
              startsAt: start,
              endsAt: end,
              status: statusFor(start, end),
              price: service.price,
            });
          }
          minute += service.durationMinutes! + int(rand, 0, 2) * 15;
        }
      }
      // Creche: vários pets no mesmo dia, sem bloquear profissional.
      if (types.includes('creche')) {
        // Só a diária ocupa a agenda; pacote, mensal, pernoite e transporte entram pelo PET-4/PET-5.
        const offer = servicesOf('creche').filter((p) => (p.billingType ?? 'diaria') === 'diaria');
        // PET-65: pets e tutores distintos no dia — nada do mesmo pet repetir o mesmo serviço
        // em horários quase iguais (era a duplicata do Bob na loja de demonstração).
        const pool = clients.flatMap((c) =>
          c.petIds.map((petId) => ({ client: c, petId })),
        );
        for (let i = pool.length - 1; i > 0; i--) {
          const j = int(rand, 0, i);
          [pool[i], pool[j]] = [pool[j]!, pool[i]!];
        }
        for (let k = int(rand, 4, 8); k > 0; k--) {
          const service = offer[int(rand, 0, offer.length - 1)]!;
          const start = at(day, int(rand, 7, 9), int(rand, 0, 3) * 15);
          const end = new Date(start.getTime() + service.durationMinutes! * 60_000);
          const { client, petId } = pool[k % pool.length]!;
          appointments.push({
            shopId,
            clientId: client.id,
            petId,
            serviceId: service.id,
            employeeId: null,
            startsAt: start,
            endsAt: end,
            status: statusFor(start, end),
            price: service.price,
          });
        }
      }
    }

    // ---------- Hoje da creche (só na demonstração): van do dia, alguém "Na porta agora" e as
    // quatro turmas com pet ativo no dia. PET-224: o domingo segue fechado, sem nenhum atendimento ----------
    const todayKey = localDay(now, tz);
    const todayIsSunday = new Date(`${todayKey}T12:00:00Z`).getUTCDay() === 0;
    if (opts.demoToday && types.includes('creche') && !todayIsSunday) {
      const today = todayKey;
      const diariaHoje = servicesOf('creche').find((p) => p.name === 'Diária de Creche');
      const crecheIds = new Set<string>(
        servicesOf('creche')
          .filter((p) => (p.billingType ?? 'diaria') === 'diaria')
          .map((p) => p.id),
      );
      const petRows = clients.flatMap((c) => c.petIds.map((petId) => ({ client: c, petId })));
      const turmaByPet = new Map<string, TurmaId | null>(
        petRows.map((x, n) => {
          const z = sizingOf(n);
          return [x.petId, z ? turmaOf({ birthDate: null, weightKg: z.weightKg, size: z.size }, localDay(now, tz)) : null];
        }),
      );
      const todays = appointments.filter((a) => localDay(new Date(a.startsAt), tz) === today);
      const busy = new Set(todays.map((a) => a.petId));
      const covered = new Set(
        todays
          .filter(
            (a) =>
              crecheIds.has(a.serviceId) && a.status !== 'cancelado' && a.status !== 'faltou',
          )
          .map((a) => turmaByPet.get(String(a.petId)) ?? null),
      );
      const free = petRows.filter((x) => !busy.has(x.petId) && turmaByPet.get(x.petId));
      const take = (turma?: TurmaId) => {
        const i = free.findIndex((x) => !turma || turmaByPet.get(x.petId) === turma);
        return i < 0 ? undefined : free.splice(i, 1)[0];
      };
      if (diariaHoje) {
        const hours = (diariaHoje.durationMinutes ?? 540) * 60_000;
        const add = (
          x: { client: { id: string }; petId: `${string}-${string}-${string}-${string}-${string}` },
          start: Date,
          withTransport: boolean,
          status: AppointmentStatus,
        ) => {
          covered.add(turmaByPet.get(x.petId) ?? null);
          appointments.push({
            shopId,
            clientId: x.client.id,
            petId: x.petId,
            serviceId: diariaHoje.id,
            employeeId: null,
            startsAt: start,
            endsAt: new Date(start.getTime() + hours),
            status,
            price: diariaHoje.price,
            ...(withTransport ? { withTransport } : {}),
          });
        };
        // Três pets de van: a rota do dia (PET-194) mostra ida e volta com paradas de verdade.
        const vanStart = at(today, 8, 0);
        for (let i = 0; i < 3; i++) {
          const van = take();
          if (van) add(van, vanStart, true, vanStart <= now ? 'em_atendimento' : 'confirmado');
        }
        // Chegando agora: reserva de hoje, sem entrada, com a hora combinada em cima da hora.
        const door = take();
        if (door) add(door, now, false, 'confirmado');
        for (const turma of ['filhotes', 'pequenos', 'medios', 'grandes'] as TurmaId[]) {
          if (covered.has(turma)) continue;
          const x = take(turma);
          const start = at(today, 9, 0);
          if (x) add(x, start, false, start <= now ? 'em_atendimento' : 'confirmado');
        }
        // Banho do dia (PET-217): um pet da creche tem banho às 11h10, e o Hoje mostra "Banho 11h10".
        const banho = servicesOf('petshop').find((p) => p.name === 'Banho Porte Pequeno');
        let daCreche = appointments.find(
          (a) =>
            crecheIds.has(a.serviceId) &&
            localDay(new Date(a.startsAt), tz) === today &&
            a.status !== 'cancelado' &&
            a.status !== 'faltou' &&
            !a.withTransport && // van e "na porta" ficam com um atendimento só
            new Date(a.startsAt).getTime() !== now.getTime(),
        );
        // PET-224: se nenhum atendimento do dia serve, um pet da creche fica reservado só para o banho.
        if (banho && !daCreche) {
          const x =
            take() ??
            petRows.find(
              (r) =>
                !appointments.some(
                  (a) => a.petId === r.petId && localDay(new Date(a.startsAt), tz) === today,
                ),
            );
          if (x) {
            const start = at(today, 9, 5);
            add(x, start, false, start <= now ? 'em_atendimento' : 'confirmado');
            daCreche = appointments[appointments.length - 1];
          }
        }
        if (banho && daCreche) {
          const start = at(today, 11, 10);
          appointments.push({
            shopId,
            clientId: daCreche.clientId,
            petId: daCreche.petId,
            serviceId: banho.id,
            employeeId: null,
            startsAt: start,
            endsAt: new Date(start.getTime() + banho.durationMinutes! * 60_000),
            status: start <= now ? 'em_atendimento' : 'confirmado',
            price: banho.price,
          });
        }
      }
    }

    // ---------- clínica: ficha de saúde, prontuários e vacinas ----------
    const records: Prisma.MedicalRecordCreateManyInput[] = [];
    const prescriptions: Prisma.PrescriptionItemCreateManyInput[] = [];
    const vaccinations: Prisma.VaccinationCreateManyInput[] = [];
    const petHealth = new Map<
      string,
      { birthDate: Date; sex: 'macho' | 'femea'; neutered: boolean; allergies: string }
    >();
    const vet = employees.find((e) => e.role === 'veterinario');
    const dayOnly = (d: Date) => new Date(`${localDay(d, tz)}T00:00:00Z`);
    if (types.includes('clinica') && vet) {
      const allPets = clients.flatMap((c) =>
        c.pets.map(([, species], i) => ({ id: c.petIds[i]!, species })),
      );
      // Peso base de cada pet (gramas): as consultas variam pouco em volta dele.
      const baseWeight = new Map<string, number>(
        allPets.map((p) => [
          p.id,
          (p.species === 'gato'
            ? int(rand, 30, 60)
            : p.species === 'cao'
              ? int(rand, 50, 350)
              : int(rand, 15, 30)) * 100,
        ]),
      );
      for (const [i, pet] of allPets.entries()) {
        petHealth.set(pet.id, {
          birthDate: dayOnly(
            new Date(
              now.getTime() - int(rand, 1, 12) * 365 * 86_400_000 - int(rand, 0, 300) * 86_400_000,
            ),
          ),
          sex: rand() < 0.5 ? 'macho' : 'femea',
          neutered: rand() < 0.6,
          allergies:
            i === 0
              ? 'Alergia a frango (dermatite).'
              : i === 5
                ? 'Reação à vacina em 2024: observar 30 min após aplicar.'
                : '',
        });
        if (pet.species === 'outro') continue;
        // Histórico: última dose há 10 a 14 meses, então alguns reforços já venceram e outros vencem logo.
        for (const vaccine of SAMPLE_VACCINES[pet.species]) {
          const applied = dayOnly(new Date(now.getTime() - int(rand, 300, 420) * 86_400_000));
          vaccinations.push({
            shopId,
            petId: pet.id,
            vetId: vet.id,
            vaccine,
            appliedAt: applied,
            nextDoseAt: new Date(applied.getTime() + 365 * 86_400_000),
            batch: `L${int(rand, 1000, 9999)}`,
            createdAt: applied,
          });
        }
      }
      // Consultas e vacinas concluídas da agenda viram registros no prontuário.
      const vaccineByService: Record<string, string> = {
        'Vacina V10': 'V10 (polivalente canina)',
        'Vacina Antirrábica': 'Antirrábica',
      };
      for (const a of appointments.filter(
        (x) => x.employeeId === vet.id && x.status === 'concluido',
      )) {
        const service = products.find((p) => p.id === a.serviceId)!;
        const at = new Date(a.endsAt);
        const recordId = randomUUID();
        const vaccine = vaccineByService[service.name];
        const sample = SAMPLE_CASES[int(rand, 0, SAMPLE_CASES.length - 1)]!;
        records.push({
          id: recordId,
          shopId,
          petId: a.petId,
          vetId: vet.id,
          appointmentId: a.id!,
          kind: vaccine ? 'vacinacao' : 'consulta',
          at,
          createdAt: at,
          weightGrams: Math.max(100, (baseWeight.get(a.petId) ?? 5000) + int(rand, -3, 3) * 50),
          temperatureDeci: int(rand, 380, 392),
          complaint: vaccine ? 'Vacinação de reforço.' : sample.complaint,
          exam: vaccine ? 'Exame físico sem alterações. Apto para vacinação.' : sample.exam,
          diagnosis: vaccine ? 'Animal hígido.' : sample.diagnosis,
          treatment: vaccine
            ? `Aplicada ${vaccine}. Observar o local da aplicação por 48 horas.`
            : sample.treatment,
        });
        if (!vaccine)
          sample.prescription.forEach((item, position) =>
            prescriptions.push({ recordId, position, ...item }),
          );
        if (vaccine) {
          const applied = dayOnly(at);
          vaccinations.push({
            shopId,
            petId: a.petId,
            recordId,
            vetId: vet.id,
            vaccine,
            appliedAt: applied,
            nextDoseAt: new Date(applied.getTime() + 365 * 86_400_000),
            batch: `L${int(rand, 1000, 9999)}`,
            createdAt: applied,
          });
        }
      }
    }

    // ---------- atendimento (PET-14): a demo entra no fluxo com uma conversa respondida
    // pelo agente e outra na fila do gestor (problema do tutor, com acuse fixo) ----------
    const atende = (minutesAgo: number) => new Date(now.getTime() - minutesAgo * 60_000);
    const [conversou, naFila] = [clients[0]!, clients[1]!];
    const diaria = servicesOf('creche').find((p) => p.name === 'Diária de Creche');
    const conversaRespondida = randomUUID();
    const conversaFila = randomUUID();
    const conversations: Prisma.SupportConversationCreateManyInput[] = [
      {
        id: conversaRespondida,
        shopId,
        clientId: conversou.id,
        tutorEmail: conversou.email,
        canal: 'portal',
        lastMessageAt: atende(120),
      },
      {
        id: conversaFila,
        shopId,
        clientId: naFila.id,
        tutorEmail: naFila.email,
        canal: 'portal',
        lastMessageAt: atende(24),
      },
    ];
    const supportMessages: Prisma.SupportMessageCreateManyInput[] = [
      {
        id: randomUUID(),
        conversationId: conversaRespondida,
        shopId,
        sender: 'tutor',
        kind: 'mensagem',
        body: 'Quanto custa a diária de creche?',
        needsReply: false,
        createdAt: atende(126),
      },
      {
        id: randomUUID(),
        conversationId: conversaRespondida,
        shopId,
        sender: 'agente',
        kind: 'resposta',
        body: diaria
          ? `A ${diaria.name} sai por ${brl(diaria.price)} (${diaria.durationMinutes ? `${Math.round(diaria.durationMinutes / 60)} horas por dia.` : 'consulte a creche.'})`
          : 'Nossas diárias de creche estão nos serviços e preços da loja.',
        needsReply: false,
        createdAt: atende(120),
      },
      {
        id: randomUUID(),
        conversationId: conversaFila,
        shopId,
        sender: 'tutor',
        kind: 'mensagem',
        body: 'O Thor ficou agitado ontem à noite, podiam dar mais atenção a ele hoje?',
        needsReply: true,
        createdAt: atende(25),
      },
      {
        id: randomUUID(),
        conversationId: conversaFila,
        shopId,
        sender: 'agente',
        kind: 'acuse',
        body: SUPPORT_ACK_TEXT,
        needsReply: false,
        createdAt: atende(24),
      },
    ];

    // Estoque atual com alguns itens abaixo do mínimo de propósito, para o alerta aparecer.
    const lowOnPurpose = new Set(
      products
        .filter((p) => p.stock !== null)
        .slice(1, 12)
        .filter((_, i) => i % 5 === 0)
        .map((p) => p.id),
    );
    // Pedidos pendentes de exemplo com nomes compridos: a fila de Reservas não aparece vazia na demo.
    const demoClient = {
      id: randomUUID(),
      name: 'Maria Aparecida de Albuquerque Nascimento Souza',
      petIds: [randomUUID(), randomUUID()],
    };
    const demoPets: [string, 'cao' | 'gato', string][] = [
      ['Maria Antonieta da Silva', 'cao', 'Golden Retriever'],
      ['Sebastião Bartolomeu de Albuquerque', 'gato', 'SRD'],
    ];
    const meiaDiaria = products.find((p) => p.name === 'Meia Diária de Creche');
    const diariaCreche = products.find((p) => p.name === 'Diária de Creche');
    const vanTrecho = products.find((p) => p.name === 'Transporte (por trecho)');
    const pedidos: Prisma.BookingRequestCreateManyInput[] = [];
    if (opts.demoToday && meiaDiaria && diariaCreche && vanTrecho) {
      const dia = (n: number) => localDay(new Date(now.getTime() + n * 86_400_000), tz);
      const wd = (d: string) =>
        ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][new Date(`${d}T12:00:00Z`).getUTCDay()]!;
      const linha = (
        kind: 'creche' | 'meiaDiaria' | 'transporte_ida' | 'transporte_volta',
        p: { id: string; price: number },
        label: string,
        day: string,
      ) => ({ kind, productId: p.id, label, day, qty: 1, unit: p.price, total: p.price });
      const montar = (pet: number, dias: string[], half: boolean, hours: number) => {
        const svc = half ? meiaDiaria : diariaCreche;
        const lines = dias.flatMap((d) => [
          linha(half ? 'meiaDiaria' : 'creche', svc, `${svc.name} · ${wd(d)}`, d),
          linha('transporte_ida', vanTrecho, `Transporte, ida · ${wd(d)}`, d),
          linha('transporte_volta', vanTrecho, `Transporte, volta · ${wd(d)}`, d),
        ]);
        return {
          shopId,
          clientId: demoClient.id,
          petId: demoClient.petIds[pet]!,
          kind: 'creche' as const,
          startDay: dias[0]!,
          endDay: dias[dias.length - 1]!,
          lines,
          total: lines.reduce((t, l) => t + l.total, 0),
          snapshot: {
            input: {
              petId: demoClient.petIds[pet]!,
              kind: 'creche',
              startDay: dias[0]!,
              days: dias,
              half,
              extras: [],
              transportId: vanTrecho.id,
              ida: true,
              volta: true,
              single: false,
            },
            vanIda: null,
            vanVolta: null,
          } as unknown as Prisma.InputJsonValue,
          createdAt: new Date(now.getTime() - hours * 3_600_000),
        };
      };
      pedidos.push(montar(0, [dia(3), dia(4)], true, 2), montar(1, [dia(5), dia(6), dia(7)], false, 5));
    }
    await this.prisma.$transaction([
      this.prisma.employee.createMany({
        data: employees.map((e) => ({ id: e.id, shopId, name: e.name, role: e.role })),
      }),
      this.prisma.product.createMany({
        data: products.map((p) => ({
          id: p.id,
          shopId,
          name: p.name,
          category: p.category,
          price: p.price,
          cost: p.cost,
          minStock: p.minStock,
          durationMinutes: p.durationMinutes ?? null,
          // Serviços de diária já entram no agendamento online, com quem executa cada um.
          onlineBooking: p.category === 'servico' && (p.billingType ?? 'diaria') === 'diaria',
          billingType: p.billingType ?? 'diaria',
          serviceLine: p.serviceLine ?? 'creche',
          occupiesSlot: p.occupiesSlot ?? false,
          packageDays: p.packageDays ?? null,
          validityDays: p.validityDays ?? null,
          daysPerWeek: p.daysPerWeek ?? null,
          performerRole:
            p.business === 'petshop' ? 'banho' : p.business === 'clinica' ? 'veterinario' : null,
          stock:
            p.stock === null
              ? null
              : lowOnPurpose.has(p.id)
                ? Math.max(0, p.minStock - 2)
                : p.stock,
        })),
      }),
      this.prisma.client.createMany({
        data: clients.map((c) => ({
          id: c.id,
          shopId,
          name: c.name,
          phone: c.phone,
          email: c.email,
          createdAt: c.createdAt,
        })).concat(
          pedidos.length
            ? [
                {
                  id: demoClient.id,
                  shopId,
                  name: demoClient.name,
                  phone: '48991999999',
                  email: 'maria.aparecida@exemplo.com',
                  createdAt: new Date(now.getTime() - 40 * 86_400_000),
                },
              ]
            : [],
        ),
      }),
      this.prisma.pet.createMany({
        data: clients
          .flatMap((c) => c.pets.map((pet, i) => ({ c, pet, i })))
          .map(({ c, pet: [name, species, breed], i }, n) => ({
            id: c.petIds[i]!,
            clientId: c.id,
            name,
            species,
            breed,
            // As quatro turmas da creche têm pets; só o primeiro fica sem peso nem porte (Sem turma).
            ...(opts.demoToday ? sizingOf(n) : null),
            ...petHealth.get(c.petIds[i]!),
          }))
          .concat(
            pedidos.length
              ? demoPets.map(([name, species, breed], i) => ({
                  id: demoClient.petIds[i]!,
                  clientId: demoClient.id,
                  name,
                  species,
                  breed,
                  ...TURMA_SAMPLE[i === 0 ? 3 : 1]!,
                }))
              : [],
          ),
      }),
      ...(pedidos.length ? [this.prisma.bookingRequest.createMany({ data: pedidos })] : []),
      this.prisma.sale.createMany({ data: sales }),
      this.prisma.saleItem.createMany({ data: items }),
      this.prisma.appointment.createMany({ data: appointments }),
      this.prisma.medicalRecord.createMany({ data: records }),
      this.prisma.prescriptionItem.createMany({ data: prescriptions }),
      this.prisma.vaccination.createMany({ data: vaccinations }),
      this.prisma.note.createMany({
        data: SAMPLE_NOTES.map((text, i) => ({
          shopId,
          text,
          done: i === 2,
          priority: (['importante', 'urgente', 'normal'] as const)[i] ?? 'normal',
        })),
      }),
      this.prisma.stockMovement.createMany({
        data: products
          .filter((p) => p.stock !== null)
          .map((p) => ({
            shopId,
            productId: p.id,
            delta: (p.stock ?? 0) + p.sold,
            reason: 'entrada' as const,
            createdAt: new Date(now.getTime() - DAYS * 86_400_000),
          })),
      }),
      this.prisma.supportConversation.createMany({ data: conversations }),
      this.prisma.supportMessage.createMany({ data: supportMessages }),
      this.prisma.shop.update({ where: { id: shopId }, data: {
          nextSaleNumber: number,
          ...(opts.demoToday ? { demoSeedVersion: DEMO_SEED_VERSION, demoSeededAt: now } : {}),
        },
      }),
    ]);
  }
}
