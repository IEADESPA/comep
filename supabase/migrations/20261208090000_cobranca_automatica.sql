-- =====================================================================
-- Onda 1, entrega 1: a cobrança automática (plano aprovado pelo presidente em 07/12/2026)
--
--   * uma rotina diária no banco, às 3 h de Parauapebas, gera sozinha as cobranças que faltarem, sem duplicar. Ela usa
--     a mesma `interno.gerar_cobrancas_pessoa` do botão (20261127170000): o que já existe não se repete, a cobrança
--     cancelada à mão não volta, o jubilado é isento e o mês sem valor em vigor não é cobrado;
--   * os exercícios de cada rodada: o corrente e, quando já houver valor que COMEÇA a valer no exercício seguinte, também
--     o seguinte. É o caso do regime especial (decisão do presidente de 07/12/2026): os valores valem desde 01/04/2027,
--     e em dezembro de 2026 a rotina já gera abril de 2027 a março de 2028, sem nada antes de abril. Em tempo normal,
--     com os valores antigos, ela não gera dois anos à frente (o valor reajustado pela AGO entraria velho);
--   * a tesouraria recebe um aviso no sino SÓ quando a rodada cria cobrança nova (sem ninguém na tesouraria, a
--     presidência). A falha de um associado não para a rodada: ela segue com os outros e avisa o administrador técnico
--     e a tesouraria, só com o número;
--   * o botão "Gerar cobranças do exercício" continua, com o texto "Gerar agora" (a tela muda só o texto);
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
-- 2. Os exercícios que a rotina gera num dia
-- ---------------------------------------------------------------------
create function interno.exercicios_a_gerar(p_hoje date)
returns integer[]
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when exists (
      select 1 from public.valores_contribuicao v
      where v.arquivado_em is null and v.tipo in ('mensal', 'anual')
        and interno.exercicio_de(v.vigente_desde) = interno.exercicio_de(p_hoje) + 1
    ) then array[interno.exercicio_de(p_hoje), interno.exercicio_de(p_hoje) + 1]
    else array[interno.exercicio_de(p_hoje)]
  end;
$$;
comment on function interno.exercicios_a_gerar(date) is
  'O exercício de hoje e, quando já há valor que começa a valer no exercício seguinte, também o seguinte (regime '
  'especial: em dezembro de 2026, o 2027/2028). Onda 1, 07/12/2026.';


-- ---------------------------------------------------------------------
-- 3. Quem recebe o aviso das cobranças: a tesouraria; sem ninguém nela, a presidência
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
-- 4. A rotina
-- ---------------------------------------------------------------------
create function interno.rodar_cobrancas(p_agora timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hoje       date := interno.hoje_comep(p_agora);
  v_exercicios integer[] := interno.exercicios_a_gerar(interno.hoje_comep(p_agora));
  v_exercicio  integer;
  v_pessoa     uuid;
  v_criadas    integer;
  v_total      integer := 0;
  v_onde       text[] := '{}';
  v_falharam   uuid[] := '{}';
begin
  foreach v_exercicio in array v_exercicios loop
    v_criadas := 0;
    for v_pessoa in
      select a.pessoa_id from public.associados a
      where a.arquivado_em is null and a.situacao = 'ativo'
      order by a.numero_registro
    loop
      -- cada associado na sua própria subtransação: a falha de um não desfaz nem para os outros
      begin
        v_criadas := v_criadas + interno.gerar_cobrancas_pessoa(v_pessoa, v_exercicio);
      exception when others then
        if not v_pessoa = any (v_falharam) then
          v_falharam := v_falharam || v_pessoa;
        end if;
      end;
    end loop;
    if v_criadas > 0 then
      v_onde := v_onde || (v_exercicio || '/' || (v_exercicio + 1));
    end if;
    v_total := v_total + v_criadas;
  end loop;

  -- o aviso só quando criou: um por dia (a chave tem o dia)
  if v_total > 0 then
    perform interno.notificar(
      interno.quem_cuida_das_cobrancas(), 'mensalidade', 'Cobranças novas geradas',
      'O sistema gerou sozinho ' || v_total || case when v_total = 1 then ' cobrança nova' else ' cobranças novas' end
        || ' (exercício ' || array_to_string(v_onde, ' e ') || '). Confira em Financeiro › Contribuições › Cobranças do ano.',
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
  'A rotina diária das cobranças (Onda 1, 07/12/2026): gera o que faltar nos exercícios de hoje (interno.exercicios_a_gerar) '
  'para cada associado ativo, pela interno.gerar_cobrancas_pessoa, e avisa a tesouraria só quando cria. Só o dono do banco '
  'roda (o pg_cron, às 06h00 UTC). O p_agora existe para o teste.';


-- ---------------------------------------------------------------------
-- 5. O agendamento: só com o pg_cron e fora do banco de teste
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
-- 6. Permissões: nada disso é da API
-- ---------------------------------------------------------------------
revoke all on function interno.hoje_comep(timestamptz) from public;
revoke all on function interno.exercicios_a_gerar(date) from public;
revoke all on function interno.pessoas_com_perfil(public.perfil_acesso[]) from public;
revoke all on function interno.quem_cuida_das_cobrancas() from public;
revoke all on function interno.rodar_cobrancas(timestamptz) from public;
revoke all on function interno.agendar_rotina(text, text, text) from public;


-- ---------------------------------------------------------------------
-- 7. Todo dia às 03h00 de Parauapebas (06h00 UTC)
-- ---------------------------------------------------------------------
select interno.agendar_rotina('gerar-cobrancas', '0 6 * * *', 'select interno.rodar_cobrancas()');
