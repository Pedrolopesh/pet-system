# Módulo de marketing com squads (modelo OpenSquad)

O marketing do Pet System usa o modelo do OpenSquad: um **squad** é uma esteira de agentes com papéis fixos, e **nada é publicado sozinho**. Quem publica é uma pessoa.

## Esteira padrão

Pauta → fatos com fonte → texto → arte → revisão → **aprovação humana** → publicação manual.

| Papel | Faz |
|---|---|
| Calendário | escolhe a pauta do dia a partir do roadmap e do que a creche viveu |
| Pesquisa | junta fatos com fonte (site, base do produto); nunca inventa |
| Redação | escreve o post no tom da marca da creche |
| Arte | monta a peça no design da loja (tema trocável) |
| Revisão | confere fato, tom, ortografia e regra da marca antes de pedir aprovação |

## Onde fica

- `packages/marketing/squads/<nome>/`: definição do squad (agentes, passos, entradas e saídas).
- `packages/marketing/_memory/`: tom de voz e dados da marca por loja (sem dado pessoal de tutor).
- API (`apps/api`, módulo `marketing`): calendário, rascunhos, estados (rascunho, em revisão, aprovado, publicado) e histórico.
- Web (`apps/web`): tela de calendário e fila de aprovação, em desktop e celular.

## Regras

1. Nada publica sem aprovação humana registrada (quem e quando).
2. Todo fato do post tem fonte guardada junto do rascunho.
3. Sem dado pessoal de tutor ou de pet sem consentimento; foto só com autorização.
4. O squad roda como MVP: começa com um squad (conteúdo da creche) e uma rede, mede aprovação e uso, e só então cresce (ver `PROCESSO-MVP-POC.md`).
5. Integração com rede social (Instagram) usa o que o card de conexão já entregou; não cria acesso novo sem decisão do dono.

## Referências

Squads existentes do We Tech e do We Party servem de modelo de estrutura: `wetech-linkedin` e o conteúdo do We Party.
