# Telas novas — roteiro de aprovação

Combinado com o usuário em 17/11/2026, para não precisar perguntar de novo.

## Como cada rodada funciona

- **Uma tela (ou um módulo) por vez.** A próxima só começa depois que a anterior foi aprovada.
- A proposta vem numa **página de propostas**, no modelo do "Propostas de Tela IEADESPA".
- **Em cada tela:**
  - 3 opções para comparar;
  - modo claro e modo escuro;
  - notebook e celular;
  - tela cheia.
- **Aprovar:** o usuário toca em "Aprovo esta opção" e escreve, se quiser, o que mudar.
- **Onde fica guardado:** a escolha e as observações ficam no próprio artefato. Claude lê de lá antes de seguir.
- **Num módulo:** primeiro a tela principal do módulo, depois os submódulos e as telas de dentro (fichas, formulários, detalhes). Só depois vem o módulo seguinte.
- **Dados de mentira:** os nomes, números e datas das propostas são inventados.

## Regras que valem para todas as telas

- **Colunas separadas:** o menu da esquerda é uma coluna própria e a tela da direita é outra. Cada uma rola sozinha; nunca uma tela única que rola junta.
- **Celular: a navegação fica EM CIMA, nunca numa barra embaixo** (observação geral do usuário, 17/11/2026).
  - Por quê: embaixo ficam os botões do próprio aparelho (voltar, início, apps abertos), e a pessoa toca no errado. Vale também para o aplicativo (APK).
  - Os botões da tela ficam na parte de cima: o cabeçalho com o sino e o botão "Menu", e as abas logo abaixo dele.
  - "Votar" não é botão principal: o aviso de votação chega pelo sino (notificação) e pelos módulos.
- **Menu da esquerda CURTO** (17/11/2026). Só três coisas:
  - Início;
  - a tela que está aberta;
  - Meu perfil.
  - Os módulos ficam na **página inicial**. No celular, o Menu também é curto: Início, Módulos, Avisos e Meu perfil.
- ~~Abas = submódulos~~ (17/11/2026), **substituída em 18/11/2026 pelo menu do módulo** ("o módulo toma a coluna"):
  - ao entrar num módulo, a coluna vermelha da esquerda vira o menu dele: "← Início", o bloco do módulo com "N funções", as funções grandes (com o número quando há pendência) e, embaixo, Meu perfil e o cartão com "Sair";
  - as subfunções abrem embaixo da função aberta, com recuo e um traço à esquerda (sanfona);
  - no celular, logo abaixo da barra vermelha, um botão de largura inteira com a função aberta e "N funções" abre a lista das funções;
  - **as abas ficam só dentro das fichas** (ficha do ministro, da igreja, Meu perfil, Minha igreja).
  - A lista das funções de cada módulo fica num lugar só: `src/componentes/menu.ts` (`MODULOS`).
- **Cores do COMEP:** vermelho (principal), branco e cinza.
- **Modos:** claro e escuro.
- **Telas:** notebook e celular.

## A ordem

O site fica por **último**: ele já funciona e está aceitável.

| Nº | Tela ou módulo | O que entra |
| --- | --- | --- |
| 1 | **Entrar no sistema** | Entrar (e-mail e senha), primeiro acesso (código da secretaria), nova senha |
| 2 | **Início do sistema** (logo depois de entrar) | Início da diretoria (presidência e secretaria), do ministro e do pastor presidente, e de quem ainda não tem perfil (candidato) |
| 3 | **Meu perfil** | Dados, foto, igreja, senha, pedido de correção |
| 4 | **Minha credencial** | Credencial digital com QR Code e a impressão |
| 5 | **Minhas mensalidades** | Situação, plano, envio de comprovante |
| 6 | **Minha igreja** (pastor presidente) | Dados, documentos, diretoria e ministros da igreja |
| 7 | **Ministros e inscrições** | Lista de ministros, novo ministro, ficha do ministro; pedidos de associação e o detalhe |
| 8 | **Credenciais** | Lista, impressão, editor do modelo, credencial de um ministro |
| 9 | **Igrejas** | Lista, nova igreja, a igreja como instituição |
| 10 | **Financeiro** | Contribuições, caixa, despesas e prestação de contas |
| 11 | **Patrimônio** | Pedidos, pedir emprestado, agenda, bens, regras, detalhe do empréstimo |
| 12 | **Assembleias** | Lista, preparar, detalhe, presença, condução, faltas e justificativas, pedidos de AGE |
| 13 | **Votações e enquetes** | Lista, nova, a votação (votar e o resultado) |
| 14 | **Diretoria** | Conselho Diretor e Conselho Fiscal, mandatos |
| 15 | **Comissões** | Lista, nova, a comissão |
| 16 | **Eventos e projetos** | Lista, novo, o evento (inscrições, orçamento e finanças) |
| 17 | **Mural de avisos** | O mural e publicar um aviso |
| 18 | **Painel da presidência** | Os quatro blocos |
| 19 | **Administração** | Configurações, perfis de acesso, auditoria |
| 20 | **Telas de quem ainda não é membro** | Meu pedido de associação, validar credencial (QR Code) |
| 21 | **Site** (por último) | Página inicial, como se associar, agenda e evento, convocação, diretoria, igrejas |

