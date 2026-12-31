# Roteiro do lançamento da versão 1.0

> **O lançamento aconteceu em 30/11/2026** (versão 1.0.0, `CHANGELOG.md`): desde então o site oficial usa o banco de
> produção. Este roteiro fica como registro. O texto abaixo é o de antes do lançamento; o que foi feito está marcado,
> com a data e a fonte, e na **Situação**, no fim. O que segue desmarcado não foi feito até o lançamento ou não teve a
> conferência registrada.

> **No fim da Fase 5.5, depois das telas novas e do site vivo** (decisão de 14/11/2026, PROJETO.md, seção 9: uma mudança só na produção, de uma vez). Até lá o sistema fica no ambiente de teste, com dados fictícios. A produção está preparada e vazia.
> Este roteiro é a trava 4 (seção 14): só se começa com todos os pré-requisitos marcados.

## Pré-requisitos (ninguém lança sem eles)

- [x] Revisão geral da Fase 1 concluída, sem problema bloqueante ou importante aberto (`docs/revisoes/fase-1.md`)
- [x] Backup semanal incluindo fotos e comprovantes, testado em 12/11/2026
- [x] Ambiente de teste no endereço próprio: `https://ieadespa.github.io/comep/teste/`
- [x] Produção preparada, sem nenhum dado: estrutura do banco e configuração de login (ver "Situação" no fim)
- [x] **Aceite da presidência:** em 12/11/2026, o presidente do COMEP concordou com tudo o que foi feito (registrado em `docs/revisoes/fase-1.md`). Repetir a conferência das fases 2 a 5 antes do lançamento
- [x] **Termo de hospedagem** (`docs/termo-hospedagem.md`) assinado pela presidência do COMEP e pela IEADESPA — assinado, como foi informado em 29/11/2026 (`docs/DIAGNOSTICO.md`)
- [ ] **Inscrição pública nos eventos protegida antes do link ir para o público** (revisão geral da Fase 5): captcha (Cloudflare Turnstile, gratuito, por uma Edge Function) na inscrição do site, além do limite por origem que já existe
- [ ] **Prazo de guarda das inscrições públicas** (LGPD): definir com a diretoria por quanto tempo o nome e o telefone de quem não é associado ficam guardados (sugestão: 12 meses depois do evento) e como se anonimizam
- [ ] **Riscos aceitos nas revisões gerais, revistos com a diretoria verdadeira.** Em especial o F6 da Fase 4: hoje a ata é assinada pelo **perfil** (Secretaria, Presidência), e não só pelo cargo (1º secretário, presidente). A ata guarda o cargo de quem assinou (`docs/revisoes/fase-4.md`)
- [x] **Verificação em duas etapas** ligada nas duas contas donas do GitHub (`seta-max` e `presidente-ai`), com os códigos de recuperação guardados — as duas etapas confirmadas em 29/11/2026 (`docs/DIAGNOSTICO.md`)
- [x] **Dados do presidente do COMEP** (usados no primeiro acesso da produção, em 04/12/2026):
  - nome completo;
  - telefone (WhatsApp);
  - o e-mail com que ele vai entrar;
  - igreja e denominação;
  - título.

## Passo a passo do dia

### 1. Ligar o site oficial à produção

O Claude Code faz.

No repositório `IEADESPA/comep`, em **Settings → Secrets and variables → Actions → Variables**:

| Variável | Antes (teste) | Depois (produção) |
|---|---|---|
| `SUPABASE_URL` | endereço do `comep-teste` | `https://xwdnhdbpdpluotxjiawf.supabase.co` |
| `SUPABASE_PUBLISHABLE_KEY` | chave publishable do teste | chave publishable da produção |
| `AMBIENTE` | `teste` | *(apagar a variável, ou deixar vazia)* |

As variáveis `TESTE_*` não mudam: o endereço `/comep/teste/` continua no banco de teste.

Os avisos no celular da produção: `node scripts/ligar-avisos.mjs --remote=xwdnhdbpdpluotxjiawf --e-o-lancamento` (o script pede a palavra LANÇAMENTO digitada), publicar a função `enviar-avisos` na produção e pôr a chave pública que o script mostra na variável `VAPID_PUBLICA` (passo a passo em `docs/avisos-no-celular.md`). Nenhum segredo aparece na tela.

