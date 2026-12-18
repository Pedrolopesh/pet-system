import { Injectable } from '@nestjs/common';

import { InstagramClient, type InstagramItem } from './instagram.service.js';

/**
 * Cliente da API da Meta (PET-18). Enquanto o app da Meta não está aprovado, nada é buscado:
 * `approved` é false e a rotina não chama a Meta para nenhuma loja (a ponte é o diário do PET-12).
 *
 * Quando o PET-18 chegar, esta classe passa a chamar a Graph API com o token guardado em
 * instagram_connections.access_token (só no banco) e devolve os itens com a mídia já baixada em
 * disco (a URL do CDN da Meta expira em minutos).
 */
@Injectable()
export class MetaInstagramClient extends InstagramClient {
  readonly approved = false;

  async fetch(): Promise<InstagramItem[]> {
    // App da Meta ainda em aprovação: não há nada para buscar.
    return Promise.resolve([]);
  }
}
