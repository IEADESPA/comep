-- Os menores do portão da cobrança automática (issue #144; o portão de 09/12/2026). Duas regras do presidente, que até
-- aqui só valiam no instante da liberação, passam a valer também depois dela:
--   * M1: nada é cobrado sem o valor aprovado em assembleia, com a data e a ata. O valor de mensalidade ou de anuidade
--     lançado sem a assembleia não é cobrado: vale o último aprovado (sem nenhum, nada nasce), até a tesouraria informar
--     a assembleia. O aviso do reajuste (a 10.13, issue #136) continua mostrando o valor novo e dizendo que ela falta;
--   * M3, M4 e M5: nenhuma mensalidade nasce vencida, seja qual for o dia em que se gera. A geração passa a saber esse
--     dia: o mês que já venceu nele não nasce, mesmo com o dia de vencimento mudado depois da liberação (M3) ou com a
--     rotina parada no dia do vencimento (M5); e o anual inteiro de quem chega depois da AGO vence com a primeira
--     mensalidade, como na liberação (M4; a R1 da rodada 42).
-- A rotina parada na virada do exercício (o I2 do portão): parada de 1º a 10/04, abril não se perde, nasce vencendo em
-- 10/05 (a coordenação do projeto, em 16/12/2026). A condição é uma só, o mês que venceu antes da primeira geração do
-- exercício nasce com o vencimento seguinte; que ela valha também para a parada mais longa é escolha técnica, e o limite é
-- o fim do exercício: com a rotina de volta só a partir de 11/03, ele não nasce mais.
-- Na troca de plano: quem escolhe o anual e volta ao mensal continua devendo os meses que já devia, e só eles (o I1 do
-- portão de 15/12/2026); e quem tem as 12 mensalidades e escolhe o anual depois da AGO vence com a primeira delas.
-- O reajuste e o aviso dele (a 10.13) passam a ver os valores como a geração (o M1 do mesmo portão).
-- A categoria que paga e está sem a mensalidade já em vigor segura a liberação (a coordenação do projeto, em 16/12/2026).
-- O M2 (a ata só de quebra de linha) e o texto fixo da tela (M8) já foram resolvidos na #135 e na #136.
-- A volta (o plano de volta do PR): cada função recriada volta à versão de antes, letra por letra; saem as funções
-- novas e a coluna.


-- ---------------------------------------------------------------------
-- 1. O valor que a cobrança pode usar (M1): a regra única da geração, da troca de plano, da prévia da liberação e das
--    telas. Antes da liberação, todo valor conta (nada é cobrado, e a própria liberação só abre com a assembleia em cada
--    um). A taxa de inscrição e o jubilado ficam fora da regra, como na trava da liberação
-- ---------------------------------------------------------------------
alter table public.valores_contribuicao add column assembleia_informada_em timestamptz;
comment on column public.valores_contribuicao.assembleia_informada_em is
  'Quando a assembleia foi informada num valor já lançado sem ela (o "só informar"). Nulo: o valor já nasceu com ela, ou '
  'ainda não a tem.';

create function interno.valor_conta(p_categoria public.categoria_contribuicao, p_tipo public.tipo_valor,
                                    p_aprovado_em_assembleia date, p_ata text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_tipo = 'inscricao' or p_categoria = 'jubilado' or interno.tem_assembleia(p_aprovado_em_assembleia, p_ata)
      or exists (select 1 from public.config_financeiro c where c.id and c.cobranca_automatica_desde is null);
$$;
comment on function interno.valor_conta(public.categoria_contribuicao, public.tipo_valor, date, text) is
  'Um valor pode ser cobrado? Depois da liberação, a mensalidade e a anuidade só com a data da assembleia e a ata '
  '(interno.tem_assembleia). A taxa de inscrição, o jubilado e tudo antes da liberação: sempre.';

-- A linha inteira do valor que a cobrança usa num dia. Com o p_grupo (o valor novo que o reajuste e o aviso estão
-- olhando), os valores desse grupo entram mesmo sem a assembleia: é o "falta a assembleia", com as cobranças que ele
-- mudaria. Os outros, só os que podem ser cobrados, como na geração
create function interno.valor_aprovado_linha(p_categoria public.categoria_contribuicao, p_tipo public.tipo_valor, p_data date,
                                             p_grupo date default null)
returns public.valores_contribuicao
language sql
stable
security definer
set search_path = ''
as $$
  select v.*
  from public.valores_contribuicao v
  where v.categoria = p_categoria and v.tipo = p_tipo and v.vigente_desde <= p_data and v.arquivado_em is null
    and (v.vigente_desde = p_grupo or interno.valor_conta(v.categoria, v.tipo, v.aprovado_em_assembleia, v.ata))
  order by v.vigente_desde desc, v.criado_em desc
  limit 1;
$$;
comment on function interno.valor_aprovado_linha(public.categoria_contribuicao, public.tipo_valor, date, date) is
  'O valor que a cobrança usa num dia (a linha de valores_contribuicao): o de vigência mais recente entre os que podem ser '
  'cobrados (interno.valor_conta). Com o p_grupo, também os da vigência dele, com ou sem a assembleia (o reajuste e o aviso).';

create or replace function interno.valor_vigente(p_categoria public.categoria_contribuicao, p_tipo public.tipo_valor, p_data date)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select (interno.valor_aprovado_linha(p_categoria, p_tipo, p_data)).valor;
$$;
comment on function interno.valor_vigente(public.categoria_contribuicao, public.tipo_valor, date) is
  'O valor que a cobrança usa num dia (o de interno.valor_aprovado_linha). O lançado mais recente, com ou sem a assembleia, é '
  'o de interno.valor_vigente_linha.';

-- O valor que a cobrança usou num instante (para refazer a conta do anual pela história): o de
-- interno.valor_vigente_no_instante, só entre os que já tinham a assembleia naquele instante
create function interno.valor_cobrado_no_instante(p_categoria public.categoria_contribuicao, p_tipo public.tipo_valor,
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
    and interno.valor_conta(v.categoria, v.tipo, v.aprovado_em_assembleia, v.ata)
    and (v.assembleia_informada_em is null or v.assembleia_informada_em <= p_instante)
  order by v.vigente_desde desc, v.criado_em desc
  limit 1;
$$;
comment on function interno.valor_cobrado_no_instante(public.categoria_contribuicao, public.tipo_valor, date, timestamptz) is
  'O valor (a linha) que a cobrança nascida ou reajustada num instante usou num mês: sem o que foi lançado, aprovado ou '
  'arquivado depois.';

-- o comep-teste já está liberado e tem os valores do começo sem a assembleia: eles ganham uma, de mentira. Na produção
-- (a linha do ambiente sem o "de teste"), nada muda
update public.valores_contribuicao v
set aprovado_em_assembleia = '2026-03-21', ata = 'Ata de teste (de mentira)'
where coalesce((select a.de_teste from interno.ambiente a where a.id), false)
  and not interno.tem_assembleia(v.aprovado_em_assembleia, v.ata);

-- "Em vigor" nas telas é o valor que a cobrança usa
create or replace view public.vw_valores_vigentes
with (security_invoker = true)
as
select distinct on (categoria, tipo)
  id, categoria, tipo, valor, vigente_desde, aprovado_em_assembleia, ata, observacao
from public.valores_contribuicao
where arquivado_em is null
  and vigente_desde <= current_date
  and interno.valor_conta(categoria, tipo, aprovado_em_assembleia, ata)
order by categoria, tipo, vigente_desde desc, criado_em desc;


-- ---------------------------------------------------------------------
-- 2. O "só informar" guarda quando a assembleia foi informada (o resto igual à 20261210090000, letra por letra)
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
  set aprovado_em_assembleia = p_data, ata = v_ata, assembleia_informada_em = now()
  where vc.id = any (p_ids) and vc.arquivado_em is null;
  get diagnostics v_informados = row_count;
  return v_informados;
end;
$$;


-- ---------------------------------------------------------------------
-- 3. O reajuste e o aviso pela mesma regra da geração (o M1 do portão de 15/12/2026): um valor mais novo ainda sem a
--    assembleia não tira mês nenhum do reajuste aprovado. O anual em aberto mês a mês, as cobranças a reajustar (as duas
--    da 20261210090000) e a prévia (a da 20261209150000): só muda de onde vem o valor; o resto, letra por letra
-- ---------------------------------------------------------------------
create or replace function interno.anual_mes_a_mes(p_cobranca_id uuid, p_vigente_desde date, p_a_partir_de date)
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
              and (interno.valor_cobrado_no_instante(c.categoria, 'anual', m.mes, r.criado_em)).vigente_desde = r.vigente_desde
            order by r.criado_em desc, r.id desc
            limit 1),
           -- (1) a geração: o anual que a cobrança usou no mês quando nasceu (o aprovado até ali, M1)
           (interno.valor_cobrado_no_instante(c.categoria, 'anual', m.mes, c.criado_em)).valor,
           -- uma cobrança de antes de qualquer valor lançado: o de hoje
           agora.valor
         )) / 12.0, 2)
  from public.cobrancas c
  cross join lateral unnest(interno.meses_do_anual(c)) m (mes)
  cross join lateral interno.valor_aprovado_linha(c.categoria, 'anual', m.mes, p_vigente_desde) agora
  where c.id = p_cobranca_id and c.tipo = 'anual';
