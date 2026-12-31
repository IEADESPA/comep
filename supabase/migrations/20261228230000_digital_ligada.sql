-- =====================================================================
-- A DIGITAL OU O ROSTO DO APARELHO PARA QUEM TEM PERFIL DE ACESSO (issue #99, tela 23.10)
--
-- Quem tem perfil de acesso, e quem preside uma igreja, passa a confirmar a entrada com a digital ou o rosto (a chave de acesso
-- do aparelho, guardada pela Auth do Supabase). O ministro comum continua entrando só com o e-mail e a senha.
--
-- Nasce DESLIGADA: enquanto ninguém rodar interno.ligar_digital(), nada muda na entrada de ninguém. Ligada, há um prazo de 30
-- dias para cadastrar (P5); durante ele, a senha basta. Depois dele, sem a digital, a pessoa entra só como ministro: o perfil
-- não é tirado e volta na hora do cadastro. A regra vale aqui, nas funções de que todas as políticas dependem, e não só na tela.
--
-- Ligar:    select interno.ligar_digital('<quem liga>');      Desligar na hora: select interno.desligar_digital('<quem desliga>');
-- As duas são do dono do banco. O roteiro está em docs/digital.md.
-- =====================================================================
set lock_timeout = '5s';

-- ---------------------------------------------------------------------
-- 1. As tabelas
-- ---------------------------------------------------------------------
create table public.config_digital (
  id            boolean primary key default true check (id),
  ligada_em     timestamptz,
  prazo_ate     date,
  mudada_por    text check (char_length(mudada_por) <= 120),
  falhou_em     timestamptz,
  falha         text,
  criado_por    uuid default auth.uid(),
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint config_digital_ligada_com_prazo check ((ligada_em is null) = (prazo_ate is null))
);
comment on table public.config_digital is
  'A digital obrigatória para quem tem perfil de acesso (uma linha só). Sem ligada_em, está desligada e nada muda na entrada (#99).';
comment on column public.config_digital.prazo_ate is 'O último dia em que quem ainda não cadastrou a digital entra só com a senha.';
comment on column public.config_digital.mudada_por is 'Quem ligou ou desligou por último. É comando do dono do banco, sem login: sem isto, a auditoria não diria quem foi.';
comment on column public.config_digital.falha is
  'O último erro dos gatilhos da digital nas tabelas da Auth: onde foi e o código, sem dado de ninguém. Vai à auditoria no máximo uma vez por dia.';
select interno.aplicar_padroes('public.config_digital');
insert into public.config_digital (id) values (true);

create table public.digitais (
  id             uuid primary key default gen_random_uuid(),
  pessoa_id      uuid not null references public.pessoas (id),
  chave_id       uuid not null unique,
  aparelho       text not null check (char_length(aparelho) between 1 and 60),
  arquivado_em   timestamptz,
  motivo_arquivo text check (char_length(motivo_arquivo) <= 500),
  criado_por     uuid default auth.uid(),
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now()
);
comment on table public.digitais is
  'Os aparelhos em que a pessoa cadastrou a digital ou o rosto. Só vale a chave que está aqui: a que existe só na Auth não confirma nada (#99).';
comment on column public.digitais.chave_id is 'O id da chave em auth.webauthn_credentials. A digital em si nunca sai do aparelho.';
create index digitais_pessoa on public.digitais (pessoa_id) where arquivado_em is null;
select interno.aplicar_padroes('public.digitais');

-- As duas só se leem e se mudam pelas funções
alter table public.config_digital enable row level security;
alter table public.digitais enable row level security;
revoke all on public.config_digital, public.digitais from anon, authenticated;

-- A sessão que passou pela digital. É registro técnico, sem tela: fica fora da API.
create table interno.digital_sessoes (
  sessao_id     uuid primary key,
  digital_id    uuid not null references public.digitais (id),
  confirmada_em timestamptz not null default now()
);
create index digital_sessoes_digital on interno.digital_sessoes (digital_id);
alter table interno.digital_sessoes enable row level security;
revoke all on interno.digital_sessoes from public, anon, authenticated;
comment on table interno.digital_sessoes is 'As sessões confirmadas com a digital, e com qual delas (#99).';


-- ---------------------------------------------------------------------
-- 2. A sessão de quem chama
-- ---------------------------------------------------------------------
create function interno.minha_sessao_id()
returns uuid
language sql
stable
set search_path = ''
set timezone to 'America/Belem'
as $$ select nullif((select auth.jwt()) ->> 'session_id', '')::uuid; $$;

-- A sessão foi aberta com a senha? Vem do "amr" do token, que a Auth assina. Pergunta pela senha, e não pela chave: se a Auth
-- mudar o nome da entrada pela chave, a resposta continua "não".
create function interno.entrou_com_a_senha()
returns boolean
language sql
stable
set search_path = ''
set timezone to 'America/Belem'
as $$ select coalesce((select auth.jwt()) -> 'amr' @> '[{"method": "password"}]', false); $$;

create function interno.sessao_com_digital()
returns boolean
language sql
stable
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
  select exists (
    select 1
    from interno.digital_sessoes s
    join public.digitais d on d.id = s.digital_id and d.arquivado_em is null
    where s.sessao_id = (select interno.minha_sessao_id())
      and d.pessoa_id = (select interno.minha_pessoa_id())
  );
$$;
comment on function interno.sessao_com_digital() is 'Esta sessão foi confirmada com uma digital que ainda vale? (#99)';

-- A trava: ligada, com o prazo vencido e a sessão sem a digital
create function interno.falta_a_digital()
returns boolean
language sql
stable
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
  select case
    when exists (select 1 from public.config_digital c where c.id and c.ligada_em is not null and current_date > c.prazo_ate)
      then not interno.sessao_com_digital()
    else false
  end;
$$;
comment on function interno.falta_a_digital() is
  'A pessoa entra só como ministro porque falta a digital? Sempre falso com a digital desligada ou dentro do prazo (#99).';


-- ---------------------------------------------------------------------
-- 3. Sem a digital, só o perfil de ministro. A versão de hoje de cada função fica guardada com outro nome, e a trava vem por
--    fora: assim, a regra dos perfis continua num lugar só (o texto dela é copiado do banco, seja qual for a última migração
--    que a escreveu). Quem redefinir tenho_perfil ou meus_perfis depois daqui redefine a "_sem_digital".
-- ---------------------------------------------------------------------
do $$
declare
  v_nome text;
  v_texto text;
begin
  foreach v_nome in array array['tenho_perfil', 'meus_perfis'] loop
    select pg_get_functiondef(p.oid) into strict v_texto
    from pg_proc p where p.pronamespace = 'interno'::regnamespace and p.proname = v_nome;
    if strpos(v_texto, 'FUNCTION interno.' || v_nome || '(') = 0 then
      raise exception 'A função interno.% não veio no formato esperado.', v_nome;
    end if;
    execute replace(v_texto, 'FUNCTION interno.' || v_nome || '(', 'FUNCTION interno.' || v_nome || '_sem_digital(');
  end loop;
end $$;
revoke all on function interno.tenho_perfil_sem_digital(public.perfil_acesso[]) from public;
revoke all on function interno.meus_perfis_sem_digital() from public;
comment on function interno.tenho_perfil_sem_digital(public.perfil_acesso[]) is
  'A regra dos perfis de quem chama, sem a trava da digital. As políticas usam interno.tenho_perfil (#99).';
comment on function interno.meus_perfis_sem_digital() is 'Os perfis de quem chama, sem a trava da digital (#99).';

create or replace function interno.tenho_perfil(variadic p_perfis public.perfil_acesso[])
returns boolean
language sql
stable
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
  select case
    when (select interno.falta_a_digital()) then 'ministro' = any (p_perfis) and interno.tenho_perfil_sem_digital('ministro')
    else interno.tenho_perfil_sem_digital(variadic p_perfis)
  end;
$$;

create or replace function interno.meus_perfis()
returns text[]
language sql
stable
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
  select case
    when (select interno.falta_a_digital()) then array(select x from unnest(interno.meus_perfis_sem_digital()) x where x = 'ministro')
    else interno.meus_perfis_sem_digital()
  end;
$$;


-- ---------------------------------------------------------------------
-- 4. Quem preside a igreja: o acesso vem do vínculo, e não do perfil. O secretário da igreja e o acesso "Recibos" não mudam
--    (não são perfil de acesso), nem interno.igrejas_em_que_sou_parte, que impede e não dá acesso (#173).
-- ---------------------------------------------------------------------
create or replace function interno.igrejas_que_presido()
returns setof uuid
language sql
stable
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
  select v.igreja_id
  from public.vinculos_igreja v
  join public.associados a
    on a.pessoa_id = v.pessoa_id and a.arquivado_em is null and a.situacao = 'ativo'
  where v.pessoa_id = (select interno.minha_pessoa_id())
    and v.pastor_presidente
    and v.fim is null
    and v.arquivado_em is null
    and not (select interno.falta_a_digital())
    and interno.situacao_igreja(v.igreja_id) ->> 'situacao' = 'regular';
$$;

create or replace function interno.presido_a_igreja(p_igreja_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
  select not (select interno.falta_a_digital())
     and exists (select 1 from interno.quem_preside_a_igreja(p_igreja_id) q where q = (select interno.minha_pessoa_id()));
$$;

create or replace function interno.igrejas_que_cuido()
returns setof uuid
language sql
stable
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
  select v.igreja_id
  from public.vinculos_igreja v
  join public.associados a
    on a.pessoa_id = v.pessoa_id and a.arquivado_em is null and a.situacao = 'ativo'
  where v.pessoa_id = (select interno.minha_pessoa_id())
    and v.pastor_presidente
    and v.fim is null
    and v.arquivado_em is null
    and not (select interno.falta_a_digital())
    and not (interno.situacao_igreja(v.igreja_id) ->> 'perfil_bloqueado')::boolean
  union
  select g.id
  from public.igrejas g
  where g.cadastro = 'em_analise' and g.arquivado_em is null and g.cadastrada_por = (select interno.minha_pessoa_id());
$$;

create or replace function interno.igrejas_dos_meus_recibos()
returns setof uuid
language sql
stable
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
  select v.igreja_id
  from public.vinculos_igreja v
  join public.associados a on a.pessoa_id = v.pessoa_id and a.arquivado_em is null and a.situacao = 'ativo'
  where v.pessoa_id = (select interno.minha_pessoa_id()) and v.pastor_presidente and v.fim is null and v.arquivado_em is null
    and not (select interno.falta_a_digital())
  union
  select e.igreja_id
  from public.igreja_acessos_recibos e
  where e.pessoa_id = (select interno.minha_pessoa_id()) and interno.acesso_recibos_vale(e);
$$;

create or replace function interno.minha_igreja()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
declare
  v_eu uuid := (select interno.minha_pessoa_id());
  v_id uuid;
begin
  if v_eu is null then
    return null;
  end if;
  select vi.igreja_id into v_id
  from public.vinculos_igreja vi
  join public.associados a on a.pessoa_id = vi.pessoa_id and a.arquivado_em is null and a.situacao = 'ativo'
  where vi.pessoa_id = v_eu and vi.pastor_presidente and vi.fim is null and vi.arquivado_em is null
    and not (select interno.falta_a_digital())
  limit 1;
  if v_id is null then
    select g.id into v_id from public.igrejas g
    where g.cadastrada_por = v_eu and g.cadastro = 'em_analise' and g.arquivado_em is null
    order by g.criado_em desc
    limit 1;
  end if;
  if v_id is null then
    return null;
  end if;
  return (select jsonb_build_object('igreja_id', g.id, 'nome', g.nome, 'cadastro', g.cadastro, 'situacao', interno.situacao_igreja(g.id))
          from public.igrejas g where g.id = v_id);
end;
$$;

create or replace function interno.minhas_igrejas_dos_recibos()
returns table (igreja_id uuid, nome text, cnpj text, bairro text, denominacao text, situacao text, papel text, ate date, dado_por_nome text)
language sql
stable
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
  with presido as (
    select v.igreja_id
    from public.vinculos_igreja v
    join public.associados a on a.pessoa_id = v.pessoa_id and a.arquivado_em is null and a.situacao = 'ativo'
    where v.pessoa_id = (select interno.minha_pessoa_id()) and v.pastor_presidente and v.fim is null and v.arquivado_em is null
      and not (select interno.falta_a_digital())
  ),
  acessos as (
    select distinct on (e.igreja_id) e.igreja_id, interno.fim_do_acesso_recibos(e) as ate, e.dado_por
    from public.igreja_acessos_recibos e
    where e.pessoa_id = (select interno.minha_pessoa_id()) and interno.acesso_recibos_vale(e)
      and e.igreja_id not in (select p.igreja_id from presido p)
    order by e.igreja_id, interno.fim_do_acesso_recibos(e) desc
  )
  select g.id, g.nome, g.cnpj, coalesce((select b.nome from public.bairros b where b.id = g.bairro_id), g.bairro),
         (select d.nome from public.denominacoes d where d.id = g.denominacao_id),
         interno.situacao_igreja(g.id)->>'situacao',
         x.papel, x.ate, (select p.nome from public.pessoas p where p.id = x.dado_por)
  from (
    select p.igreja_id, 'preside'::text as papel, null::date as ate, null::uuid as dado_por from presido p
    union all
    select a.igreja_id, 'recibos'::text, a.ate, a.dado_por from acessos a
  ) x
  join public.igrejas g on g.id = x.igreja_id
  order by x.papel, g.nome;
$$;


-- ---------------------------------------------------------------------
-- 5. De quem a digital é pedida: quem tem perfil de acesso ou preside uma igreja
-- ---------------------------------------------------------------------
create function interno.precisa_de_digital(p_pessoa_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
  select p_pessoa_id = any (interno.pessoas_com_perfil_ou_cargo(array['secretaria', 'tesouraria', 'presidencia', 'conselho_fiscal', 'admin_tecnico']::public.perfil_acesso[]))
      or exists (
        select 1 from public.vinculos_igreja v
        join public.associados a on a.pessoa_id = v.pessoa_id and a.arquivado_em is null and a.situacao = 'ativo'
        where v.pessoa_id = p_pessoa_id and v.pastor_presidente and v.fim is null and v.arquivado_em is null
      )
      -- o administrador técnico continua com o perfil mesmo depois de sair do COMEP como associado (interno.tenho_perfil)
      or exists (
        select 1 from public.perfis_acesso pa
        join public.pessoas p on p.id = pa.pessoa_id and p.arquivado_em is null
        where pa.pessoa_id = p_pessoa_id and pa.perfil = 'admin_tecnico' and interno.perfil_vale(pa, current_date)
      );
$$;
comment on function interno.precisa_de_digital(uuid) is 'A digital é obrigatória para esta pessoa: tem perfil de acesso ou preside uma igreja (#99).';


-- ---------------------------------------------------------------------
-- 6. O que a tela lê
-- ---------------------------------------------------------------------
create function interno.digital_ligada()
returns boolean
language sql
stable
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$ select exists (select 1 from public.config_digital c where c.id and c.ligada_em is not null); $$;

create function interno.minha_digital()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
declare
  v_eu     uuid := (select interno.minha_pessoa_id());
  v_prazo  date;
  v_ligada timestamptz;
  v_usos   jsonb := '{}';
begin
  select c.ligada_em, c.prazo_ate into v_ligada, v_prazo from public.config_digital c where c.id;
  if v_ligada is null or v_eu is null then
    return jsonb_build_object('ligada', false);
  end if;
  -- só o "usada em" vem da Auth. Se ela mudar, ele falta na tela, mas a conta carrega: toda entrada passa por aqui
  begin
    select coalesce(jsonb_object_agg(k.id, k.last_used_at), '{}') into v_usos
    from auth.webauthn_credentials k
    where k.id in (select d.chave_id from public.digitais d where d.pessoa_id = v_eu and d.arquivado_em is null);
  exception when others or query_canceled then
    v_usos := '{}';
  end;
  return jsonb_build_object(
    'ligada', true,
    'prazo_ate', v_prazo,
    'dias', greatest(v_prazo - current_date, 0),
    'venceu', current_date > v_prazo,
    'obrigatoria', interno.precisa_de_digital(v_eu),
    'confirmada', interno.sessao_com_digital(),
    -- os perfis que a pessoa tem, com ou sem a digital: a tela diz o que volta quando ela cadastrar
    'perfis', to_jsonb(array(select x from unnest(interno.meus_perfis_sem_digital()) x where x <> 'ministro')),
    'aparelhos', (
      select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'aparelho', d.aparelho, 'cadastrada_em', d.criado_em, 'usada_em', v_usos -> d.chave_id::text) order by d.criado_em, d.id), '[]'::jsonb)
      from public.digitais d
      where d.pessoa_id = v_eu and d.arquivado_em is null
    )
  );
end;
$$;
comment on function interno.minha_digital() is 'O estado da digital de quem chama: ligada, o prazo, se é obrigatória, se a sessão está confirmada e os aparelhos (#99).';

-- A presidência, nos Perfis de acesso, e a secretaria e a presidência, na ficha: quem já cadastrou e quem pode liberar
create function interno.situacao_das_digitais(p_pessoas uuid[])
returns table (pessoa_id uuid, cadastrada boolean, obrigatoria boolean, posso_liberar boolean)
language plpgsql
stable
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria e a presidência veem quem já cadastrou a digital.' using errcode = '42501';
  end if;
  if not (select interno.digital_ligada()) then
    return;
  end if;
  return query
  select x.id, d.tem, interno.precisa_de_digital(x.id), d.tem and interno.posso_liberar_digital(x.id)
  from (select distinct u as id from unnest(p_pessoas) u) x
  cross join lateral (select exists (select 1 from public.digitais g where g.pessoa_id = x.id and g.arquivado_em is null) as tem) d;
end;
$$;


-- ---------------------------------------------------------------------
-- 7. Cadastrar e confirmar. A Auth deixa qualquer sessão aberta criar uma chave; aqui só entra a primeira da pessoa (ou a
--    primeira depois da liberação), numa sessão aberta com a senha, e a que vem de uma sessão já confirmada.
-- ---------------------------------------------------------------------

-- As chaves que existem só na Auth: criadas e nunca cadastradas aqui, ou já arquivadas. p_folga poupa quem está no meio do cadastro.
create function interno.apagar_chaves_sem_cadastro(p_usuario uuid default null, p_folga interval default '0')
returns void
language plpgsql
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
begin
  delete from auth.webauthn_credentials k
  where (p_usuario is null or k.user_id = p_usuario)
    and k.created_at <= now() - p_folga
    and not exists (select 1 from public.digitais d where d.chave_id = k.id and d.arquivado_em is null);
end;
$$;

create function interno.conferir_cadastro_digital()
returns uuid
language plpgsql
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
declare
  v_eu uuid := (select interno.minha_pessoa_id());
begin
  if v_eu is null or not exists (select 1 from auth.sessions s where s.id = (select interno.minha_sessao_id()) and s.user_id = (select auth.uid())) then
    raise exception 'Entre no sistema para cadastrar a digital.' using errcode = '42501';
  end if;
  if not (select interno.digital_ligada()) then
    raise exception 'A entrada com a digital ainda não está ligada.' using errcode = 'P0001';
  end if;
  -- um cadastro por vez da mesma pessoa: dois ao mesmo tempo seriam os dois "o primeiro"
  perform pg_advisory_xact_lock(hashtextextended('digital:' || v_eu::text, 0));
  if not interno.sessao_com_digital() then
    if exists (select 1 from public.digitais d where d.pessoa_id = v_eu and d.arquivado_em is null) then
      raise exception 'Você já tem a digital cadastrada: confirme com ela antes de cadastrar em outro aparelho.' using errcode = '42501';
    end if;
    if not interno.entrou_com_a_senha() then
      raise exception 'Para cadastrar a digital, saia e entre com o e-mail e a senha.' using errcode = '42501';
    end if;
  end if;
  return v_eu;
end;
$$;

-- Antes de o aparelho pedir a digital: confere se pode, e apaga da Auth as chaves que ficaram pela metade (criadas e nunca
-- cadastradas aqui). Sem isso, o aparelho diria que já tem a chave e a pessoa não conseguiria tentar de novo.
create function interno.preparar_digital()
returns void
language plpgsql
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
begin
  perform interno.conferir_cadastro_digital();
  perform interno.apagar_chaves_sem_cadastro((select auth.uid()));
end;
$$;

create function interno.cadastrar_digital(p_chave uuid, p_aparelho text)
returns void
language plpgsql
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
declare
  v_eu       uuid := interno.conferir_cadastro_digital();
  v_aparelho text := left(coalesce(nullif(interno.sem_invisiveis(p_aparelho), ''), 'Aparelho'), 60);
  v_id       uuid;
begin
  if not exists (
    select 1 from auth.webauthn_credentials k
    where k.id = p_chave and k.user_id = (select auth.uid()) and k.created_at > now() - interval '10 minutes'
  ) or exists (select 1 from public.digitais d where d.chave_id = p_chave) then
    raise exception 'Não foi possível guardar esta digital. Toque em Cadastrar de novo.' using errcode = 'P0001';
  end if;
  insert into public.digitais (pessoa_id, chave_id, aparelho) values (v_eu, p_chave, v_aparelho) returning id into v_id;
  -- o aparelho acabou de pedir a digital nesta sessão: ela já está confirmada
  insert into interno.digital_sessoes (sessao_id, digital_id) values ((select interno.minha_sessao_id()), v_id)
  on conflict (sessao_id) do nothing;
  -- quem cadastrou com a senha de outra pessoa não passa despercebido
  perform interno.notificar(array[v_eu], 'recado', 'Uma digital nova foi cadastrada na sua conta', 'Se não foi você, avise a secretaria.',
    '/meu-perfil/seguranca', 'digital-nova:' || v_id);
end;
$$;

-- Logo depois da entrada com a digital. A Auth não diz na sessão qual chave foi usada; mas grava o uso da chave e a marca da
-- sessão na mesma transação, e o xmin das duas linhas é o número dela. Assim, a sessão aberta por uma chave que não está
-- cadastrada aqui não se confirma, nem depois de a chave ser apagada. A hora das duas também tem de bater: uma restauração do
-- banco grava tudo numa transação só, e o xmin de todas as linhas fica igual.
create function interno.confirmar_digital()
returns boolean
language plpgsql
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
declare
  v_eu      uuid := (select interno.minha_pessoa_id());
  v_sessao  uuid := (select interno.minha_sessao_id());
  v_digital uuid;
begin
  if v_eu is null or v_sessao is null or not (select interno.digital_ligada()) then
    return false;
  end if;
  if interno.sessao_com_digital() then
    return true;
  end if;
  begin
    select d.id into v_digital
    from auth.mfa_amr_claims m
    join auth.sessions s on s.id = m.session_id and s.user_id = (select auth.uid())
    join auth.webauthn_credentials k on k.user_id = s.user_id and k.xmin = m.xmin
      and k.last_used_at between m.created_at - interval '1 minute' and m.created_at + interval '1 minute'
    join public.digitais d on d.chave_id = k.id and d.pessoa_id = v_eu and d.arquivado_em is null
    where m.session_id = v_sessao and m.authentication_method = 'passkey';
  exception when others or query_canceled then
    -- a Auth mudou: sem como conferir, a sessão não se confirma
    begin perform interno.anotar_falha_da_digital('na confirmação', sqlstate); exception when others or query_canceled then null; end;
  end;
  if v_digital is null then
    return false;
  end if;
  insert into interno.digital_sessoes (sessao_id, digital_id) values (v_sessao, v_digital)
  on conflict (sessao_id) do update set digital_id = excluded.digital_id, confirmada_em = now();
  return true;
end;
$$;
comment on function interno.confirmar_digital() is
  'Marca a sessão aberta com uma digital cadastrada. Devolve se a sessão está confirmada (#99).';

create function interno.tirar_digital(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
declare
  v_chave uuid;
begin
  -- sem a confirmação, quem só tem a senha tiraria a digital do dono e cadastraria a dele
  if not interno.sessao_com_digital() then
    raise exception 'Confirme com a digital antes de tirar um aparelho.' using errcode = '42501';
  end if;
  update public.digitais set arquivado_em = now(), motivo_arquivo = 'Tirada pela própria pessoa'
  where id = p_id and pessoa_id = (select interno.minha_pessoa_id()) and arquivado_em is null
  returning chave_id into v_chave;
  if v_chave is null then
    raise exception 'Esta digital já não está valendo. Atualize a tela.' using errcode = 'P0001';
  end if;
  delete from auth.webauthn_credentials where id = v_chave;
end;
$$;


-- ---------------------------------------------------------------------
-- 8. Perdeu o celular (P6): a presidência e a secretaria liberam; quem tem poder de direção, só a presidência (31/12/2026), pela
--    mesma função do código de nova senha (interno.tem_poder_de_direcao); alguém da presidência, só outra pessoa da presidência;
--    sem outra, a IEADESPA, pelo banco (interno.soltar_digitais)
-- ---------------------------------------------------------------------
create function interno.posso_liberar_digital(p_pessoa_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
  select p_pessoa_id is distinct from (select interno.minha_pessoa_id())
     and case
       when interno.tem_poder_de_direcao(p_pessoa_id) then (select interno.tenho_perfil('presidencia'))
       else (select interno.tenho_perfil('secretaria', 'presidencia'))
     end;
$$;

-- As digitais de antes deixam de valer e a pessoa sai de todos os aparelhos. Sem conferir quem chama: só o dono do banco e
-- interno.liberar_digital rodam.
create function interno.soltar_digitais(p_pessoa_id uuid, p_motivo text)
returns integer
language plpgsql
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
declare
  v_usuario uuid := (select p.usuario_id from public.pessoas p where p.id = p_pessoa_id);
  v_total   integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('digital:' || p_pessoa_id::text, 0));
  update public.digitais set arquivado_em = now(), motivo_arquivo = p_motivo where pessoa_id = p_pessoa_id and arquivado_em is null;
  get diagnostics v_total = row_count;
  delete from auth.webauthn_credentials where user_id = v_usuario;
  delete from auth.sessions where user_id = v_usuario;
  return v_total;
end;
$$;
comment on function interno.soltar_digitais(uuid, text) is
  'Arquiva as digitais da pessoa e fecha as sessões dela. Pelo dono do banco, é o caminho da IEADESPA quando não há outra pessoa da presidência (#99).';

create function interno.liberar_digital(p_pessoa_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
declare
  v_motivo text := nullif(interno.sem_invisiveis(p_motivo), '');
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a presidência e a secretaria liberam um cadastro novo da digital.' using errcode = '42501';
  end if;
  if not interno.posso_liberar_digital(p_pessoa_id) then
    raise exception 'A digital de quem é da presidência, da tesouraria, do Conselho Fiscal ou administrador técnico, só a presidência libera; a própria, ninguém libera.' using errcode = '42501';
  end if;
  if v_motivo is null or length(v_motivo) not between 3 and 500 then
    raise exception 'Escreva o motivo (de 3 a 500 letras): ele fica na auditoria.' using errcode = 'P0001';
  end if;
  -- desligada, a senha basta a todos: não há o que liberar, e as sessões da pessoa não podem cair à toa
  if not (select interno.digital_ligada()) then
    raise exception 'A entrada com a digital ainda não está ligada.' using errcode = 'P0001';
  end if;
  if interno.soltar_digitais(p_pessoa_id, v_motivo) = 0 then
    raise exception 'Esta pessoa não tem digital cadastrada: na próxima entrada, com a senha, ela cadastra.' using errcode = 'P0001';
  end if;
end;
$$;


-- ---------------------------------------------------------------------
-- 9. A chave que existe só na Auth não vale: não abre sessão e sai quando a senha muda. Os dois gatilhos ficam em tabelas da Auth
--    (auth.sessions e auth.users: o Supabase permite); ligar_digital os cria e desligar_digital os tira.
--    A Auth pode mudar sem aviso (as chaves são beta). Um erro qualquer dentro dos gatilhos não impede ninguém de entrar nem de
--    trocar a senha: fica anotado, e a sessão segue sem a digital confirmada. Só a recusa da chave sem cadastro, de propósito, impede.
-- ---------------------------------------------------------------------

-- No máximo uma vez por dia, para não encher a auditoria nem o registro do banco. Só o código do erro: a mensagem pode trazer dado de alguém.
-- Sem a pessoa do pedido (os dois "request.jwt"): a auditoria não pode dizer que foi ela quem mudou a digital obrigatória. Quem chama
-- protege também a chamada: nem o registro que falta ou que falha impede a entrada.
create function interno.anotar_falha_da_digital(p_onde text, p_codigo text)
returns void
language plpgsql
security definer
set search_path = ''
set timezone to 'America/Belem'
set lock_timeout = '2s'
set request.jwt.claims = ''
set request.jwt.claim.sub = ''
as $$
begin
  update public.config_digital set falhou_em = now(), falha = p_onde || ' (' || p_codigo || ')'
  where id and (falhou_em is null or falhou_em < now() - interval '1 day');
  if found then
    raise warning 'A digital (#99): erro % (%). Veja docs/digital.md.', p_onde, p_codigo;
  end if;
exception when others or query_canceled then
  null; -- anotar também não pode impedir ninguém de entrar
end;
$$;

create function interno.recusar_chave_sem_cadastro()
returns trigger
language plpgsql
security definer
set search_path = ''
set timezone to 'America/Belem'
set lock_timeout = '2s'
as $$
declare
  v_solta boolean;
begin
  begin
    -- na entrada pela chave, a Auth grava o uso dela e, na mesma transação, cria a sessão
    select exists (
      select 1 from auth.webauthn_credentials k
      where k.user_id = new.user_id and k.xmin = pg_current_xact_id()::xid
        and not exists (select 1 from public.digitais d where d.chave_id = k.id and d.arquivado_em is null)
    ) into v_solta;
  exception when others or query_canceled then
    begin perform interno.anotar_falha_da_digital('na entrada', sqlstate); exception when others or query_canceled then null; end;
  end;
  -- fora do bloco de cima: esta recusa é de propósito
  if v_solta then
    raise exception 'Esta digital não está cadastrada no COMEP. Entre com o e-mail e a senha.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create function interno.trocou_a_senha()
returns trigger
language plpgsql
security definer
set search_path = ''
set timezone to 'America/Belem'
set lock_timeout = '2s'
as $$
begin
  -- a conta muda a cada entrada (last_sign_in_at): sem senha nova, nada a fazer. A pergunta fica aqui, e não no "when" do gatilho, que
  -- prenderia a coluna: o PostgreSQL não deixaria a Auth mudar o tipo dela. Pelo jsonb, a conexão já aberta aceita o tipo novo
  if to_jsonb(new) ->> 'encrypted_password' is distinct from to_jsonb(old) ->> 'encrypted_password' then
    perform interno.apagar_chaves_sem_cadastro(new.id);
  end if;
  return null;
exception when others or query_canceled then
  begin perform interno.anotar_falha_da_digital('na troca da senha', sqlstate); exception when others or query_canceled then null; end;
  return null;
end;
$$;

-- De hora em hora: as chaves que sobraram e o registro das sessões que já acabaram
create function interno.limpar_digital()
returns void
language sql
set search_path = ''
set timezone to 'America/Belem'
as $$
  delete from interno.digital_sessoes s where not exists (select 1 from auth.sessions a where a.id = s.sessao_id);
  select interno.apagar_chaves_sem_cadastro(null, '10 minutes');
$$;
comment on function interno.limpar_digital() is 'A rotina que interno.ligar_digital agenda: apaga as chaves sem cadastro e o registro das sessões que já acabaram (#99).';


-- ---------------------------------------------------------------------
-- 10. Ligar e desligar: só o dono do banco
-- ---------------------------------------------------------------------
-- As oito funções que têm de ter a trava, e se cada uma tem. Uma migração aplicada depois da digital pode ter reescrito uma delas sem
-- a trava. Os comentários não contam.
create function interno.conferir_a_trava()
returns table (funcao text, com_a_trava boolean)
language sql
stable
set search_path = ''
set timezone to 'America/Belem'
as $$
  select f, exists (
    select 1 from pg_catalog.pg_proc p
    where p.pronamespace = 'interno'::regnamespace and p.proname = f
      and strpos(regexp_replace(regexp_replace(p.prosrc, '/\*.*?\*/', '', 'g'), '--[^\n]*', '', 'g'), 'interno.falta_a_digital()') > 0)
  from unnest(array['tenho_perfil', 'meus_perfis', 'igrejas_que_presido', 'presido_a_igreja', 'igrejas_que_cuido', 'igrejas_dos_meus_recibos',
                    'minha_igreja', 'minhas_igrejas_dos_recibos']) f;
$$;
comment on function interno.conferir_a_trava() is
  'A trava da digital nas oito funções de acesso: todas têm de vir com true. Conferir depois de toda migração que mexa nelas (#99).';

create function interno.ligar_digital(p_quem text, p_dias integer default 30)
returns date
language plpgsql
set search_path = ''
set timezone to 'America/Belem'
set lock_timeout = '5s'
as $$
declare
  v_quem  text := left(nullif(interno.sem_invisiveis(p_quem), ''), 120);
  v_sem   text;
  v_prazo date;
begin
  if v_quem is null then
    raise exception 'Escreva o nome de quem liga: select interno.ligar_digital(''Nome''). Ele fica na auditoria.' using errcode = 'P0001';
  end if;
  if p_dias is null or p_dias not between 1 and 365 then
    raise exception 'O prazo vai de 1 a 365 dias.' using errcode = 'P0001';
  end if;
  -- sem a trava numa delas, quem não tem a digital continuaria entrando com o perfil
  select string_agg(t.funcao, ', ' order by t.funcao) into v_sem from interno.conferir_a_trava() t where not t.com_a_trava;
  if v_sem is not null then
    raise exception 'Não liguei: estas funções estão sem a trava da digital: %. Corrija com uma migração nova (docs/digital.md).', v_sem using errcode = 'P0001';
  end if;
  -- a Auth tem de ter as chaves, e o banco tem de poder lê-las e apagá-las: sem isso, ninguém cadastraria nem seria liberado
  if to_regclass('auth.webauthn_credentials') is null or to_regclass('auth.mfa_amr_claims') is null then
    raise exception 'A Auth deste projeto ainda não tem as chaves de acesso.' using errcode = 'P0001';
  end if;
  if not (has_table_privilege('auth.webauthn_credentials', 'select') and has_table_privilege('auth.webauthn_credentials', 'delete')
          and has_table_privilege('auth.mfa_amr_claims', 'select') and has_table_privilege('auth.sessions', 'delete')
          and has_table_privilege('auth.sessions', 'trigger') and has_table_privilege('auth.users', 'trigger'))
     -- com as linhas escondidas (RLS), a leitura voltaria vazia, sem erro, e a chave sem cadastro entraria
     or row_security_active('auth.webauthn_credentials') or row_security_active('auth.mfa_amr_claims') or row_security_active('auth.sessions') then
    raise exception 'O dono do banco não tem as permissões da Auth de que a digital precisa.' using errcode = 'P0001';
  end if;
  update public.config_digital set ligada_em = now(), prazo_ate = current_date + p_dias, mudada_por = v_quem, falhou_em = null, falha = null
  where id and ligada_em is null
  returning prazo_ate into v_prazo;
  if v_prazo is null then
    raise exception 'A digital já está ligada.' using errcode = 'P0001';
  end if;
  create or replace trigger recusar_chave_sem_cadastro before insert on auth.sessions
    for each row execute function interno.recusar_chave_sem_cadastro();
  create or replace trigger trocou_a_senha after update on auth.users
    for each row execute function interno.trocou_a_senha();
  -- as chaves criadas entre ligar no painel e ligar aqui, e as sessões abertas por elas. Ficam as da senha e, das abertas por chave, a
  -- confirmada e a que se liga a uma digital cadastrada (o mesmo sinal de confirmar_digital). A que não se liga a chave
  -- nenhuma (a chave foi usada de novo ou apagada) também fecha: não dá para saber de qual foi. Depois do gatilho, que já segura as novas.
  perform interno.apagar_chaves_sem_cadastro();
  delete from auth.sessions s
  using auth.mfa_amr_claims m
  where m.session_id = s.id and m.authentication_method = 'passkey'
    and not exists (select 1 from interno.digital_sessoes c join public.digitais d on d.id = c.digital_id and d.arquivado_em is null where c.sessao_id = s.id)
    and not exists (
      select 1 from auth.webauthn_credentials k join public.digitais d on d.chave_id = k.id and d.arquivado_em is null
      where k.user_id = s.user_id and k.xmin = m.xmin
        and k.last_used_at between m.created_at - interval '1 minute' and m.created_at + interval '1 minute'
    );
  perform interno.agendar_rotina('limpar-digital', '37 * * * *', 'select interno.limpar_digital()');
  return v_prazo;
end;
$$;
comment on function interno.ligar_digital(text, integer) is
  'Liga a digital, com o nome de quem liga e o prazo em dias para cadastrar (30). Devolve o último dia. Só o dono do banco (#99).';

-- Desliga primeiro e depois tira os gatilhos e a rotina. Se algum não sair, ela fica desligada do mesmo jeito, e a resposta diz o que fazer.
create function interno.desligar_digital(p_quem text default null)
returns text
language plpgsql
set search_path = ''
set timezone to 'America/Belem'
set lock_timeout = '5s'
as $$
declare
  v_ficou text := '';
begin
  update public.config_digital
  set ligada_em = null, prazo_ate = null, mudada_por = coalesce(left(nullif(interno.sem_invisiveis(p_quem), ''), 120), 'sem o nome (' || session_user || ')')
  where id and ligada_em is not null;
  begin
    drop trigger if exists recusar_chave_sem_cadastro on auth.sessions;
    drop trigger if exists trocou_a_senha on auth.users;
  exception when others then
    v_ficou := v_ficou || ' Os gatilhos: ' || sqlerrm || '.';
  end;
  begin
    if to_regprocedure('cron.unschedule(text)') is not null then
      execute $c$select cron.unschedule(jobname::text) from cron.job where jobname = 'limpar-digital'$c$;
    end if;
  exception when others then
    v_ficou := v_ficou || ' A rotina: ' || sqlerrm || '.';
  end;
  return case when v_ficou = '' then 'Desligada.' else 'Desligada, mas não saiu tudo. Rode de novo.' || v_ficou end;
end;
$$;
comment on function interno.desligar_digital(text) is
  'Desliga a digital na hora: todos voltam a entrar só com a senha. As digitais cadastradas ficam; os gatilhos e a rotina saem. Só o dono do banco (#99).';


-- ---------------------------------------------------------------------
-- 11. "Baixar os meus dados" (#98) leva também as digitais cadastradas. A função de hoje fica como está, com outro nome, e o que
--     falta entra por fora. Quem redefinir meus_dados depois daqui redefine a "_sem_digital".
-- ---------------------------------------------------------------------
alter function interno.meus_dados() rename to meus_dados_sem_digital;
revoke all on function interno.meus_dados_sem_digital() from public, authenticated;

create function interno.meus_dados()
returns jsonb
language sql
stable
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
  select interno.meus_dados_sem_digital() || jsonb_build_object('digitais', (
    select coalesce(jsonb_agg(jsonb_build_object('aparelho', d.aparelho, 'desde', d.criado_em, 'arquivado_em', d.arquivado_em) order by d.criado_em desc), '[]'::jsonb)
    -- a ficha, e não minha_pessoa_id: quem saiu e está na página única (#213) também baixa os dados dele
    from public.digitais d where d.pessoa_id = (select interno.minha_ficha())
  ));
$$;
comment on function interno.meus_dados() is
  'Tudo o que o sistema guarda de quem chama, para "Baixar os meus dados (PDF)" (#98), com as digitais cadastradas (#99).';
revoke all on function interno.meus_dados() from public;
grant execute on function interno.meus_dados() to authenticated;


-- ---------------------------------------------------------------------
-- 12. Quem chama o quê
-- ---------------------------------------------------------------------
revoke all on function interno.minha_sessao_id(), interno.entrou_com_a_senha(), interno.sessao_com_digital(), interno.falta_a_digital(), interno.precisa_de_digital(uuid),
  interno.digital_ligada(), interno.minha_digital(), interno.situacao_das_digitais(uuid[]), interno.conferir_cadastro_digital(),
  interno.preparar_digital(), interno.cadastrar_digital(uuid, text), interno.confirmar_digital(), interno.tirar_digital(uuid),
  interno.posso_liberar_digital(uuid), interno.soltar_digitais(uuid, text), interno.liberar_digital(uuid, text),
  interno.apagar_chaves_sem_cadastro(uuid, interval), interno.recusar_chave_sem_cadastro(), interno.trocou_a_senha(), interno.limpar_digital(),
  interno.anotar_falha_da_digital(text, text), interno.conferir_a_trava(),
  interno.ligar_digital(text, integer), interno.desligar_digital(text) from public;
grant execute on function interno.minha_digital(), interno.situacao_das_digitais(uuid[]), interno.preparar_digital(),
  interno.cadastrar_digital(uuid, text), interno.confirmar_digital(), interno.tirar_digital(uuid), interno.liberar_digital(uuid, text) to authenticated;
grant execute on function interno.digital_ligada() to anon, authenticated;

create function public.digital_ligada() returns boolean language sql stable security invoker set search_path = '' set timezone to 'America/Belem'
as $$ select interno.digital_ligada(); $$;
create function public.minha_digital() returns jsonb language sql stable security invoker set search_path = '' set timezone to 'America/Belem'
as $$ select interno.minha_digital(); $$;
create function public.situacao_das_digitais(p_pessoas uuid[])
returns table (pessoa_id uuid, cadastrada boolean, obrigatoria boolean, posso_liberar boolean) language sql stable security invoker set search_path = '' set timezone to 'America/Belem'
as $$ select * from interno.situacao_das_digitais(p_pessoas); $$;
create function public.preparar_digital() returns void language sql security invoker set search_path = '' set timezone to 'America/Belem'
as $$ select interno.preparar_digital(); $$;
create function public.cadastrar_digital(p_chave uuid, p_aparelho text) returns void language sql security invoker set search_path = '' set timezone to 'America/Belem'
as $$ select interno.cadastrar_digital(p_chave, p_aparelho); $$;
create function public.confirmar_digital() returns boolean language sql security invoker set search_path = '' set timezone to 'America/Belem'
as $$ select interno.confirmar_digital(); $$;
create function public.tirar_digital(p_id uuid) returns void language sql security invoker set search_path = '' set timezone to 'America/Belem'
as $$ select interno.tirar_digital(p_id); $$;
create function public.liberar_digital(p_pessoa_id uuid, p_motivo text) returns void language sql security invoker set search_path = '' set timezone to 'America/Belem'
as $$ select interno.liberar_digital(p_pessoa_id, p_motivo); $$;
revoke all on function public.digital_ligada(), public.minha_digital(), public.situacao_das_digitais(uuid[]), public.preparar_digital(),
  public.cadastrar_digital(uuid, text), public.confirmar_digital(), public.tirar_digital(uuid), public.liberar_digital(uuid, text) from public, anon;
grant execute on function public.minha_digital(), public.situacao_das_digitais(uuid[]), public.preparar_digital(),
  public.cadastrar_digital(uuid, text), public.confirmar_digital(), public.tirar_digital(uuid), public.liberar_digital(uuid, text) to authenticated;
-- a tela de entrar, antes do login, só pergunta se mostra o botão
grant execute on function public.digital_ligada() to anon, authenticated;

reset lock_timeout;
