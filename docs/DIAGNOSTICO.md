# Diagnóstico de gestão — COMEP

> Diagnóstico do repositório que já existe (Regras de Gestão de Projetos da IEADESPA, Seções 10 e 22, e a página
> "Como a IEADESPA aplica"). Escrito em 07/12/2026 sobre a `main` em `b1fa21f` (a produção no ar desde 30/11/2026),
> só lendo o código, os documentos, o histórico do Git e o estado do GitHub. Nada foi rodado no banco de teste nem na
> produção.
>
> **Validado pelo presidente do COMEP em 08/12/2026**, com o plano de correção, as tabelas e os prazos.

## Resumo

- **Fase de fato:** Execução, com a primeira entrega já em operação. A Fase 5.5 terminou com a produção no ar em
  30/11/2026; a reunião do lançamento com os ministros é em 14/12/2026; dos 28 itens do menu, 14 estão na produção, 10
  estão construídos e esperam a homologação ("Em breve") e 4 ainda não começaram.
- **O que o COMEP já faz bem:** o escopo e as regras escritos e aprovados (o `PROJETO.md` da raiz, com as decisões
  datadas); as travas de revisão com testes de verdade (75 arquivos de teste do banco, 32 de unidade e 43 de ponta a
  ponta) e uma revisão por fase em `docs/revisoes/`; os ambientes de teste e produção separados, com dados fictícios no
  teste; a trilha de auditoria e o "nada se apaga" no próprio banco; o caixa blindado (uma função só grava o
  livro-caixa); o backup criptografado e o aviso anti-pausa automáticos; o código só entra na `main` por PR com a
  verificação verde.
- **As maiores lacunas de gestão:** não há backlog no GitHub (nenhuma issue, nenhum milestone, nenhum rótulo de fase ou
  prioridade), nem estimativa, nem registro de horas (sem IDP e IDC); não havia `CHANGELOG.md` nem `docs/gestao/MUDANCAS.md`
  (criados com este diagnóstico); não há `LICENSE` num repositório público; o backup semanal não rodou em 22/11 e 29/11
  e nunca teve a restauração da produção testada; não há mapa de custos e limites, embora a cota de logs do Supabase
  já tenha estourado; não há manual, plano de treinamento nem canal de suporte, e a reunião de 14/12 é o primeiro uso
  em massa.
- **Segurança e LGPD:** 16 lacunas, detalhe na bancada privada.

## Seção 10 — o diagnóstico do repositório

