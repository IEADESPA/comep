-- =====================================================================
-- Perfis de acesso com data (issue #102; tela 32.3, aprovada em 22/12/2026, com as respostas P8, P9 e P10)
--
--   1. Todo perfil dado à mão (Presidência, Secretaria, Tesouraria e Conselho Fiscal) tem o último dia em que vale:
--      no máximo, o fim do mandato da diretoria (P8). Passou o dia, deixa de valer na hora: interno.tenho_perfil
--      confere a data em cada consulta. A rotina do dia só arruma a lista e avisa.
--   2. Quem já tinha perfil continua igual: esta migração não põe data em ninguém. A presidência marca até 31/01/2027, e
--      quem ficar sem data passa a valer até o fim do mandato, a partir de 01/02/2027 (P9).
--   3. Quem deixa o cargo tem 7 dias: sem decisão da presidência, o perfil dado à mão sai sozinho (P10). A presidência
--      pode marcar outra data, tirar antes ou dar de novo.
--   4. Havendo quem presida, pelo cargo ou na data, toda Presidência dada à mão que passou da data cai. Só quando não há
--      ninguém, uma continua, a dada por último (P10): interno.presidencia_de_reserva.
--      A exceção é a decisão da assembleia: quem ela tira de presidente ou de vice perde a Presidência na hora, também a dada à mão e a
--      sem data, mesmo que não fique ninguém (respostas de 31/12/2026). A tela avisa antes: interno.fica_sem_presidencia.
--   5. O Administrador técnico não tem data: só a IEADESPA dá e tira, pelo banco (decisões de 27 e 28/11/2026).
--   6. Ninguém muda a própria data, nem pelo fim do mandato de Configurações: interno.manter_a_propria_data.
--
-- O fim do mandato é o da diretoria registrada que está no cargo; sem ela, o de Configurações › Credencial. Sem nenhum dos
-- dois, a data vai no máximo a 1 ano: o uso não para à espera do registro da diretoria.
--
-- O site de antes funciona com este banco: dar_perfil sem a data dá até a data mais longe que pode.
-- As telas: src/telas/administracao/Acessos.tsx e o Início. O teste: testes/banco/perfis_com_data.test.ts.
-- =====================================================================

-- Esta migração troca funções que a da digital (#99) também muda. Aplicada depois dela, desfaria a mudança da outra sem dar erro: por isso
-- se recusa, antes de qualquer coisa.
do $$
begin
  if to_regprocedure('interno.falta_a_digital()') is not null then
    raise exception 'Nada foi mudado: os perfis com data (#102) têm de entrar antes da migração da digital (#99), que já está neste banco.';
  end if;
end;
$$;

-- As tabelas mudam por um instante. Se estiverem ocupadas, a migração desiste em 5 s, sem mudar nada, e é só repetir.
set local lock_timeout = '5s';


-- ---------------------------------------------------------------------
-- 1. As colunas, e os mandatos que já foram vistos
-- ---------------------------------------------------------------------
alter table public.perfis_acesso
  add column valido_ate date,
  add column motivo_data text check (motivo_data is null or length(trim(motivo_data)) between 3 and 500),
  add column saida_mandato_id uuid references public.mandatos (id),
  add column saida_revista boolean not null default false,
  add column data_antes_da_saida date,
  add column guardada_desde date,
  add constraint perfis_acesso_data_so_no_dado_a_mao
    check (valido_ate is null or perfil in ('presidencia', 'secretaria', 'tesouraria', 'conselho_fiscal'));
comment on column public.perfis_acesso.valido_ate is
  'O último dia em que o perfil dado à mão vale. Nulo: sem data (os perfis automáticos, o Administrador técnico e, até 31/01/2027, os de antes da #102).';
comment on column public.perfis_acesso.motivo_data is
  'Por que a data foi mudada (tela Perfis de acesso, ou a rotina). Fica na auditoria; a API não lê.';
comment on column public.perfis_acesso.saida_mandato_id is
  'O mandato que acabou e deu ao perfil os 7 dias. Nulo: a pessoa não deixou cargo com este perfil.';
comment on column public.perfis_acesso.saida_revista is
  'A presidência já decidiu depois da saída do cargo (marcou outra data).';
comment on column public.perfis_acesso.data_antes_da_saida is
  'A data que o perfil tinha antes dos 7 dias: volta se a pessoa continua no cargo (encerrou e registrou de novo).';
comment on column public.perfis_acesso.guardada_desde is
  'O dia em que a rotina viu a Presidência guardada, sem valer. Se voltar a valer, a rotina avisa e limpa.';
grant select (valido_ate) on public.perfis_acesso to authenticated;

alter table public.mandatos add column tirado_pela_assembleia_em timestamptz;
comment on column public.mandatos.tirado_pela_assembleia_em is
  'Quando foi registrado que a assembleia tirou a pessoa de presidente ou de vice. Nulo: não foi ela (renúncia, engano, fim do mandato). A API não lê.';

-- Cada mandato que acaba dá os 7 dias uma vez só: o perfil dado depois da saída já é decisão da presidência.
create table interno.mandatos_encerrados_vistos (
  mandato_id    uuid primary key references public.mandatos (id),
  criado_por    uuid default auth.uid(),
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
comment on table interno.mandatos_encerrados_vistos is
  'Os mandatos que acabaram e já passaram pela conta dos 7 dias dos perfis dados à mão (#102). Fora da API.';
select interno.aplicar_padroes('interno.mandatos_encerrados_vistos');
alter table interno.mandatos_encerrados_vistos enable row level security;
revoke all on interno.mandatos_encerrados_vistos from public, anon, authenticated;


-- ---------------------------------------------------------------------
-- 2. As contas: o fim do mandato, a data máxima e quando o perfil vale
-- ---------------------------------------------------------------------
create function interno.nome_do_cargo(p_cargo public.cargo)
returns text
language sql
immutable
set search_path = ''
set timezone to 'America/Belem'
as $$
  select case p_cargo
           when 'presidente' then 'presidente'
           when 'vice_presidente' then 'vice-presidente'
           when 'primeiro_secretario' then '1º secretário'
           when 'segundo_secretario' then '2º secretário'
           when 'primeiro_tesoureiro' then '1º tesoureiro'
           when 'segundo_tesoureiro' then '2º tesoureiro'
           when 'secretario_executivo' then 'secretário executivo'
           when 'conselheiro_fiscal' then 'conselheiro fiscal'
         end;
$$;

-- O fim do mandato que vale no dia: o da diretoria registrada; sem ela, o informado em Configurações › Credencial. O que já
-- passou não conta: é nulo, e não uma data vencida, que tiraria o perfil de todos de uma vez.
create function interno.fim_do_mandato_da_diretoria(p_dia date, p_informado date)
returns date
language sql
stable
set search_path = ''
set timezone to 'America/Belem'
as $$
  select coalesce(
    (select max(interno.fim_efetivo(m)) from public.mandatos m
      where m.arquivado_em is null and m.cargo <> 'conselheiro_fiscal' and p_dia between m.inicio and interno.fim_efetivo(m)),
    case when p_informado >= p_dia then p_informado end);
$$;

create function interno.fim_do_mandato_da_diretoria(p_dia date)
returns date
language sql
stable
set search_path = ''
set timezone to 'America/Belem'
as $$
  select interno.fim_do_mandato_da_diretoria(p_dia, (select c.fim_mandato from public.config_credencial c where c.id));
$$;

-- A data mais longe que se pode marcar. Sem mandato registrado, 1 ano.
create function interno.data_maxima_do_perfil(p_dia date)
returns date
language sql
stable
set search_path = ''
set timezone to 'America/Belem'
as $$
  select coalesce(interno.fim_do_mandato_da_diretoria(p_dia), (p_dia + interval '1 year')::date);
$$;

-- Um cargo em vigor já dá este perfil à pessoa no dia?
create function interno.cargo_da_o_perfil(p_pessoa_id uuid, p_perfil public.perfil_acesso, p_dia date)
returns boolean
language sql
stable
set search_path = ''
set timezone to 'America/Belem'
as $$
  select exists (
    select 1 from public.mandatos m
    where m.pessoa_id = p_pessoa_id and m.arquivado_em is null
      and p_dia between m.inicio and interno.fim_efetivo(m)
      and p_perfil = any (interno.perfis_do_cargo(m.cargo)));
$$;

-- Quem encerrou o mandato continua no mesmo cargo no dia (reeleito, ou encerrado e registrado de novo)?
create function interno.segue_no_cargo(p_mandato public.mandatos, p_dia date)
returns boolean
language sql
stable
set search_path = ''
set timezone to 'America/Belem'
as $$
  select exists (
    select 1 from public.mandatos m
    where m.pessoa_id = p_mandato.pessoa_id and m.cargo = p_mandato.cargo and m.arquivado_em is null
      and p_dia between m.inicio and interno.fim_efetivo(m));
$$;

-- Este mandato põe na Presidência alguém com login no dia? Sem login, ainda não dá perfis a ninguém.
create function interno.preside_pelo_cargo(p_mandato public.mandatos, p_dia date)
returns boolean
language sql
stable
set search_path = ''
set timezone to 'America/Belem'
as $$
  select p_mandato.arquivado_em is null
     and p_dia between p_mandato.inicio and interno.fim_efetivo(p_mandato)
     and 'presidencia' = any (interno.perfis_do_cargo(p_mandato.cargo))
     and exists (
       select 1
       from public.pessoas p
       join public.associados a on a.pessoa_id = p.id and a.arquivado_em is null and a.situacao = 'ativo'
       where p.id = p_mandato.pessoa_id and p.arquivado_em is null and p.usuario_id is not null);
$$;

create function interno.alguem_preside_pelo_cargo(p_dia date)
returns boolean
language sql
stable
set search_path = ''
set timezone to 'America/Belem'
as $$
  select exists (select 1 from public.mandatos m where interno.preside_pelo_cargo(m, p_dia));
$$;

-- O mandato de que a assembleia tirou a pessoa, já acabado no dia; nulo se ela não foi tirada. Só conta a decisão registrada de p_desde em
-- diante: a Presidência dada depois é decisão nova. Quem tem outro mandato que dá a Presidência e vai além da saída (reeleito, ou a posse
-- corrigida) não saiu, nem depois que o mandato novo acabar. Com o dia 'infinity', conta também a saída marcada para um dia que ainda vem.
create function interno.tirado_da_presidencia(p_pessoa_id uuid, p_desde timestamptz, p_dia date)
returns uuid
language sql
stable
set search_path = ''
set timezone to 'America/Belem'
as $$
  select m.id
  from public.mandatos m
  where m.pessoa_id = p_pessoa_id and m.arquivado_em is null and m.encerrado_em is not null
    and m.tirado_pela_assembleia_em >= p_desde and interno.fim_efetivo(m) < p_dia
    and not exists (
      select 1 from public.mandatos o
      where o.pessoa_id = m.pessoa_id and o.id <> m.id and o.arquivado_em is null
        and 'presidencia' = any (interno.perfis_do_cargo(o.cargo))
        and o.inicio <= least(p_dia, interno.fim_efetivo(o)) -- o desfeito antes de começar não conta
        and interno.fim_efetivo(o) >= m.encerrado_em)
  order by m.encerrado_em desc, m.id
  limit 1;
$$;

-- Com esta Presidência dada à mão, a pessoa consegue dar perfis no dia, se for preciso, mesmo passada a data? Tem login, não saiu do COMEP,
-- não é do Conselho Fiscal e a assembleia não a tirou do cargo.
create function interno.presidencia_que_conta(p_perfil public.perfis_acesso, p_dia date)
returns boolean
language sql
stable
set search_path = ''
set timezone to 'America/Belem'
as $$
  select p_perfil.perfil = 'presidencia' and p_perfil.arquivado_em is null
     and exists (select 1 from public.pessoas p where p.id = p_perfil.pessoa_id and p.arquivado_em is null and p.usuario_id is not null)
     and not interno.saiu_do_comep(p_perfil.pessoa_id)
     and not interno.cargo_da_o_perfil(p_perfil.pessoa_id, 'conselho_fiscal', p_dia)
     and interno.tirado_da_presidencia(p_perfil.pessoa_id, p_perfil.criado_em, p_dia) is null;
$$;

-- Quando nenhuma Presidência dada à mão está na data, a dada por último (no mesmo instante, o desempate é o id), entre as que contam. Com
-- alguém no cargo ela não vale, mas a linha fica guardada: se o cargo acabar sem ninguém, volta a valer (interno.presidencia_de_reserva).
create function interno.presidencia_guardada(p_dia date)
returns uuid
language sql
stable
set search_path = ''
set timezone to 'America/Belem'
as $$
  with quem as (
    select pa.id, pa.criado_em, coalesce(pa.valido_ate >= p_dia, true) as na_data
    from public.perfis_acesso pa
    where pa.perfil = 'presidencia' and pa.arquivado_em is null and interno.presidencia_que_conta(pa, p_dia)
  )
  select q.id from quem q
  where not exists (select 1 from quem where na_data)
  order by q.criado_em desc, q.id desc
  limit 1;
$$;

-- A única Presidência que vale depois da data: a guardada, enquanto ninguém preside pelo cargo. É uma conta, e não uma marca:
-- duas que vencem juntas, ou duas mudanças ao mesmo tempo, nunca deixam o COMEP sem ninguém.
create function interno.presidencia_de_reserva(p_dia date)
returns uuid
language sql
stable
set search_path = ''
set timezone to 'America/Belem'
as $$
  select interno.presidencia_guardada(p_dia) where not interno.alguem_preside_pelo_cargo(p_dia);
$$;

-- O perfil vale no dia? (o tirado, não; a Presidência de quem a assembleia tirou do cargo, não; o sem data, sim; o vencido, só a Presidência
-- de reserva)
create function interno.perfil_vale(p_perfil public.perfis_acesso, p_dia date)
returns boolean
language sql
stable
set search_path = ''
set timezone to 'America/Belem'
as $$
  select p_perfil.arquivado_em is null
     and (p_perfil.perfil <> 'presidencia' or interno.tirado_da_presidencia(p_perfil.pessoa_id, p_perfil.criado_em, p_dia) is null)
     and (p_perfil.valido_ate is null
          or p_perfil.valido_ate >= p_dia
          or (p_perfil.perfil = 'presidencia' and p_perfil.id is not distinct from interno.presidencia_de_reserva(p_dia)));
$$;


-- ---------------------------------------------------------------------
-- 3. Quem lê os perfis passa a olhar a data
--    (cada função é a que está no banco, com só o perfil_vale a mais)
-- ---------------------------------------------------------------------
-- O que a pessoa logada pode (todas as regras de acesso passam por aqui)
create or replace function interno.tenho_perfil(variadic p_perfis public.perfil_acesso[])
returns boolean
language sql
stable security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
  select exists (
    select 1
    from public.perfis_acesso pa
    join public.pessoas p on p.id = pa.pessoa_id
    where p.usuario_id = (select auth.uid())
      and p.arquivado_em is null
      and pa.arquivado_em is null
      and pa.perfil = any (p_perfis)
      -- o dado à mão vale até a data marcada (#102); a Presidência, mesmo sem data, só se a assembleia não tirou a pessoa do cargo
      and ((pa.valido_ate is null and pa.perfil <> 'presidencia') or interno.perfil_vale(pa, current_date))
      -- quem saiu do COMEP perde os perfis da diretoria e do Conselho Fiscal (o de ministro sai pelo gatilho)
      and not (pa.perfil in ('secretaria', 'tesouraria', 'presidencia', 'conselho_fiscal') and interno.saiu_do_comep(p.id))
      -- a igreja sem registro, ou suspensa há mais de 30 dias: o pastor presidente perde o perfil
      and not (pa.perfil = 'presidente_igreja' and interno.presidente_bloqueado(p.id))
  ) or exists (
    select 1
    from public.mandatos m
    join public.pessoas p on p.id = m.pessoa_id
    join public.associados a on a.pessoa_id = m.pessoa_id and a.arquivado_em is null and a.situacao = 'ativo'
    where p.usuario_id = (select auth.uid())
      and p.arquivado_em is null
      and m.arquivado_em is null
      and current_date between m.inicio and interno.fim_efetivo(m)
      and interno.perfis_do_cargo(m.cargo) && p_perfis
  );
$$;

-- O menu
create or replace function interno.meus_perfis()
returns text[]
language sql
stable security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
  select coalesce(array_agg(distinct x.perfil::text order by x.perfil::text), '{}')
  from (
    select pa.perfil
    from public.perfis_acesso pa
    join public.pessoas p on p.id = pa.pessoa_id
    where p.usuario_id = (select auth.uid()) and p.arquivado_em is null and pa.arquivado_em is null
      and interno.perfil_vale(pa, current_date)
      and not (pa.perfil in ('secretaria', 'tesouraria', 'presidencia', 'conselho_fiscal') and interno.saiu_do_comep(p.id))
      and not (pa.perfil = 'presidente_igreja' and interno.presidente_bloqueado(p.id))
    union
    select unnest(interno.perfis_do_cargo(m.cargo))
    from public.mandatos m
    join public.pessoas p on p.id = m.pessoa_id
    join public.associados a on a.pessoa_id = m.pessoa_id and a.arquivado_em is null and a.situacao = 'ativo'
    where p.usuario_id = (select auth.uid()) and p.arquivado_em is null and m.arquivado_em is null
      and current_date between m.inicio and interno.fim_efetivo(m)
  ) x
  where x.perfil is not null;
$$;

-- Quem recebe os avisos de cada perfil
create or replace function interno.pessoas_com_perfil(p_perfis public.perfil_acesso[])
returns uuid[]
language sql
stable security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
  select coalesce(array_agg(distinct pa.pessoa_id), '{}')
  from public.perfis_acesso pa
  join public.pessoas p on p.id = pa.pessoa_id and p.arquivado_em is null
  where pa.arquivado_em is null and pa.perfil = any (p_perfis) and interno.perfil_vale(pa, current_date);
$$;

-- Quem recebe os avisos de cada perfil, dado à mão ou pelo cargo, no dia
create or replace function interno.pessoas_com_perfil_ou_cargo_em(p_perfis public.perfil_acesso[], p_dia date)
returns uuid[]
language sql
stable security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
  select coalesce(array_agg(distinct x.pessoa_id), '{}')
  from (
    select pa.pessoa_id
    from public.perfis_acesso pa
    join public.pessoas p on p.id = pa.pessoa_id and p.arquivado_em is null
    where pa.arquivado_em is null and pa.perfil = any (p_perfis) and not interno.saiu_do_comep(pa.pessoa_id)
      and interno.perfil_vale(pa, p_dia)
    union all
    select m.pessoa_id
    from public.mandatos m
    join public.pessoas p on p.id = m.pessoa_id and p.arquivado_em is null
    join public.associados a on a.pessoa_id = m.pessoa_id and a.arquivado_em is null and a.situacao = 'ativo'
    where m.arquivado_em is null and p_dia between m.inicio and interno.fim_efetivo(m)
      and interno.perfis_do_cargo(m.cargo) && p_perfis
  ) x;
$$;

-- Os membros do Conselho Fiscal
create or replace function interno.membros_conselho_fiscal()
returns table(pessoa_id uuid, nome text)
language plpgsql
stable security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
begin
  if not (select interno.tenho_perfil('conselho_fiscal', 'tesouraria', 'presidencia')) then
    raise exception 'Sem permissão para ver os membros do Conselho Fiscal.' using errcode = '42501';
  end if;
  return query
  select p.id, p.nome
  from public.pessoas p
  where p.arquivado_em is null and p.id in (
    select pa.pessoa_id
    from public.perfis_acesso pa
    where pa.perfil = 'conselho_fiscal' and pa.arquivado_em is null and not interno.saiu_do_comep(pa.pessoa_id)
      and interno.perfil_vale(pa, current_date)
    union
    select m.pessoa_id
    from public.mandatos m
    join public.associados a on a.pessoa_id = m.pessoa_id and a.arquivado_em is null and a.situacao = 'ativo'
    where m.cargo = 'conselheiro_fiscal' and m.arquivado_em is null
      and current_date between m.inicio and interno.fim_efetivo(m)
  )
  order by p.nome, p.id;
end;
$$;

-- Quem tem poder de direção (a ficha e os códigos de acesso dele são da presidência)
create or replace function interno.tem_poder_de_direcao(p_pessoa_id uuid)
returns boolean
language sql
stable security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
  select exists (
    select 1 from public.perfis_acesso pa
    where pa.pessoa_id = p_pessoa_id and pa.arquivado_em is null
      and pa.perfil in ('secretaria', 'tesouraria', 'presidencia', 'admin_tecnico', 'conselho_fiscal')
      -- a Presidência guardada pode voltar a valer
      and (interno.perfil_vale(pa, current_date) or pa.id = interno.presidencia_guardada(current_date))
  ) or exists (
    select 1 from public.mandatos m
    where m.pessoa_id = p_pessoa_id and m.arquivado_em is null and interno.fim_efetivo(m) >= current_date
  );
$$;

-- O papel de quem confirma o pagamento, no recibo
create or replace function interno.papel_de_quem_recebe(p_pessoa_id uuid)
returns text
language sql
stable
set search_path = ''
set timezone to 'America/Belem'
as $$
  select coalesce(
    (select case m.cargo
              when 'primeiro_tesoureiro' then 'Tesoureiro do COMEP'
              when 'segundo_tesoureiro' then 'Segundo tesoureiro do COMEP'
              when 'presidente' then 'Presidente do COMEP'
              else 'Vice-presidente do COMEP'
            end
       from public.mandatos m
      where m.pessoa_id = p_pessoa_id and m.arquivado_em is null
        and m.cargo in ('primeiro_tesoureiro', 'segundo_tesoureiro', 'presidente', 'vice_presidente')
        and (now() at time zone 'America/Belem')::date between m.inicio and interno.fim_efetivo(m)
      order by array_position(array['primeiro_tesoureiro', 'segundo_tesoureiro', 'presidente', 'vice_presidente']::public.cargo[], m.cargo)
      limit 1),
    (select case when bool_or(pa.perfil = 'tesouraria') then 'Tesouraria do COMEP' else 'Presidência do COMEP' end
       from public.perfis_acesso pa
      where pa.pessoa_id = p_pessoa_id and pa.arquivado_em is null and pa.perfil in ('tesouraria', 'presidencia')
        and interno.perfil_vale(pa, current_date)
     having count(*) > 0)
  );
$$;

-- Quem recebe os avisos gerais do COMEP
create or replace function interno.pessoas_do_comep()
returns uuid[]
language sql
stable security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
  select coalesce(array_agg(distinct pa.pessoa_id), '{}')
  from public.perfis_acesso pa
  join public.pessoas p on p.id = pa.pessoa_id and p.arquivado_em is null
  where pa.arquivado_em is null and interno.perfil_vale(pa, current_date);
$$;

-- A posse: o perfil vencido não barra o cargo do outro lado (Conselho Fiscal × diretoria)
create or replace function interno.validar_mandato()
returns trigger
language plpgsql
set search_path = ''
set timezone to 'America/Belem'
as $$
declare
  v_fim date := interno.fim_efetivo(new);
  v_ocupados integer;
  v_vagas integer;
begin
  if new.arquivado_em is not null then
    return new;
  end if;
  -- registros ao mesmo tempo não passam juntos pela conferência das vagas
  perform pg_advisory_xact_lock(hashtext('comep: mandatos'));
  v_vagas := case when new.cargo = 'conselheiro_fiscal'
                  then (select c.membros_conselho_fiscal from public.config_assembleias c where c.id)
                  else 1 end;
  if tg_op = 'INSERT' and not exists (
    select 1 from public.associados a where a.pessoa_id = new.pessoa_id and a.arquivado_em is null and a.situacao = 'ativo'
  ) then
    raise exception 'Só associado ativo assume cargo.' using errcode = 'P0001';
  end if;
  -- encurtar um mandato (renúncia, desligamento, engano) nunca cria conflito: não reconta as vagas, que podem ter
  -- diminuído nas configurações depois da posse
  if tg_op = 'UPDATE' and new.pessoa_id = old.pessoa_id and new.cargo = old.cargo and new.inicio >= old.inicio
     and v_fim <= interno.fim_efetivo(old) then
    return new;
  end if;
  if tg_op = 'INSERT' and exists (
    select 1 from public.perfis_acesso pa
    where pa.pessoa_id = new.pessoa_id and pa.arquivado_em is null and interno.perfil_vale(pa, current_date)
      and ((new.cargo = 'conselheiro_fiscal' and pa.perfil in ('secretaria', 'tesouraria', 'presidencia'))
        or (new.cargo <> 'conselheiro_fiscal' and pa.perfil = 'conselho_fiscal'))
  ) then
    raise exception 'O Conselho Fiscal fiscaliza a diretoria: a pessoa já tem perfil do outro lado (Perfis de acesso).' using errcode = 'P0001';
  end if;
  if v_fim < new.inicio then
    return new; -- encerrado antes de começar (registro por engano): não ocupa a vaga
  end if;
  select count(*) into v_ocupados from public.mandatos m
  where m.cargo = new.cargo and m.id <> new.id and m.arquivado_em is null
    and m.inicio <= v_fim and interno.fim_efetivo(m) >= new.inicio;
  if v_ocupados >= v_vagas then
    if new.cargo = 'conselheiro_fiscal' then
      raise exception 'O Conselho Fiscal já tem % membros nesse período.', v_vagas using errcode = 'P0001';
    end if;
    raise exception 'O cargo já está ocupado nesse período.' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.mandatos m
    where m.pessoa_id = new.pessoa_id and m.id <> new.id and m.arquivado_em is null
      and m.inicio <= v_fim and interno.fim_efetivo(m) >= new.inicio
  ) then
    raise exception 'A mesma pessoa não acumula dois cargos (nem diretoria e Conselho Fiscal) no mesmo período.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;



-- ---------------------------------------------------------------------
-- 4. A trava do último perfil de Presidência
--    Além do que já conferia: a outra pessoa precisa ter login (também a do cargo) e o perfil na data, e duas retiradas ao mesmo tempo
--    passam uma de cada vez (a segunda já vê a primeira). Quem a assembleia tirou não conta, nem com a saída marcada para um dia que ainda
--    vem: até lá a pessoa preside, mas não tira a última que ficaria. E a dela, que já não vale, sai da lista sem esta conferência.
-- ---------------------------------------------------------------------
create or replace function interno.proteger_ultima_presidencia()
returns trigger
language plpgsql
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
begin
  if old.perfil = 'presidencia' and old.arquivado_em is null and new.arquivado_em is not null
     and interno.tirado_da_presidencia(old.pessoa_id, old.criado_em, current_date) is null then
    perform pg_advisory_xact_lock(hashtext('comep: perfis de acesso'));
    if not exists (
      select 1
      from public.perfis_acesso pa
      join public.pessoas p on p.id = pa.pessoa_id
      where pa.perfil = 'presidencia' and pa.arquivado_em is null and p.arquivado_em is null and pa.id <> old.id
        and p.usuario_id is not null
        and not interno.saiu_do_comep(p.id)
        and interno.perfil_vale(pa, current_date)
        and interno.tirado_da_presidencia(p.id, pa.criado_em, 'infinity') is null
    ) and not exists (
      select 1 from public.mandatos m
      where interno.preside_pelo_cargo(m, current_date) and interno.tirado_da_presidencia(m.pessoa_id, '-infinity', 'infinity') is null
    ) then
      raise exception 'Não é possível retirar o último perfil de Presidência: ninguém mais poderia conceder acessos.'
        using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;


-- ---------------------------------------------------------------------
-- 5. Dar (agora com a data), mudar a data e tirar
-- ---------------------------------------------------------------------
-- A data que a presidência marca: de hoje até o fim do mandato (sem ele, até 1 ano).
create function interno.conferir_data_do_perfil(p_ate date)
returns void
language plpgsql
stable
set search_path = ''
set timezone to 'America/Belem'
as $$
declare
  v_maxima date := interno.data_maxima_do_perfil(current_date);
begin
  if p_ate is null or p_ate < current_date or p_ate > v_maxima then
    raise exception 'Escolha uma data de hoje até %, %.', to_char(v_maxima, 'DD/MM/YYYY'),
      case when interno.fim_do_mandato_da_diretoria(current_date) is null
           then 'no máximo 1 ano, porque o fim do mandato ainda não está registrado'
           else 'o fim do mandato da diretoria' end
      using errcode = 'P0001';
  end if;
end;
$$;

-- Tira da lista o perfil que já não vale: venceu, passaram os 7 dias da saída do cargo, ou a assembleia tirou a pessoa da Presidência.
create function interno.arquivar_perfil_vencido(p_perfil public.perfis_acesso)
returns void
language plpgsql
set search_path = ''
set timezone to 'America/Belem'
as $$
declare
  v_motivo text;
begin
  select case when a.id is not null
              then format('Deixou o cargo de %s em %s, por decisão da assembleia: o perfil saiu na hora.', interno.nome_do_cargo(a.cargo),
                          to_char(a.encerrado_em, 'DD/MM/YYYY'))
              when p_perfil.saida_mandato_id is not null and not p_perfil.saida_revista
              then format('Deixou o cargo de %s em %s: o perfil saiu sozinho.', interno.nome_do_cargo(m.cargo),
                          to_char(coalesce(m.encerrado_em, m.fim), 'DD/MM/YYYY'))
              else format('A data era %s: o perfil saiu sozinho.', to_char(p_perfil.valido_ate, 'DD/MM/YYYY')) end
    into v_motivo
  from (select 1) um
  left join public.mandatos m on m.id = p_perfil.saida_mandato_id
  left join public.mandatos a
    on p_perfil.perfil = 'presidencia' and a.id = interno.tirado_da_presidencia(p_perfil.pessoa_id, p_perfil.criado_em, current_date);
  update public.perfis_acesso set arquivado_em = now(), motivo_retirada = v_motivo
  where id = p_perfil.id and arquivado_em is null;
exception when raise_exception then
  -- a trava do último perfil de Presidência (de quem perdeu o login, por exemplo): a linha fica, sem valer
  null;
end;
$$;

drop function public.dar_perfil(uuid, public.perfil_acesso, text);
drop function interno.dar_perfil(uuid, public.perfil_acesso, text);

-- Sem a data (o site de antes), vale até a data mais longe que pode.
create function interno.dar_perfil(p_pessoa_id uuid, p_perfil public.perfil_acesso, p_motivo text, p_ate date default null)
returns uuid
language plpgsql
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
declare
  v_eu     uuid := (select interno.minha_pessoa_id());
  v_motivo text := nullif(interno.sem_invisiveis(p_motivo), '');
  v_ate    date := coalesce(p_ate, interno.data_maxima_do_perfil(current_date));
  v_nome   text;
  v_login  uuid;
  v_quem   text;
  v_id     uuid;
  v_velho  public.perfis_acesso;
begin
  -- uma mudança de cada vez: quem esperou só segue se o perfil dele ainda vale
  perform pg_advisory_xact_lock(hashtext('comep: perfis de acesso'));
  -- quem não é da presidência recebe o mesmo erro, a pessoa existindo ou não
  if v_eu is null or not (select interno.tenho_perfil('presidencia')) then
    raise exception 'Só a presidência dá perfis de acesso.' using errcode = '42501';
  end if;
  if p_perfil = 'admin_tecnico' then
    raise exception 'O perfil Administrador técnico só a IEADESPA, que cuida do banco, dá.' using errcode = '42501';
  end if;
  if p_perfil is null or p_perfil not in ('secretaria', 'tesouraria', 'presidencia', 'conselho_fiscal') then
    raise exception 'Os perfis Ministro e Presidente de igreja vêm do cadastro de associado: não se dão por aqui.'
      using errcode = 'P0001';
  end if;
  if v_motivo is null or length(v_motivo) not between 3 and 500 then
    raise exception 'Escreva o motivo (de 3 a 500 letras): ele fica na auditoria.' using errcode = 'P0001';
  end if;
  perform interno.conferir_data_do_perfil(v_ate);

  select p.nome, p.usuario_id into v_nome, v_login
  from public.pessoas p
  where p.id = p_pessoa_id and p.arquivado_em is null;
  if v_nome is null or v_login is null then
    raise exception 'Escolha na lista uma pessoa que já tem acesso ao sistema.' using errcode = 'P0001';
  end if;

  -- o que venceu e a rotina do dia ainda não arrumou não impede de dar de novo, nem de dar o do outro lado
  for v_velho in
    select * from public.perfis_acesso pa
    where pa.pessoa_id = p_pessoa_id and pa.arquivado_em is null and not interno.perfil_vale(pa, current_date)
      and (pa.perfil = p_perfil or 'conselho_fiscal' in (pa.perfil, p_perfil))
  loop
    perform interno.arquivar_perfil_vencido(v_velho);
  end loop;
  if exists (
    select 1 from public.perfis_acesso pa
    where pa.pessoa_id = p_pessoa_id and pa.perfil = p_perfil and pa.arquivado_em is null
  ) then
    raise exception '% já tem o perfil %.', v_nome, interno.nome_do_perfil(p_perfil) using errcode = 'P0001';
  end if;

  -- os gatilhos de perfis_acesso conferem o resto: ninguém dá a si mesmo, só a associado ativo, Conselho Fiscal ×
  -- diretoria; e os códigos de acesso pendentes da pessoa são arquivados (S9-02)
  insert into public.perfis_acesso (pessoa_id, perfil, motivo, valido_ate)
  values (p_pessoa_id, p_perfil, v_motivo, v_ate)
  returning id into v_id;

  select p.nome into v_quem from public.pessoas p where p.id = v_eu;
  perform interno.notificar(
    array[p_pessoa_id],
    'recado',
    'Você recebeu o perfil ' || interno.nome_do_perfil(p_perfil),
    format('%s deu a você o perfil %s no sistema do COMEP, até %s. Se o menu ainda não mudou, feche e abra o sistema de novo.',
           coalesce(v_quem, 'A presidência'), interno.nome_do_perfil(p_perfil), to_char(v_ate, 'DD/MM/YYYY')),
    '/painel',
    'perfil:' || v_id::text,
    false,
    now(),
    v_eu
  );
  return v_id;
end;
$$;

create function public.dar_perfil(p_pessoa_id uuid, p_perfil public.perfil_acesso, p_motivo text, p_ate date default null)
returns uuid language sql security invoker set search_path = '' set timezone to 'America/Belem' as $$
  select interno.dar_perfil(p_pessoa_id, p_perfil, p_motivo, p_ate);
$$;

create function interno.mudar_data_do_perfil(p_perfil_id uuid, p_ate date, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
declare
  v_eu     uuid := (select interno.minha_pessoa_id());
  v_motivo text := nullif(interno.sem_invisiveis(p_motivo), '');
  v_linha  public.perfis_acesso;
begin
  -- uma mudança de cada vez: quem esperou só segue se o perfil dele ainda vale
  perform pg_advisory_xact_lock(hashtext('comep: perfis de acesso'));
  -- quem não é da presidência recebe o mesmo erro, a linha existindo ou não
  if v_eu is null or not (select interno.tenho_perfil('presidencia')) then
    raise exception 'Só a presidência muda a data dos perfis de acesso.' using errcode = '42501';
  end if;
  if v_motivo is null or length(v_motivo) not between 3 and 500 then
    raise exception 'Escreva o motivo (de 3 a 500 letras): ele fica na auditoria.' using errcode = 'P0001';
  end if;
  perform interno.conferir_data_do_perfil(p_ate);

  select * into v_linha from public.perfis_acesso where id = p_perfil_id for update;
  if v_linha.pessoa_id = v_eu then
    raise exception 'Ninguém muda a data do próprio perfil: outra pessoa da presidência precisa fazer isso.' using errcode = '42501';
  end if;
  if v_linha.perfil not in ('secretaria', 'tesouraria', 'presidencia', 'conselho_fiscal') then
    raise exception 'Só os perfis dados à mão pela presidência têm data.' using errcode = 'P0001';
  end if;
  if v_linha.id is null or not interno.perfil_vale(v_linha, current_date) or interno.saiu_do_comep(v_linha.pessoa_id) then
    raise exception 'Este perfil já não está valendo. Atualize a lista.' using errcode = 'P0001';
  end if;

  update public.perfis_acesso
  set valido_ate = p_ate, motivo_data = v_motivo, saida_revista = saida_mandato_id is not null
  where id = p_perfil_id;

  perform interno.notificar(
    array[v_linha.pessoa_id],
    'recado',
    'O seu perfil ' || interno.nome_do_perfil(v_linha.perfil) || ' tem data nova',
    'Agora ele vai até ' || to_char(p_ate, 'DD/MM/YYYY') || '.',
    '/painel',
    null,
    false,
    now(),
    v_eu
  );
end;
$$;

create function public.mudar_data_do_perfil(p_perfil_id uuid, p_ate date, p_motivo text)
returns void language sql security invoker set search_path = '' set timezone to 'America/Belem' as $$
  select interno.mudar_data_do_perfil(p_perfil_id, p_ate, p_motivo);
$$;

-- Tirar: a de 20261128150000, com a espera da vez (duas pessoas da presidência tirando uma à outra ao mesmo tempo) e a data
create or replace function interno.tirar_perfil(p_perfil_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
declare
  v_motivo text := nullif(interno.sem_invisiveis(p_motivo), '');
  v_linha  public.perfis_acesso;
begin
  perform pg_advisory_xact_lock(hashtext('comep: perfis de acesso'));
  -- quem não é da presidência recebe o mesmo erro, a linha existindo ou não
  if (select interno.minha_pessoa_id()) is null or not (select interno.tenho_perfil('presidencia')) then
    raise exception 'Só a presidência tira perfis de acesso.' using errcode = '42501';
  end if;
  if v_motivo is null or length(v_motivo) not between 3 and 500 then
    raise exception 'Escreva o motivo (de 3 a 500 letras): ele fica na auditoria.' using errcode = 'P0001';
  end if;

  select * into v_linha from public.perfis_acesso where id = p_perfil_id for update;
  -- a guardada não vale, mas pode voltar a valer: quem preside também a tira
  if not found or not (interno.perfil_vale(v_linha, current_date)
                       or v_linha.id is not distinct from interno.presidencia_guardada(current_date)) then
    raise exception 'Este perfil já não está valendo. Atualize a lista.' using errcode = 'P0001';
  end if;
  if v_linha.perfil in ('ministro', 'presidente_igreja') then
    raise exception 'Os perfis Ministro e Presidente de igreja vêm do cadastro de associado: não se tiram por aqui.'
      using errcode = 'P0001';
  end if;

  -- os gatilhos de perfis_acesso conferem o resto: o último perfil de Presidência não sai
  -- (proteger_ultima_presidencia), e o Administrador técnico só a IEADESPA tira (20261128101500)
  update public.perfis_acesso
  set arquivado_em = now(), motivo_retirada = v_motivo
  where id = p_perfil_id;
end;
$$;


-- ---------------------------------------------------------------------
-- 6. Quem deixa o cargo: 7 dias (P10)
-- ---------------------------------------------------------------------
-- Encerrar o mandato: a versão de 20261222120000_respostas_de_erro.sql, com duas mudanças. Grava quando foi a assembleia que tirou alguém de
-- presidente ou de vice (quem renuncia não foi tirado, ainda que escolha a assembleia); e confere a assembleia sempre que vier uma.
-- Se não ficar ninguém na Presidência, encerra do mesmo jeito: a tela avisa antes, com interno.fica_sem_presidencia (resposta de 31/12/2026).
-- Para passar a recusar, é aqui, antes do update.
create or replace function interno.encerrar_mandato(p_id uuid, p_data date, p_motivo text, p_encontro_id uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
declare
  v_eu uuid := (select interno.minha_pessoa_id());
  v_mandato public.mandatos;
begin
  select * into v_mandato from public.mandatos where id = p_id and arquivado_em is null for update;
  -- uma mudança por vez, na ordem do desligamento (o mandato, os mandatos, os perfis): sem isto, tirar o perfil de quem fica ao mesmo tempo
  -- que se registra a decisão da assembleia deixaria o COMEP sem ninguém na Presidência
  perform pg_advisory_xact_lock(hashtext('comep: mandatos'));
  perform pg_advisory_xact_lock(hashtext('comep: perfis de acesso'));
  if (v_mandato.pessoa_id = v_eu or (select interno.tenho_perfil('presidencia'))) is not true then
    raise exception 'Só a presidência (ou a própria pessoa, renunciando) encerra um mandato.' using errcode = '42501';
  end if;
  if v_mandato.id is null then
    raise exception 'Mandato não encontrado.' using errcode = 'P0001';
  end if;
  if v_mandato.encerrado_em is not null then
    raise exception 'Este mandato já foi encerrado.' using errcode = 'P0001';
  end if;
  if coalesce(trim(p_motivo), '') = '' then
    raise exception 'Informe o motivo (ex.: renúncia).' using errcode = 'P0001';
  end if;
  if p_data is null or p_data < v_mandato.inicio or p_data > v_mandato.fim then
    raise exception 'A data precisa estar dentro do mandato.' using errcode = 'P0001';
  end if;
  if (p_encontro_id is not null
      or (v_mandato.pessoa_id <> v_eu and v_mandato.cargo in ('presidente', 'vice_presidente', 'conselheiro_fiscal')
          and v_mandato.inicio < current_date))
     and not exists (
       select 1 from public.encontros e
       where e.id = p_encontro_id and e.tipo in ('ago', 'age') and e.instalada_em is not null and e.arquivado_em is null
     ) then
    raise exception 'Tirar alguém do cargo de presidente, vice ou do Conselho Fiscal pede a assembleia (instalada) que tratou disso. Renúncia: a própria pessoa encerra.'
      using errcode = 'P0001';
  end if;
  update public.mandatos
  set encerrado_em = p_data,
      motivo_encerramento = trim(p_motivo) || case when p_encontro_id is not null then ' (assembleia registrada no sistema)' else '' end,
      tirado_pela_assembleia_em = case when p_encontro_id is not null and v_mandato.pessoa_id <> v_eu
                                        and v_mandato.cargo in ('presidente', 'vice_presidente') then now() end
  where id = p_id;
end;
$$;

-- Encerrando este mandato nesta data, o COMEP fica sem ninguém na Presidência? A tela pergunta antes de confirmar. Na saída com data que já
-- passou, conta quem preside hoje. Quem é tirado pela assembleia leva junto a Presidência dada à mão; quem renuncia, não.
create function interno.fica_sem_presidencia(p_mandato_id uuid, p_data date)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
declare
  v_eu      uuid := (select interno.minha_pessoa_id());
  v_dia     date := greatest(p_data, current_date);
  v_mandato public.mandatos;
begin
  select * into v_mandato from public.mandatos where id = p_mandato_id and arquivado_em is null;
  if (v_mandato.pessoa_id = v_eu or (select interno.tenho_perfil('presidencia'))) is not true then
    raise exception 'Só a presidência (ou a própria pessoa, renunciando) encerra um mandato.' using errcode = '42501';
  end if;
  if v_mandato.id is null then
    raise exception 'Mandato não encontrado.' using errcode = 'P0001';
  end if;
  return 'presidencia' = any (interno.perfis_do_cargo(v_mandato.cargo))
     and not exists (select 1 from public.mandatos m where m.id <> v_mandato.id and interno.preside_pelo_cargo(m, v_dia))
     and not exists (
       select 1 from public.perfis_acesso pa
       where interno.presidencia_que_conta(pa, v_dia)
         and (pa.pessoa_id <> v_mandato.pessoa_id or v_mandato.pessoa_id = v_eu or v_mandato.inicio >= current_date));
end;
$$;

create function public.fica_sem_presidencia(p_mandato_id uuid, p_data date)
returns boolean language sql stable security invoker set search_path = '' set timezone to 'America/Belem' as $$
  select interno.fica_sem_presidencia(p_mandato_id, p_data);
$$;

-- Os 7 dias contam da saída. Registrada depois do dia (ou vista com atraso), contam de quando o sistema soube: sempre há
-- uma semana para a pessoa saber e a presidência decidir. Aqui só se marca a data; os avisos vão com a rotina do dia, para quem
-- só troca de cargo não receber um aviso falso.
create function interno.dar_os_7_dias(p_mandato public.mandatos, p_hoje date)
returns void
language plpgsql
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
declare
  v_saida date := coalesce(p_mandato.encerrado_em, p_mandato.fim);
  v_ate   date := case when p_hoje > v_saida + 1 then p_hoje else v_saida end + 7;
begin
  -- o já visto não conta de novo, a não ser o reaberto pelo banco e encerrado outra vez antes do fim: é outra saída
  insert into interno.mandatos_encerrados_vistos (mandato_id) values (p_mandato.id)
  on conflict (mandato_id) do update set atualizado_em = now() where p_mandato.fim >= p_hoje;
  if not found -- já visto
     or (p_mandato.criado_em at time zone 'America/Belem')::date > p_mandato.fim -- lançado já acabado: é história, e não uma saída
     or interno.saiu_do_comep(p_mandato.pessoa_id) -- os perfis dados à mão já saíram na hora (20261127160000)
     or interno.segue_no_cargo(p_mandato, p_hoje) then
    return;
  end if;
  update public.perfis_acesso
  set valido_ate = least(coalesce(valido_ate, v_ate), v_ate), saida_mandato_id = p_mandato.id, saida_revista = false,
      data_antes_da_saida = case when saida_mandato_id is null or saida_revista then valido_ate else data_antes_da_saida end,
      motivo_data = format('Deixou o cargo de %s em %s.', interno.nome_do_cargo(p_mandato.cargo), to_char(v_saida, 'DD/MM/YYYY'))
  where id in (
    select pa.id from public.perfis_acesso pa
    where pa.pessoa_id = p_mandato.pessoa_id and pa.arquivado_em is null
      and pa.perfil in ('secretaria', 'tesouraria', 'presidencia', 'conselho_fiscal')
      and interno.perfil_vale(pa, p_hoje)
      -- outro cargo em vigor já dá o mesmo perfil (de 1º para 2º tesoureiro)
      and not interno.cargo_da_o_perfil(pa.pessoa_id, pa.perfil, p_hoje)
    for update nowait);
exception when lock_not_available then
  -- alguém está mexendo no perfil neste instante: o mandato não fica como visto, e a próxima rotina do dia dá os 7 dias
  null;
end;
$$;

create function interno.ao_encerrar_mandato()
returns trigger
language plpgsql
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
begin
  perform interno.dar_os_7_dias(new, current_date);
  return null;
end;
$$;

-- O encerrado para um dia que ainda vem fica para a rotina, no dia
create trigger dar_os_7_dias_ao_encerrar
  after update of encerrado_em on public.mandatos
  for each row
  when (old.encerrado_em is null and new.encerrado_em <= interno.hoje_comep() and new.arquivado_em is null)
  execute function interno.ao_encerrar_mandato();

-- Quem deixou o cargo antes desta migração continua como está: nada muda no dia da publicação
insert into interno.mandatos_encerrados_vistos (mandato_id)
select m.id from public.mandatos m where interno.fim_efetivo(m) < current_date;


-- ---------------------------------------------------------------------
-- 7. A rotina do dia (chamada por interno.gerar_avisos_do_dia_em, uma vez por dia)
-- ---------------------------------------------------------------------
create function interno.cuidar_dos_perfis(p_hoje date, p_quando timestamptz)
returns integer
language plpgsql
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
declare
  -- o último dia para a presidência marcar a data de quem não tem (P9)
  c_marcar_ate constant date := date '2027-01-31';
  v_sub     text := coalesce(current_setting('request.jwt.claim.sub', true), '');
  v_claims  text := coalesce(current_setting('request.jwt.claims', true), '');
  v_mandato public.mandatos;
  v_linha   public.perfis_acesso;
  v_nome    text;
  v_perfil  text;
  v_cargo   text;
  v_ate     text;
  v_fica    boolean;
  v_dias    integer;
  v_quando  text;
  v_criadas integer := 0;
begin
  perform pg_advisory_xact_lock(hashtext('comep: perfis de acesso'));
  -- a rotina roda na primeira visita do dia, de quem for: na auditoria, quem mudou foi o sistema, e não essa pessoa
  perform set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '', true);

  -- 0. Quem encerrou o mandato e continua no cargo, ou em outro que dá o mesmo perfil, não saiu: a data de antes volta
  update public.perfis_acesso pa
  set valido_ate = pa.data_antes_da_saida, data_antes_da_saida = null, saida_mandato_id = null,
      motivo_data = 'Continua no cargo: a data é a de antes.'
  from public.mandatos m
  where m.id = pa.saida_mandato_id and pa.arquivado_em is null and not pa.saida_revista
    and (interno.segue_no_cargo(m, p_hoje) or interno.cargo_da_o_perfil(pa.pessoa_id, pa.perfil, p_hoje));

  -- 1. Quem ficou sem data passa a valer até o fim do mandato (P9)
  if p_hoje > c_marcar_ate then
    update public.perfis_acesso
    set valido_ate = interno.data_maxima_do_perfil(p_hoje),
        motivo_data = 'Sem data marcada até ' || to_char(c_marcar_ate, 'DD/MM/YYYY') || ': '
          || case when interno.fim_do_mandato_da_diretoria(p_hoje) is null then 'vale 1 ano, sem o fim do mandato registrado.'
                  else 'vale até o fim do mandato.' end
    where arquivado_em is null and valido_ate is null
      and perfil in ('secretaria', 'tesouraria', 'presidencia', 'conselho_fiscal');
  end if;

  -- 2. O que venceu, ou a assembleia tirou, sai da lista (já não valia). A Presidência guardada fica, sem valer, para o dia em que faltar alguém
  for v_linha in
    select * from public.perfis_acesso pa
    where pa.arquivado_em is null and (pa.valido_ate < p_hoje or pa.perfil = 'presidencia') and not interno.perfil_vale(pa, p_hoje)
      and pa.id is distinct from interno.presidencia_guardada(p_hoje)
    for update skip locked
  loop
    -- a decisão da assembleia: a pessoa e a presidência sabem pelo sino (quem saiu do COMEP já perdeu o perfil na hora, e não chega aqui)
    select interno.nome_do_cargo(m.cargo), p.nome into v_cargo, v_nome
    from public.mandatos m
    join public.pessoas p on p.id = m.pessoa_id
    where v_linha.perfil = 'presidencia' and m.id = interno.tirado_da_presidencia(v_linha.pessoa_id, v_linha.criado_em, p_hoje);
    if found then
      v_criadas := v_criadas
        + interno.notificar(
            array[v_linha.pessoa_id], 'recado', 'Você deixou o cargo de ' || v_cargo,
            'O perfil Presidência saiu com a decisão da assembleia; você continua como ministro.',
            '/painel', 'perfil-assembleia:' || v_linha.id, false, p_quando)
        + interno.notificar(
            array_remove(interno.pessoas_com_perfil_ou_cargo_em(array['presidencia']::public.perfil_acesso[], p_hoje), v_linha.pessoa_id),
            'recado', format('%s deixou o cargo de %s', v_nome, v_cargo), 'O perfil Presidência dele saiu com a decisão da assembleia.',
            '/acessos', 'perfil-assembleia-presidencia:' || v_linha.id, false, p_quando);
    end if;
    perform interno.arquivar_perfil_vencido(v_linha);
  end loop;
  -- a guardada que voltou a valer: a presidência (com quem a tem) e a secretaria, que registra a diretoria, sabem
  for v_linha in
    select * from public.perfis_acesso pa
    where pa.arquivado_em is null and pa.guardada_desde is not null and interno.perfil_vale(pa, p_hoje)
  loop
    select p.nome into v_nome from public.pessoas p where p.id = v_linha.pessoa_id;
    v_criadas := v_criadas + interno.notificar(
      interno.pessoas_com_perfil_ou_cargo_em(array['presidencia', 'secretaria']::public.perfil_acesso[], p_hoje), 'recado',
      format('O perfil Presidência de %s voltou a valer', v_nome),
      'Ninguém preside pelo cargo. Ele vale até outra pessoa da Presidência entrar no sistema.',
      '/diretoria', 'perfil-guardada:' || v_linha.id || ':' || v_linha.guardada_desde, false, p_quando);
    update public.perfis_acesso set guardada_desde = null where id = v_linha.id;
  end loop;
  update public.perfis_acesso pa set guardada_desde = p_hoje
  where pa.id = interno.presidencia_guardada(p_hoje) and pa.guardada_desde is null and not interno.perfil_vale(pa, p_hoje);

  -- 3. Os mandatos que acabaram: os 7 dias
  for v_mandato in
    select * from public.mandatos m
    where m.arquivado_em is null and interno.fim_efetivo(m) < p_hoje
      and not exists (select 1 from interno.mandatos_encerrados_vistos v where v.mandato_id = m.id)
    order by m.fim, m.id
  loop
    perform interno.dar_os_7_dias(v_mandato, p_hoje);
  end loop;

  -- 4. Quem deixou o cargo e a Presidência que continua depois da data: cada um é avisado uma vez. Roda todo dia, e quem entra
  --    depois na presidência também sabe que o ex-presidente ainda tem o perfil
  for v_linha in
    select * from public.perfis_acesso pa
    where pa.arquivado_em is null and interno.perfil_vale(pa, p_hoje) and not interno.saiu_do_comep(pa.pessoa_id)
      and (pa.valido_ate < p_hoje
           or (pa.saida_mandato_id is not null and (not pa.saida_revista or pa.perfil = 'presidencia')))
      and not interno.cargo_da_o_perfil(pa.pessoa_id, pa.perfil, greatest(pa.valido_ate, p_hoje) + 1) -- o cargo continua dando
    order by pa.valido_ate, pa.id
  loop
    v_fica := v_linha.valido_ate < p_hoje or interno.perfil_vale(v_linha, v_linha.valido_ate + 1);
    v_perfil := interno.nome_do_perfil(v_linha.perfil);
    v_ate := to_char(v_linha.valido_ate, 'DD/MM/YYYY');
    select p.nome into v_nome from public.pessoas p where p.id = v_linha.pessoa_id;
    select interno.nome_do_cargo(m.cargo) into v_cargo from public.mandatos m where m.id = v_linha.saida_mandato_id;
    if not v_fica and not v_linha.saida_revista then
      v_criadas := v_criadas + interno.notificar(
        array[v_linha.pessoa_id], 'recado', 'Você deixou o cargo de ' || v_cargo,
        format('O perfil %s sai em %s', v_perfil, v_ate)
          || case when exists (select 1 from public.associados a
                               where a.pessoa_id = v_linha.pessoa_id and a.arquivado_em is null and a.situacao = 'ativo')
                  then '; você continua como ministro.' else '.' end,
        '/painel', 'perfil-saida:' || v_linha.id || ':' || v_linha.saida_mandato_id, false, p_quando);
    end if;
    v_criadas := v_criadas + interno.notificar(
      array_remove(interno.pessoas_com_perfil_ou_cargo_em(array['presidencia']::public.perfil_acesso[], p_hoje), v_linha.pessoa_id),
      'recado',
      case when v_cargo is null then format('O perfil %s de %s passou da data', v_perfil, v_nome)
           else format('%s deixou o cargo de %s', v_nome, v_cargo) end,
      case when not v_fica then format('O perfil %s, dado à mão, sai sozinho em %s.', v_perfil, v_ate)
           else format('A data era %s. Ele continua até outra pessoa da Presidência entrar no sistema.', v_ate) end,
      '/acessos?perfil=' || v_linha.id,
      'perfil-saida-presidencia:' || v_linha.id || coalesce(':' || v_linha.saida_mandato_id, ''), false, p_quando);
  end loop;

  -- 5. Os que vencem em até 7 dias: a pessoa e a presidência são avisadas, uma vez
  for v_linha in
    select * from public.perfis_acesso pa
    where pa.arquivado_em is null and pa.valido_ate between p_hoje and p_hoje + 7
      and (pa.saida_mandato_id is null or pa.saida_revista) -- quem deixou o cargo já foi avisado
      and not interno.saiu_do_comep(pa.pessoa_id)
      and not interno.perfil_vale(pa, pa.valido_ate + 1) -- a Presidência de reserva não sai
      and not interno.cargo_da_o_perfil(pa.pessoa_id, pa.perfil, pa.valido_ate + 1) -- o cargo continua dando
    order by pa.valido_ate, pa.id
  loop
    v_dias := v_linha.valido_ate - p_hoje;
    v_quando := case v_dias when 0 then 'hoje' when 1 then 'amanhã' else 'em ' || v_dias || ' dias' end;
    v_perfil := interno.nome_do_perfil(v_linha.perfil);
    select p.nome into v_nome from public.pessoas p where p.id = v_linha.pessoa_id;
    v_criadas := v_criadas
      + interno.notificar(
          array[v_linha.pessoa_id], 'recado',
          format('O seu perfil %s vai até %s', v_perfil, to_char(v_linha.valido_ate, 'DD/MM/YYYY')),
          'Precisa de mais tempo? Fale com a presidência.',
          '/painel', 'perfil-vence:' || v_linha.id || ':' || v_linha.valido_ate, false, p_quando)
      + interno.notificar(
          array_remove(interno.pessoas_com_perfil_ou_cargo_em(array['presidencia']::public.perfil_acesso[], p_hoje), v_linha.pessoa_id),
          'recado', format('O perfil de %s vence %s', v_nome, v_quando),
          format('%s, até %s. A pessoa também foi avisada.', v_perfil, to_char(v_linha.valido_ate, 'DD/MM/YYYY')),
          '/acessos?perfil=' || v_linha.id, 'perfil-vence-presidencia:' || v_linha.id || ':' || v_linha.valido_ate, false, p_quando);
  end loop;

  perform set_config('request.jwt.claim.sub', v_sub, true), set_config('request.jwt.claims', v_claims, true);
  return v_criadas;
end;
$$;


-- Quem ficar sem data vai até o fim do mandato (P9), e a secretaria e a presidência podem mudar esse fim em Configurações
-- (corrigir a data ou registrar a posse). Para ninguém esticar o próprio perfil assim: se a mudança der mais tempo a quem
-- a fez, o perfil dele, ainda sem data, fica com a que teria antes. O dos outros acompanha; a data já marcada não muda.
create function interno.manter_a_propria_data()
returns trigger
language plpgsql
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
declare
  v_dia    constant date := greatest(current_date, date '2027-02-01'); -- quando o sem data ganha a data
  v_1_ano  constant date := v_dia + interval '1 year';
  v_antes  constant date := coalesce(interno.fim_do_mandato_da_diretoria(v_dia, old.fim_mandato), v_1_ano);
  v_depois constant date := coalesce(interno.fim_do_mandato_da_diretoria(v_dia, new.fim_mandato), v_1_ano);
begin
  if v_depois > v_antes then
    update public.perfis_acesso
    set valido_ate = v_antes, motivo_data = 'Mudou o fim do mandato em Configurações: a data do próprio perfil não muda junto.'
    where pessoa_id = (select interno.minha_pessoa_id()) and arquivado_em is null and valido_ate is null
      and perfil in ('secretaria', 'tesouraria', 'presidencia', 'conselho_fiscal');
  end if;
  return null;
end;
$$;

create trigger manter_a_propria_data
  after update of fim_mandato on public.config_credencial
  for each row
  when (old.fim_mandato is distinct from new.fim_mandato)
  execute function interno.manter_a_propria_data();


-- ---------------------------------------------------------------------
-- 8. O que a tela e o Início mostram (só a presidência)
-- ---------------------------------------------------------------------
create function interno.prazos_dos_perfis()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
declare
  c_marcar_ate constant date := date '2027-01-31';
begin
  if not (select interno.tenho_perfil('presidencia')) then
    raise exception 'Só a presidência vê a data dos perfis de acesso.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'hoje', current_date,
    'marcar_ate', c_marcar_ate,
    'fim_do_mandato', interno.fim_do_mandato_da_diretoria(current_date),
    'data_maxima', interno.data_maxima_do_perfil(current_date),
    -- a data de quem ficar sem data, e se ela é o fim do mandato
    'sem_data_ate', interno.data_maxima_do_perfil(greatest(current_date, c_marcar_ate + 1)),
    'sem_data_no_mandato', interno.fim_do_mandato_da_diretoria(greatest(current_date, c_marcar_ate + 1)) is not null,
    'perfis', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', pa.id,
               'pessoa_id', pa.pessoa_id,
               'nome', p.nome,
               'perfil', pa.perfil,
               'valido_ate', pa.valido_ate,
               -- chega a data, e o acesso continua: a Presidência de reserva, ou o cargo em vigor que dá o mesmo perfil
               'nao_sai', pa.valido_ate is not null
                 and (interno.perfil_vale(pa, greatest(pa.valido_ate, current_date) + 1)
                      or interno.cargo_da_o_perfil(pa.pessoa_id, pa.perfil, greatest(pa.valido_ate, current_date) + 1)),
               -- não vale: fica guardada para o dia em que ninguém presidir pelo cargo
               'guardada', not interno.perfil_vale(pa, current_date),
               'deixou', case when m.id is not null and not pa.saida_revista and not interno.segue_no_cargo(m, current_date)
                                   and not interno.cargo_da_o_perfil(pa.pessoa_id, pa.perfil, current_date)
                              then jsonb_build_object('cargo', interno.nome_do_cargo(m.cargo), 'em', coalesce(m.encerrado_em, m.fim)) end
             ) order by pa.valido_ate nulls last, p.nome, pa.id)
      from public.perfis_acesso pa
      join public.pessoas p on p.id = pa.pessoa_id and p.arquivado_em is null
      left join public.mandatos m on m.id = pa.saida_mandato_id
      where pa.perfil in ('secretaria', 'tesouraria', 'presidencia', 'conselho_fiscal')
        and (interno.perfil_vale(pa, current_date) or pa.id = interno.presidencia_guardada(current_date))
        and not interno.saiu_do_comep(pa.pessoa_id)
    ), '[]'::jsonb)
  );
