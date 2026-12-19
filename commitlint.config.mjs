// Regras de commit do PET-68: Conventional Commits (tipo em inglês da lista padrão),
// descrição em português, uma linha só, sem corpo nem rodapé.
// Conferido na máquina pelo .husky/commit-msg e no CI pelo job commitlint.
/** @type {import('@commitlint/types').UserConfig} */
export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'body-empty': [2, 'always'],
    'footer-empty': [2, 'always'],
    'header-max-length': [2, 'always', 100],
  },
};