| Pergunta | O que já existe (prova) | O que falta | Prioridade |
| --- | --- | --- | --- |
| Existe termo de abertura e escopo definidos? | Sim, em parte. O objetivo, os princípios, os perfis e o escopo por módulo estão no [`PROJETO.md`](../PROJETO.md) da raiz (seções 1 a 4), com as decisões datadas (seção 11). Agora há o termo no modelo 9.1, em [`docs/PROJETO.md`](PROJETO.md) | O "fora do escopo" estava espalhado; os indicadores de sucesso não existem; o responsável técnico não está nomeado | Must (validar o `docs/PROJETO.md`) |
| Existe cronograma com data de início, marcos e data de término? | Sim, fora do repositório: o cronograma de 28/11/2026, aprovado pelo presidente (início 11/11/2026, cinco ondas até 30/06/2027, manutenção desde 01/07/2027). No repositório, as fases da seção 9 da raiz têm a data de conclusão | Os marcos não são milestones no GitHub; a Onda 1 precisa ser replanejada (as mensalidades passaram para abril de 2027); o marco da reunião mudou de 03/12 para 14/12 | Must |
| Em que fase o projeto está de fato? | Execução, com a produção no ar (resumo acima). A versão do `package.json` ainda é `5.5.0-teste.21` e a única marca do Git é `v1.0-teste` | Marcar a versão da produção (o passo 4 do [`docs/lancamento.md`](lancamento.md), "Marcar a versão", ficou por fazer) e adotar o versionamento semântico | Must |
| Existe backlog priorizado e com estimativas? | Não no GitHub (0 issues, 0 milestones, só os rótulos padrão). O trabalho é controlado pela passagem de bastão, pelas filas e pelos relatórios de revisão, na bancada privada | As issues no modelo 9.2, com estimativa, prioridade MoSCoW e marco; o `docs/gestao/BACKLOG.md` gerado; o `docs/gestao/TEMPO.md` | Must |
| Há código duplicado entre os repositórios? | Não há código em comum: o COMEP é React com Supabase; o ieadespa é Svelte com Azure SQL; o asaf é Python. Toda a fala com o banco está em `src/dados/` (regra de portabilidade, conferida pelo lint) | Há **conceitos** repetidos nos três (o cadastro de pessoas, a auditoria, o termo LGPD, a credencial com QR Code, os códigos de acesso, o backup criptografado). A Seção 7 pede uma definição única: registrar esses conceitos na bancada, sem forçar código compartilhado entre linguagens diferentes | Could |
| Há funcionalidades implementadas sem viabilidade demonstrada ou sem uso? | Os módulos foram pedidos e aprovados pelo presidente, tela a tela (a página de propostas e a seção 11 da raiz), mas nenhum tem estudo de viabilidade em `docs/decisoes/` | 10 módulos construídos e sem uso ("Em breve": Credenciais, Assembleias, Diretoria, Comissões, Eventos, Votações, Patrimônio, Mural, Painel e a Minha credencial). A viabilidade **operacional** é a mais fraca: a diretoria ainda não está registrada no sistema, e vários módulos dependem da secretaria e da tesouraria. Os 4 que não começaram (Relatórios, Comunicação, Educação e Assessoria) precisam do estudo **antes** de construir | Should (os 4 novos, antes da Onda 5); Could (a nota de viabilidade dos 10, antes de cada onda) |
| Existe módulo de contabilidade gerencial (centros de custo, orçado × realizado, recursos vinculados)? | Em parte. O Financeiro tem as contas, as categorias do estatuto (Art. 17), o orçamento por categoria com o previsto × realizado e o plano anual (Art. 15, I), a despesa autorizada pelo presidente, a prestação de contas em 4 passos, o Conselho Fiscal mês a mês e a origem de cada lançamento (a blindagem, entrega 5.5.15). Os eventos têm as próprias finanças | Os centros de custo (além do evento), o fluxo de caixa projetado, os indicadores para a diretoria (fôlego de caixa, concentração de receitas, custo administrativo × atividade-fim), o plano de contas validado pelo contador (ITG 2002) e o registro do trabalho voluntário. Recursos vinculados quase não se aplicam (o COMEP não recebe recurso público) | Could (depois da AGO de abril de 2027) |
| Algum módulo aplica métodos quantitativos/PO onde caberia? | O sistema calcula o quórum, as maiorias (3/5 e 2/3 sobre os votos válidos), a situação das igrejas pelas datas e a agenda do patrimônio (o que está livre). O Painel da presidência (construído, "Em breve") traz os números de associados, finanças, presença e agenda | A estatística descritiva nas telas de gestão (totais, médias, tendência, o período anterior); a previsão das receitas quando as mensalidades começarem (abril de 2027); a priorização do backlog por valor ÷ esforço | Could |
| Existe plano de manutenção e responsável? | Em parte: o backup semanal e o aviso anti-pausa são automáticos (seção 7 da raiz); a passagem de bastão e a memória do projeto ficam na bancada privada; as travas de revisão valem para toda mudança | O responsável nomeado; a rotina de atualização de dependências (não há); a revisão periódica; a conferência do backup a cada domingo | Should |
| Quais limites de planos gratuitos estão em uso e qual a folga? | Os limites estão listados na seção 10 da raiz (500 MB de banco, 1 GB de arquivos, 5 GB de tráfego, a pausa por inatividade, 2 projetos) | **O uso não é medido.** A cota de logs da organização do Supabase estourou em 25/11/2026 (cada rodada completa do ponta a ponta gera cerca de 17 mil pedidos); a produção e o teste estão na mesma organização gratuita; os documentos das igrejas podem ter até 25 MB por arquivo; o repositório privado dos backups depende dos minutos do GitHub da organização (a rotina não começou em 22/11 e 29/11 por causa da cobrança). Falta o `docs/gestao/CUSTOS-INFRA.md` com o uso, a folga, a projeção e o plano B | Should (o mapa até 31/01/2027; a conferência do uso até a reunião continua) |

