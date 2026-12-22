# Revisão da Fase 5.5 — Patrimônio, assembleia on-line, telas novas, site vivo e lançamento (versão 5.5-teste)

Roteiro de 14/11/2026 (PROJETO.md, seção 9):

- a Fase 5.5 fica entre a Fase 5 e a Fase 6;
- a produção só entra no fim desta fase, já com as telas novas e o site vivo, numa mudança só;
- as respostas da seção 11.3 valem para toda a fase, sem novas perguntas.

## Entrega 5.5.1 — Patrimônio e empréstimo às igrejas (versão 5.5.0-teste.1)

O presidente do COMEP quer que o associado veja o benefício do que paga (14/11/2026). O patrimônio comprado com as contribuições (som, palcos, 300 a 400 cadeiras) é emprestado às igrejas, com agenda e termo de compromisso.

**O que entrou:**

- **Os bens** (Art. 18), em "Patrimônio" → "Bens":
  - nome, categoria, quantidade, se pode ser emprestado, como foi adquirido (compra, doação, legado), desde quando, valor de cada um e onde fica guardado;
  - a tesouraria (ou a presidência) liga o bem à **compra no caixa** (uma saída);
  - a quantidade entra por **"Acrescentar"** (dizendo de onde veio) e sai por **"Dar baixa"** (com o motivo), para ficar o histórico.
- **O pedido** ("Pedir emprestado"):
  - o pastor presidente escolhe a igreja dele, o período, a finalidade e os itens;
  - o sistema mostra quanto de cada item está livre no período;
  - ele aceita o **termo de compromisso** em nome da igreja, e o texto aceito fica guardado no pedido.
- **A agenda:** o que está reservado nos próximos 90 dias (empréstimos aprovados e retirados, e as reservas dos eventos do COMEP).
- **A aprovação:** a secretaria (o secretário executivo) ou a presidência aprova ou recusa (com o motivo). Ao aprovar, o banco confere a agenda de novo. A tela mostra o peso da igreja (ministros associados e em dia).
- **Retirada e devolução:**
  - a equipe registra quem levou e imprime o termo com as linhas de assinatura;
  - na devolução, conta o que voltou;
  - o que faltou sai do patrimônio (baixa ligada ao empréstimo) e a explicação é obrigatória.
- **Reserva para os eventos do COMEP:** a equipe reserva os itens para um evento; a reserva já entra aprovada e ocupa a agenda.
- **No Início** (secretaria e presidência): os pedidos esperando a aprovação e as devoluções atrasadas.

**Decisões tomadas sem perguntar** (as regras de apoio ainda vão ser definidas pela diretoria):

- **Regras configuráveis.** Ficam em "Patrimônio" → "Regras" e só a presidência muda:
  - antecedência mínima do pedido: 3 dias;
  - prazo máximo: 7 dias;
  - exigir que o pastor esteja em dia: sim;
  - o texto do termo.
- **A equipe pede sem a antecedência.** A secretaria, a tesouraria e a presidência podem pedir em nome da igreja em cima da hora (a igreja que liga pedindo). A equipe também não passa pela regra de estar em dia.
- **Quem aprova:** só a secretaria e a presidência. A tesouraria cadastra os bens e liga a compra, mas não aprova.
- **Disponibilidade por dia.** Um item emprestado ocupa todos os dias do período, da retirada à devolução. Um empréstimo retirado e atrasado continua ocupando o item até hoje.
- **Baixa durante o empréstimo.** Enquanto os itens estão com a igreja, a baixa manual só alcança os que estão no depósito; os emprestados saem na devolução.
- **Quem vê:**
  - os bens e a agenda: quem é do COMEP;
  - os pedidos: a equipe, o Conselho Fiscal, quem pediu e o pastor presidente da igreja;
  - as baixas: a equipe e o Conselho Fiscal.
- **No menu:** o pastor presidente, a secretaria, a tesouraria, a presidência e o Conselho Fiscal (que acompanha, mas não pede). O ministro comum não vê.

**Verificação:**

- testes do banco: `testes/banco/patrimonio.test.ts` (21 testes). Cobrem:
  - quem cadastra e as quantidades;
  - a compra no caixa;
  - as regras configuráveis;
  - o termo;
  - a antecedência, o prazo e a contribuição em dia;
  - a agenda com dois pedidos no mesmo período;
  - quem aprova;
  - a reserva do evento;
  - quem vê;
  - a retirada, a devolução com falta e a baixa;
- ponta a ponta: `testes/e2e/patrimonio.spec.ts`. A presidência fictícia faz o caminho todo com um bem fictício fixo ("Cadeira de teste (E2E)"); o Conselho Fiscal acompanha; o ministro não vê.

## Entrega 5.5.2 — Votações e enquetes on-line (versão 5.5.0-teste.2)

O usuário pediu em 17/11/2026: "pode fazer as votações, enquetes", sem se preocupar com o estatuto (que só prevê a assembleia presencial). Votar pelo celular serve para ouvir os associados em alguns assuntos e para votar os itens da assembleia.

**O que entrou** (menu "Votações e enquetes"):

- **Enquete:**
  - uma pergunta com opções, de 2 a 20;
  - pode deixar escolher mais de uma ("cada um escolhe até…").
- **Votação:**
  - a favor, contra ou abstenção, com a maioria exigida (simples, 3/5 ou 2/3);
  - a conta é a mesma da assembleia: sobre os votos válidos, e a abstenção não entra.
- **Quem vota:** todos os associados, só os em dia, ou só os presentes (e em dia) numa assembleia.
- **Voto secreto (o padrão):**
  - o banco guarda **quem** votou (a participação), mas não **o que** votou;
  - o voto vai direto para uma contagem por opção, numa tabela sem auditoria, sem carimbo de hora e sem ligação com a pessoa;
  - ninguém vê a contagem antes do fim, nem quem organiza. Senão daria para descobrir o voto de quem acabou de votar;
  - um teste confere que nem a auditoria guarda a escolha.
- **Voto aberto:** no fim, todos veem quem votou em quê. Ele pode mostrar a parcial enquanto está aberto.
- **Prazo (opcional):** passado o prazo, ninguém mais vota e o resultado já aparece.
- **Na assembleia:**
  - na condução, cada item da pauta tem o atalho "vote pelo celular dos presentes";
  - a votação do item usa a maioria do item, e só os presentes em dia votam;
  - só abre com a assembleia instalada, e só uma votação aberta por item;
  - ao encerrar, o resultado vai para a votação do item (a deliberação que entra na ata) pela mesma regra da contagem à mão, inclusive o desligamento por conduta e a jubilação.
- **O voto:** um por pessoa, sem volta. A tela pede para confirmar antes.
- **A tela aberta se atualiza sozinha** a cada 10 segundos (a participação e, se houver, a parcial). Isso serve para o telão da assembleia.
- **No Início:** "Vote agora", com as votações abertas em que a pessoa ainda não votou.

**Decisões tomadas sem perguntar:**

- **Quem organiza:** a secretaria e a presidência. Preparam, abrem, encerram e cancelam, e veem a participação (quem já votou, sem o voto).
- **Quem vota:** só o associado ativo (o jubilado vota). A conta só de equipe, sem ser associado, não vota.
- **Depois de aberta, a votação não se altera.** Se for preciso, cancela-se com o motivo e faz-se outra.
- **Risco que fica:** quem tem acesso direto ao banco (o administrador técnico, pelo SQL) poderia, com muito trabalho, ligar o último voto de cada opção à última pessoa que votou, pelos registros internos do PostgreSQL. Pelo sistema, ninguém consegue.

**Verificação:**

- testes do banco: `testes/banco/votacoes.test.ts` (12 testes). Cobrem:
  - quem prepara;
  - as opções;
  - o voto secreto, inclusive a auditoria;
  - a parcial;
  - o voto aberto;
  - as maiorias;
  - o prazo;
  - o cancelamento;
  - o item da pauta, com o resultado indo para a deliberação;
- ponta a ponta: `testes/e2e/votacoes.spec.ts`. A presidência fictícia abre uma enquete secreta, o ministro fictício vota pelo Início, a presidência encerra e o ministro vê o resultado.

## Entrega 5.5.3 — Pedido de Assembleia Extraordinária on-line (versão 5.5.0-teste.3)

O Art. 16, §3º diz que a AGE é pedida por 3/5 dos associados ou pela maioria simples do Conselho Diretor, sempre com a pauta. Agora o pedido e as assinaturas são feitos no sistema.

**O que entrou** (em "Assembleias" → "pedidos de AGE e assinaturas"):

- **Abrir o pedido:** um associado em dia (ou membro do Conselho Diretor) escreve o assunto, a justificativa e a pauta (de 1 a 20 itens). Ao abrir, ele já assina.
- **Assinar:**
  - os associados em dia assinam pela tela;
  - as assinaturas ficam visíveis a quem é do COMEP, como num abaixo-assinado;
  - enquanto o pedido colhe assinaturas, dá para retirar a sua;
  - quem abriu pode cancelar o pedido, com o motivo.
- **A meta:**
  - 3/5 dos associados aptos (ativos e em dia), arredondado para cima (75 aptos → 45 assinaturas);
  - ou mais da metade dos membros do Conselho Diretor em mandato.
  - Atingida a meta, o pedido fica guardado com a conta daquele momento e não muda mais.
- **O prazo** para colher as assinaturas fica nas regras das assembleias, em Configurações (30 dias). Passado o prazo sem atingir a meta, ninguém mais assina.
- **Marcar a AGE:** atingida a meta, a presidência ou a secretaria escolhe a data e o local.
  - A assembleia nasce em preparo, com a pauta do pedido: itens de votação por maioria simples, que a secretaria ajusta antes de convocar.
  - O "quem pediu" vem preenchido, por exemplo: "Pedido de 3/5 dos associados (Art. 16, §3º), feito no sistema: 45 assinaturas de associados em dia, de 75 aptos (mínimo 45), em dd/mm/aaaa".
  - A convocação segue as regras de sempre: antecedência e edital.
- **No Início:**
  - os pedidos que ainda esperam a assinatura da pessoa;
  - para a presidência e a secretaria, os pedidos que atingiram a meta.

**Decisões tomadas sem perguntar:**

- **A base dos 3/5** são os associados aptos (ativos e em dia), a mesma do quórum (pergunta 25). Só assinam os em dia.
- **A conta vale para hoje:** quem assinou e depois caiu em atraso deixa de contar. A tela mostra "não conta hoje" ao lado do nome.
- **O Conselho Diretor** são os cargos da diretoria com mandato valendo hoje; o Conselho Fiscal não entra.
- **O pedido não se altera depois de aberto.** Se precisar mudar, quem abriu cancela e abre outro.

**Verificação:**

- testes do banco: `testes/banco/pedidos_age.test.ts` (11 testes). Cobrem:
  - quem abre e quem assina;
  - assinar duas vezes e retirar a assinatura;
  - a meta pelos associados e pelo Conselho Diretor;
  - o prazo e o cancelamento;
  - quem vê;
  - marcar a AGE, com a pauta e o fundamento;
  - a conta de hoje com quem caiu em atraso;
- ponta a ponta: `testes/e2e/pedidos-age.spec.ts`, com o pedido fictício de `testes/dados/semente-pedido-age-teste.sql`. Os usuários fictícios dos testes não podem assinar: a presidência fictícia não é associada e o ministro fictício está em atraso de propósito. Por isso o teste confere a tela, as assinaturas e a recusa a quem está em atraso.

## Entrega 5.5.4 — Site vivo: a diretoria e as igrejas no site (versão 5.5.0-teste.4)

O usuário pediu em 14/11/2026 um "site vivo": o que se lança no sistema aparece no site. Já apareciam as convocações, os eventos (com a inscrição pelo site) e os avisos marcados pela secretaria; o pedido de associação e a inscrição nos eventos já iam do site para o sistema.

**O que entrou:**

- **Página "Diretoria"** (`/diretoria-do-comep`; `/diretoria` é a tela interna do sistema):
  - o Conselho Diretor e o Conselho Fiscal com mandato valendo hoje, com o cargo, o nome e o período do mandato;
  - vem do registro da diretoria no sistema: um mandato encerrado (renúncia, desligamento) sai do site na hora.
- **Página "Igrejas"** (`/igrejas-do-comep`):
  - as igrejas que têm ministros associados ativos, com o nome, a sigla, a denominação, o bairro e quantos ministros;
  - uma busca por nome, denominação ou bairro.
- **"O COMEP hoje"** na página inicial: ministros associados, igrejas e denominações. Aparece só quando já há associados cadastrados.
- **No menu do site:** Agenda, Diretoria e Igrejas.

**Decisões tomadas sem perguntar (cuidado com os dados, LGPD):**

- **Só vai para o site o que é institucional.** Ficam de fora:
  - o endereço, o telefone e o CNPJ das igrejas, que elas não autorizaram publicar;
  - o CPF, o e-mail, o telefone e a foto das pessoas.
  - Se a diretoria quiser mostrar o contato das igrejas, o próximo passo é o pastor presidente marcar "mostrar no site" em "Minha igreja".
- **A igreja só aparece com pelo menos um ministro associado ativo.** Uma igreja só cadastrada não é "do COMEP".

**Verificação:**

- testes do banco: `testes/banco/site_vivo.test.ts` (4 testes). Cobrem:
  - quem aparece na diretoria;
  - o mandato encerrado sai do site;
  - quais igrejas aparecem, sem endereço nem telefone;
  - os números;
- ponta a ponta: `testes/e2e/site-vivo.spec.ts`, como visitante sem login.

## Entrega 5.5.5 — Telas novas, parte 1: a moldura, o sino, entrar e o Início (versão 5.5.0-teste.5)

As telas aprovadas pelo usuário na página de propostas (roteiro e regras em `docs/telas-novas.md`) começam a entrar no sistema. Esta parte traz o que vale para todas as telas; a parte 2 traz as telas gerais (Meu perfil, Minha credencial, Minhas mensalidades, Minha igreja, Meu pedido e Validar credencial).

**O que entrou:**

- **Moldura do sistema** (aprovada: Opção 2, "Menu vermelho e blocos por assunto"):
  - no notebook, o menu da esquerda no vermelho do COMEP, **curto**: Início, a tela aberta e Meu perfil, com o nome e o "Sair" embaixo. Os módulos ficam na página inicial;
  - em cima, a barra branca com o caminho, a **busca** (diretoria: telas, ministros e igrejas; abre a lista já filtrada), o botão **claro/escuro** e o **sino**;
  - o menu e o conteúdo **rolam cada um por si** (regra das colunas separadas);
  - no celular, a **barra vermelha em cima** com o sino, o botão Menu e as abas Início, Módulos e Meu perfil (quem não tem perfil: Meu pedido no lugar de Módulos). **Nada de barra embaixo.**
- **Modo claro e escuro:** sem escolha, segue o do aparelho; a escolha fica guardada no aparelho (`src/componentes/tema.ts`). As cores viraram variáveis em `src/estilos.css`, com os tons das propostas.
- **Letras:** Inter no texto e Plus Jakarta Sans nos títulos, guardadas no próprio app (pacotes `@fontsource`), sem buscar em servidor de fora.
- **O sino** (aprovado: "painel que desce do sino") e o **Menu do celular** (de cima para baixo: Início, Módulos, Avisos, Meu perfil, o modo claro/escuro e Sair).
- **Entrar, Primeiro acesso, Esqueci a senha** (aprovada: Opção 3, "Vermelho forte") e, no mesmo padrão, a criação do acesso para o pedido de associação.
- **Início** (aprovado com o menu curto): "Precisa de você" (diretoria) ou "Para você" (ministro), a agenda dos próximos dias (diretoria) ou a credencial (ministro), e os módulos agrupados por assunto. Quem ainda não tem perfil vê o pedido de associação em passos. Nova tela `/modulos`, com todos os módulos (no celular, é a aba "Módulos").

**De onde vêm os dados (nada novo no banco nesta parte):**

- "Precisa de você": pedidos de associação para analisar, despesas para autorizar (presidência), comprovantes para conferir, empréstimos para aprovar ou com a devolução atrasada, trocas de igreja, pedidos de correção, justificativas de falta e pedidos de AGE que atingiram as assinaturas.
- "Para você": votações abertas, pedidos de AGE para assinar, faltas seguidas, a próxima assembleia convocada (com a presença confirmada ou não), eventos com inscrição aberta e a situação da contribuição.
- O sino é montado com o que já existe: votação aberta, pedido de AGE para assinar, assembleia convocada, aviso no mural e pendência no pedido de associação. O "lido" fica guardado no aparelho.

**Decisões tomadas sem o desenho:**

- A troca claro/escuro no celular fica no Menu (o desenho do celular só mostrava o sino e o Menu).
- O sino no celular abre logo abaixo da barra vermelha, do mesmo jeito que o Menu.
- O "Ver todos os avisos" do sino leva ao mural de avisos (ainda não existe a lista de notificações no banco).
- A agenda dos próximos dias aparece também no celular, embaixo do "Precisa de você".
- Os perfis da pessoa continuam como etiquetas logo abaixo da saudação.
- A saudação segue a hora de Parauapebas: "Bom dia", "Boa tarde" ou "Boa noite", com o primeiro nome.
- No "Já é associado do COMEP?" (quem não tem perfil) não há o botão "Tenho um código": o sistema ainda não liga um login já criado a um cadastro pelo código. Fica o texto pedindo o código à secretaria.

**O que depende do banco (para depois):**

- Uma tabela de notificações, para o sino avisar também o que hoje não fica registrado (ex.: "comprovante conferido") e guardar o "lido" na conta, e não só no aparelho.

**Verificação:**

- testes de unidade: `testes/unidade/inicio.test.ts` (as datas no fuso de Parauapebas e os módulos por perfil);
- ponta a ponta: `testes/e2e/moldura.spec.ts` (o modo escuro guardado, o sino e a navegação em cima no celular) e os testes antigos ajustados para o menu curto (os módulos agora são conferidos em `/modulos`).

## Entrega 5.5.5 — Telas novas, parte 2: as telas gerais (versão 5.5.0-teste.6)

As telas gerais aprovadas na rodada 5 (`docs/telas-novas.md`), na moldura da parte 1. Regra das **abas = submódulos**: cada aba tem endereço próprio, e o link abre na aba certa.

**O que entrou:**

- **Meu perfil** (aprovado: "a ficha com todas as abas"):
  - no alto, a foto (ou as iniciais), o nome, a função e a igreja, as etiquetas (em dia, título, nº) e "Trocar foto";
  - abas **Meus dados** (`/meu-perfil`), **No COMEP** (`/meu-perfil/comep`), **Minha igreja** (`/meu-perfil/igreja`), **Senha** (`/meu-perfil/senha`) e **Correções** (`/meu-perfil/correcoes`);
  - "No COMEP" mostra a situação, a admissão, o título, a contribuição, a credencial, as faltas seguidas e os perfis, com atalhos para as mensalidades e a credencial.
- **Minha credencial:** no notebook, a frente e o verso; no celular, só a frente, com "Ver o verso". O botão **"Mostrar o QR Code"** abre o QR grande para quem vai conferir. O cartão continua sendo o do modelo em uso (Credenciais → Modelo).
- **Minhas mensalidades:**
  - no notebook, o resumo (situação, a próxima e o plano) e a lista dos meses, com "Enviar comprovante" em cada mês em aberto;
  - no celular, a próxima mensalidade em destaque, com "Já paguei: enviar o comprovante";
  - o formulário de informar o pagamento continua embaixo, e os botões já marcam o mês.
- **Minha igreja** (aprovado: "as cinco abas da igreja"):
  - no alto, a igreja com o peso dela (ministros associados e em dia);
  - abas **Dados**, **Documentos**, **Diretoria**, **Ministros** e **Agenda** (`/minha-igreja/…`);
  - a Agenda mostra os empréstimos do patrimônio da igreja (com o selo da situação) e a agenda do COMEP.
- **Meu pedido** (aprovado: "a situação em destaque"): o quadro grande com a situação, "O que a secretaria conferiu" e os passos. O formulário (fazer, corrigir e desistir) continua o mesmo.
- **Validar credencial** (aprovada: Opção 3, "a credencial com carimbo"):
  - a credencial com o carimbo por cima (VÁLIDA, EM ATRASO, NÃO VALE ou VENCIDA);
  - ao lado, a situação e os dados;
  - o botão de marcar presença da secretaria continua.

**Decisões tomadas sem o desenho:**

- **Correções:** a tela já pede do jeito estruturado (escolher o dado, ver como está e dizer como deve ficar). O banco ainda guarda o pedido como texto, então a frase vai pronta para a secretaria corrigir à mão. O telefone e o que ainda está vazio a própria pessoa muda em "Meus dados".
- **Validar credencial:** o cartão da página pública é o desenho padrão do COMEP, porque a página sem login não recebe o modelo editado da credencial. O carimbo usa as cores do modo claro mesmo no escuro, para ler bem no papel branco.
- **Mensalidades no celular:**
  - a lista completa dos meses continua embaixo (o desenho mostrava só os dois últimos);
  - o plano aparece num bloco próprio;
  - não há chave PIX na tela, porque ela ainda não existe nas Configurações.
- **Meus dados:** o e-mail de login segue travado. Ele é o login e não se troca por aqui.
- **Os textos dos botões:** ficaram os que já eram claros ("Salvar meus dados", "Enviar pedido de troca", "Salvar contato da igreja"). "Trocar senha" virou "Trocar a senha" e "Ver a impressão" virou "Imprimir", como no desenho.

**O que depende do banco (para depois):**

- **Correção estruturada de verdade:** `pedidos_correcao` com o campo, o valor de hoje e o valor pedido. Assim, a secretaria aceita e a correção entra sozinha no cadastro.
- **Selo da secretaria por item no pedido de associação:** cada dado e cada documento aprovado ou recusado com o motivo; "Mandar para a AGO" só com tudo aprovado. Hoje a decisão é uma só para o pedido inteiro, e o selo de cada linha segue a situação do pedido.
- **Diretoria da igreja:**
  - o cargo ligado a um ministro da igreja ("ministro da igreja") ou a um nome completo;
  - a conferência da secretaria ("conferido em…").
  - Hoje é cargo e nome, com o mandato.
- **"Dados conferidos pela secretaria"** na igreja: não há registro dessa conferência (só a dos documentos).
- **Faltas na aba "No COMEP":** aparece o número de faltas seguidas (já existe). A lista de cada falta e da justificativa depende de uma consulta nova.
- **Agenda da Minha igreja:** os empréstimos e a agenda do COMEP aparecem. Ela melhora quando o módulo de agenda for revisto.
- **Chave PIX da tesouraria** nas Configurações, para aparecer em "Como pagar".

**Verificação:**

- ponta a ponta: os testes do perfil, da igreja, da credencial e do pedido foram ajustados às abas (`portal-ministro`, `credencial-digital` e `pedido`).

## Entrega 5.5.6 — Telas novas, parte 3: o menu do módulo e o módulo Ministros e inscrições (versão 5.5.0-teste.7)

O padrão de navegação aprovado em 18/11/2026 para **todos** os módulos ("o módulo toma a coluna", rodada 11) e o primeiro módulo redesenhado (rodada 6, com o cadastro da rodada 7). Nada novo no banco.

**O que entrou:**

- **O menu do módulo** (`src/componentes/MenuDoModulo.tsx`):
  - no notebook, dentro de um módulo, a coluna vermelha vira o menu dele: "← Início", o bloco com o ícone (fundo branco), o nome e "N funções", as funções grandes com ícone e o número da pendência, a função aberta em fundo branco com o texto vermelho e, embaixo, Meu perfil e o cartão com "Sair";
  - as subfunções abrem embaixo da função aberta, com recuo e o traço à esquerda; ao abrir outra função, a anterior fecha;
  - no celular, logo abaixo da barra vermelha, o botão de largura inteira com o ícone e o nome da função aberta, "N funções" e a seta; ele abre a lista das funções e das subfunções. Nada de barra embaixo;
  - o caminho no topo mostra "Início › Módulo › Função";
  - fora dos módulos (Início, Módulos, Meu perfil e as telas pessoais), continua o menu curto.
- **A lista das funções de cada módulo num lugar só** (`MODULOS` em `src/componentes/menu.ts`), cada uma ligada a um endereço:
  - Ministros e inscrições: Ministros, Pedidos de associação, Correções pedidas e Cadastrar ministro;
  - Credenciais: Credenciais, Imprimir e Modelo;
  - Igrejas: Igrejas e Cadastrar igreja;
  - Financeiro: Contribuições (com as subfunções Situação dos associados e Cobranças do exercício), Comprovantes, Caixa, Despesas a autorizar e Prestação de contas;
  - Patrimônio: Pedidos, Pedir emprestado, Agenda, Bens e Regras;
  - Assembleias: Assembleias e reuniões, Pedidos de AGE, Faltas e justificativas e Preparar assembleia;
  - Votações e enquetes, Comissões e Eventos e projetos: a lista e o "novo";
  - Diretoria, Mural de avisos e Painel da presidência: uma função cada;
  - Administração: Configurações, Perfis de acesso e Auditoria.
- **Não há mais abas no alto para os submódulos.** O Financeiro e o Patrimônio, que tinham abas, ganharam um endereço por função (`/financeiro/caixa`, `/patrimonio/bens`…). `/financeiro` e `/patrimonio` abrem a primeira função de quem está vendo. O conteúdo de cada função continua o de antes (o usuário ainda vai escolher 3 opções de cada tela).
- **O número das pendências** ao lado da função (`src/estado/pendencias.ts`): pedidos de associação em análise, correções e trocas de igreja, comprovantes a conferir, despesas a autorizar (presidência), empréstimos para aprovar e justificativas de falta. Os atalhos do "Precisa de você" do Início levam direto à função.
- **Ministros** (aprovada: opção 1, a tabela): a busca por nome, nº, igreja ou título; os filtros Todos, Em dia, Em atraso, Com pendência e Jubilados, com a quantidade; as colunas Nome (com as iniciais), Nº, Título, Igreja e Situação. No celular, a lista compacta (iniciais, nome, nº e igreja, situação).
- **Pedidos de associação:** os filtros em pílulas, cada pedido com a barra "x de 4 conferidos" e o selo da situação.
- **Correções pedidas** (`/ministros/correcoes`): as correções no cadastro e as trocas de igreja pedidas pelos ministros, que antes ficavam no alto da lista dos ministros.
- **Cadastrar ministro** (aprovada: opção 2, o passo a passo): 1 Dados pessoais, 2 Igreja e ministério, 3 No COMEP, um de cada vez, com os passos marcados no alto, "Continuar" e "Voltar". No celular, os três traços e "1 de 3".
- **A ficha do ministro em abas**, cada uma com endereço próprio (`/ministros/:id/igreja`…): Dados, Igreja, Título, Contribuição, Credencial, Acesso e Situação. No alto, as iniciais, o nome e as etiquetas (em dia, título, nº, pastor presidente, sem login).

**Decisões tomadas sem o desenho:**