$$;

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
    cross join lateral interno.valor_aprovado_linha(c.categoria, 'mensal', c.competencia, p_vigente_desde) l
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
              and (interno.valor_aprovado_linha(c.categoria, 'anual', m.mes, p_vigente_desde)).vigente_desde = p_vigente_desde) as novos,
           interno.anual_mes_a_mes(c.id, p_vigente_desde, p_a_partir_de) as depois,
           interno.anual_mes_a_mes(c.id, null, null) as sem
    from abertas c
    cross join lateral interno.valor_aprovado_linha(c.categoria, 'anual', p_vigente_desde, p_vigente_desde) l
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

create or replace function interno.previa_do_reajuste(p_vigente_desde date, p_a_partir_de date)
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
    and (interno.valor_aprovado_linha(c.categoria, c.tipo, greatest(c.competencia, p_a_partir_de), p_vigente_desde)).vigente_desde = p_vigente_desde;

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


-- ---------------------------------------------------------------------
-- 4. A geração sabe o dia em que gera (M3, M4 e M5; o resto igual à 20261210090000). O mês que já venceu nesse dia só
--    volta para quem já o tinha (o I1 do portão de 15/12/2026). Com o dia nulo, é a volta do anual para o mensal
--    (interno.escolher_plano): só os meses que a pessoa já tinha, vencidos ou não
-- ---------------------------------------------------------------------
create function interno.ja_tinha_o_mes(p_pessoa_id uuid, p_mes date)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.cobrancas c
    where c.pessoa_id = p_pessoa_id and c.exercicio = interno.exercicio_de(p_mes) and c.arquivado_em is null
      and c.situacao = 'cancelada' and c.cancelada_como in ('plano', 'jubilado')
      and case c.tipo when 'mensal' then c.competencia = p_mes
                      when 'anual' then p_mes = any (interno.meses_do_anual(c))
                      else false end
  );
