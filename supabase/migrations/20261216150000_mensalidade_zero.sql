-- A mensalidade (ou a anuidade) de R$ 0,00 isenta de verdade (issue #172). Até aqui, a categoria com valor zero ganhava
-- cobranças de R$ 0,00, que venciam e deixavam a pessoa em atraso (e quem está em atraso não vota). Agora:
--   * a cobrança de R$ 0,00 não nasce, em caminho nenhum: a rotina, a liberação, o "Gerar agora" e a troca de plano. A
--     isenção é de cada valor, pelo plano da pessoa: a mensalidade zero isenta quem paga por mês; a anuidade zero, quem
--     paga por ano. Sem cobrança em aberto, a pessoa continua em dia;
--   * o valor que deixa de ser zero no meio do exercício volta a ser cobrado do mês em que ele vale: o anual conta do
--     primeiro mês com a anuidade maior que zero e vence com ele;
--   * o reajuste para R$ 0,00 cancela a cobrança em aberto (antes, ela ficava em aberto, valendo zero). O valor antigo fica
--     no histórico do reajuste; nada se apaga;
--   * a tela da liberação não conta os valores de R$ 0,00 no que vai nascer e diz quantos são isentos.
-- A liberação continua aceitando a mensalidade de R$ 0,00 lançada com a data e a ata (a 20261215140000).
-- As cobranças que já existem não mudam. A volta (o plano de volta do PR): as quatro funções voltam à versão de antes.


-- ---------------------------------------------------------------------
-- 1. Os meses que a anuidade cobra: do primeiro com ela maior que zero em diante (um mês isento no meio ou no fim fica,
--    valendo zero na conta: se o valor voltar, o reajuste o alcança). Nulo: a anuidade é zero em todos
-- ---------------------------------------------------------------------
create function interno.meses_cobrados_do_anual(p_categoria public.categoria_contribuicao, p_meses date[])
returns date[]
language sql
stable
security definer
set search_path = ''
as $$
  select array_agg(m.mes order by m.mes)
  from unnest(p_meses) m (mes)
  where m.mes >= (select min(x.mes) from unnest(p_meses) x (mes) where interno.valor_vigente(p_categoria, 'anual', x.mes) > 0);
$$;
comment on function interno.meses_cobrados_do_anual(public.categoria_contribuicao, date[]) is
  'Dos meses que um anual cobriria, os que ele cobra: do primeiro com a anuidade maior que zero em diante. Nulo se ela é '
  'R$ 0,00 em todos (isento: o anual não nasce).';


-- ---------------------------------------------------------------------
-- 2. O dia em que o exercício começou a ser gerado, quando a geração só achou isentos. Sem cobrança nenhuma, ele não sai das
--    cobranças (interno.gerar_cobrancas_pessoa), e os meses isentos pareceriam perdidos por uma rotina parada: nasceriam
--    todos, com o vencimento seguinte, para quem passasse a pagar
-- ---------------------------------------------------------------------
create table interno.geracoes_isentas (
  exercicio     integer primary key,
  gerado_em     date not null,
  criado_por    uuid default auth.uid(),
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
comment on table interno.geracoes_isentas is
  'O primeiro dia em que a geração das cobranças de um exercício achou alguém isento pelo valor de R$ 0,00. Fora da API.';
select interno.aplicar_padroes('interno.geracoes_isentas');
alter table interno.geracoes_isentas enable row level security;
revoke all on interno.geracoes_isentas from public, anon, authenticated;

create function interno.anotar_geracao_isenta(p_exercicio integer, p_hoje date)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  insert into interno.geracoes_isentas (exercicio, gerado_em)
  select p_exercicio, p_hoje where p_hoje is not null
  on conflict (exercicio) do nothing;
$$;
comment on function interno.anotar_geracao_isenta(integer, date) is
  'Anota o primeiro dia em que a geração de um exercício achou um isento (a troca de plano, sem o dia, não anota).';


-- ---------------------------------------------------------------------
-- 3. A geração (a última versão é a da 20261215140000; o resto igual, letra por letra)
-- ---------------------------------------------------------------------
create or replace function interno.gerar_cobrancas_pessoa(p_pessoa_id uuid, p_exercicio integer, p_hoje date)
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
  v_isento      boolean := false;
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
  -- sem contar esta: o que nasce numa transação tem o criado_em igual ao now() dela. A geração que só achou isentos não
  -- deixa cobrança, e fica anotada: com ela, a rotina não estava parada (#172)
  select coalesce(least((min(c.criado_em) at time zone 'America/Belem')::date,
                        (select g.gerado_em from interno.geracoes_isentas g where g.exercicio = p_exercicio)), p_hoje)
  into v_gerado_em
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
    -- a anuidade de R$ 0,00 isenta (#172): o anual começa no primeiro mês em que ela é maior que zero; sem nenhum, não nasce
    v_meses := interno.meses_cobrados_do_anual(v_assoc.categoria_contribuicao, v_meses);
    if v_meses is null then
      perform interno.anotar_geracao_isenta(p_exercicio, p_hoje);
      return 0;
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
    v_isento := v_isento or coalesce(v_valor = 0, false);
    -- a mensalidade de R$ 0,00 isenta o mês (#172)
    continue when coalesce(v_valor, 0) = 0;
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
  if v_isento then
    perform interno.anotar_geracao_isenta(p_exercicio, p_hoje);
  end if;
  return v_criadas;
end;
$$;


-- ---------------------------------------------------------------------
-- 4. A troca de plano (a última versão é a da 20261215140000; o resto igual, letra por letra)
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
  v_cobrados date[];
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
      -- a anuidade de R$ 0,00 isenta (#172): o anual começa no primeiro mês em que ela é maior que zero e vence com a
      -- mensalidade dele; sem nenhum, as mensalidades saem e nenhum anual nasce
      v_cobrados := interno.meses_cobrados_do_anual(v_categoria, v_meses);
      if v_cobrados is distinct from v_meses then
        v_meses := v_cobrados;
        select min(c.vencimento) into v_vencimento
        from public.cobrancas c
        where c.pessoa_id = p_pessoa_id and c.exercicio = p_exercicio and c.tipo = 'mensal' and c.situacao = 'aberta'
          and c.arquivado_em is null and c.competencia = any (v_meses);
      end if;
      v_competencia := v_meses[1];
      -- o exercício inteiro (desde abril): o anual cheio, que vence na AGO; senão, proporcional aos meses trocados. Cada
      -- mês pelo anual em vigor nele (o I1 do portão do reajuste: depois de um valor novo no meio do exercício, já nasce
      -- nele), só nos meses que ele substitui (o N3 da reconferência: o mês pago ou a conferir no meio fica de fora)
      v_valor := interno.anual_dos_meses(v_categoria, v_meses);
      if v_valor is null and v_meses is not null then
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
      if v_meses is not null then
        insert into public.cobrancas (pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor, observacao,
                                      meses_do_anual)
        values (p_pessoa_id, p_exercicio, 'anual', v_competencia, v_vencimento, v_categoria, v_valor,
                case when cardinality(v_meses) < 12 then 'Anual proporcional: ' || cardinality(v_meses) || ' meses (até março).' end,
                v_meses);
      end if;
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
-- 5. O reajuste para R$ 0,00 (a última versão é a da 20261209150000; o resto igual, letra por letra)
-- ---------------------------------------------------------------------
alter table public.cobrancas drop constraint cobrancas_cancelada_como_check;
alter table public.cobrancas add constraint cobrancas_cancelada_como_check
  check (cancelada_como in ('manual', 'plano', 'jubilado', 'isenta'));
comment on column public.cobrancas.cancelada_como is
  'manual = pela tesouraria (não volta ao gerar de novo); plano = troca de plano; jubilado = isenção do jubilado; '
  'isenta = o reajuste a levou a R$ 0,00.';

create or replace function interno.reajustar_cobrancas(p_vigente_desde date, p_a_partir_de date)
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
    -- a que passa a R$ 0,00 é isenta (#172): não fica em aberto. Se o valor voltar, a geração a refaz
    update public.cobrancas c
    set valor = h.valor_depois,
        situacao = case when h.valor_depois = 0 then 'cancelada' else c.situacao end,
        cancelada_como = case when h.valor_depois = 0 then 'isenta' else c.cancelada_como end,
        observacao = case when h.valor_depois = 0 then 'Isenta: a assembleia aprovou R$ 0,00.' else c.observacao end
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


-- ---------------------------------------------------------------------
-- 6. A tela da liberação (a última versão é a da 20261215140000; o resto igual, letra por letra)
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
  v_sem_mensalidade jsonb;
  v_anual       jsonb;
  v_venc_anual  date;
  v_isentos     integer := 0;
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
      and (interno.valor_vigente('nao_presidente', 'mensal', m.competencia) > 0
           or interno.valor_vigente('presidente_igreja', 'mensal', m.competencia) > 0);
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
    where k.inteiro is not null and interno.meses_cobrados_do_anual(k.categoria, v_meses_do_anual) is not null;
    -- o primeiro mês que o anual cobra: com a anuidade de R$ 0,00 no começo, é o primeiro em que ela é maior (#172)
    select min((interno.meses_cobrados_do_anual(c.categoria, v_meses_do_anual))[1]) into v_primeiro
    from unnest(array['presidente_igreja', 'nao_presidente']::public.categoria_contribuicao[]) as c (categoria);
    v_venc_anual := case when v_primeiro = v_inicio then interno.vencimento_anual_liberada_em(v_exercicio, p_hoje)
                         else v_primeiro + (v_config.dia_vencimento_mensal - 1) end;
    -- quem paga, mas é isento pelo valor do seu plano em todos os meses que nascem (R$ 0,00, #172). O anual sem valor
    -- anual em vigor é cobrado por mês, como na geração
    select count(*)::integer into v_isentos
    from public.associados a
    join public.vw_associados v on v.id = a.id
    left join public.planos_contribuicao p on p.pessoa_id = a.pessoa_id and p.exercicio = v_exercicio and p.arquivado_em is null
    where a.arquivado_em is null and a.situacao = 'ativo' and not a.jubilado
      and (select bool_and(coalesce(x.valor = 0, false))
           from unnest(v_meses_do_anual) m (mes)
           cross join lateral (
             select interno.valor_vigente(
                      v.categoria_contribuicao,
                      case when p.tipo = 'anual' and interno.valor_vigente(v.categoria_contribuicao, 'anual', v_inicio) is not null
                           then 'anual' else 'mensal' end::public.tipo_valor,
                      m.mes) as valor
           ) x);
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
    'isentos', v_isentos,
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
-- 7. Permissões: as funções novas são só do sistema
-- ---------------------------------------------------------------------
revoke all on function interno.meses_cobrados_do_anual(public.categoria_contribuicao, date[]) from public, anon, authenticated;
revoke all on function interno.anotar_geracao_isenta(integer, date) from public, anon, authenticated;
