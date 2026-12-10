-- =====================================================================
-- Onda 1, entrega 1: a cobrança automática (plano aprovado pelo presidente em 07/12/2026)
--
--   * uma rotina diária no banco, às 3 h de Parauapebas, gera sozinha as cobranças que faltarem, sem duplicar. Ela usa
--     a mesma `interno.gerar_cobrancas_pessoa` do botão (20261127170000): o que já existe não se repete, a cobrança
--     cancelada à mão não volta, o jubilado é isento e o mês sem valor em vigor não é cobrado;
--   * o exercício de cada rodada: só o de hoje, a partir do 1º dia dele (1º de abril), nunca antecipado (o B5 do portão,
--     07/12/2026: o caminho conservador enquanto o presidente não decide se antecipa em dezembro);
--   * a tesouraria recebe um aviso no sino SÓ quando a rodada cria cobrança nova (sem ninguém na tesouraria, a
--     presidência). A falha de um associado não para a rodada: ela segue com os outros e avisa o administrador técnico
--     e a tesouraria, só com o número;
--   * a espera da AGO (decisão do presidente de 07/12/2026, ~17h40): a cobrança ESPERA a AGO de 28/04/2027, porque a
--     Assembleia pode mudar o valor das mensalidades. `config_financeiro.cobranca_automatica_desde` é o dia da
--     liberação: nula, nada é gerado, nem pela rotina nem pelo botão (falha fechada; o B1 da reconferência). A
--     liberação é um ato da tesouraria ou da presidência (o mesmo papel que muda a configuração do financeiro), só
--     depois da AGO (de 29/04/2027 em diante), por `public.liberar_cobranca_automatica()`; vale do dia dela em diante (a
--     rotina compara o dia, não o início do exercício). Os valores são os que estiverem gravados na hora de gerar (os
--     que a AGO aprovar e a tesouraria lançar). No banco de teste (o comep-teste), a migração já deixa liberada: o ponta
--     a ponta gera pelo botão, e a rotina não é agendada lá;
--   * nada nasce vencido: o vencimento que cairia antes do dia de vencimento do mês seguinte ao da liberação passa para
--     ele (liberada em 29/04/2027, a mensalidade de abril e o anual vencem em 10/05/2027, junto com a de maio). Vale na
--     geração (`interno.gerar_cobrancas_pessoa`) e no vencimento do anual (`interno.vencimento_anual`, que o gatilho da
--     AGO usa: mexer na AGO depois não puxa o anual para trás). Nos anos seguintes, o vencimento é o de sempre;
--   * o botão "Gerar cobranças do exercício" continua, com o texto "Gerar agora". O botão e a rotina pegam primeiro a
--     mesma trava do banco ('comep: gerar cobranças') e percorrem os associados na mesma ordem (o número de registro):
--     um espera o outro terminar, sem a trava em cruz (o portão de 07/12/2026);
--   * o agendamento (pg_cron) entra aqui: é SQL puro, sem segredo. Ele só é feito no banco com o pg_cron e que não é o
--     de teste (`interno.ambiente.de_teste`): no PGlite dos testes não há pg_cron, e no comep-teste as contas fixas do
--     ponta a ponta ficariam em atraso. O pg_cron do Supabase conta em UTC: 06h00 UTC = 03h00 em Parauapebas.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. O dia de hoje em Parauapebas, de um instante
--    (não depende do fuso da sessão: a do agendamento pode não herdar o `alter database ... set timezone`)
-- ---------------------------------------------------------------------
create function interno.hoje_comep(p_agora timestamptz default now())
returns date
language sql
stable
set search_path = ''
as $$
  select (p_agora at time zone 'America/Belem')::date;
$$;
comment on function interno.hoje_comep(timestamptz) is
  'O dia em Parauapebas (America/Belem, UTC-3, o mesmo de Brasília) de um instante. Onda 1, 07/12/2026.';


-- ---------------------------------------------------------------------
-- 2. Quem recebe o aviso das cobranças: a tesouraria; sem ninguém nela, a presidência
-- ---------------------------------------------------------------------
create function interno.pessoas_com_perfil(p_perfis public.perfil_acesso[])
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct pa.pessoa_id), '{}')
  from public.perfis_acesso pa
  join public.pessoas p on p.id = pa.pessoa_id and p.arquivado_em is null
  where pa.arquivado_em is null and pa.perfil = any (p_perfis);
$$;

