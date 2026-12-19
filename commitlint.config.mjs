// Regras de commit do PET-68: Conventional Commits (tipo em inglês da lista padrão),
// descrição em português, uma linha só, sem corpo nem rodapé.
// Conferido na máquina pelo .husky/commit-msg e no CI pelo job commitlint.
// A regra "tipo-da-lista" existe porque, sem tipo, o commitlint padrão só diz
// "type may not be empty"; aqui a mensagem lista os tipos válidos.
const TIPOS = ['feat', 'fix', 'chore', 'docs', 'test', 'refactor', 'perf', 'build', 'ci', 'style', 'revert'];

const tiposPlugin = {
  rules: {
    'tipo-da-lista': (parsed) => {
      if (!parsed.type) {
        return [false, `falta o tipo do commit: use um de ${TIPOS.join(', ')} (ex.: "feat(api): descreve a mudança em português")`];
      }
      return [true];
    },
  },
};

/** @type {import('@commitlint/types').UserConfig} */
export default {
  plugins: [tiposPlugin],
  extends: ['@commitlint/config-conventional'],
  rules: {
    'tipo-da-lista': [2, 'always'],
    'body-empty': [2, 'always'],
    'footer-empty': [2, 'always'],
    'header-max-length': [2, 'always', 100],
  },
};