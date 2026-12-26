/**
 * PET-152: gavetas, folhas e painéis que só existem depois de um toque. Cada estado abre a tela,
 * clica no botão pelo nome visível (ou simula o aparelho) e mede de novo, nas mesmas larguras.
 */
export type Estado = {
  /** Nome curto que aparece na mensagem de erro, junto da rota. */
  nome: string;
  rota: string;
  /** Texto do botão que abre a gaveta ou a folha. */
  botao?: string;
  /** Só no celular (o painel "Mais" e a folha de instalar não existem no computador). */
  soCelular?: boolean;
  /** Abre como iPhone: a folha "Instale o aplicativo" só aparece no celular de verdade. */
  iphone?: boolean;
};

export const ESTADOS: Estado[] = [
  { nome: "menu Mais aberto", rota: "/app/hoje", botao: "Mais", soCelular: true },
  { nome: "folha Instale o aplicativo", rota: "/app", iphone: true, soCelular: true },
  { nome: "folha Instale o aplicativo (tutor)", rota: "/portal", iphone: true, soCelular: true },
  { nome: "gaveta Atualizar vacina", rota: "/app/clientes/ficha", botao: "Atualizar vacina" },
  { nome: "gaveta Adicionar pessoa", rota: "/app/clientes/ficha", botao: "+ Adicionar pessoa" },
  { nome: "gaveta Novo evento", rota: "/app/calendario", botao: "Novo evento" },
  { nome: "gaveta Fechar um dia", rota: "/app/calendario", botao: "Fechar um dia" },
];

export const UA_IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
