import { Inject, Injectable } from '@nestjs/common';
import {
  APPOINTMENT_PHOTO_URL_TTL_SECONDS,
  ERROR_CODES,
  serviceKindOf,
  type TutorAppointment,
  type TutorAppointmentPhoto,
  type tutorBookingSchema,
  type TutorMe,
  type TutorNotice,
  type tutorPetSchema,
  type tutorPickupSchema,
  type tutorProfileSchema,
  type TutorSession,
} from '@petsystem/contracts';
import type { z } from 'zod';

import { AppError } from '../../common/app-error.js';
import { Clock } from '../../common/clock.js';
import { notFound } from '../../common/not-found.js';
import { localDay } from '../../common/time.js';
import { ENV, type Env } from '../../config/env.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { PetPhotoService } from '../pet-photo/pet-photo.service.js';
import { AvailabilityService } from './availability.service.js';
import { TutorAuthService,type TutorClaims } from './tutor-auth.service.js';

const APPT_SELECT = {
  id: true,
  startsAt: true,
  endsAt: true,
  status: true,
  price: true,
  startedAt: true,
  readyAt: true,
  photoKey: true,
  service: { select: { name: true, serviceLine: true, occupiesSlot: true, performerRole: true } },
  pet: { select: { id: true, name: true } },
  employee: { select: { name: true } },
} satisfies Prisma.AppointmentSelect;

/** O tutor (portal) não encaixa acima do limite de vagas ou de lugares. */
export const tutorCannotOverbook = (): AppError =>
  new AppError(403, ERROR_CODES.FORBIDDEN, 'Encaixe acima do limite só pelo balcão, com o dono ou gerente.');

const needsProfile = (): AppError =>
  new AppError(409, ERROR_CODES.VALIDATION_ERROR, 'Complete o cadastro antes de continuar');