## Seção 22 — o diagnóstico complementar

| Pergunta | O que já existe (prova) | O que falta | Prioridade |
| --- | --- | --- | --- |
| Existe inventário de dados pessoais com finalidade e base legal? | Segurança e LGPD | — | detalhe na bancada privada |
| Todas as tabelas com dados pessoais têm política de acesso ativa? | Segurança e LGPD | — | detalhe na bancada privada |
| Há segredos expostos no código ou no histórico do repositório? | Segurança | — | detalhe na bancada privada |
| Existe segregação de funções e alçadas de aprovação no módulo financeiro? | Em parte: a tesouraria lança, o presidente autoriza a despesa (Art. 12, §2º, VI) e ninguém autoriza a própria; o Conselho Fiscal só lê e aprova o mês; quem tem perfil da diretoria não decide no Conselho Fiscal | As alçadas por valor (o estatuto põe toda despesa com o presidente: pedir à diretoria se quer alçadas); a conciliação bancária (Fase 6); a regra "quem paga não concilia" | Could (depois da AGO) |
| Existe trilha de auditoria imutável e bloqueio de períodos fechados? | Sim, quase toda: a auditoria por gatilho em toda tabela (`interno.aplicar_padroes`); o banco recusa `DELETE` e `TRUNCATE`; o lançamento gravado não muda (cancela-se com o motivo); o balanço fechado congela o exercício; o saldo inicial não muda depois do primeiro lançamento nem num mês aprovado | O fechamento **mensal** com bloqueio (hoje, o mês aprovado pelo Conselho Fiscal volta para a análise se os números mudarem, em vez de bloquear a mudança); conferir se o comprovante é obrigatório em todo lançamento | Could |
| Contas, repositórios e serviços estão em nome da entidade, com dois administradores? | É uma exceção documentada: tudo está em nome da IEADESPA, a associação mantenedora, até o COMEP ter estrutura própria (seção 8 da raiz e o [`docs/termo-hospedagem.md`](termo-hospedagem.md), que o presidente informou assinado em 29/11/2026). O GitHub tem dois donos com a verificação em duas etapas (confirmado por ele em 29/11/2026) | O plano de transferência ao Conselho, com data; o detalhe das contas e dos administradores vai na bancada privada | Should |
| Existe `docs/CONTINUIDADE.md` e `LICENSE`? | Não. A continuidade está espalhada (seções 7 e 8 da raiz, o `README.md`, a passagem de bastão) | O `CONTINUIDADE.md` vai na bancada privada (diz onde estão as contas). O `LICENSE` falta num repositório **público**: sem ele, a titularidade do código não está clara, embora o termo de hospedagem diga que o código é cedido ao Conselho | Must (o `LICENSE`); Should (a continuidade) |
| RPO/RTO definidos e último teste de restauração realizado em até 3 meses? | O backup semanal criptografado existe desde 11/11/2026, com o passo a passo de restauração no `comep-backups`; o teste de restauração foi feito em 11 e 12/11/2026, **no ambiente de teste** | O RPO e o RTO não estão escritos (na prática, até 7 dias de perda); a rotina não rodou em 22/11 e 29/11 e, em 06/12, salvou a produção mas o teste passou dos 30 minutos; a restauração da produção nunca foi testada | Must |
| Os processos automatizados foram mapeados (AS-IS/TO-BE) com quem os executa? | Os fluxos estão escritos no `PROJETO.md` da raiz a partir do estatuto (o Art. 7º, a prestação de contas, a convocação) e foram aprovados pelo presidente nas rodadas de telas | Não há `docs/processos/` nem POP. A secretaria e a tesouraria ainda não estão registradas: o mapeamento com quem executa só é possível depois. O POP da aprovação na reunião de 14/12 cabe antes dela | Should (o POP de 14/12); Could (o resto) |
| Existe manual, plano de treinamento e canal de suporte? | Não. Há o roteiro do lançamento ([`docs/lancamento.md`](lancamento.md)), que é técnico | Uma folha curta "Como me cadastrar" para os ministros na reunião de 14/12; o manual por perfil em `docs/manual/`; o canal de suporte (quem atende, por onde, em que prazo); os multiplicadores | Should (a folha antes de 14/12); Could (o resto) |
| Existem indicadores de sucesso com linha de base? | Não | Definir com o presidente 4 ou 5 indicadores (por exemplo: os associados aprovados, as igrejas ativas e regulares, o tempo da aprovação de um pedido, a adimplência a partir de abril de 2027, as pessoas que usam o sistema no mês). A linha de base é zero: o COMEP recomeça sem lista antiga. Medir 30, 90 e 180 dias depois de 14/12 em `docs/gestao/RESULTADOS.md` | Should |
| Há ambientes de teste e produção separados, sem dados reais em teste? | Sim: o `comep-teste` com dados fictícios e a faixa amarela em `/comep/teste/`; a produção em `/comep/`; a marca `interno.ambiente` no banco; as sementes de teste só rodam no teste; a migração passa primeiro pelo teste | — | cumprido |
| Existe mapa de custos e limites de infraestrutura com projeção? | Não (ver "limites de planos gratuitos", acima) | O `docs/gestao/CUSTOS-INFRA.md`, o alerta em 70% e a projeção de 12 e 24 meses | Should |
| O sistema apoia o planejamento estratégico, o portfólio e a governança da entidade? | Em parte, na governança: as assembleias com o edital, o quórum e a ata (resumo no sistema, oficial no cartório), as resoluções numeradas, os mandatos, o Conselho Fiscal, os documentos das igrejas com o vencimento e os avisos | A missão, a visão, a análise SWOT, os objetivos e o painel estratégico; o portfólio de projetos; os documentos institucionais **do próprio COMEP** com o vencimento | Won't (até a AGO de abril de 2027; rever depois) |
| Foi feita a autoavaliação de maturidade da gestão? | Não | O `docs/gestao/MATURIDADE.md` (Seção 24.4) | Could |

