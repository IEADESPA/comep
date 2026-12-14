-- =====================================================================
-- A DIRETORIA DAS IGREJAS: OS MENORES DA RECONFERÊNCIA 2 (issue #147; depois da 20261209110000, que já está na
-- produção e por isso não muda no lugar)
--
-- O teste testes/banco/diretoria_reconferencia.test.ts mostra cada um (vermelho antes, verde depois):
--
--   N10. O banco e a tela tratam o nome do cargo do mesmo jeito: a letra acentuada decomposta (a letra e o acento
--        separados) e o espaço que não quebra (U+00A0, do texto colado do Word ou do PDF) e os outros espaços largos ou
--        estreitos. Os dois lados usam a forma NFD sem os acentos e a mesma lista de espaços (a do \s do JavaScript),
--        escrita por extenso, para não depender do idioma do servidor.
--   N13. "Presidenta" e "Pastora presidenta" também são o cargo de presidente da igreja.
--   N11, N12 e N14. O acesso de presidente da igreja na eleição parcial é decidido numa função só,
--        interno.acesso_na_parcial, que a conferência (interno.efeitos_da_parcial) e a página de conferir usam. Ela
--        olha a diretoria que fica (sem as linhas da parcial e sem quem ela substitui):
--          - o cargo que sai tem o nome de presidente: o acesso passa ao eleito (ou quem preside o deixa, se o eleito
--            não é associado), a não ser que quem preside continue noutro cargo com esse nome (aí fica a dúvida);
--          - quem sai é quem preside, num cargo de outro nome ("Pastor titular"): o acesso passa se ele sai da diretoria
--            e nenhum cargo que fica tem o nome de presidente (N14; e o N12: a linha do próprio eleito, escrita
--            "Presidente", não conta); se ele continua noutro cargo de presidente, nada muda (o presidente dos jovens
--            do N1); nos outros casos (N11: outra pessoa é o "Presidente da diretoria"; ou ele continua noutro cargo,
--            como o tesoureiro), fica a dúvida.
--        Na dúvida, o acesso NÃO muda (erra para menos: só pede a mão da secretaria) e o aviso diz isso. Antes, nesses
--        casos, o acesso ficava sem aviso (N11) ou passava ao eleito (o tesoureiro e os dois cargos de presidente,
--        achados nesta correção: errava para mais).
--   N16. A página de conferir mostra, antes de aceitar, o que a conferência vai fazer com o acesso:
--        public.acesso_ao_aceitar_parcial, só para a secretaria e a presidência.
--   N15 só ganhou o teste (o filtro já estava certo); nada muda aqui.
--
-- Nenhuma função public muda: o site de antes continua funcionando com o banco novo (a página de antes só não chama a
-- função nova). A volta: trabalho/construcao/volta-diretoria-menores.sql, na bancada.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. N10 e N13: o cargo de presidente da igreja pelo nome
-- ---------------------------------------------------------------------
-- "Presidente" (ou "Presidenta"), "Presidente da igreja" (e o nome da igreja depois), "Presidente desta igreja",
-- "Presidente geral", "Presidente da diretoria" (e "da diretoria executiva"), "Presidente da associação" e "da
-- instituição" (sem mais nada depois), com "Pastor", "Pastora", "Pr.", "Pra." ou "Diretor(a)" antes; com ou sem acento
-- (composto ou decomposto), maiúsculas, hífen, travessão ou qualquer espaço. Não é: "Vice-presidente", "Presidente do
-- conselho fiscal", "Ex-presidente", "Presidente executivo", "Presidente da associação de jovens". A tela usa a mesma
-- regra, passo a passo (src/utilitarios/diretoria.ts, ehCargoDePresidente).
create or replace function interno.cargo_de_presidente(p_cargo text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    trim(both ' ' from regexp_replace(regexp_replace(
      lower(regexp_replace(normalize(p_cargo, NFD), '[\u0300-\u036f]', '', 'g')),
      '[-\u2010-\u2015]', ' ', 'g'),
      '[\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+', ' ', 'g'))
      ~ '^((pastora?|pra?\.?|diretora?) )?president[ae]( geral| (da|de|desta) igreja( .+)?| da diretoria( executiva)?| da (associacao|instituicao))?$',
    false);
