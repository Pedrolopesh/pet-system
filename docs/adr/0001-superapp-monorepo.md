# ADR 0001: superapp em um monorepo

**Status:** aceito (19/12/2026)

**Contexto.** O Pet System tem API e web num monorepo, mas infraestrutura, app e marketing ficariam em lugares separados. Times de agentes e pessoas ganham ao ter regras, contratos, CI e entrega num lugar só.

**Decisão.** Manter pnpm + Turborepo e crescer o repositório atual: `apps/{api,web,mobile,infra,smoke}` e `packages/{contracts,ui,marketing,...}`, no modelo do Next Journey. Contratos só em `packages/contracts`.

**Consequências.** Uma pipeline, um conjunto de regras (`CONTRIBUTING.md`) e um lugar para o agente procurar. A migração acontece em etapas pequenas (ver `ARQUITETURA-SUPERAPP.md`) para não travar PRs abertos. Repositório público: higiene de segredos é regra de primeira classe.

**Alternativas descartadas.** Um repositório por app (contratos divergem, CI duplicado); mover tudo de uma vez (conflita com o trabalho em andamento).