@Injectable()
export class TutorService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AvailabilityService) private readonly availability: AvailabilityService,
    @Inject(TutorAuthService) private readonly auth: TutorAuthService,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(ENV) private readonly env: Env,
    @Inject(PetPhotoService) private readonly photos: PetPhotoService,
  ) {}

  private clientId(t: TutorClaims): string {
    if (!t.clientId) throw needsProfile();
    return t.clientId;
  }

  private async shop(t: TutorClaims) {
    return this.prisma.shop.findUniqueOrThrow({ where: { id: t.shopId } });
  }

  async me(t: TutorClaims): Promise<TutorMe> {
    return { ...(await this.meData(t)), notices: await this.notices(t.shopId) };
  }

  private async notices(shopId: string): Promise<TutorNotice[]> {
    const rows = await this.prisma.shopNotice.findMany({
      where: { shopId },
      orderBy: { sentAt: 'desc' },
      take: 20,
      select: { id: true, text: true, day: true, sentAt: true, author: { select: { name: true } } },
    });
    return rows.map((n) => ({
      id: n.id,
      text: n.text,
      day: n.day,
      author: n.author.name,
      sentAt: n.sentAt.toISOString(),
    }));
  }

  private async meData(t: TutorClaims): Promise<Omit<TutorMe, 'notices'>> {
    const clientId = this.clientId(t);
    const shop = await this.shop(t);
    const now = this.clock.now();
    const today = localDay(now, this.env.SHOP_TIMEZONE);
    const [client, appointments] = await Promise.all([
      this.prisma.client.findUniqueOrThrow({
        where: { id: clientId },
        select: {
          id: true,
          name: true,
          phone: true,
          email: true,
          pickupAddress: true,
          pets: {
            orderBy: { name: 'asc' },
            select: {
              id: true,
              name: true,
              species: true,
              breed: true,
              photoKey: true,
              pickupAddress: true,
              vaccinations: {
                orderBy: { appliedAt: 'desc' },
                select: { vaccine: true, appliedAt: true, nextDoseAt: true },
              },
            },
          },
        },
      }),
      this.prisma.appointment.findMany({
        where: { clientId, shopId: t.shopId },
        select: APPT_SELECT,
        orderBy: { startsAt: 'desc' },
        take: 40,
      }),
    ]);
    // PET-235: link da foto do atendimento, gerado na hora e válido por 10 minutos.
    const photoUrls = new Map(
      await Promise.all(
        appointments.map(
          async (a) => [a.id, await this.photos.urlFor(a.photoKey, APPOINTMENT_PHOTO_URL_TTL_SECONDS)] as const,
        ),
      ),
    );
    const toAppt = (a: (typeof appointments)[number]): TutorAppointment => ({
      id: a.id,
      startedAt: a.startedAt?.toISOString() ?? null,
      readyAt: a.readyAt?.toISOString() ?? null,
      photoUrl: photoUrls.get(a.id) ?? null,
      startsAt: a.startsAt.toISOString(),
      endsAt: a.endsAt.toISOString(),
      status: a.status,
      service: a.service.name,
      serviceKind: serviceKindOf(a.service),
      pet: a.pet,
      professional: a.employee?.name ?? null,
      price: a.price,
      cancellable:
        ['agendado', 'confirmado'].includes(a.status) &&
        a.startsAt.getTime() - now.getTime() >= shop.cancelNoticeHours * 3_600_000,
    });
    const upcoming = appointments
      // Em andamento ou pronto fica em "próximos" mesmo depois do horário previsto: o tutor ainda
      // precisa ver "Pronto às HH:MM" e a foto (PET-235).
      .filter(
        (a) =>
          (a.endsAt > now ||
            (['em_atendimento', 'pronto'].includes(a.status) && a.startsAt.getTime() > now.getTime() - 86_400_000)) &&
          !['cancelado', 'faltou', 'concluido'].includes(a.status),
      )
      .map(toAppt)
      .reverse();
    const past = appointments.filter((a) => !upcoming.some((u) => u.id === a.id)).map(toAppt);
    return {
      shop: await this.availability.publicShop(shop),
      client: {
        id: client.id,
        name: client.name,
        phone: client.phone,
        email: client.email,
        pickupAddress: client.pickupAddress,
      },
      pets: await Promise.all(client.pets.map(async (p) => {
        // Só a dose mais recente de cada vacina importa para o tutor.
        const latest = new Map<string, (typeof p.vaccinations)[number]>();
        for (const v of p.vaccinations) if (!latest.has(v.vaccine)) latest.set(v.vaccine, v);
        return {
          id: p.id,
          name: p.name,
          species: p.species,
          breed: p.breed,
          pickupAddress: p.pickupAddress?.trim() ? p.pickupAddress.trim() : null,
          photoUrl: await this.photos.urlFor(p.photoKey),
          vaccines: [...latest.values()].map((v) => {
            const next = v.nextDoseAt?.toISOString().slice(0, 10) ?? null;
            return {
              vaccine: v.vaccine,
              appliedAt: v.appliedAt.toISOString().slice(0, 10),
              nextDoseAt: next,
              overdue: Boolean(next && next < today),
            };
          }),
        };
      })),
      upcoming,
      past,
    };
  }

  /** Primeiro acesso de um e-mail novo: vira cliente da loja com o primeiro pet. */
  async createProfile(
    t: TutorClaims,
    input: z.infer<typeof tutorProfileSchema>,
  ): Promise<TutorSession> {
    if (t.clientId) return this.auth.issue(t);
    const client = await this.prisma.client.create({
      data: {
        shopId: t.shopId,
        name: input.name,
        phone: input.phone,
        email: t.email,
        pickupAddress: input.pickupAddress ?? '',
        notes: 'Cadastro feito pelo portal do tutor.',
        pets: {
          create: { name: input.pet.name, species: input.pet.species, breed: input.pet.breed },
        },
      },
    });
    return this.auth.issue({ ...t, clientId: client.id });
  }

  /** Edita só o endereço de busca do tutor (PET-193): vale para todo pet sem troca própria. */
  async updatePickup(t: TutorClaims, input: z.infer<typeof tutorPickupSchema>): Promise<TutorMe> {
    const clientId = this.clientId(t);
    await this.prisma.client.update({
      where: { id: clientId, shopId: t.shopId },
      data: { pickupAddress: input.pickupAddress },
    });
    return this.me(t);
  }

  async addPet(t: TutorClaims, input: z.infer<typeof tutorPetSchema>): Promise<TutorMe> {
    const clientId = this.clientId(t);
    const count = await this.prisma.pet.count({ where: { clientId } });
    if (count >= 20)
      throw new AppError(400, ERROR_CODES.VALIDATION_ERROR, 'Limite de 20 pets por cadastro');
    await this.prisma.pet.create({ data: { clientId, ...input } });
    return this.me(t);
  }

  /** Foto do pet pelo portal (PET-35): só dos pets do próprio tutor; a loja vem do token. */
  async setPetPhoto(t: TutorClaims, petId: string, file: Buffer | undefined): Promise<TutorMe> {
    await this.photos.upload({ shopId: t.shopId, clientId: this.clientId(t) }, petId, file);
    return this.me(t);
  }

  async book(t: TutorClaims, input: z.infer<typeof tutorBookingSchema>): Promise<TutorMe> {
    const clientId = this.clientId(t);
    const shop = await this.shop(t);
    if (!shop.bookingEnabled)
      throw new AppError(404, ERROR_CODES.BOOKING_DISABLED, 'Agendamento online desligado');
    const pet = await this.prisma.pet.findFirst({
      where: { id: input.petId, clientId },
      select: { id: true },
    });
    if (!pet) throw new AppError(400, ERROR_CODES.VALIDATION_ERROR, 'Pet inválido');
    const service = await this.availability.onlineService(shop.id, input.serviceId);
    if (input.confirmOverCapacity) throw tutorCannotOverbook();
    const endsAt = new Date(
      new Date(input.startsAt).getTime() + (service.durationMinutes ?? 60) * 60_000,
    );
    await this.availability.book(shop, service, {
      clientId,
      petId: pet.id,
      startsAt: new Date(input.startsAt),
      endsAt,
      notes: input.notes,
      withTransport: input.withTransport,
      // O tutor nunca encaixa acima do limite: sem vaga ou sem lugar, é 409.
      allowOverbook: false,
      single: input.single,
    });
    return this.me(t);
  }

  /** Link novo (10 minutos) da foto de um atendimento do tutor; de outro tutor ou sem foto dá 404. */
  async appointmentPhoto(t: TutorClaims, id: string): Promise<TutorAppointmentPhoto> {
    const appt = await this.prisma.appointment.findFirst({
      where: { id, clientId: this.clientId(t), shopId: t.shopId, photoKey: { not: null } },
      select: { photoKey: true },
    });
    const photoUrl = await this.photos.urlFor(appt?.photoKey ?? null, APPOINTMENT_PHOTO_URL_TTL_SECONDS);
    if (!photoUrl) throw notFound('Foto');
    return { photoUrl };
  }

  async cancel(t: TutorClaims, id: string): Promise<TutorMe> {
    const clientId = this.clientId(t);
    const shop = await this.shop(t);
    const appt = await this.prisma.appointment.findFirst({
      where: { id, clientId, shopId: t.shopId },
    });
    if (!appt) throw notFound('Agendamento');
    if (!['agendado', 'confirmado'].includes(appt.status)) {
      throw new AppError(
        409,
        ERROR_CODES.INVALID_STATUS,
        'Esse atendimento não pode mais ser cancelado',
      );
    }
    if (appt.startsAt.getTime() - this.clock.now().getTime() < shop.cancelNoticeHours * 3_600_000) {
      throw new AppError(
        409,
        ERROR_CODES.TOO_LATE,
        `Cancelamentos pelo portal só até ${shop.cancelNoticeHours} horas antes. Ligue para a loja.`,
      );
    }
    await this.prisma.appointment.updateMany({
      where: { id, status: appt.status },
      data: { status: 'cancelado' },
    });
    return this.me(t);
  }
}
