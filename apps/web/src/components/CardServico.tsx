import type { CSSProperties, ReactNode } from "react";
import { Icon } from "./Icon";
import { SERVICE_LABEL, ServiceIcon, type ServiceKind } from "./design";

/**
 * Card que diz o serviço pelo desenho inteiro (ESTILO-A3): faixa de topo com imagem e nome,
 * moldura e fundo tingidos, forma própria (creche = ombros redondos, banho = espuma, hotel = telhado).
 * Imagem, nome escrito, forma e cor andam juntos: a cor nunca é o único sinal. As cores vêm dos
 * tokens `--svc-*`, que a marca da creche não altera. Estado (atenção, erro) fica no corpo, nunca na faixa.
 */
export type TamanhoCard = "balcao" | "celular" | "coluna" | "casa" | "linha" | "semana" | "gaveta";

/** Linha de serviço da API → serviço do card. Transporte (van) e consulta não são serviço de permanência. */
export const servicoDeLinha = (line?: string | null): ServiceKind | null =>
  line === "hospedagem" || line === "hotel" ? "hotel" : line === "banho" ? "banho" : line === "creche" ? "creche" : null;

/**
 * Serviço de um atendimento da agenda: vem da API (`serviceKind`, a mesma regra do portal). Só quando a API ainda não
 * manda o campo (`undefined`, versão antiga) a tela deduz pela linha e pela vaga: creche e hotel são exatos, e o banho
 * só pelo nome. Com o campo presente (inclusive `null`), o nome nunca decide.
 */
export const servicoDoAtendimento = (s: {
  serviceKind?: ServiceKind | null;
  name?: string;
  serviceLine?: string;
  occupiesSlot?: boolean;
}): ServiceKind | null => {
  if (s.serviceKind !== undefined) return s.serviceKind;
  if (s.occupiesSlot) return s.serviceLine === "hospedagem" ? "hotel" : s.serviceLine === "transporte" ? null : "creche";
  return s.occupiesSlot === false && /banho|tosa/i.test(s.name ?? "") ? "banho" : null;
};

/** Serviço de um pedido de reserva pelo título ("Hotel, 22/12 a 29/12", "Creche, 22/12"); transporte e outros ficam sem. */
export const servicoDoTitulo = (title: string): ServiceKind | null => {
  const t = title.trim().toLowerCase();
  return t.startsWith("hotel") || t.startsWith("hosped") ? "hotel" : t.startsWith("banho") ? "banho" : t.startsWith("creche") ? "creche" : null;
};

/** Nome que o leitor de tela fala: "Paçoca, creche, banho às 14h30". */
export const nomeAcessivel = (nome: string, servico: ServiceKind, extra?: string) =>
  [nome, SERVICE_LABEL[servico].toLowerCase(), extra].filter(Boolean).join(", ");

export type AvisoCard = { texto: string; tom: "atencao" | "erro"; umaLinha?: boolean };

