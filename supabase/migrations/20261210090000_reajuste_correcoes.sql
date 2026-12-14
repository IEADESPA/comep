-- As correções do portão do reajuste das cobranças em aberto (issue #136; o portão de 10/12/2026). A 20261209150000 já
-- está no comep-teste, por isso a correção vem nesta migração nova:
--   * B1, I2 e I3: o plano anual em aberto é sempre a soma, mês a mês, de 1/12 do anual que cada mês vale. Cada mês que
--     o anual cobre fica com o preço do último acontecimento que o alcançou: a geração (o anual que valia naquele mês
--     quando a cobrança nasceu), cada reajuste da cobrança (do mês dele em diante, nos meses que o seu valor governava
--     quando foi feito) e, na prévia, o reajuste que se prevê. Assim, dois valores novos no mesmo exercício dão o mesmo
--     resultado em qualquer ordem, mesmo com o segundo lançado depois do primeiro reajuste (B1); o valor corrigido na
--     mesma vigência volta ao aviso também no anual (I2); e o reajuste refeito a partir de um mês anterior leva o anual
--     junto (I3);
--   * I4: o reajuste é do exercício do mês escolhido. O valor com vigência no exercício anterior, lançado depois de o
--     exercício novo nascer, aparece no aviso do exercício novo (começando em abril) e é reajustado nele;
--   * I5 (decisão do presidente, 10/12/2026): só o associado ativo entra no reajuste; o desligado e o falecido ficam de
--     fora (as cobranças deles não mudam e eles não recebem o aviso);
--   * I1: o plano anual que nasce depois (na geração e na troca do mensal pelo anual) já nasce no valor de cada mês: a
--     soma de 1/12 do anual em vigor em cada mês que ele cobre. Sem valor novo no meio do exercício, é o de sempre (o
--     anual cheio, ou 11/12 dele, e assim por diante);
--   * m1 e m2 (a liberação, #135): no "só informar", a data da assembleia tem o piso das datas do sistema; e a ata só
--     de espaço invisível (ou sem letra nem número) conta como faltando, também na trava da liberação e no reajuste.
-- E as da reconferência de 14/12/2026 (a migração ainda não tinha sido aplicada em lugar nenhum):
--   * N1 e N3: o plano anual guarda os meses que substitui. Na troca do mensal pelo anual com um mês pago adiantado (ou
--     com comprovante a conferir) no meio, ele substitui só as mensalidades trocadas; nasce pela soma de 1/12 do anual
--     em vigor em cada UM DESSES meses (N3), e o reajuste só olha para eles (N1: antes, ele cobrava de novo o mês pago
--     como mensalidade);
--   * N2: a prévia da liberação faz a conta do anual da geração (a mesma função) e diz se os meses têm valores
--     diferentes (a tela deixa de dizer "N/12 do valor" nesse caso).
-- E as da reconferência 2 (14/12/2026): os meses pela história contam o mês em que a mensalidade cancelada pela
-- jubilação foi refeita e trocada pelo plano (m1), e valem também para o anual que não guardou os meses, como o pago
-- de antes desta migração que depois é estornado (m2).
-- A volta (o plano de volta do PR): cada função recriada volta à versão de antes, letra por letra; saem as funções
-- novas e a coluna dos meses do anual.


-- ---------------------------------------------------------------------
-- 0. Os meses que o plano anual substitui (N1 e N3 da reconferência). Guardados na cobrança anual: a geração guarda do
--    primeiro mês até março; a troca do mensal pelo anual, só as mensalidades que ela troca. Sem eles (o anual de
--    antes desta migração que não estava em aberto, como o pago que depois é estornado, ou o lançado fora destas
--    funções): os meses pela história das mensalidades (m2 da reconferência 2)
-- ---------------------------------------------------------------------
alter table public.cobrancas add column meses_do_anual date[];
comment on column public.cobrancas.meses_do_anual is
  'Só no plano anual: os meses que ele substitui (o primeiro dia de cada). Nulo: os meses pela história das mensalidades.';

create function interno.meses_ate_marco(p_de date, p_exercicio integer)
returns date[]
language sql
immutable
set search_path = ''
as $$
  select coalesce(array_agg(g::date order by g), '{}')
  from generate_series(p_de::timestamp, make_date(p_exercicio + 1, 3, 1)::timestamp, interval '1 month') g;
$$;
comment on function interno.meses_ate_marco(date, integer) is
  'Os meses (o primeiro dia de cada) de um mês até março, o fim do exercício.';

-- Os meses pela história das mensalidades, da competência a março: fica fora o mês em que alguma mensalidade continuou
-- (paga, a conferir, em aberto ou cancelada à mão); com só as canceladas pela troca de plano e pela jubilação, o mês
-- entra se uma delas foi trocada pelo plano (a cancelada pela jubilação a geração refaz, e a troca leva a nova: m1 da
-- reconferência 2); o mês que nunca teve mensalidade (o anual que nasceu anual) também entra
create function interno.meses_do_anual_pela_historia(p_cobranca public.cobrancas)
returns date[]
language sql
stable
set search_path = ''
as $$
  select coalesce(array_agg(m.mes order by m.mes), '{}')
  from unnest(interno.meses_ate_marco(p_cobranca.competencia, p_cobranca.exercicio)) m (mes)
  cross join lateral (
    select count(*) filter (where x.situacao <> 'cancelada' or x.cancelada_como is null
                                  or x.cancelada_como not in ('plano', 'jubilado')) as continuou,
           count(*) filter (where x.situacao = 'cancelada' and x.cancelada_como = 'plano') as trocadas,
           count(*) as todas
    from public.cobrancas x
    where x.pessoa_id = p_cobranca.pessoa_id and x.exercicio = p_cobranca.exercicio and x.tipo = 'mensal'
      and x.competencia = m.mes and x.arquivado_em is null
  ) h
  where h.continuou = 0 and (h.trocadas > 0 or h.todas = 0);
$$;
comment on function interno.meses_do_anual_pela_historia(public.cobrancas) is
  'Os meses que o plano anual substituiu, pela história das mensalidades (para o anual que não guardou os meses).';

create function interno.meses_do_anual(p_cobranca public.cobrancas)
returns date[]
language sql
stable
set search_path = ''
as $$
  select coalesce(p_cobranca.meses_do_anual, interno.meses_do_anual_pela_historia(p_cobranca));
$$;
comment on function interno.meses_do_anual(public.cobrancas) is
  'Os meses que o plano anual substitui: os guardados nele ou, sem eles, os meses pela história das mensalidades.';

-- o plano anual em aberto de antes desta migração guarda os meses pela história, como os que nascem daqui em diante (o
-- pago e o cancelado não são tocados: se um voltar a ficar em aberto, a mesma conta vale na hora)
update public.cobrancas c
set meses_do_anual = interno.meses_do_anual_pela_historia(c)
where c.tipo = 'anual' and c.situacao = 'aberta' and c.arquivado_em is null and c.meses_do_anual is null;


-- ---------------------------------------------------------------------
-- 1. O valor que valia num dia, num instante do passado (para refazer a conta do anual pela história)
-- ---------------------------------------------------------------------
create function interno.valor_vigente_no_instante(p_categoria public.categoria_contribuicao, p_tipo public.tipo_valor,
                                                  p_data date, p_instante timestamptz)
returns public.valores_contribuicao
language sql
stable
security definer
set search_path = ''
as $$
  select v.*
  from public.valores_contribuicao v
  where v.categoria = p_categoria and v.tipo = p_tipo and v.vigente_desde <= p_data
    and v.criado_em <= p_instante and (v.arquivado_em is null or v.arquivado_em > p_instante)
  order by v.vigente_desde desc, v.criado_em desc
  limit 1;
$$;
comment on function interno.valor_vigente_no_instante(public.categoria_contribuicao, public.tipo_valor, date, timestamptz) is
  'O valor em vigor num dia, como estava lançado num instante (sem o que foi lançado depois e com o que foi arquivado depois).';


-- ---------------------------------------------------------------------
-- 2. O anual de alguns meses (I1, N3 e N2): a soma de 1/12 do anual em vigor em cada mês, arredondada uma vez. Sem
--    valor anual em algum dos meses, nulo. A geração, a troca do mensal pelo anual e a prévia da liberação usam esta
-- ---------------------------------------------------------------------
create function interno.anual_dos_meses(p_categoria public.categoria_contribuicao, p_meses date[])
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select case when count(v.valor) = cardinality(p_meses) then round(sum(v.valor) / 12.0, 2) end
  from unnest(p_meses) m (mes)
  cross join lateral (select interno.valor_vigente(p_categoria, 'anual', m.mes) as valor) v;
$$;
comment on function interno.anual_dos_meses(public.categoria_contribuicao, date[]) is
  'O anual dos meses que ele cobre: 1/12 do anual em vigor em cada mês (o cheio, sem valor novo no meio do exercício).';


-- ---------------------------------------------------------------------
-- 3. O anual em aberto mês a mês (B1, I2 e I3). Cada mês que ele cobre (os meses que substitui, N1) vale 1/12 do anual
--    que o último acontecimento que o alcançou deu a ele: (1) a geração, (2) cada reajuste da cobrança e (3) o reajuste
--    previsto (p_vigente_desde e p_a_partir_de; nulos, a conta de hoje, sem ele)
-- ---------------------------------------------------------------------
create function interno.anual_mes_a_mes(p_cobranca_id uuid, p_vigente_desde date, p_a_partir_de date)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select round(sum(coalesce(
           -- (3) o reajuste previsto: do mês escolhido em diante, nos meses que o valor escolhido governa hoje
           case when p_vigente_desde is not null and m.mes >= p_a_partir_de and agora.vigente_desde = p_vigente_desde
                then agora.valor end,
           -- (2) o último reajuste da cobrança que alcançou o mês: do mês dele em diante, se o mês era do seu valor
           (select cr.anual_novo
            from public.cobrancas_reajustadas cr
            join public.reajustes_cobrancas r on r.id = cr.reajuste_id and r.arquivado_em is null
            where cr.cobranca_id = c.id and cr.arquivado_em is null and cr.anual_novo is not null
              and m.mes >= r.a_partir_de
              and (interno.valor_vigente_no_instante(c.categoria, 'anual', m.mes, r.criado_em)).vigente_desde = r.vigente_desde
            order by r.criado_em desc, r.id desc
            limit 1),
           -- (1) a geração: o anual que valia no mês quando a cobrança nasceu
           (interno.valor_vigente_no_instante(c.categoria, 'anual', m.mes, c.criado_em)).valor,
           -- uma cobrança de antes de qualquer valor lançado: o de hoje
           agora.valor
         )) / 12.0, 2)
  from public.cobrancas c
  cross join lateral unnest(interno.meses_do_anual(c)) m (mes)
  cross join lateral interno.valor_vigente_linha(c.categoria, 'anual', m.mes) agora
  where c.id = p_cobranca_id and c.tipo = 'anual';
$$;
comment on function interno.anual_mes_a_mes(uuid, date, date) is
  'O anual em aberto mês a mês: 1/12 do anual que a geração, os reajustes e o reajuste previsto deram a cada mês.';


-- ---------------------------------------------------------------------
-- 4. O valor novo escolhido (o grupo) e o mês: o reajuste passa a ser do exercício do mês escolhido (I4)
-- ---------------------------------------------------------------------
create or replace function interno.grupo_do_reajuste(p_vigente_desde date, p_a_partir_de date)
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
  if extract(day from p_a_partir_de) <> 1 then
    raise exception 'O reajuste começa no primeiro dia de um mês.';
  end if;
  if p_a_partir_de < v_primeiro then
    raise exception 'Não pode ser antes de %: até lá valia o valor antigo.', interno.mes_por_extenso(v_primeiro);
  end if;
  -- o reajuste é do exercício do mês escolhido (o I4 do portão): o valor de antes do exercício também o alcança
  v_exercicio := interno.exercicio_de(p_a_partir_de);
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
-- 5. As cobranças do valor novo que ainda estão no valor antigo (o aviso, a prévia e o reajuste usam esta, só ela)
--    * só as do exercício do mês escolhido (I4), de quem é associado ativo (I5: o desligado e o falecido ficam de fora);
--    * a mensalidade: em aberto, do mês escolhido em diante, cujo valor em vigor no mês é o do grupo e é outro;
--    * o anual em aberto: o anual mês a mês com o reajuste (interno.anual_mes_a_mes), quando o grupo muda algum mês
--      dele (a conta sem o reajuste dá outro valor) e o valor muda. O mesmo reajuste refeito não muda nada. Os meses
--      (os cobertos e, deles, os novos) são só os que o anual substitui (N1);
--    * a_conferir: tem comprovante esperando a tesouraria (R4: fica de fora).
-- ---------------------------------------------------------------------
create or replace function interno.cobrancas_a_reajustar(p_vigente_desde date, p_a_partir_de date)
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
    select interno.exercicio_de(p_a_partir_de) as exercicio
  ),
  abertas as (
    select c.id, c.pessoa_id, c.tipo, c.categoria, c.competencia, c.valor,
           case when c.tipo = 'anual' then interno.meses_do_anual(c) end as meses
    from public.cobrancas c
    cross join ex
    where c.exercicio = ex.exercicio and c.situacao = 'aberta' and c.arquivado_em is null and c.categoria <> 'jubilado'
      and exists (select 1 from public.associados a
                  where a.pessoa_id = c.pessoa_id and a.arquivado_em is null and a.situacao = 'ativo')
  ),
  mensais as (
    select c.id, c.pessoa_id, c.tipo, c.categoria, c.competencia, c.valor as antes, l.valor as depois,
           null::numeric as anual_novo, null::integer as novos, null::integer as antigos
    from abertas c
    cross join lateral interno.valor_vigente_linha(c.categoria, 'mensal', c.competencia) l
    where c.tipo = 'mensal' and c.competencia >= p_a_partir_de
      and l.vigente_desde = p_vigente_desde and l.valor <> c.valor
  ),
  anuais as (
    select c.id, c.pessoa_id, c.tipo, c.categoria, c.competencia, c.valor as antes, l.valor as anual_novo,
           -- os meses que o anual substitui e, deles, os que o grupo governa a partir do mês escolhido
           cardinality(c.meses) as cobertos,
           (select count(*)::integer
            from unnest(c.meses) m (mes)
            where m.mes >= p_a_partir_de
              and (interno.valor_vigente_linha(c.categoria, 'anual', m.mes)).vigente_desde = p_vigente_desde) as novos,
           interno.anual_mes_a_mes(c.id, p_vigente_desde, p_a_partir_de) as depois,
           interno.anual_mes_a_mes(c.id, null, null) as sem
    from abertas c
    cross join lateral interno.valor_vigente_linha(c.categoria, 'anual', p_vigente_desde) l
    where c.tipo = 'anual' and l.vigente_desde = p_vigente_desde
  ),
  todas as (
    select m.id, m.pessoa_id, m.tipo, m.categoria, m.competencia, m.antes, m.depois, m.anual_novo, m.novos, m.antigos
    from mensais m
    union all
    select a.id, a.pessoa_id, a.tipo, a.categoria, a.competencia, a.antes, a.depois, a.anual_novo, a.novos, a.cobertos - a.novos
    from anuais a
    where a.novos > 0 and a.depois <> a.sem
  )
  select t.id, t.pessoa_id, t.tipo, t.categoria, t.competencia, t.antes, t.depois, t.anual_novo, t.novos, t.antigos,
         exists (select 1 from public.informes_pagamento i
                 where i.cobranca_id = t.id and i.situacao = 'pendente' and i.arquivado_em is null)
  from todas t
  where t.depois <> t.antes;
$$;


-- ---------------------------------------------------------------------
-- 6. A situação (Cobranças do ano): também o valor de antes do exercício que ainda tem cobranças dele no valor antigo (I4)
-- ---------------------------------------------------------------------
create or replace function interno.situacao_dos_reajustes(p_exercicio integer, p_hoje date)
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

  -- cada vigência cujo primeiro mês cai no exercício e, vinda de antes, a que governa abril do exercício (o I4 do
  -- portão: lançada depois de o exercício nascer, ela pode ter cobranças dele no valor antigo; só aparece se tiver, ou
  -- se já foi reajustada nele). O mês de começo é o do primeiro reajuste dela no exercício, ou o primeiro mês dela nele
  with de_antes as (
    select distinct (interno.valor_vigente_linha(x.categoria, x.tipo, make_date(p_exercicio, 4, 1))).vigente_desde as vigente_desde
    from (select distinct v.categoria, v.tipo
          from public.valores_contribuicao v
          where v.arquivado_em is null and v.tipo in ('mensal', 'anual') and v.categoria <> 'jubilado') x
  ),
  grupos as (
    select v.vigente_desde,
           interno.primeiro_mes_da_vigencia(v.vigente_desde) as primeiro_mes,
           interno.primeiro_mes_da_vigencia(v.vigente_desde) < make_date(p_exercicio, 4, 1) as de_antes,
           (array_agg(v.aprovado_em_assembleia order by v.aprovado_em_assembleia desc nulls last, v.criado_em desc))[1] as aprovado,
           (array_agg(nullif(btrim(coalesce(v.ata, ''), E' \t\r\n'), '') order by v.aprovado_em_assembleia desc nulls last, v.criado_em desc))[1] as ata,
           bool_or(not interno.tem_assembleia(v.aprovado_em_assembleia, v.ata)) as sem_assembleia,
           (array_agg(v.criado_por order by v.criado_em desc))[1] as lancado_por,
           max(v.criado_em) as lancado_em,
           jsonb_agg(jsonb_build_object('categoria', v.categoria, 'tipo', v.tipo, 'valor', v.valor) order by v.categoria, v.tipo) as valores
    from public.valores_contribuicao v
    where v.arquivado_em is null and v.tipo in ('mensal', 'anual') and v.categoria <> 'jubilado'
      and (interno.primeiro_mes_da_vigencia(v.vigente_desde) between make_date(p_exercicio, 4, 1) and make_date(p_exercicio + 1, 3, 1)
           or v.vigente_desde in (select d.vigente_desde from de_antes d))
    group by v.vigente_desde
  ),
  com_comeco as (
    select g.*,
           coalesce((select min(r.a_partir_de) from public.reajustes_cobrancas r
                     where r.arquivado_em is null and r.exercicio = p_exercicio and r.vigente_desde = g.vigente_desde),
                    greatest(g.primeiro_mes, make_date(p_exercicio, 4, 1))) as a_partir_de,
           exists (select 1 from public.reajustes_cobrancas r
                   where r.arquivado_em is null and r.exercicio = p_exercicio and r.vigente_desde = g.vigente_desde) as reajustado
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
         ) order by g.vigente_desde)
         filter (where not g.de_antes or g.reajustado or coalesce(n.pendentes, 0) + coalesce(n.a_conferir, 0) > 0), '[]'::jsonb)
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


