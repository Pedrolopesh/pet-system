import { z } from 'zod';

/**
 * Dicas de marketing (PET-17): uma biblioteca fixa, escrita pelo produto, por segmento. O painel
 * mostra uma dica por semana, na ordem da biblioteca, e recomeça no fim. Sem IA e sem integração
 * com a Meta: os dois links apenas abrem sites da Meta em outra aba.
 */
export const TIP_SEGMENTS = ['creche', 'hotel', 'petshop', 'clinica'] as const;
export type TipSegment = (typeof TIP_SEGMENTS)[number];
export const tipSegmentSchema = z.enum(TIP_SEGMENTS);

export const TIP_SEGMENT_LABELS: Record<TipSegment, string> = {
  creche: 'Creche',
  hotel: 'Hotel',
  petshop: 'Pet shop',
  clinica: 'Clínica',
};

export type MarketingTip = { title: string; text: string };

export const marketingTipSchema = z.object({ title: z.string(), text: z.string() });

/** Links externos dos botões. O app só abre em nova aba; nunca chama estes domínios. */
export const INSTAGRAM_URL = 'https://www.instagram.com';
export const META_ADS_MANAGER_URL = 'https://www.facebook.com/ads/manager';

export const MARKETING_TIPS: Record<TipSegment, readonly MarketingTip[]> = {
  creche: [
    {
      title: 'Um dia na creche, em 30 segundos',
      text: 'Grave um vídeo curto da chegada, da brincadeira e da soneca. Mostre a rotina para quem ainda não conhece a creche. Peça autorização do tutor antes de mostrar o pet.',
    },
    {
      title: 'Apresente a equipe',
      text: 'Poste uma foto de cada cuidador com o nome e o jeito dele com os pets. O tutor confia mais em quem já viu o rosto.',
    },
    {
      title: 'Pet da semana',
      text: 'Escolha um pet, com a autorização do tutor, e conte uma curiosidade dele. Os tutores marcam amigos e o post alcança mais gente.',
    },
    {
      title: 'Bastidores da higiene',
      text: 'Mostre a limpeza do espaço e o cuidado com a água e a comida. Vale um carrossel com três fotos e uma legenda curta.',
    },
    {
      title: 'Dicas de adaptação',
      text: 'Explique como é o primeiro dia de um cão novo na creche. Responder a dúvida comum ajuda quem está decidindo.',
    },
    {
      title: 'Aviso de vagas',
      text: 'Avise quando abrir vaga para os próximos dias, com o contato para reservar. Use a imagem do post de aviso do próprio app.',
    },
    {
      title: 'Depoimento de tutor',
      text: 'Peça a um tutor uma frase sobre a experiência e publique com o nome dele, se ele deixar. Prova social vende mais do que anúncio.',
    },
    {
      title: 'Brincadeiras do mês',
      text: 'Conte quais atividades o grupo fez: piscina, circuito, focinho no gelo. Uma foto por atividade já rende uma sequência de stories.',
    },
    {
      title: 'Energia na chegada e na saída',
      text: 'Mostre o pet agitado na chegada e tranquilo na saída. Explique o quanto a brincadeira ajuda na rotina de casa.',
    },
  ],
  hotel: [
    {
      title: 'Tour pelas acomodações',
      text: 'Grave um vídeo andando pelos quartos e áreas de descanso. O tutor quer ver onde o pet vai dormir antes de reservar.',
    },
    {
      title: 'Rotina de um hóspede',
      text: 'Conte a agenda do pet: passeio, refeição, brincadeira e descanso. Mostre que cada hóspede tem horário e cuidado próprios.',
    },
    {
      title: 'Aviso de datas cheias',
      text: 'Antes de feriado e férias, avise quantas vagas restam e como reservar. Quem se planeja cedo garante lugar.',
    },
    {
      title: 'Recado do hóspede',
      text: 'Publique uma foto do pet com um bilhete simples, como "estou me divertindo". Com autorização, o tutor compartilha e a divulgação cresce.',
    },
    {
      title: 'O que levar na mala',
      text: 'Liste o que o tutor deve trazer: ração, remédios, caminha e brinquedo. Reduz dúvida no atendimento e mostra organização.',
    },
    {
      title: 'Cuidado com remédio e dieta',
      text: 'Explique como a equipe segue a receita e o horário de cada pet. Passa segurança para quem tem pet em tratamento.',
    },
    {
      title: 'Transporte de ida e volta',
      text: 'Se a creche leva e busca, mostre o carro e o trajeto. A comodidade pesa na decisão de quem não tem tempo.',
    },
    {
      title: 'Depoimento de quem voltou',
      text: 'Poste a mensagem de um tutor que reservou de novo. Mostra que o hotel cumpre o que promete.',
    },
  ],
  petshop: [
    {
      title: 'Banho e tosa: antes e depois',
      text: 'Poste a foto do pet antes e depois do banho, com a autorização do tutor. É o conteúdo que mais gera reação.',
    },
    {
      title: 'Produto da semana',
      text: 'Escolha um produto, mostre para que serve e diga o preço. Uma foto boa e uma frase curta bastam.',
    },
    {
      title: 'Dica de cuidado em casa',
      text: 'Ensine algo simples, como escovar o pelo ou cortar a unha. Quem aprende com você volta para comprar.',
    },
    {
      title: 'Aviso de horário especial',
      text: 'Em feriados, avise o horário de funcionamento e os horários livres de banho. Evita ligação e enche a agenda.',
    },
    {
      title: 'Conheça o tosador',
      text: 'Apresente quem faz o atendimento, com nome e uma história curta. Cria vínculo com a loja.',
    },
    {
      title: 'Pacote de banhos',
      text: 'Mostre o pacote mensal e o quanto o tutor economiza. Uma imagem com o preço claro funciona melhor que texto longo.',
    },
    {
      title: 'Aniversário do pet',
      text: 'Comemore o aniversário dos clientes fiéis com uma foto. O tutor compartilha e traz amigos.',
    },
    {
      title: 'Perguntas do balcão',
      text: 'Responda em um post a dúvida que mais aparece no atendimento. Rende conteúdo sem esforço.',
    },
    {
      title: 'Novidades que chegaram',
      text: 'Avise quando chegar ração, brinquedo ou acessório novo. Use stories, que somem em um dia e pedem pressa.',
    },
  ],
  clinica: [
    {
      title: 'Calendário de vacinas',
      text: 'Explique quais vacinas o filhote precisa e quando. Convide o tutor a marcar o reforço pelo contato da clínica.',
    },
    {
      title: 'Sinais para procurar o veterinário',
      text: 'Liste três sinais de alerta, como apatia, vômito e perda de apetite. Informação útil gera confiança.',
    },
    {
      title: 'Conheça o veterinário',
      text: 'Apresente o profissional com formação e área de interesse. O tutor escolhe quem já conhece.',
    },
    {
      title: 'Cuidados com o calor',
      text: 'No verão, ensine a evitar passeio em horário quente e a oferecer água. Tema sazonal costuma ser bem compartilhado.',
    },
    {
      title: 'Revisão anual',
      text: 'Lembre que o pet adulto precisa de revisão por ano. Informe como agendar e o que a consulta inclui.',
    },
    {
      title: 'Bastidores da clínica',
      text: 'Mostre a sala de atendimento limpa e organizada, sem exibir pacientes em procedimento. Passa segurança e profissionalismo.',
    },
    {
      title: 'Mitos e verdades',
      text: 'Escolha um mito comum, como "cachorro come qualquer coisa", e explique a verdade. Formato curto e fácil de salvar.',
    },
    {
      title: 'Aviso de campanha',
      text: 'Se tiver campanha de vacina ou de castração, publique datas e vagas. Use a imagem de aviso do app.',
    },
    {
      title: 'Cuidados depois da cirurgia',
      text: 'Resuma como cuidar do pet em casa depois do procedimento. Ajuda o tutor e reduz ligações.',
    },
    {
      title: 'História de recuperação',
      text: 'Com a autorização do tutor, conte a história de um pet que se recuperou. Mostra resultado sem prometer cura.',
    },
  ],
};

