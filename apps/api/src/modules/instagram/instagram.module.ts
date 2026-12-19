import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';

import { DiaryModule } from '../diary/diary.module.js';
import { InstagramController } from './instagram.controller.js';
import { InstagramClient, InstagramService } from './instagram.service.js';
import { MetaInstagramClient } from './instagram-client.js';

/**
 * Conexão com o Instagram (PET-13) e a fila "para marcar". O job de busca (@Cron) roda aqui e
 * consulta a configuração por loja (intervalo); o padrão de 120 minutos vem do banco, nunca de
 * constante no código. A mídia vai para o mesmo bucket do R2 do diário (DiaryModule).
 */
@Module({
  // forRoot: o módulo funciona sozinho (inclusive nos testes que carregam só ele).
  imports: [DiaryModule, ScheduleModule.forRoot()],
  controllers: [InstagramController],
  providers: [InstagramService, { provide: InstagramClient, useClass: MetaInstagramClient }],
  exports: [InstagramService],
})
export class InstagramModule {}