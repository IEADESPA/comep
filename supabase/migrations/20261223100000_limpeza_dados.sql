-- A limpeza dos dados de quem saiu (issue #97; decisão da coordenação de 22/12/2026, no lugar da parada de 07/12/2026).
--
-- 30 dias depois da retirada do consentimento atendida, uma rotina diária tira os dados da pessoa. É a exceção à regra "nada se
-- apaga": as LINHAS ficam (as atas, as contas e o histórico continuam inteiros) e os VALORES saem. Só somem de verdade os
-- arquivos (pela função apagar-anexos) e as chaves do login.
--
-- NASCE DESLIGADA. Para ligar, o dono do banco roda, nesta ordem:
--   select interno.ensaiar_limpeza_dados();                 -- só conta; nada é apagado e nenhum nome aparece
--   select interno.ligar_limpeza_dados(<o "prontas" do ensaio>);
-- Para desligar na hora: select interno.desligar_limpeza_dados();
--
-- O que sai está numa lista só, interno.limpeza_o_que_sai(), que o ensaio, a rotina e a conferência do fim leem. O que fica, e
-- por quê, está em testes/banco/limpeza_catalogo.ts: uma coluna nova derruba o teste até entrar numa das duas.

-- ---------------------------------------------------------------------
-- 1. O interruptor e o registro
-- ---------------------------------------------------------------------
create table interno.limpeza_config (
  id            boolean primary key default true check (id),
  ligada        boolean not null default false,
  por_rodada    integer not null default 5 check (por_rodada between 1 and 20),
  ligada_em     timestamptz,
  criado_por    uuid default auth.uid(),
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
comment on table interno.limpeza_config is
  'O interruptor da limpeza dos dados de quem saiu (#97) e quantas pessoas saem por rodada. Nasce desligada.';
insert into interno.limpeza_config default values;
select interno.aplicar_padroes('interno.limpeza_config');
alter table interno.limpeza_config enable row level security;
revoke all on interno.limpeza_config from public, anon, authenticated;

create table interno.limpezas_dados (
  id            uuid primary key default gen_random_uuid(),
  pessoa_id     uuid not null references public.pessoas (id),
  pedido_id     uuid references public.pedidos_titular (id),
  o_que         jsonb not null,
  criado_por    uuid default auth.uid(),
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
comment on table interno.limpezas_dados is
  'O que a limpeza (#97) apagou: de quem (só o código), de qual pedido, quando e quantos registros de cada tipo. Nunca o dado.';
create index limpezas_dados_pessoa on interno.limpezas_dados (pessoa_id);
create index limpezas_dados_pedido on interno.limpezas_dados (pedido_id);
select interno.aplicar_padroes('interno.limpezas_dados');
alter table interno.limpezas_dados enable row level security;
revoke all on interno.limpezas_dados from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. A lista do que sai
-- ---------------------------------------------------------------------
-- da_pessoa: a condição que acha as linhas da pessoa ($1). troca: o que fica no lugar onde o banco exige um valor (null: fica vazio).
create function interno.limpeza_o_que_sai()
returns table (tabela text, da_pessoa text, coluna text, dado text, troca text)
language sql
immutable
set search_path = ''
as $$
  select v.tabela, v.da_pessoa, v.coluna, v.dado,
         case v.troca when 'texto' then 'Apagado a pedido (LGPD).' when '' then null else v.troca end
  from (values
    ('public.pessoas',                 'id = $1',             'telefone',            'telefone',                 ''),
    ('public.pessoas',                 'id = $1',             'email',               'email',                    ''),
    ('public.pessoas',                 'id = $1',             'cpf',                 'cpf',                      ''),
    ('public.pessoas',                 'id = $1',             'nome_pai',            'filiacao',                 ''),
    ('public.pessoas',                 'id = $1',             'nome_mae',            'filiacao',                 ''),
    ('public.pessoas',                 'id = $1',             'foto_caminho',        'foto',                     ''),
    ('public.pedidos_associacao',      'pessoa_id = $1',      'foto_caminho',        'foto',                     ''),
    ('public.pedidos_associacao',      'pessoa_id = $1',      'comprovante_caminho', 'comprovante_do_titulo',    ''),
    ('public.pedidos_associacao',      'pessoa_id = $1',      'observacoes',         'texto_escrito_pela_pessoa', ''),
    ('public.credenciais',             'pessoa_id = $1',      'foto_publica',        'foto_da_credencial',       ''),
    ('public.pedidos_correcao',        'pessoa_id = $1',      'texto',               'pedido_de_correcao',       'texto'),
    ('public.pedidos_correcao',        'pessoa_id = $1',      'valor_atual',         'pedido_de_correcao',       ''),
    ('public.pedidos_correcao',        'pessoa_id = $1',      'valor_pedido',        'pedido_de_correcao',       'texto'),
    ('public.pedidos_correcao',        'pessoa_id = $1',      'resposta',            'pedido_de_correcao',       'texto'),
    ('public.evento_inscricoes',       'pessoa_id = $1',      'telefone',            'inscricao_em_evento',      ''),
    ('public.evento_inscricoes',       'pessoa_id = $1',      'origem',              'inscricao_em_evento',      ''),
    ('public.justificativas_falta',    'pessoa_id = $1',      'texto',               'texto_escrito_pela_pessoa', 'texto'),
    ('public.pedidos_troca_igreja',    'pessoa_id = $1',      'observacao',          'texto_escrito_pela_pessoa', ''),
    ('public.pedidos_titular',         'pessoa_id = $1',      'texto',               'texto_escrito_pela_pessoa', 'texto'),
    ('public.inscricoes_push',         'pessoa_id = $1',      'endpoint',            'aviso_no_celular',         'https://apagado.invalid/'),
    ('public.inscricoes_push',         'pessoa_id = $1',      'p256dh',              'aviso_no_celular',         'texto'),
    ('public.inscricoes_push',         'pessoa_id = $1',      'auth',                'aviso_no_celular',         'texto'),
    ('public.inscricoes_push',         'pessoa_id = $1',      'aparelho',            'aviso_no_celular',         ''),
    ('public.notificacoes',            'pessoa_id = $1',      'titulo',              'aviso_do_sino',            'texto'),
    ('public.notificacoes',            'pessoa_id = $1',      'texto',               'aviso_do_sino',            'texto')
  ) as v (tabela, da_pessoa, coluna, dado, troca);
$$;
comment on function interno.limpeza_o_que_sai() is
  'A lista única do que a limpeza (#97) apaga: a tabela, como achar as linhas da pessoa, a coluna, o tipo de dado e o que fica no '
  'lugar. O login e os arquivos têm funções próprias. O que fica no sistema está em testes/banco/limpeza_catalogo.ts.';

-- O telefone da inscrição pode ficar vazio, depois da limpeza (quem se inscreve continua obrigado: interno.inscrever_no_evento)
alter table public.evento_inscricoes alter column telefone drop not null;

-- Quantos registros de cada tipo ainda têm dado da pessoa ({} = nada)
create function interno.limpeza_dados_de(p_pessoa uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_item   record;
  v_n      integer;
  v_tudo   jsonb := '{}';
begin
  for v_item in
    select s.tabela, s.da_pessoa, s.dado,
           string_agg(format('(%1$I is not null and %1$I is distinct from %2$L)', s.coluna, s.troca), ' or ') as com_dado
    from interno.limpeza_o_que_sai() s
    group by s.tabela, s.da_pessoa, s.dado
    order by s.dado
  loop
    execute format('select count(*) from %s where %s and (%s)', v_item.tabela, v_item.da_pessoa, v_item.com_dado) into v_n using p_pessoa;
    if v_n > 0 then
      v_tudo := v_tudo || jsonb_build_object(v_item.dado, coalesce((v_tudo ->> v_item.dado)::integer, 0) + v_n);
    end if;
  end loop;
  if exists (
    select 1 from public.pessoas p join auth.users u on u.id = p.usuario_id where p.id = p_pessoa and u.deleted_at is null
  ) then
    v_tudo := v_tudo || '{"login": 1}';
  end if;
  return v_tudo;
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Quem não pode ser apagado
-- ---------------------------------------------------------------------
create function interno.limpeza_impedimentos(p_pessoa uuid, p_agora timestamptz default now())
returns text[]
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_retirada public.pedidos_titular;
  v_desde    timestamptz;
  v_hoje     date := interno.hoje_comep(p_agora);
  v_lista    text[] := '{}';
begin
  -- vale o ÚLTIMO pedido de retirada
  select * into v_retirada from public.pedidos_titular t
  where t.pessoa_id = p_pessoa and t.tipo = 'retirada' and t.arquivado_em is null
  order by t.criado_em desc, t.id desc limit 1;

  if v_retirada.situacao = 'desistiu' then
    v_lista := v_lista || 'desistiu'::text;
  elsif v_retirada.situacao is distinct from 'atendido' then
    v_lista := v_lista || 'sem_retirada'::text;
  else
    -- Os 30 dias contam da resposta; de quem nunca foi associado (só tem o pedido de associação), do dia em que pediu, porque não há
    -- desligamento a decidir (coordenação, 22/12/2026)
    v_desde := case when exists (select 1 from public.associados a where a.pessoa_id = p_pessoa)
                    then v_retirada.respondido_em else v_retirada.criado_em end;
    if exists (
      select 1 from public.pedidos_titular t
      where t.pessoa_id = p_pessoa and t.arquivado_em is null and t.situacao in ('desistiu', 'recusado') and t.respondido_em > v_desde
    ) then
      v_lista := v_lista || 'desistiu'::text;
    end if;
    if interno.hoje_comep(v_desde) + 30 > v_hoje then
      v_lista := v_lista || 'prazo'::text;
    end if;
    -- Voltou: o que aconteceu DEPOIS desse dia, e não só a situação de hoje. Quem voltou e saiu outra vez, por outro motivo, não
    -- pediu para apagar os dados dessa volta. (O desligamento da própria retirada tem a mesma hora da resposta: por isso o ">".)
    if exists (select 1 from public.associados a where a.pessoa_id = p_pessoa and a.criado_em > v_desde)
       or exists (
         select 1 from public.auditoria x
         where x.tabela = 'associados'
           and coalesce(x.dados_depois ->> 'pessoa_id', x.dados_antes ->> 'pessoa_id') = p_pessoa::text
           and x.dados_depois ->> 'situacao' = 'ativo'
           and x.ocorrido_em > v_desde)
       or exists (select 1 from public.perfis_acesso f where f.pessoa_id = p_pessoa and f.criado_em > v_desde)
       or exists (select 1 from public.mandatos m where m.pessoa_id = p_pessoa and m.criado_em > v_desde)
       or exists (select 1 from public.termo_aceites t where t.pessoa_id = p_pessoa and t.aceito_em > v_desde)
       or exists (
         select 1 from public.pedidos_associacao p
         where p.pessoa_id = p_pessoa
           and (p.criado_em > v_desde
                or p.enviado_em > v_desde
                or (p.situacao = 'aprovado' and p.decisao_em > v_desde))) then
      v_lista := v_lista || 'voltou'::text;
    end if;
  end if;

  if exists (select 1 from public.associados a where a.pessoa_id = p_pessoa and a.arquivado_em is null and a.situacao = 'ativo') then
    v_lista := v_lista || 'associado_ativo'::text;
  end if;
  if exists (select 1 from public.perfis_acesso f where f.pessoa_id = p_pessoa and f.arquivado_em is null) then
    v_lista := v_lista || 'perfil'::text;
  end if;
  -- em vigor ou que ainda vai começar
  if exists (select 1 from public.mandatos m where m.pessoa_id = p_pessoa and m.arquivado_em is null and interno.fim_efetivo(m) >= v_hoje) then
    v_lista := v_lista || 'mandato'::text;
  end if;
  if exists (select 1 from public.pedidos_titular t where t.pessoa_id = p_pessoa and t.arquivado_em is null and t.situacao = 'pendente')
     or exists (
       select 1 from public.pedidos_associacao p
       where p.pessoa_id = p_pessoa and p.arquivado_em is null and p.situacao in ('enviado', 'pendencia', 'aguardando_assembleia'))
     or exists (select 1 from public.pedidos_correcao c where c.pessoa_id = p_pessoa and c.arquivado_em is null and c.situacao = 'pendente')
     or exists (select 1 from public.pedidos_troca_igreja t where t.pessoa_id = p_pessoa and t.arquivado_em is null and t.situacao = 'pendente') then
    v_lista := v_lista || 'pedido_pendente'::text;
  end if;
  if exists (select 1 from public.cobrancas c where c.pessoa_id = p_pessoa and c.arquivado_em is null and c.situacao = 'aberta')
     or exists (select 1 from public.informes_pagamento i where i.pessoa_id = p_pessoa and i.arquivado_em is null and i.situacao = 'pendente')
     or exists (
       select 1 from public.emprestimos e
       where e.solicitante_id = p_pessoa and e.arquivado_em is null and e.situacao in ('solicitado', 'aprovado', 'retirado')) then
    v_lista := v_lista || 'divida'::text;
  end if;
  return v_lista;
end;
$$;
comment on function interno.limpeza_impedimentos(uuid, timestamptz) is
  'Por que os dados desta pessoa ainda não podem ser apagados (#97). Vazio = podem. Os códigos: sem_retirada, desistiu, prazo, '
  'voltou, associado_ativo, perfil, mandato, pedido_pendente e divida.';

-- Quem já teve uma retirada atendida e ainda tem dado: a fila do ensaio e da rotina
create function interno.limpeza_fila(p_agora timestamptz)
returns table (pessoa_id uuid, impedimentos text[], dados jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  select r.pessoa_id, interno.limpeza_impedimentos(r.pessoa_id, p_agora), d.dados
  from (
    select t.pessoa_id, max(t.respondido_em) as respondido_em
    from public.pedidos_titular t
    where t.tipo = 'retirada' and t.situacao = 'atendido' and t.arquivado_em is null
    group by t.pessoa_id
  ) r
  cross join lateral (select interno.limpeza_dados_de(r.pessoa_id) as dados) d
  where d.dados <> '{}'
  order by r.respondido_em, r.pessoa_id;
$$;

-- ---------------------------------------------------------------------
-- 4. Os gatilhos que a limpeza encontra
-- ---------------------------------------------------------------------
-- comep.limpeza_de: o código da pessoa que está sendo limpa, só dentro da transação (quem usa o aplicativo não consegue pôr).

-- O histórico registra a gravação da limpeza com "(protegido)" no lugar de cada valor que saiu
create function interno.mascarar_limpeza_na_auditoria()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.dados_antes := (
    select jsonb_object_agg(
      c.nome,
      case when c.valor = 'null' or c.valor is not distinct from new.dados_depois -> c.nome
                or c.nome in ('atualizado_em', 'arquivado_em', 'motivo_arquivo', 'apagar_em')
           then c.valor else '"(protegido)"' end)
    from jsonb_each(new.dados_antes) as c (nome, valor));
  return new;
end;
$$;
create trigger mascarar_limpeza_na_auditoria
  before insert on public.auditoria
  for each row
  when (coalesce(current_setting('comep.limpeza_de', true), '') <> '')
  execute function interno.mascarar_limpeza_na_auditoria();

-- As três travas de tela que não deixariam: o e-mail de quem tem login, o pedido de associação encerrado e o de troca decidido.
-- As funções continuam as mesmas; o gatilho só não dispara na linha da pessoa que está sendo limpa.
drop trigger proteger_email_pessoa on public.pessoas;
create trigger proteger_email_pessoa
  before update of email on public.pessoas
  for each row
  when (current_setting('comep.limpeza_de', true) is distinct from new.id::text)
  execute function interno.proteger_email_pessoa();

drop trigger regras_pedido on public.pedidos_associacao;
create trigger regras_pedido
  before insert or update on public.pedidos_associacao
  for each row
  when (current_setting('comep.limpeza_de', true) is distinct from new.pessoa_id::text)
  execute function interno.regras_pedido();

drop trigger regras_troca_igreja on public.pedidos_troca_igreja;
create trigger regras_troca_igreja
  before insert or update on public.pedidos_troca_igreja
  for each row
  when (current_setting('comep.limpeza_de', true) is distinct from new.pessoa_id::text)
  execute function interno.regras_troca_igreja();

-- ---------------------------------------------------------------------
-- 5. Apagar os dados de uma pessoa: tudo ou nada
-- ---------------------------------------------------------------------
create function interno.apagar_dados_da_pessoa(p_pessoa uuid, p_agora timestamptz default now(), p_sem_conferir text[] default '{}')
returns jsonb
language plpgsql
security definer
set search_path = ''
set lock_timeout = '5s'
as $$
declare
  v_usuario uuid;
  v_impede  text[];
  v_dados   jsonb;
  v_sobrou  jsonb;
  v_tabela  text;
  v_item    record;
begin
  -- 1º trava a pessoa (nenhuma linha nova pode ser ligada a ela) e as linhas que decidem se pode apagar; 2º confere, já com tudo
  -- parado; 3º apaga. Quem estiver mexendo nela agora faz a rotina desistir em 5 segundos, e amanhã ela tenta de novo.
  select p.usuario_id into v_usuario from public.pessoas p where p.id = p_pessoa for update;
  if not found then
    raise exception 'Pessoa não encontrada.' using errcode = 'P0001';
  end if;
  foreach v_tabela in array array['associados', 'perfis_acesso', 'mandatos', 'pedidos_titular', 'pedidos_associacao', 'pedidos_correcao',
                                  'pedidos_troca_igreja', 'cobrancas', 'informes_pagamento'] loop
    execute format('select 1 from public.%I where pessoa_id = $1 for update', v_tabela) using p_pessoa;
  end loop;
  perform 1 from public.emprestimos e where e.solicitante_id = p_pessoa for update;

  v_impede := array(select i from unnest(interno.limpeza_impedimentos(p_pessoa, p_agora)) i where i <> all (p_sem_conferir));
  if v_impede <> '{}' then
    raise exception 'Os dados desta pessoa não podem ser apagados: %.', array_to_string(v_impede, ', ') using errcode = 'P0001';
  end if;

  v_dados := interno.limpeza_dados_de(p_pessoa);
  if v_dados = '{}' then
    return v_dados; -- já não há o que apagar
  end if;

  perform set_config('comep.limpeza_de', p_pessoa::text, true);

  -- cada linha é gravada uma vez só, com todas as colunas dela: o histórico nunca vê uma metade ainda com o dado
  for v_item in
    select s.tabela, s.da_pessoa,
           string_agg(format('%1$I = case when %1$I is not null then %2$L end', s.coluna, s.troca), ', ') as trocas,
           string_agg(format('(%1$I is not null and %1$I is distinct from %2$L)', s.coluna, s.troca), ' or ') as com_dado
    from interno.limpeza_o_que_sai() s
    group by s.tabela, s.da_pessoa
  loop
    execute format('update %s set %s where %s and (%s)', v_item.tabela,
      v_item.trocas || case when v_item.tabela = 'public.inscricoes_push'
        then ', arquivado_em = coalesce(arquivado_em, now()), motivo_arquivo = coalesce(motivo_arquivo, ''saiu'')' else '' end,
      v_item.da_pessoa, v_item.com_dado) using p_pessoa;
  end loop;

  -- o documento mandado com a correção sai na próxima rodada da apagar-anexos
  update public.pedidos_correcao_anexos x
  set apagar_em = least(x.apagar_em, now())
  where x.balde = 'correcoes' and x.apagado_em is null
    and x.pedido_id in (select c.id from public.pedidos_correcao c where c.pessoa_id = p_pessoa);
  update public.codigos_acesso k set arquivado_em = now()
  where k.pessoa_id = p_pessoa and k.usado_em is null and k.arquivado_em is null;

  -- O login: a linha fica vazia e bloqueada para sempre. Sem ela, o histórico perderia o nome de quem mexeu em quê.
  update auth.users u
  set email = null, phone = null, encrypted_password = '', raw_user_meta_data = '{}', raw_app_meta_data = '{}', last_sign_in_at = null,
      email_change = '', phone_change = '', confirmation_token = '', recovery_token = '', email_change_token_new = '',
      email_change_token_current = '', phone_change_token = '', reauthentication_token = '',
      banned_until = now() + interval '100 years', deleted_at = now(), updated_at = now()
  where u.id = v_usuario and u.deleted_at is null;
  delete from auth.refresh_tokens t where t.user_id = v_usuario::text;
  foreach v_tabela in array array['sessions', 'identities', 'mfa_factors', 'one_time_tokens'] loop
    execute format('delete from auth.%I where user_id = $1', v_tabela) using v_usuario;
  end loop;

  v_sobrou := interno.limpeza_dados_de(p_pessoa);
  if v_sobrou <> '{}' then
    raise exception 'A limpeza não apagou tudo: sobrou %.', v_sobrou using errcode = 'P0001';
  end if;

  insert into interno.limpezas_dados (pessoa_id, pedido_id, o_que)
  values (
    p_pessoa,
    (select t.id from public.pedidos_titular t
     where t.pessoa_id = p_pessoa and t.tipo = 'retirada' and t.situacao = 'atendido' and t.arquivado_em is null
     order by t.criado_em desc, t.id desc limit 1),
    v_dados);
  -- as conferências que o banco guarda para o fim da transação rodam já: se uma falhar, só esta pessoa volta atrás
  set constraints all immediate;
  perform set_config('comep.limpeza_de', '', true);
  return v_dados;
end;
$$;
comment on function interno.apagar_dados_da_pessoa(uuid, timestamptz, text[]) is
  'Apaga os dados de uma pessoa que retirou o consentimento (#97), tudo ou nada. Confere de novo os impedimentos com a pessoa '
  'travada. Não tem volta. p_sem_conferir é só para interno.refazer_exclusoes, depois de restaurar uma cópia.';

-- ---------------------------------------------------------------------
-- 6. Os arquivos (quem apaga é a função apagar-anexos, com a chave do servidor)
-- ---------------------------------------------------------------------
-- A foto e o comprovante do título, e a pasta pública da credencial. O pagamento-* é da contabilidade e não entra.
create function interno.limpeza_arquivos_de(p_pessoa uuid)
returns table (balde text, caminho text, criado_em timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select o.bucket_id, o.name, o.created_at from storage.objects o
  where o.bucket_id = 'documentos' and o.name ~ ('^pessoas/' || p_pessoa || '/(foto|comprovante)-[^/]+$')
  union all
  select o.bucket_id, o.name, o.created_at
  from public.credenciais c join storage.objects o on o.bucket_id = 'credenciais' and o.name like c.codigo || '/%'
  where c.pessoa_id = p_pessoa;
$$;

create function interno.arquivos_da_limpeza(p_limite integer)
returns table (balde text, caminho text)
language sql
stable
security definer
set search_path = ''
as $$
  select a.balde, a.caminho
  from (select l.pessoa_id, max(l.criado_em) as limpa_em from interno.limpezas_dados l group by l.pessoa_id) l
  cross join lateral interno.limpeza_arquivos_de(l.pessoa_id) a
  where (select c.ligada from interno.limpeza_config c) and a.criado_em <= l.limpa_em
  order by l.limpa_em, a.caminho
  limit greatest(least(coalesce(p_limite, 100), 1000), 1);
$$;
comment on function interno.arquivos_da_limpeza(integer) is
  'Os arquivos de quem teve os dados apagados (#97) que ainda estão no Storage. Só a função apagar-anexos lê. Vazia com a limpeza desligada.';

create function public.arquivos_da_limpeza(p_limite integer)
returns table (balde text, caminho text)
language sql
stable
set search_path = ''
as $$
  select * from interno.arquivos_da_limpeza(p_limite);
$$;

-- ---------------------------------------------------------------------
-- 7. A rotina de todo dia
-- ---------------------------------------------------------------------
create function interno.rodar_limpeza_dados(p_agora timestamptz default now())
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_config   interno.limpeza_config;
  v_pessoa   uuid;
  v_apagadas integer := 0;
  v_falhas   integer := 0;
  v_presas   integer;
  v_parados  integer;
  v_quem     uuid[];
  v_dia      text := to_char(interno.hoje_comep(p_agora), 'YYYY-MM-DD');
begin
  select * into v_config from interno.limpeza_config;
  if v_config.ligada is not true then
    return jsonb_build_object('ligada', false);
  end if;
  -- duas rodadas ao mesmo tempo passariam do limite
  if not pg_try_advisory_xact_lock(hashtext('comep:limpeza-dados')) then
    raise exception 'A limpeza dos dados já está rodando.' using errcode = 'P0001';
  end if;

  for v_pessoa in select f.pessoa_id from interno.limpeza_fila(p_agora) f where f.impedimentos = '{}' loop
    exit when v_apagadas >= v_config.por_rodada;
    begin
      perform interno.apagar_dados_da_pessoa(v_pessoa, p_agora);
      v_apagadas := v_apagadas + 1;
    exception when others then
      -- só o código do erro: a mensagem pode trazer o dado
      v_falhas := v_falhas + 1;
      raise warning 'limpeza dos dados: uma pessoa falhou (%)', sqlstate;
    end;
  end loop;

  select count(*) into v_presas from interno.limpeza_fila(p_agora) f
  where f.impedimentos <> '{}' and not f.impedimentos && array['sem_retirada', 'desistiu', 'prazo', 'voltou'];
  select count(*) into v_parados
  from (select l.pessoa_id, max(l.criado_em) as limpa_em from interno.limpezas_dados l group by l.pessoa_id) l
  cross join lateral interno.limpeza_arquivos_de(l.pessoa_id) a
  where a.criado_em <= l.limpa_em and l.limpa_em < p_agora - interval '2 days';

  -- a falha nunca fica calada; e nenhum aviso diz de quem
  v_quem := interno.quem_responde_ao_titular() || interno.pessoas_com_perfil(array['admin_tecnico']::public.perfil_acesso[]);
  if v_falhas > 0 then
    perform interno.notificar(v_quem, 'recado', 'A limpeza dos dados falhou',
      'A rotina que apaga os dados de quem retirou o consentimento não terminou para '
        || case when v_falhas = 1 then '1 pessoa' else v_falhas || ' pessoas' end
        || '. Ela tenta de novo amanhã. Se o aviso se repetir, chame a equipe técnica.',
      null, 'limpeza-falhou:' || v_dia);
  end if;
  if v_parados > 0 then
    perform interno.notificar(v_quem, 'recado', 'Arquivos esperando para sair',
      case when v_parados = 1 then '1 arquivo de quem teve os dados apagados ainda não saiu do sistema.'
           else v_parados || ' arquivos de quem teve os dados apagados ainda não saíram do sistema.' end
        || ' Chame a equipe técnica.',
      null, 'limpeza-arquivos:' || v_dia);
  end if;
  if v_presas > 0 then
    perform interno.notificar(v_quem, 'recado', 'Dados esperando para sair',
      case when v_presas = 1 then '1 pessoa já passou dos 30 dias da retirada do consentimento, mas tem'
           else v_presas || ' pessoas já passaram dos 30 dias da retirada do consentimento, mas têm' end
        || ' pedido, dívida, cargo ou perfil em aberto. Resolva a pendência para os dados saírem.',
      null, 'limpeza-presas:' || left(v_dia, 7));
  end if;

  return jsonb_build_object('ligada', true, 'apagadas', v_apagadas, 'falhas', v_falhas, 'presas', v_presas, 'arquivos_parados', v_parados);
end;
$$;
comment on function interno.rodar_limpeza_dados(timestamptz) is
  'A rotina diária da limpeza dos dados de quem saiu (#97). Desligada, não faz nada. Uma pessoa que falha não impede as outras.';

-- ---------------------------------------------------------------------
-- 8. O ensaio, ligar e desligar (só o dono do banco)
-- ---------------------------------------------------------------------
create function interno.ensaiar_limpeza_dados(p_agora timestamptz default now())
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with fila as materialized (select * from interno.limpeza_fila(p_agora)),
       prontas as (select * from fila where impedimentos = '{}')
  select jsonb_build_object(
    'ligada', c.ligada,
    'por_rodada', c.por_rodada,
    -- quantas pessoas sairiam agora, e quantos registros de cada tipo de dado
    'prontas', (select count(*) from prontas),
    'dados', coalesce((
      select jsonb_object_agg(x.dado, x.n)
      from (select d.key as dado, sum(d.value::integer) as n from prontas p, jsonb_each_text(p.dados) d group by d.key) x), '{}'),
    'arquivos', coalesce((
      select jsonb_object_agg(x.balde, x.n)
      from (select a.balde, count(*) as n from prontas p, interno.limpeza_arquivos_de(p.pessoa_id) a group by a.balde) x), '{}'),
    -- quem teve a retirada atendida e ainda não pode sair, por motivo (a mesma pessoa conta em cada motivo que tiver)
    'esperando', coalesce((
      select jsonb_object_agg(x.motivo, x.n)
      from (select i.motivo, count(*) as n from fila f, unnest(f.impedimentos) i (motivo) group by i.motivo) x), '{}'),
    -- fora desta limpeza, só para a decisão: quem saiu por outro motivo e os pedidos escritos de exclusão já atendidos
    'sairam_sem_retirada', (
      select count(distinct a.pessoa_id) from public.associados a
      where a.arquivado_em is null and a.situacao <> 'ativo'
        and not exists (select 1 from public.associados v where v.pessoa_id = a.pessoa_id and v.arquivado_em is null and v.situacao = 'ativo')
        and not exists (
          select 1 from public.pedidos_titular t
          where t.pessoa_id = a.pessoa_id and t.tipo = 'retirada' and t.situacao = 'atendido' and t.arquivado_em is null)),
    'pedidos_de_exclusao', (
      select count(*) from public.pedidos_titular t where t.tipo = 'exclusao' and t.situacao = 'atendido' and t.arquivado_em is null))
  from interno.limpeza_config c;
$$;
comment on function interno.ensaiar_limpeza_dados(timestamptz) is
  'O ensaio da limpeza (#97): quantas pessoas e quantos registros de cada tipo sairiam agora. Só leitura e sem nomes.';

create function interno.ligar_limpeza_dados(p_prontas integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ensaio jsonb := interno.ensaiar_limpeza_dados();
begin
  if p_prontas is distinct from (v_ensaio ->> 'prontas')::integer then
    raise exception 'O número não confere: agora são % pessoa(s) prontas. Rode o ensaio de novo e confira antes de ligar.', v_ensaio ->> 'prontas'
      using errcode = 'P0001';
  end if;
  update interno.limpeza_config set ligada = true, ligada_em = now();
  return v_ensaio || '{"ligada": true}';
end;
$$;
comment on function interno.ligar_limpeza_dados(integer) is
  'Liga a limpeza (#97). Pede o número de pessoas prontas do ensaio, e recusa se ele não for o de agora. A rotina roda às 03h10.';

create function interno.desligar_limpeza_dados()
returns void
language sql
security definer
set search_path = ''
as $$
  update interno.limpeza_config set ligada = false where ligada;
$$;
comment on function interno.desligar_limpeza_dados() is
  'Desliga a limpeza (#97) na hora: nem a rotina nem os arquivos saem. O que já saiu não volta.';

-- ---------------------------------------------------------------------
-- 9. Depois de restaurar uma cópia
-- ---------------------------------------------------------------------
-- Na cópia recente, a retirada atendida já está lá, e a rotina apaga de novo sozinha. A lista é para a cópia mais velha que ela.
create function interno.exclusoes_feitas()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('pessoa_id', x.pessoa_id, 'dia', x.dia) order by x.dia, x.pessoa_id), '[]')
  from (select l.pessoa_id, max(interno.hoje_comep(l.criado_em)) as dia from interno.limpezas_dados l group by l.pessoa_id) x;
$$;
comment on function interno.exclusoes_feitas() is
  'A lista das limpezas feitas (#97), só com o código da pessoa e o dia, para guardar fora do banco e refazer depois de restaurar uma cópia.';

create function interno.refazer_exclusoes(p_lista jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- num banco mais velho que a retirada, estes não dizem nada: quem manda é a lista
  c_da_lista  constant text[] := array['sem_retirada', 'desistiu', 'prazo', 'voltou'];
  v_pessoa    uuid;
  v_impede    text[];
  v_refeitas  integer := 0;
  v_sem_dado  integer := 0;
  v_sumidas   integer := 0;
  v_recusadas jsonb := '[]';
begin
  if p_lista is null or jsonb_typeof(p_lista) <> 'array' or exists (select 1 from jsonb_array_elements(p_lista) x where x ->> 'pessoa_id' is null) then
    raise exception 'Use a lista que interno.exclusoes_feitas() devolveu.' using errcode = 'P0001';
  end if;
  for v_pessoa in select distinct (x ->> 'pessoa_id')::uuid from jsonb_array_elements(p_lista) x loop
    if not exists (select 1 from public.pessoas p where p.id = v_pessoa) then
      v_sumidas := v_sumidas + 1;
      continue;
    end if;
    v_impede := array(select i from unnest(interno.limpeza_impedimentos(v_pessoa)) i where i <> all (c_da_lista));
    if v_impede <> '{}' then
      -- lá ela ainda consta ativa, com cargo, pedido ou dívida: registre a saída na tela e rode de novo
      v_recusadas := v_recusadas || jsonb_build_object('pessoa_id', v_pessoa, 'impedimentos', v_impede);
    elsif interno.apagar_dados_da_pessoa(v_pessoa, now(), c_da_lista) = '{}' then
      v_sem_dado := v_sem_dado + 1;
    else
      v_refeitas := v_refeitas + 1;
    end if;
  end loop;
  return jsonb_build_object('refeitas', v_refeitas, 'sem_dado', v_sem_dado, 'nao_encontradas', v_sumidas, 'recusadas', v_recusadas);
end;
$$;
comment on function interno.refazer_exclusoes(jsonb) is
  'Depois de restaurar uma cópia mais velha que a retirada (#97): apaga de novo os dados de quem está na lista, antes de reabrir o '
  'sistema. Devolve quem não pôde (consta ativo, com perfil, mandato, pedido ou dívida).';

-- ---------------------------------------------------------------------
-- 10. Quem pode
-- ---------------------------------------------------------------------
do $$
declare
  v_funcao regprocedure;
begin
  for v_funcao in
    select p.oid::regprocedure from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'interno' and p.proname in (
             'limpeza_o_que_sai', 'limpeza_dados_de', 'limpeza_impedimentos', 'limpeza_fila', 'mascarar_limpeza_na_auditoria',
             'apagar_dados_da_pessoa', 'limpeza_arquivos_de', 'arquivos_da_limpeza', 'rodar_limpeza_dados', 'ensaiar_limpeza_dados',
             'ligar_limpeza_dados', 'desligar_limpeza_dados', 'exclusoes_feitas', 'refazer_exclusoes'))
       or (n.nspname = 'public' and p.proname = 'arquivos_da_limpeza')
  loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', v_funcao);
  end loop;
end;
$$;
grant execute on function interno.arquivos_da_limpeza(integer), public.arquivos_da_limpeza(integer) to service_role;

-- às 03h10 de Belém: antes da apagar-anexos (03h30), que leva os arquivos no mesmo dia
select interno.agendar_rotina('limpeza-dados', '10 6 * * *', 'select interno.rodar_limpeza_dados()');