- **Módulo de uma função só** (Diretoria, Mural de avisos, Painel da presidência) também usa o menu do módulo, com "1 função", para todos os módulos terem o mesmo jeito.
- **Administração** virou um módulo (Configurações, Perfis de acesso e Auditoria), como na lista das telas (`docs/telas-novas.md`, nº 19). No Início, a linha "Administração" continua igual.
- **Nomes das funções do Financeiro:** os do desenho aprovado (Contribuições, Comprovantes…). "Pagamentos informados" virou **Comprovantes**; "Situação dos associados" e "Cobranças do exercício" viraram as subfunções de **Contribuições**. O Orçamento continua dentro da Prestação de contas, como já era.
- **A função com subfunções que não está aberta** mostra uma seta para baixo (no desenho só a aberta tinha a seta).
- **No celular, a lista das funções** mostra as subfunções de todas as funções (a sanfona é do notebook); um ponto vermelho ao lado de "N funções" avisa que há pendência em outra função.
- **Credenciais › Imprimir** aberta pelo menu, sem ninguém marcado, explica que se marca na lista.
- **Situação na tabela dos ministros:** uma etiqueta principal (Desligado, Jubilado, Em atraso ou Em dia) e, se faltar algo na credencial, uma segunda etiqueta (por exemplo, "Sem foto +2"). O desenho mostrava uma só.
- **Pedidos de associação:** além dos três filtros do desenho (Em análise, Esperando a AGO, Concluídos), ficou o **Com pendência** (devolvido ao candidato), que já existia.
- **A barra "x de 4 conferidos":** os itens são os dados pessoais, a igreja e o título, a foto 3×4 e o comprovante. Até a parte 4 (o banco da análise item por item), a conferência é do pedido inteiro: com a ficha aceita, os quatro contam como conferidos.
- **Cadastrar ministro:** o CPF e a filiação não entram no cadastro (a função do banco não recebe); ficam na aba Dados da ficha, logo depois. A forma de admissão é sempre "associado anterior ao sistema" (quem é novo faz o pedido). A contribuição segue a categoria, sem escolha no cadastro.
- **Ficha do ministro:**
  - sem "Trocar foto": a foto continua com o próprio ministro (o sistema não sobe a foto de outra pessoa); *(16/12/2026, issue #170: o botão do desenho voltou; a secretaria e a presidência enviam a foto pela ficha. PROJETO.md, 4.5.)*
  - a aba Dados já abre com o formulário (antes era "Editar");
  - a aba Contribuição mostra a categoria, o valor e a situação; os pagamentos continuam com a tesouraria, no Financeiro (o desenho mostrava os meses com "Registrar pagamento");
  - a aba Acesso mostra o login e o código de primeiro acesso (ou de nova senha); os perfis da diretoria continuam em Administração › Perfis de acesso;
  - "Arquivar cadastro" fica na aba Situação, com a admissão e o desligamento.
- **Os testes de ponta a ponta** ganharam ajudantes (`testes/e2e/ajuda.ts`): `abrirFuncao`, `funcoesDoModulo`, `cadastrarMinistro`, `abrirFichaDoMinistro`, `abrirAbaDaFicha` e `arquivarCadastroAberto`.

**O que depende do banco (parte 4):**

- a correção estruturada (o dado, como está e como deve ficar; aceitar aplica sozinho);
- a conferência do pedido de associação item por item, com o selo em cada item e "Mandar para a AGO" só com tudo aprovado.

**Verificação:**

- testes de unidade: `testes/unidade/menu.test.ts` (a função acesa por endereço, as subfunções, quem vê cada função, as iniciais e o nº com quatro algarismos);
- ponta a ponta: `testes/e2e/menu-modulo.spec.ts` (computador e celular: as funções do módulo, a função aberta marcada, a volta ao Início, as subfunções em sanfona e o que o ministro vê) e os testes antigos ajustados às funções (financeiro, caixa, prestação, patrimônio) e à ficha em abas (cadastros, credencial, pedido, configurações, portal, portal-ministro).

## Entrega 5.5.7 — Telas novas, parte 4: a correção estruturada e a análise do pedido item por item (versão 5.5.0-teste.8)

O banco que as telas aprovadas pediam (migração `20261118150000_correcao_e_conferencia.sql`).

**O que entrou:**

- **Correção estruturada no cadastro** (observação do usuário na rodada 5: "nada de texto livre, porque a pessoa digita errado"):
  - `pedidos_correcao` ganhou o **dado** (lista fechada: nome completo, telefone, e-mail, CPF, nome da mãe, nome do pai, título ministerial, função na igreja e igreja), **como está** (o banco preenche, não a tela) e **como deve ficar**. No título e na igreja, o "como deve ficar" se escolhe na lista;
  - **aceita, a correção entra sozinha no cadastro** (o título novo entra no histórico; a igreja certa entra hoje, com a mesma função, e a anterior fica no histórico, como na troca); recusada, volta com o motivo;
  - o pedido em texto livre deixou de ser aceito pela API (`pedir_correcao` sem permissão); os pedidos antigos, em texto, continuam na lista e se respondem como antes ("Atendido");
  - **Meu perfil › Correções**: o ministro escolhe o dado, vê como está e diz como deve ficar;
  - **Minha igreja › Ministros**: o pastor presidente pede do mesmo jeito para os ministros da igreja dele;
  - **Ministros e inscrições › Correções pedidas**: "como está → como deve ficar", com Aceitar e Recusar (com o motivo).
- **O pedido de associação conferido item por item** (tabela nova `pedidos_associacao_itens`):
  - os itens: **dados pessoais, igreja e título, foto 3×4 e o comprovante do título**, cada um em análise, aprovado ou recusado com o motivo;
  - a secretaria confere na **Análise do pedido** (desenho aprovado): o candidato no alto com a barra "x de 4 conferidos", os itens com Aprovar e Recusar (e "Mudar" depois de decidido), os passos e, ao lado, "Mandar para a AGO", que **só se libera com todos aprovados** (o banco também confere), "Devolver ao candidato" (com o motivo de cada item recusado) e "Recusar o pedido";
  - o candidato vê **o selo em cada item** em Meu pedido, com o motivo do que voltou, e **envia de novo só o que foi recusado** (o formulário mostra só essas partes e as declarações);
  - ao reenviar, o item recusado volta para a análise; o que estava aprovado e o candidato mudou (a foto, o comprovante, a igreja ou o título) também volta.

**Decisões tomadas sem perguntar:**

- **CPF e filiação** entram na lista, mas só a própria pessoa pede a correção, e o pastor presidente não vê esses pedidos (dado pessoal: só a pessoa e a secretaria).
- **E-mail:** só de quem ainda não entra no sistema. O e-mail de quem tem login é o do login e não se troca por aqui.
- **Ninguém aceita a correção do próprio cadastro**, nem confere o próprio pedido de associação (a mesma regra de "ninguém decide o próprio pedido").
- **Um pedido pendente por dado:** o mesmo dado não fica esperando a secretaria duas vezes; pedir o valor que já está no cadastro é recusado.
- **Igreja errada × troca de igreja:** a correção da igreja é para cadastro errado; quem mudou de igreja continua usando o pedido de troca, com a data.
- **Pedidos já aceitos antes da parte 4** (esperando a AGO ou aprovados) contam com os quatro itens aprovados (a migração registra isso, com o diretor que aceitou).
- **"Devolver ao candidato"** só se libera com algum item recusado; a mensagem para o candidato é montada com o motivo de cada item.
- **Itens fixos:** quatro (o pedido tem uma foto e um comprovante). Se um dia o pedido tiver mais documentos, a lista cresce em `interno.itens_do_pedido()` e nas telas (`ITENS_DO_PEDIDO`).
- **Regra nova do usuário (18/11/2026): todo ministro é ligado a uma igreja.** O banco já exigia a igreja no cadastro e no pedido; as telas agora dizem isso.

**Verificação:**

- testes do banco: `testes/banco/correcao_estruturada.test.ts` (11 testes: a lista fechada, o texto livre recusado, como está e como deve ficar, quem pede, quem lê (RLS, inclusive o CPF), aceitar que aplica (telefone, título, CPF, nome, e-mail, igreja), recusar com motivo, o próprio cadastro e nada se apaga) e `testes/banco/pedido_itens.test.ts` (9 testes: quem confere, o motivo, a situação de cada item, "Mandar para a AGO" só com tudo aprovado, quem lê, o reenvio que devolve à análise, o próprio pedido e nada se apaga). Os testes antigos do pedido, da segurança e da igreja ajustados à conferência e à correção estruturada;
- ponta a ponta: `pedido.spec` (a presidência aprova e recusa item por item, devolve; o candidato vê o selo e reenvia só a foto; a presidência aprova o resto e manda para a AGO) e `portal-ministro.spec` (o pastor presidente pede a correção do título; a presidência aceita e o título novo aparece na ficha).

**Correção depois da integração (18/11/2026):** a publicação da main com a parte 4 parou em dois testes dos perfis de acesso, só no celular. Não era a parte 4: a tela "Perfis de acesso" buscava as pessoas de uma vez, e o servidor devolve no máximo mil linhas. O banco de teste passou de mil pessoas (1.478, a maioria criada pelos próprios testes), e quem vinha depois na ordem alfabética sumia da lista. A lista agora vem de mil em mil (`listarPessoasComPerfis`, com `todasAsLinhas`). E, como desenhar as 1.478 deixava a tela lenta (os testes passavam perto do limite de tempo), a tela mostra sem busca só quem já tem algum perfil e, com busca, até 50 pessoas.

## Entrega 5.5.8 — Telas novas, parte 5: o banco da regularização e as telas da secretaria (versão 5.5.0-teste.9)

O lote das Igrejas e da regularização (rodadas 8 a 14, aprovadas em 18/11/2026; as regras de negócio estão no `PROJETO.md`, seção 4.3). Migrações `20261119100000_regularizacao_tipos.sql` (o tipo novo de documento, o alvará) e `20261119100100_regularizacao_igrejas.sql`.

**O que entrou no banco:**

- **A igreja** ganhou o cadastro (completo, sem registro ou em análise), a natureza jurídica (e o prazo da associação privada), o ano de fundação, os membros (aproximado), o CEP, o e-mail, o site, a convenção e quem a cadastrou. A **denominação** ganhou a tradição (lista fechada de 10).
- **Os documentos** (`igreja_documentos`): o alvará de licenciamento; a validade (de quando até quando); a natureza do Cartão CNPJ; a ata que muda a natureza. Nada se substitui: o documento que vale hoje se calcula pelas datas, e o histórico fica. Só o que espera a conferência é trocado pelo novo (e fica guardado).
- **As partes** (`igreja_documento_partes`): até 20 arquivos de até 25 MB cada (o limite da pasta subiu de 5 para 25 MB). Os documentos antigos viraram documentos de uma parte.
- **A diretoria vai com a ata** (`igreja_diretoria`): cada cargo com o ministro associado ou o nome completo, e a posse e o fim de cada cargo. A ata vale do primeiro dia da diretoria até o **menor mandato**; mandato sem prazo não entra, e mais de 20 anos também não.
- **A igreja nova cadastrada pelo pastor** (`igreja_analise_itens`): os dados, o endereço e contato e a diretoria se conferem item por item; os documentos, um a um. "Ativar a igreja" só com tudo aprovado; ativada, o pastor que cadastrou vira o pastor presidente dela. (Desde a Q5, decisão do presidente de 27/11/2026: ativa com os dados e o endereço aprovados, quem preside e o Cartão CNPJ conferido, e a diretoria não recusada; o estatuto, a ata e o alvará vêm nos 30 dias depois da ativação.)
- **As filiais** (`igreja_filiais`): congregação, ponto de culto ou célula, o bairro, o responsável (ministro associado da igreja) e a localização opcional.
- **As regras** (`config_igrejas`, só a presidência muda): o fim da transição (28/04/2027), os 30 dias para mandar o documento vencido e os 90 dias do Cartão CNPJ novo.
- **O empréstimo do patrimônio** só para a igreja regular, também quando a secretaria pede; e a secretaria (ou a presidência) **registra direto**, já aprovado (a agenda da igreja).

**Por que a situação é calculada na leitura (e não por uma rotina):**

- A situação (`interno.situacao_igreja`) se calcula toda vez que alguém olha, pela data do dia, como o mandato da diretoria do COMEP já era calculado (`interno.fim_efetivo`). Assim a **suspensão no dia**, o **fim dos 30 dias** e a **entrada do documento antecipado** acontecem sozinhos, sem ninguém clicar e sem uma rotina agendada (o plano gratuito não garante o `pg_cron`, e uma rotina que falha num dia deixaria a igreja errada).
- O perfil de pastor presidente segue a situação: `tenho_perfil` e `meus_perfis` tiram o perfil quando o pastor está bloqueado, e ele volta sozinho quando a igreja se regulariza. As "igrejas que eu presido" passaram a ser só as regulares (todos os direitos); a suspensa, nos 30 dias, só manda e lê os documentos e a diretoria (`interno.igrejas_que_cuido`).

**As telas da secretaria (módulo Igrejas, no menu do módulo):**

- **Igrejas** (o painel, opção 3 da rodada 12): os números grandes (regulares, suspensas, sem registro, filiais), quem precisa de atenção e as sem registro para chamar para perto. As subfunções **Todas, Regulares, Suspensas e Sem registro** abrem a tabela (opção 1), com a situação e o que falta de cada igreja.
- **Para conferir**: as igrejas novas (com a barra "x de N conferidos") e os documentos mandados pelos pastores (Conferir e Recusar com o motivo).
- **A análise da igreja nova**, item por item, com "Ativar a igreja".
- **Central de regularização**: as suspensas com a contagem dos 30 dias, o que vence em 60 dias, a associação privada com o prazo, o que falta da transição, as sem registro e as regras.
- **Cadastrar igreja**: "a igreja tem registro?"; sim, os 5 passos (dados com a natureza, endereço e contato, pastor e diretoria com o mandato, documentos em partes, revisar); ainda não, o cadastro simples com as limitações.
- **A igreja em abas**: Dados, Documentos (a secretaria confere e também manda pela igreja), Diretoria (a mudança para conferir, como estava e como fica; a em vigor; a próxima já conferida), Ministros, Filiais, Agenda (o empréstimo registrado direto) e Situação (o nível, o que falta, regularizar a sem registro e arquivar).
- **Denominações** (saíram de Configurações), com a tradição.
- No pastor presidente, até a parte 6: a Minha igreja manda os documentos com as partes e a validade, e a diretoria com a ata.

**Decisões tomadas sem o desenho:**

- **As datas**: o documento "vale até D" vale no dia D; a igreja fica suspensa a partir de D+1 (o desenho: "venceu em 31/12, suspensa desde 01/01"). Os 30 dias vão até D+30; o perfil é bloqueado a partir de D+31.
- **"Mandou dentro dos 30 dias"** = há um documento do mesmo tipo esperando a conferência. Se a secretaria recusar depois do prazo, o perfil é bloqueado. Bloqueado, só a secretaria manda o documento pela igreja.
- **Suspensa, o pastor não faz mais nada pela igreja** (empréstimo, correções dos ministros, contato, filiais): o banco só deixa mandar e ler os documentos e a diretoria.
- **A natureza jurídica vencida** funciona como o documento vencido: suspensa no mesmo dia, 30 dias para o Cartão CNPJ novo e, depois, o perfil bloqueado. Assim a igreja fica com as limitações da sem registro (sem empréstimo, e o perfil acaba), mas o pastor ainda manda o cartão pela própria aba.
- **A transição**: o documento que nunca veio não suspende até 28/04/2027 (a igreja aparece regular, com "faltam … (até 28/04/2027)"). A igreja cadastrada depois disso, sem o documento, fica suspensa desde o cadastro, com os 30 dias. Nos testes do banco (`testes/banco/ambiente.ts`) a transição fica aberta, para os testes antigos (igrejas sem documentos) não quebrarem com a passagem do tempo.
- **O alvará** entrou no cadastro como o 4º documento (o desenho da rodada 9 tinha três). Ele vale para ser regular, mas o cadastro termina sem ele (e sem os outros): a tela avisa e eles vão depois, na ficha.
- **O documento mandado pela secretaria (ou pela presidência) já entra conferido**, menos quando ela preside aquela igreja. Ninguém confere o documento que mandou. *Mudou em 07/12/2026 (PROJETO.md, 11.8):* lançado pela ficha da igreja (o módulo Igrejas), entra conferido mesmo quando ela preside a igreja, com o motivo na auditoria; pela Minha igreja, espera a conferência de outra pessoa.
- **O pastor presidente escolhido no cadastro** (ministro associado) passa a ser ligado à igreja nova; o vínculo anterior termina hoje e fica no histórico. Se ele já é pastor presidente de outra igreja, o banco recusa.
- **A diretoria informada antes desta parte** (sem ata) aparece como "informada antes" e não dá validade: é preciso registrar a ata.
- **O fim do mandato** = a posse mais os anos, menos um dia (posse 01/01/2025, 4 anos: até 31/12/2028).
- **Igreja sem registro**: o banco recusa marcar um pastor presidente nela (assim a contribuição fica a do ministro comum); os ministros dela podem ser ligados. Ela também é arquivada pela aba Situação.
- **Arquivar a igreja** só sem ministros (a tela pede para movê-los antes, na ficha de cada um).
- **Filiais**: só a igreja com registro tem; o nome não se repete na igreja; o responsável é ministro associado **da igreja**.
- **A Central de regularização** ficou sem o "registrar conversa" com a igreja sem registro (o desenho da opção 2 tinha): fica para quando houver onde guardar as conversas.
- **"Para conferir"**: os documentos da igreja nova se conferem na análise dela, e não na lista geral.
- **Configurações › Denominações** virou um aviso com o link para o módulo Igrejas.
- **O texto da situação** na tabela fica curto ("faltam 5 itens (até 28/04/2027)"); a lista do que falta aparece na aba Situação.

**O que fica para a parte 6:** as telas do pastor presidente (os documentos em cartões e a página do documento com o envio antecipado, a igreja suspensa com o caminho de volta, a aba Filiais, o cadastro da igreja pelo próprio pastor e os avisos de 60 e 30 dias no sino).

**Verificação:**

- testes do banco: `testes/banco/regularizacao.test.ts` (35 testes). Cobrem:
  - a situação pela data: regular; o alvará vencido ontem (suspensa hoje, com os 30 dias, e o perfil ainda valendo só para mandar); 31 dias depois, o perfil bloqueado (e o `meus_perfis` só com "ministro"); a secretaria manda o alvará e o perfil volta; quem mandou dentro do prazo não é bloqueado;
  - o documento antecipado: conferido, emenda no atual; no dia em que o atual vence, o seguinte já vale; com um dia de buraco, suspensa;
  - o menor mandato, as partes, os 25 MB e as recusas (sem prazo, mais de 20 anos, nome incompleto, ministro que não é associado);
  - a natureza jurídica (o prazo do primeiro mandato, os 90 dias da ata que muda, o cartão novo, a mudança na ficha e o prazo vencido);
  - a transição; a igreja sem registro (sem empréstimo, sem pastor presidente, regularizar); o cadastro completo (o pastor presidente que passa para a igreja nova, CNPJ e sigla repetidos);
  - a igreja nova do pastor (em análise, um de cada vez, ninguém se liga a ela, os documentos, a conferência item por item, a correção do que voltou e "Ativar a igreja");
  - ninguém confere o que mandou; as filiais (quem cria e quem vê); a tradição; o empréstimo registrado direto; quem lê a situação e as partes; nada se apaga;
- os testes antigos da igreja (`igreja_instituicao.test.ts`) passaram para o envio novo (com as partes) e para a diretoria com a ata;
- testes de unidade: `testes/unidade/regularizacao.test.ts` (o fim do mandato, o menor mandato, os prazos, o tamanho do arquivo e a localização tirada do link do Google Maps);
- no total, 557 testes (banco e unidade), todos passando;
- ponta a ponta: `igrejas.spec` (o painel, a tabela por situação, a Central de regularização, a igreja sem registro e a tradição), `cadastros.spec` (o cadastro em 5 passos, a ficha e o arquivamento), `configuracoes.spec` e `portal-ministro.spec` (o estatuto em 2 partes, a ata com a diretoria e o mandato, a conferência da mudança da diretoria);
- o verificador do Supabase (`db advisors`) no comep-teste: só o aviso conhecido (`auth_leaked_password_protection`).

## Entrega 5.5.9 — Telas novas, parte 6: as telas do pastor presidente (versão 5.5.0-teste.10)

As telas do pastor presidente do lote das Igrejas e da regularização (rodadas 9, 12, 13 e 14). Migração `20261119140000_regularizacao_historico.sql`.

**O que entrou:**

- **Minha igreja › Documentos em cartões** (opção 2 da rodada 12): o estatuto, o Cartão CNPJ, a ata da diretoria e o alvará, cada um com o selo da secretaria, o que ele diz (a natureza, o mandato, a validade), a **barra do prazo** e "faltam N dias" (em amarelo nos últimos 60). Quando o seguinte já foi conferido: "O próximo já foi conferido: entra sozinho em 01/01". Embaixo, os outros documentos.
- **A página do documento** (o cartão abre; rodada 14), em abas com endereço próprio:
  - **O atual**: o período, a natureza, quando foi conferido e o arquivo (as partes);
  - **Atualizar (próximo)**: o **passo a passo do envio antecipado** (rodada 13, opção 3), com a faixa da dica de governança: 1 o arquivo, 2 as datas novas (o alvará começa no dia seguinte ao fim do atual; a ata traz a diretoria atual para mudar só quem mudou) e 3 conferir e mandar ("fica guardado e entra sozinho em…");
  - **Histórico**: todos os do tipo (em vigor, próximo, anterior, esperando a conferência, recusado), com os arquivos.
- **A igreja suspensa** (opção 3 da rodada 12, "o caminho de volta"): os 3 passos (mande, a secretaria confere, a igreja volta a ser regular), o lugar para **mandar o documento vencido** ("Mande aqui o alvará", "Mande aqui a ata nova"), a **contagem dos 30 dias**, o porquê, o que está bloqueado (com o dia em que o perfil é bloqueado) e a dica de governança. Enquanto a igreja está suspensa, a Minha igreja mostra só isso.
- **A aba Filiais** (opção 2: os cartões), com o filtro por tipo, "Nova filial", editar e arquivar; o responsável é escolhido entre os ministros da igreja; a localização sai do link do Google Maps colado.
- **O cadastro da igreja pelo próprio pastor** (rodada 9): o **convite no Início** do ministro que ainda não está ligado a uma igreja do COMEP; os mesmos 5 passos da secretaria (ele é o pastor presidente); e o **acompanhamento** (`/cadastrar-minha-igreja`) com o selo da secretaria em cada item, o motivo do que voltou e "Enviar de novo" só no que voltou. Ativada a igreja, ele vira o pastor presidente. A secretaria também pode **recusar o cadastro** (arquivar), na análise.
- **Os avisos de 60 e 30 dias antes, no sino** (com o que já existe: a tabela de notificações ainda não existe): o documento que vence primeiro avisa aos 60 dias e de novo aos 30 (o aviso dos 30 é outro, então volta a aparecer como novo); a igreja suspensa e o item que voltou da análise também avisam. No Início, em "Para você", a suspensão (o primeiro item, em vermelho), o vencimento dos próximos 60 dias e a igreja em análise.
- **O histórico** (migração): a secretaria (e a presidência) registram também o documento que já venceu — o alvará do ano passado, a ata da diretoria anterior —, que entra conferido e conta para a situação (desde 07/12/2026, quando lançado pela ficha da igreja: PROJETO.md, 11.8). O pastor continua mandando só o que vale agora ou o seguinte.

**Decisões tomadas sem o desenho:**

- **O convite no Início** aparece para o ministro associado que não está ligado a uma igreja do COMEP (sem igreja, ou com a igreja só escrita no pedido), com "Não sou presidente de igreja" para fechar (fica guardado no aparelho). Até 15/12/2026, aparecia para todo ministro que não preside uma igreja, também para quem já era membro de uma igreja cadastrada (issue #156). Quem está ligado a uma igreja e preside outra, ainda fora do COMEP, abre o endereço do cadastro. O desenho mostrava só o caso do pastor; o sistema não sabe, sozinho, quem é pastor de uma igreja que ainda não está cadastrada.
- **O endereço do cadastro pelo pastor** é `/cadastrar-minha-igreja` (a Minha igreja é do perfil de pastor presidente, que ele ainda não tem). Ativada a igreja, ele passa para a Minha igreja.
- **Suspensa, a lista dos ministros da igreja não abre** (o banco tira do pastor tudo, menos os documentos): na ata nova, as opções de "ministro" são os que já estavam na diretoria; os outros entram pelo nome completo.
- **"Enviar de novo" a diretoria** manda a ata de novo, com a diretoria (a diretoria vai sempre com a ata).
- **O alvará**: no envio de agora, vale de hoje até 31/12; no antecipado, do dia seguinte ao fim do atual até 31/12 do ano seguinte (as duas datas se mudam).
- **Os avisos dos 60 e 30 dias** contam o que vence primeiro (o alvará, a ata, o prazo da natureza ou o fim da transição); o documento seguinte já conferido "emenda" e tira o aviso.
- **A barra do prazo** mostra quanto do período do documento já passou.

**Verificação:**

- testes do banco: `testes/banco/regularizacao.test.ts` ganhou o teste do histórico (a secretaria registra o alvará vencido, conferido, e a igreja fica suspensa; pelo pastor, recusado; a ata anterior também entra) e o dos ajudantes internos fechados para quem tem login;
- no total, 561 testes (banco e unidade), todos passando (o `regularizacao.test.ts` do banco com 37 e o de unidade com 9);
- ponta a ponta: `testes/e2e/regularizacao.spec.ts`:
  - **a suspensão**: a presidência registra pela igreja o alvará que venceu ontem; a igreja fica suspensa hoje; o pastor vê o aviso no Início e, na Minha igreja, o caminho de volta com "30 dias para mandar"; manda o alvará novo; a presidência confere e a igreja volta a ser regular;
  - **o envio antecipado**: o cartão do alvará abre a página do documento; o passo a passo do "Atualizar" já traz 01/01 a 31/12 do ano seguinte e diz que "entra sozinho"; a presidência confere e o cartão mostra "O próximo já foi conferido: entra sozinho em 01/01";
  - **o cadastro pelo pastor**: os 5 passos com os documentos (desde 15/12/2026, o ministro já ligado a uma igreja não vê o convite no Início e abre o cadastro pelo endereço; o convite, para quem ainda não tem igreja ligada, está no `pedido.spec.ts`: issue #156), a conferência item por item (um item recusado, mandado de novo só ele), "Ativar a igreja" e a Minha igreja do pastor;
  - e o `portal-ministro.spec` passou para os cartões (o estatuto em 2 partes pelo passo a passo do "Atualizar", e o histórico com as partes).

## Entrega 5.5.10 — Telas novas, parte 7: os modelos da credencial e o módulo Credenciais (versão 5.5.0-teste.11)

O lote das Credenciais (rodadas 7 a 12, aprovadas em 18/11/2026; as regras de negócio estão no `PROJETO.md`, seção 4.5). Migração `20261119170000_credencial_modelos.sql`.

**O que entrou no banco:**

- **Os modelos** (`credencial_modelos`): nome, descrição, tipo (padrão, de grupo, exclusivo de igreja ou de readequação), a **ordem** (prioridade), a regra de **quem recebe** (as condições, com **todas** ou **qualquer uma**), o desenho em uso (uma versão) e se está **em uso** ou é rascunho. As versões do desenho (`modelos_credencial`) ganharam o modelo a que pertencem e continuam sem mudar nem se apagar.
- **A migração não quebra nada**: o desenho em uso de antes virou o **modelo padrão**; as versões já salvas ficaram com ele; as funções antigas (`salvar_modelo_credencial`, `usar_modelo_credencial`, `arquivar_modelo_credencial`) passaram a mexer no padrão; `dados_credenciais` continua trazendo `modelo` (o do padrão) e ganhou, por pessoa, o `modelo_id`, a readequação, o prazo e o cargo, e o mapa `modelos` com o desenho de cada modelo usado.
- **A escolha** (`interno.escolher_modelo`, calculada na leitura, como a situação da igreja): o ministro em readequação recebe **sempre** o modelo de readequação; depois, o primeiro modelo da ordem, em uso, cuja regra serve; o exclusivo só depois de pago e só para os ministros da igreja; sem nenhum, o padrão.
- **As condições** (conferidas por `interno.normalizar_regra`): cargo na diretoria (mandato vigente no dia), título, tempo de COMEP (pela data de admissão), pastor presidente, jubilado, comissão (sem escolher = qualquer comissão), forma de admissão, igreja, denominação, tradição, entre duas datas e só durante o mandato. No máximo 12 por modelo, sem repetir.
- **O modelo exclusivo**: a igreja (com registro), o valor, quem pediu e o pagamento (data e a entrada do caixa, opcional), registrado pela tesouraria ou pela presidência.
- **A readequação**: o prazo (`config_igrejas.readequacao_ate`, 28/04/2027, só a presidência muda, na Central de regularização); a validação pública (`validar_credencial`, que o visitante usa) só ganhou dois campos: `readequacao` e `prazo_readequacao`. Na lista das pendências da credencial, a igreja sem registro não aparece mais como "Igreja sem CNPJ".
- **As leituras**: `painel_modelos` (a galeria, com quantas pessoas recebem hoje), `simular_quem_recebe` (quem receberia com a regra da tela, antes de salvar, e quantos ficam com um modelo de cima) e `lista_credenciais` (a lista do módulo, com em dia, readequação e o modelo de cada um).

**As telas (módulo Credenciais, no menu da coluna: Credenciais, Imprimir, Modelos, Validade e verso):**

- **Credenciais** (rodada 7, aprovada como está): a tabela com a caixinha de quem vai para a impressão, a busca, os filtros (todas, completas, com pendência e, quando houver, em readequação) e a situação de cada uma ("Válida até…", "Válida · em atraso", "Falta a foto", "Em readequação"); embaixo do nome, o modelo da pessoa.
- **Validade e verso** (rodada 7, como está): saiu de Configurações (que agora leva lá). A validade, corrigir a data e registrar a posse; o texto do verso, com a prévia.
- **Modelos** (rodada 8): a galeria, com a ordem, "Em uso" ou "Rascunho", a prévia, quantas pessoas, "Quem recebe", "Duplicar" e "Editar"; "Começar de um modelo pronto" (clássico vermelho, grafite e dourado, azul institucional, vinho com selo, em branco), para um grupo ou exclusivo de uma igreja.
- **Quem recebe** (rodada 9): a ordem dos modelos à esquerda (arrastar ou as setas), as condições no meio (todas ou qualquer uma, em grupos: da pessoa, da igreja e do tempo), o bloco do exclusivo (igreja, quem pediu, valor, pagamento e a entrada do caixa) e, à direita, quem recebe hoje (ou como vai ficar), com a prévia.
- **O editor na tela inteira** (rodada 8, opção 1): a barra vermelha (voltar, o nome, frente e verso, desfazer, o zoom, "Ver com", testar a impressão e "Salvar e usar"), o trilho (Prontos, Textos, Dados, Imagens, Formas, Fundo, Camadas e Versões), o cartão com as réguas e as guias de corte, sangria e área segura, e à direita "Item" e "Cartão" (o tamanho em mm, os cantos, a sangria e a área segura).
- **A credencial do ministro em readequação** (rodada 12, opção 1): o desenho do sistema para o modelo de readequação, cinza, com a faixa listrada no rodapé ("Em readequação · sem direito a voto"), "{igreja} · sem registro" e o prazo. Cada credencial (a minha, a de um ministro e a impressão) sai no modelo da pessoa.

**Decisões tomadas sem o desenho:**

- **O pagamento do exclusivo é da tesouraria ou da presidência** (é dinheiro, como a confirmação dos comprovantes); a secretaria vê a situação. A ligação ao caixa é a mais simples e segura com o que existe: a tesouraria lança a entrada no Caixa (como qualquer receita) e liga a entrada ao modelo, como o patrimônio já liga a compra. A tesouraria ainda não abre o módulo Credenciais: por enquanto quem registra na tela é a presidência; quando o Financeiro novo chegar, o pagamento entra lá também.
- **O exclusivo vale só depois de pago.** Antes, a tela mostra "Falta o pagamento" e quem vai receber depois de pago.
- **Sem condição, ninguém recebe** o modelo de grupo (para um modelo novo não tomar o lugar do padrão de todo mundo por engano).
- **"Só durante o mandato"** guarda a data do fim do mandato do dia em que se salvou: a posse da diretoria seguinte não estica o modelo.
- **O cargo na diretoria** já é "enquanto durar o mandato": saiu do cargo, a próxima credencial sai no modelo seguinte (a impressa vale até a validade dela).
- **O modelo de readequação** vale antes de todos (o readequado nunca recebe outro, nem o da diretoria), mas aparece no fim da lista da ordem, como no desenho ("fica no fim e não pode ser trocado").
- **O rascunho** fica com o último desenho salvo (mesmo sem "usar"), para a galeria mostrar o que está sendo feito; o modelo em uso só muda com "Usar".
- **Duplicar** cria um rascunho de grupo com a mesma regra e o mesmo desenho (o exclusivo duplicado vira de grupo, sem a igreja).
- **Versões** entrou como mais um item do trilho do editor (o desenho não mostrava onde ficavam as versões salvas): abrir, usar e arquivar.
- **A faixa de aviso** virou um item do editor (Formas e Textos › "Faixa de aviso"), com os botões "onde vai a faixa" (rodapé, topo, esquerda, direita); em pé, o texto fica na vertical.
- **A ordem** se muda arrastando ou pelas setas (subir e descer), para quem usa o teclado.
- **Mudou o tamanho do cartão**, os itens acompanham na mesma proporção, e a faixa continua no lado dela.
- **A marca d'água** é o símbolo do COMEP; a biblioteca de símbolos e os logotipos das denominações chegam na parte 8.
- **As letras do editor**: Plus Jakarta Sans (só negrito, como nos títulos do sistema), Inter, a sem serifa do aparelho e a com serifa.

**O que fica para a parte 8:** a impressão nova (4 por folha, espaço, sangria, marcas fora da sangria, vagas em branco, folha nova ou pedaço cortado), a biblioteca de símbolos (gerais e por tradição) com os logotipos das denominações e as regras obrigatório, padrão e opcional, e a faixa da readequação na conferência pelo QR Code.

**Verificação:**

- testes do banco: `testes/banco/credencial_modelos.test.ts` (11 testes): a migração (o padrão com o desenho de antes e a readequação); o RLS (a secretaria, a presidência e a tesouraria leem; o ministro e o visitante, não; ninguém grava direto; nada se apaga); a regra conferida; a ordem (o primeiro que serve, rascunho não conta, reordenar); todas ou qualquer uma e a simulação; as outras condições; o exclusivo (só os da igreja, só depois de pago, quem registra o pagamento, a entrada do caixa, a igreja e o valor que não mudam depois); o readequado sempre com o modelo dele (e a lista e os dados da credencial com a categoria e o prazo); a validação pública continua (sem login) e mostra a readequação; as versões de cada modelo; e as funções antigas no padrão. Os testes antigos do modelo (`credencial_modelo.test.ts`) continuam passando sem mudança;
- testes de unidade: `testes/unidade/modeloCredencial.test.ts` ganhou o tamanho do cartão, o desenho da readequação (sem a frase proibida), a faixa nos quatro lados, os modelos prontos, o desenho de cada credencial e os dados novos;
- no total, 578 testes (banco e unidade), todos passando;
- ponta a ponta: `credencial-modelo.spec` (refeito: criar de um modelo pronto, o editor na tela inteira no computador, quem recebe com a igreja fictícia, a ordem, a credencial de um ministro no modelo novo e arquivar; no celular, o aviso do editor e "Pôr em uso"), `configuracoes.spec` (Validade e verso) e os da credencial, das igrejas, da diretoria e do menu, verdes no computador e no celular;
- o verificador do Supabase (`db advisors`) no comep-teste: só o aviso conhecido (`auth_leaked_password_protection`).

## Entrega 5.5.11 — Telas novas, parte 8: a impressão nova, os símbolos e a readequação na conferência (versão 5.5.0-teste.12)

O fim do lote das Credenciais (rodadas 8 a 12; as regras estão no `PROJETO.md`, seção 4.5). Migração `20261119200000_credencial_logotipos.sql`.

**O que entrou:**

- **A impressão nova** (Credenciais › Imprimir; rodadas 8 a 11, `imprimir-4` com os ajustes de `imprimir-2` e `imprimir-3`): só lado a lado, para dobrar; **4 por folha A4**, com **5 mm de espaço** entre as credenciais e **2 mm de sangria** (o fundo e o que encosta na borda passam do corte nos lados de fora; na dobra, não); as **marcas de corte fora da sangria** e a dobra marcada tracejada em cima e embaixo. Começa **sempre no alto**: as vagas que sobram saem em branco, sem a palavra "livre" e sem marcas. "Tem um pedaço de folha que sobrou?": **Não** (só folhas A4) ou **Sim** (cabem 1, 2 ou 3 no pedaço; 2 = meia folha, A5 deitada): as primeiras vão no pedaço e o resto em folhas inteiras. Ao lado, "Como imprimir" com as marcadas, o que vai no pedaço e nas folhas, o papel e o botão. A conta das folhas fica em `src/utilitarios/impressao.ts`.
- **A biblioteca de símbolos** (rodadas 10 e 11): desenhos **próprios em SVG** (`src/utilitarios/simbolos.ts`), nunca emojis: os 12 gerais da fé e os de cada tradição — pentecostal, quadrangular, neopentecostal, batista, reformada e presbiteriana, metodista e wesleyana, luterana, anglicana, adventista e congregacional (as denominações grandes de cada uma aparecem como exemplo). No editor, o trilho ganhou **Símbolos** (com a busca) e a marca d'água pode ser um símbolo da biblioteca, com a cor.
- **Credenciais › Símbolos**: a biblioteca e os **logotipos das denominações**. O logotipo oficial é de cada denominação: a secretaria **envia o arquivo que a denominação fornecer** (o sistema não copia logotipos da internet). No modelo, o item "logotipo da denominação" mostra, em cada credencial, o da denominação da igreja da pessoa (sem logotipo, o lugar fica vazio; no editor, tracejado).
- **As regras do modelo** (rodada 11): no editor, **Regras** mostra o que é **obrigatório** (não sai: nome, nº de registro, validade, QR Code, foto e o nome e o símbolo do COMEP), o que é **padrão** e o que é **opcional**; cada item mostra o papel dele em Camadas e na aba Item. O obrigatório não sai ("Tirar da credencial" desligado e o Delete recusado), a não ser que haja outro igual na frente ou no verso. No verso aparece "verso: área livre".
- **A readequação na conferência pelo QR** (rodada 12, opção 1): a página de validação mostra a credencial **cinza com a faixa de aviso** ("Em readequação · sem direito a voto · prazo até 28/04/2027"), "Credencial válida — ministro em readequação", a igreja "(sem registro)", a situação ("participa, mas não vota") e o prazo. A Minha credencial e a credencial aberta pela secretaria também mostram a situação de readequação.

**Decisões tomadas sem o desenho:**

- **O pedaço e as folhas se imprimem à parte** ("Imprimir o pedaço" e "Imprimir a folha"), porque vão em papéis diferentes na impressora; com só o pedaço ou só folhas, um botão só. O pedaço de 1 e o de 3 usam papel de tamanho personalizado (210 × 74,25 mm e 210 × 222,75 mm: um quarto e três quartos da A4).
- **Modelos de tamanhos diferentes** na mesma impressão: a folha leva quantos couberem pela altura (no máximo 4); o crachá em pé leva 3.
- **A sangria** estica o fundo do lado e o que encosta na borda (faixas, formas, imagem que cobre, a faixa de aviso), nunca os textos, o QR Code, a foto e os símbolos.
- **"+ Enviar símbolo"** (o desenho tinha) ficou de fora: um símbolo enviado seria uma imagem qualquer, e a imagem já entra pelo editor (Imagens › Enviar uma imagem); a biblioteca é só de desenhos próprios.
- **Os símbolos das tradições que o desenho não trazia** (neopentecostal, anglicana, adventista e congregacional) são desenhos novos e genéricos (cruz com o círculo, Bíblia aberta, trombeta, lâmpada acesa), nunca o logotipo de uma denominação.
- **No celular**, a impressão avisa que é feita no computador (rodada 7), mas continua mostrando como vai ficar; o editor só avisa.

**Verificação:**

- testes do banco: `testes/banco/credencial_logotipos.test.ts` (4 testes): sem logotipo, a credencial não traz nenhum; só a secretaria (ou a presidência) envia, e o arquivo precisa estar na pasta do modelo; a credencial de cada pessoa traz o logotipo da denominação da igreja dela; ninguém muda o logotipo direto na tabela;
- testes de unidade: `testes/unidade/impressao.test.ts` (5 testes: 4 por folha com o espaço, a sangria e as margens; sempre do alto; o pedaço; o papel do pedaço; o crachá em pé);
- no total, 587 testes (banco e unidade), todos passando;
- ponta a ponta: `credencial-impressao.spec` (novo: imprimir 2 num pedaço já cortado, com as medidas no papel — 9 mm entre os cortes, a dobra sem espaço, 85,6 mm, 16 marcas de corte, 4 da dobra e 4 sangrias — e, com 1 no pedaço, a outra na folha; e a credencial do ministro de uma igreja sem registro, cinza, com a faixa, conferida pelo QR sem login, com o prazo e sem a frase proibida) e `credencial-modelo.spec` (o símbolo da biblioteca no editor, o obrigatório que não sai, as regras e a página Credenciais › Símbolos);
- o verificador do Supabase (`db advisors`) no comep-teste: só o aviso conhecido (`auth_leaked_password_protection`).

## Entrega 5.5.12 — Telas novas, parte 9: o Financeiro nas 6 funções (versão 5.5.0-teste.13)

O lote do Financeiro (rodadas 9 a 11, aprovadas em 18/11/2026; as regras estão no `PROJETO.md`, seção 4.4). Migração `20261119220000_financeiro_telas.sql`.

**As telas (módulo Financeiro, no menu da coluna, cada função com as subfunções em sanfona):**

- **Contribuições** (opção 3, o painel e quem precisa de atenção): os três medidores (em dia de quem paga, recebido no exercício, em aberto), "Precisam de atenção" (o comprovante para conferir e quem está em atraso, com "Conferir" ou "Registrar pagamento recebido"), "Por igreja" (quantos estão em dia) e "Todos os ministros", com a busca. Subfunções: **Por igreja** (a tabela do exercício), **Cobranças do ano** (gerar as cobranças) e **Valores e planos** (quem escolheu a anuidade, os valores, a taxa de inscrição e os vencimentos).
- **Comprovantes** (opção 1, a lista): o pagamento informado, o comprovante ao lado, "Recusar" (com o motivo) e "Confirmar". Subfunção **Já conferidos**.
- **Caixa** (opção 2, o extrato): os lançamentos do mês por dia, com o saldo depois de cada linha, o saldo no começo e no fim do mês, o mês anterior e o seguinte; à direita, o saldo de hoje por conta e os botões "+ Lançar entrada", "− Lançar despesa" e "Transferência entre contas". Subfunções: **Contas e saldos** e **Transferências**.
- **Despesas a autorizar** (opção 1, os cartões): a categoria, "Esperando você" (ou "Esperando o presidente"), o valor, quem lançou, o comprovante, "Recusar" e "Autorizar"; embaixo, as autorizadas no mês. Subfunções: **Autorizadas** e **Recusadas**.
- **Orçamento** (opção 2, os cartões por categoria): a situação (ainda não preparado, rascunho, na assembleia ou aprovado), "Plano anual de trabalho" e "Mandar para a assembleia"; os cartões de receitas e de despesas, com a barra do ano de referência e o previsto; o resultado previsto. Subfunção **Plano anual de trabalho**.
- **Prestação de contas** (opção 1, as etapas e os números): as quatro etapas do balanço, o passo de quem está vendo, os quatro números (saldo inicial, receitas, despesas, saldo final) e as categorias; as planilhas. Subfunções: **Mês a mês** e **Balanço e parecer** (o documento para imprimir).
- Em cima de cada função, no computador, os três números do Financeiro: o saldo de hoje, o recebido no exercício e o que está em aberto.

**O que entrou no banco:**

- `numeros_do_financeiro()` (os números do alto, numa chamada só) e `caixa_no_periodo(início, fim)` (o saldo de todas as contas no começo e no fim do período e as contas abertas nele, com a mesma regra dos saldos);
- a vista `vw_lancamentos` (security_invoker): o lançamento com a conta, a categoria e os nomes de quem lançou e de quem autorizou;
- o orçamento vai para a assembleia: `mandar_orcamento` (com a AGO ou AGE, se já marcada), `voltar_orcamento` e a regra de que a aprovação só vem depois de mandado (o orçamento já aprovado antes conta como mandado); `salvar_orcamento` com o plano `null` mantém o texto;
- o plano anual de trabalho em atividades (`plano_atividades`: o mês dentro do exercício, o que é, quem cuida, a categoria e quanto custa), com `salvar_atividade_plano` e `arquivar_atividade_plano` (nada se apaga). O plano só muda com o orçamento em rascunho.

**Decisões tomadas sem o desenho:**

- **O Financeiro abre no que espera alguém**, como antes: nos comprovantes para conferir (tesouraria e presidência) e na prestação de contas (Conselho Fiscal).
- **"Lembrar todos" ficou de fora**: ainda não existe a tabela das notificações (é o módulo seguinte da ordem combinada).
- **"Todos os ministros", embaixo do painel**: o painel aprovado só mostra quem precisa de atenção, e a tesouraria precisa achar qualquer um (por exemplo, para registrar um pagamento adiantado).
- **No extrato, a transferência é uma linha só** ("Conta → Dinheiro", sem mudar o saldo total), e a abertura de uma conta no mês aparece como "Saldo de abertura".
- **O orçamento compara** o próximo exercício com o atual (até agora); o atual e os passados, com eles mesmos (previsto × realizado). A tela abre no atual enquanto o orçamento dele não foi aprovado; depois, no próximo.
- **A ordem das etapas segue o estatuto** (a diretoria analisa antes do parecer do Conselho Fiscal), como o sistema já fazia; o desenho trazia as duas trocadas.
- **Os valores, a taxa de inscrição, os vencimentos, as contas e as categorias** aparecem também no Financeiro (Valores e planos; Contas e saldos), sem sair de Configurações (o mesmo componente, em `ConfigFinanceiro.tsx`).

**Verificação:**

- testes do banco: `testes/banco/financeiro_telas.test.ts` (10 testes): os números (e o ministro não vê); o saldo no começo e no fim do mês, com a conta aberta no meio, a transferência e a despesa esperando; os nomes na vista e o ministro sem linhas; o plano que não se apaga ao salvar o previsto; mandado não muda e volta para o rascunho; a assembleia escolhida; a aprovação só depois de mandado; as atividades (dentro do exercício, sem transferência, só a tesouraria e a presidência, arquivar). O `prestacao.test.ts` ganhou a regra do "mandar" antes de aprovar;
- no total, 597 testes (banco e unidade), todos passando;
- ponta a ponta: `financeiro.spec`, `caixa.spec`, `prestacao.spec` (refeito: as etapas, o mês a mês, o balanço para imprimir, o orçamento por categoria, o plano anual, mandar e voltar) e `menu-modulo.spec`, verdes no computador e no celular;
- o verificador do Supabase (`db advisors`) no comep-teste: só o aviso conhecido (`auth_leaked_password_protection`).

## Entrega 5.5.13 — Telas novas, parte 10: o Conselho Fiscal mês a mês (versão 5.5.0-teste.14)

O fim do lote do Financeiro e do Conselho Fiscal (rodadas 13 e 14, aprovadas em 18/11/2026; as regras estão no `PROJETO.md`, seção 4.10). Migrações `20261120100000_conselho_fiscal_meses.sql` e `20261120200000_conselho_fiscal_impressao.sql` (a correção abaixo).

**As telas (módulo Conselho Fiscal, no menu da coluna: Contas dos meses, Esclarecimentos, Parecer do ano e Documentos):**

- **Contas dos meses** (rodada 13, opção 3, como tela inicial; `fiscal-2`): o exercício em números (meses aprovados, com ressalva, para analisar e o saldo), os 12 meses num quadro colorido (aprovado, com ressalva, para analisar, esperando a tesouraria, mês aberto), "Aprovar os meses sem movimento" e o cartão do parecer do ano com os membros.
- **A página do mês** (rodada 13, opção 2 melhorada; `fiscal-2`): os saldos (no início, entrou, saiu, no fim), cada lançamento com o comprovante, a dúvida marcada em destaque, o comprovante aberto ao lado (a imagem, ou o PDF) com "Perguntar à tesouraria", e "Dar o parecer de outubro": aprovar, aprovar com ressalva ou pedir esclarecimento. Aprovado, mostra quem assinou e "Assinar também"; o mês anterior e o seguinte.
- **Esclarecimentos**: as perguntas esperando a tesouraria e as respondidas; a tesouraria (ou a presidência) responde ali, com o comprovante que faltava.
- **Parecer do ano** (Art. 14): os 12 meses, o balanço e o parecer. O formulário só aparece com os 12 meses aprovados, com o texto montado a partir dos meses e das ressalvas; "Devolver à tesouraria para correção"; os membros assinam.
- **Documentos**: os pareceres dos meses e o parecer do ano, para imprimir ou salvar em PDF.
- No Financeiro: a **Prestação de contas** leva o Conselho ao parecer do ano (o formulário saiu de lá), e o **Mês a mês** ganhou a coluna do Conselho Fiscal. No Início, "Precisa de você" mostra os meses para analisar (Conselho) e as perguntas para responder (tesouraria e presidência), e o menu mostra os mesmos números.

**O que entrou no banco:**

- `conselho_meses`: a aprovação de cada mês com a **fotografia dos números** (entradas, saídas, quantos lançamentos e os saldos). Se os números do mês mudarem depois (um lançamento novo, cancelado ou autorizado com a data dele), a aprovação **deixa de valer** ("mudou depois da aprovação") e o mês volta para a análise; aprovado de novo, a antiga fica arquivada;
- `esclarecimentos`: a pergunta (sobre o mês ou um lançamento dele), a resposta, quem e quando, e o arquivo da resposta, que vai também para o lançamento se ele estava sem comprovante (e o exercício não está fechado);
- `conselho_assinaturas`: quem assinou cada mês e o parecer do ano (o do ano vale a partir do parecer em vigor);
- as funções `meses_do_conselho`, `decidir_mes`, `assinar_mes`, `aprovar_meses_sem_movimento`, `pedir_esclarecimento`, `responder_esclarecimento`, `assinar_parecer` e `membros_conselho_fiscal`;
- `parecer_balanco` agora exige os 12 meses do exercício aprovados (e quem dá o parecer assina).

**Decisões tomadas sem o desenho:**

- **O ano do Conselho é o exercício** (abril a março), não o ano civil do desenho: o balanço e o parecer são por exercício.
- **"Não aprovar" virou "Pedir esclarecimento"** (o desenho dizia "não aprovar — pedir explicação à tesouraria"): o mês fica esperando a tesouraria e não se aprova enquanto houver pergunta sem resposta.
- **Uma pessoa do Conselho decide o mês**, e os outros membros assinam junto ("Assinar também"); a página mostra quem falta. Quem tem perfil da diretoria não decide (como no parecer do balanço; o banco já não deixa a mesma pessoa ter os dois perfis).
- **A aprovação não trava a tesouraria**: o lançamento atrasado entra normalmente, e o mês volta para a análise do Conselho (em vez de bloquear o caixa).
- **Os meses sem movimento** (por exemplo, antes de o sistema começar) se aprovam de uma vez, com a marca "sem movimento".
- **A marca de conferido (✓)** aparece nos lançamentos do mês aprovado; antes disso, a linha mostra o "?" da pergunta ou "respondido".
- **A tesouraria e a presidência abrem o módulo** (só leitura e as respostas): é lá que elas respondem.

**Defeito achado no ponta a ponta e corrigido:** a fotografia do mês aprovado guardava só as somas e a quantidade de lançamentos. A rodada do computador aprovou o mês e cancelou a sua entrada de R$ 1,00; a do celular lançou outra de R$ 1,00, e o mês apareceu aprovado (as somas e a quantidade voltaram a bater). A migração `20261120200000_conselho_fiscal_impressao.sql` guarda também a impressão digital (md5) de quais lançamentos contam no mês: qualquer troca faz a aprovação deixar de valer. O teste do banco "cancelar e lançar outro do mesmo valor" cobre o caso.

**Verificação:**

- testes do banco: `testes/banco/conselho_fiscal.test.ts` (8 testes): os 12 meses com os números e os saldos; quem decide (só o Conselho, mês terminado, ressalva com texto); a fotografia, a assinatura do outro membro e não aprovar duas vezes; o mês que mudou volta para a análise e a aprovação antiga fica arquivada; a pergunta, a resposta só da tesouraria, o arquivo que vai para o lançamento e o mês aprovado que não aceita pergunta; os meses sem movimento e o parecer do ano só com os 12 meses, com as assinaturas; os membros. O `prestacao.test.ts` aprova os meses antes do parecer;
- ponta a ponta: `conselho-fiscal.spec` (novo: o Conselho aprova o mês anterior, pede esclarecimento sobre um lançamento do outro, a tesouraria responde, o Conselho aprova (o arquivo da resposta é conferido nos testes do banco); o mês a mês mostra o parecer; o ministro não abre; o parecer e os documentos do exercício da semente) e o `prestacao.spec` (o parecer dado no módulo Conselho Fiscal, depois de aprovar os meses sem movimento).

## Entrega 5.5.14 — Telas novas, parte 11: as notificações (versão 5.5.0-teste.15)

O módulo das Notificações (rodada 15, a proposta "notificacoes", aprovada em 18/11/2026; o sino e o menu do celular da rodada 4). As regras estão no `PROJETO.md`, seção 4.8. Migração `20261120230000_notificacoes.sql`.

**O que entrou no banco:**

- `notificacoes`: para quem, o assunto (assembleias, votações, mural, contribuição, documentos, pedido e recado), o título, o texto, o link dentro do sistema, a chave que não repete, se é urgente, quando aconteceu, **quando foi lida (por pessoa)** e o envio ao celular. Cada um lê só as suas; ninguém grava direto; nada se apaga.
- `notificacao_preferencias` (a resposta do primeiro acesso, o que não chega no celular e o silêncio à noite) e `inscricoes_push` (os aparelhos; o mesmo aparelho com outra pessoa passa para ela, como no computador da sede).
- **Os avisos que o sino já mostrava passam a nascer quando as coisas acontecem** (gatilhos): a assembleia ou a reunião convocada (todos os associados), a votação ou enquete aberta (quem pode votar), o pedido de AGE (quem pode assinar, menos quem abriu), o aviso novo no mural (quem é do COMEP, menos quem publicou), a pendência no pedido de associação, o comprovante conferido (confirmado ou não) e o item ou o documento da igreja devolvido. O que já estava aberto no dia da migração entrou no sino.
- **Os avisos com data** (`gerar_avisos_do_dia`, uma vez por dia, na primeira leitura ou na rodada do envio): os documentos da igreja 60 e 30 dias antes de vencer e a igreja suspensa (urgente), para o pastor presidente. Desde 28/11/2026 (a seção "Desempenho para o 03/12", no fim), o sino só tenta gerar quando o dia ainda não foi gerado, e sem esperar: se outra conexão está gerando, ele devolve o que já existe, e os avisos do dia aparecem na próxima busca. A rodada do envio continua esperando a trava.
- `mandar_recado` ("Mandar pelo aplicativo": secretaria, tesouraria e presidência), `lembrar_contribuicoes_em_atraso` (tesouraria e presidência; uma vez por dia para cada pessoa), `situacao_dos_avisos` e, só para a chave secreta do envio, `push_pendentes` e `push_resultado` (404 e 410 arquivam o aparelho).

**As telas:**

- **O sino** lê a tabela: o lido vale em todos os aparelhos; o recado mostra quem mandou; o sino se atualiza a cada 5 minutos e ao voltar para a aba.
- **"Receber os avisos no celular?"** no topo do Início (rodada 15, a tela "Ativar"): "Sim, ativar" pede a permissão do navegador e inscreve o aparelho; "Agora não" guarda a resposta. Ao lado, "Como chega", com dois exemplos.
- **Meu perfil › Avisos** (a tela "O que chega"): neste aparelho (ativar ou parar), o que chega no celular (interruptores) e o silêncio à noite, e os aparelhos que recebem.
- **"Falar pelo WhatsApp"** no alto da ficha do ministro (a tela "WhatsApp da secretaria"): a mensagem pronta (o lembrete da contribuição, a próxima assembleia, o que falta na credencial ou livre), que se pode ajustar, "Abrir no WhatsApp" (o WhatsApp de quem clica, com o texto) e "Mandar pelo aplicativo".
- **"Lembrar todos"** em Financeiro › Contribuições › Precisam de atenção (a rodada 11; tinha ficado de fora na parte 9).
- **Administração › Avisos e notificações**: quantos ativaram, os aparelhos, os avisos dos últimos 7 dias, o último envio e o que o sistema avisa sozinho.

**O envio pronto para ligar:** `supabase/functions/enviar-avisos` (Deno, `web-push`), `public/avisos-sw.js` (mostra a notificação e abre o sistema no lugar certo, entra no service worker pelo `importScripts`) e a chave pública em `VITE_VAPID_PUBLICA` (variáveis do GitHub `VAPID_PUBLICA` e `TESTE_VAPID_PUBLICA`). O roteiro do que o usuário cria está em `docs/avisos-no-celular.md`.

**Decisões tomadas sem o desenho:**

- **O pedido de ativar é um cartão no topo do Início**, não uma página que trava a entrada: quem prefere decidir depois usa o sistema normalmente.
- **"Demandas que eu apoio" e "Contratos para assinar"**, do desenho, ficam de fora da lista do que chega até esses módulos existirem (o sistema não promete o que ainda não faz). "Documentos da igreja" só aparece para o pastor presidente.
- **O recado da secretaria e o pedido de associação chegam sempre** (não se desligam).
- **"Lembrar todos"** vai só para quem está em atraso e ainda não mandou o comprovante, e não repete no mesmo dia.
- **Aviso lido no sino não vai ao celular**, nem o que tem mais de 3 dias.
- **"Ver todos os avisos"**, do desenho do sino, continua "Ver o mural de avisos": o sino mostra os 30 mais novos.

**Verificação (21/11/2026):**

- `npm test`: 620 de 620 (o `testes/banco/notificacoes.test.ts` tem 15: os gatilhos de cada assunto, a chave que não repete, o lido por pessoa, as preferências, o aparelho que muda de dono, o recado e quem pode mandar, o "Lembrar todos" uma vez por dia, os avisos com data, o envio que respeita o silêncio e o que foi desligado, e o 404/410 que arquiva o aparelho); tsc, oxlint e build sem aviso.
- Migração aplicada no `comep-teste` em 21/11, com o GitHub parado; `supabase db advisors`: só o aviso conhecido `auth_leaked_password_protection`.
- Ponta a ponta no computador e no celular (9 arquivos: `notificacoes`, `mural`, `moldura`, `financeiro`, `portal`, `portal-ministro`, `cadastros`, `menu-modulo` e `configuracoes`): 73 passaram e 2 ficaram de fora de propósito (o teste só do celular no computador e o contrário).
- O teste do lido espera o banco gravar antes de recarregar a página; o das preferências começa com o mural ligado, para limpar a sobra de uma rodada cortada no meio.
- Telas conferidas com fotos no computador e no celular: o cartão do Início, Meu perfil › Avisos, o sino com o recado, a ficha com o WhatsApp, Administração › Avisos e notificações e o "Lembrar todos".

## Entrega 5.5.15 — Telas novas, parte 12: a blindagem do Financeiro (versão 5.5.0-teste.16)

Pedido do usuário em 20/11/2026: ele homologou o Conselho Fiscal, mas só aprova o Financeiro **blindado**, isto é, integrado com todos os módulos: toda entrada e toda saída de qualquer módulo chega sozinha ao caixa. As regras estão no `PROJETO.md`, seção 4.4. Migração `20261121090000_financeiro_blindagem.sql`.

**O mapa de todo o dinheiro** (os fluxos do código que recebem ou pagam valor):

| Módulo | O que gera | Como entra no caixa (antes → agora) | O que foi corrigido |
| --- | --- | --- | --- |
| Contribuições (mensalidade e anuidade) | o pagamento confirmado (o comprovante conferido ou o registrado pela tesouraria) | sozinho, pelo gatilho `contribuicao_no_caixa`, ligado à cobrança (`cobranca_id`); dinheiro → caixa, o resto → banco | o lançamento não se cancelava pelo caixa: agora cancelar devolve a cobrança para "em aberto"; a cobrança paga sem o lançamento é recusada; o "recebido" do painel é lido do caixa |
| Taxa de inscrição de associado | a cobrança do tipo inscrição | o mesmo caminho das contribuições | o mesmo |
| Inscrição num evento do COMEP | o pagamento registrado pela tesouraria | sozinho, ligado à inscrição (`lancamento_id`) e ao evento (`evento_id`) | cancelar a inscrição paga estorna o lançamento (antes era proibido: "a devolução é com a tesouraria"); pago ↔ lançamento vira regra da tabela |
| Despesa de um evento | — | antes: lançada no Caixa e depois ligada ao evento | agora lançada pelo próprio evento (`lancar_no_evento`), ligada a ele e ao orçamento aprovado, para a autorização do presidente, como as outras |
| Receita avulsa de um evento (patrocínio, oferta) | — | antes: lançada no Caixa e depois ligada | agora lançada pelo próprio evento |
| Modelo exclusivo da credencial | o pagamento da igreja | antes: a data de pago, com a entrada do caixa **opcional** (a brecha) | agora "Receber o pagamento" cria a entrada (categoria do sistema "Modelos exclusivos da credencial"); ligar, só uma entrada avulsa sem outra origem; desfazer = estorno; pago sem a entrada é recusado; os que estavam pagos sem a entrada ganharam a entrada na migração |
| Patrimônio: a compra | o bem comprado | a tesouraria lança a saída no Caixa (com a autorização do presidente) e liga ao bem (`ligar_compra_patrimonio`) | cancelar a saída desliga o bem; o extrato mostra "Compra do patrimônio" |
| Patrimônio: avaria e falta na devolução | a baixa da quantidade | não há cobrança de avaria no sistema hoje (só a baixa registrada) | nada a corrigir; se a diretoria decidir cobrar, a cobrança entra pela função única |
| Transferência entre contas | — | as duas pernas, ligadas (`transferencia_id`) | passam pela função única; cancelar uma cancela as duas (já era assim) |
| Lançamento avulso (Caixa) | ofertas, doações, despesas do dia a dia | `lancar` | passa pela função única; o extrato mostra "Lançado no Caixa" |
| Orçamento e plano anual | a previsão | não move dinheiro | — |
| Cursos e eventos das igrejas | — | **não passam pelo caixa do COMEP** (o dinheiro é da igreja; o COMEP só divulga) | regra escrita no `PROJETO.md` |

**As travas no banco:**

- `interno.registrar_lancamento` é a única porta do livro-caixa. O gatilho `exigir_funcao_de_lancamento` recusa qualquer outra gravação em `lancamentos`, até a do dono do banco ou de outra função. A API continua só lendo (RLS).
- `proteger_lancamento`: o lançamento gravado não muda (o valor, a conta, a data, o tipo, a categoria, a descrição e a origem), e o cancelado ou recusado não volta. Nada se apaga.
- Item pago tem sempre o lançamento valendo:
  - as restrições `credencial_modelos_pago_tem_lancamento` e `evento_inscricoes_pago_tem_lancamento`;
  - o gatilho de restrição `conferir_pago_tem_lancamento` (no fim da transação), nas cobranças, nas inscrições e nos modelos exclusivos: o lançamento ligado precisa estar efetivado e com o mesmo valor.
- `lancamento_cancelado_devolve_origem`: o lançamento cancelado devolve a contribuição para "em aberto" (o comprovante confirmado vira cancelado, com o motivo), o modelo exclusivo para "falta o pagamento" e desliga a compra do bem (a inscrição já voltava).
- A origem de cada lançamento: `interno.origem_do_lancamento` e as colunas `origem`, `origem_texto` e `origem_link` em `vw_lancamentos`.

**As telas:**

- **Caixa › extrato:** cada linha mostra "De onde veio", com o link para a origem (a contribuição de quem, a inscrição nº tal do evento tal, o evento, o modelo exclusivo de qual igreja, a compra do patrimônio), e o filtro "De onde veio". O lançamento automático também se cancela (com o motivo), e a tela diz o que volta para "a pagar".
- **O evento** (Finanças do evento): "Lançar uma despesa ou uma receita do evento" (a categoria, a conta, a data, o valor e a descrição). A despesa só com o orçamento aprovado e vai para o presidente. Na inscrição paga, "Estornar o pagamento e cancelar", com o motivo (tesouraria e presidência).
- **O modelo exclusivo** (Credenciais › Quem recebe): "Receber o pagamento" (a data e a forma) cria a entrada no caixa; "A tesouraria já lançou a entrada no Caixa? Ligue aqui"; "Desfazer o pagamento" pede o motivo e cancela a entrada.
- **O mês do Conselho Fiscal** mostra a origem em cada lançamento.

**Decisões tomadas sem o desenho:**

- O ligar um lançamento do caixa ao evento continua (para o que já foi lançado antes), além do lançar pelo evento.
- A conta da entrada automática segue a forma, como já era: dinheiro → "Caixa (dinheiro)"; PIX, depósito e o resto → a conta bancária.
- O modelo exclusivo pago antes da blindagem, sem a entrada, ganhou a entrada na conta bancária, na data do pagamento (ou no início da conta, se o pagamento for anterior), com "(pago antes da blindagem do caixa)" na descrição.
- Ninguém "desfaz" um pagamento apagando a data: desfazer é sempre cancelar o lançamento (o estorno fica no extrato, com o motivo).

**Verificação (21/11/2026):**

- `npm test`: 630 de 630. O `testes/banco/financeiro_blindagem.test.ts` tem 10 testes:
  - ninguém grava direto no livro-caixa, nem o dono do banco;
  - a contribuição entra ligada à cobrança, e cancelar o lançamento devolve a cobrança para "em aberto";
  - a cobrança, a inscrição e o modelo exclusivo pagos sem o lançamento são recusados;
  - o "recebido" é lido do caixa;
  - o estorno da inscrição paga;
  - o evento lança a receita e a despesa, esta só com o orçamento aprovado;
  - desfazer o pagamento do modelo exclusivo estorna;
  - a transferência são duas pernas ligadas;
  - no fim, tudo concilia: a soma do que está pago bate com a soma dos lançamentos ligados, em cada origem.
- O `caixa.test.ts`, o `eventos.test.ts`, o `patrimonio.test.ts` e o `credencial_modelos.test.ts` passaram a usar a função única.
- tsc, oxlint e build sem aviso.
- A migração foi aplicada no `comep-teste` em 21/11, com o GitHub parado. O `supabase db advisors` mostra só o aviso conhecido `auth_leaked_password_protection`. A semente `testes/dados/semente-blindagem-teste.sql` também foi aplicada.
- Ponta a ponta no computador e no celular, em 8 arquivos (`financeiro-blindagem`, `caixa`, `financeiro`, `conselho-fiscal`, `prestacao`, `eventos`, `credencial-modelo` e `patrimonio`): 38 de 38, mais os 5 do preparo.
- O teste novo e o `financeiro.spec` limpam as sobras de rodadas cortadas antes de começar: estornam a inscrição paga, cancelam a despesa e arquivam o contribuinte. O teste novo também espera as inscrições carregarem antes de contar. Uma primeira versão contava cedo demais e deixava o pagamento no caixa; a limpeza do começo estornou essas sobras.
- As telas foram conferidas com fotos no computador e no celular: o extrato com a origem e o filtro, o evento com o "Lançar" e o mês do Conselho Fiscal. No celular, o formulário do evento passou a ter um campo por linha, porque o "Despesa do evento" ficava cortado.

## Entrega 5.5.16 — Telas novas, parte 13: a segurança e a privacidade (versão 5.5.0-teste.17)

As rodadas 19 (o termo e "meus dados"), 20 e 22 (a segurança). As regras estão no `PROJETO.md`, seção 4.9. Migrações `20261121120000_termo_privacidade.sql` e `20261121150000_quem_mexeu_rapido.sql`.

**O que entrou no banco:**

- `termos_uso`: a versão, o resumo em 9 pontos, o termo em 10 partes, o que mudou, se é minuta, a data em que passa a valer e a publicação. Só um rascunho por vez; **a versão publicada não muda nem se apaga** (gatilho). A versão 1 (minuta) entrou na migração.
- `termo_aceites`: quem aceitou qual versão, quando e em que aparelho, com o dado sensível sempre marcado. O aceite não muda nem se apaga.
- `privacidade_escolhas` (receber avisos pelo WhatsApp e aparecer na lista de aniversariantes) e `pedidos_titular` (o pedido de exclusão e a resposta da secretaria).
- As funções: `meu_termo` (o termo que vale e se precisa aceitar), `aceitar_termo`, `salvar_privacidade`, `minha_privacidade` (com quem mexeu nos dados, da auditoria, nos últimos 90 dias), `meus_dados` (o arquivo para baixar), `pedir_exclusao`, `versoes_do_termo`, `salvar_rascunho_termo`, `publicar_termo` (a versão nova precisa dizer o que mudou), `responder_pedido_titular`, `lembrar_termo` (pelo sino da parte 11, uma vez por dia) e `privacidade_de` (a ficha do ministro sabe se ele quer o WhatsApp).
- O índice `auditoria_pessoa` (a pessoa de cada registro da auditoria): "quem mexeu nos seus dados" lia a auditoria inteira, que no teste já passa de 76 mil linhas (3 s com o banco folgado; no ponta a ponta, passou do limite de 8 s e a tela mostrou o erro). Com o índice e a busca em duas partes, leva 43 ms.

**As telas:**

- **O termo na tela inteira**, logo depois de entrar (rodada 19, a tela "termo"): o resumo em 9 pontos, o dado sensível destacado, o opcional à parte, "Ler o termo completo ›", "Aceitar e continuar" e "Agora não".
- **O termo completo** (`/termo-de-uso`): as 10 partes com o índice, "Minuta" no alto e "Baixar em PDF" (pela impressão do navegador).
- **Meu perfil › Privacidade** (a tela "meus-dados"): o termo aceito (versão, data, hora e aparelho), baixar os meus dados, pedir correção ou exclusão, quem mexeu nos dados e as escolhas.
- **Meu perfil › Segurança** (rodadas 20 e 22): a chave de acesso ("Ainda não ligada"), este aparelho (os 30 dias, com a data), "Sair de todos os outros aparelhos", a senha e as regras; "Como funciona a digital" (no celular e no computador). O endereço antigo `/meu-perfil/senha` continua valendo.
- **Administração › Termo de uso de dados:** as versões, quem aceitou a versão em foco, "Mandar lembrete aos N" (quem ainda não aceitou), "Escrever nova versão" (o rascunho e publicar) e os pedidos de exclusão.
- **A ficha do ministro:** quem escolheu não receber avisos pelo WhatsApp não tem o botão "Abrir no WhatsApp" (só "Mandar pelo aplicativo"). *Desde 07/12/2026 (PROJETO.md, 11.8):* o botão só aparece para quem ligou os avisos; sem escolha, ou enquanto a escolha não chega, fica fechado.
- **A sessão de 30 dias:** depois de 30 dias da entrada em cada aparelho, o sistema sai e a tela de entrar explica.

**O que ficou de fora e por quê:**

- **A chave de acesso (passkey), a confirmação pela digital para assinar e o aplicativo autenticador:** o Supabase do teste está com as chaves desligadas (`passkeys_enabled: false`) e o autenticador também. Ligar é mudar a configuração do projeto no painel do Supabase, o que este trabalho não faz. Quando o usuário ligar (Authentication › Passkeys, com o nome "COMEP", o domínio `ieadespa.github.io` e os endereços `https://ieadespa.github.io`, `http://localhost:4173` e `http://localhost:5173`), entram: o cadastro da chave, a entrada com a digital, a obrigação para quem tem perfil e para o pastor presidente, as chaves listadas e removíveis em Segurança e a confirmação para assinar.
- **A entrada pelo CPF** (do desenho): continua o e-mail, como decidido em 11/11/2026. Achar o e-mail pelo CPF antes de entrar exporia o e-mail de qualquer pessoa.
- **A lista de aniversariantes** ainda não existe no sistema: a escolha fica guardada para ela.

**Decisões tomadas sem o desenho:**

- O termo aparece para quem tem perfil de acesso. O candidato consente no pedido de associação.
- "Agora não" vale para a aba aberta: no próximo acesso, o termo aparece de novo.
- "Quem mexeu nos seus dados" mostra quem mudou (a auditoria registra as mudanças, não as leituras).
- O lembrete do termo vai pelo sino (o recado da secretaria), uma vez por dia.
- O arquivo "meus dados" é JSON (abre em qualquer editor de texto).
- Os 30 dias contam da entrada (a data que vem na sessão), e não da última vez que a pessoa usou.

**Verificação (21/11/2026):**

- `npm test`: 637 de 637. O `testes/banco/termo_privacidade.test.ts` tem 7 testes:
  - a versão 1 (minuta) vale desde a migração, com o resumo em 9 pontos e o termo em 10 partes;
  - o aceite pede o dado sensível, guarda a versão, a data, a hora e o aparelho, e não se repete nem muda;
  - a versão publicada não muda nem se apaga, e ninguém grava direto;
  - a versão nova (o rascunho e publicar com o que mudou) pede o aceite de todos de novo;
  - os meus dados, o pedido de exclusão (a secretaria responde) e quem mexeu nos dados;
  - o que a própria pessoa fez não aparece em "quem mexeu", e a busca vai pelo índice da pessoa;
  - o lembrete pelo sino vai para quem falta, uma vez por dia.
- tsc e oxlint sem aviso. O build passa, só com o aviso do tamanho do pacote, que já existia antes desta entrega.
- As duas migrações foram aplicadas no `comep-teste` em 21/11, com o GitHub parado. O `supabase db advisors` mostra só o aviso conhecido `auth_leaked_password_protection`. "Quem mexeu nos seus dados" caiu de 3 s para 43 ms.
- Ponta a ponta local no computador e no celular, todos os arquivos: 181 passaram e 3 foram pulados de propósito (valem só no computador ou só no celular).
  - Um falhou, o `site.spec` no celular: as chamadas públicas ao Supabase da página inicial ficaram sem resposta por 60 s (a rede, não o código). Rodado de novo, o `site.spec` passou, 17 de 17.
  - Depois do último ajuste de texto em Privacidade, o `termo.spec` rodou de novo: 9 de 9.
  - Os testes que criam dados limpam as sobras de rodadas cortadas antes de começar: o `termo.spec` arquiva os "Associado Termo E2E" que sobraram.
- As telas foram conferidas com fotos no computador e no celular: o termo na tela inteira, o termo completo, Meu perfil › Privacidade e Segurança, "Como funciona a digital" e Administração › Termo de uso de dados.
- Defeitos achados e corrigidos no caminho:
  - o sistema aparecia por um instante antes do termo, enquanto a conta carregava: o portão agora mostra "Carregando…";
  - "quem mexeu nos seus dados" passava do limite de tempo do banco: o índice novo resolveu;
  - o aparelho aparecia todo em minúscula ("chrome"): agora só o tipo ("pelo computador · Chrome").

## Entrega 5.5.17 — Telas novas, parte 14: as assembleias ao vivo (versão 5.5.0-teste.18)

A rodada 15 (asm-presenca opção 3; asm-conducao: o painel da opção 1, o roteiro da opção 3 e o telão da opção 2; asm-fechamento opção 3), a regra da rodada 30 (o RESUMO e o OFICIAL do edital e da ata) e a rodada 18 (o menu recolhido, opção 1). As regras estão no `PROJETO.md`, seção 4.6. Migração `20261121180000_assembleias_telas.sql`.

**O que entrou no banco:**

- **A portaria:** `encontro_portarias` guarda o segredo de cada encontro, e ninguém lê a tabela (RLS sem política). O código de 6 letras sai do segredo e do minuto (HMAC), sem as letras que se confundem. `portaria_do_encontro` (só a secretaria e a presidência) dá o código e quem chegou por último. `marcar_minha_presenca` (só o associado ativo, com a presença aberta) aceita o código do minuto e o do minuto anterior. A presença guarda o jeito: `portaria_qr` ou `portaria_codigo`, além da credencial lida e do nome.
- **O roteiro:** `encontros.roteiro_abertura` (padrão: Introdução, Oração e Oportunidade) e `roteiro_atual` (o item de agora, que vai para o telão); `encontro_pauta.origem` (`edital` ou `periodo`). As funções `incluir_na_pauta` (a pauta que chegou no período: só vai a votação na AGO), `salvar_abertura_do_roteiro` e `avancar_roteiro`.
- **Os convidados:** `encontro_convidados` (nome e "quem é"), com `registrar_convidado` e `arquivar_convidado`. Não votam e não contam no quórum.
- **As resoluções:** `resolucoes`, com número por ano (01/2026, 02/2026…), o item da pauta (opcional) e a anulação com motivo (o número não volta). `protocolar_resolucao` só no dia e só pela diretoria; `anular_resolucao`. Depois da primeira assinatura da ata, nada disso muda. O ministro lê as resoluções só depois da ata assinada.

**As telas:**

- **Presença** (`/assembleias/presenca/:id`): o quórum, "Quem chegou" com o jeito de cada um (QR da portaria, código digitado, credencial lida, pelo nome) e se vota, "Marcar pelo nome", "Três jeitos de marcar" e "Abrir a tela da portaria". **A tela da portaria** (`/assembleias/presenca/:id/portaria`) mostra o QR Code e o código grande, que mudam a cada minuto, e "Chegaram agora".
- **No celular do ministro**, na página do encontro (com a presença aberta): "Marcar a minha presença", com o leitor do QR (quando o navegador tem) e o campo do código. O QR da portaria abre a página do encontro com o código no endereço: a presença é marcada sozinha e o código sai do endereço. Quem está em atraso marca a presença e é avisado de que não vota.
- **Condução** (`/assembleias/conducao/:id`): o roteiro (a abertura, as pautas do edital, as do período e o encerramento), com "Começar o roteiro", "Próximo item" e "Ir para"; "+ Pauta que chegou no período"; o item de agora com a votação pelo celular ou contada à mão; o quórum e "Instalar a assembleia"; os convidados.
- **O telão** (`/assembleias/telao/:id`): fora da moldura, para a TV da sede, com o quórum, o item de agora e a votação (a parcial só no voto aberto). Segue o tema claro ou escuro, **sem fundo preto**.
- **Fechamento e ata** (`/assembleias/fechamento/:id`): os números (presentes, faltas, votações e resoluções), as resoluções (protocolar e anular), o resumo da ata (gerar, salvar e assinar, que antes ficava na condução), a ata oficial em PDF depois das duas assinaturas, as faltas para conferir e **o texto da ata oficial para o Word**, com "Copiar o texto". Encerrada a lista, o título vira "A assembleia encerrada".
- **O edital:** "Copiar o edital para o Word" na página do encontro (o oficial também é feito no Word).
- **O menu recolhido** (rodada 18, opção 1; só no computador, dentro dos módulos): "Recolher o menu" deixa só os ícones, com o nome ao passar o mouse; a escolha fica guardada para a pessoa, naquele navegador.
- Os endereços antigos (`/assembleias/:id/presenca` e `/assembleias/:id/conducao`) levam aos novos.

**Também nesta entrega:**

- **Os avisos no celular:** o `docs/avisos-no-celular.md` diz o que está ligado no comep-teste (desde 21/11). O script novo `scripts/ligar-avisos.mjs` liga o envio num projeto sem mostrar nenhum segredo: gera as chaves, grava os Secrets e o Vault, agenda o Cron e mostra só a chave pública. O `docs/lancamento.md` manda rodá-lo na produção no dia do lançamento.
- **A conta de teste de quem preside uma igreja** (`e2e.presidente.igreja`), criada em 22/11 pelos caminhos do próprio sistema, com a igreja fictícia regular e os documentos conferidos. A senha está só no `.env.e2e.local` e no Secret `E2E_SENHA_PRESIDENTE_IGREJA`, que a verificação do GitHub já recebe. O `presidente-igreja.spec` confere o perfil e a Minha igreja, sem mudar nada no banco.
- **O `AGENTS.md`:** até dois agentes ao mesmo tempo (decisão do usuário, 21/11/2026), um constrói e o outro prepara a homologação; nunca os dois aplicando migração ou rodando o ponta a ponta no comep-teste. Depois, em 22/11/2026, passou a ser de um a quatro, conforme os créditos de uso (vale o `AGENTS.md`).
- **Os defeitos da homologação** (cada um no seu commit):
  - **D-01:** Meu perfil › Meus dados mandava pedir correção "na aba Correções" a quem não tem a aba (quem não tem cadastro de ministro). A frase agora só aparece para quem tem.
  - **D-02:** o botão do Início dizia "Mostrar a credencial" e abria a credencial. Agora diz "Mostrar o QR Code" e abre a credencial já com o QR grande (`/minha-credencial?qr=1`).
  - **D-03:** o `PROJETO.md` ainda dizia, em quatro lugares, que as faltas contam nas reuniões. Contam só as das assembleias (AGO e AGE), como foi respondido em 14/11.
  - **D-08:** todos os selos da secretaria (Conferido, Esperando, Recusado, Aprovado) estavam laranja, quase ilegíveis no escuro. A etiqueta "NOVO" do termo, da parte 13, tinha ganhado o mesmo nome do selo (`.selo-novo`) e passava por cima dele. Ela agora se chama `.etiqueta-novo`, e a letra dela usa a cor do fundo, legível no claro e no escuro. O teste novo `testes/unidade/estilos.test.ts` falha se uma classe receber duas cores diferentes no nível de cima do `estilos.css`.

**O que ficou de fora e por quê:**

- **O OFICIAL do edital e da ata** não passa pelo sistema (regra da rodada 30): o sistema gera o texto para o Word, e o cabeçalho do COMEP, a qualificação de quem assina e o que o cartório pede ficam entre colchetes, para completar lá. **Os dados pessoais dos diretores não aparecem na tela.**
- **A votação de uma pauta que chegou no período** só existe na AGO. Na AGE, só se vota o que estava no edital; na reunião mensal não há votação (a decisão vira resolução).
- **O D-05, o D-07, o D-09 e o D-10** vão num PR pequeno logo depois desta entrega. O D-06 fica para o lote do Patrimônio.

**Decisões tomadas sem o desenho:**

- A reunião mensal não tem ata no sistema: só as resoluções.
- A abertura do roteiro vem com Introdução, Oração e Oportunidade, e a secretaria ajusta em cada encontro.
- O código da portaria vale no minuto em que aparece e no minuto seguinte, para quem digita devagar.
- O menu recolhido existe só dentro dos módulos, no computador, e fica guardado no navegador, para cada pessoa.
- O botão do Início (D-02) abre o QR direto, pelo `?qr=1` no endereço.
- "Copiar o edital para o Word" entrou na página do encontro, junto do "Copiar o texto da ata", no fechamento.
- A reunião mensal mostra "N presentes · M em dia" e quantos associados estão em dia, sem a conta de "associados" que misturava os aptos com os presentes.

**Verificação (22/11/2026):**

- `npm test`: 655 de 655. O `testes/banco/assembleias_telas.test.ts` tem 13 testes:
  - a portaria: só a secretaria e a presidência veem o código; ninguém lê o segredo; o código muda a cada minuto e vale o do minuto anterior; o ministro marca com o código (o errado e o de quem não é associado, não); a tela mostra quem chegou;
  - o roteiro: a abertura padrão e o ajuste; a pauta do período entra no fim (votação só na AGO); o item de agora;
  - os convidados: a secretaria registra e arquiva, o ministro não vê, e eles não contam no quórum;
  - as resoluções: o número por ano (a anulada não devolve o número); só no dia e só a diretoria; o ministro só lê depois da ata assinada; a ata em assinatura trava.
- O `testes/unidade/estilos.test.ts` (D-08) passa e, rodado contra o `estilos.css` de antes da correção, falha nos dois casos.
- tsc e oxlint sem aviso. O build passa, só com o aviso do tamanho do pacote, que já existia antes desta entrega.
- A migração foi aplicada no `comep-teste` em 22/11, com o GitHub parado. O `supabase db advisors` mostra só o aviso conhecido `auth_leaked_password_protection`.
- Ponta a ponta local no computador e no celular, nos arquivos tocados (conducao, presenca, assembleias, menu-modulo, presidente-igreja, portal, portal-ministro, credencial-digital, termo, moldura, pedidos-age e votacoes):
  - 66 passaram, 3 foram pulados de propósito (o conducao, que espera a assembleia começar, roda só no computador) e 1 falhou: o conducao, por um seletor ambíguo do próprio teste (os dois textos da ata). Corrigido e rodado de novo com o portal: 23 passaram;
  - depois dos últimos ajustes de tela, o presenca e o menu-modulo: 19 passaram;
  - na rodada anterior, o menu recolhido mostrou um defeito de verdade: a dica que aparece ao passar o mouse entrava no nome do link para o leitor de tela. Agora ela fica de fora (`content: attr(data-dica) / ""`).
- As telas foram conferidas com fotos no computador e no celular, no claro e no escuro:
  - a presença;
  - a tela da portaria;
  - "Marcar a minha presença" no celular do ministro;
  - a condução de uma reunião mensal e de uma AGE realizada;
  - o telão;
  - o fechamento;
  - o menu recolhido, com a dica.
- Ajustes feitos depois das fotos:
  - o ícone colado no texto de "Abrir a tela da portaria" e de "Abrir o telão";
  - o exemplo do campo do código cortado no celular;
  - a conta de "associados" da reunião mensal.

## Correções da homologação, lote 2 (ainda na versão 5.5.0-teste.18)

Os defeitos achados na homologação de 21 e 22/11/2026 que não entraram com a Parte 14 (o D-01, o D-02, o D-03 e o D-08 entraram com ela). Só telas e testes: **sem migração** e sem versão nova. Cada defeito tem o seu commit.

**O que mudou:**

- **D-05 — "De onde veio" no extrato do Caixa:** a mensalidade, a anuidade e a taxa de inscrição levavam à ficha do ministro, e o modelo exclusivo a Credenciais › Quem recebe. A tesouraria e o Conselho Fiscal, que não abrem Ministros nem Credenciais, caíam no "Sem acesso". Agora o link depende de quem está vendo (`src/telas/financeiro/origem.ts`):
  - a presidência continua indo à ficha do ministro;
  - a tesouraria e o Conselho Fiscal vão à pessoa em Financeiro › Contribuições (`?ministro=`). Ela aparece em cima, em "Do lançamento do Caixa", com a situação e, para quem opera, a ação. Quem não está na lista (a taxa de inscrição de quem ainda não é associado) vê um aviso;
  - o modelo exclusivo leva a tesouraria ao Caixa › Modelos exclusivos. Para o Conselho Fiscal fica só o texto, sem link.
- **D-07 — o pagamento do modelo exclusivo:** a tela dizia que a tesouraria registra o pagamento, mas ela não abre Credenciais.
  - Entrou a subfunção Financeiro › Caixa › **Modelos exclusivos** (`/financeiro/caixa/modelos`, só a tesouraria e a presidência). Ela mostra os modelos esperando o pagamento e os pagos, com "Receber o pagamento" (a entrada vai para o caixa, ligada ao modelo) e o desfazer, com o motivo.
  - O modelo continua sendo da secretaria, em Credenciais › Modelos, e a frase de lá diz onde a tesouraria registra.
  - O menu passou a aceitar perfis próprios numa subfunção: o Conselho Fiscal não vê esta.
- **D-09:** Minha igreja › Ministros mostrava "Pastor(a) · Pastor presidente · pastor presidente". A marca de pastor presidente só entra quando a função cadastrada ainda não diz isso.
- **D-11:** a tesouraria que digitava o endereço de Administração › Avisos e notificações ou de Termo de uso de dados via a frase da permissão com o botão "Tentar de novo". Agora vê o "Sem acesso" de sempre: as duas telas só abrem para quem vê a função no menu.
- **D-12:** a mesma igreja suspensa aparecia com 28 dias numas telas e 27 noutras (na ficha da igreja, as duas juntas). Agora é uma conta só, em todas as telas (`src/utilitarios/regularizacao.ts`), contando o dia de hoje, como decidido em 22/11:
  - 30 dias no dia da suspensão;
  - "último dia para mandar" no dia do prazo (D+30);
  - o bloqueio em D+31, como no banco.

  A conta vale no painel e na tabela das igrejas, na Central de regularização, na ficha da igreja e, para quem preside, no Início e na Minha igreja suspensa.
- **D-13:** Meu perfil › Privacidade › "Quem mexeu nos seus dados" repetia a mesma linha 12 vezes (as 12 mensalidades geradas de uma vez). As mudanças do mesmo autor, no mesmo dia (no fuso de Parauapebas), com a mesma operação e o mesmo dado viram uma linha só, com a quantidade ("· 12 vezes").
- **D-16:** Contribuições › Valores e planos dizia "268 ministros escolheram pagar o ano inteiro…; os outros 0 pagam por mês", com 106 que pagam. A conta pegava os planos de quem não é mais associado: o ponta a ponta arquiva, a cada rodada, um associado que escolheu a anuidade.
  - Agora conta só o associado ativo e não jubilado, como as cobranças (seção 4.4). Quem não escolheu paga por mês (`src/telas/financeiro/planos.ts`).
  - O ano inteiro e o mês somam quem paga: o mesmo número de "Em dia: X de N" da Situação dos ministros.

**O que ficou de fora e por quê:**

- **O D-10** (o "Pedir correção" do nome e do CNPJ na Minha igreja) precisa de migração e da tela. Vai num ramo próprio (`fase-5.5/d10-correcao-igreja`), depois deste.
- **O D-06** (ligar a compra do patrimônio à saída do Caixa) vai no lote do Patrimônio.

**Verificação:**

- `npm test`: 669 de 669 (25/11). Os testes de unidade novos ou ampliados: `menu.test.ts` (a subfunção da tesouraria, D-07), `origem.test.ts` (D-05), `regularizacao.test.ts` (D-12, em D+1, D+29, D+30 e D+31), `quemMexeu.test.ts` (D-13) e `planos.test.ts` (D-16).
- Cada teste novo foi visto falhando sem a correção:
  - em 23/11, contra a base da Parte 14: 4 falhas na unidade e 6 no ponta a ponta, exatamente os testes novos (D-05, D-07, D-09, D-11, D-12 e D-13);
  - em 25/11, o D-16: com a conta de antes, 4 dos 5 testes de unidade falham; o ponta a ponta, contra o build de antes, achou "283 no ano inteiro" com 108 que pagam.
- tsc e oxlint sem aviso. O build passa, só com o aviso do tamanho do pacote, que já existia.
- Ponta a ponta local:
  - em 23/11, as telas das correções, no computador e no celular: 74 passaram, 1 pulado de propósito e 1 que estourou o tempo no choque de duas rodadas; rodado sozinho, o `credencial-modelo` passou, 12 de 12;
  - em 25/11, depois de juntar a `main`: o D-16 no computador e no celular, 2 de 2; e, no computador, os arquivos das telas mexidas (financeiro, modelo-exclusivo, notificacoes, caixa, financeiro-blindagem, conselho-fiscal, credencial-modelo, igrejas, configuracoes, menu-modulo e moldura): 33 passaram e 1 foi pulado de propósito (só no celular). O lote parou aí pela regra nova da cota de logs do Supabase (no computador, só o que mudou); a suíte inteira roda na verificação do PR.
- A tela do D-16 foi conferida com fotos no computador e no celular, no claro e no escuro: só o número muda ("9 ministros escolheram pagar o ano inteiro…; os outros 99 pagam por mês", com 108 que pagam).

## Entrega 5.5.18 — Telas novas, parte 14: os ajustes da revisão (versão 5.5.0-teste.19)

A revisão de 23/11/2026, antes da homologação, aprovou a parte 14 com ressalvas: 0 bloqueios, 5 achados importantes e 6 menores. Os ajustes ficaram no ramo `fase-5.5/parte-14-ajustes`, cada um no seu commit, com o teste que falha antes e passa depois. Todos chegam à `main` por este ramo, inclusive a migração `20261123140000_assembleias_ajustes.sql` (o gatilho da auditoria e 6 funções das assembleias), o ajuste do fechamento e as travas do script dos avisos, escritos em 23/11. A migração foi aplicada no `comep-teste` em 25/11.

**Os importantes:**

1. **O segredo da portaria na auditoria.** A auditoria guarda "(protegido)" no lugar do segredo, e as portarias que estavam abertas foram arquivadas. A auditoria não muda (é imutável): as linhas antigas continuam com o segredo, mas ele deixou de valer, porque o código só sai da portaria que não está arquivada. O teste novo abre uma portaria no banco de antes da correção, refaz o código com o que a auditoria guardou, aplica a migração e confere que o código refeito não marca a presença e que a portaria nova tem outro segredo (`criarBanco({ antesDe })` e `aplicarMigracao`, em `testes/banco/ambiente.ts`).
2. **A tela da portaria fora da moldura.** Ela abre sem o menu, a busca e o sino da secretaria, e "Tela cheia" ocupa a página inteira. O alto (a marca, "Tela cheia" e "Voltar à lista") fica sempre à vista, também quando a portaria ainda não abriu ou o encontro não existe; antes, nesses casos, a tela ficava sem caminho de volta. **O que sobra:** o modo portaria sem login, decidido pela diretoria em 25/11 (veja abaixo).
3. **Eleger cargo vago com candidatos por item de pauta:** ficou de fora (veja abaixo).
4. **O script dos avisos** (`scripts/ligar-avisos.mjs`). Em 23/11 ganhou as travas: para a produção, para rodar de novo e o `--remote=`. Agora os segredos também não ficam para trás nem aparecem na tela:
   - antes de começar, ele apaga as sobras de uma rodada que caiu no meio (as pastas `comep-avisos-*` na pasta temporária);
   - no Ctrl+C, a pasta com os segredos é apagada;
   - o erro do CLI aparece com os segredos trocados por `****`.

   As regras têm teste em `testes/unidade/ligarAvisos.test.ts`. O script não foi executado.
5. **Os testes que faltavam:**
   - o visitante nas 9 funções e o perfil errado em `arquivar_convidado` e `anular_resolucao` (23/11, no banco);
   - o segredo fora da auditoria (achado 1);
   - no ponta a ponta, a votação pelo celular aberta pela condução: em voto aberto, a parcial aparece na condução e no telão, e "Encerrar e apurar" leva o resultado ao item;
   - a reunião mensal ao vivo, no computador e no celular: a condução, o telão e o fechamento (antes, a condução era pulada no celular);
   - as regras do script dos avisos.

**Os menores:**

6. **O fechamento** mostra "0 de 33 aptos · 1 em atraso", a mesma conta do quórum da condução (23/11).
7. **A entrada lixo** recebe mensagem em português (23/11, no banco).
8. **Depois da primeira assinatura da ata,** o banco já travava os convidados, a abertura e o roteiro (23/11). Agora a tela segue as mesmas travas (`oQueMudaNaConducao`): a condução esconde "Próximo item", "Ajustar a abertura", "Tirar" e "+ Convidado", desliga o "Ir para" e avisa: "A ata já começou a ser assinada: o roteiro e os convidados não mudam mais."
9. **Os documentos:** a rota do telão e o número de agentes, nesta página.
10. **Os detalhes de tela:**
    - O botão cheio com `.alinhar-esquerda` perdia o recuo, e o texto encostava na borda, no sistema inteiro: "Abrir a tela da portaria", "Encerrar e apurar", os avisos no celular, o Conselho Fiscal e a Privacidade. A classe vinha depois de `.botao` no `estilos.css`. Agora só o botão de texto encosta na margem, com teste no `testes/unidade/estilos.test.ts`.
    - "Abrir a tela da portaria" aparece uma vez só, no alto da presença.
    - Os botões do alto têm espaço até o primeiro cartão. A presença, a condução, o fechamento e a escolha do encontro usam o mesmo invólucro das outras telas novas (`.tela-nova`).
    - No celular, a condução começa pelo quórum e pelo item de agora, como no desenho do celular; o roteiro e os convidados vêm depois.
    - O menu tem "Assembleias" e "Preparar", com os ícones do desenho: Preparar, Faltas e Pedidos de AGE.
    - O telão sem votação para mostrar (a reunião mensal, a abertura, um item de informe) fica numa coluna só, no centro, sem o título do encontro solto ao lado do número.
    - No celular, a tabela "Quem chegou" cabe no cartão: o texto quebra, e "Vota?" fica à vista.
11. **A lista de quem chegou, na tela da portaria:** está no desenho aprovado e ficou. **Para a diretoria saber:** a tela da entrada mostra os 8 últimos que chegaram (o nome, como marcou e a hora), à vista de quem passa por ela.

**O que ficou de fora e por quê** (decisões da diretoria de 25/11/2026, que viram entregas próprias, com desenho antes):

- **A eleição de cargo vago com candidatos, por item de pauta** (desenho asm-conducao). O `PROJETO.md`, nas seções 4.6 e 4.13, não dizia como ela é, e uma suposição errada não se desfaz depois de uma eleição. Hoje, pela tela, o item da pauta só vai a votação (A favor, Contra, Abstenção). A diretoria decidiu que a eleição é um processo próprio:
  - a convocação sai com pelo menos 30 dias;
  - quem quer concorrer se inscreve e escolhe o cargo, e precisa estar em dia;
  - a candidatura é por chapa ou por cargo único;
  - na assembleia, os nomes vêm da lista dos inscritos;
  - o eleito só assume no sistema (cargo, mandato e acesso) depois da posse confirmada pela secretaria.
  Quem pode ser candidato segue o estatuto. Vai para o desenho.
- **A portaria sem login.** A diretoria decidiu por um modo portaria próprio, que só marca a chegada naquele encontro, aberto por um código que a secretaria gera e pode desligar. Vai para o desenho.

**Verificação (25/11/2026):**

- `npm test`: 693 de 693, depois de juntar a `main` com as correções da homologação, lote 2. tsc e oxlint sem aviso. O build passa, só com o aviso do tamanho do pacote, que já existia.
- Cada teste novo de unidade e de banco foi visto falhando antes da correção:
  - o `estilos.test` (o recuo do botão);
  - o `menu.test` (os nomes e os ícones);
  - o `encontros.test` (`oQueMudaNaConducao`);
  - o `ligarAvisos.test` (as regras novas);
  - o `assembleias_ajustes.test`: sem a linha da migração que arquiva as portarias abertas, o código refeito da auditoria ainda marcava a presença.
- A migração `20261123140000_assembleias_ajustes.sql` foi aplicada no `comep-teste` em 25/11, sem nenhuma rodada do GitHub em andamento. O `supabase db advisors` mostra só o aviso conhecido `auth_leaked_password_protection`.
- Ponta a ponta local, só nos arquivos tocados (presenca, conducao e menu-modulo), no computador e no celular (decisão de 25/11: poupar o banco de teste):
  - contra o build de antes dos ajustes: 7 falharam, cada um na asserção nova (o espaço do alto, o título solto no telão, "Abrir a tela da portaria" duas vezes, a portaria fechada sem "Voltar à lista" e a ordem no celular); 17 passaram e 2 foram pulados;
  - contra o build novo, já com a `main` junta: 24 passaram e 2 foram pulados de propósito (a AGE, que espera a assembleia começar, roda só no computador; o menu recolhido é só do computador).
- A tabela "Quem chegou", no celular, foi conferida também só com o CSS, sem o banco. Com o `estilos.css` de antes, ela passava 193px da largura do cartão; com o de agora, 0.
- As telas foram conferidas com fotos de uma reunião mensal fictícia (presença, portaria, condução, telão e fechamento), no computador e no celular, no claro e no escuro, ao lado do desenho aprovado.

## Correções da homologação: o D-10, pedir a correção do nome e do CNPJ da igreja (ainda na versão 5.5.0-teste.18)

O desenho aprovado `minha-igreja-2` (opção 1, aba Dados) tem o link **Pedir correção** ao lado do rótulo do **Nome** e do **CNPJ**; a tela não tinha (D-10, achado na homologação de 22/11). A decisão de 22/11 e o plano do D-10 (aprovado em 23/11) dizem como: o pedido é de uma pessoa **ou** de uma igreja, só quem preside pede, o CNPJ passa pela conferência dos dígitos, a resposta vai para o sino e nada se apaga. Migração `20261123150000_correcao_da_igreja.sql`. Sem versão nova (a Parte 15 é a 5.5.0-teste.19).

**O que entrou no banco:**

- `pedidos_correcao`: `pessoa_id` aceita nulo, e a regra `pedidos_correcao_alvo` diz que o pedido é de uma pessoa ou de uma igreja (`igreja_nome` e `igreja_cnpj` ⇔ `pessoa_id` nulo). No pedido da igreja, `igreja_id` é a igreja corrigida. A política de leitura não mudou e não abre nada a mais: quem pediu, quem preside a igreja e a secretaria e a presidência.
- `pedir_correcao_da_igreja(igreja, campo, valor)`, só para quem preside a igreja. A igreja de outro pastor e a que não existe recebem o mesmo erro. O nome vai de 3 a 200 letras; o CNPJ, sem a pontuação, passa por `interno.cnpj_valido` (aceita o alfanumérico) e não pode ser o de outra igreja. Recusa o valor igual ao de hoje e o segundo pedido pendente do mesmo dado.
- `aplicar_correcao` troca o `igrejas.nome` e o `igrejas.cnpj` (a auditoria guarda o antes e o depois). Se outra igreja passou a usar o CNPJ depois do pedido, aceitar é recusado com a explicação.
- `responder_correcao`: ninguém aceita o próprio pedido, e a resposta vai para o sino de quem pediu. No pedido da igreja, com o dado (o nome e o CNPJ são públicos). No pedido da pessoa, que até aqui não avisava (o plano pede os dois), **sem o dado**: o aviso pode aparecer na tela do celular, e o dado pode ser o CPF ou a filiação. O link leva o ministro a Meu perfil › Correções e quem preside a Minha igreja › Ministros.

**As telas:**

- **Minha igreja › Dados:** "Pedir correção" à direita do rótulo do Nome e do CNPJ, como no desenho; a Denominação continua sem. O link abre, no lugar do campo, "Como está", "Como deve ficar", "Mandar para a secretaria" e "Cancelar". O CNPJ tem a máscara e o aviso dos dígitos na hora ("Confira o CNPJ: os dois últimos números (os dígitos) não batem."), e o botão só acende com o CNPJ certo. Com um pedido esperando, o link vira **Esperando a secretaria**. A grade saiu de dentro do formulário do contato (formulário dentro de formulário não existe): os campos do contato entram nele pelo atributo `form`, e o "Salvar contato da igreja" funciona como antes.
- **Ministros e inscrições › Correções pedidas** (a fila que a secretaria já usa): o pedido da igreja aparece com o selo **Igreja**, o link para a ficha da igreja e os botões Aceitar e Recusar, como os outros.
- **Minha igreja › Ministros › Pedidos de correção:** quem preside vê também os da igreja, com o nome da igreja, a situação e a resposta.

**O que ficou de fora e por quê:**

- **A rodada 33** (tela `correcao-igreja`: a fila com as pílulas Todas/Igrejas/Ministros, a tela "Conferir a correção do CNPJ" com "O que o sistema já conferiu" e "Consultar o CNPJ na Receita", e a resposta na aba Dados com "Corrigido em …") foi aprovada em 25/11 na opção 2 (Igrejas › Para conferir), e a diretoria pediu o documento anexo como prova em toda correção que exige prova (rodada 35). Isso vem num PR próprio; aqui a fila ficou onde já estava, como diz o plano.
- **O cartão CNPJ depois da troca do CNPJ** (a pergunta do plano e da rodada 33, ainda sem resposta): por enquanto, como propõe o plano, aceitar não mexe nos documentos; se precisar, a secretaria pede o cartão novo pela aba Documentos.

**Verificação (25/11/2026):**

- `npm test`: 685 de 685 (PGlite e unidade); `correcao_igreja.test.ts`, 12 de 12; a unidade, 119 de 119, com os 4 testes novos da máscara e da conferência do CNPJ. `tsc -b`, oxlint e `vite build` sem erro.
- **A migração no comep-teste** (com a trava): `supabase migration list --remote` mostrou que só a `20261123150000` faltava (a `20261123140000`, dos ajustes das assembleias, já estava lá e vem no ramo dela); `db push --dry-run` listou só ela; `db push` a aplicou, e a lista seguinte mostra as duas colunas iguais. `db advisors`: o único aviso (WARN) continua o `auth_leaked_password_protection`, que já se conhecia; no nível INFO, só índices ainda sem uso e chaves sem índice de tabelas antigas (esta migração não cria índice nem chave).
- **O ponta a ponta**, só os specs das telas mexidas, no build local (porta 4177) contra o comep-teste:
  - **visto falhar antes da tela:** o teste do D-10 parou no botão "Pedir correção do CNPJ da igreja", que não existia;
  - **visto falhar antes do ajuste do leiaute:** com o pedido aberto, a Denominação ao lado esticava de 47,4 px para 145,8 px; a grade dos dados agora alinha no alto;
  - **verde:** `presidente-igreja.spec.ts`, 4 de 4 (computador e celular); `portal-ministro.spec.ts` (o pedido do ministro aceito pela secretaria e o pastor presidente com os ministros e o contato da igreja), 2 de 2 no computador, mais o do pastor presidente no celular; `cadastros.spec.ts` "nenhuma tela da diretoria fica mais larga que a tela", verde.
- **As fotos** do aprovado ao lado do construído (computador e celular, claro e escuro), com o pedido aberto, o "Esperando a secretaria" e a fila da secretaria, foram olhadas uma a uma. O pedido criado para as fotos foi recusado no fim, e o nome da igreja fictícia não mudou.

## Segurança do banco, módulo 1 (ainda na versão 5.5.0-teste.19)

A revisão permanente do código inteiro (decisão do presidente de 25/11/2026) começou pela segurança do banco. Este ramo corrige os achados do módulo 1 que não dependem de decisão nem de outro ramo, com os complementos que o revisor mandou ao revisar as notificações (módulo 3) e as telas gerais (módulo 5). Cada correção tem o seu commit e o seu teste em `testes/banco/seguranca_modulo1.test.ts`, que falha sem a migração dela. Sem tela nova.

**Os avisos no celular ficam mais robustos** (S1-01, com os complementos do S3-04; migração `20261125132435_seguranca_avisos_no_celular.sql` e a função `enviar-avisos`):

- o aparelho só se inscreve com o endereço de um serviço de push dos navegadores (Google, Mozilla, Apple e Microsoft, pela lista de referência dos serviços conhecidos), na função e numa regra da tabela para os aparelhos ativos. O domínio reservado `.invalid`, que não existe na internet, é o da inscrição falsa do ponta a ponta e vale só no banco marcado como de teste (veja o portão, abaixo);
- cada pessoa tem até 10 aparelhos ativos: quando entra o 11º, o mais antigo sai (motivo "limite");
- o lote do envio reparte a vez: até 3 avisos de cada pessoa por lote (o recado também), o 1º aviso de todos antes do 2º de alguém, e o aviso vai inteiro, para todos os aparelhos da pessoa;
- o aviso ganha uma tentativa por rodada, e não uma por aparelho que falhou; a rede caída ou o tempo esgotado (sem resposta do serviço) não contam contra o aparelho;
- o recado pelo aplicativo: até 30 por dia de quem manda para a mesma pessoa;
- a função manda em grupos de 10, ao mesmo tempo, com 10 segundos para cada envio, e grava o resultado a cada grupo; depois de 60 segundos não começa grupo novo, e o resto vai na rodada seguinte. A parte que não depende do Deno foi para `supabase/functions/enviar-avisos/envio.ts`, com teste no Node (`testes/unidade/enviar-avisos.test.ts`);
- o `docs/avisos-no-celular.md` ganhou a seção "Os limites do envio".

**A tesouraria vê no balde `documentos` só os comprovantes de pagamento** (S1-04, decisão do presidente de 25/11/2026; migração `20261125133434_seguranca_tesouraria_comprovantes.sql`): a mesma regra do Conselho Fiscal. As fotos, o comprovante do título e os outros documentos pessoais ficam com a própria pessoa, a secretaria e a presidência. As telas do Financeiro e do Conselho Fiscal só gravam e abrem comprovantes de pagamento (`pagamento-*`), e a tesouraria não entra em Inscrições nem em Credenciais: nada muda nas telas.

**O nome e o telefone da pessoa** (S1-06; migração `20261125133624_seguranca_nome_e_telefone.sql`, completada no portão): o nome até 150 letras e o telefone até 40 caracteres (eram 30; veja o portão), sem caractere invisível de controle (quebra de linha, os que invertem ou isolam o texto e os que não aparecem). A regra está na tabela e vale para toda gravação. Os nomes reais com acento, apóstrofo e hífen continuam valendo. O cadastro aberto do site limpa o nome que vem do formulário, para a conta nova não falhar por isso.

**Os pedidos e o informe de pagamento têm tamanho** (S5-01, complemento do S1-06; migração `20261125141911_seguranca_pedidos_e_informes.sql`): o texto livre do pedido de associação, da troca de igreja e do informe de pagamento ganha limite na tabela (a igreja e a denominação informadas até 200 caracteres, a função até 120, as observações até 1.000 e a forma de pagamento até 60), e as três telas ganham o mesmo limite nos campos. Pedir e desistir, ou pedir e cancelar a troca, fica com teto de 3 pedidos por pessoa e por dia; o quarto recebe "Você já fez 3 pedidos hoje. Tente de novo amanhã ou fale com a secretaria do COMEP." O que já passava do limite foi cortado no tamanho (a auditoria guarda o texto de antes).

**Os arquivos do pedido de associação** (S5-03, mesma migração): a foto e o comprovante passam a ser conferidos em toda gravação, também com o pedido devolvido com pendência, e não só no envio: sempre um arquivo da pasta do próprio candidato.

**O portão do ramo (25/11/2026) e os achados que entraram depois.** O revisor aprovou com ressalvas; as ressalvas e dois achados de outros blocos da revisão (um deles com a decisão do presidente do mesmo dia) foram corrigidos no mesmo ramo, cada um com o seu commit e o seu teste em `testes/banco/seguranca_portao.test.ts`, visto falhando antes da correção:

- **Os caminhos de arquivo têm tamanho** (migração `20261125183527_seguranca_caminhos_e_foto.sql`): o caminho da foto da pessoa, da foto e do comprovante do pedido de associação e do comprovante do informe de pagamento vai até 200 caracteres (os das telas têm uns 80), e a própria pessoa troca a foto até 10 vezes por dia (a secretaria, que corrige a ficha, não entra na conta).
- **O nome e o telefone saem limpos, com a mensagem do limite** (migração `20261125184044_seguranca_nome_e_telefone_limpos.sql`): o nome ou o telefone colado de outro aplicativo traz caracteres que não aparecem. O banco agora os limpa em toda gravação (o próprio, a secretaria, a correção aceita e o cadastro): o de controle e o espaço diferente viram espaço, o que não aparece sai e o acento empilhado fica com dois. Quem passa do limite lê a mensagem do campo: o nome até 150 letras e o telefone até 40 caracteres (eram 30: dois números no mesmo campo não cabiam). O pedido de correção do nome e do telefone grava o valor limpo e recusa na hora o que o aceite não gravaria. As telas do pedido de associação, de Meu perfil e da ficha do ministro (nova e existente) fazem a mesma limpeza antes de mandar (`src/utilitarios/textoLimpo.ts`) e mostram o limite no campo. A lista do que não aparece ficou completa e escrita pelo código de cada caractere; na migração `20261125133624` os caracteres foram trocados pelos códigos, com o mesmo resultado em todos os caracteres (conferido um a um).
- **O nome, o endereço e o telefone da igreja têm tamanho** (S5-06; migração `20261125185626_seguranca_textos_da_igreja.sql`): o nome até 200 letras, o endereço até 300 e o telefone até 40 caracteres, com a mensagem do campo em todo caminho (o contato que o pastor presidente salva, o cadastro pela secretaria, o pedido e a correção da igreja nova). A regra fica na própria tabela; o que já passava do limite foi cortado no tamanho.
- **O limite de tentativas do CPF** (S1-05, decisão do presidente de 25/11/2026; migração `20261125190111_seguranca_tentativas_de_cpf.sql`): o aviso "Este CPF já está no cadastro de outra pessoa" continua, e cada conta tenta até 10 CPFs por dia (o livre e o de outra pessoa contam; 10 é folgado para a reunião do lançamento, com muita gente se cadastrando ao mesmo tempo). Continua o teto de 5 vezes com CPF de outra pessoa, e quem já tem o CPF preenchido só corrige pela secretaria. A tentativa guarda a conta, a hora e se o CPF já era de outra pessoa, nunca o CPF tentado; a secretaria e a presidência não entram na conta.
- **O aparelho falso dos testes só no banco de teste** (migração `20261125190430_seguranca_banco_de_teste.sql`): a tabela `interno.ambiente` diz se o banco é o de teste. Ela nasce "não", e a produção fica certa sem ninguém fazer nada; no comep-teste, o dono do banco marcou à mão. O domínio `.invalid` só vale no banco marcado, e o `docs/lancamento.md` ganhou a conferência da marca na produção.
- **O ponta a ponta do recado aceita o teto do dia**: com muitas rodadas no mesmo dia, o recado da presidência para o ministro de teste chega ao teto de 30. A mensagem do teto também prova o caminho; o teste aceita as duas e anota quando foi o teto.

**O que ficou de fora:** outros achados da revisão seguem num PR próprio. A tela Minha igreja ainda não mostra o limite nos campos do contato (outro ramo está mexendo nela): quem passa do limite lê a mensagem do campo.

**Decisões tomadas sem o desenho:**

- Os números: 10 aparelhos por pessoa, 3 avisos por pessoa em cada lote, grupos de 10 envios, 10 segundos por envio, 60 segundos por rodada, 30 recados por dia para a mesma pessoa, 150 letras no nome e 40 no telefone, os tamanhos dos pedidos e do informe, os 3 pedidos por dia, 200 caracteres no caminho de arquivo, 10 trocas da própria foto por dia e, na igreja, 200 no nome, 300 no endereço e 40 no telefone. Ficam como constantes com comentário nas migrações e no `envio.ts`. Os 10 CPFs por dia foram decididos com o presidente.
- O navegador cujo serviço de push não está na lista recebe a mensagem para usar o Chrome, o Edge, o Firefox ou o Safari.
- As mensagens novas: "O nome pode ter no máximo 150 letras.", "O telefone pode ter no máximo 40 caracteres.", "Você já trocou a foto 10 vezes hoje. Tente de novo amanhã.", "O nome da igreja pode ter no máximo 200 letras." (e as do endereço e do telefone da igreja) e "Você já tentou 10 CPFs hoje. Confira o número no documento e tente de novo amanhã, ou fale com a secretaria."

**Verificação (25/11/2026):**

- `npm test`: 694 de 694 (com a `main` trazida). Os testes novos, rodados sem a migração de cada correção, falham: 6 de 6 nos avisos, 2 de 3 nos comprovantes, 3 de 4 no nome, 4 de 4 nos pedidos e no informe e 1 de 1 nos arquivos do pedido (os que passam são as guardas do que não muda). A unidade do envio: 7 de 7.
- No `notificacoes.test.ts`, os endereços fictícios passaram a ser do serviço do Chrome, e o teste do envio dá como mandados os avisos dos testes de cima (o lote leva até 3 por pessoa).
- tsc e oxlint sem aviso; o build passa (só o aviso antigo do tamanho do pacote).
- No comep-teste: antes de aplicar, a contagem do que as migrações iam tocar deu zero em tudo (nenhum aparelho fora da lista ou acima de 10, nenhum nome, telefone, pedido, troca ou informe acima do limite). As 4 migrações foram aplicadas e conferidas no histórico; a função `enviar-avisos` foi publicada, e a rodada seguinte do Cron respondeu 200, já no formato novo.
- Ponta a ponta no computador, contra o comep-teste já com as migrações: 19 de 19 (as sessões, o `notificacoes.spec.ts` inteiro, o informe de pagamento do `financeiro.spec.ts`, o `conselho-fiscal.spec.ts` inteiro, o `pedido.spec.ts` inteiro, que passa pelo cadastro aberto e pelo pedido com pendência, e no `portal-ministro.spec.ts` o telefone e a troca de igreja).

**Verificação das correções do portão (26/11/2026):**

- `npm test`: 738 de 738, já com a `main` trazida (o PR #59). Os testes do portão, rodados sem a migração de cada correção, falham todos: 3 de 3 nos caminhos e na foto, 5 de 5 no nome e no telefone, 3 de 3 na igreja, 3 de 3 no CPF e 2 de 2 no aparelho falso. A limpeza nas telas: 4 de 4 na unidade.
- tsc e oxlint sem aviso; o build passa.
- No comep-teste: antes de aplicar, a contagem do que as 5 migrações tocam deu zero em tudo. As 5 (`20261125183527`, `20261125184044`, `20261125185626`, `20261125190111` e `20261125190430`) estão aplicadas e conferidas no histórico, e o banco foi marcado como de teste.
- Ponta a ponta no computador, contra o comep-teste já com as migrações (o ramo antes de trazer a `main`): 24 de 24 (as sessões; o `cadastros.spec.ts` inteiro, com a igreja e o ministro novo; o CPF do `credencial.spec.ts`; o informe de pagamento do `financeiro.spec.ts`; o `notificacoes.spec.ts` inteiro, com o aparelho falso no banco marcado; o `pedido.spec.ts` inteiro; o `portal-ministro.spec.ts` inteiro, com o telefone, a foto, a troca de igreja e o contato da igreja pelo pastor presidente).

## Antes do lançamento: as regras novas da regularização das igrejas (decisões do presidente de 26/11/2026)

O presidente decidiu em 26/11 seis regras que substituem as de 18/11 (PROJETO.md, seção 4.3, atualizada junto). Elas respondem às perguntas 1 a 4 da revisão do módulo de Igrejas e resolvem os achados S7-03, S7-02 (b), S7-07 e S7-08; o S7-01 e o S7-10 (b) vieram junto. Migrações `20261126150000_regras_regularizacao.sql`, `20261126150100_documento_de_quem_preside.sql` e `20261126150200_regra1_pendencia_da_ativacao.sql` (a leitura da regra 1 confirmada em 27/11, abaixo). As colunas antigas (o fim da transição, os dias do Cartão CNPJ novo, a data da readequação e o prazo guardado da natureza) ficam na tabela, sem uso: nada se apaga.

**As regras:**

1. **Sem a transição até 28/04/2027.** O documento que falta tem 30 dias, contados da **ativação da igreja** no sistema: o cadastro pela secretaria, a ativação da igreja cadastrada pelo pastor ou a regularização da igreja sem registro. Nesses dias a igreja **não fica suspensa**: fica regular, com a pendência e a data ("falta o alvará (até …)"), e o pastor vê no Início "A igreja está em regularização: mande … até …". Passado o prazo sem o documento, ela fica suspensa, e valem os 30 dias de sempre para mandar antes do bloqueio do perfil. Nada conta antes da ativação, então a igreja não nasce bloqueada (S7-03, em que os dias contavam da criação do cadastro). O alvará vencido também tem 30 dias: suspensa no dia seguinte ao vencimento (ou desde a ativação, se ele já tinha vencido), como antes. As igrejas que já existiam ganham como ativação a da auditoria (a igreja nova ativada, a sem registro regularizada) ou, sem ela, o dia do cadastro.
2. **O alvará do ano.** O alvará que vence em 31/12 só suspende a igreja se o novo não chegar até 31/01; o novo que chegou nesse tempo e espera a conferência não suspende. Depois, valem os 30 dias de sempre.
3. **A recusa depois do prazo.** O pastor mandou dentro do prazo e a secretaria só recusou depois dele: ele ganha 7 dias, contados da recusa, para mandar de novo, e não perde o perfil na hora. O aviso da recusa diz até quando. Os 7 dias não se somam ao 31/01 do alvará do ano (correção do presidente de 27/11/2026): sem o novo mandado até 31/01, ou com ele recusado, a igreja fica suspensa desde 01/02. Na Central, as duas regras ficam em parágrafos separados.
4. **A natureza jurídica é a do Cartão CNPJ conferido**, nos dois sentidos (S7-02 b). Com um Cartão conferido, a ficha não muda a natureza: muda-se mandando o Cartão novo.
5. **A associação privada tem 120 dias** para mudar para organização religiosa, contados da ativação ou da conferência do Cartão CNPJ que mostra "associação privada". O fim do mandato da diretoria não conta mais. Passou do prazo, a igreja fica suspensa.
6. **A igreja sem registro tem 120 dias**, contados da ativação, para se registrar, e o prazo não se estende. A AGO de 28/04/2027 sai também da credencial de readequação: a credencial e a conferência pelo QR mostram o prazo da igreja do ministro.

Os prazos continuam configuráveis na Central de regularização, e só a presidência os muda: 30 dias para mandar, 31 dias de tolerância do alvará (até 31/01; 0 desliga), 7 dias depois da recusa, 120 dias da associação privada e 120 da igreja sem registro, cada um com os limites também no banco.

**Junto:**

- **S7-01:** quem é da secretaria (ou da presidência) e preside a igreja não confere o próprio documento, nem com a igreja bloqueada: o "preside" passou a ser o vínculo de pastor presidente.
- **S7-08:** "Salvar as regras" primeiro mostra quantas igrejas mudam de situação hoje (de regular para suspensa, de suspensa para bloqueada e o contrário), pela função `efeito_das_regras`, que não salva nada; só "Confirmar e salvar as regras" grava. "Voltar" desfaz.
- **S7-07:** os textos que prometiam prazos fixos leem a configuração: a Conferência da igreja nova, o cadastro (o aviso dos documentos que faltam e a associação privada), as limitações da igreja sem registro e a Central. "Passaram os 30 dias" virou "Acabou o prazo para mandar", porque o prazo pode ter os dias depois da recusa.
- **S7-10 (b):** "Faltam documentos" na Central conta cada igreja uma vez (a associação privada com documento faltando estava nas duas listas).
- **O que nunca veio não "venceu":** a situação ganhou `nunca_vieram`. A ficha e a Central dizem "Venceu: …" e "Não veio: …", com os nomes; a lista, "4 itens não vieram · faltam 30 dias para mandar"; a Minha igreja suspensa, "suspensa desde …, porque o alvará não veio". A frase da Minha igreja também deixou de dizer a véspera da suspensão como o dia do vencimento, o que ficaria errado com a tolerância do alvará.
- **O cadastro pela secretaria** avisa também quando falta o alvará: sem ele, a igreja fica com a pendência pelos 30 dias e, depois, suspensa.
- **No Início do pastor**, o alvará na tolerância de janeiro diz "venceu; mande o novo até 31/01".
- **Os avisos do sino** (a rotina do dia) dizem o que falta e até quando, e a associação privada diz até quando mudar.

**A leitura da regra 1 (confirmada em 27/11/2026):** a primeira versão deixava a igreja suspensa desde a ativação. O registro da decisão ("igreja em regularização… caso não mande, fica suspensa") pede a outra leitura: nos 30 dias depois da ativação, a pendência com prazo, sem suspender, e só depois a suspensão, com os 30 dias de sempre. A migração `20261126150200` muda só a linha do que nunca veio: o que venceu continua suspendendo no dia seguinte (ou desde a ativação, se já tinha vencido), porque a decisão separa os dois, como o sistema já separava. A situação passa a dizer em `nunca_vieram` também o que nunca veio e ainda está no prazo, para o Início dizer "mande … até", e não "venceu".

**No comep-teste:** as igrejas fictícias antigas, sem documentos, ficam com a pendência por 30 dias contados do cadastro e, depois, suspensas. O ponta a ponta do patrimônio escolhe agora a primeira igreja que a lista deixa escolher (só a regular pega empréstimo).

**Fica para depois do lançamento:** o S7-10 (a) da revisão.

**Fica para antes de 02/01/2027, num item próprio:** o documento mandado dentro dos 30 dias e ainda na conferência não deve suspender a igreja no 31º dia, e os 7 dias da recusa devem contar com a igreja regular e como recusa + 7 (hoje, recusa + 6), como na tela aprovada `minha-igreja-prazos`, que só vai para a homologação depois disso.

**Verificação (27/11/2026):**

- PGlite: `regras_regularizacao.test.ts` (novo, 24 testes, vistos falhar sem as migrações, e o do S7-01 falhando pelo motivo certo só com a primeira), mais os antigos ajustados (`regularizacao`, `credencial_modelos`, e o `ambiente.ts`, que no lugar da transição aberta põe a ativação num dia que não chega, só nos testes). Unidade: `porqueSuspensa`, `separarVencidos`, `oQueSuspendeu` e `fimDaTolerancia`, vistos falhar antes do código.
- Vermelho do PGlite refeito no fim: sem as duas migrações, 0 de 24; só com a primeira, 23 de 24 (falta o S7-01); com as duas, 24 de 24. Suíte inteira do PGlite, em três partes, 600 de 600; unidade 135 de 135. Tipos, oxlint e build limpos. Com o ramo da correção da Igreja junto (as migrações dos dois), 120 de 120 nos testes da regularização, sem conflito.
- comep-teste (só os specs do que mudou, no computador): antes da migração, 4 falharam pelo motivo certo (a igreja nova sem documentos "Regular" no lugar de "Suspensa", a Central sem as regras novas, a igreja sem registro sem o "registrar até") e 8 passaram. As duas migrações aplicadas em 27/11; depois, 13 de 13 (cadastros, igrejas, patrimônio e regularização), em 2,6 minutos. O conselheiro de segurança do banco só mostra o aviso já conhecido da proteção de senhas vazadas. As fotos da Central, com a confirmação aberta, no computador e no celular, no claro e no escuro, ficaram com a revisão.
- A regra 1 confirmada (27/11, migração `20261126150200`): os testes do PGlite mudados falham sem ela (9 de 62: a igreja nova sem documentos "suspensa" no lugar de "regular", os dias da presidência, a igreja antiga) e passam com ela (88 de 88, com a credencial e os avisos); a suíte inteira do PGlite, em três partes, 636 de 636; a unidade (`pendenciaDaAtivacao`, vista falhar antes), 147 de 147; tipos, oxlint e build limpos. No comep-teste, antes da migração, o cadastro e a igreja ativada sem o alvará falharam pelo motivo certo ("Suspensa" no lugar de "Regular"); depois dela, passaram, com o vencido que suspende no dia (o primeiro teste da regularização) e a Central.

## Ministros para o lançamento de 03/12 (ainda na versão 5.5.0-teste.19)

A revisão do módulo Ministros (26/11/2026) achou 5 pontos importantes (S6-01 a S6-05), sem nenhum bloqueio. Quatro precisavam estar prontos antes do lançamento; o S6-02 pedia uma decisão da diretoria, que veio em 25/11 com o S6-04. Tudo ficou no ramo `fase-5.5/ministros-lancamento`, cada ponto no seu commit, com o teste que falha antes e passa depois. Seis migrações novas, de `20261126130000` a `20261126130500` (a última é a carga inicial, item 7), e uma sétima, `20261127130000`, com as correções da revisão do portão (item 8).

**O que mudou:**

1. **S6-01 — o que a secretaria já conferiu no pedido.** Com o pedido devolvido, o que o candidato muda (a igreja e o título, a foto, o comprovante) volta para a análise na hora, e não só no reenvio. O nome e o telefone mudados pela própria pessoa, com o pedido aberto, voltam "Dados pessoais" para a análise. Com o pedido já na assembleia, só a secretaria muda o nome e o telefone; a pessoa vê "fale com a secretaria".
2. **S6-03 — a marca "sou o pastor presidente" no pedido.** Ela é conferida quando é feita (o pedido novo, ou a marca e a igreja trocadas) e de novo em "Mandar para a AGO". A igreja sem registro e a igreja que já tem presidente barram, com a mensagem para tirar a marca. **Diferença do desenho:** na análise, o item "Igreja e título" ganhou o botão "Tirar a marca de pastor presidente", com confirmação, para a secretaria e a presidência (com o pedido em análise, devolvido ou esperando a AGO). A auditoria do pedido registra quem tirou.
3. **S6-05 — a troca de igreja com data futura.** A troca vale na data registrada, e o vínculo novo nasce na hora: com a data futura, o ministro já aparecia na igreja nova antes do dia. Agora o banco recusa a data futura (pela ficha e pela aprovação do pedido do ministro). **Diferença de texto:** em Correções pedidas, a data da aprovação vai só até hoje, e o pedido para uma data futura mostra "Pedida para valer a partir de dd/mm/aaaa. A troca vale na data da aprovação: aprove nesse dia.", sem o "Aprovar troca" (o "Recusar" continua). O ministro continua podendo pedir para uma data futura.
4. **S6-04 — o que a tesouraria e o Conselho Fiscal veem do cadastro** (LGPD; decisão do presidente de 25/11). Eles veem só o nome e o número de registro, e só de quem aparece no financeiro: sem e-mail, sem telefone e sem as observações da secretaria.
   - Os dois saíram da leitura do cadastro (pessoas, associados, títulos e vínculos com a igreja). A secretaria, a presidência e a própria pessoa continuam como estavam.
   - Os nomes do Financeiro, do Conselho Fiscal e da Prestação de contas vêm da visão própria `vw_pessoas_financeiro` (o id, o nome e o número). As telas não mudaram.
   - **Quem "aparece no financeiro":** quem tem cobrança, pagamento informado ou plano de contribuição, e quem fez alguma coisa no financeiro (lançou, autorizou ou conferiu um lançamento ou um pagamento; fechou, analisou ou deu o parecer de um balanço; mandou ou registrou um orçamento; decidiu ou assinou um mês do Conselho Fiscal; perguntou ou respondeu um esclarecimento). Sem esses, as telas perderiam "lançado por", "conferido por" e as assinaturas.
   - A lista "em dia / em atraso" (`vw_situacao_contribuicao`) mantém, para eles, além do nome e do número, a igreja, a categoria de contribuição e se é jubilado. A tela Contribuições, já aprovada, usa a igreja (o resumo por igreja e a busca) e o jubilado (o selo "Isento (jubilado)" e a conta de quem paga); a categoria vem na mesma visão, que é também a da tela do próprio ministro (Minhas mensalidades). Nada de e-mail, telefone ou endereço. **Falta o presidente confirmar** essa exceção à decisão de 25/11 ("só o nome e o número"); se ele não quiser, a tesouraria perde, nas Contribuições, o resumo por igreja e o selo do jubilado.
   - **O Patrimônio** (na área das finanças) também abre para os dois: a tesouraria é da equipe que entrega e recebe os bens, e o Conselho Fiscal acompanha. O nome de quem pediu o empréstimo ("Pedido por" e "Aceito por") vem da mesma visão, para eles; a secretaria e a presidência continuam recebendo o nome como antes.
   - **Para a diretoria saber:**
     - o jubilado e o isento sem cobrança não aparecem mais para a tesouraria e para o Conselho Fiscal (a conta "isentos fora" deles muda), e o associado novo só aparece depois que as cobranças dele forem geradas ou que ele escolher o plano;
     - fora do financeiro, eles passam a ver como o ministro vê: o responsável pelo evento não aparece em Eventos e projetos, e a ata assinada mostra o cargo de quem assinou, com "—" no lugar do nome.
5. **O aviso de cadastro repetido** (decisão de 25/11). Antes de gravar um ministro novo, a tela procura quem já está no cadastro com o mesmo nome (sem diferença de acento, de maiúscula ou de espaço), o mesmo e-mail ou o mesmo telefone (os 8 últimos dígitos). Achou? Mostra "Já existe no cadastro", com o nome, o número, a situação, o que bate e o link para a ficha, e pede "Cadastrar mesmo assim" ou "Voltar e conferir". A busca é só da secretaria e da presidência. **O CPF não entra:** o cadastro do ministro não tem esse campo, e o CPF repetido na ficha o banco já recusa ("Este CPF já está no cadastro de outra pessoa").
6. **S6-02, o mínimo antes do lançamento: a confirmação.** "Registrar o desligamento" (e o falecimento) não grava mais na hora: pergunta, por exemplo, "Registrar o desligamento de Fulano de Tal (I — a pedido, por escrito), em dd/mm/aaaa?", avisa que a pessoa perde o perfil de ministro e os cargos e que isso não se desfaz pelo sistema, e só grava em "Confirmar o desligamento" (ou "Confirmar o falecimento"). Mudar qualquer campo esconde a pergunta.
7. **A carga inicial** (decisão do presidente de 26/11; `PROJETO.md`, seção 4.1). O COMEP recomeça do zero, sem lista antiga: o nº de registro começa do 1. Até a data de fim (padrão 10/12/2026, inclusive), quem se cadastra entra como associado anterior ao sistema, sem a AGO.
   - **Configurações › Carga inicial dos associados:** a data de fim. Todos da diretoria veem; só a presidência salva.
   - **Na análise do pedido** (em análise, devolvido ou esperando a AGO), o bloco "Carga inicial, até dd/mm/aaaa" com "Aprovar como associado" e a confirmação. Num passo só, os itens ainda não conferidos ficam aprovados por quem aprova, o diretor aceita a ficha (pelos mesmos gatilhos do "Mandar para a AGO": a igreja cadastrada, os itens e a marca de pastor presidente), o associado nasce com o número e o pedido fecha. Antes da confirmação, o aviso de repetido do item 5 (item 8). O item recusado e a falta da igreja cadastrada travam o botão. O "Mandar para a AGO" continua, como botão secundário. O pedido aprovado assim tem o selo "Aprovado na carga inicial".
   - **Depois da data**, o "Cadastrar ministro" mostra "A carga inicial terminou" no lugar do formulário, e o banco recusa o associado anterior ao sistema por qualquer caminho (o cadastro, a aprovação direta, a tabela). O "Registrar aprovação" da AGO, com a data livre, não muda.
   - **Diferença do desenho:** a carga inicial não passou por rodada de desenho (o pedido veio direto do presidente, a uma semana do lançamento). O bloco usa as peças que a análise já tinha (a caixa de confirmação, o selo e o texto de detalhe), com o fundo verde-claro do "aprovado".
   - **Para a operação do dia 03/12:**
     - a data que conta é a da **aprovação** (o presidente confirmou na rodada 38, em 27/11): o pedido enviado até 10/12 e analisado depois cai no fluxo da AGO, a menos que a presidência estenda a data;
     - o número segue a ordem das aprovações (com duas pessoas aprovando ao mesmo tempo, pode diferir um pouco da ordem de chegada);
     - cadastrar antes as igrejas dos ministros esperados poupa o passo mais lento;
     - o serviço de login limita os cadastros por endereço de internet (o número está no plano do lançamento): com 60 pessoas no mesmo Wi-Fi, pedir que usem os dados do celular ou subir o limite no dia.

8. **A revisão do portão** (27/11). Ela aprovou o ramo, com quatro pontos importantes. O I1 (a data que conta) o presidente confirmou como está, na rodada 38; os outros três foram corrigidos aqui:
   - **I3 — a falha não gasta número.** A identidade do banco tirava o número antes de tudo: a tentativa que falhava depois (a pessoa que já tinha número, a marca de pastor presidente que ficou velha com o pedido na AGO, o cadastro recusado depois da data) deixava um buraco na numeração. Agora o número vem de um contador numa linha só (`interno.numeracao_associados`), que volta junto com qualquer falha: os números saem 1, 2, 3..., na ordem das aprovações, sem buraco. Como antes, o número é do banco: não se escolhe e não muda. E a aprovação da carga confere esses dois casos antes de escrever, com a saída na mensagem: "Esta pessoa já é associada do COMEP, com o nº N: não precisa aprovar de novo. Recuse este pedido, com o motivo "Já é associado"." e "A igreja já tem um pastor presidente no COMEP. Use "Tirar a marca de pastor presidente", no item "Igreja e título", e aprove de novo".
   - **I2 — o aviso de repetido também na reunião.** No dia 03/12 todos entram pelo "Quero me associar", e não pelo "Cadastrar ministro". "Aprovar como associado" agora procura antes quem já está no cadastro com o mesmo nome, e-mail ou telefone do candidato (fora ele mesmo): os dois logins da mesma pessoa, ou o ministro que a secretaria cadastrou e que depois fez o pedido. Achou? A confirmação mostra "Já existe no cadastro", com a mesma lista do item 5, e o botão vira "Aprovar mesmo assim". Não trava. **Diferença do desenho:** o aviso não passou por rodada na análise do pedido; usa o texto e a lista aprovados para o "Cadastrar ministro" (decisão de 25/11). A rodada 38 (`inscricoes-ao-vivo`) pode mostrá-lo.
   - **M3:** a regra "o pedido aprovado sem a data da AGO só com o associado da carga inicial" ganhou o teste que pega quem a tirar.
   - **I4 — os textos durante a carga** (os textos aprovados da rodada 38, `meu-pedido-3` e `inscricoes-ao-vivo`, em 27/11). Até a data, o pedido termina na secretaria: o passo 3 é "Você é associado — anterior ao sistema, com o seu número" (no Início de quem pediu, no Meu pedido e na análise), o alto do formulário diz "Até dd/mm/aaaa: quem se cadastra entra como associado anterior ao sistema (Estatuto, Art. 7º, a), sem esperar a assembleia. A secretaria confere e aprova.", a ficha aceita diz que falta a aprovação, o diretor assina "ao aprovar o pedido", e o "Cadastrar ministro" diz até quando. Depois da data, voltam os textos do estatuto, com a AGO.

**O que ficou para depois de 03/12 e por quê:**

- **A lista dos aprovados na carga na primeira AGO** (decisão 39). O presidente decidiu na rodada 38 (27/11): a lista vai à AGO de 28/04/2027 só como informe, para constar em ata, sem votação; ninguém perde o número. Ela sai do cadastro (forma de admissão "Associado anterior ao sistema"); não há tela nova.

- **A readmissão do desligado (o resto do S6-02).** A regra foi decidida pela diretoria em 25/11 e está no `PROJETO.md` (seção 4.2): quem volta pela assembleia fica com o **mesmo número de registro**, e os dados que o processo da LGPD já tiver apagado não voltam. Falta construir o pedido de quem está desligado, a aprovação que reativa o registro e o conserto do engano. A produção começa sem desligados, e a confirmação acima evita o engano até lá.
- **Os achados menores do módulo (S6-06 a S6-10)** seguem a fila da revisão.

**Verificação (26 e 27/11/2026):**

- `npm test`: 808 de 808 em 27/11, com a `main` da segurança (PR #61) junta. tsc e oxlint sem aviso. O build passa, só com o aviso do tamanho do pacote, que já existia.
- Cada teste novo de banco e de unidade foi visto falhando antes da correção e passando depois:
  - `pedido_conferido.test` (S6-01): 4 de 7 falhavam;
  - `pedido_pastor_presidente.test` (S6-03): 6 de 8;
  - `troca_igreja_futura.test` (S6-05): 2 de 3;
  - `financeiro_so_o_nome.test` (S6-04): 10 de 13; os 3 que passam são as guardas do que não podia mudar (a secretaria e a presidência lendo o cadastro, e o caixa com o nome de quem lançou e de quem autorizou);
  - `cadastro_parecidos.test` (o aviso de repetido): 6 de 6;
  - `carga_inicial.test` (a carga inicial): 6 de 7; o que passava é a guarda de que nada é aprovado sem a AGO fora da carga;
  - na unidade, o `parecidos.test`, o `nomes.test` (com o nome de quem pediu o empréstimo, no Patrimônio) e o `cargaInicial.test`.
- Quatro testes antigos esperavam a regra antiga do S6-04 (a tesouraria lendo a lista de associados) e foram acertados à decisão: `cadastros`, `conselho_fiscal`, `financeiro` e `revisao_fase3`.
- **Com os outros ramos que já estão no comep-teste** (a segurança, o código e as regras da regularização), todos os testes de banco foram rodados juntos numa cópia: as migrações não se atrapalham. No merge do segundo, dois arquivos conflitam, e ficam as duas partes: o `testes/banco/ambiente.ts` (os dois ramos mudam o fim do `criarBanco`) e este documento (as duas seções entram no mesmo ponto).
- **As 6 migrações no comep-teste** (27/11): o `db push` aplicou só as 6, e a lista seguinte mostra o local e o remoto iguais. O `db advisors` continua só com o aviso conhecido (`auth_leaked_password_protection`). A data da carga inicial lá é 10/12/2026.
- **O ponta a ponta**, só os specs mexidos, no build local contra o comep-teste:
  - **visto falhar no build de antes** (a `main`, com as migrações novas), cada um no passo novo: `pedido` (2 de 2: o "Tirar a marca de pastor presidente" e o "Aprovar como associado" não existiam), `portal-ministro` (a troca para daqui a 10 dias ainda tinha o "Aprovar troca"), `cadastros` (sem o aviso "Já existe no cadastro"), `financeiro` (a tesouraria não achava o pagamento conferido), `conselho-fiscal` (a resposta aparecia como "— tesouraria") e `patrimonio` (o Conselho Fiscal via "—" no "Pedido por");
  - **verde no build novo**, no computador: `pedido` 3 de 3, `financeiro` 2 de 2 e `conselho-fiscal` 2 de 2; em `portal-ministro`, `cadastros` e `patrimonio`, todos os testes deste ramo passaram (2 de 3, 4 de 5 e 3 de 4). Os 3 que falharam criam uma igreja sem documentos e esperam vê-la regular: com a migração das regras da regularização, já aplicada no comep-teste, ela abre suspensa. É do ramo das regras, que traz o acerto;
  - **verde no celular**, só os testes mexidos: `pedido` 2 de 2, e 1 de 1 em `portal-ministro`, `cadastros` e `patrimonio`;
  - o teste da carga inicial muda a data e a devolve no fim: conferida no banco depois das rodadas, continua 10/12/2026.
- **As fotos** do construído (computador e celular, claro e escuro) ao lado do aprovado: a análise do pedido com o bloco da carga inicial e a pergunta, as Configurações, o "Cadastrar ministro" (o passo 1, o aviso de repetido e a carga terminada), as perguntas do desligamento e do falecimento e as Correções pedidas com a troca futura. Tiradas sem gravar nada no banco.

## Revisão permanente, bloco 14: o que entra antes do lançamento (ainda na versão 5.5.0-teste.19)

O revisor permanente revisou as Configurações, os Perfis de acesso, a Auditoria e o Conselho Fiscal (27/11/2026). Três achados precisam entrar antes do lançamento de 03/12: dois foram corrigidos no banco e o terceiro vai pelo roteiro do dia. Cada correção tem o seu teste em `testes/banco/revisao_bloco14.test.ts`, que falha sem a migração dela. Sem tela nova.

**O CPF e a filiação não vão em claro para a auditoria pelo pedido de correção** (S9-03, LGPD; migração `20261127113000_auditoria_mascara_correcao_e_push.sql`): a auditoria já mascarava o CPF e os nomes da mãe e do pai quando a secretaria grava na ficha (revisão da Fase 3). O pedido de correção desses três dados guarda o dado de hoje, o pedido e a frase com os dois, e ia inteiro. Agora os três vão como "(protegido)". A auditoria mostra que houve o pedido, de quem, de que dado e como foi respondido, não o valor. O pedido em si continua inteiro para a secretaria e para quem pediu. O endereço e as duas chaves do aviso no aparelho também passam a ir mascarados (S9-13). O que já tinha entrado na auditoria fica: só no banco de teste, com dados de mentira.

**O código de acesso gerado antes do perfil deixa de valer** (S9-02; migração `20261127113100_codigos_arquivados_ao_dar_perfil.sql`): o código de quem é da diretoria ou do Conselho Fiscal, só a presidência gera (revisões das fases 1 e 2), mas a regra só era conferida na hora de gerar: o código feito antes de a pessoa ganhar o perfil continuava valendo os 7 dias. Agora, quando a pessoa passa a ter perfil da diretoria, do Conselho Fiscal ou de administrador técnico, ou um mandato, os códigos dela ainda não usados são arquivados (nada se apaga), e a presidência gera o novo. A regra continua num lugar só, a geração, que pega a mesma trava por pessoa que o perfil, para não haver corrida.

**A cobrança começa em janeiro de 2027** (S9-01; decisão de 26/11/2026): o sistema não tinha data de início, e um clique em "Gerar cobranças do exercício" cobraria dezembro de 2026 de quem entrar na reunião e desde abril de quem tem data antiga. Sem migração (ela mudaria os testes do Financeiro, que o ramo de Ministros também muda): o `docs/lancamento.md` ganhou o passo, com o bloco SQL que o Claude Code roda na produção antes de abrir o Financeiro. Ele arquiva os 9 valores de 01/04/2026, lança os mesmos valendo em 01/01/2027 e não muda nada se não achar os 9. O teste `testes/banco/lancamento_cobranca_janeiro.test.ts` roda o mesmo bloco, lido do roteiro. A confirmação no botão vem com a tela `fin-lancamento` da rodada 38.

**O roteiro do dia** (`docs/lancamento.md`, seção 2): seis passos, nesta ordem. Primeiro o presidente e o administrador técnico, pelo dono do banco (o administrador técnico nunca pela tela). Depois a cobrança em janeiro. Depois o perfil e só então o código. Sai o registro da diretoria com a ata. Antes do primeiro login, a conferência das duas migrações. E o Conselho Fiscal só aprova os meses sem movimento depois do saldo inicial.

**Verificação (27/11/2026):** os testes novos, rodados antes das correções, falham pelos motivos certos. No bloco 14, 7 dos 11 falham (os 4 que passam são os controles do que não muda), e cada migração sozinha derruba só os seus. No roteiro, com o bloco estragado (a data trocada para dezembro), 3 dos 5 falham. Com as correções, 11 de 11 e 5 de 5.

- `npm test`: 770 de 770; tsc e oxlint sem aviso; o build passa.
- No comep-teste: as duas migrações aplicadas e conferidas no histórico. Elas só trocam funções e criam gatilhos, sem mexer em dado. Sem ponta a ponta, porque nenhuma tela mudou.

### O portão do bloco 14 (27/11/2026)

O revisor do portão aprovou o ramo com três pontos importantes e alguns menores. Dois são deste ramo e foram corrigidos na migração `20261127170000_recusa_sem_o_dado_e_anual_so_com_valor.sql`, com os testes em `testes/banco/portao_bloco14.test.ts`. O terceiro é da junção com o ramo da correção com prova: quem entrar por último ajusta o teste do S9-03 à função de pedir a correção com o anexo.

**O motivo da recusa também é protegido** (LGPD): ao recusar a correção do CPF ou da filiação, a secretaria pode escrever o dado no motivo. Agora o motivo também vai como "(protegido)" para a auditoria. O aviso da recusa (o sino e a notificação no celular, que aparece na tela bloqueada) diz que o pedido foi recusado e que o motivo está em "Meu perfil › Correções", sem o motivo. Quem pediu lê o motivo inteiro na tela dos pedidos. O aviso se corrige num gatilho da tabela de avisos, e não na função que responde, porque essa função também muda no ramo da correção com prova.

**De janeiro a março de 2027, só o plano mensal** (decisão de 27/11/2026): sem valor anual em vigor no exercício, o sistema recusa o plano anual. A geração cobra como mensal quem tinha escolhido o anual antes. O anual volta sozinho no exercício de abril de 2027, que já tem o valor.

**Os menores:** o roteiro manda dar todos os perfis da pessoa antes de gerar o código, porque um segundo perfil ou um mandato arquiva também o código já gerado. A mensagem do bloco da cobrança, rodado duas vezes, diz que o passo provavelmente já foi feito. E há testes para o arquivamento dos códigos com os perfis secretaria, presidência e administrador técnico e com o mandato que já acabou: tirar cada caso do gatilho faz o teste dele falhar.

**Verificação:** sem a migração nova, 6 dos 16 testes do portão falham pelos motivos certos. Passam os 4 controles e os 6 do arquivamento dos códigos, que se provaram estragando o gatilho de antes de dois jeitos (sem os três perfis; sem a data do mandato): cada um dos 6 falha em pelo menos um deles. Com a migração, 16 de 16. O teste do S9-03 passa a esperar o motivo protegido.

- `npm test`: 786 de 786; tsc e oxlint sem aviso; o build passa.
- No comep-teste: a migração do portão aplicada e conferida no histórico. Ela só troca funções e cria um gatilho, sem mexer em dado. Sem ponta a ponta, porque nenhuma tela mudou.

## Entrega 5.5.19 — A correção com o documento e a igreja muda os ministros (rodadas 33, 35 e 36; versão 5.5.0-teste.21)

As rodadas 33, 35 e 36 foram aprovadas em 25/11/2026, com as 6 respostas do presidente (`PROJETO.md`, seção 11.6). O
ramo é `fase-5.5/igreja-correcao-lancamento`. Quatro migrações, uma por assunto:
`20261126160000_correcao_com_prova.sql` (o anexo da prova), `20261126160100_aviso_ativacao_igreja.sql` (o aviso da
igreja ativada), `20261126170000_igreja_edita_ministros.sql` (a igreja muda direto) e
`20261126170100_correcao_email_sem_o_de_hoje.sql` (o S5-05 da revisão das telas gerais).

**O que entrou no banco:**

- **O anexo da prova** (`pedidos_correcao_anexos`, com `interno.aplicar_padroes`, RLS e testes): o documento de cada
  pedido, o tipo (lista fechada), o balde, o `apagar_em` e o `apagado_em`. O dado que exige prova (o nome, o CPF, a
  filiação e o título pedido pelo próprio ministro; o nome e o CNPJ da igreja) só sai com o anexo certo: no balde, na
  pasta de quem pede, enviado por ele, não usado antes, e de um documento que serve para aquele dado.
- **O balde `correcoes`** (privado, 10 MB, PDF e imagens): cada um envia só na própria pasta; abrem só a secretaria e
  a presidência, e só até `apagar_em`; ninguém sobrescreve nem apaga pelo aplicativo.
- **A resposta** marca `apagar_em` (30 dias) nos anexos do balde `correcoes`; no aceito da igreja, o cartão CNPJ (e a
  ata) entra em Documentos da igreja, conferido.
- **A igreja muda direto** (`igreja_editores`, `mudancas_igreja`, `titulos_pessoa.suspenso_em`,
  `vinculos_igreja.filial_id`): as 6 funções de quem preside e do secretário com o acesso, o acesso do secretário
  (até 2, com as condições e o fim do mandato), a tabela da secretaria e o "Desfazer" com o motivo, o título suspenso
  (vota, não é votado) e o `historico_dos_meus_dados` do ministro.
- **A função `apagar-anexos`** (Edge Function) e o `scripts/ligar-apagar-anexos.mjs`: veja a seção 11.6 do `PROJETO.md`
  e o `docs/lancamento.md`.
- **O S5-05** (revisão das telas gerais, 27/11/2026): o pedido de correção do e-mail não guarda mais o e-mail de hoje
  (`valor_atual` vazio e a frase sem ele), por um gatilho antes de gravar, e os pedidos antigos perderam o valor. Quem
  preside lê os pedidos da igreja e não pode ler o e-mail do ministro (ele vê só o nome, o telefone, o nº, o título
  e a função). A tela mostra "(o de hoje não aparece aqui)"; a secretaria vê o e-mail na ficha.

**As telas** (cada uma no claro e no escuro, no computador e no celular):

- **Igrejas › Para conferir** ganha 3 subfunções com a contagem: Igrejas novas, Documentos e **Correções da igreja** (os
  pedidos da igreja em cartões, com o "Os dígitos do CNPJ conferem").
- **Conferir a correção** (da igreja e do ministro): o pedido, "O que o sistema já conferiu", os itens obrigatórios
  "Confira no documento" e o documento aberto ao lado, sem baixar, com a marca "Só para conferir" (o pdf.js 6.5.438,
  carregado só nessas telas e fora do que o aplicativo guarda no aparelho).
- **Ministros › Correções pedidas**: o pedido com documento leva a "Conferir"; **Ministros › Mudanças das igrejas**
  (novo, só secretaria e presidência): os 3 números, a busca, a tabela e o "Desfazer".
- **Minha igreja › Dados**: o "Pedir correção" abre o pedido com o cartão CNPJ anexo; "Esperando a secretaria",
  "Corrigido em"; a lista "Os pedidos de correção da igreja".
- **Minha igreja › Ministros**: a lista à esquerda e o ministro à direita (título, consagração, função, ponto,
  suspender, devolver, saiu da igreja), "Quem muda o quê" e "Quem edita". O secretário com o acesso vê só esta aba.
- **Meu perfil › Correções**: o pedido com o documento anexo e o quadro "Que dado pede documento"; **Meu perfil ›
  Privacidade**: "Quem mexeu nos meus dados", com a frase completa e o "Algo errado? Pedir correção".

**O que ficou de fora e por quê:**

- **"Chegou à igreja: vincular"** (pergunta 4): depois do lançamento.
- **Divergências pequenas do desenho**, a decidir na homologação: o topo da igreja continua o aprovado em
  `minha-igreja-2`; no celular, o "Qual dado" continua no Meu perfil › Correções (sem ele não há como escolher o dado);
  no celular, o ministro aberto mostra também "Mudar a função" e "Saiu da igreja"; o "Quem mexeu" é uma seção da aba
  Privacidade (o sino leva para lá), não uma página própria; no CNPJ não aparece a linha da ata ("aqui não precisa"),
  porque o banco não aceita ata no pedido do CNPJ.
- **Sem fazer na entrega** (✘ nos pares): o painel "No sino" na Minha igreja › Dados e a linha "Só a grafia..." no
  cartão da fila. Os dois entraram depois, com as correções do portão (abaixo).

**Verificação** (27/11/2026):

- `npm test` (PGlite e unidade): 832 de 832. Cada teste novo foi visto falhar antes do código: o anexo da prova, a
  igreja muda direto (16 de 16 falhando sem a migração), a rotina de apagar (`apagarAnexos.test.ts`), o S5-05 (o pastor
  lia o e-mail de hoje; com a mutação "sem o update", 1 falha) e as frases do "Quem mexeu". `tsc -b`, oxlint e
  `vite build` sem erro.
- **No comep-teste** (com a trava, das 10h43 às 14h24):
  - `migration list` mostrou que faltavam as 4 deste ramo. O `db push` foi por uma pasta temporária, com cópias das 10
    migrações que só o remoto tinha (de outros ramos), sem nada em comum com estas 4. Antes, o PGlite com as 80
    migrações juntas passou: 50 de 50 nos testes deste ramo e 15 de 15 nos da credencial. Depois, a lista mostra as
    duas colunas iguais;
  - `db advisors`: só o WARN que já se conhecia (`auth_leaked_password_protection`);
  - a função `apagar-anexos` publicada e ligada (`scripts/ligar-apagar-anexos.mjs`: o segredo, o Vault e a rotina
    `30 6 * * *`, 03h30 em Parauapebas). Rodada uma vez: 200, nada a apagar. Sem o cabeçalho, ou com o segredo
    errado: 401.
- **O ponta a ponta**, só os specs das telas mexidas (`presidente-igreja`, `correcao-anexo` novo, `portal-ministro` do
  pastor presidente e `portal` da Privacidade):
  - **vermelho** contra o build da `main`: os 5 falham, cada um na tela que ainda não existia;
  - **o verde achou 3 defeitos de verdade**, corrigidos com o teste antes:
    - a Minha igreja não buscava de novo depois do pedido (o "Esperando a secretaria" não aparecia na volta);
    - o "Pedir correção" do ministro, aberto logo depois de salvar o título, sumia quando a busca terminava;
    - os "Desfazer" das Mudanças das igrejas não tinham nome próprio para o leitor de tela;
  - **verde** no build do ramo, no computador e no celular: os 8 testes mudados.
- **As fotos**: 40 pares do aprovado ao lado do construído (as 10 telas, computador e celular, claro e escuro),
  olhados um a um. Eles acharam mais 5 ajustes, feitos depois do verde e conferidos numa página local, porque não
  mudam nenhum seletor do ponta a ponta:
  - o espaço da contagem no submenu ("Documentos (7)");
  - o "Dar o acesso" sem ninguém para escolher;
  - o "Cancelar" centrado no celular;
  - "Ele recebe no sino" com maiúscula;
  - o documento logo depois do pedido, no Conferir do celular.

  Os 2 pedidos criados para as fotos foram recusados no fim.

**As correções do portão** (27/11 e 28/11/2026; migração `20261127190000_portao_da_correcao_com_prova.sql`). O
portão aprovou com correções. Entraram:

- **O título suspenso pela igreja não muda pela correção** (I-1):
  - o ministro não pede a correção do título enquanto durar a suspensão;
  - a secretaria não aceita o pedido antigo;
  - "O sistema já conferiu" mostra "O título está suspenso pela igreja: recuse o pedido".
- **As travas da rotina de apagar** (I-2):
  - nada de ".." no caminho do anexo, nem no envio ao balde nem no registro;
  - o nome do arquivo no aparelho não é guardado: fica o nome do documento (`cnh.pdf`, por exemplo), porque o nome
    podia trazer o CPF;
  - a marca de apagado vale só para o que o Storage confirmou que saiu;
  - a falha da rotina avisa o administrador técnico e a secretaria, só com os números e uma vez por dia;
  - a rotina inteira foi para `supabase/functions/apagar-anexos/rotina.ts`, com teste no Node (um Supabase de mentira:
    o segredo, os lotes, a falha do Storage, a marca e o aviso).
- **As duas telas que tinham ficado sem fazer** (I-3):
  - o painel **"No sino"** na Minha igreja › Dados (rodada 33). Ele mostra até 2 avisos das correções desta igreja,
    dos últimos 30 dias, com "hoje, 09:15" e a marca "não lido". No celular, vem antes dos campos e mostra 1 aviso.
    Vem de uma função própria (`avisos_das_correcoes_da_igreja`), que só devolve os avisos de quem pede;
  - a nota **"Só a grafia: …"** no cartão da fila, quando o nome novo da igreja muda só no acento ou nas maiúsculas.
- **Os menores:**
  - o pastor que preside não descobre, pela mensagem de erro, o e-mail que o ministro pediu;
  - o PDF com mais de 20 páginas avisa que aparecem só as 20 primeiras;
  - testes novos para regras que já existiam:
    - o acesso do secretário acaba com a igreja irregular, o secretário desligado, o mandato que acabou e a cobrança
      em atraso;
    - ninguém da secretaria desfaz a mudança do próprio cadastro;
    - o aviso da ativação vai só para a igreja que vinha de "em análise".

**Verificação das correções do portão:**

- **Cada teste novo foi visto falhar antes do código.** As mutações do portão foram refeitas, e todas são pegas, menos
  uma: a M51 ("o aviso vai mesmo sem quem cadastrou") é equivalente, porque o envio do aviso já ignora a pessoa nula.
- `npm test`: 852 de 852. `tsc -b`, oxlint e `vite build` sem erro.
- No comep-teste (com a trava, 28/11):
  - o `--dry-run` mostrava só a `20261127190000`; o `db push` a aplicou, e a lista seguinte mostra as duas colunas
    iguais;
  - `db advisors`: só o WARN que já se conhecia;
  - a função `apagar-anexos` de lá continua a de 26/11, que funciona com esta migração. A nova (a `rotina.ts`) é
    publicada com o sim do responsável.
- **O ponta a ponta**, no build da integração do lançamento (este ramo junto com os outros), contra o comep-teste:
  - **visto falhar:** o teste do D-10 (a resposta chega no sino), no build de antes do portão (076f153), caiu no
    passo novo, porque o painel "No sino" não existia. O resto do teste passou;
  - **verde:** o D-10, o `correcao-anexo` e o cadastro da igreja (`cadastros`), no computador e no celular.
- **As fotos** do aprovado ao lado do construído (computador e celular, claro e escuro): a fila com a nota "Só a
  grafia" e a Minha igreja › Dados com o "No sino". O painel e a nota estão iguais ao aprovado. A moldura da igreja
  continua a de `minha-igreja-2`, como antes. O pedido criado para as fotos foi recusado no fim.
- **O ponta a ponta achou dois testes deste ramo desatualizados**, na integração com os outros ramos do lançamento:
  - o `cadastros.spec.ts` não marcava a natureza jurídica, que o S7-02 (a) deixou obrigatória (o `ajuda.ts` e o
    `regularizacao.spec.ts` já marcavam);
  - o `correcao-anexo.spec.ts` procurava o visor pelo nome do arquivo no aparelho, que agora não fica guardado: o
    visor mostra "cnh.png". O teste passou a conferir também que o nome do aparelho não aparece.

## O "Em breve" do lançamento (em-breve-2, rodada 38; ainda na versão 5.5.0-teste.19)

O lançamento de 03/12/2026 leva Ministros e as inscrições, Igrejas, o Financeiro com o caixa e as Minhas mensalidades, o Conselho Fiscal, a Auditoria, os Perfis de acesso, as Configurações, Meu perfil e Minha igreja. O resto ainda não entra. A rodada 37 propôs rótulos e um interruptor e foi reprovada; a rodada 38 (`em-breve-2`, aprovada pelo presidente em 27/11/2026) ficou com o mais simples:

- **O menu e o Início mostram todos os módulos**, como se estivessem prontos, sem rótulo e sem interruptor em Configurações. O módulo que ainda não entrou abre só a página "Em breve": o ícone e o nome do módulo, "Em breve", a frase "Esta parte do sistema está sendo preparada e chega numa próxima atualização." e o botão "Voltar ao Início" (no celular, o botão cheio, com a casinha). Quem digita o endereço de qualquer tela de dentro do módulo cai na mesma página; quem não tem o perfil continua vendo "Sem acesso". Nessa página o menu fica o curto (Início, o módulo e Meu perfil), sem as funções do módulo.
- **Quem decide é o campo `pronto` de cada item do menu** (`src/componentes/menu.ts`, agora obrigatório). Para liberar um módulo, ele passa a `true` numa atualização do sistema. Ficam "Em breve": Minha credencial e Credenciais, Assembleias, Votações, Eventos, Patrimônio, Comissões, o Mural, a Diretoria e o Painel da presidência. Nenhuma tela foi apagada: o código dos módulos continua lá. A página "Em construção", que nenhum item usava, saiu.
- **Relatórios, Comunicação, Educação e Assessoria** (desenhados nas rodadas 16 a 26) entram no menu agora e abrem o "Em breve". O nome e o ícone são os dos desenhos aprovados. Quem vê cada um é decisão do construtor, tirada dos desenhos (a confirmar): os Relatórios e a Comunicação são da diretoria, a Educação é de todos e a Assessoria é do pastor presidente e da diretoria.
- **A parte de uma tela pronta que ainda não chegou:** em Meu perfil › Segurança, a digital mostra "Em breve" ("Por enquanto, entre com o seu e-mail e a sua senha."), ao lado de "Os aparelhos em que você entrou", com a data e a hora da entrada e o botão "Sair de todos os outros aparelhos". A troca da senha continua embaixo. Saíram "As regras" da digital e o link para "Como funciona a digital" (a página continua no endereço).
- **O site:** a página da diretoria se chama "Diretoria e Conselho Fiscal" ("Quem conduz o COMEP no mandato atual."). Enquanto a diretoria não for registrada no sistema (os perfis vão à mão no lançamento), ela mostra "A diretoria do COMEP · Em breve", com o botão "Falar com a secretaria pelo WhatsApp" (o número de Configurações › Dados do COMEP; sem número, o botão não aparece).

**Os testes.** `testes/unidade/emBreve.test.ts` confere a lista inteira (um item novo no menu faz falhar até alguém decidir), os endereços de dentro, as rotas do `App.tsx` (toda rota de um módulo "Em breve" passa pela área do módulo) e os quatro novos no Início. O `testes/e2e/em-breve.spec.ts` confere as três telas. Os specs dos módulos "Em breve" pulam com `test.skip(emBreve('/assembleias'), ...)`, lendo a mesma lista, e voltam sozinhos quando o módulo entrar: 14 arquivos inteiros e os testes do módulo em outros 4. Enquanto as Assembleias estiverem "Em breve", o menu recolhido fica sem ponta a ponta (o teste usa as Assembleias).

## Perfis de acesso, a tela nova (perfis-2, rodada 38; ainda na versão 5.5.0-teste.19)

A tela aprovada em 27/11/2026 (perfis-2, opção 1, a 32.1 da fila) entra no lugar da tela velha de Administração ›
Perfis de acesso, com as decisões do presidente do mesmo dia e as notas da revisão do bloco 14 (S9-05, S9-06 e
S9-10). Ramo `fase-5.5/perfis-configuracoes`.

**A lista** mostra os perfis dados à mão que estão valendo, com quem deu e quando ("Pr. Fulano, 01/12/2026", ou "na
instalação" quando foi o dono do banco) e o "Até quando". Vêm todos, de mil em mil, sem corte calado (S9-05). Os
perfis automáticos (Ministro e Presidente de igreja) não entram, para não encher a lista com todos os associados. O
Administrador técnico aparece, mas sem o "Tirar" ("Dado na instalação" no lugar): só a IEADESPA o dá e o tira, pelo
banco. Ao lado, o cartão "Por enquanto, tudo à mão". No celular, a lista compacta com a seta, e a linha inteira abre o
"Tirar".

**Dar um perfil** é uma janela no computador e uma tela própria no celular (o "voltar" do telefone fecha). O "Para
quem" acha pelo nome ou pelo e-mail só os associados ativos que já entram no sistema, mostra até 6 e avisa quando há
mais ("Mostrando 6 de 9"). Os perfis são só 4: Presidência, Secretaria, Tesouraria e Conselho Fiscal. O motivo é
obrigatório (de 3 a 500 letras), cresce com o texto e fica na auditoria; a pessoa recebe o aviso no sino.

**Tirar** abre a janela com o que a pessoa perde ("na hora"), o motivo, também obrigatório, e a confirmação. O
próprio perfil não tem o "Tirar". Só a tela esconde: o banco deixa o presidente tirar a própria Presidência quando
outra pessoa também a tem, e barra a última.

**O leitor de tela:** a coluna "Quem deu" é lida "Dado por Fulano, data" ou "Dado na instalação, data"; o motivo diz
que é obrigatório e, quando falta, lê a mensagem de erro junto; com a pessoa escolhida, o "Para quem" deixa de ser o
rótulo de um campo que já não existe; no celular, abrir o "Dar um perfil" leva o foco ao título da tela nova.

**No banco** (testes em `testes/banco/perfis_dados_a_mao.test.ts`):

- `dar_perfil` e `tirar_perfil` (migração `20261127160000_perfis_dados_a_mao.sql`): só a presidência (o mesmo 42501
  para a linha que existe e a que não existe), o motivo obrigatório, só os 4 perfis da tela e só para quem é associado
  ativo com acesso ao sistema; o aviso no sino vai com o nome de quem deu;
- o motivo de dar e o de tirar ficam na tabela e na auditoria, mas a leitura pela tela não os traz (a leitura de
  `perfis_acesso` passou a ser por colunas);
- o Administrador técnico só se dá pelo dono do banco (S9-06), nem pela função nem pela gravação direta; e, pela
  migração `20261128101500_perfis_admin_tecnico_nao_se_tira.sql`, também só se tira por ele;
- **a API só lê `perfis_acesso`** (migração `20261128150000_perfis_so_pelas_funcoes.sql`, do portão): a gravação
  direta da fundação (a presidência inserindo e arquivando) saiu, porque contornava o motivo, os 4 perfis, o login e o
  aviso. Dar e tirar perfil à mão, só pelas duas funções. Os caminhos automáticos (o cadastro, o mandato, a saída do
  COMEP, a retirada do consentimento) gravam por funções do banco e não mudaram. O motivo passa pela mesma limpeza do
  nome e do telefone (`interno.sem_invisiveis`): um motivo só de caracteres que não aparecem é recusado;
- quem sai do COMEP (desligamento ou falecimento registrado) perde na hora os perfis da Secretaria, da Tesouraria e
  do Conselho Fiscal (S9-10); a Presidência também, menos a última, para sempre haver quem dê os perfis. Quem já
  tinha saído antes da migração foi acertado nela.

**O roteiro do lançamento:** como o perfil só vai para quem já entra no sistema, e dar o perfil arquiva os códigos de
primeiro acesso ainda pendentes (S9-02), o passo 3 do `docs/lancamento.md` passou a ser "Primeiro o acesso, depois o
perfil": o código na ficha do ministro (aba Acesso), a pessoa entra e cria a senha, e só então a presidência dá todos
os perfis dela de uma vez, com o motivo. A tela de Perfis não gera código (o `docs/configuracao-login.md` dizia que
sim e foi corrigido).

**Decisões do presidente (27/11/2026) e como ficaram na tela:**

- (Até a issue #102, de 22/12/2026, que pôs a data em todo perfil dado à mão: tela 32.3.)
- O perfil dado à mão fica SEM prazo no lançamento, e a presidência revê a lista em 31/01/2027 (o "até quando"
  obrigatório vem depois). A coluna "Até quando" diz "sem prazo"; no "Dar um perfil", o lugar do "Até quando" diz
  "Sem prazo por enquanto: a presidência revê esta lista em 31/01/2027."; o cartão do lado e a nota do celular dizem
  o mesmo, sem o "com prazo" e o "sai sozinho no dia marcado" do desenho.
- O Administrador técnico saiu do seletor.
- A lista não corta e não traz o perfil Ministro.
- Só a presidência dá e tira (a regra do banco não mudou; as funções novas conferem de novo).

**Decidido em 28/11/2026** (o coordenador; o presidente confere na homologação): o Administrador técnico fica na
lista sem o "Tirar"; o alto da tela no celular fica o do sistema (o seletor de funções e "ADMINISTRAÇÃO / Perfis de
acesso"), e não o "‹ Perfis de acesso" do desenho: divergência aceita.

**Decisões tomadas sem o desenho:** os textos sem "ele" e "dele" (a pessoa pode ser uma irmã: "Lucas perde o acesso
da secretaria na hora", "O que Lucas fez continua guardado, com o nome de quem fez", "A pessoa recebe o aviso no
sino"); o "Continua entrando como ministro" só para quem é associado ativo; as iniciais do avatar passam a pular o
título "Ir." como já pulavam o "Pr." (o desenho: Ir. Lucas Moraes = LM), no sistema todo; o código de acesso não
está na linha (como no desenho): continua na ficha do ministro.

**Verificação (27 e 28/11/2026):**

- os testes do banco, escritos antes: vermelho 21 de 21 (as funções não existiam), verde 21 de 21; cinco mutações da
  migração, e cada uma derrubou de 1 a 8 testes;
- a unidade: `perfisAMao.test.ts` e `iniciaisDe`, vistos falhar antes;
- o Administrador técnico sem o "Tirar": o teste do banco falhou antes da migração 20261128101500 (20 de 21) e passou
  depois; o `tiraPelaTela` foi visto falhar antes;
- o portão (28/11/2026) aprovou com correções: os testes novos da gravação direta e do motivo só de invisíveis
  falharam (6 de 27) antes da migração 20261128150000 e passaram (27 de 27) depois; duas mutações (a saída do COMEP
  sem a Secretaria; a gravação direta aberta de novo) derrubaram 1 e 3 testes novos. Os 7 arquivos de testes do banco
  que gravavam direto como presidência passaram pelas funções;
- a reconferência do portão (28/11/2026) aprovou com correções: este roteiro do lançamento, esta seção, as
  pendências abaixo e o teste do presidente que tira a própria Presidência quando há outra (a mutação que proíbe
  tirar o próprio perfil o derruba);
- o `npm test` inteiro, depois da junção com a `main` do lançamento (o PR #63) e do teste da própria Presidência: 1029 de 1029; `tsc -b`, oxlint e o
  build sem erro;
- o ponta a ponta, no build local contra o comep-teste, só os specs mexidos, no computador e no celular: o
  `perfis.spec.ts` falhou no build de antes de cada mudança (a tela nova: 4 de 4; o Administrador técnico: 2 de 2; o
  leitor de tela e o foco: 3) e passou no build seguinte (no último, 3 testes nos dois tamanhos, 12 de 12 com os 6 de
  preparo); "nenhuma tela da diretoria fica mais larga", 2 de 2;
- os pares aprovado × construído no claro e no escuro, no computador e no celular. Deles saíram duas correções: a
  etiqueta "Administrador técnico" cobria o "Quem deu", e o motivo, no celular, escondia o começo do texto;
- as migrações 20261127160000, 20261128101500 e 20261128150000 estão aplicadas no comep-teste.

**Pendências declaradas** (do portão e da reconferência):

- **O motivo de DAR não aparece em nenhuma tela** (o M-4 do portão). A API não lê a coluna, de propósito, e a
  Auditoria só abre "O que mudou" na alteração: a criação do perfil mostra só "Criação · Perfis de acesso · Secretaria
  de Fulano". O motivo está guardado (`auditoria.dados_depois`), mas a presidência não o lê na revisão de 31/01/2027
  sem ir ao banco. O motivo de tirar aparece.
- **Faltam duas provas nos pares** (o M-8): as fotos do "Dar um perfil" no celular estão roladas (não mostram o
  voltar, o título e o "Para quem"), e nenhuma mostra o "Continua entrando como ministro." (a pessoa do par não é
  associada ativa). As fotos pedem o comep-teste, que esta correção não usou.
- **Uma pendência menor na limpeza dos caracteres que não aparecem** (a reconferência), na função de 25/11/2026, de
  fora deste ramo: registrada à parte, para uma entrega própria.

## Desempenho para o 03/12 (ainda na versão 5.5.0-teste.19)

No dia 03/12, de 30 a 60 ministros se cadastram ao vivo. Três chamadas feitas a cada troca de tela ficaram mais
leves, **sem mudar o resultado de nenhuma**. Ramo `fase-5.5/desempenho`, migração `20261128203000_desempenho.sql`
(as duas funções com `create or replace`; as permissões, o dono e o `search_path` vazio continuam os de antes).

- **O sino não espera a trava dos avisos do dia** (`interno.minhas_notificacoes`):
  - antes, todo sino chamava `gerar_avisos_do_dia`, que pega uma trava do banco inteiro antes de ver se o dia já foi
    gerado: os sinos passavam um de cada vez, e, enquanto alguém gerava os avisos, todos esperavam;
  - agora o sino só tenta gerar quando o dia ainda não foi gerado, e sem esperar (`pg_try_advisory_xact_lock`): se
    outra conexão está gerando naquele instante, ele devolve o que já existe, e os avisos do dia aparecem na próxima
    busca do sino;
  - a geração não mudou: com a trava, ela confere o dia de novo, para não gerar em dobro. A rodada do envio ao
    celular continua esperando a trava.
- **A situação das igrejas** (`interno.situacao_das_igrejas`, na lista das igrejas, na Central de regularização e no
  número de suspensas do menu): o "em dia" passa a ser calculado só para os ministros ativos com vínculo atual, depois
  da junção com os associados (antes, para cada vínculo atual). As mesmas linhas e os mesmos números.
- **O número dos pedidos de associação para analisar** (no menu de Ministros e inscrições e no Início): o app pede só a
  contagem ao banco (`contarPedidosParaAnalisar`), em vez de baixar a lista inteira com as pessoas e os itens. Se a
  contagem não vier na resposta, o número fica em branco, nunca zero.

**Verificação (28/11/2026):**

- os testes do banco (`testes/banco/desempenho.test.ts`, 16):
  - o sino e a situação das igrejas, comparados num banco **antes** e **depois** da migração:
    - o sino com 120 avisos fictícios (arquivados, lidos e mais que o teto de 100) e os limites nulo, zero, negativo,
      pequeno, o teto e acima dele;
    - a situação com 8 ministros fictícios em situações diferentes, uma igreja sem ministro e os documentos
      pendente, arquivado, conferido e recusado;
  - a trava só na primeira chamada do dia, também com o dia marcado no futuro;
  - os atributos das duas funções;
  - a tesouraria e quem não tem perfil sem a situação das igrejas (42501);
  - a contagem dos pedidos por perfil, igual à lista de antes;
- contra a versão da `main` (sem a migração), 3 desses testes ficam vermelhos: as chamadas seguintes do sino, que
  pegavam a trava; as chamadas do "em dia"; e a guarda de que o sino só tenta a trava;
- as 10 mutações da migração que o portão achou vivas (a igreja sem ministro sumindo da lista, os documentos
  arquivados ou já conferidos contados, a tesouraria vendo a situação, o dia no futuro contado como gerado, a geração
  forçada, os avisos arquivados no sino, o teto do limite, e as funções sem o `search_path` vazio) derrubam agora 1
  teste cada;
- o ponta a ponta `menu-modulo.spec.ts` confere o número ao lado de "Pedidos de associação" e o do Início contra o
  "Esperando" da fila ao vivo de Ministros ("Os números de hoje": os pedidos enviados, sem os que voltaram com
  pendência); roda na verificação do PR;
- o `npm test` inteiro (1045 de 1045, rodado às 22h30 de Belém), o `tsc -b`, o oxlint e o build sem erro. O ramo traz a correção dos
  testes do banco no fuso de Belém (o mesmo commit do ramo `fase-5.5/e2e-estavel`), sem a qual 2 testes caíam das 21h
  à meia-noite;
- no comep-teste, a migração foi aplicada em 28/11/2026. Ficou provado o "antes" do sino: com a trava presa por outra
  conexão, o sino antigo esperou até ela soltar. A contagem do "em dia" na forma nova também foi medida, mais leve que
  a antiga.

**Pendências declaradas:**

- **O "depois" do sino com duas conexões ainda não foi provado no comep-teste:** o dia não gerado, uma conexão
  segurando a trava e o sino de outra voltando na hora, sem gerar. O banco local de teste tem uma conexão só, e o
  comep-teste estava sobrecarregado na noite de 28/11. A prova está pronta para quando ele voltar ao normal.
- Os specs `menu-modulo` e `portal` rodam na verificação do PR.
- As propostas restantes de desempenho ficam registradas à parte.

## Configurações em cartões (configuracoes-2, rodada 38; ainda na versão 5.5.0-teste.21)

A tela aprovada em 27/11/2026 (configuracoes-2, a 32.2 da fila) entra no lugar da página longa de Administração ›
Configurações. Ramo `fase-5.5/configuracoes-2`.

**O início** tem um cartão por assunto, cada um com o ícone, o nome e um resumo do que está guardado: Dados do COMEP,
Pagamentos, Carga inicial dos associados, As listas, Mensalidade e vencimentos, Regras do estatuto e Assembleias e
reuniões. A tesouraria e a presidência veem também o cartão Contas e categorias do caixa. O que falta preencher fica
em laranja: o aviso no alto ("Falta 1 coisa: …") e o "Falta preencher" no cartão. Embaixo, a nota de que não há
interruptor de módulos. No computador, 3 cartões por linha. No celular, uma lista só, com a seta ou a situação, sem
o aviso e sem a nota, como no desenho.

**Cada cartão abre a sua página** (`/configuracoes/dados`, `/pagamentos`, `/carga-inicial`, `/listas`,
`/mensalidade`, `/regras`, `/assembleias` e `/caixa`). No computador, a página põe o seu nome no fim da trilha do alto
("Início › Administração › Configurações › Dados do COMEP"). No celular, a seta volta ao início das Configurações; o
alto continua o do sistema (a divergência aceita em 28/11/2026 nas telas da rodada 38).

- **Dados do COMEP:** o nome, a sigla, o CNPJ, a sede, o WhatsApp da secretaria, o e-mail, o Instagram, o YouTube e a
  reunião mensal, com a prévia do rodapé do site (no computador), que muda enquanto se escreve. Mudam a secretaria, a
  presidência e o administrador técnico, como no banco; quem só vê encontra os campos travados e o aviso. O logotipo
  aparece com o símbolo provisório e "Em breve". No celular, uma coluna só: os campos, o logotipo e, no fim, o Salvar
  (sem a nota e sem a prévia).
- **As listas:** os títulos de ministro e os bairros, cada item com quantos o usam ("14 ministros", "nenhuma
  igreja"), os 6 mais usados primeiro e o "Ver os N". O nome do item abre a mudança (nos títulos, também a posição nas
  listas de escolha; a posição 0 vale). Arquivar pergunta antes; no celular, fica dentro da mudança. No celular, uma
  lista de cada vez.
  Ao lado, "Para que servem" (no computador).
- **Pagamentos:** "Em breve" até a fin-lancamento, sem o "Falta preencher". A chave PIX e a conta nunca vão para a
  `dados_comep`, que o visitante lê.
- **As outras páginas** usam as seções que já existiam: a carga inicial; a mensalidade e os vencimentos (os valores,
  a taxa de inscrição e o dia); as regras do estatuto (o mandato, o Conselho Fiscal, as faltas e o prazo do pedido de
  AGE, e onde ficam os prazos da regularização); as assembleias e reuniões (os meses e o dia da AGO, a convocação, a
  2ª chamada e a reunião mensal); o caixa.

**O site:**

- **O nome e a sigla** dos Dados do COMEP aparecem em três lugares: no alto do site, no título da página inicial e no
  rodapé. Enquanto os dados não chegam, o site mostra os de hoje.
- **O rodapé** tem as linhas da prévia: o nome, o WhatsApp e o e-mail, e a reunião. No fim, vêm a frase de sempre e o
  CNPJ, quando estiver preenchido.
- **O "Fale com o COMEP"** só mostra o que está preenchido. Antes, o vazio aparecia como "—". Sem nada preenchido, a
  seção some.

**No banco** (migração `20261128210000_configuracoes_nome_e_listas.sql`, testes em
`testes/banco/configuracoes_inicio.test.ts`):

- o nome e a sigla do COMEP viram colunas da `dados_comep`, com os valores de partida ("Conselho de Ministros
  Evangélicos de Parauapebas" e "COMEP"), de 3 a 120 e de 2 a 20 letras, e com a mesma limpeza do nome das pessoas
  (`interno.sem_invisiveis`): um nome só de caracteres que não aparecem é recusado. Quem muda é quem já mudava os
  outros dados;
- `uso_das_listas()` conta quantos usam cada item das listas que não foi arquivado. No título, conta os associados
  ativos cujo título atual (o último) é aquele. No bairro, conta as igrejas que não foram arquivadas. Só quem abre as
  Configurações pode chamar (o mesmo 42501 para os outros e para o visitante).

**Para o presidente confirmar** (padrões aceitos pelo coordenador em 28/11/2026):

1. O logotipo fica "Em breve" neste ramo (ainda não há onde guardar o arquivo).
2. O nome e a sigla entram como colunas novas, com os valores de partida e os limites acima.
3. O telefone e o Facebook saíram da tela, e as colunas ficam no banco. O site ainda mostra os dois se estiverem
   preenchidos, e ninguém mais os muda pela tela.
4. O cartão Pagamentos fica "Em breve", sem o "Falta preencher".

**Diferenças do desenho** (para o presidente confirmar):

1. **A prévia "Como aparece no site" segue o desenho, mas o rodapé de verdade, não.** A prévia é o bloco vermelho do
   desenho, com o símbolo, a sigla e as três linhas. O rodapé do site continua com o mesmo visual: cinza, centralizado
   e sem o símbolo. Ele tem as mesmas linhas e, no fim, a frase de sempre e o CNPJ. O rodapé do site não foi
   redesenhado nesta rodada.
2. **No celular, os Dados do COMEP têm todos os campos.** O desenho do celular só mostra o nome, a sigla, o CNPJ, a
   sede e o WhatsApp. A tela também traz o e-mail, o Instagram, o YouTube, a reunião e o rótulo "Contato e redes". Assim
   a secretaria muda tudo pelo telefone. A ordem é a do desenho: os campos, o logotipo e o Salvar.
3. **O "Falta preencher" do cartão não conta o logotipo.** Ele conta o CNPJ, a sede, o WhatsApp e o e-mail. O desenho
   conta o logotipo ("Falta o CNPJ, a sede e o logotipo"), mas o logotipo ainda não pode ser mandado, e o aviso não
   sairia nunca.
4. **No site, o nome e a sigla novos chegam um instante depois do resto.** Na primeira abertura (ou ao recarregar), o
   site mostra os de hoje até os dados chegarem; entre as páginas, não pisca. Só aparece no dia em que alguém mudar o
   nome ou a sigla. Ficam fixos o título da aba, o nome do aplicativo instalado e a descrição para os buscadores.

**Decisões tomadas sem o desenho:** as seções de atalho "Denominações" (que já moram em Igrejas › Denominações) e
"Credencial" (Credenciais › Validade e verso) saíram, porque o desenho não as tem. Também sem o desenho:

- quais números do estatuto ficam em Regras e quais em Assembleias;
- os resumos dos cartões da carga inicial ("Até 10/12/2026 · só a presidência muda", com o "Aberta") e da
  mensalidade (o valor mensal do não presidente em vigor, o dia e a taxa);
- o aviso do alto, que só conta o que alguém da secretaria precisa preencher (os dados do COMEP).

**Verificação (28/11/2026), sem o banco de teste** (ele descansa até 29/11):

- os testes do banco, escritos antes: vermelho 8 de 8 (a migração não existia), verde 8 de 8; quatro mutações da
  migração, e cada uma derrubou testes: sem o filtro dos ativos, 1; sem a conferência do perfil, 1; sem a limpeza
  dos invisíveis, 3; contando a igreja arquivada, 2;
- a unidade (`configuracoesInicio.test.ts`, 14 testes; 15 depois do portão): vista falhar antes (o módulo não existia);
- o `npm test` inteiro: 1051 de 1051; `tsc -b`, oxlint e o build sem erro;
- o ponta a ponta está escrito e não rodou. Os specs que abriam a página longa (`configuracoes`, `conducao` e
  `pedido`) apontam para as páginas novas. O spec novo, `configuracoes-cartoes.spec.ts`, não grava nada no banco.

**O portão (28/11/2026) não aprovou: 1 bloqueia e 5 menores.** As correções:

- **B-1 (bloqueia):** o `site.spec.ts` esperava o "CNPJ:" e o "Fale com o COMEP" sempre. Agora o site recebe os
  dados do COMEP pelo `page.route`, sem gravar nada no banco de teste, e o spec confere dois casos: os dados vazios,
  como começa a produção, e os dados preenchidos.
  - Os outros specs que olham o alto ou o rodapé do site foram procurados com grep. Só o `em-breve` usa os dados do
    COMEP, e ele já usava o `page.route`.
  - Num build ligado a um banco falso, sem o comep-teste, o spec passou inteiro: 16 de 16, no computador e no celular.
  - Os dois testes novos falham com o site da main. O dos dados preenchidos falha também com o site do ramo antes da
    correção.
- **M-1:** seis mutações sobreviviam aos testes do banco, e agora cada uma derruba um teste. Os testes novos conferem:
  - que a linha de título arquivada não vale;
  - que o título arquivado sai da contagem;
  - os dois `revoke`: nem o visitante nem um papel qualquer executam as funções;
  - o `security definer`: a tesouraria e o administrador técnico, que não leem os títulos das pessoas, recebem a
    mesma contagem;
  - que quem entra sem perfil nenhum recebe o 42501.
- **M-2, M-3 e M-4:** a prévia como no desenho, o nome e a sigla no site e o celular dos Dados na ordem do desenho
  (acima). O que difere do desenho está nas "Diferenças do desenho".
- **M-5:** os textos que ficaram para trás:
  - a descrição das Configurações no menu, que a busca usa;
  - o `PROJETO.md`;
  - o exemplo da carga inicial nesta seção;
  - a inscrição num evento, que mandava falar "pelos contatos da página inicial".
- **Fora do ramo, apontado pelo portão:** a posição 0 de um título agora vale. Antes, gravava 100.
- **Depois das correções:**
  - os testes do banco: 10 de 10;
  - a unidade: 15 testes em `configuracoesInicio.test.ts` (16 com o da posição 0, da reconferência), vistos falhar
    antes;
  - o `npm test` inteiro: 1054 de 1054;
  - `tsc -b`, oxlint e o build passaram sem erro.

**A reconferência (29/11/2026) aprovou para a homologação, com 7 menores.** Foram corrigidos:

- as "Diferenças do desenho", que estavam numa seção antiga desta revisão;
- a versão no título desta seção;
- os textos do `PROJETO.md` e da Auditoria que ficaram para trás;
- os testes que faltavam: a posição 0, na unidade, e a ordem dos Dados do COMEP no celular, no ponta a ponta, que
  ainda não rodou.

O item 4 acima foi só declarado. Depois dos acertos, o `npm test` inteiro deu 1055 de 1055; `tsc -b`, o oxlint e o build
passaram sem erro.

**Pendente, com o comep-teste:**

- aplicar a migração `20261128210000`;
- rodar os specs mexidos (`configuracoes`, `configuracoes-cartoes`, `conducao` e `pedido`);
- tirar os pares aprovado × construído, no claro e no escuro, no computador e no celular.

**No comep-teste, com a cadeia inteira (29/11/2026):** a migração `20261128210000` foi aplicada junto com a
`20261128224700` da Q5. Os specs da Q5 e das Configurações (`ativar-igreja`, `regularizacao`, `configuracoes`,
`configuracoes-cartoes`, `conducao`, `site` e `pedido`), no computador: 32 passaram; 5 foram pulados de propósito. Os
pares aprovado × construído, no claro, no computador e no celular, acharam dois acertos, feitos antes do PR:

- **Os Dados do COMEP no celular:** o Nome, o Endereço da sede e A reunião mensal ocupavam meia largura (o Nome saía
  cortado). O `align-items: start` da grade do computador valia também na coluna do celular; agora os campos ocupam a
  largura toda, como no desenho. O `configuracoes-cartoes.spec.ts` confere a largura de cada um.
- **A regra antiga da suspensão "no mesmo dia":** a Minha igreja › Documentos, a diretoria em vigor e a lista das
  igrejas diziam que a igreja vencida fica suspensa no mesmo dia. Pelas regras de 26/11, passado o prazo, ela fica
  suspensa no dia seguinte, e o que não veio na ativação tem os dias contados dela. A Minha igreja › Documentos agora
  diz o mesmo prazo do Início do pastor ("A igreja está em regularização: mande … até …; depois, ela fica suspensa") e
  a regra do dia seguinte (`notaDosPrazosDaIgreja`, com o teste de unidade; o `ativar-igreja.spec.ts` confere na tela).
  A tela 9.25 completa, com a data de cada documento, fica para depois.
- **Fica como está, só anotado:** o quadro da conferência se chama "Para a igreja entrar" (da `main`); o desenho diz
  "Ativar a igreja".