**Módulos novos aprovados em 18/11/2026** (entram na lista; o desenho de cada um vem nas rodadas seguintes):

| Módulo | O que entra |
| --- | --- |
| **Central de regularização** (dentro do módulo Igrejas) | As suspensas com a contagem dos 30 dias, o que vence em 60 dias, a natureza jurídica com prazo, o que falta e ainda está no prazo (desde 26/11/2026, sem a transição: os 30 dias depois da ativação e o alvará na tolerância de janeiro) e as igrejas sem registro, com o prazo para se registrar, para chamar para perto. Depois, a biblioteca de modelos (estatuto, ata). |
| **Relações institucionais** | Ofícios (só para fora, em nome do COMEP, com modelos e número automático), demandas ao poder público (com apoio mínimo dos ministros em dia e a reunião mensal), conselhos municipais (a cadeira é da associação) e utilidade pública. |
| **Relatórios** | Todos os gráficos e relatórios do conselho, ajustáveis; o relatório de representatividade fica nele. Rodada 16, com o portal da transparência e a página pública "Igrejas cadastradas". |
| **Mapa** | As igrejas, as filiais e as ações sociais como pontos no mapa da cidade (a localização das filiais já é guardada). |
| **Formação** | A formação das diretorias e os treinamentos básicos, com o histórico ministerial e os certificados. |
| **Agenda evangélica** | Os eventos do COMEP, os empréstimos (com a agenda de cada item) e os eventos gerais das igrejas (cerca de 10 por igreja; o evento que pede patrocínio sempre). |

## Andamento

- 17/11/2026: lista combinada.
- 17/11/2026: **tela 1, Entrar no sistema — aprovada a Opção 3, "Vermelho forte"**, sem observação.
  - Notebook: metade esquerda no vermelho do COMEP, com o símbolo grande, o nome do Conselho e a frase; o formulário fica à direita.
  - Celular: o vermelho no alto e o formulário numa folha branca que sobe.
- 17/11/2026: **tela 2, Início do sistema — aprovada a Opção 2, "Menu vermelho e blocos por assunto"**. Ela vira a **moldura do sistema**:
  - menu da esquerda no vermelho do COMEP, com o item aberto marcado;
  - em cima, a barra branca com busca, claro/escuro e o sino;
  - o conteúdo em blocos: o que precisa de você, a agenda dos próximos dias e os módulos agrupados por assunto;
  - no celular: barra vermelha em cima, com o sino, o Menu e as abas.
  - Na observação, o usuário disse que essa tela do celular vale para todos os tipos de tela.
- 17/11/2026: **tela 3, Meu perfil — 3 opções** (ficha com abas, tudo em blocos, lista de ajustes), esperando a aprovação.
- 17/11/2026: **mudança no ritmo, a pedido do usuário.**
  - As **telas gerais** (as que não são de módulo) vêm **todas juntas numa rodada só**, para aprovar de uma vez. Uma a uma ficava lento.
  - Os **módulos** entram depois, um por vez, cada um com as telas de dentro dele.
  - **Rodada 4 publicada** com as telas gerais: 3 Meu perfil, 4 Minha credencial, 5 Minhas mensalidades, 6 Minha igreja, 7 Menu do celular e avisos do sino, 8 Primeiro acesso e esqueci a senha, 9 Meu pedido de associação, 10 Validar a credencial (QR Code).
  - A tela 8 traz uma proposta só, porque segue a tela de entrar aprovada.
