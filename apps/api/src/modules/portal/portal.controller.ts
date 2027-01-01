import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  type CalendarItem,
  type CodeRequested,
  type PublicShop,
  type PublicShopEntry,
  type Slots,
  slotsQuerySchema,
  type TutorAppointmentPhoto,
  tutorBookingSchema,
  tutorCodeRequestSchema,
  tutorCodeVerifySchema,
  tutorDayQuerySchema,
  type TutorDiaryPost,
  tutorDiaryQuerySchema,
  type TutorMe,
  type TutorPetDay,
  tutorPetSchema,
  tutorPickupSchema,
  tutorProfileSchema,
  type TutorSession,
} from '@petsystem/contracts';
import { z } from 'zod';

import { Public } from '../../common/public.decorator.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { CalendarService } from '../calendar/calendar.service.js';
import { DiaryService } from '../diary/diary.service.js';
import { PetPhotoUploadInterceptor } from '../pet-photo/pet-photo-upload.interceptor.js';
import { AvailabilityService } from './availability.service.js';
import { CurrentTutor, TutorGuard } from './tutor.guard.js';
import { TutorService } from './tutor.service.js';
import { TutorAuthService,type TutorClaims } from './tutor-auth.service.js';

/** Limite das rotas de código: o mesmo das rotas de login da loja (variável de ambiente). */
const codeLimit = {
  default: { limit: () => Number(process.env.THROTTLE_AUTH_LIMIT ?? 10), ttl: 60_000 },
};

const slugParam = (slug: string): string => slug.slice(0, 40).toLowerCase();

@Public()
@Controller('public/shops/:slug')
export class PublicShopController {
  constructor(
    @Inject(AvailabilityService) private readonly availability: AvailabilityService,
    @Inject(TutorAuthService) private readonly auth: TutorAuthService,
  ) {}

  @Get()
  async shop(@Param('slug') slug: string): Promise<PublicShop> {
    return this.availability.publicShop(await this.availability.shopBySlug(slugParam(slug)));
  }

  @Get('entrada')
  async entry(@Param('slug') slug: string): Promise<PublicShopEntry> {
    return this.availability.entry(await this.availability.shopBySlugForLogin(slugParam(slug)));
  }

  @Get('slots')
  async slots(
    @Param('slug') slug: string,
    @Query(new ZodValidationPipe(slotsQuerySchema)) q: z.infer<typeof slotsQuerySchema>,
  ): Promise<Slots> {
    const shop = await this.availability.shopBySlug(slugParam(slug));
    const service = await this.availability.onlineService(shop.id, q.serviceId);
    return { day: q.day, slots: await this.availability.slots(shop, service, q.day) };
  }

  @Post('code')
  @HttpCode(202)
  @Throttle(codeLimit)
  async requestCode(
    @Param('slug') slug: string,
    @Body(new ZodValidationPipe(tutorCodeRequestSchema))
    body: z.infer<typeof tutorCodeRequestSchema>,
  ): Promise<CodeRequested> {
    await this.auth.requestCode(slugParam(slug), body.email);
    return { ok: true };
  }

  @Post('verify')
  @HttpCode(200)
  @Throttle(codeLimit)
  verify(
    @Param('slug') slug: string,
    @Body(new ZodValidationPipe(tutorCodeVerifySchema)) body: z.infer<typeof tutorCodeVerifySchema>,
  ): Promise<TutorSession> {
    return this.auth.verify(slugParam(slug), body.email, body.code);
  }

  @Post('demo')
  @HttpCode(200)
  demo(@Param('slug') slug: string): Promise<TutorSession> {
    return this.auth.demoLogin(slugParam(slug));
  }
}

@Public()
@UseGuards(TutorGuard)
@Controller('tutor')
export class TutorController {
  constructor(
    @Inject(TutorService) private readonly tutor: TutorService,
    @Inject(DiaryService) private readonly diaryService: DiaryService,
    @Inject(CalendarService) private readonly calendar: CalendarService,
  ) {}