$$;
comment on function interno.ja_tinha_o_mes(uuid, date) is
  'A pessoa já tinha este mês (a mensalidade dele ou um anual que o cobria), cancelado pela troca de plano ou pela '
  'jubilação? Ele não nasce: volta, mesmo já vencido.';

-- O vencimento da mensalidade de um mês. O p_gerado_em é o dia da primeira geração do exercício: se o mês venceu antes dela
-- (a rotina parada na virada), vence com a primeira mensalidade depois dela, desde que ainda no exercício
create function interno.vencimento_da_mensalidade(p_mes date, p_gerado_em date)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select case when p_gerado_em > n.vencimento and interno.exercicio_de(s.mes) = interno.exercicio_de(p_mes)
              then s.mes + (c.dia_vencimento_mensal - 1)
              else n.vencimento end
  from public.config_financeiro c
  cross join lateral (select p_mes + (c.dia_vencimento_mensal - 1) as vencimento) n
  cross join lateral (select interno.primeiro_mes_que_nasce(p_gerado_em) as mes) s
  where c.id;
$$;
comment on function interno.vencimento_da_mensalidade(date, date) is
  'O vencimento da mensalidade de um mês: o dia das configurações. Se o exercício só começou a ser gerado depois dele (a '
  'rotina parada na virada), o vencimento seguinte ao dia da primeira geração.';

