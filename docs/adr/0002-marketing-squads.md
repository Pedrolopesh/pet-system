# ADR 0002: marketing com squads de agentes e aprovação humana

**Status:** aceito (19/12/2026)

**Contexto.** O marketing do produto (posts, calendário, redes) é repetitivo e se beneficia de agentes, mas publicar errado custa marca. O OpenSquad já provou o modelo de esteira com papéis fixos no We Tech e no We Party.

**Decisão.** Módulo de marketing no monorepo (`packages/marketing` e módulo `marketing` na API), com esteira pauta, fatos, texto, arte, revisão e aprovação humana. Nada publica sozinho. Começa como MVP: um squad, uma rede.

**Consequências.** Rascunhos e aprovações ficam na API (histórico auditável). A publicação continua manual até a métrica de aprovação justificar outra coisa e o dono decidir.
