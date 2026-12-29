# COMEP — Sistema de Gestão do Conselho de Ministros Evangélicos de Parauapebas

> Página de gestão do projeto, no modelo da Seção 9.1 das Regras de Gestão de Projetos da IEADESPA (01/12/2026).
> Escrita em 07/12/2026, com o diagnóstico ([`docs/DIAGNOSTICO.md`](DIAGNOSTICO.md)). **Validada pelo presidente do COMEP em
> 08/12/2026**, com o diagnóstico, as tabelas e os prazos.

## Status atual

- Fase: Execução (atualizado em 28/12/2026)
- % concluído: cerca de 50%
- Como se chegou a isso: a primeira entrega está em operação na produção desde 30/11/2026; 14 dos 28 itens do menu estão na produção, 10 já construídos esperam a homologação e 4 ainda não começaram. A conta não mudou desde 22/12: o que se fez foi dentro dos itens já abertos ou preparo dos próximos
- Próximo marco: a Onda 1 e a Base de gestão e segurança — 31/12/2026
- Atrasos / alertas: nenhum marco aberto passou da data até 28/12/2026, mas **os dois de 31/12/2026 vão passar**:
  - **Onda 1:** 20 de 32 tarefas feitas. Das 12 abertas, 8 estão construídas e esperam a ida à produção (3 no PR #238 e 5 no pacote seguinte), 2 estão em revisão ou correção (#247 e #248), 1 espera a conferência num aparelho (#132) e 1 não começou (#249). Nova data proposta: **15/01/2027, a confirmar pelo responsável**
  - **Base de gestão e segurança:** 3 de 16 tarefas feitas. Das 13 abertas, a #242 e a #245 estão construídas; boa parte das outras depende de uma pessoa, e não de código (os administradores das contas, os nomes do plano de manutenção, o teste de restauração, a conferência no celular). Nova data proposta: **31/01/2027, a confirmar pelo responsável**
  - As datas propostas não mudam os marcos seguintes nem a AGO de 28/04/2027. Com a confirmação, a data muda no GitHub e entra uma linha em [`MUDANCAS.md`](gestao/MUDANCAS.md)
  - A reforma do estatuto corre à parte (#162), e o trabalho segue pelo que não depende dela
- IDP: não calculável (falta o valor planejado por data) | IDC: não calculável em dinheiro; o estimado × real das tarefas está em [`docs/gestao/TEMPO.md`](gestao/TEMPO.md)

## Como esta página se relaciona com o `PROJETO.md` da raiz

| Documento | O que guarda | Quem atualiza |
| --- | --- | --- |
| [`PROJETO.md`](../PROJETO.md) (raiz) | **A fonte das regras do sistema:** o escopo por módulo, os perfis, a arquitetura, o modelo de dados, as fases com o que cada uma entregou, as decisões da diretoria e do presidente (seção 11), o resumo do estatuto (seção 13) e as travas de revisão (seção 14) | a cada decisão da diretoria (seção 12) |
| `docs/PROJETO.md` (esta página) | **A gestão do projeto:** o status, o termo de abertura, o cronograma com os marcos, o orçamento, os riscos, as partes interessadas e o plano de manutenção | a cada marco e no fim de cada sessão |

Esta página não repete as regras: aponta para as seções da raiz. Se as duas discordarem sobre uma regra do sistema, vale
a raiz; sobre prazo, marco ou risco, vale esta.

**Decidido pelo presidente em 08/12/2026 (P-01):** a raiz continua como está. As duas páginas convivem: a raiz guarda
as regras e as decisões, e esta página é o resumo da gestão, que aponta para ela.

## Termo de abertura

- **Entidade:** COMEP — Conselho de Ministros Evangélicos de Parauapebas (associação civil de natureza religiosa, sem fins lucrativos; estatuto de 25/05/2021).
- **Objetivo:** organizar a gestão do Conselho num único sistema gratuito, instalável no celular e no notebook: o site, o pedido de associação, os ministros e as igrejas, as contribuições e o caixa, a credencial, as assembleias, a diretoria e o Conselho Fiscal, o patrimônio e os projetos ([`PROJETO.md`, seção 1](../PROJETO.md#1-objetivo)).
- **Justificativa:** o COMEP recomeça do zero, sem lista antiga de associados, e quer representar e apoiar as igrejas da cidade, não só os ministros. Precisa saber quem é associado, quem está em dia (só quem está em dia vota, Art. 11) e quais igrejas são regulares, com as regras do estatuto aplicadas pelo próprio sistema e sem custo de servidor.
- **Responsável pela entidade:** o presidente do COMEP (Art. 12, §2º), que aprova o escopo, as telas e as idas à produção.
- **Responsável técnico e pela manutenção:** a IEADESPA, associação mantenedora que hospeda e mantém o sistema provisoriamente ([`PROJETO.md`, seção 8](../PROJETO.md#8-hospedagem-provisória-e-transferência-ao-conselho)), com o Claude Code como construtor e revisor. Quem responde por ela, também perante terceiros, é o presidente da IEADESPA (decisão de 08/12/2026, P-02).
- **Coordenador do projeto:** Mateus Henrique de Oliveira Moreira, da equipe da IEADESPA, que coordena o trabalho, testa o sistema e reúne os retornos dos usuários.
- **Data de início:** 11/11/2026 (o documento-base e a Fase 0).
- **Data prevista de término:** 30/06/2027 (tudo no ar, o manual, o treinamento e a entrega formal ao Conselho); depois, a manutenção a partir de 01/07/2027 (o cronograma aprovado pelo presidente em 28/11/2026).
- **Indicadores de sucesso** (decididos em 08/12/2026, P-06): os associados aprovados; as igrejas ativas e regulares; o tempo para aprovar um pedido de associação; a adimplência (quem está em dia), a partir de abril de 2027; e as pessoas que usam o sistema no mês. A linha de base é zero: o sistema recomeça sem lista antiga.

## Escopo

- **Dentro do escopo:** os módulos das seções 4.1 a 4.13 da raiz — o site e o pedido de associação, os ministros, as igrejas e a regularização, o Financeiro (contribuições, caixa, despesas autorizadas, orçamento e prestação de contas), a credencial, as assembleias e as reuniões, as comissões, os eventos e os projetos, a comunicação (o sino e os avisos no celular), a auditoria e a privacidade (LGPD), a diretoria e o Conselho Fiscal, as Configurações, o patrimônio e o empréstimo às igrejas, as votações e as enquetes.
- **No escopo do lançamento (o que está na produção):** Início, Meu pedido, Meu perfil, Minhas mensalidades, Minha igreja, Cadastrar a minha igreja, Inscrições, Ministros, Igrejas, Financeiro, Conselho Fiscal, Configurações, Perfis de acesso e Auditoria. Os outros 14 itens aparecem no menu como "Em breve" e entram depois de homologados, em ondas (abaixo).
- **Fora do escopo:** envio de e-mail e de SMS (decisão de 11/11/2026); login pelo Google; gateway de pagamento e PIX automático (Fase 6); aplicativo nas lojas; servidor ou plano pago (princípio do custo zero, seção 2 da raiz); a contabilidade oficial (o contador faz; o sistema é gerencial); recurso público (o COMEP é desvinculado do governo).
- **A definir pela diretoria antes de construir:** Relatórios, Comunicação, Educação e Assessoria (itens "Em breve" ainda sem estudo de viabilidade, Seção 4.1 das regras); as regras de apoio do patrimônio; a reforma do estatuto.

### O regime especial de transição até a AGO de 28/04/2027

Decisão do presidente de 07/12/2026, para adaptar o recomeço do zero sem mexer no estatuto antes da Assembleia:

- **Os associados entram sem a Assembleia** até 28/04/2027: a secretaria aprova o pedido como "associado anterior ao sistema" (Art. 7º, a; respostas 37 a 39 da seção 11.3 da raiz), e a primeira AGO homologa a lista inteira. A data está em Configurações › Carga inicial dos associados. Antes, a janela ia até 10/12/2026.
- **As mensalidades começam em abril de 2027**, junto com o exercício (de abril a março): os valores valem desde 01/04/2027, e janeiro a março de 2027 ficam sem cobrança. Antes, a cobrança começava em janeiro de 2027 (decisão de 26/11/2026).
- **Até a AGO, nada que é do estatuto muda:** os valores, os prazos e o que a Assembleia decide ficam como estão; o que mudar vem da AGO de abril.
- O ministro cuja igreja ainda não está no sistema é aprovado "em regularização" e tem até a mesma AGO para a secretaria ligar o cadastro dele a uma igreja ativa (seção 4.1 da raiz).

## EAP (entregas)

1. Fundação — o app instalável, o login, o banco com RLS e auditoria, o backup e o aviso anti-pausa (Fase 0)
2. Associação, ministros e igrejas (Fase 1)
   1.1 Cadastros · 1.2 Configurações e pedido de associação · 1.3 Portal do ministro · 1.4 Preparação do lançamento
3. Financeiro (Fase 2)
   2.1 Contribuições · 2.2 Caixa · 2.3 Prestação de contas
4. Credencial do associado (Fase 3)
   3.1 Dados · 3.2 e 3.3 Credencial digital, validação e impressão · 3.4 Editor do modelo
5. Assembleias, reuniões e diretoria (Fase 4)
   4.1 Convocação · 4.2 Presença e faltas · 4.3 Quórum, votações e ata · 4.4 Diretoria e Conselho Fiscal · 4.5 Ajustes das respostas
6. Igrejas, comissões, eventos e comunicação (Fase 5)
   5.1 A igreja como instituição · 5.2 Comissões · 5.3 Eventos e projetos · 5.4 Mural e painel
7. Patrimônio, assembleia on-line, telas novas, site vivo e lançamento (Fase 5.5)
   5.5.1 a 5.5.19 (as entregas em [`docs/revisoes/fase-5.5.md`](revisoes/fase-5.5.md)) · a produção (30/11/2026)
8. A reunião do lançamento com os ministros (14/12/2026)
9. As ondas dos módulos "Em breve" (a homologação de cada um e a ida à produção)
   9.1 Financeiro automático e prazos · 9.2 Diretoria, Mural, Painel e Credenciais · 9.3 Assembleias, votações e eleição · 9.4 Eventos, Comissões, Patrimônio e a situação das igrejas · 9.5 Relatórios, Comunicação, Educação e Assessoria
10. Encerramento — o manual por perfil, o treinamento, a entrega formal e a transferência das contas ao Conselho
11. Manutenção — o backup testado, as dependências, a revisão periódica

## Cronograma / Marcos

As datas vêm do cronograma que o presidente aprovou em 28/11/2026 (as cinco ondas eram uma **proposta** para a
diretoria aprovar) e das decisões de 04/12 e 07/12/2026. A tabela entre as marcas abaixo sai dos milestones do GitHub,
pelo `sincronizar-backlog.mjs`: ninguém a edita à mão.

<!-- marcos:inicio -->
| Marco | Entregas | Data prevista | Data real | Status |
| --- | --- | --- | --- | --- |
| Iniciação e planejamento | O documento-base, o estatuto resumido, as decisões da diretoria (concluído em 14/11/2026) | 14/11/2026 | 08/12/2026 | concluído |
| Fases 0 a 5 no ambiente de teste | As entregas 1 a 6 da EAP, com as travas 1 a 3 (concluído em 14/11/2026) | 14/11/2026 | 08/12/2026 | concluído |
| Produção no ar (Fase 5.5) | A entrega 7: as telas novas, o site vivo e a produção com dados reais (concluído em 30/11/2026) | 02/12/2026 | 08/12/2026 | concluído |
| Reunião do lançamento com os ministros | Os ministros se cadastram ao vivo; as correções das telas; a troca "presidente da igreja" | 14/12/2026 | 22/12/2026 | concluído |
| Diagnóstico de gestão aprovado | O docs/PROJETO.md e o docs/DIAGNOSTICO.md validados; o backlog no GitHub | 18/12/2026 | 22/12/2026 | concluído |
| Base de gestão e segurança | LICENSE, versão, restauração testada, continuidade | 31/12/2026 | — | 3 de 16 tarefas feitas |
| Onda 1 — Financeiro automático e prazos | Pronta até 31/12/2026 (decisão do presidente de 07/12/2026); a cobrança automática espera a AGO | 31/12/2026 | — | 20 de 32 tarefas feitas |
| Estabilização e LGPD | O lote LGPD, os direitos do titular, os documentos de LGPD, os custos e os indicadores | 31/01/2027 | — | 32 de 52 tarefas feitas |
| Onda 2 — Diretoria, Mural, Painel e Credenciais | A homologação e a ida à produção | 28/02/2027 | — | 3 de 11 tarefas feitas |
| Onda 3 — Assembleias, votações e eleição | Pronta antes da convocação da AGO (30 dias antes) | 29/03/2027 | — | 0 de 1 tarefas feitas |
| AGO de abril de 2027 | Fim do regime especial; a homologação da lista; as mensalidades desde 01/04/2027 | 28/04/2027 | — | 5 de 9 tarefas feitas |
| Onda 4 — Eventos, Comissões, Patrimônio e a situação das igrejas | A homologação e a ida à produção | 31/05/2027 | — | 0 de 4 tarefas feitas |
| Onda 5 — Relatórios, Comunicação, Educação e Assessoria | Depende do escopo e da viabilidade aprovados pela diretoria | 30/06/2027 | — | 0 de 1 tarefas feitas |
| Encerramento | O manual, o treinamento, a entrega formal ao Conselho | 30/06/2027 | — | 0 de 5 tarefas feitas |
<!-- marcos:fim -->

A "Data real" é o dia em que o marco foi fechado no GitHub. Os três primeiros foram fechados juntos em 08/12/2026, quando
o backlog passou para lá; o dia em que cada um terminou de verdade está na coluna "Entregas" (14/11 e 30/11/2026).

## Orçamento

O princípio é o **custo zero** nesta fase ([`PROJETO.md`, seção 2](../PROJETO.md#2-princípios-não-negociáveis)).

| Item | Custo mensal | Custo anual | Observação |
| --- | --- | --- | --- |
| GitHub (repositório, Actions e Pages) | R$ 0 | R$ 0 | Na organização da IEADESPA. O repositório é público (desde 21/11/2026), e as Actions de repositório público não gastam minutos do plano |
| Supabase (banco, login, arquivos e funções) | R$ 0 | R$ 0 | Plano Free, na organização da IEADESPA, com 2 projetos (produção e teste). O plano pago (Pro) custa cerca de US$ 25 por mês por organização, pelo preço público, a conferir na hora de decidir |
| Domínio próprio | R$ 0 | R$ 0 | Não há; o endereço é `ieadespa.github.io/comep/`. Um `.com.br` fica para quando o Conselho registrar no CNPJ dele |
| Horas de trabalho | sem custo em dinheiro | sem custo em dinheiro | Trabalho voluntário e de agentes; o estimado × real das tarefas é registrado desde 10/12/2026 em [`docs/gestao/TEMPO.md`](gestao/TEMPO.md) |
| Manutenção anual estimada | — | a estimar | Depende do mapa de custos e limites (lacuna do diagnóstico) |

## Riscos

| Risco | Probabilidade | Impacto | Resposta | Responsável |
| --- | --- | --- | --- | --- |
| Limites do plano gratuito do Supabase: a cota de logs da organização estourou em 25/11/2026; o banco de teste e a produção estão na mesma organização | alta | alto | Poupar o banco de teste (só os testes do que mudou; a suíte inteira só no PR) e guardar nele só o que ainda vai ser testado, sem plano pago (decisão de 22/12/2026); conferir o uso toda semana | equipe técnica |
| Espaço de arquivos (1 GB no plano Free) com os documentos das igrejas (até 25 MB por arquivo, em até 20 partes) | média | alto | Medir o uso depois da reunião e projetar 12 meses (mapa de custos) | equipe técnica |
| Backup que falha calado: em 22/11 e 29/11 o GitHub não começou a rotina (o `comep-backups` é privado e gasta os minutos da organização, que estavam bloqueados pela cobrança); em 06/12 voltou a salvar a produção. Desde 23/12/2026, a cópia é diária e só da produção; o roteiro da volta passou num ensaio com dados inventados | alta | alto | Conferir cada cópia; garantir os minutos do repositório privado; testar a volta com uma cópia da produção | presidente (cobrança) e equipe técnica |
| Saída de quem mantém o sistema (a equipe técnica é pequena e voluntária) | média | alto | O documento de continuidade, o `HANDOFF.md`, a memória do projeto e as contas com dois donos | IEADESPA |
| Troca de diretoria do COMEP (mandato de 4 anos; a diretoria atual ainda não está registrada no sistema) | média | médio | Os perfis vêm do cargo e do mandato; o checklist de transferência de acessos | presidente |
| Pausa do projeto gratuito por inatividade | baixa | alto | O aviso anti-pausa a cada 3 dias (funcionando) | automático |
| Fim ou mudança do plano gratuito | baixa | alto | Backup próprio em PostgreSQL padrão; a regra de portabilidade (`src/dados/`) | equipe técnica |
| Termo de uso de dados ainda em minuta, sem a revisão de um advogado (o dado é sensível: a fé, LGPD art. 11) | média | alto | Revisão do advogado; a versão nova pede o aceite de todos de novo | presidente |
| Prazo da AGO de 28/04/2027: o módulo de Assembleias precisa estar na produção para convocar com 30 dias | média | alto | A Onda 3 termina até 29/03/2027 | equipe técnica |
| Defeitos de tela no celular (iPhone/Safari e Firefox) | alta | médio | Os achados antes da reunião foram corrigidos (#75); provar no celular cada tela nova antes de ir para a produção | equipe técnica |
| Riscos de segurança e LGPD | — | — | Detalhe na bancada privada (o diagnóstico de segurança) | equipe técnica |

## Partes interessadas

| Nome/Papel | Interesse | Como comunicar |
| --- | --- | --- |
| Presidente do COMEP | Aprova o escopo, as telas e as idas à produção; representa o COMEP (Art. 12, §2º, III) | Na conversa com a equipe técnica; a página de propostas de tela; os resumos de cada marco |
| Diretoria do COMEP (vice, secretários, tesoureiros, secretário executivo) | Usam a secretaria e a tesouraria do sistema | Pelo presidente; o [manual por perfil](manual/README.md) e os [procedimentos](processos/README.md) (minuta) |
| Conselho Fiscal | Aprova as contas mês a mês e dá o parecer anual (Art. 14) | Pelo presidente; o sistema (Conselho Fiscal) |
| Ministros associados | O próprio cadastro, a credencial, as mensalidades, o voto | O sino e os avisos no celular; a reunião mensal; o WhatsApp da secretaria |
| Presidentes de igreja | Representam a igreja; mantêm os documentos e os ministros dela | A Minha igreja; os avisos de 60 e 30 dias antes de vencer |
| Assembleia Geral | Aprova o orçamento, o balanço, os valores e a reforma do estatuto (Art. 15) | O edital e a ata (resumo no sistema; oficial no cartório) |
| IEADESPA (associação mantenedora) | Hospeda o sistema provisoriamente; operadora na LGPD; cede o código ao Conselho | O termo de hospedagem (`docs/termo-hospedagem.md`); a passagem de bastão |
| Contador do COMEP | A contabilidade oficial, que o sistema não substitui | A prestação de contas do sistema; a validar o plano de contas gerencial (a fazer) |

## Plano de manutenção

- **Responsável:** a IEADESPA, até a transferência ao Conselho ([`PROJETO.md`, seção 8](../PROJETO.md#8-hospedagem-provisória-e-transferência-ao-conselho)); a coordenação é do coordenador do projeto (acima), que confere e cobra. O plano foi aprovado em 22/12/2026 (#96); o detalhe e os registros ficam na área privada do projeto.
- **Cópia de segurança:** diária desde 23/12/2026, às 3h33, criptografada, no repositório privado `comep-backups` (o banco e os arquivos da produção). Cada cópia nova é guardada por 90 dias. A meta, num problema grave, é perder no máximo 1 dia de trabalho e voltar em até 2 dias úteis.
- **Toda semana:** a cópia de segurança, o uso dos serviços, o site e os problemas relatados.
- **Todo mês:** a atualização das dependências, num ramo próprio e com a verificação completa; os acessos; os pedidos de privacidade; os riscos. A revisão é mensal até a AGO de abril de 2027 e pode passar a trimestral depois.
- **A cada 3 meses:** o teste de restauração, num ambiente descartável, e a conferência dos administradores das contas.
- **Todo ano:** os ensaios de incidente e de sucessão, a revisão dos documentos de privacidade e o custo no orçamento.
