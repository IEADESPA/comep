-- =====================================================================
-- OS AVISOS DA DIRETORIA PELO MANDATO (issue #193)
--
-- Os avisos automáticos à diretoria chegam também a quem tem o cargo só pelo mandato (a diretoria empossada, sem o perfil
-- dado à mão em Perfis de acesso), e não a quem já saiu do COMEP. Quem é cada perfil hoje vem de
-- interno.pessoas_com_perfil_ou_cargo (20261217140000_dados_pagamento.sql), a mesma regra do acesso (interno.tenho_perfil):
--   * "Cobranças novas geradas" e "A rotina das cobranças falhou": a tesouraria; sem ninguém nela, a presidência
--     (interno.quem_cuida_das_cobrancas, que a rotina das cobranças chama);
--   * "Rever os perfis de acesso", em 31/01/2027: a presidência do dia do aviso (interno.gerar_avisos_do_dia_em; o resto
--     do corpo é o de 20261208090100_prazos_da_regularizacao.sql, sem mudança);
--   * "A rotina que apaga os documentos falhou": o administrador técnico e a secretaria (interno.rotina_de_apagar_falhou).
--
-- Pela regra do acesso (interno.perfis_do_cargo), o cargo inteiro de cada perfil recebe: a tesouraria é o 1º e o 2º
-- tesoureiro e o secretário executivo; a secretaria, o 1º e o 2º secretário e o secretário executivo; a presidência, o
-- presidente e o vice-presidente.
--
-- Os avisos do dia recebem o dia (o teste simula outro): a regra de quem tem o perfil passa a morar numa função que recebe
-- o dia, interno.pessoas_com_perfil_ou_cargo_em, e a de hoje (a da #182, interno.pessoas_com_perfil_ou_cargo) só a chama
-- com o dia de hoje. Uma regra só, com o mesmo resultado; a assinatura, as permissões e o comentário da de hoje ficam.
--
-- O administrador técnico continua pelo perfil dado à mão (interno.pessoas_com_perfil): ele não é cargo da diretoria.
-- Nenhuma tabela nem dado muda; só quem recebe esses avisos daqui em diante. O site de antes funciona com o banco novo.
-- O teste: testes/banco/avisos_pelo_mandato.test.ts (também impede aviso novo à diretoria só pelo perfil dado à mão).
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. Quem tem um perfil num dia dado: a regra que era de interno.pessoas_com_perfil_ou_cargo, com o mandato vigente em p_dia
-- ---------------------------------------------------------------------
-- O perfil dado à mão, a saída do COMEP e a situação de associado são as de agora (elas não guardam o dia); só o mandato
-- muda com o dia.
create function interno.pessoas_com_perfil_ou_cargo_em(p_perfis public.perfil_acesso[], p_dia date)
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct x.pessoa_id), '{}')
  from (
    select pa.pessoa_id
    from public.perfis_acesso pa
    join public.pessoas p on p.id = pa.pessoa_id and p.arquivado_em is null
    where pa.arquivado_em is null and pa.perfil = any (p_perfis) and not interno.saiu_do_comep(pa.pessoa_id)
    union all
    select m.pessoa_id
    from public.mandatos m
    join public.pessoas p on p.id = m.pessoa_id and p.arquivado_em is null
    join public.associados a on a.pessoa_id = m.pessoa_id and a.arquivado_em is null and a.situacao = 'ativo'
    where m.arquivado_em is null and p_dia between m.inicio and interno.fim_efetivo(m)
      and interno.perfis_do_cargo(m.cargo) && p_perfis
  ) x;
$$;
comment on function interno.pessoas_com_perfil_ou_cargo_em(public.perfil_acesso[], date) is
  'As pessoas com um dos perfis num dia dado: o perfil dado à mão ou o cargo do mandato vigente em p_dia, sem quem saiu do '
  'COMEP. A regra é só esta: interno.pessoas_com_perfil_ou_cargo a chama com o dia de hoje.';
revoke all on function interno.pessoas_com_perfil_ou_cargo_em(public.perfil_acesso[], date) from public, anon, authenticated;

-- A de hoje só chama a do dia (o create or replace guarda as permissões e o comentário dela)
create or replace function interno.pessoas_com_perfil_ou_cargo(p_perfis public.perfil_acesso[])
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select interno.pessoas_com_perfil_ou_cargo_em(p_perfis, current_date);
$$;