A rotina que apaga o documento da correção 30 dias depois da resposta (LGPD, rodada 35): publicar a função
(`npx supabase functions deploy apagar-anexos --remote=xwdnhdbpdpluotxjiawf`) e ligar a rotina diária com
`node scripts/ligar-apagar-anexos.mjs --remote=xwdnhdbpdpluotxjiawf --e-o-lancamento` (o script pede a palavra
LANÇAMENTO digitada). Ela roda às 03h30 de Parauapebas. Sem ela, o documento já não abre depois do dia (a regra do balde
bloqueia), mas o arquivo continua guardado: ligar no mesmo dia do lançamento.

A limpeza dos dados de quem retirou o consentimento (issue #97) vem **desligada** com a migração `20261228130000`. Para
ligar, no banco, depois do sim da coordenação e com a `apagar-anexos` publicada de novo e a rotina dela ligada:

1. `select interno.ensaiar_limpeza_dados();` só conta: quantas pessoas e quantos registros de cada tipo sairiam hoje, sem
   nomes, e quem espera, por motivo. Se `recusas_a_conferir` não for zero, alguém teve uma exclusão recusada e está seguro:
   `select * from interno.limpeza_recusas_a_conferir();` diz a ficha de cada um e o código da recusa (`pedido_id`). Se a lei não
   manda guardar, `select interno.soltar_limpeza('<código da ficha>', '<código da recusa>');`. Se manda, primeiro `segurar_limpeza`,
   com o motivo, e depois soltar a recusa: a guarda continua segurando. Se `voltas_a_conferir` não for zero, alguém deu um sinal
   de volta e não sai sozinho: `select * from interno.limpeza_voltas_a_conferir();` diz a ficha, o sinal e o dia.
   Quando a secretaria toca em "Confirmado com a pessoa" (Termo de uso de dados), ela sai dessa conta e continua sem sair.
2. `select interno.ligar_limpeza_dados(<o número "prontas" do ensaio>);` recusa se o número não for o de agora.

A rotina roda às 03h10 de Parauapebas, antes da `apagar-anexos`. O que sai não volta. Para parar na hora:
`select interno.desligar_limpeza_dados();` (a pessoa que a rodada já pegou ainda sai; as seguintes, não). Depois de cada rodada que apagou, guardar fora do banco o resultado de
`select interno.exclusoes_feitas();` (só códigos e horas). Se a lei manda guardar os dados de alguém, segurar antes:
`select interno.segurar_limpeza('<código da ficha>', '<motivo, sem dado pessoal>');`, que devolve o código da guarda. Depois de
apagado, segurar responde com erro: não há o que segurar. A cada exclusão recusada, e a cada recusa solta, guardar fora do banco também o resultado de `select * from interno.limpeza_recusas_a_conferir();`: o sino se perde junto com o banco. A cada guarda posta ou solta, guardar também fora do banco a lista das
abertas, que uma cópia antiga não terá: `select id, pessoa_id, motivo, criado_em from interno.limpeza_guardas where arquivado_em is null;`.

**Cada motivo é uma guarda.** A mesma pessoa pode ter várias abertas, e nada dela se apaga enquanto houver uma. Um motivo novo não
mexe no anterior. Quando um dos motivos acabar:

1. `select interno.soltar_limpeza('<código da ficha>');` não solta nada: responde com um aviso de erro que lista o que segura a
   pessoa, com o código e o motivo de cada guarda e de cada recusa.
2. `select interno.soltar_limpeza('<código da ficha>', '<código da guarda>');` solta só aquela. Só o código vale: com
   a palavra `'guarda'` ou `'recusa'` no lugar dele, nada sai, e o banco responde com a mesma lista.
3. Ler a resposta: `qual` é o motivo que saiu, e `abertas`, o que ainda segura, nas duas fichas de quem tem duas. Com
   `abertas` vazia, a pessoa pode sair na rodada seguinte. Soltou a errada? Segurar de novo antes das 03h10.

Enquanto estiver desligada, ninguém é avisado de quem já passou dos 30 dias: rodar o ensaio uma vez por mês.

**Depois de restaurar uma cópia do banco**, a limpeza volta desligada sozinha. Antes de reabrir o sistema:

1. Logo depois da carga, antes das 03h10, `select interno.desligar_limpeza_dados();`, para não depender só da trava, e conferir
   que `select interno.limpeza_ligada();` responde `false`.
2. Refazer as guardas e as recusas postas depois da cópia, que ela não tem, antes de apagar qualquer coisa. Para cada guarda que
   estava aberta e não está na cópia (a lista guardada fora do banco): `select interno.segurar_limpeza('<código da ficha>', '<motivo>');`.
   Para cada exclusão recusada depois da cópia (a lista de `interno.limpeza_recusas_a_conferir()` guardada fora do banco): responder o pedido de novo na ficha; se a cópia nem tem o pedido, segurar com o
   motivo "Exclusão recusada depois da cópia: conferir". Os códigos das guardas refeitas são novos. Conferir com
   `select id, pessoa_id, motivo from interno.limpeza_guardas where arquivado_em is null;`. Sem isto, a pessoa que a lei manda
   guardar sairia quando a limpeza fosse ligada.
3. `select interno.refazer_exclusoes('<a lista guardada>');` só conta e diz quem seria recusado, e por quê: quem voltou, quem
   não tem a retirada atendida nesta cópia, a hora no futuro. Conferido, `select interno.refazer_exclusoes('<a lista>', true);`
   apaga de novo quem já tinha saído. Não tem volta.
4. Registrar de novo as desistências e as voltas feitas depois da cópia: ela não as tem.
5. Só então o ensaio e o `ligar_limpeza_dados`, com o sim da coordenação.

Se um dos dois scripts falhar, a última linha da saída diz o passo e o resumo do erro, sem segredo nenhum: é ela que
se copia para pedir ajuda.

Depois, rodar de novo o fluxo **Verificar e publicar** (Actions → Run workflow, na `main`). Conferir que `https://ieadespa.github.io/comep/` abre **sem** a faixa amarela e que `/comep/teste/` continua **com** ela.

### 2. Primeiros acessos e o "dia um"

O sistema começa sem ninguém com perfil. É o "ovo e a galinha": quem dá os perfis é a presidência. Por isso os dois primeiros acessos são dados direto no banco, pelo Claude Code, sem dado nenhum além desses. Os seis passos abaixo vão nesta ordem (revisão do bloco 14, 27/11/2026).

> As migrações das fases 2 a 5.5 precisam estar aplicadas na produção antes deste passo (`npx supabase db push --remote=xwdnhdbpdpluotxjiawf`), depois de passarem pelas travas no teste. Entre elas, as três do bloco 14: `20261127113000` (a auditoria guarda mascarados o CPF e a filiação do pedido de correção), `20261127113100` (dar um perfil da diretoria ou do Conselho Fiscal arquiva os códigos de acesso pendentes da pessoa) e `20261127170000` (o motivo da recusa da correção do CPF e da filiação, mascarado na auditoria e fora do aviso; e o plano anual só com valor anual em vigor no exercício).

#### Passo 1. O presidente e o administrador técnico, pelo dono do banco

1. **Administrador técnico (IEADESPA):** cria o próprio login no site oficial, em "Quero me associar → criar acesso", e **não** envia pedido.
   *Decisão do presidente de 04/12/2026: não haverá este login. O primeiro acesso da produção, em 04/12/2026, foi só o
   do presidente (itens 2 e 3, sem o administrador técnico).*
2. **Presidente do COMEP:** faz o mesmo, com o e-mail dele.
3. **Claude Code**, no banco de produção, com os dados informados:
   - cadastra a igreja do presidente;
   - torna o presidente associado ("associado anterior ao sistema"), com título e igreja, e dá a ele o perfil **Presidência**;
   - dá ao administrador técnico o perfil **Administrador técnico**.
4. **Presidente:** entra e confere o menu completo.

O perfil **Administrador técnico** só se dá assim, pelo dono do banco. A presidência **não** o dá pela tela "Perfis de acesso" (S9-06).

#### Passo 2. A cobrança começa em janeiro de 2027 (antes de abrir o Financeiro)

Decisão de 26/11/2026: a cobrança começa em janeiro de 2027, sem atrasados. Os valores da contribuição vieram valendo desde 01/04/2026. Sem este passo, o botão "Gerar cobranças do exercício" cobra dezembro de 2026 de quem entrar na reunião (com vencimento em 10/12) e, de quem tiver data de admissão antiga ou não tiver data, desde abril. Não há como desfazer em lote.

O **Claude Code** faz, no banco de produção, na mesma sessão do item 3 do passo 1, antes de o presidente entrar (a presidência e a tesouraria são as que geram cobranças): arquiva os 9 valores que valem desde 01/04/2026 e lança os mesmos valendo desde 01/01/2027. O bloco confere a contagem e, se não achar exatamente os 9, não muda nada.

<!-- teste: cobranca-em-janeiro (testes/banco/lancamento_cobranca_janeiro.test.ts roda este bloco) -->
```sql
do $$
declare
  v_n integer;
begin
  with antigos as (
    update public.valores_contribuicao
    set arquivado_em = now()
    where arquivado_em is null and vigente_desde = date '2026-04-01'
    returning categoria, tipo, valor, aprovado_em_assembleia, ata, observacao
  )
  insert into public.valores_contribuicao (categoria, tipo, valor, vigente_desde, aprovado_em_assembleia, ata, observacao)
  select categoria, tipo, valor, date '2027-01-01', aprovado_em_assembleia, ata,
         concat_ws(' — ', observacao, 'a cobrança começa em janeiro de 2027 (decisão de 26/11/2026)')
  from antigos;
  get diagnostics v_n = row_count;
  if v_n <> 9 then
    raise exception 'Esperava 9 valores valendo desde 01/04/2026 e achei %. Nada foi mudado. Se achou 0, o passo provavelmente já foi feito: confira se os valores valem desde 01/01/2027.', v_n;
  end if;
end $$;
```

Depois disso:

- O botão "Gerar cobranças do exercício" (Financeiro › Contribuições, exercício 2026/2027) só gera janeiro, fevereiro e março de 2027. Ele pode ser apertado de novo quando a carga dos associados terminar: gerar de novo não repete nada.
- Até 31/12/2026, a tela Financeiro › Valores mostra "não definido" em cada valor. É o esperado: os valores estão no histórico, "desde 01/01/2027". Ninguém lança outro valor.
- **De janeiro a março de 2027, só o plano mensal** (decisão de 27/11/2026): o sistema não aceita o anual enquanto o exercício não tiver valor anual em vigor. O anual começa no exercício de abril de 2027.
- A confirmação no botão (quantas cobranças e desde que mês) vem com a tela `fin-lancamento` da rodada 38.

> **Este passo ficou para trás (07/12 e 08/12/2026).** A cobrança passou a começar em 01/04/2027 (decisão do presidente
> de 07/12/2026: os valores de 01/01/2027 foram arquivados e os mesmos valem desde 01/04/2027) e, com a Onda 1, **espera a
> AGO**: nada é gerado até a tesouraria ou a presidência liberarem depois dela, nem pelo botão (hoje
> "Gerar agora", em Contribuições › Cobranças do ano). A regra em vigor está no `PROJETO.md` (as cobranças se geram
> sozinhas).

#### Passo 3. Primeiro o acesso, depois o perfil

O perfil só vai para quem já entra no sistema: a tela "Perfis de acesso" só acha os associados ativos que já têm login, e o banco recusa os outros (`dar_perfil`, desde a `20261127160000`; a gravação direta na tabela fechou na `20261128150000`). Para cada pessoa da diretoria e do Conselho Fiscal, nesta ordem:

1. **O acesso.** Se a pessoa ainda não entra no sistema, a presidência gera o código de primeiro acesso na ficha do ministro (**Ministros e inscrições › Ministros**, o ministro, aba **Acesso**: "Gerar código de primeiro acesso"), que vai pelo WhatsApp. A pessoa entra com o código e cria a senha. Quem fez o pedido pelo "Quero me associar" e foi aprovado (a carga inicial, abaixo) já entra: pula este item.
2. **O perfil.** Só depois de a pessoa entrar, a presidência dá os perfis dela à mão, em "Perfis de acesso", com o motivo. A tela de Perfis não gera código.

- Ao dar o perfil, o sistema arquiva os códigos de acesso que a pessoa ainda tinha pendentes (S9-02). Por isso o código do item 1 precisa ser usado **antes** do perfil: dado o perfil, o código que ninguém usou deixa de valer, e a presidência gera outro.
- Dê **todos** os perfis da pessoa de uma vez: um segundo perfil, ou um mandato, arquiva de novo os códigos pendentes.
- Depois do perfil, o código novo de quem tem perfil da diretoria ou do Conselho Fiscal (uma senha esquecida, por exemplo), só a presidência gera.
- Os códigos de primeiro acesso dos outros associados, a secretaria gera depois que eles estiverem cadastrados.

#### Passo 4. Sem o registro da diretoria com a ata

Sai o passo "registrar a diretoria em exercício em **Diretoria**, com a ata" (decisão de 26/11/2026). No lançamento não há ata: os perfis vão à mão (passo 3), e a Diretoria fica "Em breve". Por isso nenhum perfil vem do cargo por enquanto.

#### Passo 5. O CPF e a filiação no pedido de correção

Com as migrações `20261127113000` (S9-03) e `20261127170000`, a auditoria guarda mascarados o CPF e os nomes da mãe e do pai do pedido de correção ("Meu perfil › Corrigir um dado"), também no motivo da recusa, e o aviso da recusa desses dados vai sem o motivo (quem pediu lê o motivo em "Meu perfil › Correções"). Elas precisam estar na produção **antes do primeiro login**, porque o que entra na auditoria não sai. O Claude Code confere, só lendo, antes do passo 1: `select count(*) from supabase_migrations.schema_migrations where version in ('20261127113000', '20261127113100', '20261127170000')` dá `3`.

#### Passo 6. O Conselho Fiscal só depois do saldo inicial

O Conselho Fiscal só aperta "Aprovar os meses sem movimento" depois de a tesouraria acertar o saldo inicial das contas (S4-01). A tesouraria acerta o saldo inicial de cada conta **antes do primeiro lançamento dela**: desde a migração `20261129200000`, o saldo inicial não muda depois do primeiro lançamento da conta nem dentro de um mês que o Conselho Fiscal já aprovou (a correção, depois disso, é um lançamento no Caixa). O lançamento cancelado ou recusado não conta como o primeiro (migração `20261129210000`).

A partir daí, tudo é feito pelo sistema:

- cadastrar as igrejas e os associados atuais;
- **a carga inicial** (decisão do presidente de 26/11/2026; `PROJETO.md`, seção 4.1): na reunião de 03/12, os ministros fazem o pedido pelo "Quero me associar" e a secretaria aprova cada um com "Aprovar como associado" (associado anterior ao sistema, sem a AGO), até a data de **Configurações › Carga inicial dos associados** (padrão 10/12/2026; *desde 07/12/2026, até a AGO de 28/04/2027, pelo regime especial do `docs/PROJETO.md`; e a reunião passou para 14/12/2026*). Antes da reunião:
  - conferir essa data;
  - cadastrar as igrejas dos ministros esperados que já se conhece. O ministro cuja igreja ainda não está no sistema não fica de fora: é aprovado e fica "em regularização" até a AGO de 28/04/2027, e a secretaria liga a igreja ao cadastro dele quando ela for cadastrada e ativada. A aprovação espera só o documento do título; a foto do rosto pode vir depois;
  - o serviço de login limita os cadastros por endereço de internet: com dezenas de pessoas no mesmo Wi-Fi, pedir que usem os dados do celular ou subir o limite no painel do Supabase para o dia;
- preencher os dados do site em **Configurações**.

### 3. Conferência rápida em produção

Faz parte da trava 4.

- [ ] Site oficial sem faixa amarela; "Fale com o COMEP" com "—" ou com os dados já preenchidos — conferência não registrada (o site oficial sai sem a faixa desde 30/11/2026, quando a variável `AMBIENTE` foi apagada: passo 1)
- [ ] Presidente entra e vê o menu completo — não registrada (o primeiro acesso dele foi em 04/12/2026)
- [ ] Presidente cadastra uma igreja **real** e um associado **real**, e gera um código — não registrada
- [ ] O associado faz o primeiro acesso e vê "Meu perfil" — não registrada
- [ ] O próximo backup (domingo, ou rodado na hora) traz os dados de produção e abre com a chave — não registrada (o teste de restauração está no plano de manutenção do `docs/PROJETO.md`)
- [x] O banco de produção **não** está marcado como de teste: `select de_teste from interno.ambiente` dá `false` (Claude Code, só leitura; a marca existe só no comep-teste) — 30/11/2026 (Situação, "Migrações da produção")

**Depois de cada `db push`, também nas versões seguintes:** nenhuma função do banco sem o fuso de Parauapebas, e nenhum lugar fora delas com o dia da sessão (a regra está no `README.md`). Os dois números têm de ser 0:

```sql
select
  (select count(*) from pg_proc p
    where p.pronamespace in ('public'::regnamespace, 'interno'::regnamespace) and p.prokind in ('f', 'p')
      and not coalesce(p.proconfig @> array['TimeZone=America/Belem'], false)
      and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')) as funcoes,
  (select count(*) from (
      select concat(pg_get_expr(polqual, polrelid), pg_get_expr(polwithcheck, polrelid)) from pg_policy
      union all select pg_get_viewdef(oid) from pg_class where relkind in ('v', 'm') and relnamespace in ('public'::regnamespace, 'interno'::regnamespace)
      union all select pg_get_expr(d.adbin, d.adrelid) from pg_attrdef d join pg_class c on c.oid = d.adrelid
        where c.relnamespace in ('public'::regnamespace, 'interno'::regnamespace)
      union all select pg_get_triggerdef(oid) from pg_trigger where not tgisinternal
      union all select pg_get_function_arguments(oid) from pg_proc
        where pronargdefaults > 0 and pronamespace in ('public'::regnamespace, 'interno'::regnamespace)
    ) x (texto) where texto ~ 'CURRENT_DATE|LOCALTIME') as lugares;
```

### 4. Marcar a versão

O Claude Code faz: cria a marca `v1.0.0` no GitHub (issue #92) e registra o aceite e a data em `docs/revisoes/fase-1.md`.

*Não feito: a marca `v1.0.0` não foi criada (em 21/12/2026, o GitHub só tem a `v1.0-teste`); o `CHANGELOG.md` registra
que ela falta.*

## Se algo der errado

- **Voltar o site para o teste:** devolver as três variáveis do passo 1 aos valores de antes e publicar de novo. O banco de produção não precisa mudar nada, porque as migrações só acrescentam.
- **Um associado não consegue entrar:** a secretaria gera um código de nova senha. Se for alguém da diretoria, o código é gerado pela presidência.

## Situação

| Item | Situação |
|---|---|
| Estrutura do banco de produção | ✅ 12/11/2026: as 9 migrações aplicadas numa produção vazia, sem erro |
| Migrações da produção | ✅ 30/11/2026: o `db push` aplicou as 92 que faltavam (101 no total, até `20261129200000_financeiro_achados_revisao.sql`), sem erro. As conferências bateram: `interno.ambiente.de_teste` = falso, fuso `America/Belem`, os 9 valores de contribuição e nenhum login. A `20261129210000` (o #69) vai depois, com um `db push` próprio |
| Login da produção (`docs/configuracao-login.md`) | ✅ 12/11/2026: sem confirmação por e-mail, senha de 8 caracteres com letras e números, endereço do site. 30/11/2026: limite de cadastros e entradas subiu de 30 para 200 a cada 5 minutos, até o fim da carga inicial (10/12) |
| Conferência da produção | ✅ 12/11/2026: mesmas regras do teste. O visitante recebe "sem permissão" em tudo, exceto os dados do site. 0 logins, 0 cadastros. Títulos e valores carregados. Pasta de arquivos privada |
| Backup da produção | ✅ Entra no backup semanal (banco + arquivos) |
| Avisos no celular e limpeza dos documentos | ✅ 30/11/2026: `enviar-avisos` e `apagar-anexos` publicadas; os avisos ligados (a rotina a cada 5 minutos). A rotina diária da `apagar-anexos` é ligada à parte |
| Site oficial | ✅ 30/11/2026: lançado, ligado à **produção** (as variáveis do GitHub trocadas no dia) |