create function interno.quem_cuida_das_cobrancas()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select case when cardinality(interno.pessoas_com_perfil(array['tesouraria']::public.perfil_acesso[])) > 0
              then interno.pessoas_com_perfil(array['tesouraria']::public.perfil_acesso[])
              else interno.pessoas_com_perfil(array['presidencia']::public.perfil_acesso[]) end;
$$;


-- ---------------------------------------------------------------------
-- 3. A espera da AGO: o dia da liberação (a decisão do presidente de 07/12/2026)
-- ---------------------------------------------------------------------
alter table public.config_financeiro add column cobranca_automatica_desde date;
comment on column public.config_financeiro.cobranca_automatica_desde is
  'O dia em que a cobrança foi liberada. Ela espera a AGO de 28/04/2027, que pode mudar os valores (decisão do '
  'presidente de 07/12/2026). Nula: nada é gerado, nem pela rotina diária nem pelo botão "Gerar agora" (falha '
  'fechada). A tesouraria ou a presidência liberam depois da AGO, por public.liberar_cobranca_automatica(); a API não '
  'muda a coluna direto. Nada vence antes do dia de vencimento do mês seguinte ao da liberação.';
-- No banco de teste (o comep-teste), a cobrança já nasce liberada: o ponta a ponta gera pelo "Gerar agora", e a rotina
-- não é agendada lá (interno.agendar_rotina). Na produção, nasce nula: nada é gerado até a liberação depois da AGO.
update public.config_financeiro set cobranca_automatica_desde = date '2000-01-01'
where id and coalesce((select a.de_teste from interno.ambiente a where a.id), false);

-- Liberada no dia dado? (a regra única da rotina e do botão; sem a liberação, ou sem a configuração, não)
create function interno.cobranca_liberada(p_hoje date)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select p_hoje >= c.cobranca_automatica_desde from public.config_financeiro c where c.id), false);
$$;
comment on function interno.cobranca_liberada(date) is
  'Se a cobrança está liberada no dia dado (config_financeiro.cobranca_automatica_desde): sem a liberação, não. A '
  'rotina diária e o botão "Gerar agora" só geram com ela. Onda 1, 08/12/2026.';

-- O ato da liberação: só a tesouraria ou a presidência, e só depois da AGO de 28/04/2027. Grava o dia; a primeira
-- liberação vale (liberar de novo não muda a data, e o vencimento de abril não anda).
create function interno.liberar_cobranca_automatica(p_hoje date)
returns date
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_desde date;
begin
  if not (select interno.tenho_perfil('tesouraria', 'presidencia')) then
    raise exception 'Só a tesouraria ou a presidência liberam a cobrança.' using errcode = '42501';
  end if;
  if p_hoje <= date '2027-04-28' then
    raise exception 'A cobrança só pode ser liberada depois da AGO de 28/04/2027, que pode mudar os valores.'
      using errcode = 'P0001';
  end if;
  select c.cobranca_automatica_desde into v_desde from public.config_financeiro c where c.id for update;
  if v_desde is not null then
    return v_desde;
  end if;
  update public.config_financeiro set cobranca_automatica_desde = p_hoje where id;
  return p_hoje;
end;
$$;
comment on function interno.liberar_cobranca_automatica(date) is
  'A liberação da cobrança (decisão do presidente de 07/12/2026: espera a AGO de 28/04/2027). Só a tesouraria ou a '
  'presidência, de 29/04/2027 em diante; grava o dia e devolve a data que vale (a primeira). Fica na auditoria. O '
  'p_hoje existe para o teste: a API chama public.liberar_cobranca_automatica(), com o dia de hoje.';

create function public.liberar_cobranca_automatica()
returns date
language sql
security definer
set search_path = ''
as $$
  select interno.liberar_cobranca_automatica(interno.hoje_comep());
$$;
comment on function public.liberar_cobranca_automatica() is
  'Libera a cobrança depois da AGO de 28/04/2027 (só a tesouraria ou a presidência), com o dia de hoje em Parauapebas.';

-- Nada nasce vencido: o vencimento que cairia antes do dia de vencimento do mês seguinte ao da liberação passa para ele
create function interno.vencimento_depois_da_liberacao(p_vencimento date)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select greatest(p_vencimento,
                     (date_trunc('month', c.cobranca_automatica_desde::timestamp) + interval '1 month')::date
                       + (c.dia_vencimento_mensal - 1))
     from public.config_financeiro c
     where c.id and c.cobranca_automatica_desde is not null),
    p_vencimento);
$$;
comment on function interno.vencimento_depois_da_liberacao(date) is
  'O vencimento de uma cobrança gerada depois da liberação: nada vence antes do dia de vencimento do mês seguinte ao '
  'da liberação (liberada em 29/04/2027, abril vence em 10/05/2027). Nos anos seguintes, o vencimento de sempre.';

