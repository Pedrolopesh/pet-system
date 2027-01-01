# Pet System

SaaS de gestão para **pet shops, creches e clínicas veterinárias**: agenda sem conflito de horário, caixa, estoque, clientes e seus pets, equipe com permissões e relatórios.

**Teste sem cadastro:** a página inicial tem um botão que abre uma loja de demonstração (pet shop + creche) com agenda e 60 dias de vendas. Ela volta ao estado original todo dia às 4h.

## O que tem

- **Agenda** por profissional (dia e semana): banho, tosa, consulta, vacina e diária de creche, com duração do serviço. Dois atendimentos do mesmo profissional no mesmo horário não passam, nem com pedidos simultâneos. Fluxo de status: agendado → confirmado → em atendimento → pronto para buscar → concluído (ou cancelado/faltou).
- **Clínica:** prontuário por pet (queixa, exame, diagnóstico, conduta, peso e temperatura), receita para imprimir, ficha de saúde com alergias em destaque, vacinas com reforço sugerido e lista de reforços vencidos e a vencer com lembrete pelo WhatsApp. Registros do prontuário não são apagados e só podem ser corrigidos nas primeiras 24 horas.
- **Portal do tutor:** página pública de agendamento por loja (`/agendar/?loja=...`) com os horários realmente livres de cada serviço; login sem senha por código de 6 dígitos no e-mail; área do tutor com próximos atendimentos (cancelamento dentro do prazo da loja), pets, vacinas e histórico. A loja escolhe quais serviços aparecem online, quem executa cada um, a antecedência e o prazo de cancelamento; na agenda, o que veio do portal aparece como "online".
- **Caixa** que cobra os atendimentos do dia junto com produtos; o atendimento fica concluído e ligado à venda.
- **Clientes e pets**, **produtos e estoque** com alerta de mínimo, **relatórios** com exportação CSV.
- **Serviços da creche** com forma de cobrança: diária, pacote de diárias (com validade opcional), mensal (com dias por semana opcionais), pernoite e transporte por dia de uso. Cada serviço fica numa linha (creche, hospedagem ou transporte), que a lista de produtos usa como filtro.
- **SaaS:** cada conta é uma loja isolada; teste grátis de 14 dias; planos Básico e Pro com limites (usuários, profissionais, relatórios); papéis dono, gerente e atendente; convite por link de uso único.
- **Páginas de venda** por segmento (`/pet-shop`, `/creche`, `/clinica`) e de preços, geradas estaticamente.
- **Marca da loja:** o dono envia logo e foto de capa e escolhe a cor principal (10 cores prontas ou o seletor em círculo). O app da equipe e o portal do tutor passam a usar essa marca; sem marca, fica o roxo e o logo do Pet System.
- **Primeiros passos** no painel para lojas novas e avisos da equipe com prioridade (inspirados no tutorial e no painel da versão antiga).

A cobrança das assinaturas ainda não está ligada: escolher um plano libera os limites sem pagamento.

## Antes e depois

O Pet System foi meu primeiro projeto (2022): HTML, CSS e JavaScript puros, com os dados salvos no navegador.

| | v1 (2022) | v2 |
| --- | --- | --- |
| Produto | ERP de uma loja só | SaaS para pet shops, creches e clínicas |
| Arquitetura | páginas HTML soltas | monorepo pnpm + Turborepo: `apps/web`, `apps/api`, `packages/contracts` |
| Front | HTML, CSS e JavaScript puros + Bootstrap | Next.js 16 (React 19), exportado como site estático |
| Dados | `localStorage` (senha em texto puro) | API NestJS + Prisma + Postgres |
| Login | comparação de senha no navegador | argon2id, JWT de 15 min e refresh rotativo com detecção de reuso |
| Agenda | não existia | por profissional, sem conflito, com fluxo de status |
| Estoque | podia ficar negativo | baixa atômica com UPDATE condicional, mesmo com vendas simultâneas |
| Testes | nenhum | unitários + 55 e2e da API em Postgres real + testes do web |
| Mídia | vídeo de 17,8 MB | 922 KB |

## Estrutura

```
apps/
  api/        NestJS 12 + Prisma 7 + Postgres (auth, contas e planos, agenda, produtos, clientes, vendas, relatórios, demo)
  infra/      Infra de produção: compose (API + banco), conf do nginx e SQL de init dos testes e2e (não é pacote pnpm: fora do workspace e do turbo)
  web/        Next.js 16 (páginas de venda, login, painel, agenda, caixa, clientes, produtos, equipe, relatórios, configurações)
packages/
  contracts/  schemas Zod e tipos compartilhados entre API e web
  eslint-config/, tsconfig/
```

Os contratos (`packages/contracts`) são a fonte da verdade: a API valida a entrada (body e query) com os schemas Zod do pacote e a saída de cada rota é um tipo exportado pelo pacote (tipagem, sem validação em runtime). O web importa os mesmos tipos. A lista rota a rota está em `docs/api-contratos.md`; um teste em `apps/api/src/common/contracts-coverage.spec.ts` quebra o CI se um controlador novo nascer sem contrato.

## Rodando localmente

Requisitos: Node 24, pnpm (via `corepack enable`) e Docker.

