import { Transcriber } from '../src/modules/transcription/transcriber.js';

/** Serviço de transcrição simulado (PET-234): conta as chamadas e pode simular o serviço fora do ar. */
export class FakeTranscriber extends Transcriber {
  ready = true;
  down = false;
  text = 'Mel comeu tudo e brincou muito no parque.';
  calls = 0;

  transcribe(): Promise<string> {
    this.calls++;
    if (this.down) return Promise.reject(new Error('serviço fora do ar'));
    return Promise.resolve(this.text);
  }

  reset(): void {
    this.ready = true;
    this.down = false;
    this.text = 'Mel comeu tudo e brincou muito no parque.';
    this.calls = 0;
  }
}