$$;

revoke all on function interno.cargo_de_presidente(text) from public;


-- ---------------------------------------------------------------------
-- 2. N11, N12 e N14: o que a eleição parcial faz com o acesso de presidente da igreja, numa função só
-- ---------------------------------------------------------------------
-- Para um eleito que substitui alguém: null (o acesso não muda e o aviso não fala dele) ou
--   {"efeito": "passa" | "sai" | "duvida", "de_id", "de" (quem tem o acesso hoje), "para" (o eleito)}
--   passa:  o acesso passa ao eleito, associado ativo;
--   sai:    o eleito não é associado: quem tem o acesso o deixa, e a igreja fica sem ele até o eleito se associar
--           (a pergunta 3 da rodada 40);
--   duvida: a ata não deixa claro se o cargo era o de presidente da igreja: o acesso não muda, e a secretaria decide.
-- A diretoria que fica não tem as linhas desta parcial nem quem ela substitui: a resposta é a mesma antes de conferir
-- (a página) e ao conferir.
create function interno.acesso_na_parcial(p_doc public.igreja_documentos, p_eleito public.igreja_diretoria)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_saiu public.igreja_diretoria;
  v_atual uuid;
  v_atual_preside boolean;
  v_outro_presidente boolean;
  v_atual_fica boolean;
  v_efeito text;
begin
  select * into v_saiu from public.igreja_diretoria where id = p_eleito.substitui_id;
  if not found then
    return null;
  end if;
  select v.pessoa_id into v_atual from public.vinculos_igreja v
  where v.igreja_id = p_doc.igreja_id and v.pastor_presidente and v.fim is null and v.arquivado_em is null
  limit 1;

  select coalesce(bool_or(interno.cargo_de_presidente(w.cargo) and w.pessoa_id = v_atual), false),
         coalesce(bool_or(interno.cargo_de_presidente(w.cargo)), false),
         coalesce(bool_or(w.pessoa_id = v_atual), false)
    into v_atual_preside, v_outro_presidente, v_atual_fica
  from interno.diretoria_que_vale(p_doc.igreja_id) w
  where w.documento_id <> p_doc.id
    and not exists (select 1 from public.igreja_diretoria g
                    where g.documento_id = p_doc.id and g.substitui_id = w.id and g.arquivado_em is null);

  if interno.cargo_de_presidente(v_saiu.cargo) then
    -- o cargo é o de presidente; mas, se quem tem o acesso continua noutro cargo com esse nome, a ata tem dois
    v_efeito := case when v_atual_preside then 'duvida' else 'passa' end;
  elsif v_saiu.pessoa_id is not null and v_saiu.pessoa_id = v_atual then
    -- quem sai é quem preside, num cargo de outro nome ("Pastor titular")
    v_efeito := case
                  when v_atual_preside then null                       -- continua presidente pelo outro cargo (N1)
                  when v_outro_presidente or v_atual_fica then 'duvida' -- N11; ou ele continua noutro cargo
                  else 'passa'                                          -- N14 e N12
                end;
  end if;

  if v_efeito = 'passa' and not (p_eleito.pessoa_id is not null and interno.associado_ativo(p_eleito.pessoa_id)) then
    v_efeito := 'sai';
  end if;
  -- nada muda: o eleito já tem o acesso, ou ninguém o tinha e o eleito não é associado
  if v_efeito is null or (v_efeito = 'passa' and v_atual = p_eleito.pessoa_id) or (v_efeito = 'sai' and v_atual is null) then
    return null;
  end if;
  return jsonb_build_object(
    'efeito', v_efeito,
    'de_id', v_atual,
    'de', (select p.nome from public.pessoas p where p.id = v_atual),
    'para', p_eleito.nome);
end;
$$;

revoke all on function interno.acesso_na_parcial(public.igreja_documentos, public.igreja_diretoria) from public;