/** Segunda-feira de referência: a semana 0 da biblioteca. */
const WEEK_ZERO = Date.UTC(2026, 0, 5);
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** Posição (0-based) da dica da semana, na ordem da biblioteca; recomeça no fim. */
export function weeklyTipIndex(now: Date, length: number): number {
  const week = Math.floor((now.getTime() - WEEK_ZERO) / WEEK_MS);
  return ((week % length) + length) % length;
}

/** Resposta da rota: a dica da semana, as dicas anteriores do ciclo e os links dos botões. */
export const marketingTipsSchema = z.object({
  segment: tipSegmentSchema,
  /** Segmentos que a loja pode ver (creche também vê hotel). */
  segments: z.array(tipSegmentSchema),
  current: marketingTipSchema.extend({ week: z.number().int() }),
  /** Dicas já mostradas neste ciclo, da mais recente para a mais antiga. */
  previous: z.array(marketingTipSchema),
  total: z.number().int(),
  links: z.object({ instagram: z.string(), adsManager: z.string() }),
});
export type MarketingTips = z.infer<typeof marketingTipsSchema>;

export function buildMarketingTips(
  segment: TipSegment,
  segments: readonly TipSegment[],
  now: Date,
): MarketingTips {
  const library = MARKETING_TIPS[segment];
  const index = weeklyTipIndex(now, library.length);
  const previous = Array.from({ length: index }, (_, i) => library[index - 1 - i]!);
  return {
    segment,
    segments: [...segments],
    current: { ...library[index]!, week: index + 1 },
    previous,
    total: library.length,
    links: { instagram: INSTAGRAM_URL, adsManager: META_ADS_MANAGER_URL },
  };
}

/** Segmentos de dica que uma loja vê, pelo tipo de negócio (a creche também é hotel). */
export function tipSegmentsFor(businessTypes: readonly string[]): TipSegment[] {
  const out: TipSegment[] = [];
  if (businessTypes.includes('creche')) out.push('creche');
  if (businessTypes.includes('hotel')) out.push('hotel');
  if (businessTypes.includes('petshop') || businessTypes.includes('banho')) out.push('petshop');
  if (businessTypes.includes('clinica')) out.push('clinica');
  return out.length > 0 ? out : ['petshop'];
}