- 17/11/2026: **rodada 4 aprovada.** Ficaram com ajustes pedidos:
  - **Meu perfil:** abas, com todas desenhadas.
  - **Credencial:** a opção 1. No notebook, frente e verso; no celular, só a frente.
  - **Mensalidades:** a opção 1 no notebook e a opção 3 no celular.
  - **Minha igreja:** abas, com as cinco desenhadas, inclusive a diretoria da igreja com o mandato (ministros da igreja ou nome completo) e a conferência da secretaria, e a agenda (os empréstimos do patrimônio e os eventos).
  - **Pedido de associação:** a opção 2, com o selo da secretaria em cada documento e em cada dado. A análise termina quando tudo for aprovado.
  - **Aprovados sem mudança:** o menu e os avisos (opção 1), o primeiro acesso e esqueci a senha, e a validação da credencial (opção 3, a credencial com carimbo).
- 17/11/2026: **rodada 5 publicada** com esses ajustes, mais o Início com o menu curto. As abas funcionam na própria prévia.
- 18/11/2026: **rodada 5 aprovada** (as 6 telas). Observações:
  - **Correções no cadastro: nada de texto livre**, porque a pessoa digita errado.
    - Na aba Correções, ela **escolhe o dado** (telefone, nome, título…), vê **como está** e digita **como deve ficar**. A secretaria aceita ou recusa.
    - Aceita, a correção entra sozinha no cadastro.
    - Isso muda o pedido de correção do sistema (`pedidos_correcao`): ele ganha o campo, o valor de hoje e o valor pedido.
  - **Minha igreja:** as agendas melhoram depois, quando o módulo de agenda for revisto.
- 18/11/2026: **rodada 6, o primeiro módulo: Ministros e inscrições**, com todas as abas.
  - Depois vêm os outros módulos: Credenciais, Igrejas, Financeiro, Patrimônio, Assembleias, Votações e enquetes, Diretoria, Comissões, Eventos e projetos, Mural de avisos, Painel da presidência e Administração. O site fica por último.
- Antes disso, por engano, foi feito um quadro de design com as telas iniciais todas de uma vez ("COMEP — Telas novas"). Ele está fora do modelo combinado e não vale como proposta.
- 18/11/2026: **as telas aprovadas começam a entrar no sistema** (só no site de teste):
  - parte 1 (versão 5.5.0-teste.5): a moldura (menu curto, topo com busca, claro/escuro e sino; no celular, a barra vermelha em cima), o sino e o Menu do celular, Entrar, Primeiro acesso e Esqueci a senha, e o Início;
  - parte 2 (versão 5.5.0-teste.6): as telas gerais (Meu perfil, Minha credencial, Minhas mensalidades, Minha igreja, Meu pedido e Validar credencial);
  - parte 3 (versão 5.5.0-teste.7): o menu do módulo em todos os módulos e o módulo Ministros e inscrições (a tabela, os pedidos de associação, as correções pedidas, o cadastro passo a passo e a ficha em abas);
  - parte 4 (versão 5.5.0-teste.8): o banco da correção estruturada (aceita, entra sozinha no cadastro) e da análise do pedido de associação item por item ("Mandar para a AGO" só com tudo aprovado);
  - o registro de cada parte, com as decisões tomadas sem o desenho e o que depende do banco, está em `docs/revisoes/fase-5.5.md` (entregas 5.5.5, 5.5.6 e 5.5.7).
