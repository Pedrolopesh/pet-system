import { Module } from '@nestjs/common';

import { Transcriber, WhisperTranscriber } from './transcriber.js';

/** Único lugar que escolhe o serviço de transcrição (PET-234). Os testes trocam o Transcriber por um falso. */
@Module({
  providers: [{ provide: Transcriber, useClass: WhisperTranscriber }],
  exports: [Transcriber],
})
export class TranscriptionModule {}
