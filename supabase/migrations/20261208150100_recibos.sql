-- =====================================================================
-- ONDA 1 — O RECIBO DO PAGAMENTO (rodada 39, tela 10.11, aprovada pelo presidente em 08/12/2026)
--
-- O recibo que o presidente aprovou em 27/11 (tela 10.10), agora numerado por ano e nos dois lados:
--   * todo pagamento que o ministro faz ao COMEP e a tesouraria confirma ganha um recibo (pergunta 4): a mensalidade, a
--     anuidade e a taxa de inscrição. Em dinheiro, ao registrar ("Registrar pagamento recebido"); pelo PIX, ao confirmar
--     o comprovante. O recibo nasce junto com a entrada da contribuição no caixa (o gatilho no livro-caixa), na mesma
--     transação. O modelo exclusivo da credencial é pago pela igreja e a inscrição do evento é outra conta: sem recibo;
--   * o número recomeça a cada ano do calendário, pelo dia da confirmação em Belém (pergunta 3): 0001/2027, 0002/2027…
--     Em janeiro de 2028 recomeça em 0001/2028 (o ajuste do presidente: o número antes do ano). Sem buraco e sem repetir:
--     um contador numa linha por ano, tirado na mesma transação (a falha não gasta número; a segunda confirmação espera
--     a primeira terminar, pela trava da linha), e o índice único (ano, número) como a última guarda;
--   * guarda a foto do pagamento (o nome, o nº do associado, o valor, o que pagou, a forma, as datas e quem recebeu,
--     com o papel): o recibo não muda se o cadastro mudar depois;
--   * o estorno no Caixa (cancelar o lançamento) cancela o recibo, com o motivo, quando e quem; o número não volta;
--   * ninguém grava, muda nem apaga o recibo direto: só o sistema, por uma porta que só ele abre (como o livro-caixa);
--   * quem lê: o próprio ministro, a tesouraria e a presidência (RLS). O aviso chega no sino do ministro;
--   * a página pública "Conferir recibo" (o QR e o código) mostra só o número, o ano, a data, o valor e se vale
--     (pergunta 6, LGPD: sem o nome, o nº do associado nem o que pagou).
-- Os pagamentos de antes desta migração não ganham recibo (a cobrança começa em abril de 2027). Nada se apaga.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. O contador: uma linha por ano, fora da API
-- ---------------------------------------------------------------------
create table interno.numeracao_recibos (
  ano           integer primary key check (ano between 2000 and 2999),
  ultimo        integer not null check (ultimo >= 1),
  criado_por    uuid default auth.uid(),
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
comment on table interno.numeracao_recibos is
  'O último nº de recibo dado em cada ano. Tirado na mesma transação do recibo (a falha não gasta número). Fora da API.';
select interno.aplicar_padroes('interno.numeracao_recibos');
alter table interno.numeracao_recibos enable row level security;
revoke all on interno.numeracao_recibos from public, anon, authenticated;

-- O próximo número do ano: a primeira vez no ano cria a linha com 1; depois soma 1. A linha fica travada até o fim da
-- transação, então a segunda confirmação que chega junto espera e pega o número seguinte (ou o mesmo, se a primeira
-- desfez: sem buraco).
create function interno.proximo_numero_recibo(p_ano integer)
returns integer
language sql
volatile
set search_path = ''
as $$
  insert into interno.numeracao_recibos as n (ano, ultimo)
  values (p_ano, 1)
  on conflict (ano) do update set ultimo = n.ultimo + 1
  returning n.ultimo;
$$;
comment on function interno.proximo_numero_recibo(integer) is
  'Dá o próximo nº de recibo do ano, na ordem e sem buraco (o contador volta com a falha). Só o sistema chama.';

-- O código que o QR e a página "Conferir recibo" usam: 6 letras e números sem os parecidos (0/O, 1/I/L), XXX-XXX
create function interno.novo_codigo_recibo()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_alfabeto constant text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  v_bytes    bytea := extensions.gen_random_bytes(6);
  v_codigo   text := '';
begin
  for i in 0..5 loop
    v_codigo := v_codigo || substr(v_alfabeto, (get_byte(v_bytes, i) % 31) + 1, 1);
  end loop;
  return substr(v_codigo, 1, 3) || '-' || substr(v_codigo, 4, 3);
end;
$$;


-- ---------------------------------------------------------------------
-- 2. Os recibos
-- ---------------------------------------------------------------------
create table public.recibos (
  id                  uuid primary key default gen_random_uuid(),
  ano                 integer not null check (ano between 2000 and 2999),
  numero              integer not null check (numero >= 1),
  codigo              text not null check (codigo ~ '^[2-9A-HJ-NP-Z]{3}-[2-9A-HJ-NP-Z]{3}$'),
  lancamento_id       uuid not null references public.lancamentos (id),
  cobranca_id         uuid not null references public.cobrancas (id),
  pessoa_id           uuid not null references public.pessoas (id),
  nome                text not null check (length(trim(nome)) > 0),
  numero_registro     integer,
  valor               numeric(12, 2) not null check (valor > 0),
  tipo                public.tipo_valor not null,
  competencia         date not null,
  exercicio           integer not null,
  forma               text not null check (length(trim(forma)) > 0),
  pago_em             date not null,
  confirmado_em       timestamptz not null,
  recebido_por        uuid references public.pessoas (id),
  recebido_por_nome   text,
  recebido_por_papel  text,
  situacao            text not null default 'valido' check (situacao in ('valido', 'cancelado')),
  motivo_cancelamento text,
  cancelado_em        timestamptz,
  cancelado_por       uuid references public.pessoas (id),
  cancelado_por_nome  text,
  criado_por          uuid default auth.uid(),
  criado_em           timestamptz not null default now(),
  atualizado_em       timestamptz not null default now(),
  constraint recibos_numero_do_ano unique (ano, numero),
  constraint recibos_codigo_unico unique (codigo),
  constraint recibos_um_por_lancamento unique (lancamento_id),
  constraint recibos_cancelamento check (
    (situacao = 'cancelado') = (cancelado_em is not null)
    and (situacao = 'valido' or length(trim(coalesce(motivo_cancelamento, ''))) > 0)
  )
);
comment on table public.recibos is
  'O recibo de cada pagamento confirmado ao COMEP (tela 10.11): nº por ano (0001/2027), sem buraco e sem repetir. '
  'Só o sistema grava; não muda (só o cancelamento pelo estorno); nunca se apaga.';
comment on column public.recibos.codigo is 'O código do QR e da página "Conferir recibo" (XXX-XXX).';
comment on column public.recibos.nome is 'O nome do ministro no dia do recibo (a foto: não muda se o cadastro mudar).';
comment on column public.recibos.recebido_por_papel is 'O papel de quem confirmou, no dia: "Tesoureiro do COMEP", "Presidente do COMEP"…';
create index recibos_pessoa on public.recibos (pessoa_id, ano desc, numero desc);
create index recibos_cobranca on public.recibos (cobranca_id);
create index recibos_recebido_por on public.recibos (recebido_por);
create index recibos_cancelado_por on public.recibos (cancelado_por);
select interno.aplicar_padroes('public.recibos');
alter table public.recibos enable row level security;

-- A porta: só o sistema grava o recibo (a função abre e fecha, na mesma transação)
create function interno.exigir_recibo_pelo_sistema()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(current_setting('comep.recibo_pelo_sistema', true), '') <> 'sim' then
    raise exception 'O recibo só sai do pagamento confirmado pela tesouraria: ninguém grava recibo direto.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger exigir_recibo_pelo_sistema
  before insert on public.recibos
  for each row execute function interno.exigir_recibo_pelo_sistema();

-- Gravado, não muda. Só o sistema cancela (o estorno no Caixa), uma vez, com o motivo; o cancelado não volta.
create function interno.proteger_recibo()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(current_setting('comep.recibo_pelo_sistema', true), '') <> 'sim' then
    raise exception 'O recibo não muda. Para corrigir, cancele o pagamento pelo estorno no Caixa e registre o certo.'
      using errcode = 'P0001';
  end if;
  if old.situacao <> 'valido' or new.situacao <> 'cancelado'
     or (new.ano, new.numero, new.codigo, new.lancamento_id, new.cobranca_id, new.pessoa_id, new.nome, new.numero_registro,
         new.valor, new.tipo, new.competencia, new.exercicio, new.forma, new.pago_em, new.confirmado_em, new.recebido_por,
         new.recebido_por_nome, new.recebido_por_papel, new.criado_por, new.criado_em)
        is distinct from
        (old.ano, old.numero, old.codigo, old.lancamento_id, old.cobranca_id, old.pessoa_id, old.nome, old.numero_registro,
         old.valor, old.tipo, old.competencia, old.exercicio, old.forma, old.pago_em, old.confirmado_em, old.recebido_por,
         old.recebido_por_nome, old.recebido_por_papel, old.criado_por, old.criado_em) then
    raise exception 'O recibo não muda: só pode ser cancelado, uma vez, pelo estorno no Caixa.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger proteger_recibo
  before update on public.recibos
  for each row execute function interno.proteger_recibo();


-- ---------------------------------------------------------------------
-- 3. O papel de quem recebeu: o cargo que vale no dia; sem cargo, o perfil
-- ---------------------------------------------------------------------
create function interno.papel_de_quem_recebe(p_pessoa_id uuid)
returns text
language sql
stable
set search_path = ''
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
     having count(*) > 0)
  );