-- O anual vence na data da AGO que abre o exercício (como na 20261114160000), mas nunca antes do vencimento acima: o
-- gatilho que acerta o anual quando a AGO muda usa esta função, e não o puxa para trás
create or replace function interno.vencimento_anual(p_exercicio integer)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select interno.vencimento_depois_da_liberacao(coalesce(
    (select min((e.inicio at time zone 'America/Belem')::date)
     from public.encontros e
     where e.tipo = 'ago' and e.arquivado_em is null and e.situacao in ('convocado', 'realizado')
       and (e.inicio at time zone 'America/Belem')::date >= make_date(p_exercicio, 4, 1)
       and (e.inicio at time zone 'America/Belem')::date < make_date(p_exercicio, 10, 1)),
    make_date(p_exercicio, 4, (select c.dia_vencimento_anual from public.config_financeiro c where c.id))
  ));
$$;
comment on function interno.vencimento_anual(integer) is
  'O anual vence na data da AGO que abre o exercício (pergunta 18); antes de ela ser convocada, no dia das configurações. '
  'Nunca antes do dia de vencimento do mês seguinte ao da liberação da cobrança (Onda 1, 08/12/2026).';

-- A geração de uma pessoa (o resto igual à 20261127170000): o vencimento passa pela regra acima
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
  v_meses       integer;
  v_competencia date;
  v_valor       numeric;
  v_criadas     integer := 0;
begin
  -- a mesma trava da troca de plano: gerar e trocar ao mesmo tempo não duplicam cobranças
  perform pg_advisory_xact_lock(hashtext('comep: plano ' || p_pessoa_id::text));
  select a.pessoa_id, a.admitido_em, a.jubilado, v.categoria_contribuicao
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
  v_primeiro := greatest(v_inicio, date_trunc('month', coalesce(v_assoc.admitido_em, v_inicio))::date);
  if v_primeiro > make_date(p_exercicio + 1, 3, 1) then
    return 0; -- admitido depois do fim do exercício
  end if;

  -- o anual só com valor anual em vigor no exercício; sem ele (de janeiro a março de 2027), o anual escolhido antes
  -- é cobrado como mensal (I-2 do portão do bloco 14)
  v_valor := interno.valor_vigente(v_assoc.categoria_contribuicao, 'anual', v_inicio);
  if coalesce(v_plano, 'mensal') = 'anual' and v_valor is not null then
    -- o anual cobre do primeiro mês até março; admitido no meio paga só os meses que faltam (pergunta 18)
    v_meses := 12 - ((extract(year from v_primeiro)::integer - p_exercicio) * 12 + extract(month from v_primeiro)::integer - 4);
    if not exists (
      select 1 from public.cobrancas c
      where c.pessoa_id = p_pessoa_id and c.exercicio = p_exercicio and c.tipo in ('mensal', 'anual')
        and (c.situacao <> 'cancelada' or (c.tipo = 'anual' and c.cancelada_como = 'manual'))
        and c.arquivado_em is null
    ) then
      insert into public.cobrancas (pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor, observacao)
      values (p_pessoa_id, p_exercicio, 'anual', v_primeiro,
              case when v_primeiro = v_inicio then interno.vencimento_anual(p_exercicio)
                   else interno.vencimento_depois_da_liberacao(v_primeiro + (v_config.dia_vencimento_mensal - 1)) end,
              v_assoc.categoria_contribuicao,
              case when v_meses = 12 then v_valor else round(v_valor * v_meses / 12.0, 2) end,
              case when v_meses < 12 then 'Anual proporcional: ' || v_meses || ' meses (até março).' end);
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
      values (p_pessoa_id, p_exercicio, 'mensal', v_competencia,
              interno.vencimento_depois_da_liberacao(v_competencia + (v_config.dia_vencimento_mensal - 1)),
              v_assoc.categoria_contribuicao, v_valor);
      v_criadas := v_criadas + 1;
    end if;
  end loop;
  return v_criadas;
end;
$$;


-- ---------------------------------------------------------------------
-- 4. A rotina
-- ---------------------------------------------------------------------
create function interno.rodar_cobrancas(p_agora timestamptz default now())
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
      v_total := v_total + interno.gerar_cobrancas_pessoa(v_pessoa, v_exercicio);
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
comment on function interno.rodar_cobrancas(timestamptz) is
  'A rotina diária das cobranças (Onda 1, 07/12/2026): gera o que faltar no exercício de hoje, a partir do 1º dia dele '
  '(nunca o seguinte antecipado) para cada associado ativo, pela interno.gerar_cobrancas_pessoa, e avisa a tesouraria só '
  'quando cria. Sem a liberação depois da AGO de 28/04/2027 (interno.cobranca_liberada), não gera nada. Pega a trava do '
  'botão antes de tudo. Só o dono do banco roda (o pg_cron, às 06h00 UTC). O p_agora existe para o teste.';


