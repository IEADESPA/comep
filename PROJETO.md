# PROJETO — Sistema de Gestão do Conselho de Ministros Evangélicos de Parauapebas (COMEP)

> Documento-base do sistema. Serve para a diretoria aprovar o escopo e para orientar o desenvolvimento no VS Code (com Claude Code).
> Versão 0.38 — 22 de novembro de 2026 — atualizado com as **assembleias ao vivo (entrega 5.5.17: a presença pela tela da portaria, a condução com o roteiro e o telão, o fechamento com as resoluções, e o resumo e o oficial do edital e da ata)**, a **segurança e a privacidade (entrega 5.5.16: o termo de uso de dados com versão e aceite, Meu perfil › Privacidade e Segurança e a sessão de 30 dias)**, a **blindagem do Financeiro (entrega 5.5.15: toda entrada e toda saída de qualquer módulo chega sozinha ao caixa, com a origem, pela função única)**, as **notificações (entrega 5.5.14: o sino com o lido por pessoa, os avisos no celular pelo navegador e o WhatsApp da secretaria)**, a **regularização das igrejas (entregas 5.5.8 e 5.5.9: os 3 níveis, a suspensão com os 30 dias, o documento antecipado, o menor mandato, a natureza jurídica, a igreja sem registro, o cadastro pelo pastor e as filiais)**, a **entrega 5.5.4 (site vivo: diretoria e igrejas no site)**, a **entrega 5.5.3 (pedido de AGE on-line)**, a **entrega 5.5.2 (votações e enquetes on-line)**, a **entrega 5.5.1 (patrimônio e empréstimo às igrejas)**, o **lançamento depois das telas novas e do site vivo (Fase 5.5)**, o **novo roteiro (a igreja como instituição na Fase 5; a Fase 5.5 com patrimônio, assembleia on-line e telas novas)**, a **entrega 4.5 (as regras das respostas de 14/11/2026)**, as **respostas de 14/11/2026 (todas as perguntas pendentes e as da Fase 5 e do lançamento)**, a **revisão geral da Fase 4 e a Fase 4 concluída**, a **entrega 4.4 (diretoria e Conselho Fiscal: mandatos e perfis pelo cargo)**, a **entrega 4.3 (quórum, votações, desligamentos e ata)**, a **entrega 4.2 (presença e faltas)**, a **entrega 4.1 (assembleias e reuniões: convocação, pauta e edital no site)**, a **revisão geral da Fase 3**, a **entrega 3.4 (editor do modelo da credencial)**, o **ajuste da credencial (impressão para dobrar e plastificar, validade por mandato, foto 3×4)**, as **entregas 3.2 e 3.3 (credencial digital, validação pelo QR Code e impressão)**, a **entrega 3.1 (dados da credencial)**, as **decisões sobre a credencial (Fase 3)**, a **revisão geral da Fase 2**, a **entrega 2.3 (prestação de contas) e a Fase 2 concluída**, a **taxa de inscrição isenta (configurável)**, a **entrega 2.2 (caixa)**, a **entrega 2.1 (contribuições)**, o **aceite da presidência**, o **novo calendário** (lançamento com dados reais depois da versão 5.0), os **dados fictícios no teste**, a **revisão geral antes do lançamento** (entrega 1.4), as **respostas da diretoria de 12/11/2026** (títulos, diretoria, dados do site), o **Estatuto do COMEP** (25/05/2021), o **portal do ministro** (entrega 1.3), o **pedido de associação e os códigos de acesso** (entrega 1.2), a **tela de Configurações** (sistema personalizável), a previsão do perfil presidente de igreja, as **primeiras respostas da diretoria** (contribuição, exercício, Conselho Fiscal, quórum, reuniões mensais e carteirinha), as cores do COMEP, a decisão de não enviar e-mails, o login só com e-mail e senha, a Fase 0 concluída e a Fase 1 dividida em entregas. Rascunho para discussão.
>
> - **Situação:** o sistema está em produção desde 30/11/2026 (versão 1.0.0, `CHANGELOG.md`), no site oficial `ieadespa.github.io/comep/`. O estado do projeto (a fase, os marcos e os riscos) fica em `docs/PROJETO.md`.
> - O resumo do estatuto, artigo por artigo, está na **seção 13**.
> - As travas de revisão de cada fase estão na **seção 14**.
> - As perguntas que o estatuto **não** responde, e as respostas da diretoria, estão na **seção 11**.

---

## 1. Objetivo

Organizar a gestão do Conselho em um único sistema gratuito, instalável no notebook e no celular Android, cobrindo:

- um **site institucional** simples, com "Portal do membro" e "Quero me associar";
- o **pedido de associação** de novos pastores e líderes, até a aprovação em assembleia;
- cadastro de **ministros** (associados) e de **igrejas**;
- **contribuições** (taxa de inscrição e contribuição periódica), entradas, saídas, balanço anual e prestação de contas;
- **carteirinha digital** com foto;
- **assembleias e reuniões mensais** (convocação, presença, quórum, votação, ata);
- **diretoria e Conselho Fiscal** (cargos e mandatos);
- **projetos e comissões** do Conselho.

## 2. Princípios (não negociáveis)

