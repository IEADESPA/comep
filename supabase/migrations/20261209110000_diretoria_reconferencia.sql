-- =====================================================================
-- A DIRETORIA DAS IGREJAS: AS CORREÇÕES DA RECONFERÊNCIA DE 09/12/2026 (depois da 20261208190000, que já está no
-- banco de teste e por isso não muda no lugar)
--
-- O teste testes/banco/diretoria_reconferencia.test.ts mostra cada uma (vermelho antes, verde depois):
--
--   M4. A eleição parcial (a ata da diretoria com recompoe_id, que só troca alguns cargos da ata principal) não conta
--       como "mandou a ata" na regularização da igreja. Antes, esperando a conferência, ela segurava o bloqueio do
--       perfil da igreja com a ata principal vencida; e, recusada depois do prazo, dava mais 7 dias. A eleição parcial
--       não tem validade própria (ela não renova a diretoria): só a ata da diretoria toda conta. Muda só o filtro
--       `d.recompoe_id is null` nas três consultas do documento da igreja, em interno.prazo_depois_das_recusas e
--       interno.situacao_igreja_com; o resto é o texto de 20261208090100_prazos_da_regularizacao.sql, letra por letra.
--   N1. O acesso de presidente da igreja só passa na eleição parcial do cargo de presidente DA IGREJA. O padrão do nome
--       (interno.cargo_de_presidente) pegava "Presidente da associação de jovens" e "Presidente da diretoria do
--       círculo de oração"; agora pega "Presidente", "Presidente da igreja" (e o nome da igreja depois), "Presidente
--       desta igreja", "Presidente geral", "Presidente da diretoria" (e "da diretoria executiva"), "Presidente da
--       associação" e "da instituição" (sem mais nada depois), com "Pastor", "Pr.", "Pastora", "Pra." ou "Diretor"
--       antes. E quem preside hoje só passa o acesso pela parcial do próprio cargo quando nenhum cargo da diretoria
--       tem o nome de presidente: quem preside e também é o presidente dos jovens não perde o acesso pela parcial dos
--       jovens. A tela usa o mesmo padrão (src/utilitarios/diretoria.ts, ehCargoDePresidente).
--   N2. O "^" do padrão (o "Vice-presidente" não é o presidente) tem agora o teste do banco.
--   N3. O hífen e o travessão contam como espaço: "Pastor-presidente" e "Diretor-presidente" são o presidente.
--   N4. O aviso "Eleição parcial conferida" diz quem deixou o acesso de presidente da igreja e para quem ele passou
--       (ou que a igreja fica sem ele até o eleito se associar ao COMEP).
--   N8. Recusado um de dois cargos acrescentados que vieram juntos, a página que veio com eles fica na ata: ela só
--       sai (guardada) quando todos os cargos dela foram recusados.
--
-- O resto de interno.efeitos_da_parcial e de interno.conferir_cargos_acrescentados é o texto da 20261208190000.
-- Nenhuma função public muda: o site de antes continua funcionando com o banco novo.
-- =====================================================================


-- A ordem da produção: o #140 (onda1/telas), a cobrança (onda1/cobranca-prazos, com a 20261208090100) e só depois esta.
-- Sem a 20261208090100, a situacao_igreja_com abaixo chamaria o que não existe: para aqui, com o motivo.
do $$
begin
  if to_regprocedure('interno.prazo_depois_das_recusas(uuid, text, date, integer)') is null then
    raise exception 'A migração 20261209110000 vem depois da 20261208090100 (os prazos da regularização, do ramo da cobrança).';
  end if;
end;
$$;


-- ---------------------------------------------------------------------
-- 1. M4: o último dia para mandar não conta a eleição parcial recusada
-- ---------------------------------------------------------------------
create or replace function interno.prazo_depois_das_recusas(p_igreja_id uuid, p_item text, p_fim date, p_dias integer)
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
      and d.recompoe_id is null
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
-- 2. M4: a situação da igreja num dia não conta a eleição parcial esperando a conferência
-- ---------------------------------------------------------------------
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
          and d.recompoe_id is null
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
          and d.recompoe_id is null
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

revoke all on function interno.situacao_igreja_com(uuid, date, public.config_igrejas) from public;