-- ---------------------------------------------------------------------
-- 7. A geração (a última versão é a da 20261208180000): o anual que nasce cobra cada mês pelo anual em vigor nele (I1)
--    e guarda os meses que substitui (do primeiro mês até março)
-- ---------------------------------------------------------------------
create or replace function interno.gerar_cobrancas_pessoa(p_pessoa_id uuid, p_exercicio integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_assoc       record;
  v_config      public.config_financeiro;
  v_plano       public.tipo_valor;
  v_inicio      date := make_date(p_exercicio, 4, 1);
  v_primeiro    date;
  v_meses       date[];
  v_competencia date;
  v_valor       numeric;
  v_criadas     integer := 0;
begin
  -- a mesma trava da troca de plano: gerar e trocar ao mesmo tempo não duplicam cobranças
  perform pg_advisory_xact_lock(hashtext('comep: plano ' || p_pessoa_id::text));
  select a.pessoa_id, a.admitido_em, a.jubilado, v.categoria_contribuicao,
         (a.criado_em at time zone 'America/Belem')::date as cadastrado_em
  into v_assoc
  from public.associados a
  join public.vw_associados v on v.id = a.id
  where a.pessoa_id = p_pessoa_id and a.arquivado_em is null and a.situacao = 'ativo';
  if not found or v_assoc.jubilado then
    return 0; -- não é associado ativo, ou é jubilado (isento)
  end if;

  select * into v_config from public.config_financeiro where id;
  select tipo into v_plano from public.planos_contribuicao
  where pessoa_id = p_pessoa_id and exercicio = p_exercicio and arquivado_em is null;
  -- o primeiro mês: o do exercício, o da admissão e, na liberação, o primeiro que ainda não venceu nela. Quem é
  -- cadastrado depois da liberação (mesmo com a admissão antiga) paga só a partir do cadastro, sem nada vencido (a
  -- pergunta 4, 09/12/2026): o primeiro mês que vence DEPOIS do dia do cadastro, porque a rotina só gera na madrugada
  -- seguinte. Para quem foi cadastrado antes, esse piso nunca passa o da liberação. Sem a liberação, ele não vale (o
  -- greatest ignora o nulo)
  v_primeiro := greatest(v_inicio,
                         date_trunc('month', coalesce(v_assoc.admitido_em, v_inicio))::date,
                         coalesce(interno.primeiro_mes_que_nasce(v_config.cobranca_automatica_desde), v_inicio),
                         case when v_config.cobranca_automatica_desde is not null
                              then interno.primeiro_mes_que_nasce(v_assoc.cadastrado_em + 1) end);
  if v_primeiro > make_date(p_exercicio + 1, 3, 1) then
    return 0; -- admitido ou cadastrado depois do fim do exercício, ou o exercício inteiro venceu antes da liberação
  end if;

  -- o anual só com valor anual em vigor no exercício; sem ele (de janeiro a março de 2027), o anual escolhido antes
  -- é cobrado como mensal (I-2 do portão do bloco 14)
  v_valor := interno.valor_vigente(v_assoc.categoria_contribuicao, 'anual', v_inicio);
  if coalesce(v_plano, 'mensal') = 'anual' and v_valor is not null then
    -- o anual cobre do primeiro mês até março; admitido no meio (ou a liberação no meio, ou o cadastro depois dela) paga
    -- só os meses que faltam, cada um por 1/12 do anual em vigor nele (o I1 do portão do reajuste: depois de um valor
    -- novo no meio do exercício, o anual já nasce nele). A prévia da liberação faz esta mesma conta
    v_meses := interno.meses_ate_marco(v_primeiro, p_exercicio);
    if not exists (
      select 1 from public.cobrancas c
      where c.pessoa_id = p_pessoa_id and c.exercicio = p_exercicio and c.tipo in ('mensal', 'anual')
        and (c.situacao <> 'cancelada' or (c.tipo = 'anual' and c.cancelada_como = 'manual'))
        and c.arquivado_em is null
    ) then
      insert into public.cobrancas (pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor, observacao,
                                    meses_do_anual)
      values (p_pessoa_id, p_exercicio, 'anual', v_primeiro,
              case when v_primeiro = v_inicio then interno.vencimento_anual(p_exercicio)
                   else v_primeiro + (v_config.dia_vencimento_mensal - 1) end,
              v_assoc.categoria_contribuicao,
              interno.anual_dos_meses(v_assoc.categoria_contribuicao, v_meses),
              case when cardinality(v_meses) < 12 then 'Anual proporcional: ' || cardinality(v_meses) || ' meses (até março).' end,
              v_meses);
      v_criadas := 1;
    end if;
    return v_criadas;
  end if;

  -- Mensal
  if exists (
    select 1 from public.cobrancas c
    where c.pessoa_id = p_pessoa_id and c.exercicio = p_exercicio and c.tipo = 'anual'
      and (c.situacao <> 'cancelada' or c.cancelada_como = 'manual') and c.arquivado_em is null
  ) then
    return 0;
  end if;
  for m in 0..11 loop
    v_competencia := (v_inicio + make_interval(months => m))::date;
    continue when v_competencia < v_primeiro;
    v_valor := interno.valor_vigente(v_assoc.categoria_contribuicao, 'mensal', v_competencia);
    continue when v_valor is null;
    if not exists (
      select 1 from public.cobrancas c
      where c.pessoa_id = p_pessoa_id and c.tipo = 'mensal' and c.competencia = v_competencia
        and (c.situacao <> 'cancelada' or c.cancelada_como = 'manual') and c.arquivado_em is null
    ) then
      insert into public.cobrancas (pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor)
      values (p_pessoa_id, p_exercicio, 'mensal', v_competencia, v_competencia + (v_config.dia_vencimento_mensal - 1),
              v_assoc.categoria_contribuicao, v_valor);
      v_criadas := v_criadas + 1;
    end if;
  end loop;
  return v_criadas;
end;
$$;


-- ---------------------------------------------------------------------
-- 8. A troca do mensal pelo anual (a última versão é a da 20261127170000): o mesmo (I1), e o anual guarda as
--    mensalidades que troca (N3): com um mês pago adiantado ou a conferir no meio, só os meses trocados
-- ---------------------------------------------------------------------
create or replace function interno.escolher_plano(p_pessoa_id uuid, p_exercicio integer, p_tipo public.tipo_valor)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_atual public.tipo_valor;
  v_categoria public.categoria_contribuicao;
  v_mes date := date_trunc('month', current_date)::date;
  v_desde date;
  v_meses date[];
  v_competencia date;
  v_vencimento date;
  v_valor numeric;
  v_anual public.cobrancas;
begin
  if p_tipo not in ('mensal', 'anual') then
    raise exception 'Escolha mensal ou anual.' using errcode = 'P0001';
  end if;
  if not (p_pessoa_id = (select interno.minha_pessoa_id()) or (select interno.tenho_perfil('tesouraria', 'presidencia'))) then
    raise exception 'Só o próprio associado ou a tesouraria escolhem o plano.' using errcode = '42501';
  end if;
  select v.categoria_contribuicao into v_categoria
  from public.associados a join public.vw_associados v on v.id = a.id
  where a.pessoa_id = p_pessoa_id and a.arquivado_em is null and a.situacao = 'ativo';
  if not found then
    raise exception 'Só associado ativo tem plano de contribuição.' using errcode = 'P0001';
  end if;
  -- o anual só com valor anual em vigor no exercício: de janeiro a março de 2027, só o mensal (I-2 do portão do bloco 14)
  if p_tipo = 'anual' and interno.valor_vigente(v_categoria, 'anual', make_date(p_exercicio, 4, 1)) is null then
    raise exception 'Neste exercício não há valor anual em vigor: por enquanto, só o plano mensal.' using errcode = 'P0001';
  end if;
  -- uma troca de cada vez para a mesma pessoa
  perform pg_advisory_xact_lock(hashtext('comep: plano ' || p_pessoa_id::text));
  -- as cobranças do exercício ficam presas até o fim: um pagamento registrado ao mesmo tempo espera e vê a troca
  perform 1 from public.cobrancas where pessoa_id = p_pessoa_id and exercicio = p_exercicio for update;

  select tipo into v_atual from public.planos_contribuicao
  where pessoa_id = p_pessoa_id and exercicio = p_exercicio and arquivado_em is null;
  if v_atual = p_tipo then
    return; -- já é este o plano
  end if;

  if exists (
    select 1 from public.cobrancas where pessoa_id = p_pessoa_id and exercicio = p_exercicio and tipo in ('mensal', 'anual')
  ) then
    if p_tipo = 'anual' then
      -- sem nenhuma mensalidade paga (ou informada) no exercício, todas viram o anual; com alguma, só deste mês em diante
      v_desde := case when exists (
        select 1 from public.cobrancas c
        where c.pessoa_id = p_pessoa_id and c.exercicio = p_exercicio and c.tipo = 'mensal' and c.arquivado_em is null
          and (c.situacao = 'paga' or exists (select 1 from public.informes_pagamento i where i.cobranca_id = c.id and i.situacao = 'pendente' and i.arquivado_em is null))
      ) then v_mes else '-infinity'::date end;
      select array_agg(c.competencia order by c.competencia), min(c.vencimento) into v_meses, v_vencimento
      from public.cobrancas c
      where c.pessoa_id = p_pessoa_id and c.exercicio = p_exercicio and c.tipo = 'mensal' and c.situacao = 'aberta'
        and c.arquivado_em is null and c.competencia >= v_desde
        and not exists (select 1 from public.informes_pagamento i where i.cobranca_id = c.id and i.situacao = 'pendente' and i.arquivado_em is null);
      if coalesce(cardinality(v_meses), 0) = 0 then
        raise exception 'Não há mensalidades em aberto deste mês até março para trocar pelo anual.' using errcode = 'P0001';
      end if;
      v_competencia := v_meses[1];
      -- o exercício inteiro (desde abril): o anual cheio, que vence na AGO; senão, proporcional aos meses trocados. Cada
      -- mês pelo anual em vigor nele (o I1 do portão do reajuste: depois de um valor novo no meio do exercício, já nasce
      -- nele), só nos meses que ele substitui (o N3 da reconferência: o mês pago ou a conferir no meio fica de fora)
      v_valor := interno.anual_dos_meses(v_categoria, v_meses);
      if v_valor is null then
        raise exception 'Não há valor anual em vigor para esta categoria.' using errcode = 'P0001';
      end if;
      if cardinality(v_meses) >= 12 and v_competencia = make_date(p_exercicio, 4, 1) then
        v_vencimento := interno.vencimento_anual(p_exercicio);
      end if;
      update public.cobrancas c
      set situacao = 'cancelada', cancelada_como = 'plano', observacao = 'Plano trocado para anual.'
      where c.pessoa_id = p_pessoa_id and c.exercicio = p_exercicio and c.tipo = 'mensal' and c.situacao = 'aberta'
        and c.arquivado_em is null and c.competencia >= v_desde
        and not exists (select 1 from public.informes_pagamento i where i.cobranca_id = c.id and i.situacao = 'pendente' and i.arquivado_em is null);
      insert into public.cobrancas (pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor, observacao,
                                    meses_do_anual)
      values (p_pessoa_id, p_exercicio, 'anual', v_competencia, v_vencimento, v_categoria, v_valor,
              case when cardinality(v_meses) < 12 then 'Anual proporcional: ' || cardinality(v_meses) || ' meses (até março).' end,
              v_meses);
    else
      select * into v_anual from public.cobrancas
      where pessoa_id = p_pessoa_id and exercicio = p_exercicio and tipo = 'anual' and situacao <> 'cancelada'
        and arquivado_em is null
      order by competencia desc limit 1;
      if found then
        if v_anual.situacao = 'paga' then
          raise exception 'O anual deste exercício já está pago: não há o que trocar.' using errcode = 'P0001';
        end if;
        if exists (select 1 from public.informes_pagamento i where i.cobranca_id = v_anual.id and i.situacao = 'pendente' and i.arquivado_em is null) then
          raise exception 'O anual tem pagamento informado, aguardando a tesouraria.' using errcode = 'P0001';
        end if;
        update public.cobrancas
        set situacao = 'cancelada', cancelada_como = 'plano', observacao = 'Plano trocado para mensal.'
        where id = v_anual.id;
      end if;
    end if;
  end if;

  update public.planos_contribuicao set arquivado_em = now()
  where pessoa_id = p_pessoa_id and exercicio = p_exercicio and arquivado_em is null;
  insert into public.planos_contribuicao (pessoa_id, exercicio, tipo) values (p_pessoa_id, p_exercicio, p_tipo);

  if p_tipo = 'mensal' and exists (
    select 1 from public.cobrancas where pessoa_id = p_pessoa_id and exercicio = p_exercicio and tipo in ('mensal', 'anual')
  ) then
    perform interno.gerar_cobrancas_pessoa(p_pessoa_id, p_exercicio);
  end if;
end;
$$;


-- ---------------------------------------------------------------------
-- 9. Ter a assembleia (a última versão é a da 20261209130000; o m2 do portão): a ata conta quando tem ao menos uma
--    letra ou um número. A ata só de espaço, quebra de linha, tabulação ou espaço invisível conta como faltando
-- ---------------------------------------------------------------------
create or replace function interno.tem_assembleia(p_data date, p_ata text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_data is not null and coalesce(p_ata, '') ~ '[[:alnum:]]';
$$;
comment on function interno.tem_assembleia(date, text) is
  'Um valor tem a assembleia quando tem a data dela e a ata, com ao menos uma letra ou um número (a ata só de espaço, '
  'quebra de linha, tabulação ou espaço invisível conta como faltando). A regra única da trava da liberação, da tela, do '
  '"só informar" e do reajuste (rodada 42, R2).';


-- ---------------------------------------------------------------------
-- 10. O "só informar" (a última versão é a da 20261209130000; o m1 e o m2 do portão): a data da assembleia tem o piso
--     das datas do sistema (1900, como a data da igreja), e a ata, a regra de "ter a assembleia"
-- ---------------------------------------------------------------------
create or replace function interno.informar_assembleia_dos_valores(p_ids uuid[], p_data date, p_ata text, p_hoje date)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ata        text := nullif(btrim(coalesce(p_ata, ''), E' \t\r\n ​‌‍⁠﻿'), '');
  v_pedidos    integer;
  v_achados    integer;
  v_ja_tem     integer;
  v_informados integer;
begin
  if not (select interno.tenho_perfil('tesouraria', 'presidencia')) then
    raise exception 'Só a tesouraria ou a presidência informam a assembleia dos valores.' using errcode = '42501';
  end if;
  if p_data is null then
    raise exception 'Informe a data da assembleia que aprovou os valores.' using errcode = 'P0001';
  end if;
  if p_data > p_hoje then
    raise exception 'A data da assembleia não pode ser depois de hoje.' using errcode = 'P0001';
  end if;
  if p_data < date '1900-01-01' then
    raise exception 'Confira a data da assembleia: ela está antiga demais.' using errcode = 'P0001';
  end if;
  if not interno.tem_assembleia(p_data, v_ata) then
    raise exception 'Informe a ata da assembleia (o número ou a referência).' using errcode = 'P0001';
  end if;
  if length(v_ata) > 200 then
    raise exception 'A ata tem no máximo 200 caracteres.' using errcode = 'P0001';
  end if;
  select count(distinct i)::integer into v_pedidos from unnest(p_ids) as i where i is not null;
  if v_pedidos = 0 then
    raise exception 'Escolha ao menos um valor.' using errcode = 'P0001';
  end if;
  -- um ato só: as linhas travadas; o valor arquivado, o que não existe ou o que já tem a assembleia recusam tudo
  select count(*)::integer,
         count(*) filter (where interno.tem_assembleia(vc.aprovado_em_assembleia, vc.ata))::integer
  into v_achados, v_ja_tem
  from (
    select vc.aprovado_em_assembleia, vc.ata
    from public.valores_contribuicao vc
    where vc.id = any (p_ids) and vc.arquivado_em is null
    for update
  ) vc;
  if v_achados <> v_pedidos then
    raise exception 'Um dos valores escolhidos não existe ou foi arquivado: nada foi informado.' using errcode = 'P0001';
  end if;
  if v_ja_tem > 0 then
    raise exception 'Um dos valores escolhidos já tem a assembleia: para mudar, arquive e lance de novo. Nada foi informado.'
      using errcode = 'P0001';
  end if;
  update public.valores_contribuicao vc
  set aprovado_em_assembleia = p_data, ata = v_ata
  where vc.id = any (p_ids) and vc.arquivado_em is null;
  get diagnostics v_informados = row_count;
  return v_informados;
end;
$$;


-- ---------------------------------------------------------------------
-- 11. A situação da liberação (a última versão é a da 20261209130000; o N2 da reconferência): o anual que nasce, na
--     tela de antes de liberar, é a conta da geração (interno.anual_dos_meses, a mesma função), e diz se os meses têm
--     valores diferentes (um valor novo já lançado no meio do exercício)
-- ---------------------------------------------------------------------
create or replace function interno.situacao_da_liberacao(p_hoje date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_config      public.config_financeiro;
  v_liberacao   record;
  v_papel       text;
  v_nome        text;
  v_geradas     integer;
  v_inicio_val  date;
  v_exercicio   integer;
  v_inicio      date;
  v_primeiro    date;
  v_meses       integer;
  v_meses_do_anual date[];
  v_primeira    date;
  v_mensalidades integer := 0;
  v_valores     jsonb;
  v_pode        boolean;
  v_anual       jsonb;
  v_venc_anual  date;
begin
  if not (select interno.tenho_perfil('tesouraria', 'presidencia', 'conselho_fiscal')) then
    raise exception 'Só a tesouraria, a presidência e o Conselho Fiscal veem a liberação da cobrança.' using errcode = '42501';
  end if;
  select * into v_config from public.config_financeiro where id;

  -- quem liberou e quando (a auditoria da configuração: a linha em que o dia passou de nulo a preenchido, por alguém
  -- com login). Liberada pelo dono do banco (o comep-teste, pela migração), fica só o dia
  select a.usuario_id, a.ocorrido_em into v_liberacao
  from public.auditoria a
  where v_config.cobranca_automatica_desde is not null and a.usuario_id is not null
    and a.tabela = 'config_financeiro' and a.operacao = 'UPDATE'
    and a.dados_antes ->> 'cobranca_automatica_desde' is null
    and a.dados_depois ->> 'cobranca_automatica_desde' is not null
  order by a.id desc
  limit 1;
  if v_liberacao.ocorrido_em is not null then
    select p.nome into v_nome from public.pessoas p where p.usuario_id = v_liberacao.usuario_id;
    -- o papel que a pessoa tinha naquele instante (a tesouraria antes da presidência, se tinha os dois)
    select case when bool_or(pa.perfil = 'tesouraria') then 'tesouraria'
                when bool_or(pa.perfil = 'presidencia') then 'presidência' end
    into v_papel
    from public.perfis_acesso pa
    join public.pessoas p on p.id = pa.pessoa_id
    where p.usuario_id = v_liberacao.usuario_id
      and pa.criado_em <= v_liberacao.ocorrido_em
      and (pa.arquivado_em is null or pa.arquivado_em > v_liberacao.ocorrido_em);
    -- as que nasceram na hora: as da mesma transação da liberação (o mesmo instante e a mesma pessoa)
    select count(*)::integer into v_geradas
    from public.cobrancas c
    where c.criado_em = v_liberacao.ocorrido_em and c.criado_por = v_liberacao.usuario_id;
  end if;

  -- os valores que a cobrança vai usar (o mesmo conjunto da trava)
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', v.id,
           'categoria', v.categoria,
           'tipo', v.tipo,
           'valor', v.valor,
           'vigente_desde', v.vigente_desde,
           'aprovado_em_assembleia', v.aprovado_em_assembleia,
           'ata', nullif(btrim(coalesce(v.ata, ''), E' \t\r\n'), ''),
           'assembleia', interno.assembleia_do_dia(v.aprovado_em_assembleia),
           'lancado_por', (select p.nome from public.pessoas p where v.criado_por is not null and p.usuario_id = v.criado_por),
           'lancado_em', v.criado_em,
           'depois', v.depois,
           'sem_assembleia', v.sem_assembleia
         ) order by v.depois, v.vigente_desde, v.categoria, v.tipo), '[]'::jsonb),
         count(*) > 0 and count(*) filter (where v.sem_assembleia) = 0
  into v_valores, v_pode
  from interno.valores_da_liberacao(p_hoje) v;

  -- o que nasce se liberar hoje, pelas regras da geração (interno.gerar_cobrancas_pessoa, para quem já era associado):
  -- o exercício do dia, a partir do primeiro mês cuja mensalidade ainda não venceu
  v_exercicio := interno.exercicio_de(p_hoje);
  v_inicio := make_date(v_exercicio, 4, 1);
  v_primeiro := greatest(v_inicio, interno.primeiro_mes_que_nasce(p_hoje));
  if v_primeiro <= make_date(v_exercicio + 1, 3, 1) then
    v_meses_do_anual := interno.meses_ate_marco(v_primeiro, v_exercicio);
    v_meses := cardinality(v_meses_do_anual);
    -- as mensalidades: os meses com valor de mensalidade de quem paga
    select min(m.competencia), count(*)::integer into v_primeira, v_mensalidades
    from (
      select (v_inicio + make_interval(months => n))::date as competencia
      from generate_series(0, 11) n
    ) m
    where m.competencia >= v_primeiro
      and (interno.valor_vigente('nao_presidente', 'mensal', m.competencia) is not null
           or interno.valor_vigente('presidente_igreja', 'mensal', m.competencia) is not null);
    -- o anual de quem o escolheu: a conta da geração (interno.gerar_cobrancas_pessoa), proporcional aos meses que nascem
    -- (R1), cada mês pelo anual em vigor nele (o N2 da reconferência: com um valor novo já lançado no meio do exercício,
    -- os meses têm valores diferentes, e mes_a_mes diz isso à tela)
    select coalesce(jsonb_agg(jsonb_build_object(
             'categoria', k.categoria,
             'inteiro', k.inteiro,
             'valor', interno.anual_dos_meses(k.categoria, v_meses_do_anual),
             'mes_a_mes', (select count(distinct interno.valor_vigente(k.categoria, 'anual', m.mes)) > 1
                           from unnest(v_meses_do_anual) m (mes))
           ) order by k.categoria), '[]'::jsonb)
    into v_anual
    from (
      select c.categoria, interno.valor_vigente(c.categoria, 'anual', v_inicio) as inteiro
      from unnest(array['presidente_igreja', 'nao_presidente']::public.categoria_contribuicao[]) as c (categoria)
    ) k
    where k.inteiro is not null;
    v_venc_anual := case when v_primeiro = v_inicio then interno.vencimento_anual_liberada_em(v_exercicio, p_hoje)
                         else v_primeiro + (v_config.dia_vencimento_mensal - 1) end;
  else
    v_meses := 0;
    v_anual := '[]'::jsonb;
  end if;

  return jsonb_build_object(
    'hoje', p_hoje,
    'exercicio', interno.exercicio_de(p_hoje),
    'dia_vencimento', v_config.dia_vencimento_mensal,
    'liberada_em', v_config.cobranca_automatica_desde,
    'liberada_primeira_competencia', interno.primeiro_mes_que_nasce(v_config.cobranca_automatica_desde),
    'liberada_as', v_liberacao.ocorrido_em,
    'liberada_por', v_nome,
    'liberada_por_papel', v_papel,
    'geradas_na_liberacao', v_geradas,
    'pode_liberar', v_config.cobranca_automatica_desde is null and v_pode,
    'ativos', (select count(*)::integer from public.associados a where a.arquivado_em is null and a.situacao = 'ativo'),
    'jubilados', (select count(*)::integer from public.associados a where a.arquivado_em is null and a.situacao = 'ativo' and a.jubilado),
    'exercicio_dos_valores', interno.exercicio_de(interno.primeiro_mes_que_nasce(p_hoje)),
    'valores', v_valores,
    'nasce', jsonb_build_object(
      'exercicio', v_exercicio,
      'primeira_competencia', v_primeira,
      'mensalidades', v_mensalidades,
      'primeiro_vencimento', v_primeira + (v_config.dia_vencimento_mensal - 1),
      'meses_do_anual', v_meses,
      'vencimento_anual', case when jsonb_array_length(v_anual) > 0 then v_venc_anual end,
      'anual', v_anual
    )
  );
end;
$$;


-- ---------------------------------------------------------------------
-- 12. Permissões: as funções novas são internas, de ninguém (as recriadas mantêm as suas)
-- ---------------------------------------------------------------------
revoke all on function interno.meses_ate_marco(date, integer) from public, anon, authenticated;
revoke all on function interno.meses_do_anual(public.cobrancas) from public, anon, authenticated;
revoke all on function interno.meses_do_anual_pela_historia(public.cobrancas) from public, anon, authenticated;
revoke all on function interno.valor_vigente_no_instante(public.categoria_contribuicao, public.tipo_valor, date, timestamptz) from public, anon, authenticated;
revoke all on function interno.anual_dos_meses(public.categoria_contribuicao, date[]) from public, anon, authenticated;
revoke all on function interno.anual_mes_a_mes(uuid, date, date) from public, anon, authenticated;
