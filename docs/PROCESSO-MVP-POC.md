# Oportunidade como MVP ou PoC

Ideia nova não vira produto completo de saída. Ela entra como **PoC** (a ideia funciona?) ou **MVP** (as pessoas usam e pagam?), com hipótese, métrica e regra de decisão escritas antes de construir.

## Ficha obrigatória no card

- **Hipótese:** "Acreditamos que <quem> consegue <o quê> e isso vale <por quê>."
- **Tipo:** PoC (tecnologia ou viabilidade) ou MVP (valor para a creche ou o tutor).
- **Menor entrega que testa a hipótese:** o que fica de fora de propósito.
- **Métrica e meta:** número que prova ou derruba (ex.: 30% das creches ativas usam em 14 dias; resposta em menos de 5 s).
- **Regra de decisão:** o que fazemos se bater, se ficar perto e se não bater (seguir, ajustar, cortar).
- **Prazo de leitura:** quando olhamos o número.

## Como construir

- Atrás de **feature flag** por loja, desligada por padrão.
- Com **evento de uso** mínimo para a métrica (sem dado pessoal no evento).
- Sem migração destrutiva; tudo reversível.

## Como decidir

O PMO lê a métrica no prazo e registra a decisão no card: **seguir** (vira produto, ganha card de acabamento), **ajustar** (nova hipótese) ou **cortar** (flag removida e código limpo). O resultado entra em `docs/LICOES.md` quando ensinar algo geral.

## Quem faz o quê

- **Pesquisa e produto:** acham o sinal e escrevem a ficha.
- **PO:** só refina card com a ficha completa.
- **Dev:** entrega o recorte mínimo, com flag e evento.
- **UX:** revisa a experiência real em homologação.
- **PMO:** acompanha a métrica e decide com o dono quando crítico.
