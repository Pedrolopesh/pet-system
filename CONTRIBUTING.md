# Como contribuir com o Pet System

Leia este arquivo antes de qualquer mudança: pilha, regras e listas de checagem. Para rodar o projeto, veja o `README.md`. Para o desenho do superapp e a ordem da migração, veja `docs/ARQUITETURA-SUPERAPP.md`.

## Projeto

SaaS de gestão para pet shops, creches e clínicas veterinárias, em evolução para um **superapp**: infraestrutura, API, web, app e marketing num repositório só. Monorepo **pnpm + Turborepo**, pacotes no escopo `@petsystem/*`.

- `apps/api`: NestJS + Prisma + PostgreSQL
- `apps/web`: Next.js (painel da equipe, portal do tutor, páginas de venda)
- `apps/mobile`: Expo + React Native (alvo; ver a arquitetura)
- `apps/infra`: Docker, Compose, nginx e IaC de produção (só uma pasta de arquivos: sem `package.json`, fora do workspace pnpm e do turbo)
- `packages/contracts`: schemas Zod compartilhados (API, web, app)
- `packages/tsconfig`, `packages/eslint-config`: configuração compartilhada

## Pilha (FATO, não mude sem confirmar)

- Node 24 (`.nvmrc`), **pnpm** na versão do campo `packageManager`, Turborepo 2.x, TypeScript do `package.json`.
- **NUNCA** use `npm` nem `yarn`, só `pnpm`.
- As decisões estão em `docs/adr/`. Decisão nova que muda a pilha ou a estrutura vira ADR no mesmo PR.

## Comandos

- `pnpm install`
- `pnpm run build | lint | typecheck | test | dev` (tudo pelo Turbo)
- `pnpm --filter @petsystem/<pacote> <script>`: um pacote só
- `pnpm run security`: varredura rápida de dados sensíveis e `pnpm audit`
- `pnpm run hygiene`: higiene do repositório (dado sensível versionado); `pnpm run test:hygiene` roda os testes do próprio script
- `pnpm run test:virada`: roda os testes do `apps/infra/virada-vps.sh` em falso `/opt` (não toca no servidor)
- `pnpm run verify`: tudo o que o CI roda, antes de abrir o PR

### O que o CI confere em todo PR

`pnpm install --frozen-lockfile`, `turbo run lint typecheck test build`, e2e da API em Postgres de verdade e varredura de segredos (`security-scan.sh` + gitleaks no histórico). PR vermelho não é mesclado.

**Pendente no CI (PET-68):** os passos commitlint, higiene (`check-hygiene.sh`), cache do Turborepo e o CodeQL de aviso não entraram no workflow, porque as guardas do hub impedem o agente de mexer em `.github/workflows/`. Quem for mexer lá (pessoa) precisa acrescentar: job `commitlint` no intervalo do PR, passo `bash scripts/check-hygiene.sh` no job check, cache de `.turbo` com chave de `pnpm-lock.yaml` e o workflow de aviso do CodeQL. Até lá, `pnpm run verify` local cobre os 7 passos.

## Arquitetura

- Cliente ↔ API: REST `/v1`, JWT de 15 minutos com refresh rotativo. O cliente nunca fala direto com o banco.
- **O servidor decide.** Regra de negócio mora na API, em função pura com teste. O front só mostra.
- Contratos entre projetos moram só em `packages/contracts`. Nunca duplique tipo.
- Cada módulo da API tem controller, serviço e teste. Módulo novo nasce protegido (guard e permissão).

## Regras de implementação (OBRIGATÓRIAS)

1. **Reutilize antes de criar.** Procure em `packages/` e nos módulos existentes.
2. **Nunca devolva o modelo inteiro do Prisma.** `select` explícito ou DTO de saída (lista de permitidos, não de proibidos).
3. **Toda rota nasce protegida**, com o guard mais restritivo que funcione, no controller. Autenticar não é autorizar.
4. **Contrato explícito.** Entrada e saída validadas com Zod (`packages/contracts`); nunca passe o corpo cru ao Prisma. Contrato alterado vai no mesmo PR.
5. **Banco.** `$queryRaw` só com parâmetro. Migration nova, nunca edite uma aplicada. Índice em toda coluna de filtro ou ordenação. Nunca apague dado existente sem o card pedir.
6. **Texto de tela só por i18n** e cores e tamanhos só por tokens do tema (a marca da creche é trocável).
7. **Log sem dado sensível:** nunca e-mail, senha, token nem corpo de requisição.
8. **Datas** em UTC no banco; o "dia" do usuário no fuso da loja; ISO 8601.
9. **Teste novo para regra nova.** Mudou uma regra, começa pelo teste.
10. **Nenhuma ação deixa o usuário no escuro.** Toda ação mostra carregando (botão desabilitado) e termina em aviso de sucesso ou erro. Validação que falha nunca deixa o botão "sem fazer nada". Fechar painel e modal por ícone.
11. **Comente só o porquê não óbvio** (restrição, decisão, contorno, segurança). Nada de código comentado.
12. **Siga o que já existe** (estrutura, nomes, estilo, testes). Código novo segue o idioma e o padrão do módulo vizinho.

