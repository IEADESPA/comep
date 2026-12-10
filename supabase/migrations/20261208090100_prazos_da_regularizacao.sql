-- =====================================================================
-- ONDA 1, ENTREGA 2 — OS PRAZOS DA REGULARIZAÇÃO NA VIRADA DO ANO (plano aprovado pelo presidente em 07/12/2026)
--
-- O teste testes/banco/regularizacao_virada.test.ts passa pelos dias de verdade (31/12/2026 → 01/01/2027 → 31/01 →
-- 01/02) e acha o que o portão das regras deixou "para antes de 02/01/2027" (docs/revisoes/fase-5.5.md, 27/11/2026):
--
--   1. O documento mandado dentro do prazo e ainda na conferência não suspende a igreja. Valia só para o alvará na
--      tolerância de janeiro; agora vale também para o documento que faltou na ativação (os 30 dias dela). Antes, a
--      igreja que mandou tudo no 20º dia ficava suspensa no 31º se a secretaria ainda não tivesse conferido.
--   2. A recusa depois do prazo dá os 7 dias com a igreja REGULAR, contados da recusa (a tela aprovada
--      minha-igreja-prazos: mandado em 04/01, prazo 06/01, recusado em 08/01 → "mande de novo até 15/01; a igreja não
--      fica suspensa até lá; suspensa em 16/01"). Antes, a igreja ficava suspensa desde o 31º dia.
--   3. Os 7 dias são recusa + 7 (o último dia para mandar), também com a igreja já suspensa (o bloqueio do perfil).
--      O banco dava recusa + 6. Mandado de novo nesses dias e recusado depois deles, contam de novo os 7 dias.
--   4. Os avisos do dia ganham o dia como parâmetro (interno.gerar_avisos_do_dia_em), para o teste simular a virada;
--      interno.gerar_avisos_do_dia continua a mesma para quem a chama (o sino, o envio ao celular).
--   5. Em 31/01/2027 a presidência é lembrada, no sino, de rever a lista dos perfis de acesso dados à mão
--      (20261127160000_perfis_dados_a_mao.sql: "a presidência revê a lista em 31/01/2027"; a tela Perfis de acesso
--      mostra a mesma data). Nada mais lembrava.
--
-- O que venceu (a ata, o alvará fora da tolerância) continua suspendendo no dia seguinte ao vencimento, como a regra
-- decidida separa. O resto de situacao_igreja_com é o de 20261126150200_regra1_pendencia_da_ativacao.sql, e o de
-- gerar_avisos_do_dia é o de 20261204220000_termo_presidente_da_igreja.sql.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. O último dia para mandar, contando as recusas depois do prazo
-- ---------------------------------------------------------------------
-- O documento do item mandado até p_fim e recusado depois dele dá mais p_dias dias, contados da recusa. Mandado de
-- novo nesses dias e recusado depois deles, conta de novo (a demora da conferência não pesa contra a igreja).
create function interno.prazo_depois_das_recusas(p_igreja_id uuid, p_item text, p_fim date, p_dias integer)
returns date
language plpgsql
stable
set search_path = ''
as $$
declare
  v_fim date := p_fim;
  v_recusa date;
begin
  loop
    select max(d.conferido_em::date) into v_recusa
    from public.igreja_documentos d
    where d.igreja_id = p_igreja_id and d.situacao = 'recusado' and d.arquivado_em is null
      and (d.tipo::text = p_item
           or (p_item = 'natureza_juridica' and (d.tipo = 'cartao_cnpj' or (d.tipo = 'ata_diretoria' and d.muda_natureza))))
      and d.criado_em::date <= v_fim
      and d.conferido_em::date > v_fim;
    -- cada volta anda pelo menos um dia (a recusa é depois do fim): termina
    exit when v_recusa is null;
    v_fim := v_recusa + p_dias;
  end loop;
  return v_fim;
end;
$$;

revoke all on function interno.prazo_depois_das_recusas(uuid, text, date, integer) from public;


-- ---------------------------------------------------------------------
-- 2. A situação da igreja num dia
-- ---------------------------------------------------------------------
-- Devolve:
--   situacao: regular | suspensa | sem_registro | em_analise
--   vencidos: o que suspendeu (estatuto, cartao_cnpj, natureza_juridica, ata_diretoria, alvara); nunca_vieram: o que
--   nunca veio, suspenso ou ainda no prazo; pendencias: o que falta e ainda está no prazo, sem suspender (pendencias_ate;
--   null quando o novo chegou no prazo e espera a conferência); suspensa_desde; prazo_ate (o último dia para mandar,
--   contando os dias depois da recusa fora do prazo); perfil_bloqueado; alvara_ate e mandato_ate (já contando o
--   documento antecipado); natureza_prazo (associação privada); proximo_vencimento; ativada_em; e, na igreja sem
--   registro, readequacao_ate.
create or replace function interno.situacao_igreja_com(p_igreja_id uuid, p_dia date, p_cfg public.config_igrejas)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_igreja public.igrejas;
  v_ativada date;
  v_item text;
  v_cob date;
  v_desde date;
  v_tolerancia date;
  v_janela date;
  v_suspensa date;
  v_vencidos text[] := '{}';
  v_nunca text[] := '{}';
  v_pendencias text[] := '{}';
  v_pendencias_ate date;
  v_sem_envio text[] := '{}';
  v_proximo date;
  v_alvara date;
  v_mandato date;
  v_natureza_prazo date;
  v_prazo date;
  v_prazo_item date;
  v_prazo_efetivo date;
  v_bloqueado boolean := false;
begin
  select * into v_igreja from public.igrejas where id = p_igreja_id;
  if not found then
    return null;
  end if;
  -- nada conta antes da ativação (no dado antigo sem ela, o dia do cadastro)
  v_ativada := coalesce(v_igreja.ativada_em, v_igreja.criado_em::date);
  if v_igreja.cadastro = 'sem_registro' then
    return jsonb_build_object('situacao', 'sem_registro', 'perfil_bloqueado', true,
                              'vencidos', '[]'::jsonb, 'pendencias', '[]'::jsonb,
                              'ativada_em', v_ativada, 'readequacao_ate', v_ativada + p_cfg.dias_readequacao);
  end if;
  if v_igreja.cadastro <> 'completo' then
    return jsonb_build_object('situacao', v_igreja.cadastro, 'perfil_bloqueado', true,
                              'vencidos', '[]'::jsonb, 'pendencias', '[]'::jsonb);
  end if;
  if v_igreja.natureza_juridica = 'associacao_privada' then
    v_natureza_prazo := greatest(coalesce(v_igreja.natureza_desde, v_ativada), v_ativada) + p_cfg.dias_natureza;
  end if;

  foreach v_item in array array['estatuto', 'cartao_cnpj', 'natureza_juridica', 'ata_diretoria', 'alvara'] loop
    if v_item = 'natureza_juridica' then
      v_cob := case v_igreja.natureza_juridica
                 when 'organizacao_religiosa' then 'infinity'::date
                 when 'associacao_privada' then v_natureza_prazo
               end;
    else
      v_cob := interno.cobertura_documento(p_igreja_id, v_item::public.tipo_documento_igreja, p_dia);
    end if;
    if v_cob is not null and v_cob >= p_dia then
      if v_cob < 'infinity'::date then
        v_proximo := least(v_proximo, v_cob);
        if v_item = 'alvara' then
          v_alvara := v_cob;
        elsif v_item = 'ata_diretoria' then
          v_mandato := v_cob;
        end if;
      end if;
      continue;
    end if;

    -- venceu (ou nunca veio): o primeiro dia sem o documento, nunca antes da ativação. v_janela é o último dia do
    -- prazo para mandar sem suspender, quando há um (o que nunca veio e o alvará na tolerância de janeiro).
    v_tolerancia := null;
    v_janela := null;
    if v_cob is null then
      -- nunca veio: os dias para mandar contam da ativação, sem suspender (a regra 1, confirmada em 27/11/2026)
      v_desde := v_ativada + p_cfg.dias_para_mandar;
      v_janela := v_desde - 1;
    else
      v_desde := v_cob + 1;
      -- o alvará que vence em 31/12: a tolerância de janeiro
      if v_item = 'alvara' and to_char(v_cob, 'MM-DD') = '12-31' and p_cfg.dias_tolerancia_alvara > 0 then
        v_tolerancia := v_cob + p_cfg.dias_tolerancia_alvara;
        v_desde := v_tolerancia + 1;
        v_janela := v_tolerancia;
      end if;
    end if;
    v_desde := greatest(v_desde, v_ativada);

    if v_cob is null then
      v_nunca := v_nunca || v_item;
    end if;

    if v_janela is not null and v_desde <= p_dia then
      -- mandado no prazo e recusado depois dele: os dias depois da recusa, com a igreja regular (I-2)
      v_janela := interno.prazo_depois_das_recusas(p_igreja_id, v_item, v_janela, p_cfg.dias_apos_recusa);
      v_desde := greatest(v_desde, v_janela + 1);
      -- mandado no prazo e esperando a conferência: não suspende (I-2)
      if v_desde <= p_dia and exists (
        select 1 from public.igreja_documentos d
        where d.igreja_id = p_igreja_id and d.situacao = 'pendente' and d.arquivado_em is null
          and (d.tipo::text = v_item
               or (v_item = 'natureza_juridica' and (d.tipo = 'cartao_cnpj' or (d.tipo = 'ata_diretoria' and d.muda_natureza))))
          and d.criado_em::date <= v_janela
      ) then
        v_pendencias := v_pendencias || v_item;
        continue;
      end if;
    end if;

    if v_desde > p_dia then
      -- ainda no prazo: falta, sem suspender
      v_pendencias := v_pendencias || v_item;
      v_pendencias_ate := least(v_pendencias_ate, v_desde - 1);
      v_proximo := least(v_proximo, v_desde - 1);
    else
      v_suspensa := least(v_suspensa, v_desde);
      v_vencidos := v_vencidos || v_item;
      -- mandou o documento novo (esperando a conferência)? então o perfil não é bloqueado
      if not exists (
        select 1 from public.igreja_documentos d
        where d.igreja_id = p_igreja_id and d.situacao = 'pendente' and d.arquivado_em is null
          and (d.tipo::text = v_item
               or (v_item = 'natureza_juridica' and (d.tipo = 'cartao_cnpj' or (d.tipo = 'ata_diretoria' and d.muda_natureza))))
      ) then
        v_sem_envio := v_sem_envio || v_item;
      end if;
    end if;
  end loop;

  if v_suspensa is not null then
    v_prazo := v_suspensa + p_cfg.dias_para_mandar - 1;
    -- cada item sem o documento novo: o prazo da igreja, ou, se o pastor mandou dentro dele e a secretaria só recusou
    -- depois, os dias depois da recusa (recusa + 7: o último dia para mandar de novo)
    foreach v_item in array v_sem_envio loop
      v_prazo_item := interno.prazo_depois_das_recusas(p_igreja_id, v_item, v_prazo, p_cfg.dias_apos_recusa);
      v_prazo_efetivo := least(v_prazo_efetivo, v_prazo_item);
      if p_dia > v_prazo_item then
        v_bloqueado := true;
      end if;
    end loop;
  end if;

  return jsonb_build_object(
    'situacao', case when v_suspensa is null then 'regular' else 'suspensa' end,
    'vencidos', to_jsonb(v_vencidos),
    'nunca_vieram', to_jsonb(v_nunca),
    'pendencias', to_jsonb(v_pendencias),
    'pendencias_ate', v_pendencias_ate,
    'suspensa_desde', v_suspensa,
    'prazo_ate', coalesce(v_prazo_efetivo, v_prazo),
    'perfil_bloqueado', v_bloqueado,
    'alvara_ate', v_alvara,
    'mandato_ate', v_mandato,
    'natureza_prazo', v_natureza_prazo,
    'proximo_vencimento', v_proximo,
    'ativada_em', v_ativada
  );
end;
$$;

-- Só as outras funções do banco chamam esta (como dono)
revoke all on function interno.situacao_igreja_com(uuid, date, public.config_igrejas) from public;


-- ---------------------------------------------------------------------
-- 3. Os avisos do dia, num dia dado
-- ---------------------------------------------------------------------
-- O corpo é o de interno.gerar_avisos_do_dia (20261204220000), com o dia como parâmetro, mais o lembrete da revisão
-- dos perfis dados à mão (item 5 do cabeçalho).
create function interno.gerar_avisos_do_dia_em(p_hoje date, p_forcar boolean default false)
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

  -- 31/01/2027: a presidência revê os perfis dados à mão (uma vez; se a rotina não rodar no dia, até o fim de fevereiro)
  if v_hoje between c_revisao_perfis and c_revisao_perfis + 28 then
    v_criadas := v_criadas + interno.notificar(
      interno.pessoas_com_perfil(array['presidencia']::public.perfil_acesso[]), 'recado',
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

revoke all on function interno.gerar_avisos_do_dia_em(date, boolean) from public;

-- A de sempre: os avisos de hoje (o sino e o envio ao celular a chamam)
create or replace function interno.gerar_avisos_do_dia(p_forcar boolean default false)
returns integer
language sql
security definer
set search_path = ''
as $$
  select interno.gerar_avisos_do_dia_em(current_date, p_forcar);
$$;

revoke all on function interno.gerar_avisos_do_dia(boolean) from public;
