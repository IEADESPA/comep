-- A geração das cobranças de uma vez só, para caber no tempo limite do banco com muitos associados (issue #219). A regra não
-- muda: as mesmas cobranças, com os mesmos meses, vencimentos e valores, a mesma auditoria e os mesmos avisos. Até aqui, a
-- liberação, o "Gerar agora" e a rotina repetiam a conta inteira a cada associado, relendo as cobranças do exercício. Agora:
--   * um índice acha a primeira cobrança do exercício sem ler as outras;
--   * a regra vive numa função só, que recebe a lista de associados (interno.gerar_cobrancas_das_pessoas): o que é igual para
--     todos (os meses, os vencimentos e os valores de cada categoria) é calculado uma vez. A troca de plano, que gera para uma
--     pessoa, usa a mesma função;
--   * a auditoria das cobranças novas é gravada uma vez por comando, com as mesmas linhas de antes (era mais da metade do
--     tempo de gravar); a da mudança continua linha a linha;
--   * a rotina gera todos juntos; se alguém falhar, gera de novo um a um, e a falha de um não desfaz nem para os outros.
-- Nenhuma cobrança que já existe muda. A volta (o plano de volta do PR): as quatro funções e o gatilho da auditoria voltam à
-- versão de antes, e as duas funções novas e o índice saem.


-- ---------------------------------------------------------------------
-- 1. O índice da primeira geração do exercício
-- ---------------------------------------------------------------------
create index cobrancas_primeira_geracao on public.cobrancas (exercicio, criado_em) where tipo in ('mensal', 'anual');


-- ---------------------------------------------------------------------
-- 2. A geração de uma lista de associados (a regra é a de interno.gerar_cobrancas_pessoa, da 20261216150000)
-- ---------------------------------------------------------------------
create function interno.gerar_cobrancas_das_pessoas(p_pessoas uuid[], p_exercicio integer, p_hoje date)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_config    public.config_financeiro;
  v_inicio    date := make_date(p_exercicio, 4, 1);
  v_liberacao date;
  -- o dia da primeira geração do exercício, para qualquer associado (o de hoje, se for esta)
  v_gerado_em date;
  -- o vencimento do anual que começa em abril
  v_da_ago    date;
  v_pessoa    uuid;
  v_isento    boolean;
  v_criadas   integer := 0;
begin
  -- a mesma trava da troca de plano: gerar e trocar ao mesmo tempo não duplicam cobranças. Todas antes de ler, na ordem da lista
  foreach v_pessoa in array coalesce(p_pessoas, '{}') loop
    perform pg_advisory_xact_lock(hashtext('comep: plano ' || v_pessoa::text));
  end loop;

  select * into v_config from public.config_financeiro where id;
  v_liberacao := coalesce(interno.primeiro_mes_que_nasce(v_config.cobranca_automatica_desde), v_inicio);
  -- sem contar esta: o que nasce numa transação tem o criado_em igual ao now() dela. A geração que só achou isentos não
  -- deixa cobrança, e fica anotada: com ela, a rotina não estava parada (#172)
  select coalesce(least((min(c.criado_em) at time zone 'America/Belem')::date,
                        (select g.gerado_em from interno.geracoes_isentas g where g.exercicio = p_exercicio)), p_hoje)
  into v_gerado_em
  from public.cobrancas c
  where c.exercicio = p_exercicio and c.tipo in ('mensal', 'anual') and c.criado_em <> now();

  -- a primeira cobrança com o dia depois do de hoje (só na virada do dia, com duas gerações juntas): um a um, porque o
  -- primeiro isento anota o dia de hoje, e ele vale para os seguintes
  if v_gerado_em > p_hoje and cardinality(p_pessoas) > 1
     and not exists (select 1 from interno.geracoes_isentas g where g.exercicio = p_exercicio) then
    foreach v_pessoa in array p_pessoas loop
      v_criadas := v_criadas + interno.gerar_cobrancas_das_pessoas(array[v_pessoa], p_exercicio, p_hoje);
    end loop;
    return v_criadas;
  end if;

  -- na AGO; se ela já passou no dia em que se gera, com a primeira mensalidade (M4, como na liberação, R1)
  v_da_ago := interno.vencimento_anual_liberada_em(p_exercicio, coalesce(p_hoje, v_config.cobranca_automatica_desde));

  with categorias as materialized (
    -- o anual só com valor anual em vigor no exercício; sem ele (de janeiro a março de 2027), o anual escolhido antes é
    -- cobrado como mensal (I-2 do portão do bloco 14)
    select c.categoria, interno.valor_vigente(c.categoria, 'anual', v_inicio) is not null as tem_anual
    from unnest(enum_range(null::public.categoria_contribuicao)) c (categoria)
  ),
  meses as materialized (
    select m.mes, interno.vencimento_da_mensalidade(m.mes, v_gerado_em) as vencimento
    from unnest(interno.meses_ate_marco(v_inicio, p_exercicio)) m (mes)
  ),
  mensalidades as materialized (
    select c.categoria, m.mes, m.vencimento, interno.valor_vigente(c.categoria, 'mensal', m.mes) as valor
    from categorias c cross join meses m
  ),
  pessoas as materialized (
    select o.ordem, a.pessoa_id, v.categoria_contribuicao as categoria,
           coalesce(pl.tipo, 'mensal') = 'anual' and c.tem_anual as no_anual,
           -- o primeiro mês: o do exercício, o da admissão e, na liberação, o primeiro que ainda não venceu nela. Quem é
           -- cadastrado depois da liberação (mesmo com a admissão antiga) paga só a partir do cadastro, sem nada vencido (a
           -- pergunta 4, 09/12/2026): o primeiro mês que vence DEPOIS do dia do cadastro, porque a rotina só gera na
           -- madrugada seguinte. Para quem foi cadastrado antes, esse piso nunca passa o da liberação. Sem a liberação, ele
           -- não vale (o greatest ignora o nulo)
           greatest(v_inicio,
                    date_trunc('month', coalesce(a.admitido_em, v_inicio))::date,
                    v_liberacao,
                    case when v_config.cobranca_automatica_desde is not null
                         then interno.primeiro_mes_que_nasce((a.criado_em at time zone 'America/Belem')::date + 1) end) as primeiro,
           exists (
             select 1 from public.cobrancas x
             where x.pessoa_id = a.pessoa_id and x.exercicio = p_exercicio and x.situacao = 'cancelada' and x.arquivado_em is null
           ) as tem_cancelada,
           exists (
             select 1 from public.cobrancas x
             where x.pessoa_id = a.pessoa_id and x.exercicio = p_exercicio and x.tipo = 'anual'
               and (x.situacao <> 'cancelada' or x.cancelada_como = 'manual') and x.arquivado_em is null
           ) as tem_anual
    from unnest(p_pessoas) with ordinality o (pessoa_id, ordem)
    -- só o associado ativo; o jubilado é isento
    join public.associados a on a.pessoa_id = o.pessoa_id and a.arquivado_em is null and a.situacao = 'ativo' and not a.jubilado
    join public.vw_associados v on v.id = a.id
    join categorias c on c.categoria = v.categoria_contribuicao
    left join public.planos_contribuicao pl
      on pl.pessoa_id = a.pessoa_id and pl.exercicio = p_exercicio and pl.arquivado_em is null
  ),
  -- os meses de cada um: nenhum nasce vencido, seja qual for o dia em que se gera (M3 e M5); o que a troca de plano, a
  -- jubilação ou o R$ 0,00 lançado por engano tinha cancelado não nasce: volta, mesmo vencido
  meses_de_cada_um as materialized (
    select p.ordem, p.pessoa_id, p.categoria, p.no_anual, p.tem_anual, m.mes, m.vencimento, m.valor,
           exists (
             select 1 from public.cobrancas x
             where x.pessoa_id = p.pessoa_id and x.tipo = 'mensal' and x.competencia = m.mes
               and (x.situacao <> 'cancelada' or x.cancelada_como = 'manual') and x.arquivado_em is null
           ) as tem_mensal
    from pessoas p
    join mensalidades m on m.categoria = p.categoria and m.mes >= p.primeiro
    where case when m.vencimento >= p_hoje then true
               when p.tem_cancelada then interno.ja_tinha_o_mes(p.pessoa_id, m.mes, p.no_anual)
               else false end
  ),
  -- o anual cobre do primeiro mês até março; admitido no meio (ou a liberação no meio, ou o cadastro depois dela) paga só
  -- os meses que faltam, cada um por 1/12 do anual em vigor nele (o I1 do portão do reajuste: depois de um valor novo no
  -- meio do exercício, o anual já nasce nele). A prévia da liberação faz esta mesma conta. Fica de fora o mês que já tem a
  -- sua mensalidade (a paga e a vencida, que a troca deixou) ou a teve cancelada pela tesouraria
  anuais as materialized (
    select d.ordem, d.pessoa_id, d.categoria, d.tem_anual, array_agg(d.mes order by d.mes) as meses
    from meses_de_cada_um d
    where d.no_anual and not d.tem_mensal
    group by d.ordem, d.pessoa_id, d.categoria, d.tem_anual
  ),
  -- a conta do anual, uma vez para os que têm a mesma categoria e os mesmos meses. A anuidade de R$ 0,00 isenta (#172): o
  -- anual começa no primeiro mês em que ela é maior que zero; sem nenhum (cobrados nulo), não nasce
  contas_do_anual as materialized (
    select g.categoria, g.meses, n.cobrados,
           case when n.cobrados[1] = v_inicio then v_da_ago
                else interno.vencimento_da_mensalidade(n.cobrados[1], v_gerado_em) end as vencimento,
           interno.anual_dos_meses(g.categoria, n.cobrados) as valor
    from (select distinct a.categoria, a.meses from anuais a) g
    cross join lateral (select interno.meses_cobrados_do_anual(g.categoria, g.meses) as cobrados offset 0) n
  ),
  novas as (
    select a.ordem, a.pessoa_id, 'anual'::public.tipo_valor as tipo, k.cobrados[1] as competencia, k.vencimento, a.categoria,
           k.valor,
           case when cardinality(k.cobrados) < 12
                then 'Anual proporcional: ' || cardinality(k.cobrados) || ' meses (até março).' end as observacao,
           k.cobrados as meses_do_anual
    from anuais a
    join contas_do_anual k on k.categoria = a.categoria and k.meses = a.meses
    where k.cobrados is not null and not a.tem_anual
    union all
    -- a mensalidade de R$ 0,00 isenta o mês (#172)
    select d.ordem, d.pessoa_id, 'mensal', d.mes, d.vencimento, d.categoria, d.valor, null, null
    from meses_de_cada_um d
    where not d.no_anual and not d.tem_anual and not d.tem_mensal and coalesce(d.valor, 0) <> 0
  ),
  criadas as (
    insert into public.cobrancas (pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor, observacao, meses_do_anual)
    select n.pessoa_id, p_exercicio, n.tipo, n.competencia, n.vencimento, n.categoria, n.valor, n.observacao, n.meses_do_anual
    from novas n
    order by n.ordem, n.competencia
    returning 1
  )
  select (select count(*) from criadas),
         exists (select 1 from contas_do_anual k where k.cobrados is null)
         or exists (select 1 from meses_de_cada_um d where not d.no_anual and not d.tem_anual and d.valor = 0)
  into v_criadas, v_isento;

  if v_isento then
    perform interno.anotar_geracao_isenta(p_exercicio, p_hoje);
  end if;
  return v_criadas;
end;
$$;
comment on function interno.gerar_cobrancas_das_pessoas(uuid[], integer, date) is
  'Gera as cobranças que faltam de um exercício para uma lista de pessoas, numa conta só, e devolve quantas criou (o associado '
  'ativo; o jubilado é isento). A regra da geração vive só aqui. p_hoje: o dia em que se gera; nulo, na troca de plano, só '
  'volta o que a pessoa já tinha.';
revoke all on function interno.gerar_cobrancas_das_pessoas(uuid[], integer, date) from public, anon, authenticated;

create or replace function interno.gerar_cobrancas_pessoa(p_pessoa_id uuid, p_exercicio integer, p_hoje date)
returns integer
language sql
security definer
set search_path = ''
as $$
  select interno.gerar_cobrancas_das_pessoas(array[p_pessoa_id], p_exercicio, p_hoje);
$$;


-- ---------------------------------------------------------------------
-- 3. A auditoria das cobranças novas, num comando só: as mesmas linhas, na mesma ordem. A de quem muda uma cobrança continua no
--    interno.registrar_auditoria. Nada da cobrança é mascarado lá; se um dia for, é aqui também
-- ---------------------------------------------------------------------
create function interno.registrar_auditoria_das_novas()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.auditoria (tabela, registro_id, operacao, dados_antes, dados_depois, usuario_id)
  select tg_table_name, n.id::text, tg_op, null, to_jsonb(n), (select auth.uid())
  from novas n;
  return null;
end;
$$;
comment on function interno.registrar_auditoria_das_novas() is
  'A auditoria do que um comando criou, de uma vez (o gatilho por comando de public.cobrancas). As mesmas linhas de '
  'interno.registrar_auditoria, que continua com a mudança e a exclusão.';
revoke all on function interno.registrar_auditoria_das_novas() from public, anon, authenticated;

drop trigger registrar_auditoria on public.cobrancas;
create trigger registrar_auditoria after update or delete on public.cobrancas
  for each row execute function interno.registrar_auditoria();
create trigger registrar_auditoria_das_novas after insert on public.cobrancas
  referencing new table as novas
  for each statement execute function interno.registrar_auditoria_das_novas();


-- ---------------------------------------------------------------------
-- 4. A rotina, a liberação e o botão geram todos de uma vez (a última versão é a da 20261215140000; o resto igual, letra por
--    letra)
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
  v_pessoas   uuid[];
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

  select coalesce(array_agg(a.pessoa_id order by a.numero_registro), '{}') into v_pessoas
  from public.associados a
  where a.arquivado_em is null and a.situacao = 'ativo';

  begin
    v_total := interno.gerar_cobrancas_das_pessoas(v_pessoas, v_exercicio, v_hoje);
  exception when others then
    -- alguém falhou: de novo, um a um, cada associado na sua própria subtransação. A falha de um não desfaz nem para os
    -- outros
    v_total := 0;
    foreach v_pessoa in array v_pessoas loop
      begin
        v_total := v_total + interno.gerar_cobrancas_pessoa(v_pessoa, v_exercicio, v_hoje);
      exception when others then
        v_falharam := v_falharam || v_pessoa;
      end;
    end loop;
  end;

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
  perform interno.gerar_cobrancas_das_pessoas(array_agg(a.pessoa_id order by a.numero_registro),
                                              interno.exercicio_de(p_hoje), p_hoje)
  from public.associados a
  where a.arquivado_em is null and a.situacao = 'ativo';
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
  v_total integer;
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
  select interno.gerar_cobrancas_das_pessoas(array_agg(a.pessoa_id order by a.numero_registro), p_exercicio, interno.hoje_comep())
  into v_total
  from public.associados a
  where a.arquivado_em is null and a.situacao = 'ativo';
  return v_total;
end;
$$;
