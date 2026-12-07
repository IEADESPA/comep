-- =====================================================================
-- Onda 1, entrega 1: a cobrança automática (plano aprovado pelo presidente em 07/12/2026)
--
--   * uma rotina diária no banco, às 3 h de Parauapebas, gera sozinha as cobranças que faltarem, sem duplicar. Ela usa
--     a mesma `interno.gerar_cobrancas_pessoa` do botão (20261127170000): o que já existe não se repete, a cobrança
--     cancelada à mão não volta, o jubilado é isento e o mês sem valor em vigor não é cobrado;
--   * o exercício de cada rodada: só o de hoje, a partir do 1º dia dele (1º de abril), nunca antecipado (o B5 do portão,
--     07/12/2026: o caminho conservador enquanto o presidente não decide se antecipa em dezembro). No regime especial
--     (os valores valem desde 01/04/2027), a rotina não cria nada no dia do deploy, e o 2027/2028 nasce em 01/04/2027;
--     antes disso, só pelo botão, se a tesouraria quiser. O valor reajustado pela AGO entra no exercício certo;
--   * a tesouraria recebe um aviso no sino SÓ quando a rodada cria cobrança nova (sem ninguém na tesouraria, a
--     presidência). A falha de um associado não para a rodada: ela segue com os outros e avisa o administrador técnico
--     e a tesouraria, só com o número;
--   * a guarda do regime especial (o portão de 07/12/2026, M5): "nada antes de 01/04/2027" não depende só do dado. A
--     rotina não gera exercício que começa antes de `config_financeiro.cobranca_automatica_desde` (01/04/2027, o início
--     das mensalidades do regime especial). A data é uma configuração, não fica no código: sempre um 1º de abril (o
--     início de um exercício) e só o dono do banco a muda. Um valor lançado com a data errada não vira cobrança vencida
--     às 3 h; o botão continua como era (quem escolhe o exercício é a tesouraria);
--   * o botão "Gerar cobranças do exercício" continua, com o texto "Gerar agora" (a tela muda só o texto). O botão e a
--     rotina pegam primeiro a mesma trava do banco ('comep: gerar cobranças') e percorrem os associados na mesma ordem
--     (o número de registro): um espera o outro terminar, sem a trava em cruz (o portão de 07/12/2026);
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
-- 3. A guarda do regime especial: de quando a rotina gera (o portão de 07/12/2026, M5)
-- ---------------------------------------------------------------------
alter table public.config_financeiro
  add column cobranca_automatica_desde date
  constraint config_financeiro_cobranca_automatica_desde_abril
  check (cobranca_automatica_desde is null
         or (extract(month from cobranca_automatica_desde) = 4 and extract(day from cobranca_automatica_desde) = 1));
comment on column public.config_financeiro.cobranca_automatica_desde is
  'A rotina diária das cobranças não gera exercício que começa antes desta data (sempre um 1º de abril, o início de um '
  'exercício). 01/04/2027: as mensalidades do regime especial (decisão do presidente de 07/12/2026). Nula: sem a guarda. '
  'Só o dono do banco muda (sem grant de update para a API). O botão "Gerar agora" não tem a guarda.';
update public.config_financeiro set cobranca_automatica_desde = '2027-04-01' where id;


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
  v_desde     date;
begin
  -- a mesma trava do botão, antes das travas por pessoa: um espera o outro terminar (sem a trava em cruz)
  perform pg_advisory_xact_lock(hashtext('comep: gerar cobranças'));
  select c.cobranca_automatica_desde into v_desde from public.config_financeiro c where c.id;

  -- a guarda do regime especial: nada de exercício que começa antes da data configurada (o 1º de abril dele)
  if v_desde is not null and make_date(v_exercicio, 4, 1) < v_desde then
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
  '(nunca o seguinte antecipado) para cada associado ativo, pela interno.gerar_cobrancas_pessoa, e avisa a tesouraria só quando cria. Não gera exercício '
  'que começa antes de config_financeiro.cobranca_automatica_desde. Pega a trava do botão antes de tudo. Só o dono do banco '
  'roda (o pg_cron, às 06h00 UTC). O p_agora existe para o teste.';


-- ---------------------------------------------------------------------
-- 5. O botão ("Gerar agora"): a mesma trava e a mesma ordem da rotina (o portão de 07/12/2026)
--    (o resto como na 20261112155108: só a tesouraria ou a presidência, o exercício escolhido, sem a guarda)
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
  'O botão "Gerar agora": gera as cobranças do exercício escolhido para cada associado ativo. Pega a mesma trava da rotina '
  'diária e percorre os associados na mesma ordem (o portão de 07/12/2026). Só a tesouraria ou a presidência.';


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
-- 7. Permissões: nada disso é da API (o botão fica com as da 20261112155108)
-- ---------------------------------------------------------------------
revoke all on function interno.hoje_comep(timestamptz) from public;
revoke all on function interno.pessoas_com_perfil(public.perfil_acesso[]) from public;
revoke all on function interno.quem_cuida_das_cobrancas() from public;
revoke all on function interno.rodar_cobrancas(timestamptz) from public;
revoke all on function interno.agendar_rotina(text, text, text) from public;


-- ---------------------------------------------------------------------
-- 8. Todo dia às 03h00 de Parauapebas (06h00 UTC)
-- ---------------------------------------------------------------------
select interno.agendar_rotina('gerar-cobrancas', '0 6 * * *', 'select interno.rodar_cobrancas()');