- 18/11/2026: **regra nova do usuário: todo ministro precisa estar ligado a uma igreja** (não existe ministro "desigrejado"). No Cadastrar ministro e no pedido de associação, a igreja é obrigatória (o banco já exigia).
- 18/11/2026: **rodada 6 aprovada** (Ministros e inscrições: a tabela, a ficha em abas e a análise do pedido item por item; o Cadastrar ministro foi refeito na rodada 7, passo a passo).
- 18/11/2026: **rodada 7 aprovada** (o Cadastrar ministro passo a passo e o módulo Credenciais). O editor do modelo da credencial ficou para ser refeito.
- 18/11/2026: **rodada 8 aprovada**: os modelos da credencial no editor de tela inteira, a impressão com marcas de corte, o módulo Igrejas e a igreja aberta pela secretaria (na agenda, a secretaria registra direto, sem "pedir emprestado"). O cadastro da igreja deve ser completo, com os documentos, e o próprio pastor também cadastra.
- 18/11/2026: **rodada 9 aprovada**: "Quem recebe" cada modelo, a impressão (4 por folha, 5 mm, sangria), o cadastro completo da igreja em 5 passos, o pastor que cadastra a igreja dele e a análise da igreja nova item por item. O Financeiro em abas foi reprovado.
- 18/11/2026: **rodada 10 aprovada**: a navegação de TODOS os módulos ("o módulo toma a coluna"), a impressão em folha nova, o mandato pelo menor prazo, a igreja sem registro, os arquivos de até 25 MB em partes e a biblioteca de símbolos.
- 18/11/2026: **rodada 11 aprovada**: as 6 funções do Financeiro, o "mesmo mandato para todos" com exceção e a natureza jurídica.
- 18/11/2026: **rodada 12 aprovada**: a igreja suspensa (o caminho de volta, com a contagem dos 30 dias), os documentos com a validade em cartões, o painel do módulo Igrejas com a Central de regularização, a credencial do ministro em readequação e as filiais em cartões.
- 18/11/2026: **rodada 13 aprovada**: o Patrimônio completo (bens em cartões, o histórico e a agenda do bem, as etiquetas, o contrato passo a passo e a devolução), o Conselho Fiscal (o ano e a página do mês) e o documento antecipado (o passo a passo, aberto pelo cartão do documento).
- 18/11/2026: **rodada 14 aprovada**: a página do bem, o contrato com a digital, a devolução em 3 etapas, as etiquetas (a mesma em todos os bens de quantidade), o Conselho Fiscal, a página do documento em abas e o módulo Relações institucionais.
- 18/11/2026: **rodada 15 aprovada**: a presença na assembleia (QR, código da portaria e a secretaria), a condução com o roteiro e o telão, o fechamento com o gerador de texto da ata, as notificações, os ofícios e as demandas (que passam pela secretaria e pela reunião mensal).
- 19/11/2026: **a construção do lote das Igrejas e da regularização** (só no site de teste):
  - parte 5 (versão 5.5.0-teste.9): o banco da regularização (a situação calculada pela data, os 30 dias, o documento antecipado, o menor mandato, a natureza jurídica, a igreja sem registro, a igreja nova em análise e as filiais) e as telas da secretaria: o painel do módulo, a tabela por situação, a Central de regularização, o "Para conferir", a análise da igreja nova, o cadastro completo em 5 passos e o simples, a igreja em abas (com a Situação e a conferência da diretoria) e as Denominações com a tradição;
  - parte 6 (versão 5.5.0-teste.10): as telas do pastor presidente (os documentos em cartões e a página do documento com o envio antecipado, a igreja suspensa, as filiais e o cadastro da igreja pelo próprio pastor);
  - o registro de cada parte, com as decisões tomadas sem o desenho, está em `docs/revisoes/fase-5.5.md` (entregas 5.5.8 e 5.5.9).
- 19/11/2026: **a construção do lote das Credenciais** (só no site de teste):
  - parte 7 (versão 5.5.0-teste.11): o banco dos modelos por grupo (quem recebe, a ordem, o exclusivo de igreja e a readequação) e o módulo no menu da coluna: a lista em tabela, Validade e verso (saiu de Configurações), a galeria dos modelos, "Quem recebe" e o editor na tela inteira, com o tamanho do cartão em mm; a credencial do ministro em readequação, cinza, com a faixa;
  - parte 8 (versão 5.5.0-teste.12): a impressão nova (4 por folha, folha nova ou pedaço cortado), a biblioteca de símbolos e os logotipos, e a faixa da readequação na conferência pelo QR;
  - o registro de cada parte, com as decisões tomadas sem o desenho, está em `docs/revisoes/fase-5.5.md` (entregas 5.5.10 e 5.5.11).
