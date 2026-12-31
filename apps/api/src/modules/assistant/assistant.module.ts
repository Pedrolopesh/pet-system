import { Module } from '@nestjs/common';

import { PortalModule } from '../portal/portal.module.js';
import { TutorGuard } from '../portal/tutor.guard.js';
import { AssistantController } from './assistant.controller.js';
import { AssistantService } from './assistant.service.js';
import { AnthropicAssistantProvider, AssistantProvider } from './assistant-provider.js';

/** Agente de IA do tutor (PET-36). Os testes trocam o AssistantProvider pelo fake. */
@Module({
  imports: [PortalModule],
  controllers: [AssistantController],
  providers: [AssistantService, TutorGuard, { provide: AssistantProvider, useClass: AnthropicAssistantProvider }],
})
export class AssistantModule {}