1. **Custo zero** na fase atual: nada de domínio, servidor ou plano pago.
2. **Ninguém fica refém**: contas, código e dados pertencem ao Conselho, nunca a uma pessoa.
3. **Nada se apaga de verdade**: registros são *arquivados*; toda alteração fica registrada (quem, quando, o quê). **São duas as exceções**, as duas da LGPD. A primeira é o documento pessoal anexado como prova numa correção (o RG, a CNH, a certidão, o comprovante do CPF, o certificado de consagração): o arquivo é apagado 30 dias depois da resposta da secretaria e fica só o registro "conferido com a CNH, em tal dia, por tal pessoa" (LGPD; decisão do presidente de 25/11/2026, seção 11.6). A segunda são os dados de quem retirou o consentimento, 30 dias depois do pedido atendido (issue #97; decisão da coordenação de 22/12/2026, seção 11.6): os registros ficam, e os dados da pessoa saem deles.
4. **Cada um vê só o que lhe cabe**: o banco de dados bloqueia o acesso, não só a tela.
5. **LGPD**: coletar só o necessário, pedir consentimento no cadastro e permitir que o ministro veja e corrija os próprios dados.
6. **Portabilidade**: o sistema deve poder migrar no futuro para outro servidor sem refazer as telas.
7. **O estatuto manda**: o que o estatuto define vira regra do sistema. O que ele não define fica configurável e é decidido pela diretoria (seção 11).
8. **Nada vai para produção sem revisão**: toda fase passa pelas travas da seção 14 no ambiente de teste antes.

## 3. Quem usa o sistema (perfis)

| Perfil | Quem é (cargo no estatuto) | O que pode fazer |
|---|---|---|
| **Visitante** | Qualquer pessoa | Ver o site institucional e as convocações públicas; pedir associação; validar uma carteirinha pelo QR Code |
| **Ministro** | Pastor ou líder evangélico associado (Art. 7º) | Ver/atualizar o próprio perfil e foto; ver a carteirinha; ver suas contribuições e informar pagamento com comprovante; pedir troca de igreja; confirmar presença em reuniões e assembleias; justificar falta |
| **Presidente de igreja** | Pastor presidente de uma igreja cadastrada, marcado na ficha do ministro: o perfil vem **automaticamente** e define a categoria de contribuição de R$ 40 (seção 4.4). **Não previsto no estatuto**; mantido e a melhorar (14/11/2026): ele **representa a igreja** diante do COMEP | Tudo do ministro + ver os ministros vinculados à sua igreja e se estão em dia; manter os dados, os documentos e a diretoria da igreja (Fase 5); mudar direto o título, a consagração, a função e o ponto dos ministros dela e informar quem saiu (rodada 36); pedir, com o documento, a correção do nome deles, e a do nome e do CNPJ da igreja, com o cartão CNPJ; dar a até 2 pessoas da diretoria da igreja o acesso de secretário (seção 4.3), que muda os ministros como ele e não vê o resto da Minha igreja; na Fase 5.5, pedir itens do patrimônio emprestados |
| **Secretaria** | 1º e 2º secretários (Art. 12, §4º e §5º) | Receber os pedidos de associação e levá-los à assembleia; cadastros de ministros e igrejas; preparar convocações; registrar presença; aceitar ou recusar justificativas de falta (1º secretário); redigir atas (1º secretário); comunicação e avisos (2º secretário) |
| **Tesouraria** | 1º e 2º tesoureiros (Art. 12, §6º e §7º) | Conferir/confirmar pagamentos; lançar entradas e saídas; preparar o balanço anual e os relatórios |
| **Presidência** | Presidente e vice-presidente (Art. 12, §2º e §3º) | Visualizar tudo; convocar assembleias; **autorizar despesas** (Art. 12, §2º, VI); assinar atas com o 1º secretário; gerenciar perfis de acesso |
| **Secretário Executivo** | Art. 12, §8º | Expediente: o acesso da secretaria e da tesouraria (14/11/2026); responsável pelos eventos do Conselho (Fase 5) |
| **Conselho Fiscal** | Membros eleitos (Art. 12 e 14) | Ver todo o financeiro, com os recibos dos ministros e das igrejas (só leitura), e registrar o **parecer anual sobre as contas** (Art. 14). ✅ Fase 2.3 |
| **Administrador técnico** | 1–2 pessoas de confiança (da IEADESPA nesta fase) | Configurações, backups e manutenção (sem poder apagar histórico) |

> Uma pessoa pode ter mais de um perfil (ex.: um presidente de igreja que também é tesoureiro do Conselho).
> Desde a Fase 4.4, os perfis da diretoria e do Conselho Fiscal vêm também do **cargo e do mandato** registrados no sistema (menu Diretoria): presidente e vice → Presidência; 1º e 2º secretários → Secretaria; 1º e 2º tesoureiros → Tesouraria; conselheiros → Conselho Fiscal. Na posse o acesso começa sozinho; quando o mandato termina, termina sozinho. Os perfis dados à mão em "Perfis de acesso" continuam valendo. O secretário executivo recebe Secretaria e Tesouraria (entrega 4.5).

## 4. Módulos

### 4.1 Site institucional e portão de entrada (associação)

- **Página inicial pública:** quem é o COMEP, finalidades (Art. 3º), quem pode se associar (Art. 7º), assembleias e convocações, **Fale com o COMEP** (sede, reuniões mensais, telefone, WhatsApp, e-mail, redes sociais) e CNPJ no rodapé — editáveis em Configurações; o que estiver vazio aparece como "—". Botões **"Portal do membro"** e **"Quero me associar"**.
- **Convocações publicadas no site:** o estatuto cita o site do COMEP como meio oficial de convocação (Art. 16, §2º).
- **Formulário "Quero me associar":**
  - dados pessoais;
  - título ministerial reconhecido pela denominação, com comprovante (credencial ou certificado);
  - igreja e denominação;
  - foto.
- **Declarações no formulário:**
  - concordância com os princípios de fé exigidos (Art. 7º, §1º);
  - concordância com o estatuto e o regimento interno (Art. 10, I);
  - termo de consentimento LGPD.
- **Fluxo do estatuto (Art. 7º):** pedido → análise da Diretoria (secretaria) → **aprovação na Assembleia Ordinária** (registrada com a data e a ata) → ficha aceita pelo associado e por um diretor (aceite eletrônico dos dois) → taxa de inscrição → associado ativo.
- **Associados atuais** ("já cadastrados nesta data", Art. 7º, a): a secretaria cadastra direto, sem passar pela assembleia.
- **Carga inicial** (decisão do presidente de 26/11/2026): o COMEP recomeça do zero, sem lista antiga; o nº de registro começa do 1. Os ministros se cadastram pelo "Quero me associar", também ao vivo, como na reunião de 14/12/2026. Até a data de fim (**28/04/2027**, a da AGO, por decisão do presidente de 07/12/2026, que substitui a de 10/12/2026; nas Configurações, só a presidência muda):
  - a secretaria (ou a presidência) aprova o pedido **num passo só**, com "Aprovar como associado": os itens ainda não conferidos ficam aprovados por quem aprova, um diretor aceita a ficha, e o candidato entra como **associado anterior ao sistema**, sem a assembleia e sem a taxa de inscrição. O número sai na hora, na ordem das aprovações, sem buraco (a tentativa que falha não gasta número);
  - o item recusado, o documento do título que ainda não veio, a igreja escolhida que ainda está em análise e a marca de pastor presidente que não cabe travam a aprovação. A foto do rosto não trava: ele manda depois, pelo Meu perfil;
  - **o ministro cuja igreja ainda não está no sistema** (decisão do presidente de 27/11/2026, rodada 38, que substitui a de 18/11) **é aprovado assim mesmo e fica "em regularização"**: o associado nasce sem vínculo, com a igreja que ele escreveu e a marca de pastor presidente guardadas, e tem até a **AGO de 28/04/2027** para a secretaria ligar o cadastro dele a uma igreja cadastrada e ativada. Não há nada automático: passado o prazo, a secretaria vê "prazo vencido". O selo "Em regularização", com o prazo e a igreja escrita, aparece na ficha, na lista de Ministros e no Meu perfil dele; a tela de ligar a igreja (9.23) é da frente da Igreja. Arquivado o associado, a regularização dele se fecha. O "Mandar para a AGO" (depois da data) continua exigindo a igreja cadastrada;
  - a fila ao vivo (rodada 38, 13.11): quem abre um pedido fica com ele por 10 minutos, "Pegar o próximo" abre o seguinte, e a tela mostra o próximo número antes de aprovar (e lê de novo ao confirmar). Na aprovação vão o recado, que o ministro vê, e a anotação interna, que só a secretaria e a presidência veem (na auditoria, ela vai mascarada);
  - o pedido (rodada 38, 13.9 e 13.10) pede o CPF, o celular, o título e o ano do "Desde" (grava 01/01 do ano, e a ficha mostra só o ano), a igreja (procurada no sistema ou escrita, com o bairro, opcional) e o documento do título. Sem a data de nascimento e sem o nome da mãe (decisões de 28/11/2026, minimização da LGPD): o nome da mãe o ministro preenche depois, no perfil;
  - antes de confirmar, a tela mostra quem já está no cadastro com o mesmo nome, e-mail ou telefone do candidato (o aviso de repetido do "Cadastrar ministro", decisão de 25/11/2026); a aprovação segue com "Aprovar mesmo assim";
  - depois da data, o "Cadastrar ministro" e essa aprovação direta fecham, no banco e na tela: vale o fluxo do Art. 7º (o pedido e a AGO). O "Registrar aprovação" da AGO não muda.
- **Login com e-mail e senha** (decisão de 11/11/2026):
  - **sem "Entrar com Google"**: exigiria manter um cadastro em mais um serviço (Google Cloud), o que se preferiu evitar;
  - **login pelo CPF** fica como ideia para o futuro.
- **Sem envio de e-mail** (decisão de 11/11/2026, seção 5):
  - não há e-mail de confirmação; o pedido só vira associado depois da aprovação na assembleia, então ninguém ganha acesso só por criar login;
  - **primeiro acesso dos associados atuais**: a secretaria cadastra o associado e gera um **código de acesso**, que manda pelo WhatsApp. A pessoa cria o login com o próprio e-mail e o código, e o login fica ligado ao cadastro dela. A ficha de quem foi desligado, ou faleceu, não recebe esse código: quem saiu volta pela assembleia, com um pedido de associação; se pedir os próprios dados, a secretaria atende por outro caminho *(coordenação, 31/12/2026)*;
  - **senha esquecida**: a secretaria ou o administrador técnico gera um código; a pessoa cria uma senha nova com o e-mail e o código. Ninguém da diretoria fica sabendo a senha de ninguém.

### 4.2 Ministros (perfil do associado)

- Dados pessoais, contato, título ministerial (Pastor(a), Evangelista, Presbítero(a), Apóstolo(a), Bispo(a), Ancião, Missionário(a), Diácono / Diaconisa, Cooperador(a) — decisão 9, ampliada em 16/12/2026; a lista fica em Configurações), data de consagração, igreja e denominação.
- Foto (comprimida automaticamente no celular antes do envio).
- Comprovante do título. RG/CPF digitalizados **não** são exigidos pelo estatuto e não são pedidos no cadastro (LGPD).
- **A correção com o documento** (rodada 35, aprovada em 25/11/2026). O dado que exige prova só sai com o documento anexo, e quem anexa escolhe que documento é:
  - o nome completo: RG, CNH ou certidão de casamento; o CPF: RG, CNH ou o comprovante do CPF da Receita; o nome da mãe e o do pai: RG ou certidão de nascimento; o título pedido pelo próprio ministro (inclusive quem preside): o certificado de consagração ou a ata da igreja;
  - o telefone, o e-mail, a função e a igreja não pedem documento;
  - o documento só é aberto pela secretaria e pela presidência, na tela, sem botão de baixar e com a marca "Só para conferir"; quem confere marca, item por item, o que viu no documento antes de aceitar;
  - 30 dias depois da resposta (aceita ou recusada), o arquivo é apagado; a partir desse dia ninguém mais abre (seção 11.6).
- **A igreja muda direto os dados dos ministros dela** (rodada 36, aprovada em 25/11/2026). Quem preside a igreja, ou o secretário dela com o acesso, muda na hora, sem documento: o título (pôr, trocar, suspender e devolver), a data da consagração, a função, o ponto de encontro onde serve e o "saiu da igreja". Nunca o próprio título nem o de quem preside. Tudo fica no histórico com o nome de quem mudou, o ministro recebe no sino (sem o motivo) e a secretaria do COMEP vê as mudanças (Ministros › Mudanças das igrejas) e desfaz, com o motivo.
  - **O título suspenso pela igreja:** o título continua o mesmo, suspenso; ele vota normalmente, mas não pode ser votado, e a credencial mostra "título suspenso pela igreja". O motivo, só o COMEP lê. Enquanto durar a suspensão, o título não muda e a suspensão não some (nem pela ficha do ministro, nem pela correção pedida, nem pela aprovação de um pedido de associação); ela só acaba quando a igreja devolve o título, ou quando a secretaria do COMEP a desfaz, com o motivo, em Mudanças das igrejas. A ficha do ministro mostra a suspensão, com quem suspendeu, quando e o motivo (28/11/2026).
  - **Quem mexeu nos meus dados** (Meu perfil › Privacidade): a frase de cada mudança dos últimos 90 dias, com quem mexeu e o papel dele, inclusive o que o próprio ministro mudou, e o "Algo errado? Pedir correção".
- **Nº de registro** gerado automaticamente pelo banco (vai na carteirinha).
- Situação do cadastro: **pendente, aguardando assembleia, ativo, desligado, falecido** (nunca apagado). O estatuto **não prevê suspensão**.
  - "pendente" e "aguardando assembleia" são etapas do pedido de associação; o cadastro de associado nasce **ativo**;
  - associado ativo recebe automaticamente o perfil **Ministro**; ao sair, perde o perfil;
  - cadastro feito **por engano** (duplicado, pessoa errada) é **arquivado** pela secretaria. Isso não é desligamento.
- Situação financeira, separada: **em dia / em atraso**. Quem está em atraso não vota nem pode ser votado (Art. 11).
- **Desligamento (Art. 8º)**, sempre com motivo:
  - a pedido por escrito;
  - conduta contrária à ética e aos princípios cristãos;
  - transferência pela denominação para outra cidade;
  - três faltas seguidas às assembleias (AGO e AGE; pergunta 22, 14/11/2026) sem justificativa;
  - falecimento.

  A decisão é da Assembleia Ordinária, por 3/5 (decisão 5).

  O sistema pede a confirmação antes de registrar o desligamento ou o falecimento: o registro não se desfaz pela tela.
- **Readmissão** (decisão da diretoria de 25/11/2026; construída depois do lançamento de 03/12): o desligado que volta pela assembleia fica com o **mesmo número de registro**. Os dados que o processo da LGPD já tiver apagado não voltam.
- **Quem arquiva a ficha** (decisão da coordenação do projeto, 22/12/2026): a secretaria ou a presidência, sempre outra pessoa, e nunca a própria. A regra é do banco, e a ficha mostra a frase no lugar do botão. Quem é da diretoria e quer sair pede à presidência.
- **Quem vê o cadastro** (decisão de 25/11/2026, LGPD): a secretaria e a presidência veem a ficha inteira. A tesouraria e o Conselho Fiscal veem **só o nome e o número de registro**, e só de quem aparece no financeiro (quem tem cobrança, pagamento informado ou plano, e quem lançou, conferiu ou assinou alguma coisa do financeiro); nada de e-mail, telefone ou observações da secretaria.
- Ao cadastrar um ministro, o sistema avisa se já existe alguém com o mesmo nome, e-mail ou telefone, e pede a confirmação antes de gravar (decisão de 25/11/2026). O CPF repetido o banco já recusa.
- Histórico de igrejas e de títulos; pedido de troca de igreja.

### 4.3 Igrejas

- Cadastro: nome, CNPJ, denominação e bairro (das listas de Configurações), endereço, telefone e nome do pastor presidente.
- O **pastor presidente** associado é marcado na ficha do ministro (uma igreja tem um só por vez) e recebe o perfil Presidente de igreja.
- Perfil da igreja com a lista de ministros vinculados.
- **A igreja como instituição** (14/11/2026 — o novo presidente quer um COMEP que represente e apoie as igrejas da cidade, não só os ministros):
  - a igreja guarda o **estatuto**, o **cartão CNPJ** e a **diretoria dela**, com os mandatos; a secretaria do COMEP confere;
  - o **presidente da igreja** a representa diante do COMEP: mantém os dados e os documentos, acompanha os ministros dela (em dia ou não) e pede correções no cadastro deles;
  - **o nome e o CNPJ da igreja** (D-10: o desenho aprovado da Minha igreja e a decisão de 22/11/2026; rodadas 33 e 35, 25/11/2026): quem preside pede a correção pelo "Pedir correção" da Minha igreja › Dados, **com o cartão CNPJ anexo** (no nome, também a ata que mudou o estatuto, se o nome mudou de verdade); o sistema confere os dígitos do CNPJ (também o alfanumérico) e se ele não está em outra igreja. A secretaria ou a presidência confere com o cartão aberto ao lado (Igrejas › Para conferir › Correções da igreja) e aceita (a correção entra sozinha no cadastro e o cartão vai para os Documentos da igreja) ou recusa com o motivo, e a resposta chega no sino de quem pediu. Ninguém aceita o próprio pedido, e o pedido de quem deixou de presidir a igreja não se aceita: a secretaria recusa com esse motivo, e quem preside agora pede de novo (#212, 22/12/2026). A denominação continua só com a secretaria;
  - **o secretário com o acesso** (rodada 36): quem preside dá a até 2 pessoas da diretoria da igreja o acesso para mudar os dados dos ministros dela. A pessoa precisa ser ministro associado e em dia e estar na diretoria da ata que vale hoje, e quem preside confirma que o estatuto da igreja põe o cargo dela como responsável pelo cadastro. O acesso vale até o fim do mandato dela e acaba antes se quem preside tirar, se ela deixar de ser associada ou se a igreja deixar de estar regular. O secretário não dá acesso a outros, não mexe nos documentos nem na diretoria e não muda o próprio título;
  - o **peso da igreja** é o número de ministros associados: uma igreja com 50 ministros tem mais voz que uma com 5. Isso serve de base para as regras de apoio (Fase 5.5).
- **A regularização das igrejas** (decisões do usuário com a diretoria, 18/11/2026; entregas 5.5.8 e 5.5.9; os prazos mudaram com as decisões do presidente de 26/11/2026, abaixo). O COMEP representa a classe diante da prefeitura e das autoridades: as igrejas irregulares queimam o conselho, e as grandes e regulares não entram. Base no estatuto: o Art. 7º (o título comprovado numa denominação, com a carta de uma igreja) e a exigência dos princípios de fé, que não se prova sem estatuto. As regras viram pauta da reforma do estatuto; o sistema já funciona com elas.
  - **A igreja em 3 níveis**, calculados pelo sistema todos os dias, pelas datas dos documentos (ninguém precisa clicar):
    - **regular**: estatuto, Cartão CNPJ como organização religiosa, ata da diretoria em dia e **alvará de licenciamento** válido (o alvará já inclui o Corpo de Bombeiros e a Vigilância Sanitária; vale até 31/12);
    - **suspensa**: passou o prazo do documento que faltou na ativação (abaixo, "Sem transição"), ou venceu a ata (o mandato) ou o alvará. **No vencimento, sem carência**: fica suspensa no dia seguinte ao vencimento (ou desde a ativação, se ele já tinha vencido). A exceção é o **alvará do ano**: o que vence em 31/12 só suspende se o novo não chegar até **31/01** (chegou e espera a conferência, não suspende); depois disso, valem os 30 dias de sempre. O pastor presidente tem **30 dias** só para mandar o documento (a Minha igreja vira "o caminho de volta", com a contagem); sem mandar, o **perfil de pastor presidente é bloqueado** (ele continua ministro associado) e só a secretaria manda o documento pela igreja. **A recusa depois do prazo**: se o pastor mandou dentro do prazo e a secretaria só recusou depois dele, ele ganha **7 dias**, contados da recusa, para mandar de novo, e não perde o perfil na hora. Os 7 dias **não se somam ao 31/01** do alvará do ano (correção de 27/11/2026). Os avisos de 60 e 30 dias antes vão ao pastor presidente: a responsabilidade é dele;
    - **sem registro** (sem CNPJ, estatuto ou ata): cadastro simples e limitado. Não pega empréstimo do patrimônio (sem CNPJ, não há como fazer o contrato) e ninguém recebe o perfil de pastor presidente (sem ata, não há mandato). Os ministros dela podem ser associados (em readequação). Tem **4 meses (120 dias)**, contados da ativação, para se registrar, e o prazo não se estende (26/11/2026).
  - **O documento antecipado**: o alvará do ano seguinte e a ata da próxima diretoria podem ir **antes de vencer**. Conferidos, ficam guardados e **entram sozinhos no dia certo**, sem nenhum dia de suspensão (dica de governança).
  - **A diretoria da igreja vai com a ata**: cada cargo com um ministro associado ou o nome completo, e o mandato de cada cargo ("mesmo mandato para todos", com a exceção de quem entrou depois). A ata vale até o **menor mandato**; não existe mandato sem prazo nem vitalício. A secretaria confere a mudança mostrando como estava e como fica.
  - **Quem preside a igreja, na ata da diretoria toda** (#254; decisões da coordenação do projeto de 22/12 e 29/12/2026): o acesso de presidente da igreja nunca muda sozinho por ela. A pergunta "Quem preside a igreja?" abre para a secretaria e a presidência quando a ata traz outro presidente, ou quando não traz ninguém como presidente e quem tem o acesso não aparece nela em cargo nenhum. O nome do presidente escrito à mão, igual ao do cadastro, não abre nem fecha. Se ninguém tem o acesso, a secretaria marca o presidente na ficha do ministro. O cargo de presidente acrescentado depois à mesma ata se decide com a #226. A eleição parcial mandada antes da posse vai esperar o dia da posse, como a ata toda, em issue própria. *A confirmar com a coordenação (escolha da equipe técnica): na ata sem presidente, o nome só abreviado, ou o nome igual ligado a outra pessoa do cadastro, não conta como quem tem o acesso, e a pergunta abre.*
  - **Natureza jurídica**: vale a do **Cartão CNPJ conferido**, e não a do cadastro, nos dois sentidos (26/11/2026): com o Cartão conferido, a ficha não muda a natureza; muda-se mandando o Cartão novo. O Cartão deve estar como **organização religiosa** (Código Civil, art. 44, IV: uma conquista dos pastores que vieram antes). Associação privada é aceita com prazo: **4 meses (120 dias)**, contados da ativação ou da conferência do Cartão CNPJ que mostra "associação privada", para mudar para organização religiosa e mandar o Cartão novo (configurável). O fim do mandato da diretoria não conta mais, porque há estatutos de 10 anos. Passou o prazo: suspensa, como o documento vencido.
  - **Sem transição** (decisões do presidente de 26/11/2026, que substituem a transição até a AGO de 28/04/2027): o documento que falta tem **30 dias, contados da ativação da igreja** no sistema (o cadastro pela secretaria, a ativação da igreja cadastrada pelo pastor ou a regularização da igreja sem registro), para a igreja que já existe e para a nova. Nesses dias a igreja **não fica suspensa**: fica regular, com a pendência e a data ("falta o alvará (até …)"; no Início do pastor, "a igreja está em regularização"). Passado o prazo sem o documento, ela fica suspensa, e valem os 30 dias de sempre para mandar antes do bloqueio do perfil (a leitura confirmada em 27/11/2026). Nada conta antes da ativação, então a igreja não nasce com o perfil do pastor bloqueado.
  - **O cadastro completo**, em 5 passos (dados com a natureza, endereço e contato, pastor e diretoria com o mandato, documentos e revisar), pela secretaria (o documento lançado por ela pela ficha da igreja já entra conferido: 11.8) ou **pelo próprio pastor** (ministro associado): a igreja fica em análise, a secretaria confere item por item (dados, endereço, diretoria e cada documento) e ativa; ele vira o pastor presidente dela. **Para ativar** (a Q5, decisão do presidente de 27/11/2026) bastam os dados e o endereço aprovados, quem preside e o **Cartão CNPJ conferido** (sem outro Cartão esperando a conferência). O estatuto, a ata e o alvará podem vir nos 30 dias depois da ativação, pelas regras de 26/11/2026; a igreja sem a ata ativa, e a diretoria e o mandato são conferidos quando a ata chegar (28/11/2026).
  - **Os documentos**: PDF ou foto, **até 25 MB por arquivo**, em quantas partes precisar (até 20); a foto é reduzida no aparelho.
  - **Filiais**: congregações, pontos de culto e células, numa gestão simples (sem lista de membros; usam o CNPJ e os documentos da matriz; a congregação com templo próprio também). O responsável é **só ministro associado** da igreja (se não houver, fica sem responsável). A localização é opcional: o link do Google Maps vira a latitude e a longitude (o mapa da cidade vem depois).
  - A igreja ganha o ano de fundação, os membros (aproximado), o CEP, o e-mail, o site e a **convenção** estadual ou nacional (opcional); a denominação ganha a **tradição** (pentecostal, batista, reformada…).
  - **Central de regularização** (módulo Igrejas): as suspensas com a contagem dos dias para mandar, o que vence nos próximos 60 dias, a associação privada com o prazo, o que falta e ainda está no prazo (os 30 dias depois da ativação e o alvará na tolerância de janeiro) e as sem registro, com o prazo para se registrar, para chamar para perto. As regras (30 dias para mandar, a tolerância do alvará até 31/01, 7 dias depois da recusa, 120 dias da associação privada e 120 da igreja sem registro) só a presidência muda; antes de salvar, a tela mostra quais igrejas mudam de situação hoje, e só a confirmação grava.
  - **Na agenda**, a secretaria registra o empréstimo direto (já aprovado), sem passar pelo "pedir emprestado".
  - **O histórico**: a secretaria também registra o documento que já venceu (o alvará do ano passado, a ata da diretoria anterior), que, lançado pela ficha da igreja, entra conferido e conta para a situação (11.8). O pastor presidente manda só o que vale agora ou o seguinte.
  - **Na Minha igreja** (o pastor presidente): os documentos em cartões, com a validade e a barra do prazo; o cartão abre a página do documento (o atual, "Atualizar" com o passo a passo do envio antecipado, e o histórico); a aba Filiais; e, suspensa, só "o caminho de volta", com a contagem dos 30 dias. Os avisos de 60 e 30 dias antes chegam pelo sino. O ministro que ainda não está ligado a uma igreja do COMEP vê, no Início, o convite para cadastrá-la.

### 4.4 Financeiro

- **Contribuição dos associados** (respondido pela diretoria em 11/11/2026):

  | Categoria do associado | Mensal | Anual (pago em abril) |
  |---|---|---|
  | Presidente de igreja | R$ 40,00 | R$ 400,00 |
  | Não presidente de igreja | R$ 20,00 | R$ 200,00 |
  | Jubilado | isento | isento |

  - o associado paga **por mês** ou **o ano inteiro em abril**;
  - o **exercício** vai de **1º de abril a 31 de março**;
  - a **categoria é automática**:
    - jubilado (marcado na ficha) é isento;
    - quem tem o perfil **Presidente de igreja** (pastor presidente marcado na ficha) paga R$ 40/R$ 400;
    - os demais pagam R$ 20/R$ 200;
  - os valores são definidos pela Assembleia Ordinária (Art. 7º, §3º): ficam configuráveis e guardam o histórico, para os próximos reajustes;
  - vencimentos e escolha entre mensal e anual: pergunta 18.
- **As cobranças se geram sozinhas** (Onda 1, plano aprovado em 07/12/2026), **depois da AGO** (decisão do presidente de 07/12/2026: a Assembleia pode mudar o valor das mensalidades; a AGO não tem data fixa, pode ser no começo de abril ou uma AGE em março com efeito em abril, rodada 41 de 08/12/2026). Até a liberação, nada é gerado, nem pela rotina nem pelo botão "Gerar agora": sem a liberação, nada (a regra falha fechada). A liberação é um ato da **tesouraria ou da presidência** (o mesmo papel que muda a configuração do financeiro; uma pessoa basta), **uma vez só**, no dia que eles escolherem depois da AGO; fica na auditoria, e liberar de novo não muda a data. **Ela só abre com os valores aprovados pela assembleia:** cada valor de mensalidade e de anuidade que a cobrança vai usar (das categorias que pagam: o que vale no início do exercício e os que entram em vigor depois) precisa da data da assembleia e da ata, lançadas em Valores e planos; sem nenhum, também não (R2 da rodada 42, aprovada pelo presidente em 09/12/2026). **E toda categoria que paga precisa da mensalidade já em vigor quando a cobrança começa** (coordenação do projeto, 16/12/2026, issue #144): só a anuidade, ou só um valor que começa depois, não basta, porque cada mês dela que vence não seria mais cobrado; a tela diz qual categoria e o que falta (sem a mensalidade, ou desde quando ela começa, com as duas saídas: lançar a que vale desde o mês em que a cobrança começa, ou esperar, com o dia em que dá para liberar; issue #175), junto da falta da data e da ata. A mensalidade de R$ 0,00 lançada com a ata conta como valor, e a falta da anuidade, sozinha, não segura. **A mensalidade ou a anuidade de R$ 0,00 isenta** (issue #172, 16/12/2026): nenhuma cobrança de R$ 0,00 nasce, e a pessoa continua em dia e vota. A isenção é de cada valor, conforme o plano da pessoa: a mensalidade de R$ 0,00 isenta quem paga por mês; a anuidade de R$ 0,00, quem escolheu o anual. O valor que deixa de ser zero no meio do exercício volta a ser cobrado do mês em que ele vale, sem cobrar os meses isentos (o anual conta do primeiro mês com a anuidade maior que zero, e vence com ele); se ele for lançado depois, o mês que já venceu no dia em que a geração o vê não nasce (vale desde outubro e é lançado em 20/12: cobra de janeiro em diante). **A isenção não apaga o que a pessoa já devia** (17/12/2026): na troca para a anuidade de R$ 0,00, só saem as mensalidades que ainda vão vencer, as vencidas continuam em aberto, e Minhas mensalidades diz isso antes da troca; e a anuidade que já venceu não se troca pela mensalidade de R$ 0,00, nem quando a pessoa passou depois para uma categoria isenta. O que já tinha nascido no valor antigo continua em aberto até o reajuste, como em todo valor novo, com uma exceção: **quem deixa de pagar no meio do ano** (coordenação do projeto, 22/12/2026), porque passou a uma categoria isenta ou porque a assembleia aprovou o R$ 0,00 na sua, tem as mensalidades dos meses seguintes canceladas sozinhas, como isentas, por uma rotina diária às 2h50. Os meses contam daquele em que a pessoa deixou de pagar, que a rotina guarda: o mês que volta a aberto depois (o comprovante recusado, o estorno) também sai, se ainda não venceu. Continuam em aberto as já vencidas, a do mês da mudança e a anuidade; a paga não muda, e a que tem comprovante a conferir espera a resposta da tesouraria. No R$ 0,00 aprovado, as que continuam em aberto saem pelo reajuste, com o valor antigo no histórico. Se a pessoa volta a pagar, nascem de novo só os meses que ainda não venceram. **O R$ 0,00 lançado por engano tem volta:** arquivado o valor, a geração seguinte traz de volta as cobranças que ele cancelou, também as vencidas, pelo valor em vigor (as vencidas que a rotina diária isentou, pelo valor da categoria que as isentou; o anual que só diminuiu volta pelo reajuste, como todo valor corrigido); enquanto o R$ 0,00 está lançado, os meses dele foram isentos de verdade e não viram dívida, também quando só a data ou a ata dele é corrigida (issue #246), e também se, depois da correção, um valor maior que zero for lançado do vencimento do mês em diante: esse valor cobra os meses seguintes (issue #247). **As duas regras valem juntas, também com um R$ 0,00 mais antigo ainda em vigor** (28/12/2026): o que decide é o que valia no vencimento do mês, sem o engano. Se era um valor maior que zero, que o engano trocou (arquivado no mesmo dia em que o engano entrou) ou cobriu, o mês volta, também o vencido. **Na dúvida, o mês já vencido continua isento** (confirmado pela coordenação em 31/12/2026), em dois casos: nenhum valor maior que zero tinha sido lançado antes do vencimento (o R$ 0,00 errado existia desde o começo); ou a correção relança, no mesmo dia, o R$ 0,00 mais antigo e o valor maior que zero, e este começa num mês posterior ao de antes (valia desde abril e volta desde junho), porque o sistema não distingue isso de um valor novo. A exceção: quem trocou de plano enquanto o valor errado estava lançado só recupera os meses que faltarem ao voltar ao plano de antes (a mensalidade foi a R$ 0,00 por engano, e a pessoa passou ao anual: ele cobre só os meses que ainda estavam em aberto, e os outros voltam se ela voltar ao mensal). **Três limites da marcação de quem preside** (22/12/2026), que a tesouraria confere: desmarcado por engano e marcado de novo depois, o mês que venceu no meio foi isento e não volta; se a pessoa troca para o anual depois de marcada de novo e antes da madrugada, o anual cobre só os meses que estavam em aberto; e o dia em que ela deixou de pagar é o da última mudança em qualquer dado da ligação dela com a igreja (também a função): se a rotina ficar parada na virada do mês e houver outra mudança nesses dias, o mês que acabou de começar pode ficar em aberto. **A correção do R$ 0,00 se faz inteira no mesmo dia** (23 e 28/12/2026): arquivar e lançar o certo. São três limites. Quando o R$ 0,00 estava certo e só a data ou a ata muda, sem outro R$ 0,00 em vigor para os meses, uma madrugada no meio traz os meses isentos de volta, vencidos, para todos, e a data certa, lançada depois, só os tira com um novo reajuste. Quando o R$ 0,00 era engano e a correção relança também um R$ 0,00 mais antigo, é o contrário: se o valor maior que zero só é lançado no dia seguinte, os meses já vencidos não voltam. E, com um R$ 0,00 mais antigo em vigor, eles também não voltam se o próprio engano atravessou a meia-noite (o valor certo arquivado às 23h50 e o R$ 0,00 lançado à 0h05). "Quando a cobrança começa" é o primeiro mês que ainda não venceu no dia da liberação; quando esse mês é março e nenhum valor, nem a mensalidade nem a anuidade, está em vigor nele, é abril (a AGE de março com efeito em abril, rodada 41): definição da construção. **A liberação gera na hora** as cobranças do exercício (pergunta 3, 09/12/2026): liberada no dia do vencimento, o mês nasce vencendo nesse dia, sem esperar a rotina da madrugada; é um ato só (se a geração falhar, nada é liberado). **Liberar só depois de lançar os valores aprovados pela AGO:** o sistema confere a data da assembleia e a ata de cada valor, mas não que sejam os desta AGO, e o que a rotina gerar pelo valor antigo não se desfaz pela tela (a cobrança cancelada não volta a ser gerada); a tela da liberação (Contribuições › Cobranças do ano, issue #135, rodada 42) mostra, antes de liberar, os valores que a cobrança vai usar, com a assembleia de cada um, e o que nasce se liberar hoje; quando a assembleia manteve os valores, o "Informar a assembleia" (em Valores e planos) completa a data e a ata dos valores já lançados (a ata precisa de ao menos uma letra ou um número). O reajuste no meio do exercício está no item seguinte. Liberada, uma rotina do banco roda todo dia às 3 h (horário de Parauapebas) e gera, para cada associado ativo, as cobranças que faltam no exercício atual, a partir do 1º dia dele (1º de abril), pelos valores gravados na hora de gerar: nunca antecipa o exercício seguinte (o portão de 07/12/2026), e segue sozinha nos anos seguintes. **Nenhuma mensalidade nasce vencida na liberação** (rodada 41): a que já venceu no dia da liberação não é gerada (liberada até 10/04, as 12; liberada em 29/04/2027, abril, que venceu em 10/04, não nasce: 11, a primeira vencendo em 10/05). O **anual** de quem escolheu cobre os mesmos meses: liberada no meio do exercício, ele é proporcional (como o de quem entra no meio) e vence com a primeira mensalidade que nasce; inteiro, vence na AGO, mas nunca antes do dia da liberação (R1 da rodada 42, aprovada em 09/12/2026). Nos anos seguintes, abril nasce em 1º de abril, com o vencimento de sempre. **As duas regras valem também depois da liberação** (issue #144, 15/12/2026): (1) nada é cobrado sem o valor aprovado em assembleia, com a data e a ata; o lançado sem elas espera (sem nenhum aprovado, nada nasce); (2) nenhuma mensalidade nasce vencida: o mês que já venceu no dia em que se gera não nasce, mesmo com o dia de vencimento mudado ou pelo "Gerar agora". **Se a rotina ficar parada de 1º a 10 de abril, abril não se perde** (coordenação do projeto, 16/12/2026): nasce com o vencimento seguinte, 10/05, uma vez só, também no anual. **A parada mais longa é escolha técnica da construção, não decidida pelo responsável:** a mesma condição (o que venceu antes da primeira geração do exercício nasce com o vencimento seguinte) vale para os outros meses, e todos eles vencem no mesmo dia (parada até 15/06, abril, maio e junho vencem em 10/07; parada até 10/03, os 12 vencem em 10/03); o limite é o fim do exercício: se a rotina só voltar a partir de 11/03, o exercício não nasce mais. Num ano de parada, abril também nasce, vencendo em 10/05, para quem já estava no cadastro e só passa a ser cobrado depois da volta da rotina e até 10/05 (o admitido em abril, o que volta a ativo, o que tem a jubilação desfeita); quem é cadastrado depois do vencimento de abril paga só a partir do cadastro, como sempre. O que a pessoa já tinha não "nasce", volta: quem escolhe o anual e volta ao mensal, e quem tem a jubilação desfeita, volta a ter os meses que a troca ou a jubilação cancelou, e só eles; as mensalidades voltam com o vencimento de antes, e o anual inteiro, se a AGO já passou, volta vencendo com a primeira mensalidade por vencer. **Confirmado pela coordenação do projeto em 16/12/2026:** enquanto falta a assembleia do valor novo, cobra-se o último aprovado (a geração, o reajuste e o aviso dele pela mesma regra; o que já nasceu passa ao valor novo pelo reajuste); e o anual de quem chega depois da AGO, ou de quem já tem as 12 mensalidades e o escolhe depois dela, vence com a primeira mensalidade por vencer (quem já tem mês vencido não ganha prazo novo). **Fica como está:** com o exercício já gerado, quem é cadastrado na véspera do vencimento e encontra a rotina parada nesse dia começa no mês seguinte; e se a rotina rodar e falhar só para uma pessoa, quem for consertado depois do vencimento perde esse mês e começa no seguinte (a regra da parada é só para o exercício que ainda não nasceu para ninguém). **Quem é cadastrado depois da liberação**, mesmo com a admissão antiga, paga só a partir do cadastro, sem nenhuma mensalidade vencida (pergunta 4, 09/12/2026): a primeira é a que vence depois do dia do cadastro (cadastrado em 20/08, a primeira vence em 10/09; cadastrado no próprio dia 10, o mês seguinte, porque a rotina só gera na madrugada seguinte), e o anual cobre os mesmos meses. Nada se repete, o jubilado não recebe cobrança e a cobrança cancelada pela tesouraria não volta. Quando cria alguma, a tesouraria recebe um aviso com quantas foram (sem tesouraria, a presidência); se a rotina falhar para alguém, o administrador técnico e a tesouraria são avisados. O botão "Gerar agora" (Contribuições › Cobranças do ano) faz o mesmo na hora, para o exercício escolhido, também só depois da liberação. O botão, a rotina e a liberação não rodam ao mesmo tempo: um espera o outro.
- **O reajuste no meio do exercício** (issue #136, rodada 42; a A4 da rodada 41 e as decisões do portão de 10/12/2026): há duas assembleias por ano, e as cobranças em aberto passam ao valor novo. Lançado um valor novo (com a data da assembleia e a ata), Cobranças do ano avisa quantas cobranças em aberto ainda estão no valor antigo; a tesouraria ou a presidência escolhem a partir de que mês (o 1º de um mês, desde a vigência; a assembleia pode decidir um mês depois), veem a prévia (de quanto para quanto, a diferença e quem fica de fora) e confirmam com o "Conferi". **O que já foi pago nunca muda**; a mensalidade com comprovante a conferir fica de fora (recusado o comprovante, volta ao aviso); o jubilado, o desligado e o falecido ficam de fora (o presidente, 10/12/2026: as cobranças de quem saiu não mudam e ele não recebe aviso). **O plano anual em aberto é sempre a soma, mês a mês, de 1/12 do anual que cada mês vale**, em qualquer ordem dos reajustes (o anual de maio a março, a R$ 330 por ano até setembro e a R$ 385 de outubro em diante: 5 × 330/12 + 6 × 385/12 = R$ 330,00); o anual que nasce depois (a troca do mensal pelo anual ou o associado novo) já nasce assim. **Os meses são só os que o anual substitui** (reconferência de 14/12/2026): na troca, as mensalidades em aberto; o mês pago adiantado ou com comprovante a conferir fica fora, ao nascer e em todo reajuste (o anual guarda os seus meses). O reajuste é do exercício do mês escolhido: o valor de uma AGE de março, lançado depois de abril, é reajustado no exercício novo, a partir de abril. Cada associado alcançado recebe um aviso no sino com o valor novo, desde quando e a assembleia, e em Minhas mensalidades cada cobrança reajustada mostra "era R$ …". Fica o histórico (o valor de antes de cada cobrança), que a tesouraria, a presidência e o Conselho Fiscal leem, e a auditoria; o reajuste é um ato só (se uma cobrança da prévia não muda, nada é reajustado).
- **Taxa de inscrição:** **isenta** (decisão de 12/11/2026). A assembleia pode definir um valor depois, em Configurações → Mensalidade e vencimentos (a taxa de inscrição). Quando houver valor, é cobrada uma vez de quem for admitido pela assembleia, com prazo configurável (padrão: 30 dias); quem entrou no cadastro inicial não paga e o jubilado é isento.
- **Os dados para pagar** (issue #182, telas 10.9 e 10.10 da rodada 38): a tesouraria ou a presidência cadastram, em Configurações › Pagamentos, a chave PIX (o CNPJ, um e-mail, um telefone ou a aleatória; nunca o CPF de uma pessoa), em nome de quem ela está, o banco, a agência e a conta. Ficam em tabela própria (`dados_pagamento`), fora da `dados_comep`, que o site mostra: vê quem é do COMEP, e o visitante não. Toda mudança fica na auditoria, com o antes e o depois, e avisa no sino quem é da presidência, pelo perfil dado à mão ou pelo mandato (o aviso não diz a chave nem a conta). O telefone precisa ter um DDD que existe e o formato de celular ou de fixo; o que também é um CPF válido pede a confirmação de que é um telefone. Se os dados mudaram depois de a tela abrir, o banco recusa salvar, e a tela mostra os de agora. O ministro vê em Minhas mensalidades › Como pagar, com o QR do PIX, feito no próprio aparelho, sem valor (serve para todos). Enquanto nada foi cadastrado, a página diz que a chave e a conta ainda não foram informadas e manda perguntar à tesouraria; o pagamento em dinheiro continua. Sem contribuição em aberto, ela diz que não há nada a pagar agora, e o caminho para o "Informar pagamento" só aparece quando há o que informar.
- **Informar pagamento**: o ministro anexa o comprovante (PIX/depósito); a tesouraria confere e confirma. A mensalidade marcada que sai da lista com a troca de plano não vai no informe, e a troca de plano diz antes o que faz e pede confirmação (issue #182).
- Situação automática **em dia / em atraso**, com lista de inadimplentes. Só vota e é votado quem está com a mensalidade em dia (Art. 11; diretoria, 11/11/2026).
- **Categorias de receita do estatuto** (Art. 17): contribuições dos associados, ofertas, doações e outras receitas.
- **Despesas**: lançadas pela tesouraria e **autorizadas pelo presidente** (Art. 12, §2º, VI). O sistema registra quem autorizou e quando.
- **Contas** (caixa, conta bancária) e lançamentos com comprovante e categoria.
- **Balanço anual (prestação de contas)**, em quatro passos:
  1. o 1º tesoureiro prepara;
  2. a diretoria analisa;
  3. o Conselho Fiscal dá parecer;
  4. a Assembleia Geral aprecia.

  (Art. 12, §6º, III; Art. 14; Art. 15, I)

- **Orçamento e plano anual de trabalho** para apreciação da assembleia (Art. 15, I).
  - O orçamento é o previsto de cada categoria do caixa. Ele se prepara em rascunho, vai para a assembleia ("Mandar para a assembleia", com a AGO ou a AGE, se já marcada) e só é aprovado depois de mandado. Mandado, não muda, a não ser que volte para o rascunho; aprovado, não muda mais.
  - O plano anual de trabalho é feito de atividades: o mês (dentro do exercício, ou "ao longo do ano"), o que é, quem cuida, a categoria do orçamento e quanto custa. Ele muda junto com o orçamento (só em rascunho). Nada se apaga: a atividade sai do plano arquivada.
- **As telas (Fase 5.5, entrega 5.5.12):** o módulo tem 6 funções na coluna da esquerda, cada uma com as subfunções:
  - Contribuições (o painel, por igreja, as cobranças do ano, os valores e os planos);
  - Comprovantes (para conferir e os já conferidos);
  - Caixa (o extrato do mês, com o saldo depois de cada linha; as contas e as transferências);
  - Despesas a autorizar (os cartões, as autorizadas e as recusadas);
  - Orçamento (os cartões por categoria e o plano anual de trabalho);
  - Prestação de contas (as etapas do balanço com os números, o mês a mês e o balanço para imprimir).
- **O Financeiro blindado (Fase 5.5, entrega 5.5.15; pedido do usuário de 20/11/2026):** toda entrada e toda saída de qualquer módulo chega sozinha ao caixa, ligada à origem. **A regra vale para todo módulo que recebe ou paga, inclusive os que ainda vêm** (os Eventos novos, com os lotes e a inscrição na hora na portaria, em dinheiro; os cursos do COMEP; a Assessoria; os planos do certificado):
  - **uma função só grava no livro-caixa** (`interno.registrar_lancamento`). O banco recusa qualquer outra gravação, até de outra função do sistema. O módulo chama a função e liga o lançamento à origem;
  - **o lançamento gravado não muda** (o valor, a conta, a data, a categoria e a origem). Para corrigir, cancela-se com o motivo e lança-se de novo. Nada se apaga;
  - **item pago num módulo tem sempre o lançamento** (restrições no banco): a contribuição paga, a inscrição paga e o modelo exclusivo pago;
  - **cancelar o lançamento devolve a origem para "a pagar"**: a contribuição volta para "em aberto", a inscrição volta a esperar o pagamento, o modelo exclusivo volta a esperar o pagamento e a compra deixa de estar ligada ao bem;
  - **outra pessoa estorna**: ninguém cancela no Caixa a própria contribuição, nem o pagamento do modelo exclusivo da igreja em que é parte; outra pessoa da tesouraria ou da presidência faz (22/12/2026, a mesma regra de conferir, registrar e cancelar a cobrança);
  - **cancelar a origem paga estorna o lançamento**: a inscrição paga só a tesouraria ou a presidência cancelam, com o motivo;
  - **o evento lança a própria despesa** (para a autorização do presidente, como as outras, só com o orçamento aprovado) **e a própria receita avulsa** (patrocínio, oferta);
  - **o extrato mostra de onde veio cada valor**, com o link para a origem e o filtro por origem. O mês do Conselho Fiscal também mostra a origem. Os números dos módulos são lidos do caixa: a fonte é uma só;
  - **os cursos e os eventos das IGREJAS não passam pelo caixa do COMEP**: o dinheiro é da igreja, e o COMEP só divulga.
- Relatórios: mensal, anual, por categoria, por igreja; exportação em PDF e planilha (CSV).
- Sem gateway de pagamento nesta fase (evita taxas). PIX automático fica para o futuro.

### 4.5 Credencial do associado (digital e física)

Decisões de 12/11/2026 (administrador técnico, com base na credencial que já usa), **revistas em 13/11/2026** depois de ver a primeira versão no sistema de teste:

- **Duas formas da mesma credencial:**
  - **digital:** aparece no sistema ("Minha credencial") e no app instalado no celular;
  - **física:** impressa em papel e **plastificada**. A de PVC fica para depois (é cara e desnecessária agora).
- **Validade: o fim do mandato da diretoria em curso** *(revisto em 13/11/2026)*:
  - a credencial traz **"Válida até"** com essa data;
  - sem a data informada, ela diz **"Válida enquanto associado ativo"** *(22/12/2026, texto a confirmar pela diretoria)*;
  - a **digital** passa sozinha para o mandato seguinte: na posse da nova diretoria, o sistema emite outra, com novo QR Code;
  - a **impressa** vale até a data que está nela. **Depois da posse da nova diretoria, é preciso imprimir de novo**; passada a data, o QR Code da antiga mostra "vencida";
  - o QR Code abre a página pública de validação, que mostra a situação **de agora**:
    - se o associado está ativo;
    - se está em dia ou em atraso com a contribuição, **sem dizer o que isso dá de direito** *(revisto em 15/12/2026)*;
    - se a igreja suspendeu o título, sem o motivo;
    - até quando a credencial vale;
  - vale também para quem entra no meio do mandato (pergunta 21);
  - em Credenciais → Validade e verso há **duas ações separadas**, para um erro de digitação não estragar nada:
    - **corrigir** a data do mandato em curso: todas as credenciais dele acompanham;
    - **registrar o novo mandato** (posse), com confirmação: as credenciais são renovadas.
- **O que vai na credencial:**
  - **cabeçalho do COMEP**, bonito: logo e nome do Conselho;
  - **foto 3×4**, nome, **CPF**, **filiação** (pai e mãe — é credencial de um conselho municipal, não de igreja);
  - **nº de registro** (o número do associado), **data de ingresso** no Conselho e a **validade**;
  - título;
  - **função/cargo na igreja**, a que a igreja informa ao Conselho;
  - **igreja pela sigla** (nome curto, porque há nomes enormes) **e o CNPJ**. Igreja sem CNPJ ou sem sigla aparece como **pendência** para o associado resolver;
  - no **verso**: QR Code, texto de rodapé configurável e espaço para outros dados que se quiser. O texto padrão não fala da validade, que já está na frente *(22/12/2026)*.
- **A credencial não fala de votar nem de ser votado** *(decisão do presidente, 15/12/2026)*, em nenhuma forma: a tela, a impressa, a conferência pelo QR Code, a faixa da readequação e a lista da secretaria. Ela identifica o ministro; quem vota se confere na assembleia (seção 4.6).
  - O desenho é conferido toda vez que aparece, e a frase antiga da faixa ("sem direito a voto") sai ali: vale também para uma versão gravada antes, que continua guardada como foi salva.
  - **O título suspenso pela igreja** aparece ao lado do título ("Evangelista · título suspenso pela igreja") na Minha credencial, na impressa e na conferência pelo QR Code, e como etiqueta na lista. O **motivo não aparece**: só o COMEP lê (seção 4.2).
- **Desenho:** cada item tem o seu lugar fixo. **O nome fica numa linha só** (a letra diminui para caber), e nenhum texto comprido corta ou empurra o item vizinho (o CNPJ, por exemplo).
- **Página pública de validação:** mostra só nome, foto, título, nº de registro, igreja (sigla) e a situação. Não mostra CPF nem filiação.
- **Privacidade e correções** *(revisão geral da Fase 3, 13/11/2026)*:
  - CPF e filiação, só a própria pessoa, a secretaria e a presidência veem;
  - o nome, o CPF e a filiação vão na credencial: depois de preenchidos (o nome, depois da associação), só a secretaria corrige.
- **Física:**
  - tamanho padrão de cartão (**CR80: 85,6 × 54 mm**). A capa plástica usada é uns 10 mm maior, o que deixa uma borda boa;
  - **frente e verso juntos, lado a lado, sem espaço entre eles:** recorta-se em volta, **dobra-se ao meio**, põe-se na capa e plastifica-se. Não se recorta frente e verso separados (isso só seria para o PVC);
  - 5 credenciais por folha A4, com linha de recorte em volta e marcas da dobra *(revisto na Fase 5.5: 4 por folha, com espaço, sangria e marcas de corte; ver "Impressão das credenciais" abaixo)*.
- **Editor de credencial:** o desenho fica num **modelo editável** — onde fica cada coisa, fotos, cores e formas. Assim dá para mudar o conceito da credencial no futuro sem programar.
- **Vários modelos, um por grupo** (decisões do usuário nas rodadas 7 a 12, 18/11/2026; entregas 5.5.10 e 5.5.11). Exemplos: a diretoria com outra cor, o ministro comum, quem tem 10 anos de COMEP, os pentecostais com a chama, o modelo exclusivo de uma igreja.
  - Cada modelo tem **nome**, a regra de **quem recebe** e a **ordem**. Quem se encaixa em mais de um recebe o que vem **primeiro na ordem**; sem nenhum que sirva, fica o **modelo padrão** (o que existia antes virou o padrão).
  - O desenho de cada modelo continua em **versões que não mudam nem se apagam**: dá para voltar a qualquer uma. O modelo novo nasce **rascunho** (ninguém recebe) até "Salvar e usar" ou "Pôr em uso".
  - **Quem recebe**: as condições em 3 grupos, exigindo **todas** ou **qualquer uma**:
    - da pessoa: cargo na diretoria do COMEP (enquanto durar o mandato), título, tempo de COMEP, pastor presidente, jubilado, membro de comissão, forma de admissão;
    - da igreja: a igreja, a denominação e a **tradição** da denominação (pentecostal, batista, reformada…);
    - do tempo: só entre duas datas (ex.: jubileu do COMEP) ou só durante o mandato da diretoria em curso (guarda a data do fim; a posse seguinte não estica o modelo).
    - Sem nenhuma condição, ninguém recebe o modelo. A tela mostra quem recebe **hoje** e, com a regra mudada e ainda não salva, **como vai ficar**.
  - **Modelo exclusivo de uma igreja**: a igreja paga à parte (exemplo do usuário: R$ 300,00) para os ministros dela terem um modelo com as cores dela. Guarda o valor, quem pediu e o pagamento; **só vale depois de pago** e só para os ministros daquela igreja. O pagamento é registrado pela **tesouraria ou pela presidência** (é dinheiro), com a **entrada do caixa** ligada se houver (a tesouraria lança a entrada no Caixa, como em qualquer receita). **Quem preside a igreja que paga, ou tem o acesso "Recibos" dela, não registra nem desfaz o pagamento:** outra pessoa da tesouraria ou da presidência faz, como nas contribuições (16/12/2026, #173). Também espera outra pessoa quem está sem a ficha de associado ativa e tem ou teve ligação com a igreja (a confirmar na homologação). Depois de pago, a igreja e o valor não mudam. Só a igreja com registro tem modelo exclusivo.
  - **O tamanho do cartão** fica dentro do modelo, em mm: o padrão de cartão de crédito (85,6 × 54 mm), o crachá em pé (54 × 85,6), a carteirinha maior (100 × 70) ou outro; os cantos retos (guilhotina) ou redondos, a sangria (2 mm) e a área segura (3 mm). Mudou o tamanho, os itens acompanham na mesma proporção. No crachá em pé, os itens dos modelos do sistema mudam de lugar (os dados vão para baixo da foto), e a foto, o logo e o QR Code ficam do mesmo tamanho; o ajuste que a pessoa fez vai junto, e a tela avisa se um item ficar por cima de outro. A volta ao cartão deitado devolve o que estava montado; com o editor fechado e aberto de novo e a maioria dos itens mexidos, ela pode embaralhar os itens, e a tela avisa, e o logotipo próprio pode voltar menor. Do crachá vão 3 por folha A4, e o pedaço que sobrou é de um ou de dois terços dela *(23/12/2026, #243)*.
  - **O editor na tela inteira** (rodada 8, opção 1): a barra vermelha em cima (voltar, o nome, frente e verso, desfazer, o zoom, "Ver com" os dados de um ministro, testar a impressão e "Salvar e usar"); à esquerda, Prontos, Textos, Dados, Imagens, Formas, Fundo (cor, degradê, imagem e marca d'água), Camadas e Versões; no meio, o cartão com as réguas e as guias de corte, sangria e área segura; à direita, o item escolhido (letra, tamanho, peso, cor, alinhamento, posição, girar, transparência, a letra que diminui no nome comprido) e o cartão. No celular, o editor avisa que é feito no computador.
- **O ministro em readequação** (o da igreja sem registro, seção 4.3) recebe **sempre** o modelo de readequação, que não sai da ordem e não pode ser trocado: uma categoria mais baixa, **cinza, com a faixa de aviso** ("Em readequação"; até 15/12/2026, dizia também "sem direito a voto"), a **igreja sem registro** e o **prazo** (o da igreja dele: 120 dias da ativação, configuráveis na Central de regularização; antes de 26/11/2026, a AGO de 28/04/2027). No editor se escolhe onde vai a faixa (rodapé, topo ou um dos lados). A faixa aparece também na conferência pelo QR Code. Regularizada a igreja, a credencial dele volta aos modelos comuns sozinha.
- **O obrigatório não sai, por nenhum caminho** *(correção do portão, 15/12/2026)*: o que está na lista de "Símbolos", abaixo, e, no modelo de readequação, a **faixa "Em readequação"**. O editor e o banco recusam salvar, e pôr em uso, um desenho em que um deles falte, saia do cartão ou não dê para ler; a tela diz qual é e por quê.
  - A versão gravada antes não muda, e a que está em uso continua valendo. Uma versão antiga sem um obrigatório não volta ao uso: abre-se no editor, acrescenta-se o que falta e salva-se uma nova.
  - **Escolha técnica, a confirmar com o presidente:** QR Code de pelo menos 15 mm (o limite de que o editor já avisava), foto de pelo menos 18 × 24 mm (a menor dos modelos aprovados), símbolo de pelo menos 5 mm, letra de pelo menos 5,2 pt (a menor de um obrigatório nos modelos aprovados) e cor que se destaque do fundo (contraste de 4,5, da norma de acessibilidade WCAG). O símbolo do COMEP é o item "Logo do sistema"; uma imagem enviada não conta, porque o sistema não sabe o que ela mostra.
- **Nunca** a frase "não representa o COMEP" na credencial: o estatuto deixa a diretoria escolher um ministro para representar o conselho, e a frase feriria o direito do membro.
- **Impressão das credenciais** (rodadas 8 a 11; substitui as "5 por folha" acima): só **lado a lado, com dobra** (frente e verso em folhas separadas foi descartado, porque a impressora não encaixa o verso); **4 por folha**, com **5 mm de espaço** entre as credenciais e **2 mm de sangria**; as **marcas de corte fora da sangria**; a impressão começa **sempre no alto** e as vagas que sobram saem **em branco**, sem a palavra "livre" e sem marcas; **folha nova ou pedaço já cortado**: a pessoa diz quantas cabem no pedaço (meia folha, A5, cabe 2), as primeiras vão nele e o resto em folhas inteiras. O pedaço e as folhas se imprimem à parte, porque vão em papéis diferentes.
- **Sem a foto ou o CPF no cadastro, a credencial não se imprime** *(decisão da coordenação do projeto, 16/12/2026)*. Vale para todo caminho: o ministro imprimindo a dele, a secretaria imprimindo a de um e a impressão de várias.
  - A tela diz o nome e o que falta. Na impressão de várias, quem está completo imprime, e quem não está fica de fora.
  - As outras pendências (a sigla e o CNPJ da igreja, o nome da mãe, o título, a função) continuam só com aviso.
  - A conta é a das pendências que o banco já faz, pelo cadastro. Se a foto existe e só não carregou na hora (ainda carregando ou com erro), o botão não imprime e diz de quem é, em vez de sair sem ela; a impressão do próprio navegador (Ctrl+P) também não leva a credencial para o papel.
  - A credencial na tela e a conferência pelo QR Code não mudam.
- **A troca da própria foto muda a credencial na hora**, sem aprovação da secretaria *(decisão da coordenação do projeto, 16/12/2026; já era assim)*. Na página do QR Code, a foto nova entra logo depois da troca; se a cópia falhar na hora, entra na primeira vez em que a credencial for aberta. A impressa fica com a foto antiga até ser impressa de novo.
- **A secretaria e a presidência também enviam e trocam a foto do ministro**, pela ficha dele *(decisão da coordenação do projeto, 16/12/2026, issue #170)*, com o mesmo botão e os mesmos limites de "Meu perfil". Antes, só o próprio ministro enviava, e quem não usa o sistema ficaria sem a impressa.
  - Ninguém mais troca a foto de outra pessoa: nem a tesouraria, nem o Conselho Fiscal, nem o administrador técnico, nem quem preside a igreja, nem outro ministro. A regra vale no banco e no armazenamento.
  - A finalidade é a credencial: a secretaria e a presidência só enviam a foto de **associado ativo**, com ou sem conta no sistema *(decisão da coordenação do projeto, 21/12/2026)*. O jubilado e o ministro em readequação são ativos; o desligado, o falecido e o cadastro arquivado, não, e na ficha deles o botão não aparece. O envio da própria foto, em "Meu perfil", não muda.
  - O cadastro e o pedido de associação só aceitam, como foto, o arquivo da foto da própria pessoa, venha de quem vier (a tela, a aprovação do pedido ou o dono do banco).
  - O ministro vê em "Quem mexeu nos meus dados" que a foto foi trocada, e por quem.
- **Símbolos** (rodadas 10 e 11): uma biblioteca de **desenhos próprios em SVG** (nunca emojis), os gerais da fé e os de cada tradição (não só 6: as denominações grandes também). Os **logotipos oficiais não são copiados da internet**: a secretaria envia o arquivo que a denominação fornecer. Na frente, há o que é **obrigatório** (não sai: nome, nº de registro, validade, QR Code, foto e o nome e o símbolo do COMEP), o **padrão** (vem pronto e muda de lugar e de cor) e o **opcional**; o **verso** é onde se personaliza à vontade. A biblioteca e os logotipos ficam em Credenciais › Símbolos; no modelo, o item "logotipo da denominação" mostra, em cada credencial, o da denominação da igreja da pessoa.

### 4.6 Assembleias e reuniões

- **Três tipos de encontro:**
  - Assembleia Geral Ordinária: na **2ª quinzena de abril e de outubro** (Art. 16, §6º);
  - Assembleia Geral Extraordinária: quando necessário (Art. 15);
  - **reunião mensal** (Art. 7º, §3º): **não tem efeito de AGO nem de AGE** (diretoria, 11/11/2026). Nela não se vota o que é da assembleia; o sistema registra a presença e as faltas.
- **Convocação:**
  - feita pelo presidente com **no mínimo 30 dias de antecedência**; o sistema não deixa marcar com menos;
  - publicada no site e avisada por e-mail/WhatsApp (Art. 16, §2º).
- **Pedido de Assembleia Extraordinária:** por **3/5 dos associados** ou pela maioria simples do Conselho Diretor, sempre com a pauta (Art. 16, §3º).
  - **No sistema (entrega 5.5.3, 17/11/2026):** em "Assembleias" → "pedidos de AGE", um associado em dia (ou membro do Conselho Diretor) abre o pedido com o assunto, a justificativa e a pauta, e já assina; os outros assinam ali (as assinaturas são vistas pelos associados, como num abaixo-assinado) e podem retirar a assinatura enquanto o pedido colhe assinaturas.
  - A conta: **3/5 dos associados aptos** (ativos e em dia, como no quórum), arredondado para cima, ou **mais da metade do Conselho Diretor** em mandato (o Conselho Fiscal não entra). Vale a situação de hoje de quem assinou: quem caiu em atraso deixa de contar.
  - A coleta tem prazo (nas regras das assembleias; 30 dias). Atingida a meta, o pedido fica guardado com a conta do momento e não muda mais.
  - A presidência (ou a secretaria) **marca a AGE a partir do pedido**: a assembleia nasce em preparo com a pauta do pedido e o "quem pediu" preenchido; a convocação segue as regras de sempre.
- **Presença:** registrada no sistema, que vale como "livro ou outro controle similar" (Art. 16, §1º). **Três jeitos de marcar** (Fase 5.5, entrega 5.5.17; rodada 15, opção 3):
  - **a tela da portaria:** um celular ou tablet na entrada mostra um QR Code e um **código de 6 letras que muda a cada minuto**; o ministro lê o QR (abre a página do encontro e marca sozinho) ou digita o código no próprio celular. Vale o código do minuto e o do minuto anterior; o errado ou vencido não marca;
  - **a credencial lida** pela secretaria (o QR Code da carteirinha);
  - **pelo nome**, pela secretaria (quem chegou atrasado ou está sem a credencial).
  - A lista mostra como cada um marcou e se vota (em dia). A presença abre 6 horas antes e fecha 18 horas depois do horário marcado, ou quando a lista é encerrada.
- **A condução ao vivo** (entrega 5.5.17; rodada 15, o painel da opção 1, o roteiro da opção 3 e o telão da opção 2):
  - **o roteiro:** a abertura (Introdução, Oração e Oportunidade, ajustável por encontro), as pautas do edital, **as que chegaram no período** (a secretaria junta durante a reunião) e o encerramento. Na AGE, a pauta nova entra só como informe (só vai a votação o que estava no edital); na reunião mensal, também, e a decisão vira resolução;
  - **a votação por pauta:** o item de agora pode ir a votação pelo celular dos presentes em dia (secreta ou aberta) ou ser contada à mão; o resultado vem do sistema;
  - **o telão:** a tela para a TV ou o projetor da sede, fora da moldura, com o quórum, o item de agora e a votação (a parcial só no voto aberto). Segue o tema claro ou escuro, **sem fundo preto** (decisão do usuário);
  - **os convidados:** registrados por nome e "quem é"; não votam e não contam no quórum.
- **O fechamento** (entrega 5.5.17; rodada 15, opção 3): o painel com os presentes, as faltas, as votações e as resoluções. **As resoluções** são protocoladas pela secretaria durante a reunião, com **número por ano** (01/2027, 02/2027…); a anulada fica registrada com o motivo e o número não volta. Depois da primeira assinatura da ata, nada disso muda mais.
- **O edital e a ata têm o RESUMO e o OFICIAL** (regra da rodada 30): o resumo é feito e guardado no sistema (a ata é assinada nele pelo 1º secretário e pelo presidente); **o oficial é feito no Word e registrado no cartório, e não passa pelo sistema**. O sistema gera o texto do oficial para copiar e colar no Word, com o cabeçalho, a qualificação de quem assina e o registro entre colchetes, para completar lá: **os dados pessoais dos diretores não ficam na tela**. Registrada, a ata oficial entra no sistema em PDF.
- **Quórum de instalação** (Art. 16, §4º; diretoria, 11/11/2026):
  - 1ª chamada: **metade mais um dos associados aptos** (em dia na data da assembleia);
  - 2ª chamada, 60 minutos depois: com os presentes.
- **Votação:**
  - só associados **em dia** votam e são votados (Art. 11);
  - maiorias: simples; **3/5** para desligamento (Art. 8º); **2/3** para reforma do estatuto, em assembleia convocada para isso (Art. 21);
  - o sistema calcula se cada deliberação atingiu a maioria exigida.
- **Atas:** redigidas pelo 1º secretário e assinadas por ele e pelo presidente (Art. 12, §2º, IV e §4º), com anexo da ata assinada.
- **Faltas às assembleias (AGO e AGE; pergunta 22, 14/11/2026):**
  - o associado justifica a falta ao **1º secretário**, que aceita ou recusa a justificativa (diretoria, 11/11/2026);
  - com **2 faltas seguidas** sem justificativa, o sistema avisa o associado e a secretaria;
  - com **3**, o caso vai para a pauta da assembleia (Art. 8º, IV).
- Histórico de assembleias e reuniões.
- **Os números do estatuto ficam em Configurações** *(13/11/2026: a diretoria pensa em reformar o estatuto)*: antecedência da convocação (30 dias), meses e dia da AGO (abril e outubro, a partir do dia 16), minutos até a 2ª chamada (60) e faltas seguidas (2 para avisar, 3 para a pauta).
- **Pergunta 10 (diretoria atual):** por decisão do administrador técnico (13/11/2026), o fim do mandato fica com a data fictícia do teste até a diretoria informar.

### 4.7 Projetos e comissões

- **Comissões permanentes e temporárias** (educação, segurança, saúde, política, cidadania — Art. 3º, IV), com membros indicados pela diretoria (Art. 9º, III).
- **Projetos e eventos** (encontros, seminários, conferências — Art. 3º, VII): responsável, período, orçamento, situação; lançamentos financeiros vinculados.

### 4.8 Comunicação

- Mural de avisos (geral, por igreja ou por perfil), administrado pela secretaria (Art. 12, §5º). A **presidência** também pode tirar um aviso do ar *(22/12/2026)*: só tirar, sem escrever, corrigir nem trazer de volta. O histórico guarda quem tirou, e a secretaria recebe um recado no sino com o aviso, quem tirou e quando (#237).
- Botão de envio por WhatsApp (link gratuito, sem API paga).
- **As notificações (Fase 5.5, entrega 5.5.14; decisões do usuário de 18/11/2026):**
  - **A principal é a notificação no celular pelo navegador** (push), sem custo e mesmo com o aplicativo fechado: a convocação, os prazos, os documentos e a contribuição. **Sem e-mail e sem SMS.**
  - **O sino** mostra as notificações de cada pessoa, guardadas no banco: o "lido" vale em todos os aparelhos. Elas nascem quando as coisas acontecem: a assembleia ou a reunião convocada (todos os associados), a votação aberta (quem pode votar), o pedido de AGE (quem pode assinar), o aviso novo no mural (quem é do COMEP), a pendência no pedido de associação, o comprovante conferido e o item da igreja devolvido. Os documentos da igreja 60 e 30 dias antes de vencer e a igreja suspensa (urgente) saem uma vez por dia, para o pastor presidente.
  - **Ativar no primeiro acesso:** o Início pergunta "Receber os avisos no celular?". Em Meu perfil › Avisos, a pessoa escolhe o que chega no celular e o **silêncio à noite** (das 22h às 7h, só o urgente). O recado da secretaria e o pedido de associação chegam sempre.
  - **Sair do sistema desliga os avisos daquele aparelho** (#101); os outros aparelhos da pessoa continuam. "Sair de todos os outros aparelhos" desliga os avisos deles. Ao entrar de novo, em qualquer tela, quem tinha ativado volta a receber ali.
  - **"Parar de receber neste aparelho" dura até a pessoa ativar de novo** (#159): a escolha vale por pessoa e por aparelho, também depois de sair e entrar.
  - **O WhatsApp é um botão da secretaria**, nunca envio automático: na ficha do ministro, "Falar pelo WhatsApp" escolhe a mensagem pronta (contribuição, assembleia, credencial ou livre), deixa ajustar e abre o WhatsApp de quem clica com o texto. Ao lado, "Mandar pelo aplicativo" põe a mesma mensagem no sino da pessoa.
  - **"Lembrar todos"** (Financeiro › Contribuições): o lembrete vai para quem está em atraso e ainda não mandou o comprovante, uma vez por dia.
  - **O envio** é a função `enviar-avisos` do Supabase, com o par de chaves do envio (VAPID) nos *Secrets* e o agendamento a cada 5 minutos. Para ligar: `docs/avisos-no-celular.md`. Até lá, os avisos ficam no sino.

### 4.9 Auditoria e segurança

- Registro automático de toda criação/alteração/arquivamento.
- Tela de auditoria para presidência e administrador técnico: a busca por pessoa, igreja ou assunto (acha todo registro que mostra o nome, em qualquer ligação; não procura dentro dos textos compridos), o período (Hoje, Esta semana, que começa no domingo, e Este mês; depois, os mais antigos), cada registro numa frase em português (quando, quem, onde e o que fez) e "O antes e o depois" (aprovada em 21/11/2026; construída na issue #180). Toda área, campo ou código novo que o banco registra precisa de nome em `src/dados/nomesDaAuditoria.ts`: sem ele, um teste falha. O registro inteiro é da presidência; o administrador técnico vê que houve uma mudança, onde e quando, e procura só pelo assunto (decisão da coordenação do projeto, 22/12/2026).
- **O termo de uso de dados (LGPD; Fase 5.5, entrega 5.5.16; rodadas 19, 20 e 22):**
  - Quem é do COMEP (tem perfil de acesso) vê o termo **na tela inteira logo depois de entrar**, até aceitar a versão que vale: o resumo em 9 pontos, o termo completo em 10 partes (para ler e baixar) e o **dado sensível** — a fé, que a LGPD protege (art. 11, I) — com o consentimento destacado. Sem marcar o consentimento, não se aceita. "Agora não" deixa usar o sistema e pergunta de novo no próximo acesso, **por 7 dias** contados do primeiro "Agora não" daquela versão (nunca antes de a versão valer há 7 dias); a tela diz até que dia. Depois disso, o sistema só abre com o termo aceito: o "Agora não" vira "Sair do sistema", e a faixa explica que não querer aceitar é pedir o desligamento (rodada 38, termo-lgpd-3, aprovada em 27/11/2026).
  - O opcional é escolha separada: receber avisos pelo WhatsApp e aparecer na lista de aniversariantes. Os dois nascem desmarcados e, sem escolha, valem "não" (11.8). A pessoa muda depois em Meu perfil › Privacidade.
  - O aceite guarda a versão, a data, a hora e o aparelho. **A versão publicada não muda nem se apaga**; a versão nova (com o que mudou) pede o aceite de todos de novo, a partir da data escolhida.
  - O texto da versão 1 é uma **minuta** (o sistema mostra "Minuta"): entrou assim na produção, e a revisão de um advogado vem depois (está nos riscos do `docs/PROJETO.md`).
  - O candidato (sem perfil) dá o consentimento no pedido de associação, como já era.
  - A secretaria (Administração › Termo de uso de dados) vê as versões e quem aceitou, manda o lembrete pelo sino para quem falta, prepara a versão nova e responde os pedidos de exclusão e de retirada do consentimento, com o prazo de 15 dias e, na retirada, as mensalidades em aberto (que não impedem a saída). Na retirada, primeiro se escolhe entre atender e "A pessoa desistiu"; atender mostra o que vai acontecer e pede a confirmação na própria tela (portão de 28/11/2026); por 30 dias, a pessoa pode mudar de ideia, e a secretaria ou a presidência desfaz a saída (issue #97). Atender a retirada tira os perfis de acesso da pessoa, associada ou não, com o motivo na auditoria (menos o Administrador técnico, que só a IEADESPA tira), e registra o desligamento a pedido (Estatuto, Art. 8º, I) no dia, quando ela é associada; "A pessoa desistiu" fecha o pedido sem desligar, e a pessoa vê "Você desistiu do pedido" (decisões de 28/11/2026). Quem tem cargo ou perfil da diretoria só tem a retirada respondida pela presidência, e ninguém responde o próprio pedido, em todos os tipos (issue #205): nele, a tela mostra o aviso no lugar da resposta (issue #215). A lista dos pedidos fica só com a secretaria e a presidência; o administrador técnico vê as versões e quem aceitou (issue #204).
- **Meu perfil › Privacidade:** o termo aceito; **baixar os meus dados (PDF)** (issue #98, 17/12/2026): tudo o que o sistema guarda da pessoa, em português simples, inclusive o que saiu de uso e ficou só no histórico, pela janela de imprimir do navegador ("Salvar como PDF", como os recibos). De outra pessoa, nunca o nome: só o papel ("o COMEP", a igreja, "Tesoureiro do COMEP"). Não vão: o rascunho e a versão que outra substituiu (a pauta antes da convocação, o placar corrigido, a ata da igreja reenviada), o nome e o telefone de quem a pessoa inscreveu num evento, as anotações internas da secretaria (a folha avisa, igual para todos, que elas podem existir e como pedir), o texto dos avisos automáticos (vai o título; o recado escrito para a pessoa vai inteiro), os arquivos em si (vai a lista, com o tipo e a data), o voto secreto (o sistema não o guarda), as senhas e as chaves. **Tabela ou coluna nova com dado de pessoa entra no arquivo, ou na lista do que fica de fora, com o motivo escrito** (`testes/banco/meus_dados.test.ts` confere pelo catálogo do banco); pedir correção (Correções); **retirar o consentimento** (rodada 38): é pedir o desligamento e a exclusão dos dados, numa página própria que mostra o que acontece (a secretaria responde em até 15 dias; a pessoa sai do COMEP; por 30 dias, dá para voltar atrás; depois, os dados saem; essa limpeza automática está construída e nasce desligada, e a tela só mostra um dia com ela ligada: issue #97, seção 11.6) e o que fica guardado (para sempre, o nome e o número de associado, que não é dado a outro; até o prazo ser definido, o título, as igrejas, as atas, as anotações da secretaria, os aceites do termo, o nome nas inscrições em eventos e o histórico; os pagamentos, pelo prazo da lei contábil). Quem está só no pedido de associação tem a mesma aba, mais curta, com "Apagar os meus dados" (issue #213). Com mensalidade em aberto, a pessoa é orientada a procurar a secretaria, mas o pedido **não é barrado pela dívida** (LGPD, art. 8º, § 5º): o valor fica registrado pelo prazo da lei e, se ela voltar, volta com ele; quem mexeu nos meus dados nos últimos 90 dias (da auditoria), com a frase completa de cada mudança (rodada 36); as escolhas opcionais.
- **Meu perfil › Segurança:** a senha; ficar conectado **30 dias** em cada aparelho (depois, entra de novo); sair dos outros aparelhos. Trocar a senha também tira a pessoa dos outros aparelhos e desliga os avisos deles; este continua conectado (#207). **Sem e-mail e sem SMS.**
- **A chave de acesso (a digital ou o rosto) está pronta e desligada** (issue #99, tela 23.10; o roteiro para ligar está em `docs/digital.md`). Ligada: obrigatória para quem tem perfil de acesso e para quem preside a igreja, com 30 dias para cadastrar; depois do prazo, sem ela, a pessoa entra só como ministro, e o perfil volta na hora do cadastro. Opcional para o ministro. A cada digital cadastrada, a pessoa é avisada no sino. Sem o aplicativo autenticador e sem "confiar neste aparelho" (31/12/2026). Quem perdeu o celular é liberado pela secretaria ou pela presidência; quem tem perfil ou cargo da diretoria ou do Conselho Fiscal, ou é administrador técnico, só pela presidência, a mesma regra do código de nova senha (31/12/2026); alguém da presidência, só por outra pessoa da presidência ou, sem outra, pela IEADESPA. Assinar documentos com ela fica para outra entrega. Enquanto está desligada, todos entram com o e-mail e a senha, e a tela diz "Em breve".

### 4.10 Diretoria e Conselho Fiscal

- **Composição do Conselho Diretor** (Art. 12): presidente, vice-presidente, 1º e 2º secretários, 1º e 2º tesoureiros e secretário executivo.
- **Conselho Fiscal:** **3 membros**, mandato de **4 anos**, com as mesmas datas do Conselho Diretor (diretoria, 11/11/2026).
- **Mandato:** 4 anos, com reeleição permitida; cargos voluntários e sem salário (Art. 12).
- **Eleições:** registradas na assembleia; só candidatos e eleitores em dia (Art. 11).
- **Perfis automáticos:** os perfis de acesso da diretoria vêm do mandato vigente.
- **O Conselho Fiscal mês a mês (Fase 5.5, entrega 5.5.13):** o Conselho aprova as contas de cada mês do exercício (abril a março), vendo cada lançamento com o comprovante.
  - Ele aprova, aprova com ressalva ou pede esclarecimento à tesouraria, sobre o mês ou sobre um lançamento. Enquanto houver pergunta sem resposta, o mês não se aprova. A tesouraria responde no próprio módulo, com o comprovante que faltava.
  - A aprovação guarda os números do mês. Se eles mudarem depois, a aprovação deixa de valer e o mês volta para a análise; a antiga fica arquivada.
  - Uma pessoa do Conselho decide; os outros membros assinam junto. Quem tem perfil da diretoria não decide.
  - O parecer do ano (Art. 14) só sai com os 12 meses aprovados, e o texto vem dos meses e das ressalvas. Os meses sem movimento se aprovam de uma vez.
- Histórico de todas as diretorias.

### 4.11 Configurações (sistema personalizável)

Pedido de 11/11/2026: o que muda com o tempo não fica preso no código, e sim numa tela de **Configurações**:

- **Dados do COMEP:** o nome e a sigla, o CNPJ, a sede, o WhatsApp da secretaria, o e-mail, o Instagram, o YouTube e a reunião mensal (decisão 14). Desde as Configurações em cartões (rodada 38, aprovada em 27/11/2026), o que estiver vazio não aparece no site (antes, aparecia "—"), e o telefone e o Facebook saíram da tela (as colunas ficam no banco).
- **Listas:** bairros e títulos de ministro, cada item com quantos o usam (as denominações ficam em Igrejas › Denominações). A secretaria, a presidência e o administrador técnico incluem, renomeiam e arquivam itens.
- **Valores da contribuição:** a tesouraria e a presidência lançam o valor novo, com a data em que passa a valer e a assembleia que aprovou. O valor anterior fica no histórico.
- **Pagamentos** (issue #182): a chave PIX, o banco, a agência e a conta do COMEP (seção 4.4). Só a tesouraria e a presidência mudam; sem nenhum dos dois, o início das Configurações mostra "Falta preencher".
- **Carga inicial dos associados** (26/11/2026): a data de fim da carga inicial (seção 4.1). Só a presidência muda.
- Arquivar um item tira ele das opções, mas não apaga nada: o que já usava esse item continua guardado.
- Novas listas entram aqui conforme forem surgindo (ex.: tipos de projeto, motivos de desligamento).

### 4.12 Patrimônio e apoio às igrejas (Fase 5.5)

- Registro de bens móveis e imóveis em nome do COMEP (Art. 18), comprados com as contribuições (pelo caixa): som, palcos, cadeiras (300 a 400)…
- **Empréstimo às igrejas:** o presidente da igreja pede os itens para uma data; a **agenda** mostra o que está livre (também frente aos eventos do COMEP); ele assina um **termo de compromisso** de zelar pelo patrimônio; o sistema registra a retirada e a devolução.
- **Regras de apoio** a definir pela diretoria: por exemplo, igrejas já estabelecidas podem precisar só de cadeiras; o peso da igreja (ministros associados) conta. A ideia é que o associado veja o benefício do que paga.
- **Como ficou (entrega 5.5.1, 17/11/2026):**
  - **Bens:** nome, categoria, quantidade, se pode ser emprestado, forma de aquisição (compra, doação, legado — Art. 18), data, valor de cada um, onde fica guardado e a compra no caixa (a tesouraria liga o bem à saída). Cadastram a secretaria (o secretário executivo), a tesouraria e a presidência.
  - **A quantidade não se edita:** entra por "Acrescentar" (com a origem) e sai por "Dar baixa" (com o motivo). As baixas ficam no histórico (equipe e Conselho Fiscal veem).
  - **O pedido:** o pastor presidente pede para a própria igreja, escolhe o período e os itens (o sistema mostra quanto está livre) e aceita o termo; o texto do termo aceito fica guardado no pedido. A equipe também pede em nome de uma igreja, sem a antecedência, e **reserva para os eventos do COMEP** (já entra aprovada).
  - **A aprovação:** a secretaria ou a presidência aprova; o banco confere de novo a agenda (dois pedidos ao mesmo tempo não emprestam o mesmo item duas vezes). Recusar pede o motivo. Na aprovação aparece o peso da igreja (ministros associados e em dia).
  - **Retirada e devolução:** a equipe registra quem levou; na devolução conta o que voltou, e **o que faltou sai do patrimônio** (baixa ligada ao empréstimo, com a explicação obrigatória). O termo é impresso com as linhas de assinatura.
  - **Regras configuráveis (a presidência muda), até a diretoria decidir:** antecedência do pedido (3 dias), prazo máximo (7 dias), exigir que o pastor esteja em dia (sim) e o texto do termo.
  - **Quem vê:** os bens e a agenda, quem é do COMEP; os pedidos, a equipe, o Conselho Fiscal, quem pediu e o pastor presidente da igreja. No menu: pastor presidente, secretaria, tesouraria, presidência e Conselho Fiscal.

### 4.13 Votações e enquetes on-line (Fase 5.5)

Pedido do usuário em 17/11/2026: votações e enquetes pelo celular, também durante a assembleia, **sem se prender ao estatuto** (que só fala em assembleia presencial).

- **Enquete:** uma pergunta com opções (de 2 a 20), para ouvir os associados; pode deixar escolher mais de uma.
- **Votação:** a favor, contra ou abstenção, com a maioria exigida (simples, 3/5 ou 2/3 dos votos válidos — a abstenção não entra, como na assembleia).
- **Quem vota:** todos os associados, só os em dia, ou só os presentes (em dia) numa assembleia. O jubilado vota.
- **Voto secreto (o padrão):** o sistema guarda **quem** votou, não **o que** votou. A contagem fica numa tabela sem auditoria e sem ligação com a pessoa; ninguém vê a parcial antes do fim, nem quem organiza.
- **Voto aberto:** quando termina, todos veem quem votou em quê; pode mostrar a parcial enquanto está aberta.
- **Na assembleia:** cada item da pauta pode ser votado pelo celular dos presentes. Ao encerrar, o resultado vai para a votação do item (deliberação e ata), com o desligamento por conduta ou a jubilação, como na contagem à mão.
- **Quem organiza:** a secretaria e a presidência preparam, abrem, encerram e cancelam. Cada associado vota uma vez, sem volta. O prazo é opcional.
- **No Início:** as votações abertas em que a pessoa ainda não votou ("Vote agora").

## 5. Arquitetura (100% gratuita)

| Camada | Tecnologia | Observação |
|---|---|---|
| Aplicativo | **React + Vite + TypeScript**, como **PWA** | Instala pelo navegador no notebook e no Android; funciona com internet instável |
| Hospedagem do app | **GitHub Pages** | Provisoriamente na organização **IEADESPA**, publicado a partir do repositório público — ver regra abaixo |
| Endereço | `ieadespa.github.io/comep/` (provisório) | Domínio próprio `.com.br` fica para quando o Conselho tiver CNPJ e registrar no nome dele |
| Banco de dados | **Supabase** (PostgreSQL) — plano Free | Banco relacional de verdade |
| Login | **Supabase Auth** | E-mail e senha (sem Google — decisão de 11/11/2026) |
| Fotos e arquivos | **Supabase Storage** | Pastas privadas; links temporários |
| E-mails | **Nenhum** (decisão de 11/11/2026) | Os serviços gratuitos de envio não servem para isso, e o e-mail da IEADESPA (Azure) não será usado. Ver seção 4.1 e 10 |
| Avisos no celular | **Notificação do navegador** (Web Push), mandada por uma função do Supabase (Edge Function) | Sem custo; as chaves do envio ficam nos *Secrets*. Ver seção 4.8 e `docs/avisos-no-celular.md` |
| Código-fonte | **GitHub** — repositório `IEADESPA/comep` (**público** desde 21/11/2026) | Provisório até a transferência ao Conselho (seção 8); 2–3 donos |
| Backups | Repositório `IEADESPA/comep-backups` **privado** | Só arquivos criptografados |
| Automação | **GitHub Actions** | Testes das regras do banco antes de publicar, publicação do app, backup diário criptografado e aviso anti-pausa |
| APK (futuro) | Empacotar o PWA (TWA/Capacitor) | Instalação direta, sem Play Store |

**Serviços usados: apenas GitHub + Supabase.**

**Regra do repositório:** o repositório `comep` é **público** desde 21/11/2026 (o `comep-backups` continua privado). Isso não reduz a segurança: o código das telas é baixado pelo navegador de qualquer usuário, e a proteção está nas regras RLS do banco. No repositório **nunca** entram dados, senhas ou a chave secreta (`service_role`/`sb_secret_`) do Supabase — só a chave pública (`publishable`), feita para ser pública.

**Regra de portabilidade:** todo acesso ao banco fica concentrado em `src/dados/`. As telas nunca falam direto com o Supabase. Numa migração futura, só essa pasta muda.

## 6. Modelo de dados (tabelas principais)

- `pessoas` — dados pessoais do ministro (ligado ao login) ✅ criada
- `perfis_acesso` — quais perfis cada pessoa tem ✅ criada
- `auditoria` — preenchida automaticamente por gatilhos do banco ✅ criada
- `igrejas`, `denominacoes` e `bairros` ✅ criadas (a igreja ganhou o cadastro completo/sem registro/em análise e a natureza jurídica; a denominação, a tradição — Fase 5.5)
- `igreja_documentos` (com a validade e o documento antecipado), `igreja_documento_partes` (até 20 partes de 25 MB), `igreja_diretoria` (por cargo, ligada à ata), `igreja_analise_itens` (a igreja nova conferida item por item), `igreja_filiais` e `config_igrejas` (as regras da regularização) ✅ criadas (Fase 5.5)
- `valores_contribuicao` — valor por categoria e tipo (mensal, anual, inscrição), com vigência e assembleia ✅ criada
- `associados` — nº de registro, situação, forma e data de admissão ✅ criada
- `vinculos_igreja` — histórico de ministro ↔ igreja (com data de início/fim) ✅ criada
- `pedidos_troca_igreja` — troca de igreja pedida pelo ministro e decidida pela secretaria ✅ criada
- `titulos_ministeriais` (lista) e `titulos_pessoa` (histórico de títulos de cada um) ✅ criadas
- `dados_comep` — dados públicos do COMEP mostrados no site (uma linha só) ✅ criada
- `pedidos_associacao` — pedidos do formulário, análise da diretoria, assembleia que aprovou, aceites do associado e do diretor ✅ criada
- `codigos_acesso` — códigos de primeiro acesso e de nova senha (o código em si fica só como resumo, numa tabela interna) ✅ criada
- `desligamentos` — motivo (Art. 8º, I a V), a votação que decidiu (ou o falecimento) e a data ✅ criada
- Arquivos (fotos e comprovantes): Storage, bucket privado `documentos`, uma pasta por pessoa; ninguém sobrescreve nem apaga ✅ criado. O comprovante de pagamento, veem a própria pessoa, a tesouraria, a presidência e o Conselho Fiscal; a secretaria vê os documentos do cadastro (22/12/2026)
- `valores_contribuicao` (seção acima) e `config_financeiro` — valores com vigência e dias de vencimento ✅ criadas
- `planos_contribuicao` — mensal ou anual, por associado e exercício ✅ criada
- `cobrancas` — mensalidades e anuidades de cada associado (valor, vencimento, situação, pagamento) ✅ criada
- `informes_pagamento` — pagamentos informados com comprovante e conferência da tesouraria ✅ criada
- `dados_pagamento` — a chave PIX, o banco, a agência e a conta do COMEP (uma linha só; o visitante do site não lê) ✅ criada
- `contas` — caixa, banco
- `lancamentos` — entradas e saídas (categoria do Art. 17, conta, projeto, comprovante, autorização do presidente)
- `balancos` — balanço anual: situação, análise da diretoria, parecer do Conselho Fiscal, assembleia que aprovou
- `orcamentos` — orçamento e plano anual de trabalho
- `encontros` e `encontro_pauta` — assembleias ordinárias, extraordinárias e reuniões mensais (tipo, data, convocação, pauta, edital) ✅ criadas
- `config_assembleias` — os números do estatuto (antecedência, meses da AGO, 2ª chamada, faltas) ✅ criada
- `encontro_presencas` — confirmação e presença (lista ou QR Code) ✅ criada
- `justificativas_falta` — justificativa de falta e a decisão do 1º secretário ✅ criada
- `deliberacoes` — pauta votada, maioria exigida (simples, 3/5, 2/3), votantes, votos e resultado ✅ criada
- `atas` — texto, arquivo da ata assinada e as assinaturas do 1º secretário e do presidente ✅ criada
- `mandatos` — pessoa, cargo, órgão (Conselho Diretor ou Conselho Fiscal), início, fim, assembleia que elegeu, encerramento antecipado ✅ criada
- `comissoes` e `comissao_membros`
- `projetos`
- `avisos`
- `pedidos_age` e `pedido_age_assinaturas` — pedidos de Assembleia Extraordinária assinados pelos associados ✅ criadas (Fase 5.5)
- `votacoes`, `votacao_opcoes`, `votacao_votantes` e `votacao_apuracao` — votações e enquetes on-line; a apuração fica separada de quem votou (voto secreto) ✅ criadas (Fase 5.5)
- `patrimonio_itens`, `patrimonio_baixas`, `emprestimos`, `emprestimo_itens` e `config_patrimonio` — os bens, as baixas, os empréstimos às igrejas e as reservas dos eventos, e as regras ✅ criadas (Fase 5.5)

Todas as tabelas (menos `auditoria`, que é imutável): coluna `arquivado_em` (em vez de apagar), `criado_por`, `criado_em`, `atualizado_em`.
Segurança por **RLS (Row Level Security)**: as regras de "quem vê o quê" ficam no próprio banco.

## 7. Governança anti-refém e backup

1. **Contas da associação mantenedora (IEADESPA)** como donas do GitHub e do Supabase nesta fase — decisão de 11/11/2026, porque o Conselho ainda não tem e-mail institucional. Quando tiver, tudo passa para as contas dele (seção 8).
2. **Verificação em duas etapas** ligada; códigos de recuperação impressos e guardados em envelope lacrado, com registro em ata de quem os guarda.
3. **2 a 3 donos** em cada serviço (presidência, secretaria, tesouraria). Nunca um dono só.
4. **Backup automático** — funcionando desde 11/11/2026, e diário desde 23/12/2026:
   - todo dia, às 3h33 (horário de Brasília), o GitHub Actions exporta o banco e os arquivos da produção, **criptografa** e guarda no repositório privado `comep-backups`. Cada cópia nova fica 90 dias, com uma trava que mantém as mais novas mesmo que a rotina pare. Até 22/12/2026, a cópia era semanal; o prazo das feitas até ali será decidido em janeiro de 2027;
   - o primeiro backup foi conferido: abre com a chave e não abre sem ela, e os dados batem com o banco;
   - a chave que abre os backups fica **fora do repositório**, num arquivo guardado pela IEADESPA, e também como segredo do GitHub, só para testes de restauração;
   - os arquivos (Storage) vão num segundo pacote, também criptografado, com a impressão digital de cada um: fotos, comprovantes, atas e documentos das igrejas. Os documentos pessoais anexados às correções ficam de fora, porque são apagados 30 dias depois da resposta. O primeiro teste foi em 12/11/2026, com 100 arquivos do teste;
   - o passo a passo de restauração está no `comep-backups`, em `restauracao/COMO-RESTAURAR.md`.
5. **Aviso anti-pausa** — funcionando desde 11/11/2026: a cada 3 dias uma consulta simples mantém os dois bancos ativos.
6. **Teste de restauração** a cada 3 meses (restaurar o backup num ambiente descartável, nunca no projeto de teste, e conferir).
7. Ninguém tem botão de "apagar"; só arquivar.
8. Troca de diretoria: checklist de transferência de acessos registrado em ata.

## 8. Hospedagem provisória e transferência ao Conselho

Enquanto o Conselho não tiver CNPJ regularizado e estrutura própria, **todas as contas ficam em nome da associação mantenedora** (a organização da qual a equipe de desenvolvimento faz parte). Nada é criado em nome do Conselho ou de terceiros.

**Situação atual (atualizada em 21/12/2026):**

- **GitHub:** repositórios `IEADESPA/comep` (**público** desde 21/11/2026, seção 5) e `IEADESPA/comep-backups` (privado), na organização da IEADESPA.
- **Supabase:** organização da IEADESPA (plano Free), com os projetos `comep-producao` e `comep-teste`, os dois na região **São Paulo (sa-east-1)**. Os dados ficam no Brasil. A tela do Supabase só oferece o continente; a região exata foi escolhida pelo Supabase CLI.
- **Site:** `ieadespa.github.io/comep/` é o site oficial, ligado ao **banco de produção** desde o lançamento da versão 1.0.0, em 30/11/2026 (seção 14). O ambiente de teste fica em `ieadespa.github.io/comep/teste/`, ligado ao `comep-teste`, com a faixa "versão de teste".

**Antes de cadastrar dados reais**, formalizar por escrito (ofício ou termo simples, assinado pela presidência do Conselho e pela associação):

- que o Conselho solicitou o sistema;
- que os dados pertencem ao Conselho (controlador, na LGPD) e que a associação apenas os hospeda provisoriamente (operadora);
- compromisso de sigilo e de não usar os dados para outro fim;
- compromisso de transferência de tudo quando o Conselho estiver apto, sem custo;
- que o código é cedido ao Conselho.

O termo é assinado pelo presidente, que representa o COMEP (Art. 12, §2º, III).

**Transferência (quando o Conselho estiver pronto):**

1. Conselho cria seu e-mail institucional e sua organização no GitHub e no Supabase.
2. GitHub: transferir os repositórios `comep` e `comep-backups` para a organização do Conselho (o histórico vai junto). O endereço do app muda: deixar em `ieadespa.github.io/comep` uma página que redireciona para o novo endereço, para não quebrar os QR Codes das carteirinhas já impressas.
3. Supabase: transferir o projeto para a organização do Conselho. Plano B: restaurar o último backup num projeto novo do Conselho.
4. Entregar a chave de descriptografia dos backups e trocar todas as senhas e segredos.
5. Conselho registra o domínio no próprio CNPJ, se quiser.
6. Assinar termo de entrega; a associação sai como administradora.

## 9. Fases de entrega

Cada fase só é considerada entregue depois de passar pelas **4 travas de revisão da seção 14**. A versão recebe o número da fase: Fase 1 → versão 1.0, Fase 2 → versão 2.0, e assim por diante.

> **Calendário (decisão de 12/11/2026):**
>
> - o presidente do COMEP concordou com tudo o que foi feito e quer as 6 fases prontas;
> - o sistema fica **no ambiente de teste, com dados fictícios**, até o lançamento;
> - o **lançamento com dados reais** (produção) acontece **depois das telas novas e do site vivo, no fim da Fase 5.5** (decisão de 14/11/2026: uma mudança só na produção, de uma vez), pelo roteiro `docs/lancamento.md`;
> - até lá, cada fase fecha com as travas 1 a 3 e o aceite da presidência, e a versão fica `N.0-teste`;
> - a produção já está preparada e vazia.
>
> **Feito em 30/11/2026:** a produção entrou no ar, com dados reais (versão 1.0.0, `CHANGELOG.md`; a situação de cada passo em `docs/lancamento.md`).

### Fase 0 — Fundação (versão 0.1, só em teste)

- [x] Usar as contas da IEADESPA (decisão de 11/11/2026, seção 7); dono da organização com verificação em duas etapas
- [x] Repositórios `IEADESPA/comep` e `IEADESPA/comep-backups` (privados; o `comep` é público desde 21/11/2026, seção 5)
- [x] Projetos `comep-producao` e `comep-teste` no Supabase, em São Paulo
- [x] Decisão: sem envio de e-mail (seção 5)
- [x] GitHub Pages ativo, com publicação automática via GitHub Actions
- [x] Esqueleto do app (PWA instalável, login, menu por perfil)
- [x] Estrutura inicial do banco (pessoas, perfis de acesso, auditoria) com testes automáticos das regras
- [x] Página inicial institucional com "Portal do membro" e "Quero me associar"
- [x] Cores do COMEP: vermelho, branco e cinza
- [x] Travas de revisão (seção 14), com testes de ponta a ponta automáticos
- [x] Backup semanal criptografado + aviso anti-pausa funcionando (testados em 11/11/2026; o backup é diário desde 23/12/2026)
- [x] Revisão da Fase 0 concluída (`docs/revisoes/fase-0.md`)

**Fica para depois, sem travar a Fase 1:**

- o membro `presidente-ai` é o login do **presidente da igreja (IEADESPA)**, o 2º login da entidade: **já é dono** da organização no GitHub (conferido em 12/11/2026); a verificação em duas etapas dos dois donos foi confirmada em 29/11/2026 (`docs/DIAGNOSTICO.md`);
- o termo da seção 8 passa a ser exigido no lançamento da versão 1.0, antes de entrar dado real (assinado, como foi informado em 29/11/2026: `docs/DIAGNOSTICO.md`).

### Fase 1 — Associação, ministros e igrejas (versão 1.0-teste) — concluída em 12/11/2026

A Fase 1 é entregue em partes. Cada parte passa pelas travas 1 a 3 no ambiente de teste; a trava 4 (produção) é uma só, no lançamento da versão 1.0. Revisão: `docs/revisoes/fase-1.md`.

**1.1 — Cadastros** (versão 1.0-teste.1) — concluída em 11/11/2026

- [x] Igrejas e denominações (CNPJ conferido, inclusive o novo CNPJ com letras)
- [x] Títulos ministeriais (lista provisória até a decisão 9, sem tela própria por enquanto)
- [x] Cadastro direto dos associados atuais pela secretaria (Art. 7º, a), com nº de registro automático
- [x] Ficha do ministro para a secretaria: contato, histórico de títulos e de igrejas, troca de igreja registrada pela secretaria
- [x] Tela de perfis de acesso (presidência) e tela de auditoria

**1.2 — Configurações e pedido de associação** (versão 1.0-teste.2)

- [x] Tela de Configurações (seção 4.11): denominações, bairros, títulos de ministro e valores da contribuição, com histórico
- [x] Pastor presidente (perfil automático Presidente de igreja) e jubilado; categoria de contribuição automática
- [x] Menu e conteúdo em colunas independentes no computador (cada um rola por conta própria)
- [x] Código de acesso, sem e-mail (seção 4.1): primeiro acesso dos associados atuais **e senha esquecida** (adiantada da 1.3)
- [x] Formulário "Quero me associar": título e comprovante, igreja, foto, declaração dos princípios de fé (Art. 7º, §1º) e consentimento LGPD
- [x] Análise pela diretoria (devolver com pendência, aceite de um diretor na ficha, recusa com motivo) e registro da aprovação em Assembleia Ordinária (Art. 7º)

**1.3 — Portal do ministro** (versão 1.0-teste.4) — concluída em 12/11/2026

- [x] Meu perfil: ver e corrigir os próprios dados (LGPD), trocar a foto e a senha; nº de registro, categoria e valor da contribuição, título e igreja com histórico
- [x] Pedido de troca de igreja pelo próprio ministro, aprovado ou recusado pela secretaria/presidência na tela de Ministros
- [x] Painel do presidente de igreja ("Minha igreja"): os ministros da sua igreja (só nome, telefone, nº, título e função) e o contato da igreja (endereço, bairro, telefone) — decisão 12, previsão: mantido

**1.4 — Lançamento** (versão 1.0) — roteiro em `docs/lancamento.md`

- [x] Revisão geral da Fase 1 (trava): revisão de segurança independente, conferência do banco e da API, dependências e testes; 10 correções aplicadas (12/11/2026)
- [x] Ambiente de teste no endereço próprio: `ieadespa.github.io/comep/teste/` (12/11/2026)
- [x] Aceite da presidência às regras do estatuto (12/11/2026: o presidente do COMEP concordou com tudo o que foi feito)
- [x] Banco de teste cheio de dados fictícios (`testes/dados/semente-teste.sql`): 20 igrejas, 50 associados, pedidos em todas as situações, trocas pendentes, fotos e comprovantes de mentira
- [x] Backup também das fotos e comprovantes (Storage), testado em 12/11/2026
- [x] Produção preparada sem dados: estrutura do banco e configuração de login (`docs/configuracao-login.md`)
- **Ficaram para o lançamento, depois da Fase 5** (feitos):
  - verificação em duas etapas nas duas contas donas do GitHub (confirmada em 29/11/2026, `docs/DIAGNOSTICO.md`);
  - termo da seção 8 assinado (modelo em `docs/termo-hospedagem.md`; assinado, como foi informado em 29/11/2026);
  - cadastrar o presidente do COMEP e dar a ele o perfil Presidência (a composição completa da diretoria entra depois — decisão 10): feito no primeiro acesso da produção, em 04/12/2026;
  - site oficial ligado ao banco de produção e dados reais liberados: 30/11/2026 (versão 1.0.0, `CHANGELOG.md`).

### Fase 2 — Financeiro (versão 2.0-teste) — concluída em 12/11/2026

Revisão: `docs/revisoes/fase-2.md`.

**2.1 — Contribuições** (versão 2.0-teste.1) — concluída em 12/11/2026

- [x] Cobranças do exercício (abril a março) por categoria: mensal ou anual (escolha do associado), jubilado isento, admissão no meio do exercício
- [x] Informar pagamento com comprovante; conferência pela tesouraria (confirmar ou recusar com motivo); pagamento recebido em mãos
- [x] Em dia / em atraso (define o direito a voto — Art. 11); lista de inadimplentes; situação na ficha e no painel do presidente de igreja
- [x] Vencimentos configuráveis — padrões provisórios: dia 10 e 30 de abril (pergunta 18)
- [x] Taxa de inscrição — **isenta** (decisão de 12/11/2026); valor e prazo configuráveis em Configurações, para quando a assembleia decidir

**2.2 — Caixa** (versão 2.0-teste.2) — concluída em 12/11/2026

- [x] Contas (caixa em dinheiro, banco) com saldo inicial; lançamentos de entrada e saída com categorias (Art. 17) e comprovante
- [x] Despesas autorizadas pelo presidente (Art. 12, §2º, VI): a despesa só sai do saldo depois de autorizada; ninguém autoriza a própria; recusa com motivo
- [x] Pagamento confirmado vira entrada no caixa automaticamente (dinheiro → caixa; PIX, depósito e transferência → banco)
- [x] Transferência entre contas (ex.: depósito das ofertas); cancelamento com motivo, nada se apaga
- [x] Contas e categorias editáveis em Configurações

**2.3 — Prestação de contas** (versão 2.0-teste.3) — concluída em 12/11/2026

- [x] Perfil **Conselho Fiscal**: vê todo o financeiro (só leitura) e os comprovantes de pagamento; dá o parecer (Art. 14). Até a Fase 4, o perfil é dado em Administração → Acessos
- [x] Balanço anual em quatro passos: a tesouraria fecha (números congelados e exercício travado), a diretoria analisa, o Conselho Fiscal dá o parecer e a assembleia aprecia — com devolução para correção e histórico
- [x] Orçamento e plano anual de trabalho, com previsto × realizado e o registro da aprovação em assembleia (Art. 15, I)
- [x] Relatórios: resumo do exercício (saldos, receitas e despesas por categoria, contribuições), mês a mês e contribuições por igreja; impressão/PDF e planilha (CSV)

### Fase 3 — Credencial do associado (versão 3.0-teste)

Decisões na seção 4.5. Revisão: `docs/revisoes/fase-3.md`.

**3.1 — Dados da credencial** (versão 3.0-teste.1) — concluída em 13/11/2026

- [x] CPF e filiação no cadastro, no pedido de associação e no "Meu perfil". Depois de preenchidos, só a secretaria corrige
- [x] Sigla da igreja (secretaria e pastor presidente)
- [x] Lista de pendências da credencial: no perfil, na ficha e na lista de ministros (filtro)

**3.2 e 3.3 — Credencial digital, validação pública e impressão** (versão 3.0-teste.2) — concluídas em 13/11/2026

- [x] "Minha credencial" (frente e verso na tela, também no app instalado) e, para a secretaria e a presidência, o menu **Credenciais** (todas: ver, imprimir, conferir)
- [x] QR Code que se atualiza sozinho: página pública com a situação de agora (ativo, em dia ou em atraso, válida até o fim do mandato — Credenciais → Validade e verso)
- [x] Perda ou roubo: a secretaria emite outra credencial e o QR antigo passa a dizer "substituída"
- [x] Impressão no tamanho de cartão (CR80, 85,6 × 54 mm): 5 por folha A4; uma ou várias de uma vez
- [x] Ajuste de 13/11/2026: frente e verso **juntos** para dobrar e plastificar; o nome numa linha só e nada cortado; foto 3×4; **validade na credencial** (a impressa é impressa de novo a cada mandato; a digital muda sozinha)

**3.4 — Editor do modelo da credencial** (versão 3.0-teste.3) — concluída em 13/11/2026

- [x] Editar onde fica cada coisa, fotos, cores, formas e textos, com prévia, e voltar ao modelo anterior:
  - em Credenciais → **Editar o modelo (desenho) da credencial**, para a secretaria e a presidência;
  - arrastar e mudar o tamanho com o mouse ou o dedo, ajustar pelos campos (em mm) ou mover com as setas;
  - acrescentar textos, dados do associado, foto, QR Code, imagens (ex.: o logo oficial), retângulos, círculos e linhas;
  - prévia com dados de exemplo (nome bem comprido) ou de um associado, e como sai na impressão, em tamanho real;
  - desfazer e refazer; conferência antes de salvar (QR pequeno, item fora do cartão, falta o nome, a foto ou a validade);
  - cada vez que se salva nasce uma versão; dá para usar qualquer versão, voltar ao modelo padrão e arquivar as que não servem (nada se apaga)

### Fase 4 — Assembleias, reuniões e diretoria (versão 4.0-teste) — concluída em 14/11/2026

Decisões na seção 4.6. Revisão: `docs/revisoes/fase-4.md`. **O estatuto pode ser reformado** (administrador técnico, 13/11/2026): os números dele ficam em Configurações → Assembleias e reuniões, com o valor do estatuto de 2021 como padrão.

**4.1 — Assembleias e reuniões: convocação, pauta e edital** (versão 4.0-teste.1) — concluída em 13/11/2026

- [x] Assembleias ordinárias e extraordinárias e reuniões mensais; convocação com 30 dias, pauta e edital publicados no site:
  - a secretaria (ou a presidência) prepara: data, local, pauta (com o que vai a votação e a maioria exigida) e o texto do edital, que o sistema escreve a partir dos dados;
  - **o presidente convoca** as assembleias (Art. 16, §2º). O banco recusa: menos de 30 dias, AGO fora da 2ª quinzena de abril ou outubro, sem pauta, sem edital, ou AGE sem dizer quem pediu (3/5 dos associados ou o Conselho Diretor);
  - convocada, a assembleia aparece no **site**, para qualquer pessoa (edital e pauta), e se compartilha pelo WhatsApp;
  - reunião mensal: a secretaria marca e publica, sem prazo e sem votação; dá para criar as dos próximos meses de uma vez (mesma semana e dia da semana);
  - dentro do sistema, as assembleias e as reuniões convocadas, com a pauta, são de quem é do COMEP (tem algum perfil); o que ainda está em preparo, só da secretaria e da presidência (#157, 15/12/2026);
  - cancelar pede motivo (o site mostra "cancelada"); arquivar só tira das listas.

**4.2 — Presença e faltas** (versão 4.0-teste.2) — concluída em 13/11/2026

- [x] Presença, check-in por QR Code e justificativa de falta (aceita pelo 1º secretário); aviso de faltas seguidas (Art. 8º, IV):
  - o associado confirma "vou participar" e, se não puder ir, justifica a falta (até 30 dias depois);
  - **check-in pelo QR Code:** a secretaria aponta a câmera do celular para a credencial; a página de validação abre com o botão "Marcar presença". Nos navegadores que leem QR Code (Chrome e Edge), também dá para ler pela própria lista de presença. Há sempre a busca pelo nome;
  - a lista mostra quem está em dia (vota) e quem está em atraso; encerrada, o encontro fica "realizado" e quem não esteve tem falta;
  - a justificativa vai ao 1º secretário (por enquanto, o perfil Secretaria; na 4.4, pelo cargo), que aceita ou recusa com motivo;
  - **faltas seguidas** sem justificativa aceita: com 2, o associado vê o aviso no Início e a secretaria vê a lista; com 3, "levar à pauta da assembleia". *Pergunta 22, respondida em 14/11/2026: contam só as assembleias (AGO e AGE), não as reuniões mensais.*

**4.3 — Quórum, votações e ata** (versão 4.0-teste.3) — concluída em 13/11/2026

- [x] Quórum sobre os associados aptos (Art. 16, §4º), só votantes em dia (Art. 11) e maiorias exigidas (3/5, 2/3):
  - "Instalar a assembleia": 1ª chamada com metade mais um dos aptos (ativos e em dia) presentes; sem quórum, a 2ª chamada, passados os minutos das regras (60), instala com qualquer número. A conta do momento fica guardada;
  - votam só os presentes em dia: o sistema recusa mais votos que isso;
  - maioria simples (mais a favor que contra); 3/5 e 2/3 sobre os presentes aptos (pergunta 24). A conta aparece na tela e na ata
- [x] Deliberações e ata assinada pelo presidente e pelo 1º secretário:
  - o 1º secretário (perfil Secretaria até a 4.4) gera o texto da ata a partir do registrado (instalação, cada item com o resultado) e ajusta;
  - assinam o 1º secretário e o presidente, duas pessoas diferentes; depois da primeira assinatura o texto não muda;
  - dá para anexar a ata assinada no papel (PDF ou foto); assinada, todos os associados leem
- [x] Desligamentos decididos em assembleia (Art. 8º):
  - casos I a IV: item da pauta da AGO com maioria de 3/5; aprovado, o associado fica "desligado" e perde o perfil de ministro;
  - falecimento (V): registrado na ficha do ministro, sem votação (pergunta 5)

**4.4 — Diretoria e Conselho Fiscal** (versão 4.0-teste.4) — concluída em 13/11/2026

- [x] Diretoria e Conselho Fiscal: eleições, mandatos e perfis automáticos pelo cargo:
  - menu **Diretoria**: quem está em exercício e o histórico, para quem é do COMEP (tem algum perfil); o motivo do encerramento de um mandato, só para a secretaria, a presidência e a própria pessoa (decisão do presidente, 15/12/2026; #157);
  - a presidência registra a diretoria eleita (posse, fim — até 4 anos — e a assembleia que elegeu). Só associados em dia podem ser votados (Art. 11); um por cargo (3 no Conselho Fiscal); ninguém acumula cargos, nem diretoria e Conselho Fiscal;
  - *revisão geral (14/11/2026):* o primeiro registro leva a ata ou o documento da eleição; depois, só com a **AGO ou AGE instalada** no sistema. Ninguém registra a si mesmo num cargo que lhe dá poder novo. Tirar alguém de presidente, vice ou do Conselho Fiscal pede a assembleia; a renúncia é a própria pessoa que faz;
  - **o cargo dá o perfil** enquanto o mandato vale; encerrar antes (renúncia, desligamento) tira o perfil; desligado do COMEP perde o perfil do cargo;
  - se o fim do mandato nas credenciais não é o da diretoria em exercício, a tela avisa para registrar o novo mandato

**Revisão geral da Fase 4** (14/11/2026) — `docs/revisoes/fase-4.md`, seção "Revisão geral da Fase 4". Também mudou:

- o **desligamento** (Art. 8º) é indicado na pauta já na convocação: na assembleia, só aquele associado pode ser desligado naquele item;
- as votações travam na **primeira** assinatura da ata; assembleia instalada não se cancela;
- só a **presidência** muda as regras das assembleias; a 2ª chamada fica a da regra que valia na convocação

### Fase 5 — Igrejas, comissões, eventos e comunicação (versão 5.0)

Roteiro de 14/11/2026: a Fase 5 começa pela igreja como instituição; as respostas 26 a 39 (seção 11.3) valem para toda a fase, sem novas perguntas.

- [x] **Antes, a entrega 4.5:** ajustes das respostas de 14/11/2026 nas regras das fases 2 e 4 (seção 11.5) — concluída em 14/11/2026 (versão 4.0-teste.6)
- [x] **5.1 — A igreja como instituição e o presidente de igreja** (seção 4.3): estatuto, cartão CNPJ e diretoria da igreja; o painel do presidente de igreja; pedidos de correção no cadastro dos ministros — concluída em 14/11/2026 (versão 5.0-teste.1; revisão em `docs/revisoes/fase-5.md`)
- [x] **5.2 — Comissões** permanentes e temporárias: só associados; a presidência e a secretaria criam; o coordenador cuida da sua comissão — concluída em 14/11/2026 (versão 5.0-teste.2)
- [x] **5.3 — Eventos e projetos:** orçamento aprovado pela assembleia, lançamentos vinculados, inscrição aberta ao público pelo site e taxa por evento; o secretário executivo é o responsável — concluída em 14/11/2026 (versão 5.0-teste.3). O site ganhou a **Agenda** (primeiro passo do site vivo)
- [x] **5.4 — Mural de avisos e painel da presidência:** só a secretaria publica e escolhe se o aviso vai ao site; envio pelo WhatsApp; painel com associados, finanças, presença, agenda e projetos — concluída em 14/11/2026 (versão 5.0-teste.4)
- [x] Revisão geral da Fase 5 — 14/11/2026 (versão 5.0-teste.5; `docs/revisoes/fase-5.md`)

O lançamento em produção passou para o fim da Fase 5.5 (14/11/2026).

### Fase 5.5 — Patrimônio, assembleia on-line, telas novas, site vivo e lançamento

Decidida em 14/11/2026: o que o sistema consegue fazer sozinho, entre a Fase 5 e a 6. **A produção só entra no fim desta fase**, já com as telas novas e o site: uma mudança só, de uma vez.

- [x] **5.5.1 — Patrimônio e empréstimo às igrejas** (seção 4.12) — 17/11/2026 (versão 5.5.0-teste.1): bens com a compra no caixa, agenda, pedido do presidente de igreja com o termo de compromisso, aprovação, retirada, devolução e baixa. As regras de apoio ficam configuráveis até a diretoria decidir
- [x] **5.5.2 — Votações e enquetes on-line** (seção 4.13) — 17/11/2026 (versão 5.5.0-teste.2): enquetes, votações com a maioria exigida, voto secreto ou aberto, prazo, e o item da pauta votado pelo celular dos presentes (o resultado vai para a ata). O usuário pediu para fazer sem se prender ao estatuto
- [x] **5.5.3 — Pedido de Assembleia Extraordinária on-line** (seção 4.6, Art. 16, §3º) — 17/11/2026 (versão 5.5.0-teste.3): o associado abre o pedido com a pauta, os outros assinam; com 3/5 dos aptos ou a maioria do Conselho Diretor, a presidência marca a AGE a partir dele
- [ ] **Telas novas:** design moderno, cores e uso no celular e no notebook, com o sistema já completo. Referência: dois artefatos de telas feitos no Claude (um para uma igreja, outro para outra associação)
- [ ] **Site vivo** (14/11/2026): o site institucional, hoje de uma página, ganha as páginas úteis, e o que se lança no sistema aparece no site (e vice-versa):
  - **do sistema para o site:** convocações, eventos, avisos públicos do mural, diretoria e igrejas do COMEP;
    - *entrega 5.5.4 (17/11/2026, versão 5.5.0-teste.4):* páginas **Diretoria** (Conselho Diretor e Conselho Fiscal com mandato valendo hoje: cargo, nome e período) e **Igrejas** (as que têm ministros associados ativos: nome, sigla, denominação, bairro e quantos ministros, com busca), e os **números do COMEP** na página inicial. Sem dados pessoais: endereço e telefone das igrejas, e foto, e-mail e telefone das pessoas não vão para o site;
  - **do site para o sistema:** pedido de associação e inscrição nos eventos;
  - o GitHub Pages publica o próprio sistema: as páginas novas são telas do mesmo aplicativo, com os dados do banco.
  - Revisto e conferido antes da produção.
- [x] **Lançamento em produção, com dados reais** (`docs/lancamento.md`): verificação em duas etapas dos donos, termo assinado, dados do presidente, site oficial no banco de produção. O sistema recomeça do zero (respostas 37 a 39) — no ar desde 30/11/2026 (versão 1.0.0, `CHANGELOG.md`)

### Fase 6 — Melhorias futuras

- [ ] APK para Android
- [x] Notificações no celular — antecipadas para a Fase 5.5 (entrega 5.5.14), pelo navegador; o envio liga com as chaves (`docs/avisos-no-celular.md`)
- [ ] PIX automático / conciliação bancária
- [ ] Avaliar migração para servidor próprio ou plano pago, se o Conselho crescer

## 10. Limites do plano gratuito e "pegadinhas" (com a solução de cada uma)

| Ponto de atenção | O que acontece | Como resolvemos |
|---|---|---|
| **Pausa por inatividade** | Projeto gratuito pausa após 7 dias sem acesso ao banco (os dados **não** são apagados) | GitHub Actions acessa o banco a cada 3 dias |
| **Sem backup automático no plano Free** | O Supabase não guarda cópias para nós | Backup diário próprio, criptografado, no GitHub |
| **Sem envio de e-mail** | O Supabase gratuito só manda poucos e-mails por hora, e só para a equipe; não haverá serviço de e-mail | Confirmação por e-mail desligada; acesso só depois da aprovação em assembleia; primeiro acesso e senha esquecida com **código** gerado pela secretaria e enviado pelo WhatsApp |
| **Cadastro aberto sem confirmação de e-mail** | Qualquer pessoa cria login com o nome e o e-mail que quiser | Login sozinho não dá acesso a nada; perfis da diretoria só para associados ativos (conferidos); a tela de perfis mostra quem não é associado; limite de 30 cadastros a cada 5 minutos por endereço |
| **Proteção contra senhas vazadas** | O Supabase só confere senhas vazadas (HaveIBeenPwned) no plano pago | Senha com no mínimo 8 caracteres, com letras e números |
| **Código das telas é visível** | O repositório é público, e o navegador baixa o código das telas de qualquer forma | Nenhum segredo ou dado no repositório; segurança garantida pelo banco (RLS) |
| **Limites de espaço** | 500 MB de banco, 1 GB de arquivos, 5 GB de tráfego/mês | Comprimir fotos (~100 KB); PDFs pequenos; acompanhar o painel de uso |
| **Usuários** | 50.000 usuários **diferentes** por mês | Muito acima do necessário |
| **Só 2 projetos gratuitos** | Limite de projetos ativos por conta | 1 produção + 1 teste |
| **Regras de segurança mal feitas** | Risco de um membro ver dados de outro | Testes automáticos das regras RLS antes de cada publicação (trava 1) |
| **Mudança de regras da empresa** | O fornecedor pode mudar o plano gratuito | Backup próprio + banco PostgreSQL padrão = dá para migrar |

## 11. Decisões

### 11.1 Já respondidas pelo estatuto

| Pergunta | Resposta | Onde |
|---|---|---|
| Quem aprova a inscrição? | A diretoria recebe e analisa; a **Assembleia Ordinária aprova**. A ficha é assinada pelo associado e por um diretor | Art. 7º |
| Quais documentos são obrigatórios? | Comprovante do título reconhecido pela denominação e declaração de que a igreja segue os princípios de fé do §1º. RG/CPF digitalizados não são exigidos (e não serão pedidos — LGPD) | Art. 7º, a e §1º |
| Existe "suspenso"? | **Não.** Quem está em atraso só perde o direito de votar e ser votado. A situação "suspenso" foi retirada | Art. 11 |
| Quem vota? | Só associados em dia com os compromissos | Art. 11 |
| Quórum das assembleias | Metade mais um na 1ª convocação; qualquer número 60 minutos depois | Art. 16, §4º |
| Maiorias especiais | 3/5 para desligar associado; 2/3 para reformar o estatuto; 3/5 dos associados para pedir assembleia extraordinária | Art. 8º, 21 e 16, §3º |
| Quando são as assembleias? | Ordinárias na 2ª quinzena de abril e de outubro; convocação com 30 dias de antecedência | Art. 16, §2º e §6º |
| Quem assina as atas? | Presidente e 1º secretário | Art. 12, §2º, IV e §4º |
| Quem autoriza despesas? | O presidente | Art. 12, §2º, VI |
| Prestação de contas | Balanço anual do 1º tesoureiro, analisado pela diretoria, com parecer do Conselho Fiscal, apreciado em assembleia | Art. 12, §6º; Art. 14; Art. 15 |
| Nome oficial | COMEP — Conselho de Ministros Evangélicos de Parauapebas (o Art. 1º escreve "em Parauapebas") | Art. 1º |
| Identidade visual | O logo existe (letras COMEP com um círculo no "O"). **Cores** (informadas em 11/11/2026): vermelho (principal), branco e cinza. O arquivo original do logo será pedido depois | Capa |
| Envio de e-mails | **Não haverá** (decisão de 11/11/2026) — ver seção 5 | — |

### 11.2 Respondidas pela diretoria (11/11/2026)

As perguntas 1 a 14 foram levadas à diretoria em 11/11/2026. As primeiras respostas chegaram no mesmo dia. Os números das perguntas não mudam.

| Pergunta | Resposta da diretoria | Como fica no sistema |
|---|---|---|
| 1. Valores | **Presidente de igreja:** R$ 40,00 por mês ou R$ 400,00 por ano. **Não presidente:** R$ 20,00 por mês ou R$ 200,00 por ano. **Jubilado:** isento. O anual é pago em abril | Valores configuráveis, com histórico; categoria no cadastro do associado (seção 4.4). Taxa de inscrição: isenta, configurável (pergunta 17, respondida em 12/11/2026) |
| 2. Anual ou mensal? | Os dois: o associado paga por mês ou o ano inteiro em abril | Escolha do associado; detalhes na pergunta 18 |
| 3. Quando fica "em atraso"? | O exercício termina no último dia de março. Só vota e é votado quem está com a mensalidade em dia | Exercício de 1º de abril a 31 de março; "em dia" calculado pelos vencimentos (perguntas 18 e 19) |
| 4. Conselho Fiscal | 3 membros, mandato de 4 anos, com as mesmas datas do Conselho Diretor | Regra fixa no sistema |
| 6. Quórum | 1ª chamada: 50% + 1 dos associados aptos. 2ª chamada: com os presentes | Quórum calculado sobre os associados em dia na data da assembleia |
| 7. Reuniões mensais | Não têm efeito de AGO nem de AGE. A justificativa de falta vai ao 1º secretário | Reunião mensal registra presença e faltas, sem votações de assembleia; o 1º secretário aceita ou recusa a justificativa. Continua pendente: têm dia fixo? |
| 8. Carteirinha | Validade de 4 anos, correspondente ao pleito | **Respondida em 12/11/2026** (seção 4.5): o QR Code mostra a validade de agora, sem data impressa e sem reimpressão. **Revista em 13/11/2026:** a credencial traz "Válida até" (fim do mandato); a digital passa sozinha para o mandato seguinte e a impressa é impressa de novo a cada mandato |
| 9. Títulos aceitos *(12/11/2026; ampliada em 16/12/2026)* | Pastor(a), Evangelista, Presbítero(a), Apóstolo(a), Bispo(a), Ancião, Missionário(a), Diácono / Diaconisa, Cooperador(a) | Lista aplicada na produção em 16/12/2026 (#168). "Missionário", arquivado em 12/11, voltou como "Missionário(a)"; "Líder" continua arquivado. Ficam de fora Reverendo (é o tratamento do pastor), Líder, Dirigente e Obreiro (são funções). A lista continua editável em Configurações |
| 10. Diretoria atual *(12/11/2026)* | A composição completa não está disponível; só se tem o presidente | No lançamento, o presidente é cadastrado e recebe o perfil Presidência. Os demais cargos recebem os perfis em "Perfis de acesso" quando forem informados (e, na Fase 4, pelos mandatos) |
| 14. Dados para o site *(12/11/2026)* | Ainda não há (CNPJ, sede, contatos) | O site mostra "—"; a diretoria preenche em Configurações → Dados do COMEP no site, e o site atualiza na hora |

### 11.3 Perguntas levadas à diretoria — todas respondidas em 14/11/2026

Em 14/11/2026, o administrador técnico respondeu todas as perguntas pendentes, em questionário. O que cada resposta muda no sistema está na seção 11.5.

**Levadas à diretoria em 11/11/2026:**

5. ~~Desligamento~~ — *respondida em 14/11/2026: **só a conduta contrária à ética (II) vai à votação de 3/5**, depois de um processo disciplinar. O pedido por escrito (I), a transferência (III), as 3 faltas seguidas (IV) e o falecimento (V) são fatos: **a diretoria homologa e registra**, sem votação ("não se vota um fato").*
6. ~~Quórum~~ — *respondida em 11/11/2026 (seção 11.2): sobre os associados aptos (em dia).*
7. ~~Reuniões mensais~~ — *respondida em 14/11/2026: **não têm dia fixo**; a secretaria marca cada uma.*
8. ~~Carteirinha~~ — *respondida em 12/11/2026 (seção 4.5): foto, nome, CPF, filiação, nº de registro, data de ingresso, título, função na igreja, sigla e CNPJ da igreja; validade pelo QR Code. Revista em 13/11/2026: também com "Válida até" impresso (a impressa é renovada a cada mandato).*
9. ~~Títulos ministeriais aceitos~~ — *respondida em 12/11/2026 (seção 11.2).*
10. ~~Diretoria atual~~ — *respondida em 14/11/2026: a presidência **registra a diretoria no lançamento**, na tela Diretoria, com a ata ou o documento da eleição e as datas do mandato.*
11. ~~Regimento Interno~~ — *respondida em 14/11/2026: **não existe**.*
12. ~~Perfil "presidente de igreja"~~ — *respondida em 14/11/2026: **mantido e a melhorar**: vai ser muito importante no futuro. O administrador técnico vai detalhar o que melhorar.*
13. ~~Cópia completa do estatuto~~ — *respondida em 14/11/2026: **não há outra cópia**. A reforma do estatuto pode levar um ano. Por isso, o sistema tem **configurações do estatuto** que a diretoria muda sem programação (valores, prazos, tempo de mandato e outras), conforme o que a assembleia decidir. Só uma mudança grande pede programação nova.*
14. ~~Dados para o site~~ — *respondida em 14/11/2026: **a diretoria preenche depois** em Configurações → Dados do COMEP no site.*

**Dúvidas sobre as respostas de 11/11/2026:**

17. ~~Taxa de inscrição~~ — *respondida em 12/11/2026: hoje é **isenta**; a assembleia pode definir um valor no futuro (botão "Personalizar" em Configurações). O jubilado continua isento.*
18. ~~Vencimentos~~ — *respondida em 14/11/2026:*
    - *a mensalidade vence no **dia 10**;*
    - *o anual vence **na data da AGO** que abre o exercício: a pessoa tem os 30 dias do edital para pagar. Se o estatuto mudar o mês da AGO, o vencimento acompanha;*
    - *dá para **trocar entre mensal e anual no meio do exercício**;*
    - *quem é admitido no meio do exercício paga **só os meses que faltam**.*
19. ~~Voto na assembleia de abril~~ — *respondida em 14/11/2026: para votar e ser votado na AGO, é preciso ter pago **abril (mensalista) ou o anual antes de a assembleia começar**.*
20. ~~Jubilado~~ — *respondida em 14/11/2026: o jubilado **vota, mas não pode ser votado** para cargo. A jubilação vem da denominação: a secretaria recebe o documento e põe na **pauta da assembleia, que aprova** ou não.*
21. ~~Validade da carteirinha~~ — *respondida em 12/11/2026: sim, vale até o fim do mandato em curso; renovando (em dia no ano da eleição), o QR Code passa sozinho para o mandato seguinte, sem reimprimir. Revisto em 13/11/2026: isso vale para a digital; a impressa traz a validade e é impressa de novo a cada mandato (seção 4.5).*
22. ~~Faltas~~ — *respondida em 14/11/2026: as 3 faltas seguidas contam **só nas assembleias (AGO e AGE)**, não nas reuniões mensais. Com 3, a diretoria homologa o desligamento (pergunta 5).*
23. ~~Pagamento informado e ainda não conferido~~ — *respondida em 14/11/2026: **conta como em dia** se foi informado até o vencimento. Se a tesouraria recusar depois, volta ao atraso.*
24. ~~Maiorias de 3/5 e 2/3~~ — *respondida em 14/11/2026: a base são os **votos válidos (sim + não)** dos presentes em dia. Abstenção e voto em branco não entram. Ex.: 5 presentes em dia, 1 se abstém: 3/5 é sobre os 4 votos válidos.*
25. ~~"Metade mais um" com número ímpar~~ — *respondida em 14/11/2026: **37,5 + 1, arredondado para cima: 39** com 75 em dia.*

**Fase 5 e lançamento (perguntas novas, respondidas em 14/11/2026):**

26. **Quem assina a ata, convoca e decide as justificativas, depois do lançamento:** **só quem tem o cargo** (presidente e 1º secretário em exercício; o vice e o 2º secretário quando os substituem). Até lá, vale o perfil (risco F6 da revisão geral da Fase 4).
27. **Secretário executivo:** as duas coisas — **expediente** (o acesso da secretaria e os lançamentos financeiros) e **responsável pelos eventos** do Conselho (palestras, conferências).
28. **Comissões — membros:** **só associados**.
29. **Comissões — quem cria e indica os membros:** **presidência e secretaria**.
30. **Comissões — coordenador:** **ganha acesso à própria comissão**. O modo das comissões vai ser melhorado depois.
31. **Orçamento de projetos e eventos:** **a assembleia aprova**.
32. **Inscrição nos eventos:** **aberta ao público, pelo site**.
33. **Taxa de inscrição nos eventos:** **às vezes**, com valor definido por evento; a tesouraria registra quem pagou.
34. **Mural — quem publica:** **só a secretaria**.
35. **Mural no site:** **a secretaria escolhe**, aviso a aviso, se vai também para o site público.
36. **Painel da presidência:** **associados**, **finanças**, **presença** e **agenda e projetos**.
37. **Lançamento — cadastro:** **o sistema recomeça do zero.** Não há lista: todos se cadastram pelo link do site e passam pela aprovação.
38. **Lançamento — mensalidades antigas:** **não existem.** As cobranças começam só depois que cada um é aprovado.
39. **Lançamento — aprovação dos que já eram do COMEP:** a **secretaria aprova** como "associado anterior ao sistema", para já usarem o sistema, e a **primeira AGO homologa a lista inteira**.
    - Em 26/11/2026, o presidente fixou a janela: vale para quem se cadastrar até 10/12/2026 (a data fica nas Configurações); em 07/12/2026, passou para 28/04/2027. Depois dela, o pedido passa pela AGO (seção 4.1, "Carga inicial").

### 11.4 Internas (equipe técnica, sem levar à diretoria)

15. Donos das contas e quem guarda os códigos de recuperação — o 2º dono é o presidente da igreja (IEADESPA), pelo login `presidente-ai`: **já é dono** no GitHub (12/11/2026); falta ligar a verificação em duas etapas e guardar os códigos de recuperação.
16. Arquivo original do logo — pedir depois; as cores já estão aplicadas.

### 11.5 O que as respostas de 14/11/2026 mudam no sistema

Antes da Fase 5, uma entrega de ajustes (**4.5**) acerta as regras das fases 2 e 4. A Fase 5 já nasce com as respostas 26 a 39.

**Entrega 4.5 — ajustes das respostas** (versão 4.0-teste.6) — concluída em 14/11/2026. Revisão: `docs/revisoes/fase-4.md`, seção "Entrega 4.5":

- **Desligamento** (5 e 22):
  - só o inciso II vai à votação de 3/5 na AGO;
  - I, III, IV e V são homologados e registrados pela diretoria, com o documento;
  - as faltas seguidas contam só nas AGO e AGE.
- **Maiorias e quórum** (24 e 25):
  - 3/5 e 2/3 sobre os votos válidos (sim + não) dos presentes em dia;
  - 1ª chamada com a metade dos em dia mais um, arredondada para cima.
- **Contribuições** (18, 19 e 23):
  - o anual vence na data da AGO do exercício;
  - troca entre mensal e anual no meio do exercício;
  - para a AGO, abril ou o anual pago antes de começar;
  - o pagamento informado no prazo conta como em dia até a conferência.
- **Jubilado** (20): vota, mas não é votado. A jubilação vai à pauta da assembleia, com o documento da denominação.
- **Configurações do estatuto** (13): o tempo de mandato e o número de membros do Conselho Fiscal ficam em Configurações → Regras do estatuto, com as faltas e o prazo do pedido de AGE; a antecedência, os meses e o dia da AGO e a 2ª chamada ficam em Configurações → Assembleias e reuniões (as Configurações em cartões, rodada 38). Os valores e vencimentos ficam em Configurações → Mensalidade e vencimentos.
- **Secretário executivo** (27): o cargo dá os perfis da secretaria e da tesouraria. Os eventos ficam com ele na Fase 5.

**No lançamento** (26, 37 a 39):

- recomeça do zero, com todos pelo cadastro do site;
- os antigos são aprovados pela secretaria e homologados na primeira AGO;
- a ata, a convocação e as justificativas passam a ser só de quem tem o cargo.

### 11.6 Decisões do presidente de 25/11/2026 (rodadas 33, 35 e 36: a correção com o documento e a igreja muda os ministros)

1. **O documento da prova:** quem anexa escolhe que documento é (RG, CNH, certidão…), e a secretaria confere se é ele mesmo.
2. **Conferir antes de aceitar:** os itens "Confira no documento" são obrigatórios; sem marcar cada um, a correção não é aceita.
3. **"Saiu da igreja"** é informado ao ministro pelo sino, com o pedido de informar a igreja nova em Meu perfil.
4. **"Vincular quem chegou à igreja"** fica para depois do lançamento (03/12/2026).
5. **O leitor de PDF** (pdf.js, licença Apache) entra numa versão fixa, carregado só nas telas de conferir.
6. **"Quem mexeu nos meus dados"** mostra também as mudanças feitas pelo próprio ministro.
7. **A exceção ao "nada se apaga" (LGPD):** o documento pessoal anexado à correção é apagado 30 dias depois da resposta. Até a resposta, ele espera. A partir de `apagar_em`, a regra do armazenamento já não deixa ninguém abrir, mesmo que a rotina atrase; a função `apagar-anexos` roda uma vez por dia, apaga o arquivo e marca `apagado_em`. Fica o registro (o documento, quem conferiu e quando). O cartão CNPJ e a ata são documentos da igreja e não se apagam. O prazo será conferido pelo advogado antes da produção, como os outros.
8. **A limpeza dos dados de quem saiu (issue #97; decisão da coordenação de 22/12/2026):**
   - **Quem:** só quem retirou o consentimento, 30 dias depois de o pedido ser atendido; para quem está só no pedido de associação, 30 dias depois do dia em que pediu (coordenação, 22/12/2026). Nesses dias a pessoa pode voltar atrás, e nada é apagado, nem o login. Fica de fora quem voltou, quem é associado ativo e quem tem perfil de acesso, mandato em vigor, pedido sem resposta ou dívida em aberto. Quem saiu por outro motivo ainda não entra: o prazo vai ser definido.
   - **Os 30 dias para voltar atrás (telas 23.7 a 23.9, 22/12/2026):** quem saiu entra e vê uma página só; o banco recusa o resto (`interno.minha_pessoa_id`, o ponto único). "Mudei de ideia" cancela a exclusão na hora, e a secretaria ou a presidência desfaz o desligamento **sem assembleia**, com o mesmo número; nada do que a pessoa tinha (perfil, cargo, comissão) volta sozinho. Vale o dia em que a pessoa tocou no botão, mesmo que a secretaria só desfaça a saída depois (coordenação, 31/12/2026); quem não tocou nos 30 dias volta só pela assembleia. Quem retirou o consentimento e depois deu um sinal de volta é avisado, e a secretaria marca "Confirmado com a pessoa". De quem está só no pedido, o pedido fecha, a secretaria é avisada no sino, e "Continuar com o pedido" o reabre como estava; se os dados saírem, saem também o nome, a igreja e o título, porque não há registro de associado a guardar.
   - **O que sai:** o telefone, o e-mail, o CPF, o nome dos pais, a foto, o comprovante do título, o que a pessoa escreveu nos pedidos e nas justificativas, os avisos dela e o login. **As linhas ficam e os valores saem**; só os arquivos e as chaves do login somem de verdade.
   - **O que fica:** o nome e o número de associado, as atas, os pagamentos, os aceites do termo, o título, as igrejas, as anotações da secretaria e o histórico de mudanças. O prazo de cada um ainda vai ser definido.
   - **Como:** uma rotina diária do banco (`interno.rodar_limpeza_dados`), no máximo 5 pessoas por dia, uma de cada vez, tudo ou nada; a `apagar-anexos` leva os arquivos. **Nasce desligada**: liga-se com o número de pessoas do ensaio, que só conta, e volta desligada quando uma cópia do banco é restaurada (`docs/lancamento.md`). A exclusão recusada, antes ou depois da retirada, segura os dados até alguém conferir se a lei manda guardar: `interno.segurar_limpeza` guarda, `interno.soltar_limpeza` libera uma coisa por vez. A mesma pessoa pode ter várias guardas, uma por motivo, e nada dela se apaga enquanto houver uma aberta. Quem deu um sinal de volta e não está ativo não sai sozinho, e a secretaria e a presidência são lembradas todo mês. A pessoa que tem duas fichas, porque a conta dela foi ligada ao cadastro da secretaria, sai das duas.
   - **Coluna nova no banco** entra na lista do que sai (`interno.limpeza_o_que_sai`) ou na do que fica, com o motivo (`testes/banco/limpeza_catalogo.ts`): sem isso, o teste falha.

### 11.7 Decisões do presidente de 04/12/2026 e 07/12/2026 (a terminologia: um conselho de ministros)

O COMEP é o Conselho de **Ministros** Evangélicos de Parauapebas, não um conselho de pastores.

1. **"Presidente da igreja", não "pastor presidente"**, em todo texto que uma pessoa lê: telas, botões, etiquetas, mensagens de erro, avisos do sino e ajuda. O item da conferência é "Presidente e diretoria". O "pastor" que quer dizer qualquer associado passa a "o ministro".
2. **O título ministerial "Pastor(a)" fica**, com Evangelista, Presbítero, Apóstolo e Bispo (a lista cresceu em 16/12/2026: a decisão 9).
3. **O site público** fala em "ministros", não em "pastores e líderes".
4. **Os nomes internos ficam** (a coluna `pastor_presidente`, a função `tornar_pastor_presidente`, as variáveis).
5. **A função gravada pelo sistema** nos vínculos ("Pastor presidente") passa a "Presidente da igreja". As funções escritas à mão não mudam.
6. **As sugestões de função:** "Pastor de congregação" passa a "Dirigente congregacional"; "Pastor auxiliar" fica, porque em algumas igrejas é função eclesiástica.
7. **O termo de uso de dados** não muda por programação: a versão 2, com o texto novo, o presidente publica pela tela Configurações › Termo de uso, e todos aceitam de novo.

### 11.8 Decisões do presidente de 07/12/2026 (antes da reunião com os ministros de 14/12/2026)

Postas em prática na migração `20261207120000_antes_da_reuniao.sql`.

1. **A conferência dos documentos da igreja depende do caminho:**
   - o documento que a secretaria ou a presidência lança **pela ficha da igreja** (módulo Igrejas: a ficha e o cadastro da igreja) entra **já conferido**, mesmo quando a pessoa preside aquela igreja. Ficam gravados quem lançou e conferiu, o caminho e o motivo ("Lançado pela secretaria/presidência."), e por eles a auditoria. A tela avisa: "Ao mandar por aqui, o documento já entra conferido";
   - o que o presidente da igreja manda **pela Minha igreja** continua na fila da secretaria, e ninguém confere o que ele mesmo mandou por lá (nem quem é da secretaria);
   - a igreja em análise que a própria pessoa cadastrou continua esperando outra pessoa;
   - os documentos que ficaram parados antes desta decisão (mandados pela secretaria ou pela presidência pela tela antiga, sem o caminho gravado) quem os lançou confere em Igrejas › Para conferir › Documentos (ou na aba Documentos da ficha da igreja), com o motivo gravado;
   - as outras travas de "ninguém faz o próprio" (pagamentos, despesas, perfis, o próprio pedido de associação, a correção do próprio cadastro) não mudam.
2. **Quem vê a ficha das igrejas** (a regra de 25/11/2026, S1-02 da revisão de segurança):
   - quem só tem login, ou é ministro de outra igreja, vê o que o site mostra: o nome, a sigla, o bairro e a denominação;
   - o ministro cadastrado na igreja vê o mesmo que quem a preside, sem editar; a ata e os outros documentos, só quem preside e a secretaria;
   - a secretaria e a presidência veem todas as fichas. A tesouraria, o Conselho Fiscal e o administrador técnico veem o nome (nenhuma tela deles mostra a ficha).
3. **O WhatsApp é opcional e nasce desmarcado** (S4): sem escolha, vale "não".
   - O "sim" gravado antes nasceu marcado (a tela do termo vinha com o WhatsApp ligado) e **não vale como consentimento**: a migração o volta a "não", e cada um escolhe de novo, de forma ativa, com a opção desmarcada (o termo v2 pede). Nada se apaga: a auditoria guarda a escolha de antes, e a pessoa vê a mudança em Meu perfil › Privacidade, "Quem mexeu nos meus dados" ("O sistema mudou as suas escolhas de avisos e aparições"), que passa a mostrar essas escolhas.
   - Os aniversariantes sempre nasceram desmarcados e ficam como estão.
   - Na versão nova do termo, a tela mostra o que a pessoa já escolheu e só muda o que ela mexer.
   - Na ficha do ministro, o "Abrir no WhatsApp" só aparece para quem ligou os avisos; enquanto a escolha não chega, ou se a leitura falhar, fica fechado (o "Mandar pelo aplicativo" continua).

## 12. Convenções de desenvolvimento

- Idioma do código, das tabelas e da interface: **português**.
- Cada fase em um *branch* próprio; nada entra na `main` sem pull request com a verificação automática verde (trava 1).
- Toda fase passa pelas **travas de revisão da seção 14** antes de ir para produção.
- Segredos (chaves, senhas) **nunca** no repositório — só nos *Secrets* do GitHub Actions.
- Dados de teste fictícios; nunca usar dados reais de ministros em testes.
- Migrações do banco só **acrescentam** (nada se apaga); a mesma migração vai primeiro para o `comep-teste` e só depois para o `comep-producao`.
- Este arquivo (`PROJETO.md`) é atualizado a cada decisão da diretoria.

## 13. O Conselho segundo o Estatuto

Fonte: **Estatuto do COMEP**, Parauapebas, 25 de maio de 2021. Cópia digitalizada de 9 páginas, com carimbo de registro em cartório, assinada pelo Conselho Diretor e pelos conselheiros. O estatuto vale por prazo indeterminado, a partir da data do registro (Art. 24). O PDF original fica fora do repositório.

### 13.1 Identificação (Cap. I)

| Item | O que diz o estatuto |
|---|---|
| Nome | Conselho de Ministros Evangélicos em Parauapebas — **COMEP** (Art. 1º). Capa, cabeçalho e logo usam "de Parauapebas" |
| Natureza | Sociedade civil de natureza religiosa, **sem fins lucrativos**, por tempo indeterminado (Art. 1º). Não distribui lucros (Art. 2º) |
| Sede | Provisória: Avenida I, quadra 118, lote 42, sala 1 — Cidade Jardim — Parauapebas/PA. Foro: Parauapebas (Art. 1º) |
| Quem compõe | Número ilimitado de pastores e líderes evangélicos/protestantes do município (Art. 1º e 6º) |
| Independência | Não é subordinado a igrejas, denominações, convenções ou entidades e não intervém nelas (Art. 5º e parágrafo único) |
| Fé | Jesus Cristo como único Senhor, a direção do Espírito Santo e a Bíblia Sagrada como única regra de fé e prática (Art. 5º) |
| Parcerias | Pode se associar a outras instituições evangélicas nacionais ou internacionais, com aprovação da Assembleia Geral (Art. 4º) |

### 13.2 Finalidades (Art. 3º)

1. Reuniões periódicas entre pastores de diversas denominações: intercâmbio, amizade e companheirismo, respeitadas as diferenças doutrinárias.
2. Trabalhar pela unidade visível do corpo de Cristo.
3. Ações comuns entre denominações em evangelização, cultura cristã, ensino, edificação e ação social.
4. Comissões permanentes e temporárias em educação, segurança, saúde, política e cidadania.
5. Representar os membros junto a instituições, órgãos de governo e imprensa.
6. Ser voz profética nas grandes questões municipais, estaduais e nacionais.
7. Promover encontros, seminários e conferências.
8. Apoiar e treinar os membros nas suas atribuições ministeriais.

### 13.3 Associados (Cap. II)

- **Quem pode** (Art. 7º): pastores e líderes evangélicos que pedem livremente, por formulário assinado por eles e por um diretor, com **título reconhecido pela sua denominação**.
- **Como entra** (Art. 7º, a): os já cadastrados na data do estatuto são associados. Os novos são apresentados formalmente à Diretoria e **aprovados pela Assembleia Ordinária**.
- **Igreja** (§1º): reconhecidamente evangélica e que declare estes princípios:
  - Deus em três pessoas (Pai, Filho e Espírito Santo);
  - salvação somente em Jesus Cristo;
  - a Bíblia como revelação infalível de Deus;
  - a Igreja universal como comunidade dos santos.
- **Compromissos** (§3º e Art. 10):
  - participar das reuniões mensais e das convocadas;
  - pagar a taxa de inscrição e a contribuição (mensal ou anual, à escolha do associado — seção 4.4);
  - cumprir o estatuto e o regimento interno;
  - zelar pela unidade do corpo de Cristo;
  - levar à diretoria fatos de interesse do Conselho.
- **Direitos** (Art. 9º):
  - participar das reuniões e assembleias;
  - votar e ser votado para o Conselho Diretor, o Conselho Fiscal e cargos de representação;
  - participar de comissões, quando indicado;
  - representar a presidência, quando designado.
- **Voto** (Art. 11): só quem está em dia com os compromissos. Associados não respondem pelas obrigações do COMEP.
- **Desligamento** (Art. 8º): nos cinco casos da seção 4.2. A decisão é tomada por **3/5** em Assembleia Ordinária.

### 13.4 Administração (Cap. III)

- **Conselho Diretor** (Art. 12): presidente, vice-presidente, 1º e 2º secretários, 1º e 2º tesoureiros e secretário executivo. Os cargos são voluntários e sem salário. O mandato é de **4 anos**, com reeleição permitida.
- **Conselho Fiscal**: 3 membros (Art. 12) ou 5, eleitos a cada 2 anos (Art. 14). A diretoria esclareceu em 11/11/2026: **3 membros, mandato de 4 anos**, com as mesmas datas do Conselho Diretor. Examina as contas e dá parecer anual à Assembleia Geral.
- **Atribuições que viram regra no sistema:**
  - **presidente:** convoca e preside as assembleias; representa o COMEP; assina as atas com o secretário; movimenta contas com os tesoureiros; **autoriza compras e pagamentos**;
  - **vice-presidente:** substitui o presidente;
  - **1º secretário:** redige e assina as atas;
  - **2º secretário:** cuida da correspondência e da comunicação e substitui o 1º;
  - **1º tesoureiro:** contas bancárias com o presidente e **balanço anual**;
  - **2º tesoureiro:** auxilia e substitui o 1º;
  - **secretário executivo:** apoia a presidência, a diretoria e o Conselho Fiscal.
- **Regimento Interno**: elaborado pela diretoria e aprovado em assembleia (Art. 12, §1º, III e Art. 13).
- Diretores não podem dar aval ou fiança em nome do COMEP fora dos interesses da entidade (Art. 12, §9º).

### 13.5 Assembleias (Cap. IV)

- A **Assembleia Geral** é o órgão máximo (Art. 16).
- Reuniões ordinárias a cada seis meses (Art. 15), na 2ª quinzena de **abril e outubro** (Art. 16, §6º). Extraordinárias quando necessário.
- **A Assembleia Geral delibera sobre** (Art. 15):
  - balanços, relatórios financeiros, orçamento e plano anual;
  - Conselho Fiscal;
  - reforma do estatuto;
  - extinção e destino do patrimônio;
  - casos omissos.
- **Convocação:** pelo presidente, com **30 dias** de antecedência, por carta, e-mail, jornal, **site do COMEP** ou outro meio usado pelos membros (Art. 16, §2º).
- **Assembleia extraordinária:** por pedido de 3/5 dos associados ou da maioria simples do Conselho Diretor, com a pauta (Art. 16, §3º).
- **Quórum:** metade mais um na 1ª convocação; qualquer número após 60 minutos (Art. 16, §4º).
- **Registros:** presença em livro ou controle similar (Art. 16, §1º); decisões no livro de atas (Art. 16, §5º).

### 13.6 Receitas e patrimônio (Cap. V)

- Receitas: ofertas, contribuições e doações dos membros ou participantes, e outros proventos (Art. 17).
- Patrimônio: aquisições, doações, legados e bens registrados em nome do COMEP; os associados não participam dele (Art. 18).

### 13.7 Disposições gerais (Cap. VI)

- Reforma do estatuto por **2/3** dos membros da Assembleia Geral convocada para isso (Art. 21).
- Casos omissos resolvidos em assembleia (Art. 23).

### 13.8 Lacunas e divergências encontradas

1. Falta o **§2º do Art. 7º** (o texto pula do §1º para o §3º).
2. Faltam os **Artigos 19 e 20** (o Capítulo V cita "Dissolução" no título, mas não há artigo sobre isso na cópia) — a cópia pode estar sem uma página.
3. **Taxa anual** (Art. 7º, §3º) × **mensalidade** (Art. 10, V). *Resolvido pela diretoria (11/11/2026): o associado escolhe entre mensal e anual.*
4. **Conselho Fiscal** com 3 membros (Art. 12) × 5 membros eleitos a cada 2 anos (Art. 14), "coincidindo com o mandato da diretoria", que é de 4 anos. *Resolvido pela diretoria (11/11/2026): 3 membros, 4 anos.*
5. O Art. 15 diz "a cada 06 (seis)" sem a unidade; entende-se **meses**, o que bate com abril e outubro.
6. O Art. 8º, IV fala em "assembleias mensais"; o Art. 7º, §3º fala em "reuniões mensais". A diretoria respondeu (pergunta 22, 14/11/2026): as faltas que contam são as das **assembleias (AGO e AGE)**; as reuniões mensais não contam.
7. O mandato de 4 anos da diretoria que assinou em maio de 2021 terminou em 2025 — confirmar a diretoria atual (decisão 10).

## 14. Processo de entrega e travas de revisão

Criar não basta: cada fase precisa ser **testada, corrigida e aprovada no ambiente de teste** antes de ir para produção. Nenhuma fase pula uma trava.

### 14.1 As 4 travas

| Trava | O que é | Quem faz | Evidência |
|---|---|---|---|
| **1. Verificação automática** | Lint, testes das regras do banco (RLS, nada se apaga, auditoria) e build rodam em todo pull request. O GitHub **bloqueia** a aprovação se algo falhar | Automático (GitHub Actions) | Verificação verde no pull request |
| **2. Revisão técnica no banco de teste** | Migração aplicada **primeiro** no `comep-teste`; conferência das tabelas, regras e gatilhos; verificador de segurança do Supabase sem alertas; teste de fora como visitante sem login | Claude Code + administrador técnico | Resultado registrado no arquivo de revisão da fase |
| **3. Teste de uso no ambiente de teste** | **Testes de ponta a ponta automáticos**: um navegador de verdade usa o app ligado ao banco de teste, com usuários **fictícios** de cada perfil, em tamanho de computador e de celular. Rodam em todo pull request, e o GitHub bloqueia a aprovação se falharem. Cada fase acrescenta os testes das suas telas. Junto vem a conferência visual (fotos das telas). Problema encontrado → corrige → testa de novo | Claude Code (não precisa de roteiro manual — decisão de 11/11/2026) | Testes verdes no pull request e lista de problemas em `docs/revisoes/fase-N.md` |
| **4. Aceite e lançamento** | Aceite registrado; a mesma migração aplicada no `comep-producao`; publicação; conferência rápida em produção (entrar, ver o menu, abrir uma tela de cada perfil) | Administrador técnico + presidência (aceite das regras do estatuto) | Aceite com data no arquivo de revisão e a versão marcada no GitHub (ex.: `v1.0.0`) |

### 14.2 Gravidade dos problemas encontrados

- **Bloqueante**: dado errado, falha de segurança, perda de dado ou regra do estatuto descumprida. **Impede o lançamento.**
- **Importante**: atrapalha o uso. Corrigir antes de lançar, salvo decisão registrada no arquivo de revisão.
- **Menor**: visual ou conforto. Pode ir para a próxima versão, desde que registrado.

### 14.3 Regras de segurança da entrega

- O banco de produção só recebe migração que **já passou pela trava 3** no banco de teste.
- Migrações só acrescentam; não se apagam colunas ou tabelas com dados.
- **Voltar atrás**: se a produção der problema, republica-se a versão anterior do app. O banco não precisa voltar, porque as migrações só acrescentam.
- **Versões**:
  - enquanto a fase está em teste, as entregas são `N.0-teste.1`, `N.0-teste.2`…;
  - quando entra em produção, vira `N.0`;
  - correções depois disso: `N.1`, `N.2`…;
  - desde a produção, o versionamento semântico (por exemplo, `1.2.0`), como explica o `CHANGELOG.md`.
- **Ambientes:**
  - **desde o lançamento da versão 1.0.0, em 30/11/2026**, o site oficial (`ieadespa.github.io/comep/`) usa o `comep-producao`, sem a faixa amarela (`docs/lancamento.md`);
  - **desde 12/11/2026** o ambiente de teste tem endereço próprio, `ieadespa.github.io/comep/teste/`, sempre no `comep-teste` e com a faixa; os dois saem da mesma publicação.
- Cada pull request traz a lista das travas para marcar (`.github/pull_request_template.md`), e cada fase tem seu arquivo de revisão em `docs/revisoes/`.

### 14.4 Revisão geral de cada fase

Além das travas de cada entrega, toda fase termina com uma **revisão geral independente**: revisores que não escreveram o código procuram problemas de segurança, de dados e de regras do estatuto em tudo o que a fase fez. Cada achado ganha um teste automático, que falha antes da correção e passa depois.

| Fase | Data | Resultado | Onde está |
|---|---|---|---|
| 1 — Cadastros e acessos | 12/11/2026 (entrega 1.4) | 10 correções de segurança, 3 riscos aceitos e registrados | `docs/revisoes/fase-1.md` |
| 2 — Financeiro | 13/11/2026 | 10 problemas bloqueantes e 12 importantes corrigidos; 13 testes de regressão no banco, 17 de unidade e 1 de ponta a ponta | `docs/revisoes/fase-2.md`, seção "Revisão geral da Fase 2" |
| 3 — Credencial | 13/11/2026 | 3 problemas bloqueantes, 5 importantes e 6 menores, mais 13 pequenos ajustes; 12 testes de regressão no banco, 3 de unidade e 2 de ponta a ponta | `docs/revisoes/fase-3.md`, seção "Revisão geral da Fase 3" |
| 5 — Igrejas, comissões, eventos e comunicação | 14/11/2026 | 1 problema bloqueante, 7 importantes e 14 menores; 2 pendências para antes do link público (captcha e prazo de guarda das inscrições); 8 testes de regressão no banco | `docs/revisoes/fase-5.md`, seção "Revisão geral da Fase 5" |
| 4 — Assembleias e diretoria | 14/11/2026 | 9 problemas bloqueantes, 9 importantes e 5 menores, mais 17 pequenos ajustes; 1 risco aceito (assinatura pelo perfil, a rever no lançamento); 20 testes de regressão no banco, 3 de unidade e 4 de ponta a ponta | `docs/revisoes/fase-4.md`, seção "Revisão geral da Fase 4" |
