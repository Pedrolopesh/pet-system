import { Module } from '@nestjs/common';

import { PortalModule } from '../portal/portal.module.js';
import { SupportPanelController, TutorSupportController } from './support.controller.js';
import { SupportTutorGuard } from './support.guard.js';
import { SupportService } from './support.service.js';
import { HttpSupportAgent, SupportAgent } from './support-agent.js';

/**
 * Atendimento "Fale com a creche" (PET-14). O provedor de modelo entra por adaptador
 * (HttpSupportAgent lê a URL e a chave do ambiente; sem as duas, o adaptador devolve null e o
 * tutor fica com o acuse fixo). Os testes trocam o SupportAgent pelo fake.
 */
@Module({
  imports: [PortalModule],
  controllers: [TutorSupportController, SupportPanelController],
  providers: [SupportService, { provide: SupportAgent, useClass: HttpSupportAgent }, SupportTutorGuard],
})
export class SupportModule {}