$$;


-- ---------------------------------------------------------------------
-- 4. O recibo nasce com a entrada da contribuição no caixa, e cai com o estorno
-- ---------------------------------------------------------------------
create function interno.recibo_do_pagamento()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cobranca public.cobrancas;
  v_ano      integer;
  v_numero   integer;
  v_codigo   text;
  v_id       uuid;
begin
  select * into v_cobranca from public.cobrancas where id = new.cobranca_id;
  if not found or v_cobranca.situacao <> 'paga' then
    return null;
  end if;
  -- o ano do recibo é o do dia da confirmação, em Belém
  v_ano := extract(year from (coalesce(v_cobranca.confirmado_em, now()) at time zone 'America/Belem'))::integer;
  v_numero := interno.proximo_numero_recibo(v_ano);
  loop
    v_codigo := interno.novo_codigo_recibo();
    exit when not exists (select 1 from public.recibos where codigo = v_codigo);
  end loop;

  perform set_config('comep.recibo_pelo_sistema', 'sim', true);
  insert into public.recibos (ano, numero, codigo, lancamento_id, cobranca_id, pessoa_id, nome, numero_registro, valor, tipo,
                              competencia, exercicio, forma, pago_em, confirmado_em, recebido_por, recebido_por_nome,
                              recebido_por_papel)
  select v_ano, v_numero, v_codigo, new.id, v_cobranca.id, v_cobranca.pessoa_id, p.nome,
         (select a.numero_registro from public.associados a where a.pessoa_id = v_cobranca.pessoa_id
           order by a.arquivado_em nulls first limit 1),
         new.valor, v_cobranca.tipo, v_cobranca.competencia, v_cobranca.exercicio, v_cobranca.forma_pagamento,
         v_cobranca.pago_em, coalesce(v_cobranca.confirmado_em, now()), v_cobranca.confirmado_por,
         (select r.nome from public.pessoas r where r.id = v_cobranca.confirmado_por),
         interno.papel_de_quem_recebe(v_cobranca.confirmado_por)
    from public.pessoas p
   where p.id = v_cobranca.pessoa_id
  returning id into v_id;
  perform set_config('comep.recibo_pelo_sistema', '', true);

  perform interno.notificar(
    array[v_cobranca.pessoa_id], 'mensalidade',
    'Recibo nº ' || lpad(v_numero::text, 4, '0') || '/' || v_ano,
    'A tesouraria confirmou o pagamento '
      || case v_cobranca.tipo
           when 'inscricao' then 'da taxa de inscrição'
           when 'anual' then 'da anuidade ' || v_cobranca.exercicio || '/' || (v_cobranca.exercicio + 1)
           else 'da mensalidade de ' || to_char(v_cobranca.competencia, 'MM/YYYY')
         end
      || ' (' || interno.em_reais(new.valor) || '). O recibo está em Minhas mensalidades.',
    '/minhas-mensalidades/recibos/' || v_id, 'recibo:' || v_id, false, now());
  return null;
