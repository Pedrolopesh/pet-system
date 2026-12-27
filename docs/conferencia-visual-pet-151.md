# PET-165: o que foi conferido só pelo código (para o QA comparar na prévia)

O PET-165 fecha com o que está no código e nos testes da main (PET-151 em #89, PET-162 em #96). Nada foi refeito. O Dev não abre navegador nem lê os quadros neste servidor, então nenhuma tela foi comparada visualmente.

O QA compara as capturas da prévia em 1440, 1280 e 390 px (e confere 320 a 430 px) contra ESTILO-A2, A3 e A4 onde houver. Diferença achada volta como correção pequena.

| Tela | Quadro | O que foi conferido | Só pelo código, comparar na prévia |
|---|---|---|---|
| Regras da creche (Dias fechados) | A2 08 | Dia de Brasília (America/Sao_Paulo), com teste a 23h30 | Layout, colunas no computador e cartões no celular |
| Mensagens (Atendimento) | A2 09 | Data da conversa montada pelas partes ("25/12, 15:51"), com teste | Lista e conversa nas três larguras, textos longos |
| Entrar | A2 10 | Frase do painel escuro e abas em duas colunas iguais com 44 px | Altura e largura das abas, painel escuro no computador |
| Portal do tutor | A3 05 | Grafia "Pet System" nos dois lugares | Cor das duas partes do logo no celular (regra do teste pet-133; unificar é decisão de design) |
| Gaveta | A2/A3/A4 | Conferida no PET-162 | Gaveta aberta em cada largura |
| Pedir reserva (/portal/reservas) | A2 11 | Topo "Pedir reserva" e as perguntas "Qual pet?", "Qual dia?" e "Qual serviço?" | Busca de pet, cartões e chips do quadro 11, botão fixo e menu de baixo (diferenças já justificadas no PET-151) |

## Etapa 3
- Não está descrita no dossiê e não foi construída. O PO abre um card próprio na V1 (dependente de PET-5 e PET-4) quando escrever o escopo a partir do dossiê original do PET-151.
