# Instruções para agentes

Leia `CONTRIBUTING.md` (regras obrigatórias), `docs/ARQUITETURA-SUPERAPP.md` (estrutura alvo e ordem da migração) e `docs/PROCESSO-MVP-POC.md` (como tratar oportunidades) antes de mudar qualquer coisa.

Resumo do que mais importa:

1. Um card, um branch, um PR pequeno. Commite a cada ~15 minutos (`wip:`) e divida card grande.
2. `pnpm run verify` verde antes de entregar. Nunca `npm` nem `yarn`.
3. Rota nasce protegida, contrato em `packages/contracts`, texto por i18n, cor por token, teste para regra nova.
4. Segredo nunca entra no repositório (ele é público). Não mexa em `.github/` sem o card pedir.
5. Decisão que o produto já responde, o PO decide e registra; só dinheiro real, dado real, segurança e publicação sobem para o dono.
6. Estrutura muda em etapas, com o app rodando antes e depois de cada uma.

## Telas

Antes de desenhar, programar, revisar ou testar uma tela, leia [docs/qualidade](docs/qualidade/README.md): os erros que já aconteceram e como conferir.
