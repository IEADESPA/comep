-- O reajuste das cobranças em aberto quando a assembleia muda o valor no meio do exercício (issue #136; a 10.13 da
-- rodada 42, aprovada pelo presidente em 09/12/2026, com a R3, a R4 e a R5 nas recomendadas).
--
-- A geração já usa o valor do mês de cada mensalidade (interno.valor_vigente); o que nasceu antes do valor novo fica no
-- valor antigo. Aqui:
--   * o aviso (Cobranças do ano): cada valor novo do exercício (um "grupo": a mesma vigência) e quantas cobranças em
--     aberto, dos meses dele em diante, ainda estão no valor antigo;
--   * a prévia, que não muda nada, e o reajuste: só a tesouraria ou a presidência, só com a assembleia (a data e a
--     ata) no valor novo (como a liberação, R2), nunca antes da vigência; pode começar depois, se a assembleia decidir
--     assim. O valor antigo fica no histórico de cada cobrança (public.cobrancas_reajustadas) e na auditoria;
--   * R3: o plano anual em aberto fica proporcional: os meses do valor novo (a partir do mês escolhido) passam ao anual
--     novo, os outros ficam no antigo (302,50 = 11/12 de 330,00 vira 302,50 - 302,50 x 6/11 + 385,00 x 6/12 = 330,00);
--   * R4: a cobrança com comprovante a conferir fica de fora; se a tesouraria recusar, ela volta para o aviso;
--   * R5: cada associado reajustado recebe um aviso no sino com o valor novo, desde quando e a assembleia.
-- Cada reajuste só mexe nos meses que o valor novo dele governa (o valor em vigor no mês é o dele): dois valores novos
-- no mesmo exercício dão o mesmo resultado em qualquer ordem. Não se desfaz por aqui.


-- ---------------------------------------------------------------------
-- 1. O valor em vigor num dia (a linha inteira): a mesma regra de interno.valor_vigente, que passa a usar esta
-- ---------------------------------------------------------------------
create function interno.valor_vigente_linha(p_categoria public.categoria_contribuicao, p_tipo public.tipo_valor, p_data date)
returns public.valores_contribuicao
language sql
stable
security definer
set search_path = ''
as $$
  select v.*
  from public.valores_contribuicao v
  where v.categoria = p_categoria and v.tipo = p_tipo and v.vigente_desde <= p_data and v.arquivado_em is null
  order by v.vigente_desde desc, v.criado_em desc
  limit 1;
$$;
comment on function interno.valor_vigente_linha(public.categoria_contribuicao, public.tipo_valor, date) is
  'O valor em vigor num dia (a linha de valores_contribuicao): o de vigência mais recente até o dia; no empate, o lançado por último.';

create or replace function interno.valor_vigente(p_categoria public.categoria_contribuicao, p_tipo public.tipo_valor, p_data date)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select (interno.valor_vigente_linha(p_categoria, p_tipo, p_data)).valor;
$$;

-- O primeiro mês que o valor governa: o da vigência, se ela cai no dia 1; senão, o seguinte (a mensalidade é do dia 1)
create function interno.primeiro_mes_da_vigencia(p_vigente_desde date)
returns date
language sql
immutable
set search_path = ''
as $$
  select (date_trunc('month', p_vigente_desde - 1) + interval '1 month')::date;
$$;

-- O mês dentro do exercício: abril é 0, março é 11
create function interno.mes_do_exercicio(p_dia date, p_exercicio integer)
returns integer
language sql
immutable
set search_path = ''
as $$
  select (extract(year from p_dia)::integer - p_exercicio) * 12 + extract(month from p_dia)::integer - 4;
$$;


-- ---------------------------------------------------------------------
-- 2. As tabelas: cada reajuste e o valor antigo de cada cobrança reajustada. Nada se apaga; só as funções gravam
-- ---------------------------------------------------------------------
create table public.reajustes_cobrancas (
  id                     uuid primary key default gen_random_uuid(),
  exercicio              integer not null,
  vigente_desde          date not null,
  a_partir_de            date not null,
  aprovado_em_assembleia date not null,
  ata                    text not null,
  cobrancas              integer not null check (cobrancas > 0),
  associados             integer not null check (associados > 0),
  diferenca              numeric(12, 2) not null,
  feito_por              uuid not null references public.pessoas (id),
  papel                  text not null check (papel in ('tesouraria', 'presidência')),
  arquivado_em           timestamptz,
  criado_por             uuid default auth.uid(),
  criado_em              timestamptz not null default now(),
  atualizado_em          timestamptz not null default now(),
  constraint reajustes_cobrancas_no_dia_1 check (extract(day from a_partir_de) = 1),
  constraint reajustes_cobrancas_depois_da_vigencia check (a_partir_de >= interno.primeiro_mes_da_vigencia(vigente_desde))
);
comment on table public.reajustes_cobrancas is
  'Cada reajuste das cobranças em aberto (o valor novo da assembleia no meio do exercício): quem, quando, desde quando, quantas.';
