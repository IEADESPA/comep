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
--   N11, N12 e N14 (e o B1, o I1 e o I2 do portão e o R-B1 e o R-I1 da reconferência, de 14/12/2026). O acesso de
--        presidente da igreja na eleição parcial é decidido numa função só, interno.acesso_na_parcial, UMA VEZ PARA A
--        PARCIAL INTEIRA (não linha a linha), e a conferência (interno.efeitos_da_parcial) e a página de conferir usam a
--        mesma resposta. A linha da diretoria "pode ser" de quem tem o acesso se é ligada a ele ou se, escrita só pelo
--        nome, tem o primeiro e o último nome dele (o R-B1, interno.linha_pode_ser_de). O nome só leva à dúvida, nunca
--        passa o acesso. Ela olha a diretoria que fica (sem as linhas da parcial e sem quem ela substitui):
--          - sai um cargo com o nome de presidente: o acesso passa ao eleito (ou quem preside o deixa, se o eleito não é
--            associado). Fica a dúvida se os cargos de presidente que saem vão para pessoas diferentes; se quem tem o
--            acesso continua na diretoria, em qualquer cargo (noutro de presidente; ou de "Pastor titular", o I2 e o
--            R-I1); ou se o cargo que sai não era dele (pela ligação) e ele é ou foi, nesta diretoria, um cargo de outro
--            nome (o R-I1: o "Pastor titular" dele trocado junto ou antes, ou escrito só pelo nome);
--          - sai, num cargo de outro nome ("Pastor titular"), quem tem o acesso: o acesso passa se ele sai da diretoria,
--            nenhum cargo que fica tem o nome de presidente, a linha que sai é ligada a ele (não só pelo nome), os cargos
--            dele vão para uma pessoa só e ele não teve outro cargo nesta diretoria, trocado antes (N14; e o N12: a
--            linha do próprio eleito, escrita "Presidente", não conta). Se ele continua noutro cargo de presidente, nada
--            muda (o presidente dos jovens do N1). Nos outros casos, fica a dúvida: o N11 (outra pessoa é o "Presidente
--            da diretoria"); ele continua noutro cargo (o tesoureiro; também escrito só pelo nome, o R-B1); a linha dele
--            que sai é só pelo nome; os cargos dele vão para pessoas diferentes (o B1: "Pastor titular" e "Tesoureiro");
--            ou um cargo dele já saiu antes (o I1: a parcial seguinte, do tesoureiro).
--        Na dúvida, o acesso NÃO muda (erra para menos: só pede a mão da secretaria) e o aviso diz isso. Antes, nesses
--        casos, o acesso ficava sem aviso (N11) ou passava ao eleito errado (o tesoureiro, os dois cargos de
--        presidente, o B1, o I1, o I2, o R-B1 e o R-I1: errava para mais). Os casos do R-I1 ficam na dúvida até o
--        presidente responder qual dos dois preside a igreja, o "Pastor titular" ou o "Presidente da diretoria" (a
--        pergunta 1 do PR).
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
-- R-B1 (reconferência de 14/12/2026): a linha da diretoria pode ser desta pessoa? Ligada a ela; ou, escrita só pelo nome
-- (a primeira opção do campo), com o primeiro e o último nome dela, sem acento, maiúscula nem pontuação ("Pr. Fulano
-- Silva" pode ser "Fulano de Tal Silva"). O engano (outra pessoa com o mesmo nome) só leva à dúvida.
create function interno.linha_pode_ser_de(p_linha_pessoa uuid, p_linha_nome text, p_pessoa uuid, p_nome text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
           when p_pessoa is null then false
           when p_linha_pessoa is not null then p_linha_pessoa = p_pessoa
           else n <> '' and position(' ' || split_part(n, ' ', 1) || ' ' in l) > 0
                        and position(' ' || reverse(split_part(reverse(n), ' ', 1)) || ' ' in l) > 0
         end
  from (select ' ' || btrim(regexp_replace(coalesce(interno.nome_para_comparar(normalize(p_linha_nome, NFC)), ''), '[^a-z0-9]+', ' ', 'g')) || ' ' as l,
               btrim(regexp_replace(coalesce(interno.nome_para_comparar(normalize(p_nome, NFC)), ''), '[^a-z0-9]+', ' ', 'g')) as n) x;
$$;

revoke all on function interno.linha_pode_ser_de(uuid, text, uuid, text) from public;


-- Para a eleição parcial inteira: null (o acesso não muda e o aviso não fala dele) ou
--   {"efeito": "passa" | "sai" | "duvida", "de_id", "de" (quem tem o acesso hoje), "para_id", "para" (o eleito),
--    "posse" (a do eleito)}
--   passa:  o acesso passa ao eleito, associado ativo;
--   sai:    o eleito não é associado: quem tem o acesso o deixa, e a igreja fica sem ele até o eleito se associar
--           (a pergunta 3 da rodada 40);
--   duvida: a ata não deixa claro quem preside a igreja agora: o acesso não muda, e a secretaria decide. Sem ninguém
--           com o acesso, a dúvida não muda nada e não tem quem avisar (null).
-- A diretoria que fica não tem as linhas desta parcial nem quem ela substitui, e os cargos de antes contam só da ata
-- principal e das parciais já conferidas dela: a resposta é a mesma antes de conferir (a página) e ao conferir.
-- A linha de quem tem o acesso: ligada a ele, ou só pelo nome dele (interno.linha_pode_ser_de, logo acima). O nome
-- só serve para ficar na dúvida: "o cargo de presidente não era dele" olha só a ligação, e a linha dele só pelo nome
-- que sai não passa o acesso.
create function interno.acesso_na_parcial(p_doc public.igreja_documentos)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_atual uuid;
  v_nome text;                  -- o nome dele, para as linhas escritas só pelo nome
  v_atual_preside boolean;      -- quem tem o acesso fica noutro cargo com o nome de presidente
  v_atual_fica boolean;         -- quem tem o acesso fica na diretoria, em qualquer cargo
  v_outro_presidente boolean;   -- algum cargo que fica tem o nome de presidente
  v_de_outro boolean;           -- algum cargo de presidente que sai não era ligado a quem tem o acesso
  v_eleitos int;                -- quantas pessoas diferentes recebem os cargos que decidem
  v_trocados int;               -- os cargos de quem tem o acesso que esta parcial troca
  v_pelo_nome int;              -- desses, os que são dele só pelo nome
  v_meus_cargos int;            -- os cargos que ele teve nesta diretoria (a ata e as parciais conferidas dela)
  v_outro_nome boolean;         -- algum desses tem outro nome que não o de presidente ("Pastor titular")
  v_eleito public.igreja_diretoria;
  v_efeito text;
begin
  select v.pessoa_id, p.nome into v_atual, v_nome
  from public.vinculos_igreja v join public.pessoas p on p.id = v.pessoa_id
  where v.igreja_id = p_doc.igreja_id and v.pastor_presidente and v.fim is null and v.arquivado_em is null
  limit 1;

  select coalesce(bool_or(interno.cargo_de_presidente(w.cargo) and interno.linha_pode_ser_de(w.pessoa_id, w.nome, v_atual, v_nome)), false),
         coalesce(bool_or(interno.linha_pode_ser_de(w.pessoa_id, w.nome, v_atual, v_nome)), false),
         coalesce(bool_or(interno.cargo_de_presidente(w.cargo)), false)
    into v_atual_preside, v_atual_fica, v_outro_presidente
  from interno.diretoria_que_vale(p_doc.igreja_id) w
  where w.documento_id <> p_doc.id
    and not exists (select 1 from public.igreja_diretoria g
                    where g.documento_id = p_doc.id and g.substitui_id = w.id and g.arquivado_em is null);

  -- os cargos dele nesta diretoria: os da ata principal e das parciais conferidas dela (também os que esta troca)
  select count(*), coalesce(bool_or(not interno.cargo_de_presidente(g.cargo)), false)
    into v_meus_cargos, v_outro_nome
  from public.igreja_diretoria g join public.igreja_documentos d on d.id = g.documento_id
  where interno.linha_pode_ser_de(g.pessoa_id, g.nome, v_atual, v_nome)
    and g.arquivado_em is null and coalesce(g.conferencia, 'conferido') = 'conferido'
    and g.documento_id <> p_doc.id and d.arquivado_em is null
    and (d.id = p_doc.recompoe_id or (d.recompoe_id = p_doc.recompoe_id and d.situacao = 'conferido'));

  -- 1. os cargos com o nome de presidente que esta parcial troca
  select count(distinct coalesce(e.pessoa_id::text, lower(btrim(e.nome)))), coalesce(bool_or(s.pessoa_id is distinct from v_atual), false)
    into v_eleitos, v_de_outro
  from public.igreja_diretoria e join public.igreja_diretoria s on s.id = e.substitui_id
  where e.documento_id = p_doc.id and e.arquivado_em is null and interno.cargo_de_presidente(s.cargo);

  if v_eleitos > 0 then
    select e.* into v_eleito
    from public.igreja_diretoria e join public.igreja_diretoria s on s.id = e.substitui_id
    where e.documento_id = p_doc.id and e.arquivado_em is null and interno.cargo_de_presidente(s.cargo)
    order by e.ordem limit 1;
    v_efeito := case
                  when v_eleitos > 1 then 'duvida'                -- dois cargos de presidente para pessoas diferentes
                  when v_atual_preside then 'duvida'              -- ele continua noutro cargo com esse nome
                  when v_de_outro and (v_atual_fica or v_outro_nome) then 'duvida'
                                                                  -- o cargo era de outra pessoa, e ele continua na
                                                                  --   diretoria (I2) ou é ou foi "Pastor titular" nela,
                                                                  --   trocado junto, antes ou só pelo nome (R-I1)
                  else 'passa'
                end;
  elsif v_atual is not null then
    -- 2. quem sai é quem tem o acesso, num cargo de outro nome ("Pastor titular")
    select count(*), count(*) filter (where s.pessoa_id is null), count(distinct coalesce(e.pessoa_id::text, lower(btrim(e.nome))))
      into v_trocados, v_pelo_nome, v_eleitos
    from public.igreja_diretoria e join public.igreja_diretoria s on s.id = e.substitui_id
    where e.documento_id = p_doc.id and e.arquivado_em is null and interno.linha_pode_ser_de(s.pessoa_id, s.nome, v_atual, v_nome);
    if v_trocados = 0 then
      return null;
    end if;
    select e.* into v_eleito
    from public.igreja_diretoria e join public.igreja_diretoria s on s.id = e.substitui_id
    where e.documento_id = p_doc.id and e.arquivado_em is null and interno.linha_pode_ser_de(s.pessoa_id, s.nome, v_atual, v_nome)
    order by e.ordem limit 1;
    v_efeito := case
                  when v_atual_preside then null                          -- continua presidente pelo outro cargo (N1)
                  when v_atual_fica or v_outro_presidente then 'duvida'   -- ele continua noutro cargo; ou o N11
                  when v_pelo_nome > 0 then 'duvida'                      -- R-B1: a linha dele que sai é só pelo nome
                  when v_eleitos > 1 then 'duvida'                        -- B1: os cargos dele vão para pessoas diferentes
                  when v_meus_cargos > v_trocados then 'duvida'           -- I1: outro cargo dele saiu antes
                  else 'passa'                                            -- N14 e N12
                end;
  end if;

  if v_efeito = 'passa' and not (v_eleito.pessoa_id is not null and interno.associado_ativo(v_eleito.pessoa_id)) then
    v_efeito := 'sai';
  end if;
  -- nada muda: o eleito já tem o acesso, ou ninguém o tinha (nem o eleito recebe, nem há de quem tirar)
  if v_efeito is null or (v_efeito = 'passa' and v_atual = v_eleito.pessoa_id) or (v_efeito in ('sai', 'duvida') and v_atual is null) then
    return null;
  end if;
  return jsonb_build_object(
    'efeito', v_efeito,
    'de_id', v_atual,
    'de', v_nome,
    'para_id', v_eleito.pessoa_id,
    'para', v_eleito.nome,
    'posse', v_eleito.inicio);
end;
$$;

revoke all on function interno.acesso_na_parcial(public.igreja_documentos) from public;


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
  end loop;

  -- o acesso de presidente da igreja: uma decisão para a parcial inteira, a mesma que a página de conferir mostrou
  v_mudanca := interno.acesso_na_parcial(v_doc);
  if v_mudanca ->> 'efeito' in ('passa', 'sai') and (v_mudanca ->> 'posse')::date > current_date then
    raise exception 'A posse do novo presidente da igreja é em %: confira esta ata a partir desse dia, quando o acesso passa para ele.',
      to_char((v_mudanca ->> 'posse')::date, 'DD/MM/YYYY') using errcode = 'P0001';
  end if;
  if v_mudanca ->> 'efeito' = 'passa' then
    update public.vinculos_igreja set pastor_presidente = false
    where igreja_id = v_doc.igreja_id and pastor_presidente and fim is null and arquivado_em is null;
    perform interno.tornar_pastor_presidente((v_mudanca ->> 'para_id')::uuid, v_doc.igreja_id);
    v_acesso := ' O acesso de presidente da igreja passou '
      || coalesce('de ' || (v_mudanca ->> 'de') || ' ', '') || 'para ' || (v_mudanca ->> 'para') || '.';
  elsif v_mudanca ->> 'efeito' = 'sai' then
    -- o eleito ainda não é associado: quem presidia perde o acesso, e a igreja fica sem ele até o eleito se associar
    update public.vinculos_igreja set pastor_presidente = false
    where igreja_id = v_doc.igreja_id and pessoa_id = (v_mudanca ->> 'de_id')::uuid and pastor_presidente
      and fim is null and arquivado_em is null;
    v_acesso := ' ' || (v_mudanca ->> 'de') || ' deixou o acesso de presidente da igreja, e a igreja fica sem esse acesso até '
      || (v_mudanca ->> 'para') || ' se associar ao COMEP.';
  elsif v_mudanca ->> 'efeito' = 'duvida' then
    v_acesso := ' O acesso de presidente da igreja continua com ' || (v_mudanca ->> 'de')
      || ': pela ata, não dá para saber se quem preside a igreja mudou. Se mudou, peça à secretaria do COMEP que passe o acesso.';
  end if;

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
-- uma eleição parcial esperando a conferência não tem nada a mostrar. Uma frase no máximo: a decisão é da parcial
-- inteira (o B1 do portão: com uma por linha, a página mostrava frases que se contradiziam).
create function interno.acesso_ao_aceitar_parcial(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_doc public.igreja_documentos;
  v_mudanca jsonb;
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência conferem a eleição parcial.' using errcode = '42501';
  end if;
  select * into v_doc from public.igreja_documentos
  where id = p_id and recompoe_id is not null and situacao = 'pendente' and arquivado_em is null;
  if not found then
    return '[]'::jsonb;
  end if;
  v_mudanca := interno.acesso_na_parcial(v_doc);
  if v_mudanca is null then
    return '[]'::jsonb;
  end if;
  return jsonb_build_array(v_mudanca - 'de_id' - 'para_id' - 'posse');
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