-- ---------------------------------------------------------------------
-- 2. Quem recebe os avisos das cobranças: a tesouraria de hoje; sem ninguém nela, a presidência
-- ---------------------------------------------------------------------
create or replace function interno.quem_cuida_das_cobrancas()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select case when cardinality(t.pessoas) > 0 then t.pessoas
              else interno.pessoas_com_perfil_ou_cargo(array['presidencia']::public.perfil_acesso[]) end
  from (select interno.pessoas_com_perfil_ou_cargo(array['tesouraria']::public.perfil_acesso[]) as pessoas) t;
$$;
comment on function interno.quem_cuida_das_cobrancas() is
  'Quem recebe os avisos das cobranças: a tesouraria de hoje (o perfil dado à mão ou o cargo do mandato); sem ninguém nela, '
  'a presidência. Sem quem saiu do COMEP.';


-- ---------------------------------------------------------------------
-- 3. Os avisos do dia: "Rever os perfis de acesso" vai à presidência do dia do aviso, também à do mandato
-- ---------------------------------------------------------------------
create or replace function interno.gerar_avisos_do_dia_em(p_hoje date, p_forcar boolean default false)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- o dia em que a presidência revê os perfis dados à mão (o mesmo de src/utilitarios/perfisAMao.ts)
  c_revisao_perfis constant date := date '2027-01-31';
  v_hoje date := p_hoje;
  v_criadas integer := 0;
  v_igreja record;
  v_s jsonb;
  v_ate date;
  v_item text;
  v_dias integer;
  v_marco integer;
  v_nome_item text;
  v_doc text;
  v_vencidos text;
  v_falta boolean;
  v_quando text;
  v_titulo text;
  v_texto text;
begin
  if v_hoje is null then
    raise exception 'Falta o dia dos avisos.' using errcode = '22004';
  end if;
  -- dois ao mesmo tempo não geram em dobro
  perform pg_advisory_xact_lock(hashtext('comep: avisos do dia'));
  if not p_forcar and exists (select 1 from public.config_notificacoes where id and ultimo_dia_gerado = v_hoje) then
    return 0;
  end if;

  for v_igreja in
    select g.id, g.nome from public.igrejas g where g.arquivado_em is null and g.cadastro = 'completo'
  loop
    if cardinality(interno.pastores_da_igreja(v_igreja.id)) = 0 then
      continue;
    end if;
    v_s := interno.situacao_igreja(v_igreja.id, v_hoje);
    if v_s ->> 'situacao' = 'suspensa' and not coalesce((v_s ->> 'perfil_bloqueado')::boolean, false) then
      select string_agg(case x
               when 'estatuto' then 'o estatuto'
               when 'cartao_cnpj' then 'o Cartão CNPJ'
               when 'natureza_juridica' then 'a natureza jurídica'
               when 'ata_diretoria' then 'a ata da diretoria'
               else 'o alvará' end, ', ')
        into v_vencidos
      from jsonb_array_elements_text(v_s -> 'vencidos') x;
      v_criadas := v_criadas + interno.notificar(
        interno.pastores_da_igreja(v_igreja.id), 'documentos', 'A igreja está suspensa',
        v_igreja.nome || ': mande ' || coalesce(v_vencidos, 'o documento vencido') || ' até '
          || to_char((v_s ->> 'prazo_ate')::date, 'DD/MM/YYYY') || '. Depois, o perfil de presidente da igreja é bloqueado.',
        '/minha-igreja', 'igreja-suspensa:' || v_igreja.id || ':' || (v_s ->> 'suspensa_desde'), true,
        ((v_s ->> 'suspensa_desde')::date + time '08:00') at time zone 'America/Belem');
    elsif v_s ->> 'situacao' = 'regular' and v_s ->> 'proximo_vencimento' is not null then
      v_ate := (v_s ->> 'proximo_vencimento')::date;
      v_dias := v_ate - v_hoje;
      if v_dias > 60 then
        continue;
      end if;
      v_marco := case when v_dias <= 30 then 30 else 60 end;
      v_falta := false;
      v_item := case
        when v_s ->> 'alvara_ate' = v_s ->> 'proximo_vencimento' then 'alvara'
        when v_s ->> 'mandato_ate' = v_s ->> 'proximo_vencimento' then 'ata_diretoria'
        when v_s ->> 'natureza_prazo' = v_s ->> 'proximo_vencimento' then 'natureza_juridica'
      end;
      if v_item is null then
        v_item := v_s -> 'pendencias' ->> 0;
        v_falta := true;
      end if;
      if v_item is null then
        continue;
      end if;
      v_nome_item := case v_item
        when 'estatuto' then 'Estatuto'
        when 'cartao_cnpj' then 'Cartão CNPJ'
        when 'natureza_juridica' then 'Natureza jurídica'
        when 'ata_diretoria' then 'Ata da diretoria'
        else 'Alvará' end;
      v_doc := case v_item when 'natureza_juridica' then 'cartao_cnpj' else v_item end;
      v_quando := case v_dias when 0 then 'hoje' when 1 then 'amanhã' else 'em ' || v_dias || ' dias' end;
      if v_falta then
        v_titulo := v_nome_item || ': o prazo acaba ' || v_quando;
        v_texto := v_igreja.nome || ': mande ' || lower(left(v_nome_item, 1)) || substr(v_nome_item, 2) || ' até '
          || to_char(v_ate, 'DD/MM/YYYY') || '. Depois, a igreja fica suspensa.';
      elsif v_item = 'natureza_juridica' then
        v_titulo := 'Associação privada: o prazo acaba ' || v_quando;
        v_texto := v_igreja.nome || ': até ' || to_char(v_ate, 'DD/MM/YYYY')
          || ', mude para organização religiosa e mande o Cartão CNPJ novo. Depois, a igreja fica suspensa.';
      else
        v_titulo := v_nome_item || ' vence ' || v_quando;
        v_texto := v_igreja.nome || ': vale até ' || to_char(v_ate, 'DD/MM/YYYY')
          || '. Mande o novo antes de vencer: ele entra sozinho no dia certo, e a igreja não fica suspensa.';
      end if;
      v_criadas := v_criadas + interno.notificar(
        interno.pastores_da_igreja(v_igreja.id), 'documentos', v_titulo, v_texto,
        '/minha-igreja/documentos/' || v_doc || '/atualizar',
        'igreja-vence:' || v_igreja.id || ':' || v_item || ':' || v_ate || ':' || v_marco, false,
        ((v_ate - v_marco) + time '08:00') at time zone 'America/Belem');
    end if;
  end loop;

  -- 31/01/2027: a presidência do dia (dada à mão ou pelo mandato) revê os perfis dados à mão (uma vez; se a rotina não
  -- rodar no dia, até o fim de fevereiro)
  if v_hoje between c_revisao_perfis and c_revisao_perfis + 28 then
    v_criadas := v_criadas + interno.notificar(
      interno.pessoas_com_perfil_ou_cargo_em(array['presidencia']::public.perfil_acesso[], v_hoje), 'recado',
      'Rever os perfis de acesso',
      'Hoje é o dia de rever a lista dos perfis de acesso dados à mão: confira se cada pessoa ainda precisa do perfil '
        || 'e tire, com o motivo, o que não precisa mais.',
      '/acessos', 'revisar-perfis:' || c_revisao_perfis, false,
      (c_revisao_perfis + time '08:00') at time zone 'America/Belem');
  end if;

  update public.config_notificacoes set ultimo_dia_gerado = v_hoje where id;
  return v_criadas;
