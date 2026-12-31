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
--
-- Depois de restaurar uma cópia do banco, ela fica desligada sozinha: ligar guarda a marca deste banco, e a carga põe desligada.

-- A troca dos gatilhos e da coluna pede cada tabela só para si por um instante. Se uma estiver ocupada, a migração desiste em 5 s, sem
-- mudar nada, e é só repetir: assim, quem está usando o sistema não fica esperando atrás dela.
set local lock_timeout = '5s';

-- ---------------------------------------------------------------------
-- 1. O interruptor e o registro
-- ---------------------------------------------------------------------
create table interno.limpeza_config (
  id            boolean primary key default true check (id),
  ligada        boolean not null default false,
  por_dia       integer not null default 5 check (por_dia between 1 and 20),
  ligada_em     timestamptz,
  marca         text,
  criado_por    uuid default auth.uid(),
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
comment on table interno.limpeza_config is
  'O interruptor da limpeza dos dados de quem saiu (#97) e quantas pessoas saem por dia. Nasce desligada. A marca é a do '
  'banco em que foi ligada: noutro banco (uma cópia restaurada), ela não vale.';
insert into interno.limpeza_config default values;
select interno.aplicar_padroes('interno.limpeza_config');
alter table interno.limpeza_config enable row level security;
revoke all on interno.limpeza_config from public, anon, authenticated;

-- A carga de uma cópia nunca traz a limpeza ligada. "Always": dispara também na carga, que roda sem os gatilhos comuns.
create function interno.limpeza_nasce_desligada()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.ligada := false;
  new.ligada_em := null;
  new.marca := null;
  return new;
end;
$$;
create trigger limpeza_nasce_desligada
  before insert on interno.limpeza_config
  for each row execute function interno.limpeza_nasce_desligada();
alter table interno.limpeza_config enable always trigger limpeza_nasce_desligada;

-- As duas tabelas de registro ficam no banco se um dia a limpeza for retirada com alguém já apagado: por isso o "if not exists"
create table if not exists interno.limpezas_dados (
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
create index if not exists limpezas_dados_pessoa on interno.limpezas_dados (pessoa_id);
create index if not exists limpezas_dados_pedido on interno.limpezas_dados (pedido_id);

create table if not exists interno.limpeza_guardas (
  id            uuid primary key default gen_random_uuid(),
  pessoa_id     uuid not null references public.pessoas (id),
  motivo        text not null check (length(trim(motivo)) >= 5),
  pedido_id     uuid references public.pedidos_titular (id),
  arquivado_em  timestamptz,
  criado_por    uuid default auth.uid(),
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
comment on table interno.limpeza_guardas is
  'De quem a lei manda guardar os dados mesmo depois da retirada do consentimento (#97), e por quê. A mesma ficha pode ter várias guardas '
  'abertas, cada uma com o seu motivo, e qualquer uma segura a limpeza; a que tem pedido_id é a recusa conferida e solta, e já nasce arquivada.';
-- cada recusa é solta uma vez só
create unique index if not exists limpeza_guardas_pedido on interno.limpeza_guardas (pedido_id);
create index if not exists limpeza_guardas_abertas on interno.limpeza_guardas (pessoa_id) where arquivado_em is null;

-- "Confirmado com a pessoa": quem retirou o consentimento, deu um sinal de volta e disse à secretaria que fica (coordenação, 31/12/2026)
alter table public.pedidos_titular
  add column if not exists volta_confirmada_em  timestamptz,
  add column if not exists volta_confirmada_por uuid references public.pessoas (id);
create index if not exists pedidos_titular_volta_confirmada_por on public.pedidos_titular (volta_confirmada_por);
comment on column public.pedidos_titular.volta_confirmada_em is
  'Quando a secretaria ou a presidência confirmou com a pessoa que ela voltou: os lembretes param. Vazio: não houve volta, ou falta confirmar.';

do $$
declare
  v_tabela regclass;
begin
  foreach v_tabela in array array['interno.limpezas_dados', 'interno.limpeza_guardas']::regclass[] loop
    if not exists (select 1 from pg_catalog.pg_trigger t where t.tgrelid = v_tabela and t.tgname = 'registrar_auditoria') then
      perform interno.aplicar_padroes(v_tabela);
    end if;
    execute format('alter table %s enable row level security', v_tabela);
    execute format('revoke all on %s from public, anon, authenticated', v_tabela);
  end loop;
end;
$$;

-- O relógio da limpeza, num lugar só: quem apaga não aceita uma data (os testes trocam esta função para andar no tempo)
create function interno.limpeza_agora()
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select now();
$$;

-- O banco em que estamos: muda num projeto novo (o identificador), numa cópia física (a linha do tempo) e numa carga com a estrutura
-- (o número da tabela)
create function interno.marca_do_banco()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select s.system_identifier || '/' || c.timeline_id || '/' || 'interno.limpeza_config'::regclass::oid
  from pg_catalog.pg_control_system() s, pg_catalog.pg_control_checkpoint() c;
$$;

create function interno.limpeza_ligada()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select c.ligada and c.marca = interno.marca_do_banco() from interno.limpeza_config c), false);
$$;
comment on function interno.limpeza_ligada() is
  'A limpeza (#97) está ligada, e foi neste banco? Numa cópia restaurada, não.';

-- ---------------------------------------------------------------------
-- 2. A lista do que sai
-- ---------------------------------------------------------------------
-- da_pessoa: a condição que acha as linhas da pessoa ($1: as fichas dela). troca: o que fica no lugar onde o banco exige um valor (null: fica vazio).
create function interno.limpeza_o_que_sai()
returns table (tabela text, da_pessoa text, coluna text, dado text, troca text)
language sql
immutable
set search_path = ''
as $$
  select v.tabela, v.da_pessoa, v.coluna, v.dado,
         case v.troca when 'texto' then 'Apagado a pedido (LGPD).' when '' then null else v.troca end
  from (values
    ('public.pessoas',                 'id = any ($1)',       'telefone',            'telefone',                 ''),
    ('public.pessoas',                 'id = any ($1)',       'email',               'email',                    ''),
    ('public.pessoas',                 'id = any ($1)',       'cpf',                 'cpf',                      ''),
    ('public.pessoas',                 'id = any ($1)',       'nome_pai',            'filiacao',                 ''),
    ('public.pessoas',                 'id = any ($1)',       'nome_mae',            'filiacao',                 ''),
    ('public.pessoas',                 'id = any ($1)',       'foto_caminho',        'foto',                     ''),
    ('public.pedidos_associacao',      'pessoa_id = any ($1)', 'foto_caminho',        'foto',                     ''),
    ('public.pedidos_associacao',      'pessoa_id = any ($1)', 'comprovante_caminho', 'comprovante_do_titulo',    ''),
    ('public.pedidos_associacao',      'pessoa_id = any ($1)', 'observacoes',         'texto_escrito_pela_pessoa', ''),
    ('public.credenciais',             'pessoa_id = any ($1)', 'foto_publica',        'foto_da_credencial',       ''),
    ('public.pedidos_correcao',        'pessoa_id = any ($1)', 'texto',               'pedido_de_correcao',       'texto'),
    ('public.pedidos_correcao',        'pessoa_id = any ($1)', 'valor_atual',         'pedido_de_correcao',       ''),
    ('public.pedidos_correcao',        'pessoa_id = any ($1)', 'valor_pedido',        'pedido_de_correcao',       'texto'),
    ('public.pedidos_correcao',        'pessoa_id = any ($1)', 'resposta',            'pedido_de_correcao',       'texto'),
    ('public.evento_inscricoes',       'pessoa_id = any ($1)', 'telefone',            'inscricao_em_evento',      ''),
    ('public.evento_inscricoes',       'pessoa_id = any ($1)', 'origem',              'inscricao_em_evento',      ''),
    ('public.justificativas_falta',    'pessoa_id = any ($1)', 'texto',               'texto_escrito_pela_pessoa', 'texto'),
    ('public.pedidos_troca_igreja',    'pessoa_id = any ($1)', 'observacao',          'texto_escrito_pela_pessoa', ''),
    ('public.pedidos_titular',         'pessoa_id = any ($1)', 'texto',               'texto_escrito_pela_pessoa', 'texto'),
    ('public.inscricoes_push',         'pessoa_id = any ($1)', 'endpoint',            'aviso_no_celular',         'https://apagado.invalid/'),
    ('public.inscricoes_push',         'pessoa_id = any ($1)', 'p256dh',              'aviso_no_celular',         'texto'),
    ('public.inscricoes_push',         'pessoa_id = any ($1)', 'auth',                'aviso_no_celular',         'texto'),
    ('public.inscricoes_push',         'pessoa_id = any ($1)', 'aparelho',            'aviso_no_celular',         ''),
    ('public.notificacoes',            'pessoa_id = any ($1)', 'titulo',              'aviso_do_sino',            'texto'),
    ('public.notificacoes',            'pessoa_id = any ($1)', 'texto',               'aviso_do_sino',            'texto')
  ) as v (tabela, da_pessoa, coluna, dado, troca);
$$;
comment on function interno.limpeza_o_que_sai() is
  'A lista única do que a limpeza (#97) apaga: a tabela, como achar as linhas da pessoa, a coluna, o tipo de dado e o que fica no '
  'lugar. O login e os arquivos têm funções próprias. O que fica no sistema está em testes/banco/limpeza_catalogo.ts.';

-- O telefone da inscrição pode ficar vazio, depois da limpeza (quem se inscreve continua obrigado: interno.inscrever_no_evento)
alter table public.evento_inscricoes alter column telefone drop not null;

-- As fichas de uma pessoa: a dela e a da conta que foi ligada a ela com um código e ficou arquivada (ligacoes_cadastro, #112). Só a
-- ligação feita com o login de hoje, e só a ficha que continua arquivada e sem login: se foi um engano, a outra pessoa não é tocada.
-- Se o login foi excluído à mão, os dois lados ficam vazios, e a ligação continua valendo.
-- A tabela pode ainda não existir: os dois trabalhos chegam ao banco em qualquer ordem.
create function interno.limpeza_fichas_de(p_pessoa uuid)
returns uuid[]
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_contas uuid[] := '{}';
begin
  if to_regclass('public.ligacoes_cadastro') is not null then
    execute $sql$
      select coalesce(array_agg(distinct l.conta_pessoa_id), '{}')
      from public.ligacoes_cadastro l
      join public.pessoas p on p.id = l.pessoa_id and p.usuario_id is not distinct from l.usuario_id
      join public.pessoas c on c.id = l.conta_pessoa_id and c.usuario_id is null and c.arquivado_em is not null
      where l.pessoa_id = $1 and l.ligado_em is not null and l.arquivado_em is null
    $sql$ into v_contas using p_pessoa;
  end if;
  return array[p_pessoa] || array_remove(v_contas, p_pessoa);
end;
$$;

-- Quantos registros de cada tipo ainda têm dado da pessoa ({} = nada)
create function interno.limpeza_dados_de(p_pessoa uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_fichas uuid[] := interno.limpeza_fichas_de(p_pessoa);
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
    execute format('select count(*) from %s where %s and (%s)', v_item.tabela, v_item.da_pessoa, v_item.com_dado) into v_n using v_fichas;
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
-- Voltou depois deste instante? O que aconteceu DEPOIS dele, e não só a situação de hoje. Quem voltou e saiu outra vez, por outro
-- motivo, não pediu para apagar os dados dessa volta. (O desligamento da própria retirada tem a mesma hora da resposta: por isso o ">".)
create function interno.limpeza_sinais_de_volta(p_pessoa uuid, p_desde timestamptz)
returns table (sinal text, em timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_fichas uuid[] := interno.limpeza_fichas_de(p_pessoa);
begin
  -- pediu a retirada pela conta e, depois, usou um código para ligá-la ao cadastro da secretaria
  if to_regclass('public.ligacoes_cadastro') is not null then
    return query execute 'select ''ligação da conta a um cadastro'', l.ligado_em from public.ligacoes_cadastro l
                          where $1 in (l.pessoa_id, l.conta_pessoa_id) and l.ligado_em > $2' using p_pessoa, p_desde;
  end if;
  return query
    select 'associação', a.criado_em from public.associados a where a.pessoa_id = any (v_fichas) and a.criado_em > p_desde
    union all
    select 'associação', x.ocorrido_em from public.auditoria x
    where x.tabela = 'associados'
      and coalesce(x.dados_depois ->> 'pessoa_id', x.dados_antes ->> 'pessoa_id') = any (v_fichas::text[])
      and x.dados_depois ->> 'situacao' = 'ativo'
      and x.ocorrido_em > p_desde
    union all
    select 'perfil de acesso', f.criado_em from public.perfis_acesso f where f.pessoa_id = any (v_fichas) and f.criado_em > p_desde
    union all
    select 'cargo', m.criado_em from public.mandatos m where m.pessoa_id = any (v_fichas) and m.criado_em > p_desde
    union all
    select 'aceite do termo', t.aceito_em from public.termo_aceites t where t.pessoa_id = any (v_fichas) and t.aceito_em > p_desde
    union all
    select 'pedido de associação', q.quando
    from public.pedidos_associacao p
    cross join lateral (values (p.criado_em), (p.enviado_em), (case when p.situacao = 'aprovado' then p.decisao_em end)) q (quando)
    where p.pessoa_id = any (v_fichas) and q.quando > p_desde;
end;
$$;

create function interno.limpeza_voltou(p_pessoa uuid, p_desde timestamptz)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from interno.limpeza_sinais_de_volta(p_pessoa, p_desde));
$$;

-- De quando contam os 30 dias desta retirada: da resposta; de quem nunca foi associado (só tem o pedido de associação), do dia em que
-- pediu, porque não há desligamento a decidir (coordenação, 22/12/2026)
create function interno.limpeza_conta_desde(p_retirada public.pedidos_titular)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select case when exists (select 1 from public.associados a where a.pessoa_id = any (interno.limpeza_fichas_de(p_retirada.pessoa_id)))
              then p_retirada.respondido_em else p_retirada.criado_em end;
$$;

-- As exclusões recusadas que ninguém soltou ainda, de antes ou de depois da retirada. A resposta é um texto livre ("por que a lei manda
-- guardar"), e o banco não sabe ler o motivo: por isso, toda recusa segura a pessoa até alguém soltar aquela recusa, uma a uma, com
-- interno.soltar_limpeza. Mexer numa guarda, ou encerrá-la, não solta recusa nenhuma.
-- É o ponto único desta regra: a rotina, o ensaio e a lista de quem conferir leem daqui.
create function interno.limpeza_recusas_de(p_pessoa uuid)
returns setof public.pedidos_titular
language sql
stable
security definer
set search_path = ''
as $$
  select t.* from public.pedidos_titular t
  where t.pessoa_id = any (interno.limpeza_fichas_de(p_pessoa)) and t.situacao = 'recusado' and t.arquivado_em is null
    and not exists (select 1 from interno.limpeza_guardas g where g.pedido_id = t.id);
$$;

-- A retirada de quem deu um sinal de volta, não está ativo e ainda não confirmou com a secretaria (vazio: não há o que confirmar). É o ponto
-- único: os lembretes, o aviso e a frase para a pessoa, o ensaio e o botão da secretaria leem daqui.
create function interno.limpeza_volta_por_confirmar(p_pessoa uuid)
returns setof public.pedidos_titular
language sql
stable
security definer
set search_path = ''
as $$
  select r.* from (
    select t.* from public.pedidos_titular t
    where t.pessoa_id = p_pessoa and t.tipo = 'retirada' and t.arquivado_em is null order by t.criado_em desc, t.id desc limit 1) r
  where r.situacao = 'atendido' and r.volta_confirmada_em is null
    and not exists (
      select 1 from public.associados a
      where a.pessoa_id = any (interno.limpeza_fichas_de(p_pessoa)) and a.arquivado_em is null and a.situacao = 'ativo')
    -- contar os dados é caro: só de quem voltou
    and case when interno.limpeza_voltou(p_pessoa, interno.limpeza_conta_desde(r)) then interno.limpeza_dados_de(p_pessoa) <> '{}' else false end;
$$;

-- Os sinais dela, cada um com o último dia: "aceite do termo em 23/12/2026, cargo em 28/12/2026"
create function interno.limpeza_sinal_por_confirmar(p_pessoa uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select string_agg(x.sinal || ' em ' || to_char(interno.hoje_comep(x.em), 'DD/MM/YYYY'), ', ' order by x.em, x.sinal)
  from (
    select v.sinal, max(v.em) as em
    from interno.limpeza_volta_por_confirmar(p_pessoa) r
    cross join lateral interno.limpeza_sinais_de_volta(p_pessoa, interno.limpeza_conta_desde(r)) v
    group by v.sinal) x;
$$;

create function interno.limpeza_impedimentos(p_pessoa uuid, p_agora timestamptz default interno.limpeza_agora())
returns text[]
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_fichas   uuid[] := interno.limpeza_fichas_de(p_pessoa);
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
    v_desde := interno.limpeza_conta_desde(v_retirada);
    if interno.hoje_comep(v_desde) + 30 > v_hoje then
      v_lista := v_lista || 'prazo'::text;
    end if;
    if interno.limpeza_voltou(p_pessoa, v_desde) then
      v_lista := v_lista || 'voltou'::text;
    end if;
  end if;

  if exists (select 1 from interno.limpeza_guardas g where g.pessoa_id = any (v_fichas) and g.arquivado_em is null) then
    v_lista := v_lista || 'guarda'::text;
  end if;
  if exists (select 1 from interno.limpeza_recusas_de(p_pessoa)) then
    v_lista := v_lista || 'recusa'::text;
  end if;
  if exists (select 1 from public.associados a where a.pessoa_id = any (v_fichas) and a.arquivado_em is null and a.situacao = 'ativo') then
    v_lista := v_lista || 'associado_ativo'::text;
  end if;
  if exists (select 1 from public.perfis_acesso f where f.pessoa_id = any (v_fichas) and f.arquivado_em is null) then
    v_lista := v_lista || 'perfil'::text;
  end if;
  -- em vigor ou que ainda vai começar
  if exists (select 1 from public.mandatos m where m.pessoa_id = any (v_fichas) and m.arquivado_em is null and interno.fim_efetivo(m) >= v_hoje) then
    v_lista := v_lista || 'mandato'::text;
  end if;
  if exists (select 1 from public.pedidos_titular t where t.pessoa_id = any (v_fichas) and t.arquivado_em is null and t.situacao = 'pendente')
     or exists (
       select 1 from public.pedidos_associacao p
       where p.pessoa_id = any (v_fichas) and p.arquivado_em is null and p.situacao in ('enviado', 'pendencia', 'aguardando_assembleia'))
     or exists (select 1 from public.pedidos_correcao c where c.pessoa_id = any (v_fichas) and c.arquivado_em is null and c.situacao = 'pendente')
     or exists (select 1 from public.pedidos_troca_igreja t where t.pessoa_id = any (v_fichas) and t.arquivado_em is null and t.situacao = 'pendente') then
    v_lista := v_lista || 'pedido_pendente'::text;
  end if;
  if exists (select 1 from public.cobrancas c where c.pessoa_id = any (v_fichas) and c.arquivado_em is null and c.situacao = 'aberta')
     or exists (select 1 from public.informes_pagamento i where i.pessoa_id = any (v_fichas) and i.arquivado_em is null and i.situacao = 'pendente')
     or exists (
       select 1 from public.emprestimos e
       where e.solicitante_id = any (v_fichas) and e.arquivado_em is null and e.situacao in ('solicitado', 'aprovado', 'retirado')) then
    v_lista := v_lista || 'divida'::text;
  end if;
  return v_lista;
end;
$$;
comment on function interno.limpeza_impedimentos(uuid, timestamptz) is
  'Por que os dados desta pessoa ainda não podem ser apagados (#97). Vazio = podem. Os códigos: sem_retirada, desistiu, prazo, '
  'voltou, guarda, recusa, associado_ativo, perfil, mandato, pedido_pendente e divida.';

-- A lei manda guardar os dados de alguém (um processo, uma ordem): a guarda segura a limpeza até ser solta. Cada motivo é uma guarda, e uma não
-- mexe na outra. O motivo não leva dado pessoal. Devolve o código da guarda.
create function interno.segurar_limpeza(p_pessoa uuid, p_motivo text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_apagada_em timestamptz;
  v_guarda     uuid;
begin
  if length(trim(coalesce(p_motivo, ''))) < 5 then
    raise exception 'Escreva por que a lei manda guardar os dados.' using errcode = 'P0001';
  end if;
  -- a mesma trava da limpeza: se ela estiver apagando esta pessoa agora, espera e só depois responde
  perform 1 from public.pessoas p where p.id = p_pessoa for update;
  if not found then
    raise exception 'Pessoa não encontrada.' using errcode = 'P0001';
  end if;
  select max(l.criado_em) into v_apagada_em from interno.limpezas_dados l where p_pessoa = any (interno.limpeza_fichas_de(l.pessoa_id));
  if v_apagada_em is not null and not interno.limpeza_voltou(p_pessoa, v_apagada_em) then
    raise exception 'Os dados desta pessoa já foram apagados em %: não há o que segurar.', to_char(interno.hoje_comep(v_apagada_em), 'DD/MM/YYYY')
      using errcode = 'P0001';
  end if;
  -- o mesmo motivo duas vezes: ou é repetição, ou são dois casos que depois ninguém distinguiria na hora de soltar
  select g.id into v_guarda from interno.limpeza_guardas g
  where g.pessoa_id = p_pessoa and g.arquivado_em is null and g.motivo = trim(p_motivo) limit 1;
  if found then
    raise exception 'Já há uma guarda aberta com este motivo: %. Se for outro caso, escreva um motivo diferente.', v_guarda using errcode = 'P0001';
  end if;
  insert into interno.limpeza_guardas (pessoa_id, motivo) values (p_pessoa, trim(p_motivo)) returning id into v_guarda;
  return v_guarda;
end;
$$;

-- O que alguém tem de soltar para a limpeza andar: cada guarda aberta e cada recusa por conferir, com o seu código
create function interno.limpeza_presa_por(p_pessoa uuid)
returns table (tipo text, codigo uuid, motivo text, desde timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select 'guarda', g.id, g.motivo, g.criado_em from interno.limpeza_guardas g
  where g.pessoa_id = any (interno.limpeza_fichas_de(p_pessoa)) and g.arquivado_em is null
  union all
  select 'recusa', r.id, 'exclusão recusada por conferir', r.respondido_em from interno.limpeza_recusas_de(p_pessoa) r;
$$;

-- Solta uma coisa por vez, e só a que foi dita: o código de uma guarda (a lei não manda mais guardar por aquele motivo) ou de uma recusa
-- (conferida: a lei não manda guardar, ou já há uma guarda para isso). Só o código vale: a palavra 'guarda' ou 'recusa' soltaria a que sobrou,
-- que pode não ser a que a pessoa tinha em mente. Sem o código, recusa e lista. Devolve o que soltou e o que ainda segura.
create function interno.soltar_limpeza(p_pessoa uuid, p_qual text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_atual uuid;
  v_lista text;
  v_solta record;
begin
  -- pela ficha antiga, a da conta que foi ligada a um cadastro, vale a ficha atual: é dela que se alcançam as duas
  if to_regclass('public.ligacoes_cadastro') is not null then
    execute $sql$
      select l.pessoa_id from public.ligacoes_cadastro l
      where l.conta_pessoa_id = $1 and l.ligado_em is not null and l.arquivado_em is null and $1 = any (interno.limpeza_fichas_de(l.pessoa_id))
      order by l.ligado_em desc limit 1
    $sql$ into v_atual using p_pessoa;
    p_pessoa := coalesce(v_atual, p_pessoa);
  end if;
  -- a mesma trava de quem segura e de quem apaga: só depois dela se lê o que está aberto
  perform 1 from public.pessoas p where p.id = any (interno.limpeza_fichas_de(p_pessoa)) order by p.id for update;
  select s.* into v_solta from interno.limpeza_presa_por(p_pessoa) s where s.codigo::text = p_qual;
  if not found then
    select string_agg(s.tipo || ' ' || s.codigo || ' (' || s.motivo || ')', '; ' order by s.tipo, s.desde, s.codigo) into v_lista
    from interno.limpeza_presa_por(p_pessoa) s;
    if v_lista is null then
      raise exception 'A limpeza desta pessoa não está segura.' using errcode = 'P0001';
    end if;
    raise exception 'Diga o código do que quer soltar, uma coisa de cada vez. Seguram esta pessoa hoje: %.', v_lista using errcode = 'P0001';
  end if;
  if v_solta.tipo = 'guarda' then
    update interno.limpeza_guardas set arquivado_em = now() where id = v_solta.codigo;
  else
    insert into interno.limpeza_guardas (pessoa_id, motivo, pedido_id, arquivado_em)
    select t.pessoa_id, 'Exclusão recusada: conferida e solta.', t.id, now() from public.pedidos_titular t where t.id = v_solta.codigo;
  end if;
  return jsonb_build_object(
    'soltou', v_solta.tipo,
    'qual', case when v_solta.tipo = 'guarda' then v_solta.motivo else v_solta.codigo::text end,
    'ainda_segura', interno.limpeza_impedimentos(p_pessoa),
    'abertas', (
      select coalesce(jsonb_agg(jsonb_build_object('tipo', s.tipo, 'codigo', s.codigo, 'motivo', s.motivo) order by s.tipo, s.desde, s.codigo), '[]')
      from interno.limpeza_presa_por(p_pessoa) s));
end;
$$;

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

-- De quem são as recusas que seguram alguém da fila: só o endereço da ficha e o pedido, sem nome nem o texto
create function interno.limpeza_recusas_a_conferir()
returns table (pessoa_id uuid, ficha text, pedido_id uuid, recusado_em timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select f.pessoa_id, '/ministros/' || f.pessoa_id, r.id, r.respondido_em
  from interno.limpeza_fila(interno.limpeza_agora()) f cross join lateral interno.limpeza_recusas_de(f.pessoa_id) r
  where not f.impedimentos && array['sem_retirada', 'desistiu', 'associado_ativo']
  order by r.respondido_em, r.id;
$$;

-- De quem deu um sinal de volta e ainda não confirmou: qual foi o sinal e o último dia dele. Estes não saem sozinhos nunca.
create function interno.limpeza_voltas_a_conferir()
returns table (pessoa_id uuid, ficha text, sinal text, em timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select f.pessoa_id, '/ministros/' || f.pessoa_id, v.sinal, max(v.em)
  from interno.limpeza_fila(interno.limpeza_agora()) f
  cross join lateral interno.limpeza_volta_por_confirmar(f.pessoa_id) r
  cross join lateral interno.limpeza_sinais_de_volta(f.pessoa_id, interno.limpeza_conta_desde(r)) v
  group by f.pessoa_id, v.sinal
  order by max(v.em), f.pessoa_id, v.sinal;
$$;

-- ---------------------------------------------------------------------
-- 4. Os gatilhos que a limpeza encontra
-- ---------------------------------------------------------------------
-- comep.limpeza_de: os códigos das fichas da pessoa que está sendo limpa, com vírgula, só dentro da transação (quem usa o aplicativo não consegue pôr).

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
  when ((new.id::text = any (string_to_array(current_setting('comep.limpeza_de', true), ','))) is not true)
  execute function interno.proteger_email_pessoa();

drop trigger regras_pedido on public.pedidos_associacao;
create trigger regras_pedido
  before insert or update on public.pedidos_associacao
  for each row
  when ((new.pessoa_id::text = any (string_to_array(current_setting('comep.limpeza_de', true), ','))) is not true)
  execute function interno.regras_pedido();

drop trigger regras_troca_igreja on public.pedidos_troca_igreja;
create trigger regras_troca_igreja
  before insert or update on public.pedidos_troca_igreja
  for each row
  when ((new.pessoa_id::text = any (string_to_array(current_setting('comep.limpeza_de', true), ','))) is not true)
  execute function interno.regras_troca_igreja();

-- ---------------------------------------------------------------------
-- 5. Apagar os dados de uma pessoa: tudo ou nada
-- ---------------------------------------------------------------------
-- Depois de restaurar uma cópia, a pessoa já apagada uma vez sai outra vez se podia sair naquela hora: a retirada atendida, os 30 dias já
-- passados e nada que a segure no banco de agora. Não sai quem voltou ou mudou de ideia depois dela. A hora no futuro não vale.
create function interno.limpeza_impede_refazer(p_pessoa uuid, p_de timestamptz)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select array(select distinct i from unnest(
    interno.limpeza_impedimentos(p_pessoa, p_de)
    || case when p_de > interno.limpeza_agora() then array['data_no_futuro'] else '{}' end
    || case when interno.limpeza_voltou(p_pessoa, p_de) or exists (
         select 1 from public.pedidos_titular t
         where t.pessoa_id = p_pessoa and t.arquivado_em is null and t.situacao = 'desistiu' and t.respondido_em > p_de)
       then array['voltou'] else '{}' end) i order by i);
$$;

-- p_refazer_de: só para interno.refazer_exclusoes, com a hora em que os dados já tinham sido apagados uma vez
create function interno.apagar_dados_da_pessoa(p_pessoa uuid, p_refazer_de timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
set lock_timeout = '5s'
as $$
declare
  v_agora   constant timestamptz := interno.limpeza_agora();
  v_fichas  uuid[] := interno.limpeza_fichas_de(p_pessoa);
  v_usuario uuid;
  v_impede  text[];
  v_dados   jsonb;
  v_sobrou  jsonb;
  v_tabela  text;
  v_item    record;
begin
  if p_refazer_de is null and not interno.limpeza_ligada() then
    raise exception 'A limpeza dos dados está desligada.' using errcode = 'P0001';
  end if;
  -- 1º trava a pessoa (nenhuma linha nova pode ser ligada a ela) e as linhas que decidem se pode apagar; 2º confere, já com tudo
  -- parado; 3º apaga. Quem estiver mexendo nela agora faz a rotina desistir em 5 segundos, e amanhã ela tenta de novo.
  -- O pedido de associação antes da pessoa: é a ordem de quem decide na assembleia e de quem usa o código de ligação.
  perform 1 from public.pedidos_associacao d where d.pessoa_id = any (v_fichas) order by d.id for update;
  perform 1 from public.pessoas p where p.id = any (v_fichas) order by p.id for update;
  select p.usuario_id into v_usuario from public.pessoas p where p.id = p_pessoa;
  if not found then
    raise exception 'Pessoa não encontrada.' using errcode = 'P0001';
  end if;
  foreach v_tabela in array array['associados', 'perfis_acesso', 'mandatos', 'pedidos_titular', 'pedidos_associacao', 'pedidos_correcao',
                                  'pedidos_troca_igreja', 'cobrancas', 'informes_pagamento'] loop
    execute format('select 1 from public.%I where pessoa_id = any ($1) order by id for update', v_tabela) using v_fichas;
  end loop;
  perform 1 from public.emprestimos e where e.solicitante_id = any (v_fichas) order by e.id for update;
  if interno.limpeza_fichas_de(p_pessoa) <> v_fichas then
    raise exception 'Uma ficha foi ligada a esta pessoa agora: tente de novo.' using errcode = 'P0001';
  end if;

  v_impede := interno.limpeza_impedimentos(p_pessoa, v_agora);
  if p_refazer_de is not null then
    v_impede := interno.limpeza_impede_refazer(p_pessoa, p_refazer_de);
  end if;
  if v_impede <> '{}' then
    raise exception 'Os dados desta pessoa não podem ser apagados: %.', array_to_string(v_impede, ', ') using errcode = 'P0001';
  end if;

  v_dados := interno.limpeza_dados_de(p_pessoa);
  if v_dados = '{}' then
    return v_dados; -- já não há o que apagar
  end if;

  perform set_config('comep.limpeza_de', array_to_string(v_fichas, ','), true);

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
      v_item.da_pessoa, v_item.com_dado) using v_fichas;
  end loop;

  -- o documento mandado com a correção sai na próxima rodada da apagar-anexos
  update public.pedidos_correcao_anexos x
  set apagar_em = least(x.apagar_em, now())
  where x.balde = 'correcoes' and x.apagado_em is null
    and x.pedido_id in (select c.id from public.pedidos_correcao c where c.pessoa_id = any (v_fichas));
  update public.codigos_acesso k set arquivado_em = now()
  where k.pessoa_id = any (v_fichas) and k.usado_em is null and k.arquivado_em is null;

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

  insert into interno.limpezas_dados (pessoa_id, pedido_id, o_que, criado_em)
  values (
    p_pessoa,
    (select t.id from public.pedidos_titular t
     where t.pessoa_id = p_pessoa and t.tipo = 'retirada' and t.situacao = 'atendido' and t.arquivado_em is null
     order by t.criado_em desc, t.id desc limit 1),
    v_dados, v_agora);
  -- as conferências que o banco guarda para o fim da transação rodam já: se uma falhar, só esta pessoa volta atrás
  set constraints all immediate;
  perform set_config('comep.limpeza_de', '', true);
  return v_dados;
end;
$$;
comment on function interno.apagar_dados_da_pessoa(uuid, timestamptz) is
  'Apaga os dados de uma pessoa que retirou o consentimento (#97), tudo ou nada. Confere de novo os impedimentos com a pessoa '
  'travada. Não tem volta. Com a limpeza desligada, recusa. p_refazer_de é só para interno.refazer_exclusoes.';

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
  where o.bucket_id = 'documentos' and o.name ~ ('^pessoas/(' || array_to_string(interno.limpeza_fichas_de(p_pessoa), '|') || ')/(foto|comprovante)-[^/]+$')
  union all
  select o.bucket_id, o.name, o.created_at
  from public.credenciais c join storage.objects o on o.bucket_id = 'credenciais' and o.name like c.codigo || '/%'
  where c.pessoa_id = any (interno.limpeza_fichas_de(p_pessoa));
$$;

-- Os arquivos de quem já teve os dados apagados que precisam de alguém: os da lista que não saíram em 2 dias (a apagar-anexos falhou, ou
-- a limpeza foi desligada) e os que ninguém apaga sozinho: os de nome diferente ou de subpasta e os que chegaram depois da limpeza, por uma
-- página que ainda estava aberta (se a pessoa voltou, não). O pagamento-* fica, e não conta.
create function interno.limpeza_arquivos_parados()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  with limpas as (select l.pessoa_id, max(l.criado_em) as limpa_em from interno.limpezas_dados l group by l.pessoa_id)
  select (
    (select count(*) from limpas l cross join lateral interno.limpeza_arquivos_de(l.pessoa_id) a
     where a.criado_em <= l.limpa_em and l.limpa_em < interno.limpeza_agora() - interval '2 days')
    + (select count(*) from limpas l cross join lateral unnest(interno.limpeza_fichas_de(l.pessoa_id)) f (id)
       join storage.objects o on o.bucket_id = 'documentos' and o.name like 'pessoas/' || f.id || '/%'
       where o.name !~ '^pessoas/[^/]+/pagamento-[^/]+$'
         and case when o.created_at <= l.limpa_em then o.name !~ '^pessoas/[^/]+/(foto|comprovante)-[^/]+$'
                  else not interno.limpeza_voltou(l.pessoa_id, l.limpa_em) end))::integer;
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
  where (select interno.limpeza_ligada()) and a.criado_em <= l.limpa_em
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
create function interno.rodar_limpeza_dados()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_config    interno.limpeza_config;
  v_agora     constant timestamptz := interno.limpeza_agora();
  v_dia       constant text := to_char(interno.hoje_comep(v_agora), 'YYYY-MM-DD');
  v_ligada    constant boolean := interno.limpeza_ligada();
  v_responde  constant uuid[] := interno.quem_responde_ao_titular();
  -- a falha nunca fica calada: vai também à equipe técnica
  v_todos     constant uuid[] := v_responde || interno.pessoas_com_perfil(array['admin_tecnico']::public.perfil_acesso[]);
  v_parados   constant integer := interno.limpeza_arquivos_parados();
  v_caso      record;
  v_vagas     integer;
  v_apagadas  integer := 0;
  v_com_falha uuid[] := '{}';
  v_falhas    integer;
  v_parou     boolean := false;
  v_presas    integer := 0;
  v_falta     text;
begin
  if v_parados > 0 then
    perform interno.notificar(v_todos, 'recado', 'Arquivos esperando para sair',
      case when v_parados = 1 then '1 arquivo de quem teve os dados apagados ainda não saiu do sistema.'
           else v_parados || ' arquivos de quem teve os dados apagados ainda não saíram do sistema.' end
        || case when v_ligada then '' else ' A limpeza está desligada.' end || ' Chame a equipe técnica.',
      null, 'limpeza-arquivos:' || v_dia);
  end if;

  select * into v_config from interno.limpeza_config;
  if not v_ligada then
    if v_config.ligada then
      update interno.limpeza_config set ligada = false;
      perform interno.notificar(v_todos, 'recado', 'A limpeza dos dados foi desligada',
        'O banco voltou de uma cópia de segurança ou mudou de servidor. Nenhum dado é apagado até a equipe técnica conferir quem desistiu e ligar de novo.',
        null, 'limpeza-copia:' || v_dia);
      return jsonb_build_object('ligada', false, 'copia_restaurada', true, 'arquivos_parados', v_parados);
    end if;
    return jsonb_build_object('ligada', false, 'arquivos_parados', v_parados);
  end if;
  -- duas rodadas ao mesmo tempo passariam do limite
  if not pg_try_advisory_xact_lock(hashtext('comep:limpeza-dados')) then
    raise exception 'A limpeza dos dados já está rodando.' using errcode = 'P0001';
  end if;

  -- o limite é do dia: a segunda rodada do mesmo dia só completa o que falta
  v_vagas := v_config.por_dia - (
    select count(*) from interno.limpezas_dados l where interno.hoje_comep(l.criado_em) = interno.hoje_comep(v_agora));

  begin
    -- Os avisos de uma pessoa não dizem o nome: levam à ficha dela, e vão a quem responde aos pedidos dos titulares. Só o de todo mês de quem
    -- está seguro por uma guarda ou uma recusa vai também à equipe técnica, que é quem solta.
    -- A exclusão recusada: um aviso por recusa. Quem é avisado aqui está seguro, e por isso não sai nesta rodada.
    for v_caso in select r.pessoa_id, r.pedido_id, r.ficha from interno.limpeza_recusas_a_conferir() r loop
      begin
        perform interno.notificar(v_responde, 'recado', 'Exclusão recusada: confira',
          'Um pedido de exclusão desta pessoa foi recusado. Por segurança, os dados dela não são apagados até alguém conferir se a lei manda '
            || 'guardar. Veja a resposta dada e peça à equipe técnica para segurar ou liberar.',
          v_caso.ficha, 'limpeza-recusa:' || v_caso.pedido_id);
      exception when others then
        v_com_falha := v_com_falha || v_caso.pessoa_id;
        raise warning 'limpeza dos dados: um aviso de recusa falhou (%)', sqlstate;
      end;
    end loop;

    -- Quem deu um sinal de volta também é avisado, uma vez por retirada, sem esperar os 30 dias
    for v_caso in
      select r.pessoa_id, r.id as pedido_id, interno.limpeza_sinal_por_confirmar(r.pessoa_id) as sinal
      from interno.limpeza_fila(v_agora) f cross join lateral interno.limpeza_volta_por_confirmar(f.pessoa_id) r
    loop
      begin
        perform interno.notificar(array[v_caso.pessoa_id], 'recado', 'Os seus dados não vão ser apagados',
          'Você retirou o consentimento, mas depois houve um sinal de volta: ' || v_caso.sinal || '. Por isso, nada é apagado. Se ainda quiser '
            || 'sair, peça de novo em Meu perfil › Privacidade; se quer ficar, confirme com a secretaria.',
          '/meu-perfil/privacidade', 'limpeza-volta:' || v_caso.pedido_id);
      exception when others then
        v_com_falha := v_com_falha || v_caso.pessoa_id;
        raise warning 'limpeza dos dados: um aviso de volta falhou (%)', sqlstate;
      end;
    end loop;

    for v_caso in
      select f.pessoa_id, f.impedimentos, interno.limpeza_sinal_por_confirmar(f.pessoa_id) as volta from interno.limpeza_fila(v_agora) f
    loop
      begin
        if v_caso.impedimentos = '{}' then
          -- a chave é lida de novo a cada pessoa: desligada no meio, as que faltam ficam
          if v_apagadas < v_vagas and interno.limpeza_ligada() then
            perform interno.apagar_dados_da_pessoa(v_caso.pessoa_id);
            v_apagadas := v_apagadas + 1;
          end if;
        elsif v_caso.impedimentos && array['sem_retirada', 'desistiu', 'prazo', 'associado_ativo'] then
          null; -- ainda não é a hora, ou a pessoa ficou
        elsif 'voltou' = any (v_caso.impedimentos) and v_caso.volta is null then
          null; -- voltou, e a secretaria já confirmou com ela
        else
          v_presas := v_presas + 1;
          select string_agg(x.texto, ', ' order by x.ordem) into v_falta
          from (values (1, 'pedido_pendente', 'pedido sem resposta'), (2, 'divida', 'dívida, pagamento por conferir ou bens emprestados'),
                       (3, 'mandato', 'mandato em vigor'), (4, 'perfil', 'perfil de acesso'),
                       (5, 'guarda', 'dados guardados por um motivo da lei'), (6, 'recusa', 'exclusão recusada por conferir')) x (ordem, codigo, texto)
          where x.codigo = any (v_caso.impedimentos);
          perform interno.notificar(
            case when v_caso.impedimentos && array['guarda', 'recusa'] then v_todos else v_responde end, 'recado',
            case when v_caso.volta is null then 'Dados esperando para sair' else 'Confira se a pessoa ainda quer sair' end,
            case when v_caso.volta is null
                 then 'Já passaram os 30 dias da retirada do consentimento desta pessoa, mas os dados dela ainda não saíram. Falta resolver: ' || v_falta || '.'
                 else 'Esta pessoa retirou o consentimento, mas depois houve um sinal de volta: ' || v_caso.volta || '. Por segurança, os dados dela não '
                        || 'são apagados sozinhos. Se ela ainda quiser a exclusão, precisa pedir de novo.' || coalesce(' Falta também resolver: ' || v_falta || '.', '') end,
            '/ministros/' || v_caso.pessoa_id,
            case when v_caso.volta is null then 'limpeza-presa:' else 'limpeza-conferir:' end || left(v_dia, 7) || ':' || v_caso.pessoa_id);
        end if;
      exception when others then
        -- a pessoa ou o aviso dela falhou: os outros casos seguem. Só o código do erro: a mensagem pode trazer o dado
        v_com_falha := v_com_falha || v_caso.pessoa_id;
        raise warning 'limpeza dos dados: uma pessoa falhou (%)', sqlstate;
      end;
    end loop;
  exception when others then
    -- a fila não pôde ser lida: ninguém sai nesta rodada (o banco desfaz o que este bloco fez), e a falha é avisada
    v_parou := true;
    v_apagadas := 0;
    v_presas := 0;
    v_com_falha := '{}';
    raise warning 'limpeza dos dados: a rodada parou (%)', sqlstate;
  end;

  select count(distinct x.id) into v_falhas from unnest(v_com_falha) x (id);
  if v_parou or v_falhas > 0 then
    perform interno.notificar(v_todos, 'recado', 'A limpeza dos dados falhou',
      'A rotina que apaga os dados de quem retirou o consentimento não terminou'
        || case when v_parou then '' when v_falhas = 1 then ' para 1 pessoa' else ' para ' || v_falhas || ' pessoas' end
        || '. Ela tenta de novo amanhã. Se o aviso se repetir, chame a equipe técnica.',
      null, 'limpeza-falhou:' || v_dia);
  end if;

  return jsonb_build_object('ligada', true, 'apagadas', v_apagadas, 'falhas', v_falhas, 'presas', v_presas, 'arquivos_parados', v_parados)
    || case when v_parou then '{"parou": true}'::jsonb else '{}' end;
end;
$$;
comment on function interno.rodar_limpeza_dados() is
  'A rotina diária da limpeza dos dados de quem saiu (#97). Desligada, não apaga nada. Uma pessoa que falha não impede as outras, e a rodada que não consegue ler a fila avisa.';

-- ---------------------------------------------------------------------
-- 8. O ensaio, ligar e desligar (só o dono do banco)
-- ---------------------------------------------------------------------
create function interno.ensaiar_limpeza_dados(p_agora timestamptz default interno.limpeza_agora())
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with fila as materialized (select * from interno.limpeza_fila(p_agora)),
       prontas as (select * from fila where impedimentos = '{}')
  select jsonb_build_object(
    'ligada', interno.limpeza_ligada(),
    'por_dia', c.por_dia,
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
    -- quantas pessoas estão seguras por uma exclusão recusada; de quem: select * from interno.limpeza_recusas_a_conferir()
    'recusas_a_conferir', (select count(distinct r.pessoa_id) from interno.limpeza_recusas_a_conferir() r),
    -- quantas deram um sinal de volta e ainda não confirmaram: não saem sozinhas; quem e por quê: select * from interno.limpeza_voltas_a_conferir()
    'voltas_a_conferir', (select count(distinct v.pessoa_id) from interno.limpeza_voltas_a_conferir() v),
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
  update interno.limpeza_config set ligada = true, ligada_em = now(), marca = interno.marca_do_banco();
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
-- A limpeza volta desligada (a marca do banco e o gatilho de limpeza_config). Antes de ligar de novo: refazer as exclusões com a lista
-- guardada fora do banco e conferir as desistências feitas depois da cópia, que ela não tem.
create function interno.exclusoes_feitas()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('pessoa_id', x.id, 'em', x.em) order by x.em, x.id), '[]')
  from (
    select f.id, max(l.criado_em) as em
    from interno.limpezas_dados l cross join lateral unnest(interno.limpeza_fichas_de(l.pessoa_id)) f (id)
    group by f.id) x;
$$;
comment on function interno.exclusoes_feitas() is
  'A lista das limpezas feitas (#97), só com o código da ficha e a hora, para guardar fora do banco e refazer depois de restaurar uma cópia.';

-- Sem "true" no segundo valor, só conta e diz quem seria recusado, e por quê.
create function interno.refazer_exclusoes(p_lista jsonb, p_apagar boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item      record;
  v_impede    text[];
  v_refeitas  integer := 0;
  v_sem_dado  integer := 0;
  v_sumidas   integer := 0;
  v_recusadas jsonb := '[]';
  v_saiu      uuid[] := '{}';
begin
  if p_lista is null or jsonb_typeof(p_lista) <> 'array'
     or exists (select 1 from jsonb_array_elements(p_lista) x where x ->> 'pessoa_id' is null or x ->> 'em' is null) then
    raise exception 'Use a lista que interno.exclusoes_feitas() devolveu.' using errcode = 'P0001';
  end if;
  for v_item in
    select x.pessoa_id, max(x.em) as em from jsonb_to_recordset(p_lista) x (pessoa_id uuid, em timestamptz) group by 1
    -- a ficha de quem pediu a retirada primeiro: a da conta ligada a ela, que também está na lista, sai junto
    order by exists (
      select 1 from public.pedidos_titular t
      where t.pessoa_id = x.pessoa_id and t.tipo = 'retirada' and t.situacao = 'atendido' and t.arquivado_em is null) desc, 1
  loop
    if not exists (select 1 from public.pessoas p where p.id = v_item.pessoa_id) then
      v_sumidas := v_sumidas + 1;
      continue;
    end if;
    if v_item.pessoa_id = any (v_saiu) or interno.limpeza_dados_de(v_item.pessoa_id) = '{}' then
      v_sem_dado := v_sem_dado + 1;
      continue;
    end if;
    v_impede := interno.limpeza_impede_refazer(v_item.pessoa_id, v_item.em);
    if v_impede <> '{}' then
      -- confira na ficha, resolva e rode de novo
      v_recusadas := v_recusadas || jsonb_build_object('pessoa_id', v_item.pessoa_id, 'impedimentos', v_impede);
      continue;
    end if;
    if p_apagar then
      perform interno.apagar_dados_da_pessoa(v_item.pessoa_id, v_item.em);
    end if;
    v_refeitas := v_refeitas + 1;
    v_saiu := v_saiu || interno.limpeza_fichas_de(v_item.pessoa_id);
  end loop;
  return jsonb_build_object('ensaio', p_apagar is not true, case when p_apagar then 'refeitas' else 'a_refazer' end, v_refeitas, 'sem_dado', v_sem_dado, 'nao_encontradas', v_sumidas, 'recusadas', v_recusadas);
end;
$$;
comment on function interno.refazer_exclusoes(jsonb, boolean) is
  'Depois de restaurar uma cópia (#97), antes de reabrir o sistema e mesmo com a limpeza desligada: sem o segundo valor, só conta; com true, '
  'apaga de novo os dados de quem está na lista e podia sair na hora dela. Devolve quem não pôde, e por quê.';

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
             'limpeza_nasce_desligada', 'limpeza_agora', 'marca_do_banco', 'limpeza_ligada', 'limpeza_o_que_sai', 'limpeza_fichas_de',
             'limpeza_dados_de', 'limpeza_sinais_de_volta', 'limpeza_voltou', 'limpeza_conta_desde', 'limpeza_voltas_a_conferir', 'limpeza_volta_por_confirmar', 'limpeza_sinal_por_confirmar', 'limpeza_recusas_de', 'limpeza_presa_por', 'limpeza_impedimentos', 'segurar_limpeza', 'soltar_limpeza', 'limpeza_fila',
             'limpeza_recusas_a_conferir',
             'mascarar_limpeza_na_auditoria', 'limpeza_impede_refazer', 'apagar_dados_da_pessoa', 'limpeza_arquivos_de', 'limpeza_arquivos_parados', 'arquivos_da_limpeza', 'rodar_limpeza_dados', 'ensaiar_limpeza_dados',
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
