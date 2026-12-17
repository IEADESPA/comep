# Histórico de versões — COMEP

O que mudou no sistema, em linguagem de quem usa, por entrega. A versão mais nova fica em cima. As datas são as da
entrada na `main` (que publica o site). O detalhe técnico de cada entrega está em `docs/revisoes/`.

A partir da produção, o sistema adota o versionamento semântico (por exemplo, 1.2.0): o primeiro número muda com uma
mudança grande, o segundo com função nova e o terceiro com correção. A versão **1.0.0** é a da produção de
30/11/2026; a marca dela no GitHub ainda vai ser feita (diagnóstico de 07/12/2026). As versões de antes eram só de
teste (`N.0-teste.M`), com dados fictícios.

## [Ainda não lançado]

Em preparo para a reunião de 14/12/2026, cada um no seu ramo, com a revisão no portão:

- **"Presidente da igreja" no lugar de "pastor presidente"** em todas as telas, mensagens e avisos; no site, "ministros" no lugar de "pastores e líderes"; a função "Pastor de congregação" vira "Dirigente congregacional".
- **As telas no celular:** a tela que fica cortada ao escolher o arquivo dos documentos da igreja, a tela branca ao acrescentar um documento depois dos cargos e o espaço em branco que fica quando o teclado do celular some.
- **Financeiro, os detalhes do saldo inicial e do estorno** (PR #69, à espera da decisão sobre a verificação).
- **A diretoria das igrejas** (rodada 40, issues #125 e #126): o presidente da igreja acrescenta à mesma ata o cargo que faltou (como os vices), e a secretaria confere pela ata que já está lá; na eleição parcial (renúncia, assembleia extraordinária), só os cargos eleitos mudam, e quem entra fica até o fim da diretoria ou até a data da ata; a secretaria informa o mandato máximo do estatuto de cada igreja, e o sistema avisa, a quem manda e a quem confere, quando a ata passa dele (o aviso não barra). Na eleição parcial do presidente da igreja, o acesso de presidente passa para o eleito (se for ministro associado) quando a secretaria confere, e o aviso diz quem deixou o acesso e para quem ele passou. Com a ata da diretoria vencida, só a ata nova da diretoria toda conta para a regularização da igreja; a eleição parcial, não.
- **A versão nova do aplicativo** (issue #132) entra sozinha quando você muda de tela. No meio de um cadastro, ela espera, com um aviso no alto, e nada do que foi digitado se perde; fora dos cadastros, não aparece aviso nenhum.
- **A licença do código** (arquivo `LICENSE.md`): todos os direitos reservados, com a autorização gratuita para entidades religiosas e sem fins lucrativos, como no repositório da IEADESPA.
- **O aviso do sino que a pessoa já leu não volta a aparecer como não lido** (issue #142): no celular, ao tocar um aviso logo depois de abrir o sino, a bolinha de não lido voltava sozinha; agora o aviso continua lido.
- **A ficha completa de cada igreja continua só com a secretaria, a presidência e os ministros da própria igreja** (issue #82); as outras pessoas veem só o que o site mostra (o nome, a sigla, o bairro e a denominação). A cada mudança no sistema, uma conferência automática procura a ficha nas tabelas e nas listas do banco e nas consultas feitas pela igreja ou por quem a preside.
- **Quando o banco de dados demora, a tela não fica mais parada no "Carregando…"** (issue #84): ela avisa e mostra o botão "Tentar de novo". Numa gravação, avisa que pode ter sido gravado, para a pessoa conferir antes de mandar de novo; no Termo de privacidade, pede para tocar de novo, e quem já tinha aceitado entra.

Depois da reunião de 14/12/2026:

- **A resposta do pedido de associação chega no sino e aparece no Meu pedido sem fechar e abrir de novo** (issue #154): quem pediu recebe o aviso quando o pedido é aprovado (com o número de associado), recusado (o motivo fica no Meu pedido, fora da tela do celular) ou mandado para a Assembleia Ordinária, como já recebia a pendência; e o Meu pedido, enquanto espera a resposta, se atualiza sozinho quando a pessoa volta para a tela e a cada 5 minutos.
- **A diretoria, as assembleias e as reuniões, para quem é do COMEP** (issue #157): os associados e a diretoria continuam vendo os mandatos, os encontros convocados e a pauta, e o site continua mostrando a diretoria em exercício e as convocações das assembleias para qualquer pessoa. O motivo do encerramento de um mandato aparece só para a secretaria, a presidência e a própria pessoa; os outros veem a data.
- **Mais títulos ministeriais para escolher** (issue #168): Ancião, Missionário(a), Diácono / Diaconisa e Cooperador(a) entram na lista, e "Presbítero" passa a "Presbítero(a)". Já estão na produção desde 16/12/2026.
- **"Sair" também desliga os avisos daquele aparelho** (issue #101): quem sai do sistema no computador da sede ou num celular emprestado não recebe mais ali os próprios avisos. Os outros aparelhos da pessoa continuam. Ao entrar de novo, em qualquer tela, os avisos voltam para quem os tinha ligado. "Sair de todos os outros aparelhos", em Meu perfil › Segurança, também desliga os avisos deles, e este continua recebendo. Enquanto a saída termina, o botão diz "Saindo…".
- **"Parar de receber neste aparelho" agora dura** (issue #159): em Meu perfil › Avisos, quem para de receber num aparelho continua sem receber nele até ligar de novo. Antes, os avisos voltavam ao abrir o Início.
- **Sair e entrar de novo logo em seguida não deixa mais a tela parada no "Carregando…"** (issue #164), mesmo com o servidor demorando a responder.
- **Meu perfil › Avisos confere no sistema, e não só no navegador, se este aparelho recebe os avisos** (issue #166). Quando ele não recebe, a tela diz isso e mostra o botão "Receber os avisos neste aparelho"; se for preciso entrar de novo no sistema antes, ela avisa.
- **Quando a internet falha ou o servidor demora, a tela diz o que não carregou** (issue #179), com o botão "Tentar de novo":
  - No **Início**, "Precisa de você" mostra o que chegou e o nome do que faltou, em vez de dizer "Nada esperando por você agora". Quem já mandou o pedido de associação não vê mais "Fazer o meu pedido" por engano.
  - Nas **Configurações**, o aviso do que falta preencher e a reunião mensal não somem mais sem explicação.
  - Em **Perfis de acesso**, "Dar um perfil" guarda o que já foi escrito ao tentar de novo.
  - Em **Meu perfil › Avisos**, a escolha que não foi gravada volta a mostrar o que está valendo.
- **Nas regras do estatuto, apagar um número não o transforma mais em 0** (issue #179): o campo fica vazio, e a tela pede para preencher antes de salvar.
- **Quem entra sem ter cadastro no Conselho** (issue #179) vê, em Módulos, o aviso "Cadastro não encontrado" e para quem pedir ajuda. Antes, a tela ficava em "Carregando…".
- **As listas e Perfis de acesso só com o teclado** (issue #179): ao abrir, salvar, cancelar ou arquivar, o teclado continua no mesmo lugar da tela, e a mensagem aparece junto do item mudado.
- **Configurações › Vencimentos** (issue #179) diz o que a diretoria decidiu: a mensalidade vence no dia 10, e a anuidade, na data da AGO que abre o exercício. Nenhum vencimento muda.
- **O clique duplo não confirma mais nada sozinho** (issue #186): em "Arquivar" e nos outros botões que perguntam antes, no mesmo lugar, o clique duplo (ou dois toques seguidos no celular) só abre a pergunta. Confirmar continua com um clique, um toque ou o teclado.
- **A tecla Enter segurada não confirma mais sozinha** (issue #191): em "Votar", "Registrar o novo mandato", "Emitir nova credencial" e "Salvar as regras" das igrejas, ela só abre a pergunta. Para confirmar, é soltar e apertar de novo.
- **Em Configurações › As listas, o número de igrejas não fica mais por cima do nome** (issue #190): com a pergunta de "Arquivar" aberta, ou numa janela mais estreita, o que não cabe na linha desce.
- **Meu perfil responde junto do botão** (issue #181):
  - A resposta de "Salvar meus dados", "Enviar pedido de troca", "Tirar" e das outras ações aparece logo depois do botão tocado, também no celular. Antes, ficava no alto da tela.
  - Em **Privacidade** e em **Avisos**, cada escolha mostra o que está gravado, também para quem sai da aba e volta. Se não foi gravada, ela volta, e a tela diz "A sua escolha não mudou."
  - Em **Meus dados**, depois de salvar, a tela mostra o que foi salvo, mesmo com a internet falhando, e o "Salvar" grava só o que você mudou.
  - Quando uma parte não carrega, o aviso com o "Tentar de novo" fica só nela, e as outras abas continuam abrindo.
  - O **CPF, o nome da mãe e o do pai** já preenchidos têm o "Pedir correção", como o nome.
  - Em **Segurança**, o tablet é chamado de tablet, e a troca da senha tem título. "Como funciona a digital" começa dizendo que ela ainda vai chegar.
- **O pagamento do modelo exclusivo da credencial é registrado por outra pessoa** (issue #173): quem é da tesouraria ou da presidência e preside a igreja que paga, ou tem o acesso "Recibos" dela, não registra nem desfaz esse pagamento; outra pessoa da tesouraria ou da presidência faz, como já era nas contribuições. Também espera outra pessoa quem está sem a ficha de associado ativa e tem ou teve ligação com a igreja. A tela diz isso no lugar do botão. Os pagamentos já registrados não mudam.
- **"Baixar os meus dados (PDF)"** (issue #98), em Meu perfil › Privacidade: o arquivo agora é um PDF em português simples, com tudo o que o COMEP guarda sobre você: o cadastro, o pedido, os títulos, as igrejas, os cargos, as contribuições, os recibos, a credencial, as assembleias, os votos abertos, os eventos, os pedidos, os avisos, os acessos e quem mexeu nos seus dados desde o começo. O nome de outras pessoas não aparece, só o papel delas. Ao tocar no botão, abre a janela de imprimir: escolha "Salvar como PDF".

Da Onda 1, que não vai à produção na semana da reunião:

- **A busca da igreja e o recibo do pagamento** (rodada 39): ao escolher a igreja (no pedido, na troca de igreja e quando a secretaria liga o ministro), uma busca só, pelo CNPJ, pela sigla, pelo nome ou por um nome pelo qual a igreja é conhecida (que não pode ser a sigla de outra igreja: a sigla oficial ganha, e o presidente da igreja que tinha o nome recebe um aviso no sino). A sigla não se repete nem escrita de outro jeito (IBFAV, I.B.F.A.V. e IBF AV são a mesma); a secretaria, ao ligar o ministro, acha a igreja também pelo que ele escreveu no pedido, com o bairro. E todo pagamento confirmado pela tesouraria ganha um recibo com número (0001/2027), com um aviso só no sino, para imprimir, baixar em PDF e conferir pelo QR, sem o nome.
- **O recibo para a igreja** (rodada 43): quando a tesouraria recebe o pagamento do modelo exclusivo da credencial, sai um recibo em nome da igreja, com o nome e o CNPJ da igreja e do COMEP, na mesma numeração dos recibos dos ministros, para a igreja lançar a saída na prestação de contas dela. Sem o CNPJ de uma das duas, o pagamento não é registrado, e a tela diz onde preencher; a entrada do Caixa ligada ao modelo tem de ser do valor dele. Fica em Minha igreja › Recibos, para abrir, imprimir e baixar em PDF (também com a igreja suspensa); quem preside pode dar o acesso "Recibos" a até 2 ministros da igreja (a tesouraria da igreja), até o fim do mandato, e os dois recebem o aviso no sino. Desfazer o pagamento cancela o recibo, com o motivo; a página do QR mostra o nome da igreja, nunca o CNPJ.

Da Onda 1 (a produção até 23/12/2026, depois da reunião):

- **A diretoria das igrejas, os acertos da revisão** (issue #147): na eleição parcial, o acesso de presidente da igreja só passa sozinho para o eleito quando a ata deixa claro que o cargo é o de presidente. Na dúvida (por exemplo, quem preside está como "Pastor titular" e outra pessoa como "Presidente da diretoria", e um dos dois muda, os dois juntos ou um depois do outro; quem preside sai de dois cargos, para duas pessoas diferentes; ou quem preside está na ata num cargo de outro nome, como "Pastor titular", escrito à mão, sem a ligação com o cadastro), o acesso continua com quem tem, e o aviso diz isso, para a secretaria passar o acesso à mão se quem preside mudou. O cargo com o nome de presidente ("Presidente", "Pastor presidente") continua passando o acesso ao eleito, também quando o nome de quem preside foi escrito à mão. Antes de aceitar, a página Conferir a diretoria diz o que vai acontecer com o acesso. "Presidenta" também é o cargo de presidente, e o nome do cargo colado do Word ou de um PDF (com o espaço que não quebra ou o acento separado da letra) é lido do mesmo jeito na tela e no banco.
- **A diretoria das igrejas, o nome escrito à mão na ata** (issue #161): na eleição parcial, o nome de quem preside escrito de um jeito diferente do cadastro (sem o "Filho", o "Júnior" ou o "Neto", sem o último nome, ou só "Pr. João") também deixa a dúvida: o acesso de presidente da igreja continua com quem tem, e a página Conferir a diretoria e o aviso dizem isso. Para não ficar a dúvida, ao preencher a ata, escolha o ministro na lista em vez de escrever o nome.
- **A diretoria das igrejas, o aviso quando o acesso fica como está** (issue #171): na eleição parcial, quando muda um cargo como "Pastor titular" ou "Tesoureiro" de quem preside (ou de alguém com o nome parecido com o dele, escrito à mão) e o cargo de presidente que continua na diretoria também está escrito à mão com um nome parecido, o sistema passa a avisar que o acesso de presidente da igreja continua com quem tem. O acesso não muda, como antes. A secretaria vê isso na página Conferir a diretoria, antes de aceitar; no sino, o aviso vai a quem preside a igreja e a quem mandou a ata (a secretaria, quando é ela que lança pela ficha). Ao preencher a ata, prefira escolher o ministro na lista: assim o sistema sabe quem é.
- **A diretoria das igrejas, o presidente reeleito com o nome escrito à mão** (issue #176): na eleição parcial, quando o nome do eleito vem escrito à mão e pode ser o de quem já preside a igreja (igual ou parecido com o do cadastro), o acesso de presidente da igreja continua com ele, e a página Conferir a diretoria e o aviso dizem isso, para a secretaria passar o acesso à mão se for outra pessoa. Vale na ata mandada pela igreja e na lançada pela secretaria na ficha. Quando o eleito é claramente outra pessoa, nada muda.
- **As cobranças das mensalidades esperam a AGO:** até lá, nada é gerado, nem pelo botão "Gerar agora". Depois da AGO, com os valores aprovados lançados, a tesouraria ou a presidência liberam a cobrança (uma vez só), e o sistema passa a gerar sozinho, todo dia às 3 h, o que falta no exercício. A liberação só abre com os valores aprovados pela assembleia (a data e a ata) e gera as cobranças na hora. Nenhuma mensalidade nasce vencida: a que já venceu no dia da liberação não é gerada, quem é cadastrado depois dela paga a partir do cadastro, e o anual de quem escolheu cobre os mesmos meses.
- **A tela "Liberar a cobrança automática"** (Financeiro › Contribuições › Cobranças do ano): antes da liberação, ela mostra os valores que a cobrança vai usar, com a assembleia que os aprovou (ou a falta dela), e o que vai nascer se liberar hoje (os meses, o primeiro vencimento e o plano anual proporcional, com a mesma conta da geração: quando os meses do anual têm valores diferentes, ela diz que cada mês vai pelo valor em vigor nele); a confirmação pede para conferir os valores. Depois, mostra quando, por quem e quantas cobranças nasceram na hora. Se a assembleia manteve os valores, a tesouraria só informa a data e a ata em Valores e planos, sem lançar de novo. O Conselho Fiscal vê a mesma tela, sem os botões.
- **Reajustar as cobranças em aberto** (Financeiro › Contribuições › Cobranças do ano): quando a assembleia muda o valor no meio do exercício, a tela avisa quantas cobranças em aberto, da vigência em diante, ainda estão no valor antigo. A tesouraria ou a presidência escolhem o valor novo e o mês de começar (nunca antes da vigência), veem a prévia (de quanto para quanto, a diferença e quem fica de fora) e confirmam. O que já foi pago não muda; o plano anual em aberto fica proporcional (cada mês pelo valor que vale nele, em qualquer ordem dos reajustes), e o anual que nasce depois já nasce assim; o anual escolhido no meio do ano vale só pelos meses que ele troca (o mês já pago ou com comprovante a conferir não entra de novo), ao nascer e em cada reajuste; a cobrança com comprovante a conferir fica de fora e, se o comprovante for recusado, volta para o aviso; só o associado ativo é reajustado (o desligado e o falecido ficam de fora). Cada associado reajustado recebe um aviso no sino, e em Minhas mensalidades vê a faixa da assembleia e o "era R$ …" em cada mês reajustado. O valor antigo fica no histórico e o reajuste na auditoria; o Conselho Fiscal vê tudo, sem os botões.
- **A cobrança automática depois da liberação** (issue #144): as duas regras da liberação passam a valer também depois dela. Só é cobrado o valor aprovado em assembleia, com a data e a ata; o lançado sem elas espera. E nenhuma mensalidade nasce vencida: nem quando o dia de vencimento muda, nem pelo "Gerar agora". Se a geração automática ficar parada de 1º a 10 de abril, abril não se perde: nasce com o vencimento seguinte, 10 de maio. Enquanto falta a ata do valor novo, as cobranças que nascem continuam no último valor aprovado, e o reajuste segue a mesma regra. O plano anual de quem chega depois da AGO, ou o escolhe depois dela, vence com a primeira mensalidade por vencer, não na data que já passou. O que a pessoa já devia continua: quem passa para o anual e volta ao mensal, ou tem a jubilação desfeita, volta a ter os meses que já tinha, e só eles (as mensalidades, com o vencimento de antes). E a liberação ganhou mais uma conferência: toda categoria que paga (Presidente da igreja e Os demais ministros) precisa da mensalidade já valendo quando a cobrança começa. Só a anuidade, ou só um valor que começa depois, não basta: a cobrança não é liberada, e a tela diz qual é a categoria e o que falta, na mesma lista que já mostra a falta da data e da ata. Quando a mensalidade só começa depois, ela mostra as duas saídas: lançar a que vale já no mês em que a cobrança começa, ou esperar, com o dia em que dá para liberar (issue #175). A mensalidade de R$ 0,00, lançada com a ata, conta como valor.
- **A mensalidade ou a anuidade de R$ 0,00 isenta de verdade** (issue #172): quando a assembleia aprova R$ 0,00 para uma categoria, nenhuma cobrança nasce para quem é dela, e a pessoa continua em dia e com direito a voto. Antes, nasciam cobranças de R$ 0,00, que venciam e a deixavam em atraso. A isenção segue o plano de cada um: a mensalidade de R$ 0,00 isenta quem paga por mês; a anuidade de R$ 0,00, quem paga por ano. Se a assembleia voltar a cobrar no meio do ano, as cobranças recomeçam no mês em que o valor novo vale, sem os meses isentos; se o valor for lançado depois, o mês que já venceu não é cobrado. A isenção não apaga dívida: quem troca para a anuidade de R$ 0,00 continua devendo as mensalidades já vencidas, e a tela diz quantas são antes da troca. No reajuste para R$ 0,00, as cobranças em aberto são canceladas, e a tela avisa antes de confirmar. Se o R$ 0,00 foi lançado por engano, é só arquivar o valor em Valores e planos: as cobranças canceladas voltam na geração seguinte, também as vencidas. Em Minhas mensalidades, o isento lê "Nada a pagar"; em Contribuições, aparece como isento, fora da conta de quem paga; e a tela da liberação diz quantos são os isentos.
- **Os prazos da regularização das igrejas na virada do ano:** o documento mandado dentro do prazo e ainda na conferência não suspende a igreja, e a recusa dá 7 dias inteiros para mandar de novo.
- **Os avisos do sino merecem confiança** (issue #143): quando o toque num aviso não chega ao servidor (sem internet, por exemplo), o aviso volta a aparecer como não lido e o sino diz "Não foi possível marcar como lido. Tente de novo."; e o "Marcar todos como lidos" marca só os avisos que já tinham chegado quando o sino mostrou a lista: o aviso que chega depois continua como novo.
- **O convite para cadastrar a igreja** (issue #156): "A igreja que você preside ainda não está no COMEP?", no Início, não aparece mais para o ministro que já está ligado a uma igreja cadastrada. Quem ainda não tem igreja ligada, ou só a escreveu no pedido, continua vendo.
- **A Auditoria, de cara nova e em português claro** (issue #180): em Administração › Auditoria, cada registro diz quando, quem, onde e o que fez numa frase ("Mudou o prazo do pedido de assembleia de 30 para 45 dias", "Deu o perfil Secretaria a…"), sem nenhuma palavra técnica. Dá para buscar por pessoa ou por igreja (o que a pessoa fez e todo registro que mostra o nome dela ou da igreja) ou por assunto (a área ou o dado, como "telefone", "prazo" ou "perfil secretaria"), escolher Hoje, Esta semana ou Este mês, e seguir para os mais antigos. A busca não procura dentro dos textos compridos, como o recado e a observação. Tocar de novo no período atualiza a lista. Ao tocar num registro, aparece "O antes e o depois"; no celular, numa tela própria. O motivo de dar e de tirar um perfil passa a aparecer, e desarquivar aparece como desarquivar. O "Carregar mais" não pula nem repete registro, e, quando a internet falha, há o "Tentar de novo". Quem vê a auditoria não muda; o nome, o telefone e os outros dados das pessoas aparecem a quem lê o cadastro delas, e, para os outros, a tela diz só que o dado existe.

Mudanças feitas na configuração da produção, sem versão nova (decisões do presidente): a cobrança passou a começar em
01/04/2027, e a carga inicial dos associados vai até a AGO de 28/04/2027 (07/12/2026).

## 1.0.0 — 30/11/2026 — a produção

O site oficial (`ieadespa.github.io/comep/`) passou a usar o banco de produção, com dados reais. O ambiente de teste
continua em `/comep/teste/`, com a faixa amarela.

**O que está aberto na produção:** Início, Meu pedido, Meu perfil, Minhas mensalidades, Minha igreja, Cadastrar a
minha igreja, Inscrições, Ministros, Igrejas, Financeiro, Conselho Fiscal, Configurações, Perfis de acesso e Auditoria.
Os outros módulos aparecem no menu como "Em breve" e entram depois de homologados.

O que entrou entre 25/11 e 30/11/2026, para o lançamento:

- **A carga inicial:** o ministro que já era do COMEP faz o pedido pelo "Quero me associar", e a secretaria aprova num passo só, como "associado anterior ao sistema", com a fila ao vivo e o número de registro sem buraco. O ministro cuja igreja ainda não está no sistema é aprovado "em regularização".
- **A igreja muda direto os dados dos ministros dela** (o título, a consagração, a função, o ponto e o "saiu da igreja"), e a secretaria do COMEP vê e desfaz. O título suspenso pela igreja não some por outro caminho.
- **A correção com o documento:** o dado que exige prova (o nome, o CPF, a filiação, o título) só muda com o documento anexo, que a secretaria confere item por item; o documento é apagado 30 dias depois da resposta. A igreja pede a correção do nome e do CNPJ com o Cartão CNPJ.
- **As regras novas da regularização das igrejas:** 30 dias depois da ativação para o documento que falta, o alvará do ano com tolerância até 31/01, a natureza jurídica pelo Cartão CNPJ conferido; para ativar bastam os dados, o endereço, quem preside e o Cartão CNPJ.
- **Os perfis de acesso numa tela nova**, com o motivo de cada perfil dado; o código de acesso antigo deixa de valer quando a pessoa ganha um perfil da diretoria.
- **As Configurações em cartões**, e o termo de uso de dados com o "Agora não" por 7 dias e a retirada do consentimento.
- **Segurança e privacidade:** os avisos no celular com limites, a tesouraria vê só os comprovantes de pagamento, os textos com tamanho máximo, o limite de tentativas do CPF, o CPF e a filiação mascarados na auditoria.
- **Financeiro:** o saldo inicial não muda depois do primeiro lançamento nem num mês aprovado pelo Conselho Fiscal; o evento não se liga a lançamento de outra origem; o aviso do estorno.
- **Desempenho e estabilidade** das telas para muita gente ao mesmo tempo; as correções da homologação (D-05 a D-16).

## Versões de teste (dados fictícios)

### 5.5.0-teste — 17/11 a 24/11/2026 — Fase 5.5: patrimônio, assembleia on-line, telas novas e site vivo

- **Patrimônio e empréstimo às igrejas:** os bens, a agenda, o pedido com o termo de compromisso, a retirada, a devolução e a baixa.
- **Votações e enquetes on-line**, com o voto secreto ou aberto e o item da pauta votado pelo celular dos presentes.
- **Pedido de Assembleia Extraordinária on-line**, com as assinaturas dos associados.
- **O site vivo:** a diretoria e as igrejas do COMEP no site, e os números na página inicial.
- **As telas novas**, em 14 partes: a moldura, o sino e o Início; o módulo Ministros e inscrições; a análise do pedido item por item; a regularização das igrejas (secretaria e pastor); os modelos da credencial e a impressão nova; o Financeiro em 6 funções; o Conselho Fiscal mês a mês; as notificações no celular; a blindagem do Financeiro (toda entrada e saída chega ao caixa com a origem); a segurança e a privacidade (o termo de uso de dados); as assembleias ao vivo (a portaria com o código, o roteiro, o telão e as resoluções).

### 5.0-teste — 14/11/2026 — Fase 5: igrejas, comissões, eventos e comunicação

- A igreja como instituição (o estatuto, o Cartão CNPJ, a diretoria) e o presidente de igreja.
- As comissões; os eventos e projetos com a inscrição pelo site e a Agenda; o mural de avisos e o painel da presidência.
- A revisão geral da Fase 5.

### 4.0-teste — 13/11 e 14/11/2026 — Fase 4: assembleias, reuniões e diretoria

- A convocação com 30 dias, a pauta e o edital no site; a presença pelo QR Code e as justificativas de falta; o quórum, as votações, os desligamentos e a ata assinada; a diretoria e o Conselho Fiscal com os mandatos e os perfis pelo cargo.
- A entrega 4.5: as regras das respostas da diretoria de 14/11/2026. A revisão geral da Fase 4.

### 3.0-teste — 13/11/2026 — Fase 3: credencial do associado

- Os dados da credencial; a credencial digital, a validação pública pelo QR Code e a impressão para dobrar e plastificar; o editor do modelo. A revisão geral da Fase 3.

### 2.0-teste — 12/11 e 13/11/2026 — Fase 2: financeiro

- As contribuições (mensal ou anual, em dia ou em atraso, o pagamento informado com comprovante); o caixa com as despesas autorizadas pelo presidente; a taxa de inscrição isenta e configurável; a prestação de contas com o balanço, o parecer do Conselho Fiscal, o orçamento e os relatórios. A revisão geral da Fase 2.

### 1.0-teste — 11/11 e 12/11/2026 — Fase 1: associação, ministros e igrejas

- Os cadastros de igrejas, ministros, perfis de acesso e auditoria; as Configurações; o pedido de associação e os códigos de acesso sem e-mail; o portal do ministro (Meu perfil, troca de igreja, Minha igreja). A revisão geral, a produção preparada sem dados e o teste com dados fictícios.

### 0.1 — 11/11/2026 — Fase 0: a fundação

- O aplicativo instalável, o login, o menu por perfil, o banco com as regras de acesso e a auditoria, o site institucional com as cores do COMEP, o backup semanal criptografado e o aviso anti-pausa.