create index reajustes_cobrancas_exercicio on public.reajustes_cobrancas (exercicio, vigente_desde);
create index reajustes_cobrancas_feito_por on public.reajustes_cobrancas (feito_por);
select interno.aplicar_padroes('public.reajustes_cobrancas');

create table public.cobrancas_reajustadas (
  id            uuid primary key default gen_random_uuid(),
  reajuste_id   uuid not null references public.reajustes_cobrancas (id),
  cobranca_id   uuid not null references public.cobrancas (id),
  valor_antes   numeric(10, 2) not null check (valor_antes >= 0),
  valor_depois  numeric(10, 2) not null check (valor_depois >= 0),
  anual_novo    numeric(10, 2),
  arquivado_em  timestamptz,
  criado_por    uuid default auth.uid(),
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint cobrancas_reajustadas_uma_vez unique (reajuste_id, cobranca_id)
);
comment on table public.cobrancas_reajustadas is
  'O valor de cada cobrança antes e depois de um reajuste (o histórico). No anual, o anual do ano inteiro usado.';
create index cobrancas_reajustadas_cobranca on public.cobrancas_reajustadas (cobranca_id);
select interno.aplicar_padroes('public.cobrancas_reajustadas');

alter table public.reajustes_cobrancas enable row level security;
alter table public.cobrancas_reajustadas enable row level security;
create policy "reajustes: tesouraria, presidência e Conselho Fiscal leem" on public.reajustes_cobrancas
  for select to authenticated
  using ((select interno.tenho_perfil('tesouraria', 'presidencia', 'conselho_fiscal')));
create policy "cobranças reajustadas: tesouraria, presidência e Conselho Fiscal leem" on public.cobrancas_reajustadas
  for select to authenticated
  using ((select interno.tenho_perfil('tesouraria', 'presidencia', 'conselho_fiscal')));
revoke all on public.reajustes_cobrancas from public, anon, authenticated;
revoke all on public.cobrancas_reajustadas from public, anon, authenticated;
grant select on public.reajustes_cobrancas to authenticated;
grant select on public.cobrancas_reajustadas to authenticated;