## Outros pontos das regras

| Regra | Situação | Prioridade |
| --- | --- | --- |
| Definição de Pronto (3.3) | Cumpre os testes, a revisão e o "não duplica"; faltam o tempo real na issue, o `CHANGELOG.md` a cada entrega e o manual quando muda o que se vê. O modelo do PR (`.github/pull_request_template.md`) traz as travas, mas não esses três itens | Should (acrescentar ao modelo do PR) |
| Mudanças de escopo (2.9) | Registradas na seção 11 da raiz e na memória, mas sem o impacto em prazo e custo. Agora há o [`docs/gestao/MUDANCAS.md`](gestao/MUDANCAS.md), com as cinco mudanças de 04/12 a 07/12/2026 | Must (manter) |
| Versionamento e `CHANGELOG.md` (18.4) | O [`CHANGELOG.md`](../CHANGELOG.md) foi iniciado com este diagnóstico, por entrega. Falta a marca da versão da produção | Must |
| Produção só por PR, com cópia do banco e plano de volta (18.5 e 18.6) | Em parte: o código entra por PR com a verificação verde, e as migrações só acrescentam (a seção 14.3 da raiz diz como voltar o site). Os PRs #68 e #70 não trazem o plano de volta escrito; o primeiro ramo com o plano de volta (um SQL de volta provado no banco local) e o backup na hora antes do `db push` é o da troca "presidente da igreja", ainda não mesclado | Must (o plano de volta e a cópia do banco em todo PR de código daqui em diante) |
| Janela de publicação (18.7) | Entrar na `main` publica o site da produção na hora; não há janela combinada | Could (combinar com o presidente: evitar o dia da reunião mensal e das assembleias) |
| Atualização de dependências com verificação de vulnerabilidades (18.8) | Não há rotina | Should |
| Documentação desatualizada | O `PROJETO.md` da raiz ainda diz que o repositório é privado (seções 5 e 8, Fase 0) e que o site oficial está ligado ao teste (seções 8 e 14.3); o `README.md` repete o "privado" no endereço provisório. O repositório é público desde 21/11/2026 e a produção está no ar desde 30/11/2026 | Should (documento: vai direto para a `main`) |