export function CardServico({
  servico,
  tamanho = "coluna",
  nome,
  situacao,
  faixa,
  aviso,
  nota,
  retrato,
  outro,
  selecionado = false,
  feito = false,
  onAbrir,
  abrirRotulo,
  abrirClasse,
  className = "",
  raiz,
  nomeExtra,
  extra,
  children,
}: {
  /** O card todo é um botão (Agenda), sem botão principal por dentro. `style` posiciona na grade. */
  raiz?: { onClick: () => void; style?: CSSProperties; rotulo?: string };
  /** Ao lado do nome, em texto menor (tutor, "online"). */
  nomeExtra?: ReactNode;
  /** Linha a mais no corpo (profissional). */
  extra?: ReactNode;
  servico: ServiceKind;
  tamanho?: TamanhoCard;
  nome: string;
  /** Uma linha de situação ("chegou 12h38"); com aviso, o aviso toma o lugar dela nos tamanhos pequenos. */
  situacao?: string;
  /** Texto à direita da faixa (hora, "3 noites"). */
  faixa?: string;
  aviso?: AvisoCard;
  /** Aviso neutro à parte ("Banho 13h35"). */
  nota?: string;
  retrato?: ReactNode;
  /** Outro serviço no mesmo dia: o texto com a hora (`nota`) vira um selo "+ Banho 15h00" na cor desse serviço. */
  outro?: ServiceKind;
  selecionado?: boolean;
  feito?: boolean;
  /** Torna o card inteiro clicável (botão por cima, para o botão principal ficar por fora dele). */
  onAbrir?: () => void;
  abrirRotulo?: string;
  abrirClasse?: string;
  className?: string;
  /** Ação principal (botão) no pé do card. */
  children?: ReactNode;
}) {
  const rotulo = SERVICE_LABEL[servico];
  const linha = tamanho === "linha" || tamanho === "semana";
  // Na semana a faixa é só a imagem; o nome do serviço continua escrito, na linha de baixo.
  const sit = tamanho === "semana" ? [rotulo, situacao].filter(Boolean).join(" · ") : situacao;
  const Raiz = raiz ? "button" : "div";
  return (
    <Raiz
      className={`cs${selecionado ? " selecionado" : ""}${feito ? " feito" : ""}${className ? ` ${className}` : ""}`}
      data-servico={servico}
      data-tamanho={tamanho}
      data-testid="card-servico"
      {...(raiz
        ? {
            type: "button" as const,
            onClick: raiz.onClick,
            ...(raiz.style ? { style: raiz.style } : {}),
            "aria-label": raiz.rotulo ?? nomeAcessivel(nome, servico, situacao),
          }
        : {})}
    >
      {/* O clique no texto também abre (o botão invisível cobre o card para teclado e leitor de tela). */}
      <div className="cs-forma" {...(onAbrir ? { onClick: onAbrir } : {})}>
        <div className="cs-faixa">
          <ServiceIcon service={servico} size={linha ? 28 : 22} color="var(--cs-icone)" accent="var(--cs-icone-fundo)" />
          <span className="cs-servico">{rotulo}</span>
          {faixa && !linha && <span className="cs-faixa-extra">{faixa}</span>}
        </div>
        <div className="cs-corpo">
          <div className="cs-texto">
            {/* Na lista, a hora fica no fluxo, ao lado do nome (ou embaixo, se faltar largura): nunca por cima dele. */}
            <div className="cs-linha-nome">
              <strong className="cs-nome">
                {nome}
                {nomeExtra}
              </strong>
              {faixa && linha && <span className="cs-hora">{faixa}</span>}
            </div>
            {sit && <small className="cs-situacao">{sit}</small>}
            {extra}
            {aviso && (
              <span className={`cs-aviso ${aviso.tom}${aviso.umaLinha ? " uma-linha" : ""}`}>
                <Icon name="alert" size={14} />
                <span>{aviso.texto}</span>
              </span>
            )}
            {nota && outro && outro !== servico ? (
              // Outro serviço no mesmo dia: selo com texto e a cor desse serviço, perto do nome (o card não muda de serviço).
              <span className="cs-extra" data-servico={outro}>
                <ServiceIcon service={outro} size={14} />
                <span>{nota}</span>
              </span>
            ) : (
              nota && <span className="cs-nota">{nota}</span>
            )}
          </div>
          {retrato && <span className="cs-retrato">{retrato}</span>}
          {children && (
            <div className="cs-acao" onClick={(e) => e.stopPropagation()}>
              {children}
            </div>
          )}
        </div>
        {onAbrir && (
          <button
            type="button"
            className={`cs-abrir${abrirClasse ? ` ${abrirClasse}` : ""}`}
            aria-label={abrirRotulo ?? nomeAcessivel(nome, servico, situacao)}
            aria-pressed={selecionado}
          />
        )}
      </div>
    </Raiz>
  );
}

/** Topo da gaveta: a mesma faixa e a mesma forma do card, com o X à direita (o botão vem de fora). */
export function FaixaServico({ servico, titulo, children }: { servico: ServiceKind; titulo?: string; children?: ReactNode }) {
  return (
    <div className="cs-topo" data-servico={servico}>
      <ServiceIcon service={servico} size={34} color="var(--cs-icone)" accent="var(--cs-icone-fundo)" />
      <span className="cs-servico">{titulo ?? SERVICE_LABEL[servico]}</span>
      {children}
    </div>
  );
}