-- ---------------------------------------------------------------------
-- 3. O valor novo escolhido (o grupo) e o mês: as conferências da prévia e do reajuste (as mesmas)
-- ---------------------------------------------------------------------
create function interno.grupo_do_reajuste(p_vigente_desde date, p_a_partir_de date)
returns table (exercicio integer, aprovado_em_assembleia date, ata text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_primeiro  date;
  v_exercicio integer;
  v_valores   integer;
  v_sem       integer;
begin
  if p_vigente_desde is null or p_a_partir_de is null then
    raise exception 'Escolha o valor novo e o mês em que o reajuste começa.';
  end if;
  select count(*), count(*) filter (where not interno.tem_assembleia(v.aprovado_em_assembleia, v.ata))
  into v_valores, v_sem
  from public.valores_contribuicao v
  where v.vigente_desde = p_vigente_desde and v.arquivado_em is null
    and v.tipo in ('mensal', 'anual') and v.categoria <> 'jubilado';
  if v_valores = 0 then
    raise exception 'Não há valor lançado em Valores e planos com a vigência de %.', to_char(p_vigente_desde, 'DD/MM/YYYY');
  end if;
  if v_sem > 0 then
    raise exception 'O valor novo ainda não tem a assembleia que o aprovou (a data e a ata): informe em Valores e planos antes de reajustar.';
  end if;
  v_primeiro := interno.primeiro_mes_da_vigencia(p_vigente_desde);
  v_exercicio := interno.exercicio_de(v_primeiro);
  if extract(day from p_a_partir_de) <> 1 then
    raise exception 'O reajuste começa no primeiro dia de um mês.';
  end if;
  if p_a_partir_de < v_primeiro then
    raise exception 'Não pode ser antes de %: até lá valia o valor antigo.', interno.mes_por_extenso(v_primeiro);
  end if;
  if p_a_partir_de > make_date(v_exercicio + 1, 3, 1) then
    raise exception 'O reajuste tem de começar até março de %, o fim do exercício.', v_exercicio + 1;
  end if;
  return query
    select v_exercicio, v.aprovado_em_assembleia, nullif(btrim(v.ata, E' \t\r\n'), '')
    from public.valores_contribuicao v
    where v.vigente_desde = p_vigente_desde and v.arquivado_em is null
      and v.tipo in ('mensal', 'anual') and v.categoria <> 'jubilado'
    order by v.aprovado_em_assembleia desc, v.criado_em desc
    limit 1;
end;
$$;


-- ---------------------------------------------------------------------
-- 4. As cobranças do valor novo que ainda estão no valor antigo (o aviso, a prévia e o reajuste usam esta, só ela)
--    * a mensalidade: em aberto, do mês escolhido em diante, cujo valor em vigor no mês é o do grupo e é outro;
--    * o anual em aberto, ainda sem reajuste deste grupo: os meses que o grupo governa, a partir do mês escolhido,
--      passam do valor de origem (proporcional) ao anual novo / 12 (R3);
--    * a_conferir: tem comprovante esperando a tesouraria (R4: fica de fora).
-- ---------------------------------------------------------------------
create function interno.cobrancas_a_reajustar(p_vigente_desde date, p_a_partir_de date)
returns table (
  cobranca_id   uuid,
  pessoa_id     uuid,
  tipo          public.tipo_valor,
  categoria     public.categoria_contribuicao,
  competencia   date,
  valor_antes   numeric,
  valor_depois  numeric,
  anual_novo    numeric,
  meses_novos   integer,
  meses_antigos integer,
  a_conferir    boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with ex as (
    select interno.exercicio_de(interno.primeiro_mes_da_vigencia(p_vigente_desde)) as exercicio
  ),
  mensais as (
    select c.id, c.pessoa_id, c.tipo, c.categoria, c.competencia, c.valor as antes, l.valor as depois,
           null::numeric as anual_novo, null::integer as novos, null::integer as antigos
    from public.cobrancas c
    cross join ex
    cross join lateral interno.valor_vigente_linha(c.categoria, 'mensal', c.competencia) l
    where c.exercicio = ex.exercicio and c.tipo = 'mensal' and c.situacao = 'aberta' and c.arquivado_em is null
      and c.categoria <> 'jubilado' and c.competencia >= p_a_partir_de
      and l.vigente_desde = p_vigente_desde and l.valor <> c.valor
  ),
  anuais as (
    select c.id, c.pessoa_id, c.tipo, c.categoria, c.competencia, c.valor as antes, l.valor as anual_novo,
           -- os meses que o anual cobre (da competência a março) e, deles, os que o grupo governa a partir do mês escolhido
           12 - interno.mes_do_exercicio(c.competencia, ex.exercicio) as cobertos,
           (select count(*)::integer
            from generate_series(greatest(p_a_partir_de, c.competencia)::timestamp, make_date(ex.exercicio + 1, 3, 1)::timestamp,
                                 interval '1 month') m
            where (interno.valor_vigente_linha(c.categoria, 'anual', m::date)).vigente_desde = p_vigente_desde) as novos,
           -- o valor de origem (o do primeiro reajuste, ou o de agora, sem nenhum)
           coalesce((select cr.valor_antes
                     from public.cobrancas_reajustadas cr
                     join public.reajustes_cobrancas r on r.id = cr.reajuste_id and r.arquivado_em is null
                     where cr.cobranca_id = c.id and cr.arquivado_em is null
                     order by r.criado_em, r.id
                     limit 1), c.valor) as origem
    from public.cobrancas c
    cross join ex
    cross join lateral interno.valor_vigente_linha(c.categoria, 'anual', p_vigente_desde) l
    where c.exercicio = ex.exercicio and c.tipo = 'anual' and c.situacao = 'aberta' and c.arquivado_em is null
      and c.categoria <> 'jubilado' and l.vigente_desde = p_vigente_desde
      and not exists (
        select 1
        from public.cobrancas_reajustadas cr
        join public.reajustes_cobrancas r on r.id = cr.reajuste_id and r.arquivado_em is null
        where cr.cobranca_id = c.id and cr.arquivado_em is null and r.vigente_desde = p_vigente_desde
      )
  ),
  todas as (
    select m.id, m.pessoa_id, m.tipo, m.categoria, m.competencia, m.antes, m.depois, m.anual_novo, m.novos, m.antigos
    from mensais m
    union all
    select a.id, a.pessoa_id, a.tipo, a.categoria, a.competencia, a.antes,
           round(a.antes - a.origem * a.novos / a.cobertos + a.anual_novo * a.novos / 12.0, 2),
           a.anual_novo, a.novos, a.cobertos - a.novos
    from anuais a
    where a.novos > 0
  )
  select t.id, t.pessoa_id, t.tipo, t.categoria, t.competencia, t.antes, t.depois, t.anual_novo, t.novos, t.antigos,
         exists (select 1 from public.informes_pagamento i
                 where i.cobranca_id = t.id and i.situacao = 'pendente' and i.arquivado_em is null)
  from todas t
  where t.depois <> t.antes;
$$;


-- ---------------------------------------------------------------------
-- 5. A situação (Cobranças do ano): os valores novos do exercício, o que falta reajustar e os reajustes feitos
-- ---------------------------------------------------------------------
create function interno.situacao_dos_reajustes(p_exercicio integer, p_hoje date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_grupos      jsonb;
  v_reajustes   jsonb;
  v_reajustadas jsonb;
  v_ultimo      uuid;
begin
  if not (select interno.tenho_perfil('tesouraria', 'presidencia', 'conselho_fiscal')) then
    raise exception 'Só a tesouraria, a presidência e o Conselho Fiscal veem os reajustes das cobranças.' using errcode = '42501';
  end if;

  -- cada vigência cujo primeiro mês cai no exercício; o mês de começo é o do primeiro reajuste dela, ou o da vigência
  with grupos as (
    select v.vigente_desde,
           interno.primeiro_mes_da_vigencia(v.vigente_desde) as primeiro_mes,
           (array_agg(v.aprovado_em_assembleia order by v.aprovado_em_assembleia desc nulls last, v.criado_em desc))[1] as aprovado,
           (array_agg(nullif(btrim(coalesce(v.ata, ''), E' \t\r\n'), '') order by v.aprovado_em_assembleia desc nulls last, v.criado_em desc))[1] as ata,
           bool_or(not interno.tem_assembleia(v.aprovado_em_assembleia, v.ata)) as sem_assembleia,
           (array_agg(v.criado_por order by v.criado_em desc))[1] as lancado_por,
           max(v.criado_em) as lancado_em,
           jsonb_agg(jsonb_build_object('categoria', v.categoria, 'tipo', v.tipo, 'valor', v.valor) order by v.categoria, v.tipo) as valores
    from public.valores_contribuicao v
    where v.arquivado_em is null and v.tipo in ('mensal', 'anual') and v.categoria <> 'jubilado'
      and interno.primeiro_mes_da_vigencia(v.vigente_desde) between make_date(p_exercicio, 4, 1) and make_date(p_exercicio + 1, 3, 1)
    group by v.vigente_desde
  ),
  com_comeco as (
    select g.*,
           coalesce((select min(r.a_partir_de) from public.reajustes_cobrancas r
                     where r.arquivado_em is null and r.exercicio = p_exercicio and r.vigente_desde = g.vigente_desde),
                    g.primeiro_mes) as a_partir_de
    from grupos g
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'vigente_desde', g.vigente_desde,
           'primeiro_mes', g.primeiro_mes,
           'a_partir_de', g.a_partir_de,
           'aprovado_em_assembleia', g.aprovado,
           'ata', g.ata,
           'assembleia', interno.assembleia_do_dia(g.aprovado),
           'sem_assembleia', g.sem_assembleia,
           'lancado_por', (select p.nome from public.pessoas p where g.lancado_por is not null and p.usuario_id = g.lancado_por),
           'lancado_em', g.lancado_em,
           'valor_de_hoje', g.vigente_desde = (select max(x.vigente_desde) from grupos x where x.vigente_desde <= p_hoje),
           'valores', g.valores,
           'pendentes', coalesce(n.pendentes, 0),
           'a_conferir', coalesce(n.a_conferir, 0),
           'associados', coalesce(n.associados, 0),
           'linhas', coalesce(n.linhas, '[]'::jsonb)
         ) order by g.vigente_desde), '[]'::jsonb)
  into v_grupos
  from com_comeco g
  left join lateral (
    select count(*) filter (where not a.a_conferir)::integer as pendentes,
           count(*) filter (where a.a_conferir)::integer as a_conferir,
           count(distinct a.pessoa_id) filter (where not a.a_conferir)::integer as associados,
           (select jsonb_agg(jsonb_build_object('categoria', l.categoria, 'tipo', l.tipo, 'cobrancas', l.n) order by l.tipo, l.categoria)
            from (select b.categoria, b.tipo, count(*)::integer as n
                  from interno.cobrancas_a_reajustar(g.vigente_desde, g.a_partir_de) b
                  where not b.a_conferir
                  group by b.categoria, b.tipo) l) as linhas
    from interno.cobrancas_a_reajustar(g.vigente_desde, g.a_partir_de) a
  ) n on true;

  -- os reajustes feitos no exercício (o mais recente primeiro) e as cobranças do mais recente
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', r.id,
           'feito_em', r.criado_em,
           'feito_por', p.nome,
           'papel', r.papel,
           'vigente_desde', r.vigente_desde,
           'a_partir_de', r.a_partir_de,
           'aprovado_em_assembleia', r.aprovado_em_assembleia,
           'ata', r.ata,
           'assembleia', interno.assembleia_do_dia(r.aprovado_em_assembleia),
           'cobrancas', r.cobrancas,
           'associados', r.associados,
           'avisados', (select count(*)::integer from public.notificacoes n where n.chave = 'reajuste:' || r.id::text),
           'diferenca', r.diferenca
         ) order by r.criado_em desc, r.id), '[]'::jsonb),
         (array_agg(r.id order by r.criado_em desc, r.id))[1]
  into v_reajustes, v_ultimo
  from public.reajustes_cobrancas r
  left join public.pessoas p on p.id = r.feito_por
  where r.exercicio = p_exercicio and r.arquivado_em is null;

  select coalesce(jsonb_agg(jsonb_build_object(
           'nome', p.nome,
           'tipo', c.tipo,
           'competencia', c.competencia,
           'valor_antes', cr.valor_antes,
           'valor_depois', cr.valor_depois
         ) order by c.tipo, c.competencia, p.nome), '[]'::jsonb)
  into v_reajustadas
  from public.cobrancas_reajustadas cr
  join public.cobrancas c on c.id = cr.cobranca_id
  join public.pessoas p on p.id = c.pessoa_id
  where cr.reajuste_id = v_ultimo and cr.arquivado_em is null;

  return jsonb_build_object(
    'hoje', p_hoje,
    'exercicio', p_exercicio,
    'grupos', v_grupos,
    'reajustes', v_reajustes,
    'reajustadas', v_reajustadas
  );