## Plano de correção priorizado

A regra das IEADESPA: o que não está no escopo do lançamento (a reunião de 14/12/2026) fica como `could` ou `wont` até
depois dele. Os defeitos já achados e as mudanças que o presidente já aprovou para a produção continuam. As estimativas
são em horas de trabalho (agente ou pessoa), sem contar a revisão no portão nem a verificação do PR.

### Antes da reunião de 14/12/2026

| Nº | Item | Prioridade | Estimativa | Impacto |
| --- | --- | --- | --- | --- |
| G-01 | O presidente valida o `docs/PROJETO.md` e este diagnóstico, e decide as pendências P-01 a P-08 (abaixo) | Must | 1 h dele | Libera o backlog e a função nova |
| G-02 | Terminar o que já está em andamento para o dia: as correções das telas no celular (a tela cortada, a tela branca, o branco do teclado), a troca "presidente da igreja" na produção e a decisão sobre o PR #69 (os menores do Financeiro) | Must | já estimado nos ramos | A reunião depende das telas no celular |
| G-03 | O backup antes e depois da reunião: garantir os minutos do repositório privado dos backups, corrigir o tempo do job do teste (passa dos 30 minutos), conferir o domingo 13/12 e rodar um backup na hora depois da reunião | Must | 2 h | A reunião traz o grosso dos dados reais |
| G-04 | Segurança e LGPD: os itens S3, S4, S7 e S9 da bancada privada (e o S1, se couber) | Must | ver a bancada | Ver a bancada |
| G-05 | A folha "Como me cadastrar" para os ministros e o POP da aprovação na reunião, para a secretaria | Should | 3 h | Menos fila e menos erro no dia |

### Até 31/12/2026

| Nº | Item | Prioridade | Estimativa | Impacto |
| --- | --- | --- | --- | --- |
| G-06 | Preparar o GitHub (`preparar-github.mjs`, com o sim), criar os milestones e as issues do rascunho, rodar o `sincronizar-backlog.mjs` e começar o `docs/gestao/TEMPO.md` | Must | 3 h | O backlog na nuvem e no arquivo local; o tempo estimado × real |
| G-07 | O `LICENSE`, com o titular que o presidente decidir (pelo termo, o código é cedido ao Conselho) | Must | 0,5 h | Titularidade clara num repositório público |
| G-08 | A marca da versão da produção (`v1.0.0`) e o versionamento semântico daqui em diante; o `package.json` acompanha | Must | 1 h | Saber o que está na produção |
| G-09 | O RPO e o RTO escritos e o teste de restauração da produção (o registro vai na bancada) | Must | 3 h | Backup não testado é backup inexistente (14.4) |
| G-10 | Replanejar as ondas com a AGO em vista: a Onda 1 (Financeiro automático) perdeu urgência com as mensalidades em abril; a Onda 3 (Assembleias) precisa estar na produção até 29/03/2027, para convocar a AGO com 30 dias | Must | 2 h | O marco que não pode atrasar é a AGO |
| G-11 | Segurança e LGPD: os itens S1, S14 e S16 da bancada privada | Must ou Should | ver a bancada | Ver a bancada |
| G-12 | Atualizar o `PROJETO.md` da raiz e o `README.md` ao estado real (público, produção no ar) e acrescentar ao modelo do PR o tempo real, o `CHANGELOG.md` e o manual | Should | 1,5 h | Documentos fiéis |
| G-13 | O plano de manutenção completo: o responsável, a atualização mensal das dependências, a revisão mensal | Should | 1,5 h | Continuidade |

### Até 31/01/2027

| Nº | Item | Prioridade | Estimativa | Impacto |
| --- | --- | --- | --- | --- |
| G-14 | O mapa de custos e limites (`docs/gestao/CUSTOS-INFRA.md`) com o uso medido, a folga, a projeção de 12 e 24 meses e o plano B; a decisão sobre o plano pago do Supabase | Should | 4 h | A cota de logs já estourou uma vez |
| G-15 | Os indicadores de sucesso com a linha de base e a primeira medição (30 dias depois de 14/12) | Should | 3 h | Saber se o sistema entrega valor |
| G-16 | Segurança e LGPD: os itens S2, S5, S6, S8, S10, S11 e S13 da bancada privada | Must ou Should | ver a bancada | Ver a bancada |