-- ---------------------------------------------------------------------
-- 3. A conferência da eleição parcial usa a mesma função (o resto é o texto da 20261209110000)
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
  v_mudanca jsonb;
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
    where id = v_eleito.substitui_id and encerrado_em is null;
    if not found then
      raise exception 'O cargo de % já foi substituído por outra eleição parcial. Recuse esta ata.', v_eleito.cargo using errcode = 'P0001';
    end if;

    -- o acesso de presidente da igreja (a mesma resposta que a página de conferir mostrou)
    v_mudanca := interno.acesso_na_parcial(v_doc, v_eleito);
    if v_mudanca ->> 'efeito' in ('passa', 'sai') and v_eleito.inicio > current_date then
      raise exception 'A posse do novo presidente da igreja é em %: confira esta ata a partir desse dia, quando o acesso passa para ele.',
        to_char(v_eleito.inicio, 'DD/MM/YYYY') using errcode = 'P0001';
    end if;
    if v_mudanca ->> 'efeito' = 'passa' then
      update public.vinculos_igreja set pastor_presidente = false
      where igreja_id = v_doc.igreja_id and pastor_presidente and fim is null and arquivado_em is null;
      perform interno.tornar_pastor_presidente(v_eleito.pessoa_id, v_doc.igreja_id);
      v_acesso := v_acesso || ' O acesso de presidente da igreja passou '
        || coalesce('de ' || (v_mudanca ->> 'de') || ' ', '') || 'para ' || v_eleito.nome || '.';
    elsif v_mudanca ->> 'efeito' = 'sai' then
      -- o eleito ainda não é associado: quem presidia perde o acesso, e a igreja fica sem ele até o eleito se associar
      update public.vinculos_igreja set pastor_presidente = false
      where igreja_id = v_doc.igreja_id and pessoa_id = (v_mudanca ->> 'de_id')::uuid and pastor_presidente
        and fim is null and arquivado_em is null;
      v_acesso := v_acesso || ' ' || (v_mudanca ->> 'de') || ' deixou o acesso de presidente da igreja, e a igreja fica sem esse acesso até '
        || v_eleito.nome || ' se associar ao COMEP.';
    elsif v_mudanca ->> 'efeito' = 'duvida' then
      v_acesso := v_acesso || ' O acesso de presidente da igreja continua com ' || (v_mudanca ->> 'de')
        || ': pela ata, não dá para saber se quem preside a igreja mudou. Se mudou, peça à secretaria do COMEP que passe o acesso.';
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
-- 4. N16: o que a página de conferir mostra do acesso, antes de aceitar
-- ---------------------------------------------------------------------
-- Só a secretaria e a presidência (quem confere); para os outros, a mesma recusa, exista a ata ou não. A ata que não é
-- uma eleição parcial esperando a conferência não tem nada a mostrar.
create function interno.acesso_ao_aceitar_parcial(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_doc public.igreja_documentos;
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência conferem a eleição parcial.' using errcode = '42501';
  end if;
  select * into v_doc from public.igreja_documentos
  where id = p_id and recompoe_id is not null and situacao = 'pendente' and arquivado_em is null;
  if not found then
    return '[]'::jsonb;
  end if;
  return (select coalesce(jsonb_agg(x.mudanca - 'de_id' order by x.ordem), '[]'::jsonb)
          from (select g.ordem, interno.acesso_na_parcial(v_doc, g) as mudanca
                from public.igreja_diretoria g
                where g.documento_id = v_doc.id and g.arquivado_em is null and g.substitui_id is not null) x
          where x.mudanca is not null);
end;
$$;

create function public.acesso_ao_aceitar_parcial(p_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select interno.acesso_ao_aceitar_parcial(p_id);
$$;

revoke all on function interno.acesso_ao_aceitar_parcial(uuid) from public;
grant execute on function interno.acesso_ao_aceitar_parcial(uuid) to authenticated;
revoke all on function public.acesso_ao_aceitar_parcial(uuid) from public, anon;
grant execute on function public.acesso_ao_aceitar_parcial(uuid) to authenticated;