end;
$$;

create function public.situacao_dos_reajustes(p_exercicio integer)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select interno.situacao_dos_reajustes(p_exercicio, interno.hoje_comep());
$$;
comment on function public.situacao_dos_reajustes(integer) is
  'Os valores novos do exercício, as cobranças em aberto ainda no valor antigo e os reajustes feitos (tesouraria, presidência e Conselho Fiscal).';


-- ---------------------------------------------------------------------
-- 6. A prévia: nada muda
-- ---------------------------------------------------------------------
create function interno.previa_do_reajuste(p_vigente_desde date, p_a_partir_de date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_exercicio  integer;
  v_linhas     jsonb;
  v_anuais     jsonb;
  v_cobrancas  integer;
  v_associados integer;
  v_diferenca  numeric;
  v_a_conferir integer;
  v_fora       jsonb;
begin
  if not (select interno.tenho_perfil('tesouraria', 'presidencia', 'conselho_fiscal')) then
    raise exception 'Só a tesouraria, a presidência e o Conselho Fiscal veem a prévia do reajuste.' using errcode = '42501';
  end if;
  select g.exercicio into v_exercicio from interno.grupo_do_reajuste(p_vigente_desde, p_a_partir_de) g;

  -- o mensal por categoria e de quanto para quanto; o anual numa linha só (proporcional)
  select coalesce(jsonb_agg(jsonb_build_object(
           'categoria', l.categoria, 'tipo', l.tipo, 'valor_antes', l.antes, 'valor_depois', l.depois,
           'cobrancas', l.n, 'diferenca', l.diferenca
         ) order by l.anual, l.categoria, l.antes, l.depois), '[]'::jsonb)
  into v_linhas
  from (
    select a.categoria, a.tipo, a.valor_antes as antes, a.valor_depois as depois, false as anual,
           count(*)::integer as n, sum(a.valor_depois - a.valor_antes) as diferenca
    from interno.cobrancas_a_reajustar(p_vigente_desde, p_a_partir_de) a
    where not a.a_conferir and a.tipo = 'mensal'
    group by a.categoria, a.tipo, a.valor_antes, a.valor_depois
    union all
    select null, 'anual', null, null, true, count(*)::integer, sum(a.valor_depois - a.valor_antes)
    from interno.cobrancas_a_reajustar(p_vigente_desde, p_a_partir_de) a
    where not a.a_conferir and a.tipo = 'anual'
    having count(*) > 0
  ) l;

  select coalesce(jsonb_agg(jsonb_build_object(
           'valor_antes', x.valor_antes, 'valor_depois', x.valor_depois, 'meses_antigos', x.meses_antigos, 'meses_novos', x.meses_novos
         ) order by x.valor_antes desc, x.valor_depois desc), '[]'::jsonb)
  into v_anuais
  from (
    select distinct a.valor_antes, a.valor_depois, a.meses_antigos, a.meses_novos
    from interno.cobrancas_a_reajustar(p_vigente_desde, p_a_partir_de) a
    where not a.a_conferir and a.tipo = 'anual'
  ) x;

  -- o total (sem os a conferir, que ficam de fora)
  select count(*) filter (where not a.a_conferir)::integer,
         count(distinct a.pessoa_id) filter (where not a.a_conferir)::integer,
         coalesce(sum(a.valor_depois - a.valor_antes) filter (where not a.a_conferir), 0),
         count(*) filter (where a.a_conferir)::integer
  into v_cobrancas, v_associados, v_diferenca, v_a_conferir
  from interno.cobrancas_a_reajustar(p_vigente_desde, p_a_partir_de) a;

  -- quem fica de fora: o anual pago (fica no valor até março), as mensalidades do mês escolhido em diante já pagas
  -- (adiantado) e as com comprovante a conferir
  select jsonb_build_object(
           'anuais_pagos', count(*) filter (where c.tipo = 'anual'),
           'mensais_pagas', count(*) filter (where c.tipo = 'mensal' and c.competencia >= p_a_partir_de),
           'a_conferir', v_a_conferir)
  into v_fora
  from public.cobrancas c
  where c.exercicio = v_exercicio and c.situacao = 'paga' and c.arquivado_em is null and c.categoria <> 'jubilado'
    and (interno.valor_vigente_linha(c.categoria, c.tipo, greatest(c.competencia, p_a_partir_de))).vigente_desde = p_vigente_desde;

  return jsonb_build_object(
    'vigente_desde', p_vigente_desde,
    'a_partir_de', p_a_partir_de,
    'exercicio', v_exercicio,
    'linhas', v_linhas,
    'anuais', v_anuais,
    'cobrancas', v_cobrancas,
    'associados', v_associados,
    'diferenca', v_diferenca,
    'ficam_de_fora', v_fora
  );
end;
$$;

create function public.previa_do_reajuste(p_vigente_desde date, p_a_partir_de date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select interno.previa_do_reajuste(p_vigente_desde, p_a_partir_de);
$$;
comment on function public.previa_do_reajuste(date, date) is
  'A prévia do reajuste (nada muda): de quanto para quanto, a diferença, os associados e quem fica de fora.';


-- ---------------------------------------------------------------------
-- 7. O reajuste: um ato só (o histórico, os valores e os avisos no sino, R5), com a trava da geração
-- ---------------------------------------------------------------------
create function interno.reajustar_cobrancas(p_vigente_desde date, p_a_partir_de date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu        uuid := interno.minha_pessoa_id();
  v_papel     text;
  v_grupo     record;
  v_id        uuid;
  v_cobrancas integer;
  v_associados integer;
  v_diferenca numeric;
  v_mudadas   integer;
  v_avisados  integer := 0;
  v_quem      text;
  v_mes       text;
  v_pessoa    record;
begin
  if not (select interno.tenho_perfil('tesouraria', 'presidencia')) or v_eu is null then
    raise exception 'Só a tesouraria ou a presidência reajustam as cobranças.' using errcode = '42501';
  end if;
  v_papel := case when (select interno.tenho_perfil('tesouraria')) then 'tesouraria' else 'presidência' end;
  select * into v_grupo from interno.grupo_do_reajuste(p_vigente_desde, p_a_partir_de);

  -- a mesma trava da geração e da liberação: o reajuste, a geração e outro reajuste não correm juntos. Depois dela, as
  -- cobranças do exercício ficam presas (o comprovante novo também prende a cobrança, interno.informar_pagamento)
  perform pg_advisory_xact_lock(hashtext('comep: gerar cobranças'));
  perform 1 from public.cobrancas c
  where c.exercicio = v_grupo.exercicio and c.situacao = 'aberta' and c.arquivado_em is null and c.tipo in ('mensal', 'anual')
  for update;

  -- num comando só: o reajuste, o histórico de cada cobrança e o valor novo
  with alvo as materialized (
    select a.* from interno.cobrancas_a_reajustar(p_vigente_desde, p_a_partir_de) a where not a.a_conferir
  ),
  reajuste as (
    insert into public.reajustes_cobrancas (exercicio, vigente_desde, a_partir_de, aprovado_em_assembleia, ata,
                                            cobrancas, associados, diferenca, feito_por, papel)
    select v_grupo.exercicio, p_vigente_desde, p_a_partir_de, v_grupo.aprovado_em_assembleia, v_grupo.ata,
           count(*), count(distinct alvo.pessoa_id), coalesce(sum(alvo.valor_depois - alvo.valor_antes), 0), v_eu, v_papel
    from alvo
    having count(*) > 0
    returning id, cobrancas, associados, diferenca
  ),
  historico as (
    insert into public.cobrancas_reajustadas (reajuste_id, cobranca_id, valor_antes, valor_depois, anual_novo)
    select reajuste.id, alvo.cobranca_id, alvo.valor_antes, alvo.valor_depois, alvo.anual_novo
    from alvo cross join reajuste
    returning cobranca_id, valor_depois
  ),
  novo_valor as (
    update public.cobrancas c set valor = h.valor_depois
    from historico h
    where c.id = h.cobranca_id
    returning c.id
  )
  select r.id, r.cobrancas, r.associados, r.diferenca, (select count(*) from novo_valor)
  into v_id, v_cobrancas, v_associados, v_diferenca, v_mudadas
  from reajuste r;

  if v_id is null then
    raise exception 'Nenhuma cobrança em aberto deste valor está no valor antigo: nada a reajustar.';
  end if;
  if v_mudadas <> v_cobrancas then
    raise exception 'O reajuste não mudou todas as cobranças da prévia (% de %): nada foi reajustado. Tente de novo.', v_mudadas, v_cobrancas;
  end if;

  -- R5: o aviso no sino de cada associado, com o valor novo, desde quando e a assembleia
  v_quem := coalesce(interno.assembleia_do_dia(v_grupo.aprovado_em_assembleia), 'assembleia')
            || ' de ' || to_char(v_grupo.aprovado_em_assembleia, 'DD/MM/YYYY');
  v_mes := interno.mes_por_extenso(p_a_partir_de);
  for v_pessoa in
    select c.pessoa_id,
           bool_or(c.tipo = 'anual') as anual,
           (array_agg(cr.valor_depois order by c.tipo desc, c.competencia))[1] as valor
    from public.cobrancas_reajustadas cr
    join public.cobrancas c on c.id = cr.cobranca_id
    where cr.reajuste_id = v_id
    group by c.pessoa_id
  loop
    v_avisados := v_avisados + interno.notificar(
      array[v_pessoa.pessoa_id],
      'mensalidade',
      case when v_pessoa.anual then 'Plano anual reajustado' else 'Mensalidade reajustada' end,
      case when v_pessoa.anual
           then format('Seu plano anual em aberto passou a %s, com o valor novo a partir de %s, pela %s. O que já foi pago não muda.',
                       interno.em_reais(v_pessoa.valor), v_mes, v_quem)
           else format('Sua mensalidade passou a %s a partir de %s, pela %s. O que já foi pago não muda.',
                       interno.em_reais(v_pessoa.valor), v_mes, v_quem)
      end,
      '/minhas-mensalidades',
      'reajuste:' || v_id::text,
      false,
      now(),
      v_eu
    );
  end loop;

  return jsonb_build_object('id', v_id, 'cobrancas', v_cobrancas, 'associados', v_associados, 'diferenca', v_diferenca,
                            'avisados', v_avisados);
end;
$$;

create function public.reajustar_cobrancas(p_vigente_desde date, p_a_partir_de date)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select interno.reajustar_cobrancas(p_vigente_desde, p_a_partir_de);
$$;
comment on function public.reajustar_cobrancas(date, date) is
  'Reajusta as cobranças em aberto ao valor novo (a tesouraria ou a presidência), com o histórico e o aviso no sino.';


-- ---------------------------------------------------------------------
-- 8. O associado (Minhas mensalidades): o "era" das suas cobranças e o último reajuste, com o aviso do sino
-- ---------------------------------------------------------------------
create function interno.meus_reajustes(p_exercicio integer)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with minhas as (
    select cr.cobranca_id, cr.valor_antes, cr.valor_depois, c.tipo, c.competencia, r.id as reajuste_id, r.criado_em,
           r.a_partir_de, r.aprovado_em_assembleia
    from public.cobrancas_reajustadas cr
    join public.reajustes_cobrancas r on r.id = cr.reajuste_id and r.arquivado_em is null
    join public.cobrancas c on c.id = cr.cobranca_id
    where c.pessoa_id = interno.minha_pessoa_id() and c.exercicio = p_exercicio and cr.arquivado_em is null
  ),
  era as (
    -- o valor antes do último reajuste de cada cobrança
    select distinct on (m.cobranca_id) m.cobranca_id, m.valor_antes
    from minhas m
    order by m.cobranca_id, m.criado_em desc
  ),
  ultimo as (
    select m.* from minhas m order by m.criado_em desc, m.tipo desc, m.competencia limit 1
  )
  select jsonb_build_object(
    'cobrancas', coalesce((select jsonb_object_agg(e.cobranca_id, e.valor_antes) from era e), '{}'::jsonb),
    'ultimo', (select jsonb_build_object(
                 'tipo', u.tipo,
                 'valor', u.valor_depois,
                 'a_partir_de', u.a_partir_de,
                 'aprovado_em_assembleia', u.aprovado_em_assembleia,
                 'assembleia', interno.assembleia_do_dia(u.aprovado_em_assembleia),
                 'aviso', n.texto,
                 'avisado_em', n.quando)
               from ultimo u
               left join public.notificacoes n
                 on n.pessoa_id = interno.minha_pessoa_id() and n.chave = 'reajuste:' || u.reajuste_id::text)
  );
$$;

create function public.meus_reajustes(p_exercicio integer)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select interno.meus_reajustes(p_exercicio);
$$;
comment on function public.meus_reajustes(integer) is
  'As cobranças reajustadas de quem chama, no exercício: o valor de antes e o último reajuste, com o aviso do sino.';


-- ---------------------------------------------------------------------
-- 9. Permissões: as internas, de ninguém; as da API, só para quem tem login (elas conferem o papel)
-- ---------------------------------------------------------------------
revoke all on function interno.valor_vigente_linha(public.categoria_contribuicao, public.tipo_valor, date) from public, anon, authenticated;
revoke all on function interno.primeiro_mes_da_vigencia(date) from public, anon, authenticated;
revoke all on function interno.mes_do_exercicio(date, integer) from public, anon, authenticated;
revoke all on function interno.grupo_do_reajuste(date, date) from public, anon, authenticated;
revoke all on function interno.cobrancas_a_reajustar(date, date) from public, anon, authenticated;
revoke all on function interno.situacao_dos_reajustes(integer, date) from public, anon, authenticated;
revoke all on function interno.previa_do_reajuste(date, date) from public, anon, authenticated;
revoke all on function interno.reajustar_cobrancas(date, date) from public, anon, authenticated;
revoke all on function interno.meus_reajustes(integer) from public, anon, authenticated;
revoke all on function public.situacao_dos_reajustes(integer) from public, anon;
revoke all on function public.previa_do_reajuste(date, date) from public, anon;
revoke all on function public.reajustar_cobrancas(date, date) from public, anon;
revoke all on function public.meus_reajustes(integer) from public, anon;
grant execute on function public.situacao_dos_reajustes(integer) to authenticated;
grant execute on function public.previa_do_reajuste(date, date) to authenticated;
grant execute on function public.reajustar_cobrancas(date, date) to authenticated;
grant execute on function public.meus_reajustes(integer) to authenticated;
