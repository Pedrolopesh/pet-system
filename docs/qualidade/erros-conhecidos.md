# Erros conhecidos

"Detector" = o `detector-layout.js` pega sozinho. "Olho" = precisa de alguém (ou do QA) olhando a captura ou usando a tela.

## Layout e espaçamento

| Nº | O que aconteceu | Causa | Regra | Como conferir |
|---|---|---|---|---|
| L01 | Cartões do Hoje quase colados no celular | cada cartão no próprio grupo, com 2 px entre grupos | entre cartões empilhados, 8 px ou mais | Detector (cartoes-colados) |
| L02 | Tempo do pedido de hotel cortado ("há 9 d") | o topo em telhado corta os cantos e a margem era menor que o corte | texto dentro de recorte respeita a largura do recorte, dos dois lados | Detector (texto-recortado) |
| L03 | Trilha "Pets e tutores › nome" em três linhas | regra genérica de `nav` virava grade | trilha numa linha só | Detector (trilha-em-varias-linhas) |
| L04 | Ícone de selo, botão de escolha ou aviso numa linha acima do texto | ícone em bloco, sem flex no contêiner | ícone ao lado do texto | Detector (icone-em-linha-separada) |
| L05 | Dois selos iguais lado a lado (van ida e volta) | o texto não dizia o trecho | informação repetida precisa dizer o que muda | Detector (selo-repetido) |
| L06 | Último dia do gráfico passando da borda | rótulo centrado sob a última barra | primeiro e último rótulo ficam dentro da caixa | Detector (texto-cortado) |
| L07 | Página inteira encolhida no iPhone, letras minúsculas | um elemento mais largo que a tela | nada passa da largura em 320, 390, 402 e 430 px | Detector (rolagem-lateral, texto-fora-da-tela) |
| L08 | Campos atravessando o cartão ou a gaveta | largura fixa ou mínimo de campo nativo | campo nunca passa do contêiner, também data e hora no Safari | Detector nas janelas + olho no iPhone |
| L09 | Aba selecionada com texto escuro em fundo escuro | cor de texto errada no estado ativo | todo estado (ativo, marcado, desligado) continua legível | Detector (contraste-baixo) |
| L10 | Logo quebrado quando o arquivo não existe | sem plano B | imagem que falha vira iniciais ou ilustração | Detector (imagem-quebrada) |
| L11 | Letra em vez da ilustração do pet na ficha | tela nova usou o avatar genérico | onde o pet aparece, aparece a ilustração dele | Olho |
| L12 | Lista crua de informações empilhadas | sem hierarquia | informação repetida vira cartão ou etiqueta | Olho |
| L13 | Serviço difícil de reconhecer no cartão | só um detalhe pequeno | o cartão inteiro identifica creche, banho ou hotel (cor, ícone, nome) | Olho |
| L14 | Com nomes compridos a tela quebra | teste só com nomes curtos | testar com nome de creche, pet, tutor e serviço compridos | Olho + detector |
| L15 | Lista cinza no lugar dos cartões do sistema, e o mesmo pet aparecendo duas vezes (Hoje sem ninguém na casa) | estado vazio feito a partir de um desenho anterior ao design atual | tela ou estado novo usa os componentes do design atual; nunca uma segunda lista do que o quadro já mostra | Olho: abrir o Hoje antes da primeira entrada |

## Comportamento

| Nº | O que aconteceu | Causa | Regra | Como conferir |
|---|---|---|---|---|
| C01 | "Confira os campos" numa ação sem campo nenhum | erro genérico | o erro diz o que houve e o que fazer; a ação termina ali, com valores sugeridos | Olho: forçar o erro |
| C02 | Ação sem retorno | sem mensagem | toda ação responde com aviso de sucesso ou erro, e o botão mostra que está enviando | Olho |
| C03 | Botão que não faz nada | pedido sem tempo-limite | botão nunca fica mudo: abre, ou mostra erro e volta a ficar clicável | Teste com a API sem responder |
| C04 | Salvar regras impossível nas lojas de teste | dado de teste fora da faixa aceita | dado de teste respeita a validação da tela; botão desligado diz por quê | Olho |
| C05 | Regra salva que não valia na agenda | dois lugares guardando o mesmo número | um número só: salvar num lugar vale no outro | Teste de ponta a ponta |
| C06 | Convite para aviso no celular que falharia | função sem a configuração do servidor | não oferecer o que a instalação não consegue fazer | Teste |
| C07 | Janela que parece outra página | modal sem fundo nem fechar | janela no celular: fundo escurecido, sobe de baixo, fecha no X, Esc e fora | Olho |
| C08 | Menu e telas com o que o negócio não usa | menu igual para todo tipo de loja | o menu segue o tipo de negócio, e o dono pode ligar e desligar | Olho |
| C09 | Na entrada, depois do aviso de campo vazio, o que se digitava no e-mail ia para a senha | o foco era movido a cada tecla, não só ao enviar | o foco só vai ao campo com aviso no envio | Teste: enviar vazio e digitar |

## Lista de conferência de comportamento

Campos (rótulo, máscara, teclado certo no celular) · validação (vazio, inválido, limite) · mensagem junto do campo ou em aviso · botões (desligado, enviando, duplo clique) · janelas (abrir, rolar, fechar) · listas suspensas e busca (sem resultado, seleção, teclado) · mostrar e esconder (abas, grupos recolhíveis) · estados vazio, carregando e erro.
