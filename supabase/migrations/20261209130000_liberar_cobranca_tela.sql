-- =====================================================================
-- Onda 1: a tela "Liberar a cobrança automática" (issue #135; a 10.12 revista da rodada 42, aprovada pelo presidente em
-- 09/12/2026, com R1 e R2 nas recomendadas)
--
-- A liberação já existe (a 20261208180000: a trava R2, a geração na hora, uma vez só) e não muda no lugar: o que ela faz
-- continua igual. Aqui, o que a tela precisa do banco:
--
--   * o conjunto de valores que a cobrança vai usar passa a morar numa função só (interno.valores_da_liberacao), que a
--     trava da liberação e a tela leem: o que a tela mostra é, linha por linha, o que a trava confere. "Ter a
--     assembleia" também tem uma regra só (interno.tem_assembleia): a data e a ata, e a ata que só tem espaço, quebra de
--     linha ou tabulação conta como faltando (antes, a trava só tirava os espaços);
--   * a situação da liberação (interno.situacao_da_liberacao): se já foi liberada, quando, por quem (o nome e o papel,
--     pela auditoria) e quantas cobranças nasceram na hora; antes, os valores (com a assembleia que os aprovou, pelo dia
--     do encontro), se a trava abre, quantos associados ativos e jubilados, e o que nasce se liberar hoje (o primeiro mês,
--     quantas mensalidades, o primeiro vencimento e o anual proporcional, R1), pelas mesmas regras da geração. Veem a
--     tesouraria, a presidência e o Conselho Fiscal;
--   * o "só informar" (R2): quando a assembleia manteve os valores, a tesouraria ou a presidência informam a data e a ata
--     num valor já lançado, sem arquivar e lançar de novo. Só no valor que ainda não tem a assembleia (para mudar, arquivar
--     e lançar de novo); fica na auditoria. A API continua sem mudar a data e a ata direto.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. Ter a assembleia: a data e a ata (a ata só de espaço, quebra de linha ou tabulação conta como faltando)
-- ---------------------------------------------------------------------
create function interno.tem_assembleia(p_data date, p_ata text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_data is not null and nullif(btrim(coalesce(p_ata, ''), E' \t\r\n'), '') is not null;
$$;
comment on function interno.tem_assembleia(date, text) is
  'Um valor tem a assembleia quando tem a data dela e a ata (a ata só de espaço, quebra de linha ou tabulação conta como '
  'faltando). A regra única da trava da liberação, da tela e do "só informar" (rodada 42, R2).';


-- ---------------------------------------------------------------------
-- 2. Os valores que a cobrança vai usar, liberada num dia: os de mensalidade e de anuidade das categorias que pagam; o
--    que vale no início do exercício do primeiro mês que nasce (o anual é cobrado pelo valor desse dia) e os que entram
--    em vigor depois dele. O MESMO conjunto para a trava e para a tela
-- ---------------------------------------------------------------------
create function interno.valores_da_liberacao(p_hoje date)
returns table (
  id                     uuid,
  categoria              public.categoria_contribuicao,
  tipo                   public.tipo_valor,
  valor                  numeric,
  vigente_desde          date,
  aprovado_em_assembleia date,
  ata                    text,
  criado_por             uuid,
  criado_em              timestamptz,
  depois                 boolean,
  sem_assembleia         boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with inicio as (
    select make_date(interno.exercicio_de(interno.primeiro_mes_que_nasce(p_hoje)), 4, 1) as dia
  ),
  escolhidos as (
    (select distinct on (vc.categoria, vc.tipo) vc.*, false as depois
     from public.valores_contribuicao vc, inicio i
     where vc.arquivado_em is null and vc.vigente_desde <= i.dia
       and vc.tipo in ('mensal', 'anual') and vc.categoria <> 'jubilado'
     order by vc.categoria, vc.tipo, vc.vigente_desde desc, vc.criado_em desc)
    union all
    select vc.*, true as depois
    from public.valores_contribuicao vc, inicio i
    where vc.arquivado_em is null and vc.vigente_desde > i.dia
      and vc.tipo in ('mensal', 'anual') and vc.categoria <> 'jubilado'
  )
  select e.id, e.categoria, e.tipo, e.valor, e.vigente_desde, e.aprovado_em_assembleia, e.ata, e.criado_por, e.criado_em,
         e.depois, not interno.tem_assembleia(e.aprovado_em_assembleia, e.ata)
  from escolhidos e;
$$;
comment on function interno.valores_da_liberacao(date) is
  'Os valores que a cobrança vai usar, liberada no dia: os de mensalidade e de anuidade das categorias que pagam, o que '
  'vale no início do exercício do primeiro mês que nasce (pelo qual o anual é cobrado) e os que entram em vigor depois '
  '(depois = true). A trava da liberação e a tela leem este mesmo conjunto (rodada 42, R2).';


-- ---------------------------------------------------------------------
-- 3. A liberação: a mesma da 20261208180000, com a trava lendo o conjunto acima (o resto igual, letra por letra)
-- ---------------------------------------------------------------------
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
  update public.config_financeiro set cobranca_automatica_desde = p_hoje where id;
  -- na hora (a pergunta 3, 09/12/2026): o exercício do dia, pela mesma geração da rotina e do botão e na mesma ordem.
  -- Liberada no dia do vencimento, o mês nasce vencendo nesse dia, sem esperar a madrugada. Na mesma transação: se a
  -- geração falhar para alguém, nada é liberado (como o "Gerar agora")
  for v_pessoa in
    select a.pessoa_id from public.associados a
    where a.arquivado_em is null and a.situacao = 'ativo'
    order by a.numero_registro
  loop
    perform interno.gerar_cobrancas_pessoa(v_pessoa, interno.exercicio_de(p_hoje));
  end loop;
  return p_hoje;
end;
$$;


-- ---------------------------------------------------------------------
-- 4. O vencimento do anual com o dia da liberação dado (a tela mostra antes de liberar o que a liberação vai gerar). A
--    interno.vencimento_anual continua a mesma: passa a ler esta, com o dia gravado
-- ---------------------------------------------------------------------
create function interno.vencimento_anual_liberada_em(p_exercicio integer, p_liberacao date)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  with base as (
    select coalesce(
      (select min((e.inicio at time zone 'America/Belem')::date)
       from public.encontros e
       where e.tipo = 'ago' and e.arquivado_em is null and e.situacao in ('convocado', 'realizado')
         and (e.inicio at time zone 'America/Belem')::date >= make_date(p_exercicio, 4, 1)
         and (e.inicio at time zone 'America/Belem')::date < make_date(p_exercicio, 10, 1)),
      make_date(p_exercicio, 4, (select c.dia_vencimento_anual from public.config_financeiro c where c.id))
    ) as dia
  )
  select case
           when p_liberacao is not null
                and p_exercicio = interno.exercicio_de(p_liberacao)
                and b.dia < p_liberacao
             then interno.primeiro_mes_que_nasce(p_liberacao) + (c.dia_vencimento_mensal - 1)
           else b.dia
         end
  from base b
  left join public.config_financeiro c on c.id;
$$;
comment on function interno.vencimento_anual_liberada_em(integer, date) is
  'O vencimento do anual inteiro com a cobrança liberada no dia dado: na AGO que abre o exercício (ou no dia das '
  'configurações); no exercício da liberação, nunca antes do dia dela (vence com a primeira mensalidade que nasce).';

create or replace function interno.vencimento_anual(p_exercicio integer)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select interno.vencimento_anual_liberada_em(p_exercicio, c.cobranca_automatica_desde)
  from (select true as um) u
  left join public.config_financeiro c on c.id;
$$;


-- ---------------------------------------------------------------------
-- 5. A assembleia de um dia: a AGO ou a AGE daquele dia (convocada ou realizada); nula sem o encontro
-- ---------------------------------------------------------------------
create function interno.assembleia_do_dia(p_dia date)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select upper(e.tipo::text)
  from public.encontros e
  where p_dia is not null and e.tipo in ('ago', 'age') and e.arquivado_em is null
    and e.situacao in ('convocado', 'realizado')
    and (e.inicio at time zone 'America/Belem')::date = p_dia
  order by e.tipo, e.inicio
  limit 1;
$$;
comment on function interno.assembleia_do_dia(date) is
  'A assembleia (AGO ou AGE, convocada ou realizada) do dia, para a tela dizer qual aprovou um valor. Nula sem ela.';


-- ---------------------------------------------------------------------
-- 6. A situação da liberação (a tela): só a tesouraria, a presidência e o Conselho Fiscal
-- ---------------------------------------------------------------------
create function interno.situacao_da_liberacao(p_hoje date)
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
    v_meses := 12 - ((extract(year from v_primeiro)::integer - v_exercicio) * 12 + extract(month from v_primeiro)::integer - 4);
    -- as mensalidades: os meses com valor de mensalidade de quem paga
    select min(m.competencia), count(*)::integer into v_primeira, v_mensalidades
    from (
      select (v_inicio + make_interval(months => n))::date as competencia
      from generate_series(0, 11) n
    ) m
    where m.competencia >= v_primeiro
      and (interno.valor_vigente('nao_presidente', 'mensal', m.competencia) is not null
           or interno.valor_vigente('presidente_igreja', 'mensal', m.competencia) is not null);
    -- o anual de quem o escolheu: proporcional aos meses que nascem (R1), pelo valor do início do exercício
    select coalesce(jsonb_agg(jsonb_build_object(
             'categoria', k.categoria,
             'inteiro', k.inteiro,
             'valor', case when v_meses = 12 then k.inteiro else round(k.inteiro * v_meses / 12.0, 2) end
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
comment on function interno.situacao_da_liberacao(date) is
  'A tela "Liberar a cobrança automática" (#135): se já foi liberada (o dia, quem, o papel e quantas cobranças nasceram '
  'na hora, pela auditoria) e, antes, os valores que a cobrança vai usar (o mesmo conjunto da trava), se a trava abre, '
  'os associados e o que nasce se liberar no dia (as regras da geração). Só a tesouraria, a presidência e o Conselho '
  'Fiscal. O p_hoje existe para o teste: a API chama public.situacao_da_liberacao(), com o dia de hoje.';

create function public.situacao_da_liberacao()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select interno.situacao_da_liberacao(interno.hoje_comep());
$$;
comment on function public.situacao_da_liberacao() is
  'A situação da liberação da cobrança, com o dia de hoje em Parauapebas (a tesouraria, a presidência e o Conselho Fiscal).';


-- ---------------------------------------------------------------------
-- 7. O "só informar" (R2): a data e a ata da assembleia que manteve os valores, num valor já lançado
-- ---------------------------------------------------------------------
create function interno.informar_assembleia_dos_valores(p_ids uuid[], p_data date, p_ata text, p_hoje date)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ata        text := nullif(btrim(coalesce(p_ata, ''), E' \t\r\n'), '');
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
  if v_ata is null then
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
comment on function interno.informar_assembleia_dos_valores(uuid[], date, text, date) is
  'O "só informar" (rodada 42, R2): quando a assembleia manteve os valores, a tesouraria ou a presidência informam a '
  'data e a ata nos valores já lançados que ainda não as têm (um ato só; o valor arquivado, o que não existe ou o que já '
  'tem a assembleia recusam tudo). Fica na auditoria. O p_hoje existe para o teste: a API chama '
  'public.informar_assembleia_dos_valores(uuid[], date, text), com o dia de hoje.';

create function public.informar_assembleia_dos_valores(p_ids uuid[], p_data date, p_ata text)
returns integer
language sql
security definer
set search_path = ''
as $$
  select interno.informar_assembleia_dos_valores(p_ids, p_data, p_ata, interno.hoje_comep());
$$;
comment on function public.informar_assembleia_dos_valores(uuid[], date, text) is
  'Informa a data e a ata da assembleia que manteve os valores (só a tesouraria ou a presidência), com o dia de hoje.';


-- ---------------------------------------------------------------------
-- 8. Permissões: as da API só para quem tem login (elas conferem o papel); as internas, de ninguém
-- ---------------------------------------------------------------------
revoke all on function interno.tem_assembleia(date, text) from public, anon, authenticated;
revoke all on function interno.valores_da_liberacao(date) from public, anon, authenticated;
revoke all on function interno.vencimento_anual_liberada_em(integer, date) from public, anon, authenticated;
revoke all on function interno.assembleia_do_dia(date) from public, anon, authenticated;
revoke all on function interno.situacao_da_liberacao(date) from public, anon, authenticated;
revoke all on function interno.informar_assembleia_dos_valores(uuid[], date, text, date) from public, anon, authenticated;
revoke all on function public.situacao_da_liberacao() from public, anon;
revoke all on function public.informar_assembleia_dos_valores(uuid[], date, text) from public, anon;
grant execute on function public.situacao_da_liberacao() to authenticated;
grant execute on function public.informar_assembleia_dos_valores(uuid[], date, text) to authenticated;