end;
$$;
create trigger recibo_do_pagamento
  after insert on public.lancamentos
  for each row when (new.cobranca_id is not null and new.situacao = 'efetivado')
  execute function interno.recibo_do_pagamento();

create function interno.recibo_cancelado_pelo_estorno()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := (select interno.minha_pessoa_id());
begin
  perform set_config('comep.recibo_pelo_sistema', 'sim', true);
  update public.recibos
     set situacao = 'cancelado', motivo_cancelamento = left(coalesce(nullif(trim(new.motivo), ''), 'Estorno no Caixa'), 500),
         cancelado_em = now(), cancelado_por = v_eu,
         cancelado_por_nome = (select p.nome from public.pessoas p where p.id = v_eu)
   where lancamento_id = new.id and situacao = 'valido';
  perform set_config('comep.recibo_pelo_sistema', '', true);
  return null;
end;
$$;
create trigger recibo_cancelado_pelo_estorno
  after update of situacao on public.lancamentos
  for each row when (new.situacao = 'cancelado' and old.situacao is distinct from 'cancelado' and new.cobranca_id is not null)
  execute function interno.recibo_cancelado_pelo_estorno();


-- ---------------------------------------------------------------------
-- 5. Quem lê: o próprio ministro, a tesouraria e a presidência
-- ---------------------------------------------------------------------
create policy recibos_quem_le on public.recibos
  for select to authenticated
  using (pessoa_id = (select interno.minha_pessoa_id()) or (select interno.tenho_perfil('tesouraria', 'presidencia')));