end;
$$;

create function public.prazos_dos_perfis()
returns jsonb language sql stable security invoker set search_path = '' set timezone to 'America/Belem' as $$
  select interno.prazos_dos_perfis();
$$;


-- ---------------------------------------------------------------------
-- 9. Quem executa
-- ---------------------------------------------------------------------
revoke all on function interno.nome_do_cargo(public.cargo) from public;
revoke all on function interno.fim_do_mandato_da_diretoria(date, date) from public;
revoke all on function interno.fim_do_mandato_da_diretoria(date) from public;
revoke all on function interno.data_maxima_do_perfil(date) from public;
revoke all on function interno.segue_no_cargo(public.mandatos, date) from public;
revoke all on function interno.preside_pelo_cargo(public.mandatos, date) from public;
revoke all on function interno.alguem_preside_pelo_cargo(date) from public;
revoke all on function interno.tirado_da_presidencia(uuid, timestamptz, date) from public;
revoke all on function interno.presidencia_que_conta(public.perfis_acesso, date) from public;
revoke all on function interno.presidencia_guardada(date) from public;
revoke all on function interno.presidencia_de_reserva(date) from public;
revoke all on function interno.perfil_vale(public.perfis_acesso, date) from public;
revoke all on function interno.cargo_da_o_perfil(uuid, public.perfil_acesso, date) from public;
revoke all on function interno.conferir_data_do_perfil(date) from public;
revoke all on function interno.arquivar_perfil_vencido(public.perfis_acesso) from public;
revoke all on function interno.dar_os_7_dias(public.mandatos, date) from public;
revoke all on function interno.ao_encerrar_mandato() from public;
revoke all on function interno.cuidar_dos_perfis(date, timestamptz) from public;
revoke all on function interno.manter_a_propria_data() from public;