-- ---------------------------------------------------------------------
-- 5. O botão ("Gerar agora"): a mesma espera da AGO, a mesma trava e a mesma ordem da rotina
--    (o resto como na 20261112155108: só a tesouraria ou a presidência, o exercício escolhido)
-- ---------------------------------------------------------------------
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
  -- a mesma espera da rotina: sem a liberação depois da AGO, nem o botão gera (a regra é ambígua para o botão: fica
  -- bloqueado, e a pergunta vai ao presidente)
  if not interno.cobranca_liberada(interno.hoje_comep()) then
    raise exception 'As cobranças esperam a AGO de 28/04/2027, que pode mudar os valores: até serem liberadas depois dela, nada é gerado, nem pelo "Gerar agora".'
      using errcode = 'P0001';
  end if;
  -- a mesma trava da rotina, antes das travas por pessoa, e a mesma ordem: sem a trava em cruz
  perform pg_advisory_xact_lock(hashtext('comep: gerar cobranças'));
  for v_pessoa in
    select a.pessoa_id from public.associados a
    where a.arquivado_em is null and a.situacao = 'ativo'
    order by a.numero_registro
  loop
    v_total := v_total + interno.gerar_cobrancas_pessoa(v_pessoa, p_exercicio);
  end loop;
  return v_total;
end;
$$;
comment on function interno.gerar_cobrancas(integer) is
  'O botão "Gerar agora": gera as cobranças do exercício escolhido para cada associado ativo, só depois da liberação '
  '(interno.cobranca_liberada). Pega a mesma trava da rotina diária e percorre os associados na mesma ordem (o portão de '
  '07/12/2026). Só a tesouraria ou a presidência.';


-- ---------------------------------------------------------------------
-- 6. O agendamento: só com o pg_cron e fora do banco de teste
-- ---------------------------------------------------------------------
create function interno.agendar_rotina(p_nome text, p_agenda text, p_comando text)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  if coalesce((select a.de_teste from interno.ambiente a where a.id), false) then
    return false; -- o comep-teste: as contas fixas do ponta a ponta não podem mudar sozinhas
  end if;
  if to_regprocedure('cron.schedule(text,text,text)') is null
     and exists (select 1 from pg_catalog.pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
  end if;
  if to_regprocedure('cron.schedule(text,text,text)') is null then
    return false; -- sem o pg_cron (o PGlite dos testes)
  end if;
  -- o mesmo nome troca o agendamento (rodar de novo não duplica)
  perform cron.schedule(p_nome, p_agenda, p_comando);
  return true;
end;
$$;
comment on function interno.agendar_rotina(text, text, text) is
  'Agenda uma rotina diária pelo pg_cron, pelo nome (o mesmo nome troca). Não faz nada no banco de teste '
  '(interno.ambiente.de_teste) nem sem o pg_cron. Só o dono do banco chama (nas migrações). Onda 1, 07/12/2026.';


-- ---------------------------------------------------------------------
-- 7. Permissões: nada disso é da API, a não ser a liberação (o botão, a geração e o anual ficam com as de antes)
-- ---------------------------------------------------------------------
revoke all on function interno.hoje_comep(timestamptz) from public;
revoke all on function interno.cobranca_liberada(date) from public;
revoke all on function interno.liberar_cobranca_automatica(date) from public;
revoke all on function interno.vencimento_depois_da_liberacao(date) from public;
revoke all on function public.liberar_cobranca_automatica() from public, anon;
grant execute on function public.liberar_cobranca_automatica() to authenticated;
revoke all on function interno.pessoas_com_perfil(public.perfil_acesso[]) from public;
revoke all on function interno.quem_cuida_das_cobrancas() from public;
revoke all on function interno.rodar_cobrancas(timestamptz) from public;
revoke all on function interno.agendar_rotina(text, text, text) from public;


-- ---------------------------------------------------------------------
-- 8. Todo dia às 03h00 de Parauapebas (06h00 UTC)
-- ---------------------------------------------------------------------
select interno.agendar_rotina('gerar-cobrancas', '0 6 * * *', 'select interno.rodar_cobrancas()');