end;
$$;


-- ---------------------------------------------------------------------
-- 4. A rotina que apaga os documentos falhou: o administrador técnico e a secretaria de hoje, também a do mandato
-- ---------------------------------------------------------------------
create or replace function interno.rotina_de_apagar_falhou(p_nao_apagados integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quantos integer := greatest(coalesce(p_nao_apagados, 0), 0);
begin
  return interno.notificar(
    interno.pessoas_com_perfil(array['admin_tecnico']::public.perfil_acesso[])
      || interno.pessoas_com_perfil_ou_cargo(array['secretaria']::public.perfil_acesso[]),
    'recado',
    'A rotina que apaga os documentos falhou',
    case when v_quantos = 0 then 'A rotina que apaga os documentos das correções não terminou hoje.'
         when v_quantos = 1 then 'A rotina que apaga os documentos das correções não conseguiu apagar 1 arquivo hoje.'
         else 'A rotina que apaga os documentos das correções não conseguiu apagar ' || v_quantos || ' arquivos hoje.' end
      || ' Ninguém abre o documento depois do dia de apagar, mas o arquivo continua guardado: o administrador técnico'
      || ' confere a função apagar-anexos.',
    null,
    'apagar-anexos-falhou:' || to_char(now() at time zone 'America/Belem', 'YYYY-MM-DD')
  );
end;
$$;


-- ---------------------------------------------------------------------
-- 5. Para que serve a lista só do perfil dado à mão
-- ---------------------------------------------------------------------
comment on function interno.pessoas_com_perfil(public.perfil_acesso[]) is
  'Só o perfil dado à mão: não vê o cargo do mandato nem tira quem saiu do COMEP. Nos avisos, serve só para o administrador '
  'técnico, que não é cargo; aviso à diretoria usa interno.pessoas_com_perfil_ou_cargo.';