revoke all on function interno.dar_perfil(uuid, public.perfil_acesso, text, date) from public;
grant execute on function interno.dar_perfil(uuid, public.perfil_acesso, text, date) to authenticated;
revoke all on function public.dar_perfil(uuid, public.perfil_acesso, text, date) from public, anon;
grant execute on function public.dar_perfil(uuid, public.perfil_acesso, text, date) to authenticated;

revoke all on function interno.mudar_data_do_perfil(uuid, date, text) from public;
grant execute on function interno.mudar_data_do_perfil(uuid, date, text) to authenticated;
revoke all on function public.mudar_data_do_perfil(uuid, date, text) from public, anon;
grant execute on function public.mudar_data_do_perfil(uuid, date, text) to authenticated;

revoke all on function interno.prazos_dos_perfis() from public;
grant execute on function interno.prazos_dos_perfis() to authenticated;
revoke all on function public.prazos_dos_perfis() from public, anon;
grant execute on function public.prazos_dos_perfis() to authenticated;

revoke all on function interno.fica_sem_presidencia(uuid, date) from public;
grant execute on function interno.fica_sem_presidencia(uuid, date) to authenticated;
revoke all on function public.fica_sem_presidencia(uuid, date) from public, anon;
grant execute on function public.fica_sem_presidencia(uuid, date) to authenticated;
