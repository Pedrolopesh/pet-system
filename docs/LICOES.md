# Lições aprendidas

Toda correção que ensina algo geral entra aqui, com o que aconteceu e a checagem que evita repetir. Agentes leem este arquivo antes de entregar.

- **Sessão do Dev tem 55 minutos:** commite a cada ~15 minutos e divida card grande; retomar conversa enorme trava, então o estado precisa estar no git.
- **Decisão que o produto já responde não espera o dono:** o PO decide e registra; só sobe o crítico.
- **Menu e navegação:** item fora do escopo da versão não aparece; alvo de toque mínimo de 44 px; ação sem retorno visível é bug.
- **Mudou `package.json`, lockfile ou script de instalação (`prepare`, `postinstall`):** a imagem da API (`apps/api/Dockerfile`) instala só com os arquivos que ela copia, sem `.git` e sem a pasta `scripts`. Gancho local (husky) precisa terminar com `|| true`. Antes de entregar, rode `pnpm install --frozen-lockfile --filter @petsystem/api...` numa pasta com só esses arquivos. Em 19/12 o `prepare` do PET-68 travou a homologação por 45 minutos.