- 20/11/2026: **a construção do lote do Financeiro e do Conselho Fiscal** (só no site de teste):
  - parte 9 (versão 5.5.0-teste.13): as 6 funções do Financeiro no desenho aprovado na rodada 11 — Contribuições (o painel), Comprovantes (a lista), Caixa (o extrato), Despesas (os cartões), Orçamento (os cartões por categoria, com o plano anual de trabalho em atividades e o "Mandar para a assembleia") e Prestação de contas (as etapas e os números), cada uma com as subfunções na coluna;
  - parte 10 (versão 5.5.0-teste.14): o módulo Conselho Fiscal (rodadas 13 e 14) — o painel do exercício como início, a página do mês com o comprovante de cada lançamento, aprovar ou pedir esclarecimento, as respostas da tesouraria, o parecer do ano a partir dos meses aprovados e os documentos;
  - o registro, com as decisões tomadas sem o desenho, está em `docs/revisoes/fase-5.5.md` (entregas 5.5.12 e 5.5.13).
- 21/11/2026: **a construção das Notificações** (só no site de teste):
  - parte 11 (versão 5.5.0-teste.15): a tabela de notificações com o lido por pessoa (o sino passa a ler o banco), os avisos que nascem quando as coisas acontecem, os avisos com data (documentos da igreja e igreja suspensa), "Receber os avisos no celular?" no Início, Meu perfil › Avisos (o que chega e o silêncio à noite), "Falar pelo WhatsApp" na ficha do ministro (a mensagem pronta e "Mandar pelo aplicativo"), o "Lembrar todos" das Contribuições e Administração › Avisos e notificações;
  - o envio pelo navegador está pronto para ligar (`docs/avisos-no-celular.md`): falta o par de chaves e o agendamento no Supabase;
  - o registro, com as decisões tomadas sem o desenho, está em `docs/revisoes/fase-5.5.md` (entrega 5.5.14).
- 21/11/2026: **a blindagem do Financeiro** (só no site de teste; pedido do usuário em 20/11/2026):
  - parte 12 (versão 5.5.0-teste.16): toda entrada e toda saída de qualquer módulo chega sozinha ao caixa, pela função única `interno.registrar_lancamento`; o extrato mostra de onde veio cada lançamento, com o link, e filtra pela origem; o evento lança a própria despesa (vai para o presidente autorizar) e a receita avulsa; a inscrição paga cancelada é estornada no caixa; o modelo exclusivo da credencial é recebido pelo caixa; cancelar o lançamento devolve a origem para "a pagar";
  - o mapa do dinheiro (de onde vem cada entrada e cada saída) e o registro estão em `docs/revisoes/fase-5.5.md` (entrega 5.5.15); as regras, no `PROJETO.md`, seção 4.4.
- 21/11/2026: **a segurança e a privacidade** (só no site de teste):
  - parte 13 (versão 5.5.0-teste.17): o termo de uso de dados na tela inteira logo depois de entrar (o resumo em 9 pontos, o dado sensível com o consentimento destacado, o opcional à parte e o termo completo em 10 partes para baixar, como minuta), com versão e aceite; Meu perfil › Privacidade (o termo aceito, baixar os meus dados, pedir correção ou exclusão, quem mexeu nos dados e as escolhas) e Meu perfil › Segurança (a senha, os 30 dias conectado e sair dos outros aparelhos); Administração › Termo de uso de dados (as versões, quem aceitou, o lembrete, a versão nova e os pedidos de exclusão);
  - a chave de acesso (a digital) fica para quando o Supabase ligar as chaves: a tela diz "Ainda não ligada" e explica como vai funcionar;
  - o registro, com as decisões tomadas sem o desenho, está em `docs/revisoes/fase-5.5.md` (entrega 5.5.16).