-- ---------------------------------------------------------------------
-- 3. N1, N2 e N3: o cargo de presidente da igreja pelo nome
-- ---------------------------------------------------------------------
-- "Presidente", "Presidente da igreja", "Pastor presidente", "Pr. presidente", "Pastor-presidente", "Diretor
-- Presidente", "Presidente da diretoria", "Presidente geral" (com ou sem acento e maiúsculas). Não é: "Vice-presidente",
-- "Presidente do conselho fiscal", "Ex-presidente", "Presidente da associação de jovens", "Presidente da diretoria de
-- missões". A tela usa a mesma regra (utilitarios/diretoria.ts, ehCargoDePresidente).
create or replace function interno.cargo_de_presidente(p_cargo text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    trim(regexp_replace(regexp_replace(lower(translate(p_cargo,
      'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇáàâãäéèêëíìîïóòôõöúùûüç',
      'AAAAAEEEEIIIIOOOOOUUUUCaaaaaeeeeiiiiooooouuuuc')), '[-\u2010-\u2015]', ' ', 'g'), '\s+', ' ', 'g'))
      ~ '^((pastora?|pra?\.?|diretora?) )?presidente( geral| (da|de|desta) igreja( .+)?| da diretoria( executiva)?| da (associacao|instituicao))?$',
    false);
$$;

revoke all on function interno.cargo_de_presidente(text) from public;


