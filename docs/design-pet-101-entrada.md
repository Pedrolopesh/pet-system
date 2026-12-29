# PET-101 · Brief do desenho da entrada e do convite

Este card é só de desenho (FigCraft). Não há código aqui. O documento reúne o que quem desenhar precisa para as 9 telas. O card de desenvolvimento só abre depois que o Pedro aprovar o desenho.

## As 9 telas

Cada tela leva a rota e "PET-101" no nome.

| # | Nome | Rota | Largura |
|---|------|------|---------|
| 01 | Entrar, computador | /entrar/ | 1440x900 |
| 02 | Entrar, celular | /entrar/ | 390 (conferir em 320) |
| 03 | Criar conta, computador | /entrar/ | 1440x900 |
| 04 | Criar conta, celular | /entrar/ | 390 (conferir em 320) |
| 05 | Erros (senha errada e campo vazio), computador | /entrar/ | 1440x900 |
| 06 | Erros (senha errada e campo vazio), celular | /entrar/ | 390 (conferir em 320) |
| 07 | Convite, computador | /convite | 1440x900 |
| 08 | Convite, celular | /convite | 390 (conferir em 320) |
| 09 | Convite indisponível | /convite | computador e celular |

## Textos finais

Sem as palavras caixa, estoque, clínica, pet shop nem We Tech. Onde houvesse "We Tech", usar "suporte".

**Entrar**
- Abas: "Entrar" e "Criar conta".
- Campos: E-mail e Senha. Botão: "Entrar".
- Aviso de sessão (continua): "Sua sessão expirou. Entre de novo."
- Demonstração, abaixo do formulário e para todos: "Quer ver o sistema com dados de exemplo?" e o botão "Entrar na loja de demonstração" (POST /v1/auth/demo, sem criar conta).

**Criar conta** (exatamente 4 campos)
- Seu nome, E-mail, Senha ("Pelo menos 8 caracteres.") e Nome da creche.
- Botão: "Criar conta e começar".
- Aviso na tela: "Para ver dados de exemplo, use a demonstração." (com ligação para o botão da demonstração).
- Sem escolha de tipo de negócio e sem caixa de dados de exemplo. A API recebe o mesmo formato de hoje, com tipo creche fixo e dados de exemplo desligados.
- Depois de criar a conta ou entrar, vai para /app/.

**Erros** (por escrito no topo e junto do campo, além da cor, com ícone)
- Campo vazio: "Informe seu e-mail", "Informe sua senha", "Informe seu nome", "Informe o nome da creche". A senha curta diz: "A senha precisa ter pelo menos 8 caracteres".
- Senha errada: o topo e o campo Senha dizem o que houve e o que fazer. O texto vem de `friendly()` na API; o desenho usa "E-mail ou senha incorretos. Confira e tente de novo, ou fale com o suporte."
- Topo: "Revise os campos abaixo" ou o texto da API.

**Convite** (mesmo visual, sem menu lateral)
- Faixa: "Você foi convidado para <creche> como <função>".
- Campos: Seu nome, E-mail, Senha ("Pelo menos 8 caracteres."). Botão: "Criar acesso e entrar".

**Convite indisponível** (tela 09)
- Título "Convite indisponível", a mensagem do motivo e o botão "Ir para o login" (leva a /entrar/).

## Tokens do tema padrão preto e dourado

Origem: `kit/temas.json`, tema "padrao". Nada de cor fixa no componente; tudo vem destes tokens.

| Token | Valor |
|-------|-------|
| primaria | #C9A227 |
| primaria_texto | #111111 |
| primaria_suave | #F6EDD2 |
| escura | #111111 |
| escura_texto | #F3E3AE |
| escura_suave | #2A2A2A |
| fundo | #F7F6F2 |

Sem roxo. O kit traz hoje `nome: "CTD"` e um logo no tema padrão. A tela de entrada é do produto, então não pode mostrar o nome nem o logo da CTD. Use a marca do Pet System.

## Regras de medida

- Celular em 390 px, conferido em 320 px sem corte nem rolagem lateral.
- Abas, botões e o botão da demonstração com pelo menos 40 px de altura. Texto de leitura com 15 px ou mais.
- Rótulos e etiquetas em uma linha, sem reticências.
- Computador em 1440x900, sem menu lateral.

## Conferência na aprovação

- 9 telas com rota e PET-101 no nome.
- Nenhuma tela com roxo ou com as palavras proibidas.
- Criar conta com 4 campos e o aviso da demonstração.
- Erros por escrito em dois lugares, no computador e no celular.
- Telas 07 e 08 com a faixa, 3 campos e "Criar acesso e entrar".
- Para o desenvolvimento: LoginForm.tsx e InviteForm.tsx são trocados pelo visual aprovado, com testes em Vitest e Testing Library para os textos e blocos dos PNGs.