- 22/11/2026: **as assembleias ao vivo** (só no site de teste):
  - parte 14 (versão 5.5.0-teste.18): as 7 funções do módulo Assembleias no desenho da rodada 15. **Presença** (a lista "Quem chegou" com como cada um marcou e se vota, a tela da portaria com o QR e o código de 6 letras que muda a cada minuto, a credencial lida e "Marcar pelo nome"; no celular do ministro, "Marcar a minha presença"). **Condução** (o roteiro com a abertura, as pautas do edital e as do período, o item de agora com a votação pelo celular ou à mão, o quórum e os convidados). **O telão** para a TV da sede, sem fundo preto. **Fechamento e ata** (os números, as resoluções protocoladas com número por ano, o resumo da ata assinado e o texto do oficial para o Word). Mais o **menu recolhido** (rodada 18, opção 1: o trilho de ícones, só no computador);
  - o registro, com as decisões tomadas sem o desenho, está em `docs/revisoes/fase-5.5.md` (entrega 5.5.17); as regras, no `PROJETO.md`, seção 4.6.
  - os ajustes da revisão (versão 5.5.0-teste.19, 25/11/2026): a tela da portaria fora da moldura, com o caminho de volta sempre à vista; no celular, a condução começa pelo quórum e pelo item de agora, e a tabela "Quem chegou" cabe no cartão; o telão sem votação numa coluna só; os botões do alto com espaço até o primeiro cartão; o botão cheio sem perder o recuo; o menu com "Assembleias" e "Preparar" e os ícones do desenho; depois da primeira assinatura da ata, a condução não oferece mexer no roteiro nem nos convidados. O registro está em `docs/revisoes/fase-5.5.md` (entrega 5.5.18).