-- ---------------------------------------------------------------------
-- 4. N1 e N4: o que a eleição parcial conferida muda (o acesso só pelo cargo de presidente da igreja; o aviso diz
--    quem deixou o acesso e para quem ele passou)
-- ---------------------------------------------------------------------
create or replace function interno.efeitos_da_parcial(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc public.igreja_documentos;
  v_principal public.igreja_documentos;
  v_igreja public.igrejas;
  v_eleito public.igreja_diretoria;
  v_saiu public.igreja_diretoria;
  v_atual uuid;
  v_nome_atual text;
  v_acesso text := '';
  v_quem uuid[];
  v_cargos text;
begin
  select * into v_doc from public.igreja_documentos where id = p_id;
  if not found or v_doc.recompoe_id is null or v_doc.situacao <> 'conferido' then
    return;
  end if;
  select * into v_principal from public.igreja_documentos where id = v_doc.recompoe_id for update;
  if v_principal.situacao <> 'conferido' or v_principal.arquivado_em is not null or v_principal.valido_ate < current_date then
    raise exception 'A diretoria que esta eleição parcial recompõe já não vale (a ata dela terminou ou saiu). Recuse e peça a ata nova da diretoria toda.' using errcode = 'P0001';
  end if;
  select * into v_igreja from public.igrejas where id = v_doc.igreja_id;
  v_quem := interno.pastores_da_igreja(v_doc.igreja_id) || array_remove(array[v_doc.enviado_por], null);

  for v_eleito in
    select * from public.igreja_diretoria where documento_id = p_id and arquivado_em is null order by ordem
  loop
    if v_eleito.substitui_id is null then
      continue;
    end if;
    -- quem sai deixa o cargo na véspera da posse do eleito
    update public.igreja_diretoria set encerrado_em = v_eleito.inicio - 1
    where id = v_eleito.substitui_id and encerrado_em is null
    returning * into v_saiu;
    if not found then
      raise exception 'O cargo de % já foi substituído por outra eleição parcial. Recuse esta ata.', v_eleito.cargo using errcode = 'P0001';
    end if;

    -- o cargo de presidente da igreja: o acesso passa para o eleito. É o cargo com o nome de presidente da igreja
    -- (interno.cargo_de_presidente) ou, se nenhum cargo da diretoria tem esse nome, o cargo de quem preside hoje. O
    -- presidente dos jovens não é o da igreja, nem quando é a mesma pessoa (N1 da reconferência de 09/12/2026).
    select v.pessoa_id into v_atual from public.vinculos_igreja v
    where v.igreja_id = v_doc.igreja_id and v.pastor_presidente and v.fim is null and v.arquivado_em is null
    limit 1;
    if interno.cargo_de_presidente(v_saiu.cargo)
       or (v_saiu.pessoa_id is not null and v_saiu.pessoa_id = v_atual
           and not exists (select 1 from interno.diretoria_que_vale(v_doc.igreja_id) w
                           where w.id <> v_saiu.id and interno.cargo_de_presidente(w.cargo))) then
      if v_eleito.inicio > current_date then
        raise exception 'A posse do novo presidente da igreja é em %: confira esta ata a partir desse dia, quando o acesso passa para ele.',
          to_char(v_eleito.inicio, 'DD/MM/YYYY') using errcode = 'P0001';
      end if;
      -- o aviso diz quem deixou o acesso e para quem ele passou (N4 da reconferência de 09/12/2026)
      select coalesce(p.nome, 'Quem presidia') into v_nome_atual from public.pessoas p where p.id = v_atual;
      if v_eleito.pessoa_id is not null and interno.associado_ativo(v_eleito.pessoa_id) then
        if v_atual is distinct from v_eleito.pessoa_id then
          update public.vinculos_igreja set pastor_presidente = false
          where igreja_id = v_doc.igreja_id and pastor_presidente and fim is null and arquivado_em is null;
          perform interno.tornar_pastor_presidente(v_eleito.pessoa_id, v_doc.igreja_id);
          v_acesso := v_acesso || ' O acesso de presidente da igreja passou '
            || case when v_atual is null then '' else 'de ' || v_nome_atual || ' ' end || 'para ' || v_eleito.nome || '.';
        end if;
      elsif v_atual is not null then
        -- o eleito ainda não é associado: quem presidia perde o acesso, e a igreja fica sem ele até o eleito se associar
        update public.vinculos_igreja set pastor_presidente = false
        where igreja_id = v_doc.igreja_id and pessoa_id = v_atual and pastor_presidente and fim is null and arquivado_em is null;
        v_acesso := v_acesso || ' ' || v_nome_atual || ' deixou o acesso de presidente da igreja, e a igreja fica sem esse acesso até '
          || v_eleito.nome || ' se associar ao COMEP.';
      end if;
    end if;
  end loop;

  perform interno.recalcular_validade_da_ata(v_principal.id);
  select valido_ate into v_principal.valido_ate from public.igreja_documentos where id = v_principal.id;

  select string_agg(g.cargo || ': ' || g.nome, '; ' order by g.ordem) into v_cargos
  from public.igreja_diretoria g where g.documento_id = p_id and g.arquivado_em is null;
  v_quem := v_quem || interno.pastores_da_igreja(v_doc.igreja_id);
  perform interno.notificar(
    v_quem, 'documentos', 'Eleição parcial conferida',
    v_igreja.nome || ': a eleição parcial com posse em ' || to_char(v_doc.valido_de, 'DD/MM/YYYY') || ' foi conferida ('
      || coalesce(v_cargos, '') || ').' || v_acesso || ' A diretoria vale até ' || to_char(v_principal.valido_ate, 'DD/MM/YYYY') || '.',
    '/minha-igreja/diretoria', 'igreja-dir:' || p_id || ':conferida', false, now());
end;
$$;

revoke all on function interno.efeitos_da_parcial(uuid) from public;


-- ---------------------------------------------------------------------
-- 5. N8: a página que veio com os cargos acrescentados só sai quando todos eles foram recusados
-- ---------------------------------------------------------------------
create or replace function interno.conferir_cargos_acrescentados(p_documento_id uuid, p_cargos uuid[], p_aceito boolean, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := (select interno.minha_pessoa_id());
  v_ata public.igreja_documentos;
  v_igreja public.igrejas;
  v_quem uuid[];
  v_cargos text;
  v_instantes timestamptz[];
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência conferem os cargos acrescentados.' using errcode = '42501';
  end if;
  select * into v_ata from public.igreja_documentos where id = p_documento_id and arquivado_em is null for update;
  if not found then
    raise exception 'Ata não encontrada.' using errcode = 'P0001';
  end if;
  if coalesce(cardinality(p_cargos), 0) = 0 then
    raise exception 'Não há cargo acrescentado esperando a conferência nesta ata.' using errcode = 'P0001';
  end if;
  if exists (select 1 from unnest(p_cargos) c (id)
             where not exists (select 1 from public.igreja_diretoria g
                               where g.id = c.id and g.documento_id = v_ata.id and g.conferencia = 'pendente'
                                 and g.arquivado_em is null)) then
    raise exception 'Um dos cargos desta página já foi conferido ou saiu da ata. Abra a página de novo.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.igreja_diretoria g
             where g.id = any (p_cargos) and g.acrescentado_por = v_eu) then
    raise exception 'Ninguém confere o cargo que ele mesmo acrescentou pela Minha igreja. Lançado pela ficha da igreja, no módulo Igrejas, ele já entra conferido.' using errcode = '42501';
  end if;
  select string_agg(g.cargo || ': ' || g.nome, '; ' order by g.ordem),
         array_agg(distinct g.acrescentado_por) filter (where g.acrescentado_por is not null),
         array_agg(distinct g.acrescentado_em)
    into v_cargos, v_quem, v_instantes
  from public.igreja_diretoria g
  where g.id = any (p_cargos);
  if p_aceito is null then
    raise exception 'Diga se os cargos foram aceitos.' using errcode = 'P0001';
  end if;
  if not p_aceito and length(trim(coalesce(p_motivo, ''))) < 3 then
    raise exception 'Para recusar, diga o motivo (ex.: o cargo não está nesta ata).' using errcode = 'P0001';
  end if;
  if p_aceito and (v_ata.situacao <> 'conferido' or v_ata.valido_ate < current_date) then
    raise exception 'Esta ata já não vale: recuse os cargos e peça a ata nova da diretoria.' using errcode = 'P0001';
  end if;

  update public.igreja_diretoria
  set conferencia = case when p_aceito then 'conferido' else 'recusado' end,
      motivo_recusa = case when p_aceito then null else left(trim(p_motivo), 500) end,
      conferido_por = v_eu, conferido_em = now()
  where id = any (p_cargos) and documento_id = v_ata.id and conferencia = 'pendente' and arquivado_em is null;

  select * into v_igreja from public.igrejas where id = v_ata.igreja_id;
  v_quem := interno.pastores_da_igreja(v_ata.igreja_id) || coalesce(v_quem, '{}');
  if p_aceito then
    perform interno.recalcular_validade_da_ata(v_ata.id);
    perform interno.notificar(
      v_quem, 'documentos', 'Cargos da diretoria conferidos',
      v_igreja.nome || ': entraram na diretoria em vigor, com o mandato da ata de ' || to_char(v_ata.valido_de, 'DD/MM/YYYY')
        || ': ' || v_cargos || '.',
      '/minha-igreja/diretoria', 'igreja-dir:' || v_ata.id || ':' || to_char(now(), 'YYYYMMDDHH24MISSUS') || ':aceitos', false, now());
  else
    -- a página que veio junto com os cargos recusados sai da ata (fica guardada, arquivada) quando todos os cargos que
    -- vieram com ela foram recusados: o outro cargo da mesma página ainda pode valer (N8 da reconferência de 09/12/2026)
    update public.igreja_documento_partes x set arquivado_em = now()
    where x.documento_id = v_ata.id and x.arquivado_em is null and x.acrescentada_em = any (v_instantes)
      and not exists (select 1 from public.igreja_diretoria g
                      where g.documento_id = v_ata.id and g.acrescentado_em = x.acrescentada_em and g.arquivado_em is null
                        and g.conferencia is distinct from 'recusado');
    perform interno.notificar(
      v_quem, 'documentos', 'Cargos da diretoria voltaram da conferência',
      v_igreja.nome || ': ' || left(trim(p_motivo), 500) || '. A ata e os outros cargos não mudam: corrija na Diretoria da Minha igreja.',
      '/minha-igreja/diretoria', 'igreja-dir:' || v_ata.id || ':' || to_char(now(), 'YYYYMMDDHH24MISSUS') || ':recusados', false, now());
  end if;
end;
$$;

revoke all on function interno.conferir_cargos_acrescentados(uuid, uuid[], boolean, text) from public;
grant execute on function interno.conferir_cargos_acrescentados(uuid, uuid[], boolean, text) to authenticated;