-- ---------------------------------------------------------------------
-- 6. A página pública "Conferir recibo": só o número, o ano, a data, o valor e se vale
-- ---------------------------------------------------------------------
-- Aceita o código com ou sem o traço, em maiúscula ou minúscula ("7k39qx" = "7K3-9QX"). O que não for código não acha nada.
create function interno.conferir_recibo(p_codigo text)
returns table (numero integer, ano integer, data date, valor numeric, situacao text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_limpo text := upper(regexp_replace(left(coalesce(p_codigo, ''), 40), '[^0-9A-Za-z]', '', 'g'));
begin
  if v_limpo !~ '^[2-9A-HJ-NP-Z]{6}$' then
    return;
  end if;
  return query
    select r.numero, r.ano, (r.confirmado_em at time zone 'America/Belem')::date, r.valor, r.situacao
      from public.recibos r
     where r.codigo = substr(v_limpo, 1, 3) || '-' || substr(v_limpo, 4, 3);
end;
$$;

create function public.conferir_recibo(p_codigo text)
returns table (numero integer, ano integer, data date, valor numeric, situacao text)
language sql
stable
security invoker
set search_path = ''
as $$
  select * from interno.conferir_recibo(p_codigo);
$$;


-- ---------------------------------------------------------------------
-- Permissões: o recibo só se lê (pela RLS); o contador e as funções de dentro ficam fora da API
-- ---------------------------------------------------------------------
revoke all on public.recibos from public, anon, authenticated;
grant select on public.recibos to authenticated;

revoke all on function interno.proximo_numero_recibo(integer) from public;
revoke all on function interno.novo_codigo_recibo() from public;
revoke all on function interno.exigir_recibo_pelo_sistema() from public;
revoke all on function interno.proteger_recibo() from public;
revoke all on function interno.papel_de_quem_recebe(uuid) from public;
revoke all on function interno.recibo_do_pagamento() from public;
revoke all on function interno.recibo_cancelado_pelo_estorno() from public;
revoke all on function interno.conferir_recibo(text) from public;
grant execute on function interno.conferir_recibo(text) to anon, authenticated;
revoke all on function public.conferir_recibo(text) from public;
grant execute on function public.conferir_recibo(text) to anon, authenticated;
