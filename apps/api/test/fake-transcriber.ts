import { Transcriber } from '../src/modules/transcription/transcriber.js';

/** Serviço de transcrição simulado (PET-234): conta as chamadas, pode cair e pode demorar até o teste liberar. */
export class FakeTranscriber extends Transcriber {
  ready = true;
  down = false;
  text = 'Mel comeu tudo e brincou muito no parque.';
  calls = 0;
  /** Enquanto existir, a transcrição espera por ele (simula serviço lento). */
  gate: Promise<void> | null = null;

  async transcribe(): Promise<string> {
    this.calls++;
    if (this.gate) await this.gate;
    if (this.down) throw new Error('serviço fora do ar');
    return this.text;
  }

  reset(): void {
    this.ready = true;
    this.down = false;
    this.text = 'Mel comeu tudo e brincou muito no parque.';
    this.calls = 0;
    this.gate = null;
  }
}