- 08/12/2026: **rodada 39 aprovada** (Onda 1; o número do recibo antes do ano, 0001/2027, e as 6 perguntas com as recomendações) e **construída** no ramo `onda1/telas` (issue #127), à espera da homologação:
  - **tela 9.26, a busca da igreja:** uma busca só nos três lugares que escolhem a igreja (o passo 2 do "Quero me associar", a troca de igreja em Meu perfil e a secretaria ligando o ministro em regularização), pelo CNPJ inteiro, pela sigla, pelo nome e pelo campo novo "Também conhecida como" (que não aceita a sigla de outra igreja; a sigla que chega depois tira o nome igual da outra, com aviso ao presidente dela), com o porquê de cada resultado; o ministro vê só o nome, a sigla e o bairro;
  - **tela 10.11, o recibo do pagamento:** todo pagamento confirmado pela tesouraria ganha o recibo numerado por ano, com um aviso só no sino ("Recibo nº …"); Minhas mensalidades com "Os seus recibos", o recibo do ministro (imprimir e PDF), a tesouraria depois de registrar, o recibo cancelado pelo estorno e a página pública "Conferir recibo" (o QR), sem o nome;
  - a sigla da igreja passa a ser única pela regra da busca (IBFAV, I.B.F.A.V. e IBF AV são a mesma), com a mensagem de sempre ("Já existe uma igreja com essa sigla.");
  - as diferenças do desenho e as perguntas ao presidente estão no PR da rodada; a mudança de escopo, em `docs/gestao/MUDANCAS.md`.
- 09/12/2026: **rodada 42 aprovada** (Onda 1, issues #135 e #136; as 5 perguntas nas recomendadas: R1 o anual proporcional na liberação; R2 a liberação só com a data da assembleia e a ata em cada valor, e o "só informar" quando a assembleia manteve os valores; R3 o anual em aberto proporcional no reajuste; R4 a cobrança com comprovante a conferir fica de fora do reajuste e volta ao aviso se recusada; R5 o aviso no sino a cada associado reajustado) e **construída** no ramo `onda1/liberar-reajustar`, à espera da homologação:
  - **tela 10.12, Liberar a cobrança automática** (Financeiro › Contribuições › Cobranças do ano): antes, os valores que a cobrança vai usar, com a assembleia de cada um (ou a falta dela), e o que nasce se liberar hoje; a confirmação com o "Conferi" (no celular, uma tela própria); depois, quando, por quem e quantas cobranças nasceram na hora; o Conselho Fiscal vê sem os botões; em Valores e planos, o "Informar a assembleia";
  - **tela 10.13, Reajustar as cobranças em aberto:** o aviso amarelo em Cobranças do ano quando há um valor novo no exercício; a tela do reajuste (o valor novo, o mês de começar, a prévia e quem fica de fora) e a confirmação; depois, a faixa verde, "Os reajustes deste exercício", "Ainda no valor antigo" e algumas cobranças reajustadas; o Conselho Fiscal vê sem os botões; em Minhas mensalidades, a faixa da assembleia, o "era R$ …" e o aviso no sino;
  - as diferenças do desenho e as perguntas ao presidente estão no PR da rodada; a mudança de escopo, em `docs/gestao/MUDANCAS.md`.
- 09/12/2026: **rodada 43 aprovada** (Onda 1, issue #141; as 4 perguntas: R1 quem preside dá o acesso "Recibos" a um ministro da igreja, até o fim do mandato, no máximo 2; R2 o aviso no sino para quem preside e quem tem o acesso; R3 a mensalidade paga pela igreja continua no nome do ministro; R4 a página do QR mostra o nome da igreja, nunca o CNPJ) e **construída** no ramo `onda1/recibo-igreja`, à espera da homologação:
  - **tela 10.14, Minha igreja › Recibos:** os recibos da igreja por ano (o válido e o cancelado pelo estorno, com o motivo), o recibo em nome da igreja (imprimir e PDF), "Quem vê" e a página de dar e tirar o acesso; a tesouraria da igreja (o ministro com o acesso) vê só a aba Recibos, com quem deu o acesso e até quando, e o "No sino". Desde 21/12/2026 (issue #149), a frase do "Quem vê" passa de "O acesso acaba sozinho na data escolhida (no máximo, o fim do seu mandato). Você pode tirar antes." para "O acesso acaba sozinho na data escolhida ou no fim do mandato, o que vier primeiro. Você pode tirar antes."; o "até quando" que o ministro com o acesso vê, e o da lista do "Quem vê", é o que vier primeiro (o mandato é o da ata conferida no dia em que o acesso foi dado);
  - **tela 10.15, Financeiro › Caixa › Modelos exclusivos:** "Receber o pagamento" dá o recibo (a faixa verde com o número, "Ver" e "Imprimir o recibo"); "Desfazer o pagamento" é o estorno, que cancela o recibo com o motivo; a página pública "Conferir recibo" com o nome da igreja no recibo dela. Desde 16/12/2026 (issue #173), no pagamento da igreja em que a própria pessoa é parte (a que preside, ou a do acesso "Recibos"), a frase entra no lugar do botão: "Ninguém registra o próprio pagamento: outra pessoa da tesouraria ou da presidência precisa fazer isso.", no a pagar; "Ninguém desfaz o próprio pagamento: …", no pago. O "Imprimir o recibo" continua. Também espera outra pessoa, e vê a frase, quem está sem a ficha de associado ativa e tem ou teve ligação com a igreja. As mesmas frases valem em Credenciais › Modelos e, no "Cancelar lançamento", em Caixa › Lançamentos;
  - 10/12/2026, depois do portão (decisões do presidente): sem o CNPJ da igreja ou do COMEP, o "Receber" e o ligar a entrada recusam e dizem onde preencher (o recibo leva o CNPJ das duas partes; o endereço da igreja não entra); ligar uma entrada de valor diferente do modelo é recusado; com a igreja suspensa, quem preside ainda abre Minha igreja › Recibos, o "Quem vê" e o recibo do aviso (dar o acesso espera a igreja voltar a ser regular);
  - as diferenças do desenho e as perguntas ao presidente estão no PR da rodada; a mudança de escopo, em `docs/gestao/MUDANCAS.md`.
- 21/12/2026: **rodada 160 aprovada** (Onda 1, issue #160; as respostas: R1 nada muda sozinho, só fica em atraso; R2 os 7 dias contam da posse escrita na ata; R3 "Continua com…" vale como acerto; R4a sem ninguém com o acesso e o eleito escrito só pelo nome, não vira pendência; R4b a parcial lançada pela secretaria pela ficha também vira; R5 nomes que só diferem por "Filho", "Júnior" ("Jr.") ou "Neto" não abrem a pendência; R6 "Conferir na página"; R7 no celular, a seta de Conferir a diretoria volta à igreja de onde a secretaria veio) e **construída** no ramo `onda1/quem-preside`, à espera da homologação:
  - **tela 9.31, Início › Precisa de você:** só para a secretaria e a presidência, um item por igreja, "Quem preside a igreja …?", com a data da conferência e o prazo, e o botão "Acertar", que abre a ficha da igreja › Diretoria; em atraso, o ladrilho de alerta, "atrasado há N dias", "o acesso continua com …" e o botão vermelho, como o do "Votar"; no celular, o cartão com a seta;
  - **tela 9.32, ficha da igreja › Diretoria:** enquanto há a dúvida, o selo no cabeçalho ("Quem preside: acertar até dd/mm" ou "atrasado") e o bloco no alto, com o que a eleição parcial diz, quem tem o acesso hoje, a faixa "O acesso continua com … até alguém acertar" (em atraso, "O prazo de 7 dias passou em …") e os dois caminhos: "Continua com …" (a janela dos Perfis de acesso, com o "Como você conferiu", que fica na auditoria) e "Mudou de presidente" (os dois casos: já é associado, desmarcar na ficha de quem tinha e depois marcar na ficha dele; ainda não é, só desmarcar na ficha de quem tinha). Acertado, a mensagem verde de sempre, e o bloco, o selo e o item do Início somem; marcar ou desmarcar na ficha do ministro também acerta;
  - decisões da coordenação de 22/12/2026: a pendência também abre quando o eleito para presidente só difere de quem tem o acesso por "Filho", "Júnior" ou "Neto" (o caso do desenho); ninguém confirma o próprio acesso (para quem tem o acesso, a frase no lugar dos dois caminhos); e os dois passos de quem já é associado;
  - 28/12/2026 (issue #254, decisão da coordenação de 22/12/2026): a mesma pendência vem também da ata da diretoria toda. As telas são as mesmas; muda só a frase do que a ata diz: no Início, "a ata da diretoria conferida em … não deixa claro"; no bloco, "A ata da diretoria com posse em …, conferida em …, traz … como Presidente", também no celular; quando a ata não traz ninguém como presidente e quem tem o acesso não aparece nela (decisão de 29/12/2026), "… não traz ninguém como presidente, e o sistema não encontrou nela quem tem hoje o acesso de presidente da igreja: …. O nome pode estar abreviado ou escrito de outro jeito: confira na ata ou com a igreja."; e, se chega outra ata com a janela aberta, "Chegou outra ata desta igreja, e esta pendência mudou. Confira de novo.". A ata mandada antes da posse só abre a pergunta no dia da posse. E, com a pergunta aberta, a ficha avisa antes de aceitar a ata da diretoria toda que traz quem já tem o acesso como Presidente, em Diretoria e em Documentos: "Aceitar esta ata pode fechar a pergunta “Quem preside a igreja?”" (frases a confirmar pela coordenação);
  - 30/12/2026 (issue #261, decisão da coordenação de 29/12/2026): a eleição parcial conferida antes da posse também só abre a pergunta no dia da posse. Nenhuma tela nova. Só nesse caso, duas frases mudam (a aprovar pela coordenação): em Conferir a diretoria, "O acesso de presidente da igreja continua com …: pela ata, não dá para saber se quem preside a igreja vai mudar na posse, em …. Se mudar, marque o novo presidente na ficha do ministro a partir desse dia."; e, no aviso à igreja, o mesmo começo e "Se mudar, peça à secretaria do COMEP que passe o acesso a partir desse dia.";
  - as diferenças do desenho e as perguntas estão no PR; as decisões, em `docs/gestao/MUDANCAS.md`.
- 31/12/2026: **as telas da issue #244 aprovadas** (tirar da diretoria da igreja o cargo lançado por engano; as 6 respostas como recomendadas). Na ficha da igreja › Diretoria, só para a secretaria e a presidência: o terceiro botão, "Tirar cargo lançado por engano"; o formulário com os cargos, "Por que foi engano", "Como a diretoria vai ficar" e "O que acontece"; a pendência "Quem preside a igreja?" com o motivo novo, quando o cargo era o de Presidente; "Tirados por engano no lançamento", no pé da diretoria em vigor, e a janela "Devolver … à diretoria?". Na Minha igreja › Diretoria, o histórico ganha "Cargo tirado: lançado por engano", sem o motivo. Quem preside a igreja recebe o aviso no sino.