```bash
cp .env.example .env               # escolha uma senha para o Postgres local
cp apps/api/.env.example apps/api/.env   # preencha DATABASE_URL e JWT_ACCESS_SECRET
pnpm install
pnpm db:up                         # Postgres em 127.0.0.1:5545
pnpm --filter @petsystem/api db:deploy
pnpm --filter @petsystem/api db:seed   # cria a loja de demonstração
pnpm dev                           # API em :3340 e web em :8082
```

Verificação completa, **rode antes de abrir PR**:

```bash
pnpm verify    # lint + tipos + testes + build + e2e da API + varredura de segurança + higiene do repositório
```

## Segurança

- Toda rota da API nasce protegida (guard global); a loja e o papel vêm do banco, nunca do corpo da requisição.
- Permissões por papel no servidor (o front só esconde botões); convites guardados só como hash e de uso único.
- Portal do tutor com token próprio (não abre a área da loja, e vice-versa); código de login guardado só como hash, vale 10 minutos e 5 tentativas, com a mesma resposta exista ou não o e-mail.
- Senhas com argon2id (parâmetros da OWASP); login com tempo constante para não revelar e-mails cadastrados.
- Refresh token opaco, salvo só como hash, rotativo; reusar um token antigo encerra a sessão inteira.
- Rate limit por IP (geral e mais rígido no login), helmet, CORS por lista, logs sem corpo de requisição e com dados sensíveis mascarados.
- Ambiente validado na subida (a API não sobe sem segredo forte); varredura de segredos e `pnpm audit` no CI, gitleaks no histórico.
- Higiene do repositório (`pnpm run hygiene`): barra dado sensível versionado (arquivo `.env`/chaves/dump/export/prints e CPF válido ou telefone por extenso no conteúdo; linha com `scan-allow` passa). Regras em `CONTRIBUTING.md`.
- Commits conferidos no padrão Conventional Commits pelo hook local (husky); os jobs de CI (commitlint, higiene e CodeQL) estão pendentes de uma pessoa mexer em `.github/workflows/` (regras em `CONTRIBUTING.md`).

## Deploy

- **Web:** arquivos estáticos de `apps/web/out`, servidos pelo nginx da própria VPS. Cabeçalhos de segurança, endereço por creche e redirecionamentos da versão antiga estão em `apps/infra/nginx/petsystem-web.conf.inc`. Defina `NEXT_PUBLIC_API_URL` e `NEXT_PUBLIC_SITE_URL` no build.
- **API:** container (`apps/api/Dockerfile`, build a partir da raiz) atrás de proxy reverso com HTTPS. Os arquivos de infra de produção (compose, conf do nginx e SQL de init dos testes) ficam em `apps/infra/`. Na VPS, depois de atualizar o repositório, rode `apps/infra/virada-vps.sh` para apontar os links do nginx para os caminhos novos (veja `--help`).
- **Imagens da marca:** bucket do Cloudflare R2, com chave que só acessa esse bucket. A API lê `R2_ENDPOINT`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` e `R2_PUBLIC_URL` (todas ou nenhuma; os valores ficam no cofre de segredos, nunca no repositório). Sem elas, o envio de logo e capa responde 503. O proxy precisa aceitar envios de 30 MB.
- **Fotos e vídeos do diário:** um segundo bucket do R2, na mesma conta (mesmos `R2_ENDPOINT`, `R2_ACCESS_KEY_ID` e `R2_SECRET_ACCESS_KEY`, que precisam alcançar também este bucket). A API lê `R2_MEDIA_BUCKET` e `R2_MEDIA_PUBLIC_URL` (as duas ou nenhuma); sem elas, subir mídia responde 503. Os objetos ficam em `shops/{shopId}/diary/...` e o banco guarda só a URL. Os limites (10 MB por foto, 100 MB por vídeo, 5 mídias por post) são os padrões; para mudar numa creche, grave uma linha em `shop_media_settings` (`max_photo_bytes`, `max_video_bytes`, `max_per_post`) para o `shop_id` dela, sem tela. O proxy precisa aceitar envios de até 500 MB (o teto técnico de cada arquivo; o limite real é o da creche). Os arquivos passam por `/tmp/petsystem-diary` até irem para o R2.
- **Foto do pet (bucket privado):** a API lê `R2_PRIVATE_BUCKET` (opcional, mesma conta e mesmas chaves do R2 acima; sem ela, a API usa um armazenamento de teste em memória, que perde os arquivos ao reiniciar; PET-235: a foto do banho no atendimento usa o mesmo bucket, com a chave `{shopId}/{ano}/{mês}/...` e link de 10 minutos). Nada é público: o arquivo fica em `shops/{shopId}/pets/{petId}.<ext>` e a leitura é por link assinado de até 1 hora, gerado a cada resposta. Quando o R2 falha ao apagar a foto de um pet excluído, a chave vai para `pending_r2_deletions` e um job por hora tenta de novo; acompanhe essa tabela. O proxy precisa aceitar envios de 5 MB (hoje o nginx já aceita 31 MB).
- **Instagram da creche:** a busca importa stories e posts no mesmo bucket do diário (`shops/{shopId}/diary/instagram/`). O token da conexão fica só em `instagram_connections.access_token` (banco da API) e nunca sai por rota. O intervalo de busca é por creche, em `instagram_connections.interval_minutes` (padrão 120 minutos); a dona ajusta na tela do Instagram. Enquanto o app da Meta não é aprovado nada é buscado.

Feito por [Pedro Lopes](https://www.pedrolopes.tech).