## Lista de segurança (confira em TODO PR)

- Rota nova tem guard e permissão testados (um papel sem permissão leva 403).
- Dado de uma loja nunca aparece para outra loja (todo filtro leva o `shopId`).
- Nenhuma senha, chave ou token em arquivo, log ou mensagem de commit. Segredo vem de variável de ambiente.
- Upload valida tipo e tamanho. Entrada de texto é validada e escapada.
- Dependência nova passa no `pnpm audit`; vulnerabilidade alta ou crítica não entra.

## Commits e PRs

- Commits pequenos, em português, no padrão Conventional Commits. A mensagem descreve a mudança e não cita ferramenta.
- **Formato obrigatório:** tipo em inglês da lista padrão (`feat`, `fix`, `chore`, `docs`, `test`, `refactor`, `perf`, `build`, `ci`, `style`, `revert`), escopo opcional entre parênteses, descrição em português, **uma linha só, sem corpo**. Ex.: `feat(api): marca da creche`. Commit sem tipo (ex.: `arruma bug`) reprova: o hook `.husky/commit-msg` barra na máquina. A conferência no CI (job `commitlint`, para as sessões automáticas do hub que não passam pelo hook local) está pendente: exige mexer em `.github/workflows/`, o que as guardas do hub não deixam o agente fazer.
- O hook é instalado pelo `pnpm install` (script `prepare`): o corpo fica versionado em `scripts/husky/` e `scripts/install-hooks.sh` copia para `.husky/`. As regras ficam em `commitlint.config.mjs`.
- Um PR por etapa, pequeno o bastante para o CI e a revisão. Etapa grande é dividida em cards (ver abaixo).
- O PR precisa dizer: o que mudou, como testar e o que ficou de fora.

## Higiene do repositório (scripts/check-hygiene.sh)

Rodado local (`pnpm run hygiene` ou `pnpm run verify`; o passo no CI está pendente, ver acima). Ele barra:

- **Nome de arquivo versionado:** `.env` (liberando `.env.example` e `.env.production`), chaves (`.pem`, `.p12`, `id_rsa`, `id_ed25519`, `credentials`), dump ou backup (`.sql`, `.sqlite`, `.dump`), exportação (`.csv`, `.xlsx`) e print (screenshot/captura/print). Exceção de `.sql`: as migrations do Prisma (`apps/api/prisma/migrations/*/*/migration.sql`) e o `apps/infra/docker-initdb/*.sql` são SQL de infraestrutura versionado por desenho.
- **Conteúdo:** CPF com dígito verificador válido (com ou sem máscara) e telefone por extenso no formato `(48) 99999-1111` <!-- scan-allow: exemplo do formato que a regra barra -->. Telefone de 11 dígitos sem máscara não é barrado (os testes usam números nesse formato).
- **Escape:** linha com o marcador `scan-allow` é ignorada (mesmo padrão do `security-scan.sh`). Use só para dado claramente falso de teste, com o motivo na linha.
- O `security-scan.sh` (segredos + `pnpm audit`) e o gitleaks do histórico continuam valendo; os dois convivem com a higiene.

## Trabalho dos agentes (Dev, PO, UX, SecOps, DevOps, Marketing)

- **Sessão tem 55 minutos.** Faça `git commit` de trabalho a cada uns 15 minutos (`wip: o que já funciona`). O commit final segue o Conventional Commits.
- **Card grande é dividido.** Passou de uns 40 minutos com mais da metade por fazer? Commite o que está pronto e proponha as etapas (status "bloqueado" com motivo "DIVIDIR: ..."). O PO decide e o Dev segue.
- **Bloqueio que o produto já responde não espera o dono.** O PO decide pela regra do produto e registra a decisão (reversível). Só sobem para o dono: dinheiro real, dado real de cliente, segurança e publicação para fora.
- **Cada PR melhora o próximo.** Erro de CI ou de revisão que se repete vira regra neste arquivo (ou em `docs/LICOES.md`), no mesmo PR que o corrige.
- **Mudança de estrutura em etapas.** Mover pasta, trocar ferramenta ou criar app novo é uma etapa por PR, sempre com o CI verde e o app rodando antes e depois.

## Oportunidades: MVP ou PoC primeiro

Ideia nova entra como MVP ou PoC com hipótese e métrica, não como produto completo. Regras em `docs/PROCESSO-MVP-POC.md`.

## Higiene do repositório público

Este repositório é público. Nunca versione: `.env`, chaves, tokens, IPs de servidor, dados de cliente, capturas com dado real. Exemplos de configuração vão em `.env.example` com valores falsos. `pnpm run security` roda antes de todo PR.
