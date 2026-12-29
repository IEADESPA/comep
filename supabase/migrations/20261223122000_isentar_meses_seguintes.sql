-- Quem deixa de pagar no meio do ano (decisão da coordenação, 22/12/2026; as perguntas que ficaram da issue #172): as
-- mensalidades dos meses seguintes saem sozinhas, como isentas; as já vencidas continuam. Até aqui, elas ficavam em aberto,
-- venciam e deixavam a pessoa em atraso.
--   * deixa de pagar quem passa a uma categoria com o valor de R$ 0,00 (deixou de presidir a igreja, por exemplo), ou quem
--     tem o R$ 0,00 aprovado pela assembleia na sua categoria. O valor é o do plano da pessoa, como na geração;
--   * uma rotina por dia, antes da que gera. O mês da mudança continua: saem os meses depois dele. A rotina guarda desde quando
--     a pessoa não paga: por isso, o mês que volta a aberto (o comprovante recusado, o estorno) e o que uma noite sem rotina
--     deixou para trás ainda saem, até o dia do vencimento;
--   * o que já foi pago não muda. A mensalidade com comprovante esperando a tesouraria também fica, até a resposta;
--   * quem volta a pagar: a geração cria de novo os meses que ainda não venceram (o que ela já faz); os que passaram isentos
--     não viram dívida;
--   * o R$ 0,00 lançado por engano e arquivado: os meses já vencidos que ele cancelou voltam, pelo valor da categoria que os
--     isentou, e os outros nascem na geração. Se o mês continua isento (só a data ou a ata foi corrigida), ele não volta.
-- A anuidade em aberto não entra. Nada se apaga. A geração, a liberação, o reajuste e a troca de plano não mudam. A volta (o
-- plano de volta do PR): a rotina sai da agenda e as funções novas saem; a coluna e a tabela ficam.

-- A coluna nova pede a tabela só para si por um instante. Se ela estiver ocupada, a migração desiste em 5 s, sem mudar nada, e é só
-- repetir: assim, quem está usando o sistema não fica esperando atrás dela.
set local lock_timeout = '5s';


-- ---------------------------------------------------------------------
-- 1. O valor que isentou a mensalidade, e desde quando a pessoa não paga
-- ---------------------------------------------------------------------
alter table public.cobrancas add column isenta_por uuid references public.valores_contribuicao (id);
comment on column public.cobrancas.isenta_por is
  'O valor de R$ 0,00 que isentou esta mensalidade (interno.isentar_meses_seguintes); nulo na que o reajuste cancelou, que '
  'tem o histórico em cobrancas_reajustadas. Se ele for arquivado e o mês deixar de ser isento, ela volta.';
comment on column public.cobrancas.cancelada_como is
  'manual = pela tesouraria (não volta ao gerar de novo); plano = troca de plano; jubilado = isenção do jubilado; '
  'isenta = o valor passou a R$ 0,00, pelo reajuste ou porque a pessoa deixou de pagar (volta se esse valor for arquivado).';

create table interno.isencoes (
  id            uuid primary key default gen_random_uuid(),
  pessoa_id     uuid not null references public.pessoas (id),
  desde         date not null,
  ate           date,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint isencoes_periodo check (ate is null or ate >= desde)
);
comment on table interno.isencoes is
  'Desde quando a pessoa não paga mensalidade (o valor do plano dela é R$ 0,00) e até quando. Só a rotina '
  'interno.isentar_meses_seguintes escreve aqui, e ela só lê a anotação em aberto (sem o até). Dois períodos podem se '
  'sobrepor, se um valor lançado por cima do R$ 0,00 é arquivado depois: a cobrança não muda.';
create unique index isencoes_uma_de_cada_vez on interno.isencoes (pessoa_id) where ate is null;
select interno.aplicar_padroes('interno.isencoes');
alter table interno.isencoes enable row level security;
revoke all on interno.isencoes from public, anon, authenticated;


-- ---------------------------------------------------------------------
-- 2. O valor do plano da pessoa num mês
-- ---------------------------------------------------------------------
create function interno.valor_do_plano(p_pessoa_id uuid, p_categoria public.categoria_contribuicao, p_mes date)
returns public.valores_contribuicao
language sql
stable
security definer
set search_path = ''
as $$
  -- o anual só conta com valor anual em vigor no exercício, como na geração
  select interno.valor_aprovado_linha(
    p_categoria,
    case when interno.valor_vigente(p_categoria, 'anual', make_date(interno.exercicio_de(p_mes), 4, 1)) is not null
              and exists (select 1 from public.planos_contribuicao pl
                          where pl.pessoa_id = p_pessoa_id and pl.exercicio = interno.exercicio_de(p_mes) and pl.tipo = 'anual'
                            and pl.arquivado_em is null)
         then 'anual' else 'mensal' end::public.tipo_valor,
    p_mes);
$$;
comment on function interno.valor_do_plano(uuid, public.categoria_contribuicao, date) is
  'O valor aprovado que vale para a pessoa no mês: o anual, se ela o escolheu e ele está em vigor no exercício; senão, o mensal.';


-- ---------------------------------------------------------------------
-- 3. Desde quando cada um não paga
-- ---------------------------------------------------------------------
create function interno.anotar_isencoes(p_hoje date, p_pessoa_id uuid default null)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  with agora as materialized (
    select a.pessoa_id, z.valor, z.criado_em
    from public.associados a
    join public.vw_associados v on v.id = a.id
    cross join lateral interno.valor_do_plano(a.pessoa_id, v.categoria_contribuicao, date_trunc('month', p_hoje)::date) z
    where a.arquivado_em is null and a.situacao = 'ativo' and not a.jubilado
      and (p_pessoa_id is null or a.pessoa_id = p_pessoa_id)
  ),
  voltaram as (
    update interno.isencoes i set ate = p_hoje
    from agora g
    where i.pessoa_id = g.pessoa_id and i.ate is null and g.valor is distinct from 0
    returning 1
  )
  -- o dia em que deixou de pagar: a última mudança na igreja dela ou o lançamento do valor, o que veio depois; no máximo ontem,
  -- porque a rotina roda de madrugada. Quem já estava anotado fica com o dia de antes
  insert into interno.isencoes (pessoa_id, desde)
  select g.pessoa_id,
         least(p_hoje - 1,
               greatest(interno.hoje_comep(g.criado_em),
                        (select interno.hoje_comep(max(greatest(vi.criado_em, vi.atualizado_em)))
                         from public.vinculos_igreja vi where vi.pessoa_id = g.pessoa_id)))
  from agora g
  where g.valor = 0
  on conflict (pessoa_id) where ate is null do nothing;
$$;
comment on function interno.anotar_isencoes(date, uuid) is
  'Anota quem deixou de pagar, com o dia, e encerra a anotação de quem voltou a pagar: de todos, ou de uma pessoa.';


-- ---------------------------------------------------------------------
-- 4. As que saem e as que voltam
-- ---------------------------------------------------------------------
create function interno.mensalidades_a_isentar(p_hoje date, p_pessoa_id uuid default null)
returns table (id uuid, pessoa_id uuid, valor_id uuid, motivo text)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.pessoa_id, z.id,
         format('Isenta: para "%s", %s é de R$ 0,00 desde %s.',
                case z.categoria when 'presidente_igreja' then 'Presidente da igreja' else 'Os demais ministros' end,
                case z.tipo when 'anual' then 'a anuidade' else 'a mensalidade' end,
                to_char(z.vigente_desde, 'DD/MM/YYYY'))
  from public.cobrancas c
  join public.associados a on a.pessoa_id = c.pessoa_id and a.arquivado_em is null and a.situacao = 'ativo' and not a.jubilado
  join public.vw_associados v on v.id = a.id
  left join interno.isencoes i on i.pessoa_id = c.pessoa_id and i.ate is null
  cross join lateral interno.valor_do_plano(c.pessoa_id, v.categoria_contribuicao, c.competencia) z
  where c.tipo = 'mensal' and c.situacao = 'aberta' and c.arquivado_em is null
    and (p_pessoa_id is null or c.pessoa_id = p_pessoa_id)
    -- depois do mês em que deixou de pagar; quem ainda paga e tem o R$ 0,00 marcado para adiante, depois do mês de ontem
    and c.competencia > coalesce(i.desde, p_hoje - 1) and c.vencimento >= p_hoje
    and z.valor = 0
    and not exists (
      select 1 from public.informes_pagamento f
      where f.cobranca_id = c.id and f.situacao = 'pendente' and f.arquivado_em is null
    );
$$;
comment on function interno.mensalidades_a_isentar(date, uuid) is
  'As mensalidades em aberto e ainda não vencidas, dos meses depois daquele em que a pessoa deixou de pagar, com o valor de '
  'R$ 0,00 que as isenta e o motivo por extenso.';

create function interno.mensalidades_que_voltam(p_hoje date, p_pessoa_id uuid default null)
returns table (pessoa_id uuid, exercicio integer, competencia date, vencimento date, categoria public.categoria_contribuicao, valor numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select u.pessoa_id, u.exercicio, u.competencia, u.vencimento, z.categoria, m.valor
  from (
    -- a última isenção de cada mês é a que vale
    select distinct on (c.pessoa_id, c.competencia) c.pessoa_id, c.exercicio, c.competencia, c.vencimento, c.isenta_por
    from public.cobrancas c
    where c.exercicio = interno.exercicio_de(p_hoje) and c.isenta_por is not null and c.situacao = 'cancelada' and c.arquivado_em is null
      and c.vencimento < p_hoje and (p_pessoa_id is null or c.pessoa_id = p_pessoa_id)
    order by c.pessoa_id, c.competencia, c.atualizado_em desc
  ) u
  join public.associados a on a.pessoa_id = u.pessoa_id and a.arquivado_em is null and a.situacao = 'ativo' and not a.jubilado
  join public.vw_associados v on v.id = a.id
  join public.valores_contribuicao z on z.id = u.isenta_por and z.arquivado_em is not null
  -- o mês continua isento por outro R$ 0,00? Então não volta
  cross join lateral (
    select interno.valor_vigente(z.categoria, z.tipo, u.competencia) as do_plano,
           interno.valor_vigente(z.categoria, 'mensal', u.competencia) as valor
  ) m
  where m.do_plano <> 0 and m.valor <> 0
    -- quem passou ao anual só recupera o mês quando volta ao mensal, como na geração (PROJETO.md)
    and (interno.valor_do_plano(u.pessoa_id, v.categoria_contribuicao, u.competencia)).tipo is distinct from 'anual'
    and not exists (
      select 1 from public.cobrancas x
      where x.pessoa_id = u.pessoa_id and x.exercicio = u.exercicio and x.arquivado_em is null
        and (x.situacao <> 'cancelada' or x.cancelada_como = 'manual')
        and case x.tipo when 'mensal' then x.competencia = u.competencia
                        when 'anual' then u.competencia = any (interno.meses_do_anual(x))
                        else false end
    );
$$;
comment on function interno.mensalidades_que_voltam(date, uuid) is
  'Os meses já vencidos que um R$ 0,00 lançado por engano (e arquivado) tinha isentado e que não são mais isentos, com o valor da '
  'categoria que os isentou. Os que ainda não venceram nascem na geração.';


-- ---------------------------------------------------------------------
-- 5. A rotina
-- ---------------------------------------------------------------------
create function interno.isentar_meses_seguintes(p_agora timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hoje     date := interno.hoje_comep(p_agora);
  v_pessoa   uuid;
  v_lista    uuid[];
  v_todos    boolean := false;
  v_n        integer;
  v_isentas  integer := 0;
  v_falharam uuid[] := '{}';
begin
  -- a mesma trava da geração, da liberação e do reajuste: um espera o outro terminar
  perform pg_advisory_xact_lock(hashtext('comep: gerar cobranças'));
  if not interno.cobranca_liberada(v_hoje) then
    return 0;
  end if;
  begin
    perform interno.anotar_isencoes(v_hoje);
  exception when others then
    -- alguém falhou: de novo, um a um, como na rotina que gera. Quem falhar fica sem a anotação nova até a próxima madrugada
    for v_pessoa in
      select a.pessoa_id from public.associados a
      where a.arquivado_em is null and a.situacao = 'ativo' and not a.jubilado order by a.numero_registro
    loop
      begin
        perform interno.anotar_isencoes(v_hoje, v_pessoa);
      exception when others then
        v_falharam := v_falharam || v_pessoa;
      end;
    end loop;
  end;

  begin
    select array_agg(x.pessoa_id) into v_lista
    from (select i.pessoa_id from interno.mensalidades_a_isentar(v_hoje) i
          union select q.pessoa_id from interno.mensalidades_que_voltam(v_hoje) q) x;
  exception when others then
    v_todos := true; -- a conta de alguém falhou: a noite passa por todos, um a um, e só ele fica para trás
  end;

  for v_pessoa in
    select a.pessoa_id from public.associados a
    where a.arquivado_em is null and (v_todos or a.pessoa_id = any (v_lista))
    order by a.numero_registro
  loop
    -- cada um na sua subtransação: a falha de um não desfaz nem para os outros
    begin
      -- a trava da troca de plano e, depois, as cobranças (o comprovante novo também prende a sua). A conta é refeita com tudo
      -- preso: o que foi pago ou informado no meio fica de fora
      perform pg_advisory_xact_lock(hashtext('comep: plano ' || v_pessoa::text));
      perform 1 from public.cobrancas c
      where c.pessoa_id = v_pessoa and c.situacao = 'aberta' and c.arquivado_em is null order by c.id for update;

      update public.cobrancas c
      set situacao = 'cancelada', cancelada_como = 'isenta', isenta_por = i.valor_id, observacao = i.motivo
      from interno.mensalidades_a_isentar(v_hoje, v_pessoa) i
      where c.id = i.id;
      get diagnostics v_n = row_count;

      insert into public.cobrancas (pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor)
      select q.pessoa_id, q.exercicio, 'mensal', q.competencia, q.vencimento, q.categoria, q.valor
      from interno.mensalidades_que_voltam(v_hoje, v_pessoa) q;
      v_isentas := v_isentas + v_n;
    exception when others then
      v_falharam := array_remove(v_falharam, v_pessoa) || v_pessoa; -- cada um conta uma vez
    end;
  end loop;

  -- a falha: só o número, como na rotina que gera (nenhum nome nem a mensagem do erro, que pode trazer dado)
  if cardinality(v_falharam) > 0 then
    perform interno.notificar(
      interno.pessoas_com_perfil(array['admin_tecnico']::public.perfil_acesso[]) || interno.quem_cuida_das_cobrancas(),
      'recado', 'A rotina das isenções falhou',
      'A rotina que isenta quem deixou de pagar teve um erro com ' || cardinality(v_falharam)
        || case when cardinality(v_falharam) = 1 then ' associado' else ' associados' end
        || ' hoje: pode ter ficado mensalidade sem conferir. As dos outros foram conferidas. Ela tenta de novo na próxima '
        || 'madrugada; o administrador técnico confere.',
      '/financeiro/contribuicoes/cobrancas', 'isencoes-falhou:' || to_char(v_hoje, 'YYYY-MM-DD'));
  end if;
  return v_isentas;
end;
$$;
comment on function interno.isentar_meses_seguintes(timestamptz) is
  'Cancela, como isentas, as mensalidades em aberto dos meses seguintes de quem deixou de pagar, e devolve quantas. As vencidas, a '
  'do mês da mudança, as pagas e as com comprovante pendente não mudam. Traz de volta as vencidas que um R$ 0,00 lançado por '
  'engano tinha isentado.';

revoke all on function interno.valor_do_plano(uuid, public.categoria_contribuicao, date) from public, anon, authenticated;
revoke all on function interno.anotar_isencoes(date, uuid) from public, anon, authenticated;
revoke all on function interno.mensalidades_a_isentar(date, uuid) from public, anon, authenticated;
revoke all on function interno.mensalidades_que_voltam(date, uuid) from public, anon, authenticated;
revoke all on function interno.isentar_meses_seguintes(timestamptz) from public, anon, authenticated;


-- ---------------------------------------------------------------------
-- 6. A rotina, às 5h50 UTC (2h50 em Parauapebas): dez minutos antes da que gera as cobranças
-- ---------------------------------------------------------------------
select interno.agendar_rotina('isentar-meses-seguintes', '50 5 * * *', 'select interno.isentar_meses_seguintes()');
