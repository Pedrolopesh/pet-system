# Contratos da API (PET-70)

Toda rota da API tem contrato em `packages/contracts`: a entrada (body e query) é validada por
`ZodValidationPipe` com schema do pacote e a saída é um tipo exportado pelo pacote (sem validação
em runtime na resposta). Parâmetros de rota (`:id`, `:slug`, `:token`) não ganham rejeição nova:
`:id` segue `ParseUUIDPipe` e `:slug`/`:token` seguem a normalização atual.

Uma linha por rota. A coluna "Entrada" traz o schema Zod de `packages/contracts` (ou "nenhuma
entrada"); a coluna "Saída" traz o tipo exportado por `packages/contracts`. O teste
`apps/api/src/common/contracts-coverage.spec.ts` confere esta lista contra os controllers no CI.

## Auth (`/auth`)

| Método | Caminho | Entrada | Saída |
| --- | --- | --- | --- |
| `POST` | `/auth/signup` | `signupSchema` | `AuthResponse` |
| `POST` | `/auth/login` | `loginSchema` | `AuthResponse` |
| `POST` | `/auth/code` | `staffCodeRequestSchema` | `CodeRequested` |
| `POST` | `/auth/code/verify` | `staffCodeVerifySchema` | `AuthResponse` |
| `POST` | `/auth/demo` | nenhuma entrada | `AuthResponse` |
| `GET` | `/auth/invites/:token` | nenhuma entrada (`:token` normalizado) | `InvitePreview` |
| `POST` | `/auth/invites/accept` | `inviteAcceptSchema` | `AuthResponse` |
| `POST` | `/auth/refresh` | `refreshSchema` | `AuthResponse` |
| `POST` | `/auth/logout` | nenhuma entrada | `void` |
| `GET` | `/auth/me` | nenhuma entrada | `Me` |

## Conta e marca (`/account`, `/account/brand`)

| Método | Caminho | Entrada | Saída |
| --- | --- | --- | --- |
| `GET` | `/account` | nenhuma entrada | `Account` |
| `PATCH` | `/account/shop` | `shopSettingsSchema` | `Shop` |
| `PATCH` | `/account/booking` | `bookingSettingsSchema` | `Shop` |
| `PATCH` | `/account/transport` | `transportSettingsSchema` | `Shop` |
| `POST` | `/account/plan` | `planChangeSchema` | `Shop` |
| `GET` | `/account/drivers` | nenhuma entrada | `DriverListItem[]` |
| `POST` | `/account/drivers` | `driverInviteSchema` | `DriverInvite` |
| `POST` | `/account/drivers/:id/code` | nenhuma entrada | `DriverInvite` |
| `GET` | `/driver/route/today` | token do motorista | `DriverRouteToday` |
| `POST` | `/driver/departure` | `transportDepartureSchema` | `TransportRoute` |
| `PATCH` | `/driver/stops/:id` | `transportStopMarkSchema` | `TransportRoute` |
| `POST` | `/account/invites` | `inviteCreateSchema` | `InviteLink` |
| `DELETE` | `/account/invites/:id` | nenhuma entrada | `void` |
| `PATCH` | `/account/members/:id` | `memberRoleSchema` | `void` |
| `DELETE` | `/account/members/:id` | nenhuma entrada | `void` |
| `GET` | `/account/permissions` | nenhuma entrada | `PermissionGrant[]` |
| `POST` | `/account/permissions` | `permissionGrantCreateSchema` | `PermissionGrant` |
| `DELETE` | `/account/permissions/:id` | nenhuma entrada | `void` |
| `PATCH` | `/account/brand/color` | `brandColorInputSchema` | `Shop` |
| `POST` | `/account/brand/:kind` | multipart (campo `file`); `:kind` por `brandImageKindSchema` | `Shop` |
| `DELETE` | `/account/brand/:kind` | nenhuma entrada (`:kind` por `brandImageKindSchema`) | `Shop` |

## Agenda (`/appointments`)

| Método | Caminho | Entrada | Saída |
| --- | --- | --- | --- |
| `GET` | `/appointments` | `agendaQuerySchema` | `Appointment[]` |
| `GET` | `/appointments/:id` | nenhuma entrada | `Appointment` |
| `POST` | `/appointments` | `appointmentInputSchema` | `Appointment` |
| `PATCH` | `/appointments/:id` | `appointmentUpdateSchema` | `Appointment` |
| `POST` | `/appointments/:id/status` | `appointmentStatusInputSchema` | `Appointment` |
| `POST` | `/appointments/:id/photo` | multipart, campo `file` (JPEG, PNG ou WebP, até 5 MB) | `Appointment` |
| `DELETE` | `/appointments/:id/photo` | nenhuma entrada | `Appointment` |
| `GET` | `/appointments/:id/car` | nenhuma entrada | `CarStatus` |
| `PATCH` | `/appointments/:id/car` | `carStateInputSchema` | `CarStatus` |
| `PATCH` | `/appointments/:id/car-forecast` | `carForecastInputSchema` | `CarStatus` |

## Creche (`/creche`)

| Método | Caminho | Entrada | Saída |
| --- | --- | --- | --- |
| `GET` | `/creche/painel` | nenhuma entrada | `CrechePainel` |
| `GET` | `/creche/hoje` | nenhuma entrada | `Hoje` |
| `GET` | `/creche/busca` | nenhuma entrada (`q` na query) | `HojeSearchHit[]` |
| `GET` | `/creche/turmas` | `turmasQuerySchema` | `TurmasDay` |
| `PATCH` | `/creche/pets/:id/porte` | `petSizeSchema` | `PetSizeResult` |
| `GET` | `/creche/planta` | nenhuma entrada | `PlantaConfig` |
| `PUT` | `/creche/planta` | `plantaConfigSchema` | `PlantaConfig` |
| `DELETE` | `/creche/planta` | nenhuma entrada | `PlantaConfig` |
| `PATCH` | `/creche/visitas/:id/comodo` | `moveRoomSchema` | `MoveRoomResult` |
| `GET` | `/creche/entrada/:petId` | nenhuma entrada | `EntryPrep` |
| `POST` | `/creche/entrada` | `entrySchema` | `EntryResult` |
| `GET` | `/creche/saida/:id` | nenhuma entrada | `ExitPrep` |
| `POST` | `/creche/saida` | `exitSchema` | `ExitResult` |
| `POST` | `/creche/pronto` | `readySchema` | `ExitResult` |
| `POST` | `/creche/desfazer` | `undoSchema` | `ExitResult` |
| `POST` | `/creche/termo/:petId` | `termSchema` | `TermResult` |
| `GET` | `/creche/vagas` | nenhuma entrada (`from` na query) | `VagasWeek` |
| `GET` | `/creche/vagas/dia/:day` | nenhuma entrada | `VagasDayDetail` |
| `GET` | `/creche/vagas/pet/:petId` | `reservePetQuerySchema` | `ReservePet` |
| `POST` | `/creche/vagas/reservar` | `reserveSchema` | `ReserveResult` |
| `POST` | `/creche/vagas/dia/fechar` | `closeDaySchema` | `CloseDayResult` |
| `POST` | `/creche/vagas/dia/:day/reabrir` | nenhuma entrada | `ReopenDayResult` |
| `POST` | `/creche/vagas/liberar` | `releaseSchema` | `ReleaseResult` |
| `POST` | `/creche/vagas/espera` | `waitSchema` | `WaitEntry[]` |
| `DELETE` | `/creche/vagas/espera/:id` | nenhuma entrada | `WaitEntry[]` |
| `POST` | `/creche/vagas/espera/:id/reservar` | `promoteSchema` | `ReserveResult` |
| `GET` | `/creche/pets` | nenhuma entrada (`q`, `filter` e `page` na query) | `PetList` |
| `GET` | `/creche/pets/:id` | nenhuma entrada | `PetFicha` |
| `PATCH` | `/creche/pets/:id` | `petEditSchema` | `PetFicha` |
| `PATCH` | `/creche/pets/:id/endereco` | `petPickupSchema` | `PetFicha` |
| `POST` | `/creche/pets/:id/autorizados` | `authorizedSchema` | `PetFicha` |
| `DELETE` | `/creche/pets/:id/autorizados/:personId` | nenhuma entrada | `PetFicha` |
| `GET` | `/creche/pacotes` | nenhuma entrada | `Pacotes` |
| `POST` | `/creche/pacotes/vender` | `sellPackageSchema` | `SellPackageResult` |

## Pedidos de reserva (`/tutor/reservas` e `/creche/pedidos`)

| Método | Caminho | Entrada | Saída |
| --- | --- | --- | --- |
| `GET` | `/tutor/reservas/opcoes` | nenhuma entrada | `QuoteOptions` |
| `POST` | `/tutor/reservas/orcamento` | `quoteSchema` | `Quote` |
| `POST` | `/tutor/reservas/pedidos` | `quoteSchema` | `RequestView` |
| `GET` | `/tutor/reservas/pedidos` | nenhuma entrada | `TutorRequests` |
| `POST` | `/tutor/reservas/pedidos/:id/aceitar` | nenhuma entrada | `RequestView` |
| `POST` | `/tutor/reservas/pedidos/:id/recusar` | nenhuma entrada | `RequestView` |
| `POST` | `/tutor/reservas/pedidos/:id/cancelar` | nenhuma entrada | `RequestView` |
| `GET` | `/creche/pedidos` | nenhuma entrada | `Queue` |
| `POST` | `/creche/pedidos/:id/confirmar` | `confirmRequestSchema` | `RequestView` |
| `POST` | `/creche/pedidos/:id/mudanca` | `proposalSchema` | `RequestView` |
| `POST` | `/creche/pedidos/:id/recusar` | `refuseSchema` | `RequestView` |
| `POST` | `/creche/pedidos/:id/pagamento` | `registerPaymentSchema` | `RequestView` |
| `DELETE` | `/creche/pedidos/:id/pagamento` | — | `RequestView` |

## Pacotes e saldo (`/packages`)

| Método | Caminho | Entrada | Saída |
| --- | --- | --- | --- |
| `GET` | `/packages/pets/:id/balance` | nenhuma entrada | `PetBalance` |
| `GET` | `/packages/clients/:id/balance` | nenhuma entrada | `ClientBalance` |

## Vendas (`/sales`)

| Método | Caminho | Entrada | Saída |
| --- | --- | --- | --- |
| `GET` | `/sales` | `saleQuerySchema` | `Page<Sale>` |
| `GET` | `/sales/:id` | nenhuma entrada | `Sale` |
| `POST` | `/sales` | `saleInputSchema` | `Sale` |

## Produtos (`/products`)

| Método | Caminho | Entrada | Saída |
| --- | --- | --- | --- |
| `GET` | `/products` | `productQuerySchema` | `Product[]` |
| `POST` | `/products` | `productInputSchema` | `Product` |
| `PATCH` | `/products/:id` | `productUpdateSchema` | `Product` |
| `POST` | `/products/:id/stock` | `stockAdjustSchema` | `Product` |

## Clientes e equipe (`/clients`, `/employees`)

| Método | Caminho | Entrada | Saída |
| --- | --- | --- | --- |
| `GET` | `/clients` | `searchSchema` | `Client[]` |
| `GET` | `/clients/:id` | nenhuma entrada | `ClientDetail` |
| `POST` | `/clients` | `clientInputSchema` | `Client` |
| `PUT` | `/clients/:id` | `clientInputSchema` | `Client` |
| `GET` | `/clients/:id/support-count` | nenhuma entrada | `ClientSupportCount` |
| `DELETE` | `/clients/:id` | `clientRemoveQuerySchema` | `void` |
| `PUT` | `/pets/:petId/photo` | multipart, campo `file` (JPEG, PNG ou WebP, até 5 MB) | `Pet` |
| `GET` | `/employees` | nenhuma entrada | `Employee[]` |
| `POST` | `/employees` | `employeeInputSchema` | `Employee` |
| `PUT` | `/employees/:id` | `employeeInputSchema` | `Employee` |

## Clínica

| Método | Caminho | Entrada | Saída |
| --- | --- | --- | --- |
| `GET` | `/pets/:id/clinical` | nenhuma entrada | `ClinicalFile` |
| `PATCH` | `/pets/:id/health` | `petHealthSchema` | `ClinicalPet` |
| `POST` | `/pets/:id/records` | `recordInputSchema` | `MedicalRecord` |
| `PUT` | `/records/:id` | `recordInputSchema` | `MedicalRecord` |
| `GET` | `/records/:id/prescription` | nenhuma entrada | `PrescriptionDoc` |
| `POST` | `/pets/:id/vaccinations` | `vaccinationInputSchema` | `Vaccination` |
| `DELETE` | `/vaccinations/:id` | nenhuma entrada | `void` |
| `GET` | `/vaccinations/due` | `dueQuerySchema` | `DueVaccine[]` |

## Calendário (`/calendario`)

| Método | Caminho | Entrada | Saída |
| --- | --- | --- | --- |
| `GET` | `/calendario` | nenhuma entrada | `CalendarItem[]` |
| `POST` | `/calendario` | `calendarItemSchema` | `CalendarItem` |
| `PATCH` | `/calendario/:id` | `calendarItemSchema` | `CalendarItem` |
| `DELETE` | `/calendario/:id` | nenhuma entrada | `void` |

## Relatórios

| Método | Caminho | Entrada | Saída |
| --- | --- | --- | --- |
| `GET` | `/reports` | `reportQuerySchema` | `Report` |
| `GET` | `/financial` | `financialQuerySchema` | `Financial` |
| `GET` | `/dashboard` | nenhuma entrada | `Dashboard` |

## Notas (`/notes`)

| Método | Caminho | Entrada | Saída |
| --- | --- | --- | --- |
| `GET` | `/notes` | nenhuma entrada | `Note[]` |
| `POST` | `/notes` | `noteInputSchema` | `Note` |
| `PATCH` | `/notes/:id` | `noteUpdateSchema` | `Note` |
| `DELETE` | `/notes/:id` | nenhuma entrada | `void` |

## Avisos (`/notices`)

| Método | Caminho | Entrada | Saída |
| --- | --- | --- | --- |
| `GET` | `/notices` | nenhuma entrada | `TutorNotice[]` |
| `POST` | `/notices` | `noticeInputSchema` | `TutorNotice` |

## Notificações (`/notifications`)

| Método | Caminho | Entrada | Saída |
| --- | --- | --- | --- |
| `GET` | `/notifications` | `notificationListQuerySchema` | `NotificationList` |
| `POST` | `/notifications/:id/answer` | nenhuma entrada | `NotificationItem` |
| `GET` | `/notifications/push-key` | nenhuma entrada | `PushKey` |

## Suporte (`/tutor/support`, `/support`)

| Método | Caminho | Entrada | Saída |
| --- | --- | --- | --- |
| `GET` | `/tutor/support` | nenhuma entrada | `TutorConversation` |
| `POST` | `/tutor/support/messages` | `tutorSupportMessageSchema` | `TutorConversation` |
| `GET` | `/support/conversations` | nenhuma entrada | `SupportConversation[]` |
| `GET` | `/support/conversations/:id` | nenhuma entrada | `SupportThread` |
| `POST` | `/support/conversations/:id/reply` | `supportReplySchema` | `SupportThread` |

## Assistente de IA do tutor (`/tutor/assistant`)

| Método | Caminho | Entrada | Saída |
| --- | --- | --- | --- |
| `GET` | `/tutor/assistant` | nenhuma entrada | `AssistantThread` |
| `POST` | `/tutor/assistant/messages` | `assistantMessageSchema` | `AssistantThread` |

## Diário (`/diary`)

| Método | Caminho | Entrada | Saída |
| --- | --- | --- | --- |
| `GET` | `/diary/settings` | nenhuma entrada | `DiarySettings` |
| `GET` | `/diary/config` | nenhuma entrada | `DiaryConfigState` |
| `POST` | `/diary/config/review` | `diaryConfigReviewInputSchema` | `DiaryConfigReview` |
| `PUT` | `/diary/config` | `diaryConfigSaveInputSchema` (só grava o que passou pela conferência) | `DiaryConfigState` |
| `GET` | `/diary/summary` | `diarySummaryQuerySchema` | `DiarySummary` |
| `GET` | `/diary` | `diaryPetQuerySchema` | `DiaryPost[]` |
| `POST` | `/diary` | multipart (campos `files` e `audio`); corpo validado por `diaryPostInputSchema` | `DiaryPost` |
| `PUT` | `/diary/transcription` | `transcriptionSettingInputSchema` | `TranscriptionSettings` |
| `PATCH` | `/diary/media/:mediaId/transcript` | `transcriptEditInputSchema` | `DiaryMedia` |
| `DELETE` | `/diary/:id` | nenhuma entrada | `void` |
| `DELETE` | `/diary/:id/pets/:petId` | nenhuma entrada | `DiaryUntagResult` |

## Instagram (`/instagram`)

| Método | Caminho | Entrada | Saída |
| --- | --- | --- | --- |
| `GET` | `/instagram/status` | nenhuma entrada | `InstagramStatus` |
| `GET` | `/instagram/settings` | nenhuma entrada | `InstagramSettings` |
| `PATCH` | `/instagram/settings` | `instagramSettingsInputSchema` | `InstagramSettings` |
| `POST` | `/instagram/connect` | `instagramConnectInputSchema` | `InstagramConnectResult` |
| `DELETE` | `/instagram/connection` | nenhuma entrada | `InstagramActionResult` |
| `POST` | `/instagram/queue/:id/mark` | `instagramMarkSchema` | `InstagramActionResult` |
| `DELETE` | `/instagram/queue/:id` | nenhuma entrada | `InstagramActionResult` |

## Marketing (`/marketing/posts`)

| Método | Caminho | Entrada | Saída |
| --- | --- | --- | --- |
| `GET` | `/marketing/posts` | nenhuma entrada | `MarketingList` |
| `GET` | `/marketing/posts/photo-policy` | nenhuma entrada | `MarketingPhotoPolicy` |
| `GET` | `/marketing/dicas` | consulta `segmento` (opcional) | `MarketingTips` |
| `POST` | `/marketing/posts` | `marketingPostCreateSchema` | `MarketingPost` |
| `PATCH` | `/marketing/posts/:id` | `marketingPostUpdateSchema` | `MarketingPost` |
| `POST` | `/marketing/posts/:id/render` | nenhuma entrada | `MarketingPost` |
| `POST` | `/marketing/posts/:id/photo` | multipart (campo `file`) | `MarketingPost` |
| `DELETE` | `/marketing/posts/:id/photo` | nenhuma entrada | `MarketingPost` |
| `GET` | `/marketing/posts/:id/export` | nenhuma entrada | `void` (arquivo) |
| `POST` | `/marketing/posts/:id/published` | nenhuma entrada | `MarketingPost` |
| `POST` | `/marketing/posts/:id/schedule` | `marketingScheduleSchema` | `MarketingPost` |

## Portal do tutor (`/public/shops/:slug`, `/tutor`)

| Método | Caminho | Entrada | Saída |
| --- | --- | --- | --- |
| `GET` | `/public/shops/:slug` | nenhuma entrada (`:slug` normalizado) | `PublicShop` |
| `GET` | `/public/shops/:slug/entrada` | nenhuma entrada (`:slug` normalizado; vale com o agendamento online desligado) | `PublicShopEntry` |
| `GET` | `/public/shops/:slug/slots` | `slotsQuerySchema` | `Slots` |
| `POST` | `/public/shops/:slug/code` | `tutorCodeRequestSchema` | `CodeRequested` |
| `POST` | `/public/shops/:slug/verify` | `tutorCodeVerifySchema` | `TutorSession` |
| `POST` | `/public/shops/:slug/demo` | nenhuma entrada | `TutorSession` |
| `POST` | `/public/shops/:slug/driver/verify` | `driverVerifySchema` | `DriverSession` |
| `GET` | `/tutor/me` | nenhuma entrada | `TutorMe` |
| `GET` | `/tutor/transport/car` | token do tutor | `CarStatus[]` |
| `GET` | `/tutor/diary` | `tutorDiaryQuerySchema` | `TutorDiaryPost[]` |
| `GET` | `/tutor/diary/day` | `tutorDayQuerySchema` | `TutorPetDay` |
| `GET` | `/tutor/calendar` | nenhuma entrada | `CalendarItem[]` |
| `POST` | `/tutor/profile` | `tutorProfileSchema` | `TutorSession` |
| `POST` | `/tutor/pets` | `tutorPetSchema` | `TutorMe` |
| `PUT` | `/tutor/pickup-address` | `tutorPickupSchema` | `TutorMe` |
| `PUT` | `/tutor/pets/:petId/photo` | multipart, campo `file` (JPEG, PNG ou WebP, até 5 MB) | `TutorMe` |
| `POST` | `/tutor/appointments` | `tutorBookingSchema` | `TutorMe` |
| `POST` | `/tutor/appointments/:id/cancel` | nenhuma entrada | `TutorMe` |
| `GET` | `/tutor/appointments/:id/photo` | nenhuma entrada | `TutorAppointmentPhoto` |

## Aviso de vacina (`/vaccine-reminders`)

| Método | Caminho | Entrada | Saída |
| --- | --- | --- | --- |
| `GET` | `/vaccine-reminders` | nenhuma entrada | `VaccineReminderSettings` |
| `PATCH` | `/vaccine-reminders` | `vaccineReminderSchema` | `VaccineReminderSettings` |

## Transporte (`/transport`)

| Método | Caminho | Entrada | Saída |
| --- | --- | --- | --- |
| `GET` | `/transport/settings` | nenhuma entrada | `TransportSettings` |
| `PATCH` | `/transport/settings` | `transportSettingsSchema` | `TransportSettings` |
| `GET` | `/transport/routes` | `transportRouteQuerySchema` | `TransportRoute` |
| `POST` | `/transport/routes/reorder` | `transportRouteReorderSchema` | `TransportRoute` |

## Fora do contrato

| Método | Caminho | Entrada | Saída |
| --- | --- | --- | --- |
| `GET` | `/health` | **fora do contrato** (infraestrutura; sem schema e sem tipo em contracts) | — |