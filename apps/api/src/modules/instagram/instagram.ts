import { diaryFolder } from '../diary/diary.service.js';

/**
 * A mídia importada é baixada para o bucket do R2 da loja antes de entrar na fila: a URL do CDN da
 * Meta expira. A pasta da creche é a mesma do diário (shops/{shopId}/diary/), só que em "instagram/",
 * para a rotina do diário (que apaga arquivos de posts apagados) nunca tocar nesse objeto.
 * O banco guarda só a URL do bucket, nunca a da Meta.
 */
export const instagramMediaFolder = (shopId: string): string => `${diaryFolder(shopId)}instagram/`;