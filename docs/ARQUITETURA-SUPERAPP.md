# Arquitetura do superapp

O Pet System vira um **superapp**: infraestrutura, API, web, app e marketing num repositório só, no modelo do Next Journey (pnpm + Turborepo, `apps/*` e `packages/*`, ADRs, OpenSpec, CI e entrega no mesmo lugar).

## Estrutura alvo

```
apps/
  api/        NestJS + Prisma + Postgres (módulos de negócio e o módulo marketing)
  web/        Next.js: painel da equipe, portal do tutor, páginas de venda; desktop e responsivo
  mobile/     Expo + React Native: app da equipe e do tutor (mesmos contratos da API)
  infra/      Docker, Compose, nginx, scripts de deploy e IaC (movido de deploy/ e docker/ no PET-69)
  smoke/      testes de fumaça contra o ambiente publicado
packages/
  contracts/  schemas Zod compartilhados (fonte da verdade da API)
  ui/         tokens do tema e componentes compartilhados (alvo, quando web e mobile pedirem)
  marketing/  squads de agentes de marketing (modelo OpenSquad; ver docs/MARKETING-SQUADS.md)
  tsconfig/, eslint-config/
docs/         arquitetura, processos, ADRs, lições
openspec/     especificações das mudanças (propostas, specs, tarefas)
scripts/      segurança, higiene, verificação
.github/      CI, CodeQL, entrega, release
```

## Regras de dependência

- `apps/*` dependem de `packages/*`, nunca de outro app.
- Só `packages/contracts` define tipo compartilhado entre API e clientes.
- `packages/marketing` não conhece o banco: conversa com a API por contrato.
- Regra de negócio fica na API; web e mobile só mostram e pedem.

## Ordem da migração (uma etapa por PR, app rodando antes e depois)

1. **Fundação de regras:** CONTRIBUTING, AGENTS, ADRs, docs de processo (este PR).
2. **Higiene e CI:** `scripts/check-hygiene.sh`, CodeQL, commitlint, `pnpm run verify`; cache do Turbo.
3. **Infra em `apps/infra` (feito no PET-69):** `deploy/` e `docker/` foram movidos para `apps/infra/`, com os caminhos ajustados e testados.
4. **Contratos completos:** todo endpoint tem schema em `packages/contracts`; web só importa de lá.
5. **Responsivo de ponta a ponta:** todas as telas do web em desktop e celular, com tema trocável por loja.
6. **Mobile (Expo):** esqueleto com login, agenda do dia e tutor; usa a mesma API e os mesmos contratos.
7. **Módulo marketing:** `packages/marketing` com o primeiro squad (conteúdo da creche), aprovação humana, e rotas da API para calendário e posts.
8. **Entrega:** workflow de entrega (homologação automática, produção com aprovação) e `apps/smoke` rodando depois de cada deploy.

PMO mantém essa ordem como dependências entre os cards. Etapa que depende de outra não começa antes dela.

## Ambientes

- **Homologação** (servidor do time): publica sozinha a cada merge na `main`; a revisão de experiência roda sobre ela.
- **Produção:** só com aprovação do dono. API hospedada no servidor; web e app apontam para ela por variável de ambiente.

## Critério de pronto da versão inicial

Desktop e celular funcionando contra a API hospedada: login, agenda, caixa, clientes, portal do tutor e o primeiro fluxo de marketing com aprovação humana. Testes de fumaça verdes depois do deploy.