drop function interno.gerar_cobrancas_pessoa(uuid, integer);
create function interno.gerar_cobrancas_pessoa(p_pessoa_id uuid, p_exercicio integer, p_hoje date)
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
  -- o dia da primeira geração do exercício, para qualquer associado (o de hoje, se for esta)
  v_gerado_em   date;
  v_meses       date[];
  v_competencia date;
  v_vencimento  date;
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
  -- sem contar esta: o que nasce numa transação tem o criado_em igual ao now() dela
  select coalesce((min(c.criado_em) at time zone 'America/Belem')::date, p_hoje) into v_gerado_em
  from public.cobrancas c
  where c.exercicio = p_exercicio and c.tipo in ('mensal', 'anual') and c.criado_em <> now();

  -- o anual só com valor anual em vigor no exercício; sem ele (de janeiro a março de 2027), o anual escolhido antes
  -- é cobrado como mensal (I-2 do portão do bloco 14)
  v_valor := interno.valor_vigente(v_assoc.categoria_contribuicao, 'anual', v_inicio);
  if coalesce(v_plano, 'mensal') = 'anual' and v_valor is not null then
    -- o anual cobre do primeiro mês até março; admitido no meio (ou a liberação no meio, ou o cadastro depois dela) paga
    -- só os meses que faltam, cada um por 1/12 do anual em vigor nele (o I1 do portão do reajuste: depois de um valor
    -- novo no meio do exercício, o anual já nasce nele). A prévia da liberação faz esta mesma conta
    -- o mês que já venceu no dia em que se gera também fica de fora (M3 e M5), menos o que a pessoa já tinha
    select array_agg(m.mes order by m.mes) into v_meses
    from unnest(interno.meses_ate_marco(v_primeiro, p_exercicio)) m (mes)
    where coalesce(interno.vencimento_da_mensalidade(m.mes, v_gerado_em) >= p_hoje, false)
       or interno.ja_tinha_o_mes(p_pessoa_id, m.mes);
    if v_meses is null then
      return 0; -- o exercício inteiro já venceu
    end if;
    v_primeiro := v_meses[1];
    if not exists (
      select 1 from public.cobrancas c
      where c.pessoa_id = p_pessoa_id and c.exercicio = p_exercicio and c.tipo in ('mensal', 'anual')
        and (c.situacao <> 'cancelada' or (c.tipo = 'anual' and c.cancelada_como = 'manual'))
        and c.arquivado_em is null
    ) then
      insert into public.cobrancas (pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor, observacao,
                                    meses_do_anual)
      values (p_pessoa_id, p_exercicio, 'anual', v_primeiro,
              -- na AGO; se ela já passou no dia em que se gera, com a primeira mensalidade (M4, como na liberação, R1)
              case when v_primeiro = v_inicio
                   then interno.vencimento_anual_liberada_em(p_exercicio, coalesce(p_hoje, v_config.cobranca_automatica_desde))
                   else interno.vencimento_da_mensalidade(v_primeiro, v_gerado_em) end,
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
    -- nenhuma mensalidade nasce vencida, seja qual for o dia em que se gera (M3 e M5); a que a troca de plano ou a
    -- jubilação tinha cancelado não nasce: volta
    v_vencimento := interno.vencimento_da_mensalidade(v_competencia, v_gerado_em);
    continue when not coalesce(v_vencimento >= p_hoje, false) and not interno.ja_tinha_o_mes(p_pessoa_id, v_competencia);
    v_valor := interno.valor_vigente(v_assoc.categoria_contribuicao, 'mensal', v_competencia);
    continue when v_valor is null;
    if not exists (
      select 1 from public.cobrancas c
      where c.pessoa_id = p_pessoa_id and c.tipo = 'mensal' and c.competencia = v_competencia
        and (c.situacao <> 'cancelada' or c.cancelada_como = 'manual') and c.arquivado_em is null
    ) then
      insert into public.cobrancas (pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor)
      values (p_pessoa_id, p_exercicio, 'mensal', v_competencia, v_vencimento,
              v_assoc.categoria_contribuicao, v_valor);
      v_criadas := v_criadas + 1;
    end if;
  end loop;
  return v_criadas;
end;
$$;
comment on function interno.gerar_cobrancas_pessoa(uuid, integer, date) is
  'Gera o que faltar no exercício para um associado ativo. O p_hoje é o dia em que se gera: nada nasce vencido nele (a '
  'rotina, a liberação e o "Gerar agora" o passam), menos o mês que a pessoa já tinha (interno.ja_tinha_o_mes), que volta. '
  'Nulo: só os meses que ela já tinha (a troca do anual pelo mensal).';

-- A troca de plano (a última versão é a da 20261210090000), com duas mudanças: o vencimento do anual de quem já tem as 12
-- mensalidades e a chamada da geração com o dia nulo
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
        -- se a AGO já passou, com a primeira mensalidade trocada (como o anual que nasce depois dela, M4)
        v_vencimento := case when interno.vencimento_anual(p_exercicio) < interno.hoje_comep()
                             then greatest(interno.vencimento_anual(p_exercicio), v_vencimento)
                             else interno.vencimento_anual(p_exercicio) end;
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
    -- sem o dia: voltam só os meses que a pessoa já tinha, também os vencidos (ela continua devendo o que devia)
    perform interno.gerar_cobrancas_pessoa(p_pessoa_id, p_exercicio, null);
  end if;
end;
$$;


-- ---------------------------------------------------------------------
-- 5. A categoria que paga e está sem a mensalidade em vigor quando a cobrança começa segura a liberação (a coordenação do
--    projeto, em 16/12/2026): sem ela, cada mês que vence não seria mais cobrado. A trava (interno.liberar_cobranca_automatica,
--    abaixo) e a tela leem a mesma função. A situação da liberação (a última versão é a da 20261210090000) só ganha as
--    categorias, o resto igual
-- ---------------------------------------------------------------------
create function interno.categorias_sem_mensalidade(p_hoje date)
returns table (categoria public.categoria_contribuicao, comeca_em date, lancar_desde date, liberar_em date)
language sql
stable
security definer
set search_path = ''
as $$
  with valores as (
    select v.categoria, v.tipo, v.vigente_desde from interno.valores_da_liberacao(p_hoje) v
  ),
  -- a cobrança começa no primeiro mês que ainda não venceu. Em março, sem valor nenhum em vigor (nem a mensalidade, nem a
  -- anuidade), começa em abril, com o exercício novo: é a AGE de março com efeito em abril (rodada 41). Com a anuidade em
  -- vigor, março nasce para quem paga por ano, e a mensalidade faz falta nele (issue #175)
  comeco as (
    select case when extract(month from p.mes) = 3 and not exists (select 1 from valores v where v.vigente_desde <= p.mes)
                then (p.mes + interval '1 month')::date else p.mes end as mes
    from (select interno.primeiro_mes_que_nasce(p_hoje) as mes) p
  ),
  faltam as (
    select c.categoria, min(m.vigente_desde) as comeca_em, i.mes
    from unnest(enum_range(null::public.categoria_contribuicao)) c (categoria)
    cross join comeco i
    left join valores m on m.categoria = c.categoria and m.tipo = 'mensal'
    where c.categoria <> 'jubilado'
    group by c.categoria, i.mes
    having not coalesce(bool_or(m.vigente_desde <= i.mes), false)
  )
  -- a outra saída, esperar: o dia seguinte ao vencimento do último mês sem a mensalidade, o anterior ao primeiro que ela
  -- cobre desde o dia 1º. Se esse último é março, e não há valor nenhum em vigor nele, basta o de fevereiro (a passagem acima)
  select f.categoria, f.comeca_em, f.mes,
         case when extract(month from u.mes) = 3 and not exists (select 1 from valores v where v.vigente_desde <= u.mes)
              then (u.mes - interval '1 month')::date else u.mes end
           + (select c.dia_vencimento_mensal from public.config_financeiro c where c.id)
  from faltam f
  cross join lateral (
    select (date_trunc('month', f.comeca_em + interval '1 month' - interval '1 day') - interval '1 month')::date as mes
  ) u
  order by f.categoria;
$$;
comment on function interno.categorias_sem_mensalidade(date) is
  'As categorias que pagam (todas, menos o jubilado) sem a mensalidade em vigor quando a cobrança começa, liberada no dia; '
  'comeca_em diz desde quando vale a primeira já lançada para depois (nulo: não há nenhuma). As duas saídas: lancar_desde, '
  'o mês em que a cobrança começa, e liberar_em, o dia em que dá para liberar só com a já lançada (nulo sem ela). A de '
  'R$ 0,00 é um valor; a falta da anuidade, sozinha, não entra.';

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
  v_sem_mensalidade jsonb;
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
  select coalesce(jsonb_agg(jsonb_build_object('categoria', c.categoria, 'comeca_em', c.comeca_em, 'lancar_desde', c.lancar_desde,
                                               'liberar_em', c.liberar_em) order by c.categoria), '[]'::jsonb)
  into v_sem_mensalidade
  from interno.categorias_sem_mensalidade(p_hoje) c;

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
    'pode_liberar', v_config.cobranca_automatica_desde is null and v_pode and v_sem_mensalidade = '[]'::jsonb,
    'categorias_sem_mensalidade', v_sem_mensalidade,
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
-- 6. Os três que geram passam o dia: a rotina, a liberação e o botão (o resto igual, letra por letra, menos a trava da
--    categoria sem a mensalidade, na liberação)
-- ---------------------------------------------------------------------
create or replace function interno.rodar_cobrancas(p_agora timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hoje      date := interno.hoje_comep(p_agora);
  -- só o exercício de hoje: ele começou em 1º de abril (nunca o seguinte antecipado; o B5 do portão)
  v_exercicio integer := interno.exercicio_de(interno.hoje_comep(p_agora));
  v_pessoa    uuid;
  v_total     integer := 0;
  v_falharam  uuid[] := '{}';
begin
  -- a mesma trava do botão, antes das travas por pessoa: um espera o outro terminar (sem a trava em cruz)
  perform pg_advisory_xact_lock(hashtext('comep: gerar cobranças'));

  -- a espera da AGO: sem a liberação, nada; liberada, só do dia dela em diante (o dia, não o início do exercício)
  if not interno.cobranca_liberada(v_hoje) then
    return 0;
  end if;

  for v_pessoa in
    select a.pessoa_id from public.associados a
    where a.arquivado_em is null and a.situacao = 'ativo'
    order by a.numero_registro
  loop
    -- cada associado na sua própria subtransação: a falha de um não desfaz nem para os outros
    begin
      v_total := v_total + interno.gerar_cobrancas_pessoa(v_pessoa, v_exercicio, v_hoje);
    exception when others then
      v_falharam := v_falharam || v_pessoa;
    end;
  end loop;

  -- o aviso só quando criou: um por dia (a chave tem o dia)
  if v_total > 0 then
    perform interno.notificar(
      interno.quem_cuida_das_cobrancas(), 'mensalidade', 'Cobranças novas geradas',
      'O sistema gerou sozinho ' || v_total || case when v_total = 1 then ' cobrança nova' else ' cobranças novas' end
        || ' (exercício ' || v_exercicio || '/' || (v_exercicio + 1) || '). Confira em Financeiro › Contribuições › Cobranças do ano.',
      '/financeiro/contribuicoes/cobrancas', 'cobrancas-geradas:' || to_char(v_hoje, 'YYYY-MM-DD'));
  end if;

  -- a falha: só o número (nenhum nome nem a mensagem do erro, que pode trazer dado)
  if cardinality(v_falharam) > 0 then
    perform interno.notificar(
      interno.pessoas_com_perfil(array['admin_tecnico']::public.perfil_acesso[]) || interno.quem_cuida_das_cobrancas(),
      'recado', 'A rotina das cobranças falhou',
      'A rotina das cobranças não conseguiu gerar as de ' || cardinality(v_falharam)
        || case when cardinality(v_falharam) = 1 then ' associado' else ' associados' end
        || ' hoje. Os outros foram gerados. O administrador técnico confere; enquanto isso, "Gerar agora" tenta de novo.',
      '/financeiro/contribuicoes/cobrancas', 'cobrancas-falhou:' || to_char(v_hoje, 'YYYY-MM-DD'));
  end if;

  return v_total;
end;
$$;

create or replace function interno.liberar_cobranca_automatica(p_hoje date)
returns date
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_desde          date;
  v_em_vigor       integer;
  v_sem_assembleia integer;
  v_falta          text;
  v_lancar         text;
  v_espera         text;
  v_pessoa         uuid;
begin
  if not (select interno.tenho_perfil('tesouraria', 'presidencia')) then
    raise exception 'Só a tesouraria ou a presidência liberam a cobrança.' using errcode = '42501';
  end if;
  -- a mesma trava da rotina e do botão, antes de tudo (antes da linha da configuração e das travas por pessoa): a
  -- liberação gera, e um espera o outro terminar
  perform pg_advisory_xact_lock(hashtext('comep: gerar cobranças'));
  select c.cobranca_automatica_desde into v_desde from public.config_financeiro c where c.id for update;
  if v_desde is not null then
    return v_desde; -- a primeira liberação vale
  end if;
  -- a trava (R2 da rodada 42): cada valor que a cobrança vai usar (interno.valores_da_liberacao, o mesmo conjunto que a
  -- tela mostra) aprovado pela assembleia (a data e a ata); sem nenhum, também não
  select count(*)::integer, count(*) filter (where v.sem_assembleia)::integer
  into v_em_vigor, v_sem_assembleia
  from interno.valores_da_liberacao(p_hoje) v;
  if v_em_vigor = 0 or v_sem_assembleia > 0 then
    raise exception 'A cobrança só é liberada com os valores aprovados pela assembleia: cada valor de mensalidade e de anuidade, o de agora e os de depois, precisa da data da assembleia e da ata (Financeiro › Contribuições › Valores e planos).'
      using errcode = 'P0001';
  end if;
  -- e nenhuma categoria que paga sem a mensalidade já em vigor (16/12/2026). As saídas (#175): lançar desde o mês em que a
  -- cobrança começa, o mesmo para todas; ou esperar, só se todas já a têm lançada para depois, o dia da que demora mais
  select string_agg(case c.categoria when 'presidente_igreja' then 'Presidente da igreja' else 'Os demais ministros' end
                    || coalesce(' (a mensalidade só começa em ' || to_char(c.comeca_em, 'DD/MM/YYYY') || ')', ' (sem a mensalidade)'),
                    '; ' order by c.categoria),
         to_char(max(c.lancar_desde), 'DD/MM/YYYY'),
         case when bool_and(c.liberar_em is not null)
              then ', ou espere para liberar a partir de ' || to_char(max(c.liberar_em), 'DD/MM/YYYY') else '' end
  into v_falta, v_lancar, v_espera
  from interno.categorias_sem_mensalidade(p_hoje) c;
  if v_falta is not null then
    raise exception 'A cobrança só é liberada com a mensalidade de cada categoria que paga já em vigor. Falta: %. Lance a que vale desde % em Financeiro › Contribuições › Valores e planos, com a data da assembleia e a ata%.', v_falta, v_lancar, v_espera
      using errcode = 'P0001';
  end if;
  update public.config_financeiro set cobranca_automatica_desde = p_hoje where id;
  -- na hora (a pergunta 3, 09/12/2026): o exercício do dia, pela mesma geração da rotina e do botão e na mesma ordem.
  -- Liberada no dia do vencimento, o mês nasce vencendo nesse dia, sem esperar a madrugada. Na mesma transação: se a
  -- geração falhar para alguém, nada é liberado (como o "Gerar agora")
  for v_pessoa in
    select a.pessoa_id from public.associados a
    where a.arquivado_em is null and a.situacao = 'ativo'
    order by a.numero_registro
  loop
    perform interno.gerar_cobrancas_pessoa(v_pessoa, interno.exercicio_de(p_hoje), p_hoje);
  end loop;
  return p_hoje;
end;
$$;

create or replace function interno.gerar_cobrancas(p_exercicio integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total integer := 0;
  v_pessoa uuid;
begin
  if not (select interno.tenho_perfil('tesouraria', 'presidencia')) then
    raise exception 'Só a tesouraria ou a presidência geram cobranças.' using errcode = '42501';
  end if;
  -- a mesma espera da rotina: sem a liberação, nem o botão gera (resposta 1 do presidente, rodada 41)
  if not interno.cobranca_liberada(interno.hoje_comep()) then
    raise exception 'As cobranças esperam a liberação depois da AGO, que pode mudar os valores: até lá, nada é gerado, nem pelo "Gerar agora".'
      using errcode = 'P0001';
  end if;
  -- a mesma trava da rotina, antes das travas por pessoa, e a mesma ordem: sem a trava em cruz
  perform pg_advisory_xact_lock(hashtext('comep: gerar cobranças'));
  for v_pessoa in
    select a.pessoa_id from public.associados a
    where a.arquivado_em is null and a.situacao = 'ativo'
    order by a.numero_registro
  loop
    v_total := v_total + interno.gerar_cobrancas_pessoa(v_pessoa, p_exercicio, interno.hoje_comep());
  end loop;
  return v_total;
end;
$$;


-- ---------------------------------------------------------------------
-- 7. Mexer na AGO não puxa o vencimento do anual para antes do dia em que ele nasceu (M4; o resto igual à 20261114160000)
-- ---------------------------------------------------------------------
create or replace function interno.acertar_vencimento_anual()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.cobrancas c
  set vencimento = interno.vencimento_anual(c.exercicio)
  where c.tipo = 'anual' and c.situacao = 'aberta' and c.arquivado_em is null
    and c.competencia = make_date(c.exercicio, 4, 1)
    and c.exercicio in (interno.exercicio_de((old.inicio at time zone 'America/Belem')::date),
                        interno.exercicio_de((new.inicio at time zone 'America/Belem')::date))
    and c.vencimento is distinct from interno.vencimento_anual(c.exercicio)
    -- o anual de quem chegou depois da AGO venceu com a primeira mensalidade (M4): mexer nela não o puxa para antes do
    -- dia em que ele nasceu
    and not (interno.vencimento_anual(c.exercicio) < (c.criado_em at time zone 'America/Belem')::date
             and c.vencimento >= (c.criado_em at time zone 'America/Belem')::date);
  return null;
end;
$$;


-- ---------------------------------------------------------------------
-- 8. Permissões: as funções novas são internas. Só interno.valor_conta é de quem tem login: a view dos valores em vigor
--    a chama com o papel de quem consulta (ela só diz se um valor pode ser cobrado)
-- ---------------------------------------------------------------------
revoke all on function interno.valor_conta(public.categoria_contribuicao, public.tipo_valor, date, text) from public, anon;
grant execute on function interno.valor_conta(public.categoria_contribuicao, public.tipo_valor, date, text) to authenticated;
revoke all on function interno.valor_cobrado_no_instante(public.categoria_contribuicao, public.tipo_valor, date, timestamptz) from public, anon, authenticated;
revoke all on function interno.valor_aprovado_linha(public.categoria_contribuicao, public.tipo_valor, date, date) from public, anon, authenticated;
revoke all on function interno.ja_tinha_o_mes(uuid, date) from public, anon, authenticated;
revoke all on function interno.vencimento_da_mensalidade(date, date) from public, anon, authenticated;
revoke all on function interno.gerar_cobrancas_pessoa(uuid, integer, date) from public, anon, authenticated;
revoke all on function interno.categorias_sem_mensalidade(date) from public, anon, authenticated;