### Depois (com o sim do presidente, conforme a onda)

| Nº | Item | Prioridade | Estimativa | Impacto |
| --- | --- | --- | --- | --- |
| G-17 | O estudo de viabilidade de Relatórios, Comunicação, Educação e Assessoria, antes de construir | Could (obrigatório antes da Onda 5) | 2 h cada | Não construir o que a entidade não vai operar |
| G-18 | A nota de viabilidade operacional dos módulos "Em breve" antes de cada onda (quem vai operar) | Could | 1 h por onda | Ligar só o que tem quem opere |
| G-19 | O manual por perfil, o plano de treinamento, o canal de suporte e os multiplicadores | Could | 12 h | Adoção |
| G-20 | Os POPs e o mapeamento AS-IS/TO-BE da secretaria e da tesouraria, depois de a diretoria estar registrada | Could | 8 h | Processos com dono |
| G-21 | Os complementos da contabilidade gerencial (centros de custo, fluxo de caixa projetado, indicadores, plano de contas com o contador, trabalho voluntário) | Could (depois da AGO) | 24 a 40 h | Decisão da diretoria com números |
| G-22 | Os controles internos que faltam (alçadas, conciliação mensal, fechamento mensal com bloqueio, comprovante obrigatório) | Could (depois da AGO) | 16 h | Controle do dinheiro |
| G-23 | A estatística descritiva nas telas de gestão e a previsão das receitas | Could | 8 h | Apoio à decisão |
| G-24 | Os conceitos comuns aos repositórios registrados uma vez na bancada | Could | 2 h | Uma definição só |
| G-25 | A autoavaliação de maturidade e as retrospectivas por onda | Could | 2 h | Melhoria contínua |
| G-26 | O planejamento estratégico, o portfólio e a governança do próprio COMEP no sistema | Won't (até a AGO) | — | Rever depois da AGO |
| G-27 | Segurança e LGPD: os itens S12 e S15 da bancada privada (o S12 entra no portão de cada onda) | Must antes de cada onda / Could | ver a bancada | Ver a bancada |

## Decisões do presidente (respondidas em 08/12/2026)

- **P-01** — O `PROJETO.md` da raiz continua como está (as regras e as decisões); o `docs/PROJETO.md` é o resumo da gestão e aponta para ele.
- **P-02** — A IEADESPA, mantenedora, é a responsável técnica e pela manutenção até a transferência, e quem responde por ela é o seu presidente; a coordenação do projeto é da equipe da IEADESPA (o coordenador está no `docs/PROJETO.md`).
- **P-03** — As cinco ondas e as datas, aprovadas com a validação deste diagnóstico (08/12/2026).
- **P-04** — O titular é o COMEP, pelo termo de cessão; enquanto o repositório estiver sob a guarda da IEADESPA, ela participa da titularidade e garante o suporte ao Conselho; depois da transferência da conta, o COMEP fica com tudo. A licença é a mesma do repositório da IEADESPA: todos os direitos reservados, com a autorização gratuita para entidades religiosas e sem fins lucrativos, pedida à IEADESPA enquanto o código estiver com ela; com a autorização, a entidade copia o repositório para a sua conta e cuida dele, sem suporte do COMEP nem da IEADESPA (o arquivo `LICENSE.md`).
- **P-05** — Nenhum plano pago do Supabase. O caminho é migrar, no futuro, para o Azure, com os créditos da Microsoft para entidades sem fins lucrativos, quando o COMEP estiver regularizado; pagar um plano só se a diretoria do Conselho decidir.
- **P-06** — Os cinco indicadores do `docs/PROJETO.md` (termo de abertura).
- **P-07** — As prioridades MoSCoW, aprovadas com a validação deste diagnóstico (08/12/2026).
- **P-08** — As decisões de segurança e LGPD foram tomadas; os detalhes ficam na bancada privada. Entre elas: a senha basta para entrar (sem código de confirmação a mais), e depois virá a entrada pela digital ou pela chave de acesso do aparelho confiável.
