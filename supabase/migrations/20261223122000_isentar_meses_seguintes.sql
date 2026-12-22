-- Quem deixa de pagar no meio do ano (decisão da coordenação, 22/12/2026; as perguntas que ficaram da issue #172): as
-- mensalidades dos meses seguintes saem sozinhas, como isentas; as já vencidas continuam. Até aqui, elas ficavam em aberto,
-- venciam e deixavam a pessoa em atraso.
--   * deixa de pagar quem passa a uma categoria com o valor de R$ 0,00 (deixou de presidir a igreja, por exemplo), ou quem
--     tem o R$ 0,00 aprovado pela assembleia na sua categoria. O valor é o do plano da pessoa, como na geração;
--   * uma rotina por dia, antes da que gera. O mês da mudança continua: saem os meses depois dele;
--   * o que já foi pago não muda. A mensalidade com comprovante esperando a tesouraria também fica, até a resposta. A que
--     volta a aberto por um estorno sai na madrugada seguinte, se ainda não venceu;
--   * quem volta a pagar: a geração cria de novo os meses que ainda não venceram (o que ela já faz); os que passaram isentos
--     não viram dívida;
--   * o R$ 0,00 lançado por engano e arquivado: as que ele cancelou voltam, também as vencidas, como no reajuste (#172).
-- A anuidade em aberto não entra. Nada se apaga. A geração, a liberação e a troca de plano não mudam. A volta (o plano de
-- volta do PR): a rotina sai da agenda, a função nova sai e interno.ja_tinha_o_mes volta à versão de antes.


-- ---------------------------------------------------------------------
-- 1. O valor que isentou a mensalidade
-- ---------------------------------------------------------------------
alter table public.cobrancas add column isenta_por uuid references public.valores_contribuicao (id);
comment on column public.cobrancas.isenta_por is
  'O valor de R$ 0,00 que isentou esta mensalidade (interno.isentar_meses_seguintes); nulo na que o reajuste cancelou, que '
  'tem o histórico em cobrancas_reajustadas. Se ele for arquivado, ela volta.';
comment on column public.cobrancas.cancelada_como is
  'manual = pela tesouraria (não volta ao gerar de novo); plano = troca de plano; jubilado = isenção do jubilado; '
  'isenta = o valor passou a R$ 0,00, pelo reajuste ou porque a pessoa deixou de pagar (volta se esse valor for arquivado).';


-- ---------------------------------------------------------------------
-- 2. A isenção dos meses seguintes
-- ---------------------------------------------------------------------
create function interno.mensalidades_a_isentar(p_mes date, p_hoje date)
returns table (id uuid, pessoa_id uuid, valor_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.pessoa_id, z.id
  from public.cobrancas c
  join public.associados a on a.pessoa_id = c.pessoa_id and a.arquivado_em is null and a.situacao = 'ativo' and not a.jubilado
  join public.vw_associados v on v.id = a.id
  left join public.planos_contribuicao pl
    on pl.pessoa_id = c.pessoa_id and pl.exercicio = c.exercicio and pl.arquivado_em is null
  -- o anual só conta com valor anual em vigor no exercício, como na geração
  cross join lateral interno.valor_aprovado_linha(
    v.categoria_contribuicao,
    case when pl.tipo = 'anual'
              and interno.valor_vigente(v.categoria_contribuicao, 'anual', make_date(c.exercicio, 4, 1)) is not null
         then 'anual' else 'mensal' end::public.tipo_valor,
    c.competencia) z
  where c.tipo = 'mensal' and c.situacao = 'aberta' and c.arquivado_em is null
    and c.competencia >= (p_mes + interval '1 month')::date and c.vencimento >= p_hoje
    and z.valor = 0
    and not exists (
      select 1 from public.informes_pagamento i
      where i.cobranca_id = c.id and i.situacao = 'pendente' and i.arquivado_em is null
    );
$$;
comment on function interno.mensalidades_a_isentar(date, date) is
  'As mensalidades em aberto, depois do mês dado e ainda não vencidas, de quem não paga mais, com o valor de R$ 0,00 que as isenta.';

create function interno.isentar_meses_seguintes(p_agora timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hoje    date := interno.hoje_comep(p_agora);
  -- o mês da mudança: o de ontem, porque a rotina roda de madrugada (a mudança do dia 31 conta no mês dela)
  v_mes     date := date_trunc('month', v_hoje - 1)::date;
  v_pessoa  uuid;
  v_ids     uuid[];
  v_isentas integer;
begin
  -- a mesma trava da geração, da liberação e do reajuste: um espera o outro terminar
  perform pg_advisory_xact_lock(hashtext('comep: gerar cobranças'));
  if not interno.cobranca_liberada(v_hoje) then
    return 0;
  end if;

  select array_agg(c.id order by c.id) into v_ids from interno.mensalidades_a_isentar(v_mes, v_hoje) c;
  if v_ids is null then
    return 0;
  end if;
  -- as travas da troca de plano, na ordem da geração; depois, as cobranças (o comprovante novo também prende a sua). A conta
  -- é refeita com tudo preso: o que foi pago ou informado no meio fica de fora
  for v_pessoa in
    select a.pessoa_id from public.associados a
    where a.pessoa_id in (select c.pessoa_id from public.cobrancas c where c.id = any (v_ids)) and a.arquivado_em is null
    order by a.numero_registro
  loop
    perform pg_advisory_xact_lock(hashtext('comep: plano ' || v_pessoa::text));
  end loop;
  perform 1 from public.cobrancas c where c.id = any (v_ids) order by c.id for update;

  update public.cobrancas c
  set situacao = 'cancelada', cancelada_como = 'isenta', isenta_por = i.valor_id,
      observacao = 'Isenta: a mensalidade passou a R$ 0,00.'
  from interno.mensalidades_a_isentar(v_mes, v_hoje) i
  where c.id = i.id and c.id = any (v_ids);
  get diagnostics v_isentas = row_count;
  return v_isentas;
end;
$$;
comment on function interno.isentar_meses_seguintes(timestamptz) is
  'Cancela, como isentas, as mensalidades em aberto dos meses seguintes de quem deixou de pagar (o valor do plano da pessoa é '
  'R$ 0,00 no mês), e devolve quantas. As vencidas, a do mês, as pagas e as com comprovante pendente não mudam.';
revoke all on function interno.isentar_meses_seguintes(timestamptz) from public, anon, authenticated;
revoke all on function interno.mensalidades_a_isentar(date, date) from public, anon, authenticated;


-- ---------------------------------------------------------------------
-- 3. O mês que volta quando o R$ 0,00 foi engano (a última versão é a da 20261216150000; a diferença é a parte da isenta_por)
-- ---------------------------------------------------------------------
create or replace function interno.ja_tinha_o_mes(p_pessoa_id uuid, p_mes date, p_no_anual boolean)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.cobrancas c
    where c.pessoa_id = p_pessoa_id and c.exercicio = interno.exercicio_de(p_mes) and c.arquivado_em is null
      and c.situacao = 'cancelada'
      and case c.tipo when 'mensal' then c.competencia = p_mes
                      when 'anual' then p_mes = any (interno.meses_do_anual(c))
                      else false end
      and case c.cancelada_como
            when 'jubilado' then true
            when 'plano' then c.tipo = 'anual' or not p_no_anual
            when 'isenta' then exists (
              -- a que a rotina isentou (22/12/2026): o valor que a isentou foi arquivado, e nenhum outro R$ 0,00 o substituiu
              select 1
              from public.valores_contribuicao z
              where z.id = c.isenta_por and z.arquivado_em is not null
                and not exists (
                  select 1 from public.valores_contribuicao v
                  where v.categoria = z.categoria and v.tipo = z.tipo and v.vigente_desde = z.vigente_desde
                    and v.valor = 0 and v.arquivado_em is null
                )
            ) or exists (
              select 1
              from public.cobrancas_reajustadas h
              join public.reajustes_cobrancas r on r.id = h.reajuste_id
              where h.cobranca_id = c.id and h.valor_depois = 0
                and not exists (
                  select 1 from public.valores_contribuicao v
                  where v.categoria = c.categoria and v.tipo = c.tipo and v.vigente_desde = r.vigente_desde
                    and v.valor = 0 and v.arquivado_em is null
                )
            )
            else false end
  );
$$;
comment on function interno.ja_tinha_o_mes(uuid, date, boolean) is
  'A pessoa já tinha este mês (a mensalidade dele ou um anual que o cobria), cancelado pela troca de plano, pela jubilação ou '
  'por um R$ 0,00 que depois foi arquivado (no reajuste ou na isenção dos meses seguintes)? Ele não nasce: volta, mesmo já '
  'vencido. No plano anual, sem contar a mensalidade que a troca tirou.';


-- ---------------------------------------------------------------------
-- 4. A rotina, às 5h50 UTC (2h50 em Parauapebas): dez minutos antes da que gera as cobranças
-- ---------------------------------------------------------------------
select interno.agendar_rotina('isentar-meses-seguintes', '50 5 * * *', 'select interno.isentar_meses_seguintes()');
