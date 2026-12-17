import { POST_TYPES, type PostType } from '@petsystem/contracts';

/**
 * Modelos prontos de post (PET-16). Um modelo único por tipo: o texto vem daqui e a creche só
 * edita. Ligar IA depois é trocar o preenchimento por um botão opcional — o resto do fluxo é o
 * mesmo.
 */
export type MarketingTemplate = {
  type: PostType;
  name: string;
  headline: string;
  text: string;
  caption: string;
};

const TEMPLATES: Record<PostType, Omit<MarketingTemplate, 'type'>> = {
  aviso: {
    name: 'Aviso',
    headline: 'Aviso',
    text: 'Confira as informações abaixo',
    caption: 'Olá, famílias!\n\n',
  },
  criativo: {
    name: 'Criativo',
    headline: 'Sua ideia aqui',
    text: 'Escreva a frase do post',
    caption: '',
  },
  momento: {
    name: 'Momento da creche',
    headline: 'Momento da creche',
    text: 'Um dia de muita brincadeira',
    caption: 'Olha só esse momento com a gente!\n\n',
  },
};

export const isPostType = (value: unknown): value is PostType =>
  typeof value === 'string' && (POST_TYPES as readonly string[]).includes(value);

/** O modelo do tipo; `null` quando o tipo não existe. */
export const marketingTemplate = (type: unknown): MarketingTemplate | null =>
  isPostType(type) ? { type, ...TEMPLATES[type] } : null;