  @Get('me')
  me(@CurrentTutor() t: TutorClaims): Promise<TutorMe> {
    return this.tutor.me(t);
  }

  /** Diário de fotos e vídeos dos pets do tutor (só leitura). `petId` filtra por um pet. */
  @Get('diary')
  diary(
    @CurrentTutor() t: TutorClaims,
    @Query(new ZodValidationPipe(tutorDiaryQuerySchema)) q: z.infer<typeof tutorDiaryQuerySchema>,
  ): Promise<TutorDiaryPost[]> {
    return this.diaryService.listForTutor(t, q.petId);
  }

  /** Dia aberto do pet (PET-232): posts do dia por momento e a faixa de estado. Só leitura. */
  @Get('diary/day')
  diaryDay(
    @CurrentTutor() t: TutorClaims,
    @Query(new ZodValidationPipe(tutorDayQuerySchema)) q: z.infer<typeof tutorDayQuerySchema>,
  ): Promise<TutorPetDay> {
    return this.diaryService.dayForTutor(t, q.petId, q.day);
  }

  /** Calendário da creche do tutor (só leitura): dias sem creche, sem transporte e eventos. */
  @Get('calendar')
  calendarItems(@CurrentTutor() t: TutorClaims): Promise<CalendarItem[]> {
    return this.calendar.list(t.shopId);
  }

  @Post('profile')
  @HttpCode(200)
  profile(
    @CurrentTutor() t: TutorClaims,
    @Body(new ZodValidationPipe(tutorProfileSchema)) body: z.infer<typeof tutorProfileSchema>,
  ): Promise<TutorSession> {
    return this.tutor.createProfile(t, body);
  }

  /** Edita só o endereço de busca do tutor (PET-193); sem rota por pet. */
  @Put('pickup-address')
  @HttpCode(200)
  pickupAddress(
    @CurrentTutor() t: TutorClaims,
    @Body(new ZodValidationPipe(tutorPickupSchema)) body: z.infer<typeof tutorPickupSchema>,
  ): Promise<TutorMe> {
    return this.tutor.updatePickup(t, body);
  }

  @Post('pets')
  addPet(
    @CurrentTutor() t: TutorClaims,
    @Body(new ZodValidationPipe(tutorPetSchema)) body: z.infer<typeof tutorPetSchema>,
  ): Promise<TutorMe> {
    return this.tutor.addPet(t, body);
  }

  /** Envia ou troca a foto de um pet do tutor (multipart, campo "file"). Pet alheio dá 404. */
  @Put('pets/:petId/photo')
  @UseInterceptors(PetPhotoUploadInterceptor)
  petPhoto(
    @CurrentTutor() t: TutorClaims,
    @Param('petId', ParseUUIDPipe) petId: string,
    @UploadedFile() file: { buffer: Buffer } | undefined,
  ): Promise<TutorMe> {
    return this.tutor.setPetPhoto(t, petId, file?.buffer);
  }

  @Post('appointments')
  book(
    @CurrentTutor() t: TutorClaims,
    @Body(new ZodValidationPipe(tutorBookingSchema)) body: z.infer<typeof tutorBookingSchema>,
  ): Promise<TutorMe> {
    return this.tutor.book(t, body);
  }

  /** Link novo da foto do atendimento (10 minutos). Atendimento de outro tutor dá 404. */
  @Get('appointments/:id/photo')
  appointmentPhoto(
    @CurrentTutor() t: TutorClaims,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TutorAppointmentPhoto> {
    return this.tutor.appointmentPhoto(t, id);
  }

  @Post('appointments/:id/cancel')
  @HttpCode(200)
  cancel(@CurrentTutor() t: TutorClaims, @Param('id', ParseUUIDPipe) id: string): Promise<TutorMe> {
    return this.tutor.cancel(t, id);
  }
}
