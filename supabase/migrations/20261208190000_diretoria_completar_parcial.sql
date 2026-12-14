-- A diretoria das igrejas (rodada 40, aprovada pelo presidente em 08/12/2026; issues #125 e #126)
--   1. O limite do mandato pelo estatuto de cada igreja (pergunta 1): campo opcional, da secretaria e da presidência;
--      as telas avisam quando a ata passa dele, e nada barra.
--   2. Completar a diretoria: o cargo que faltou entra na MESMA ata (uma linha nova, com a conferência própria). A
--      secretaria confere pela ata que já está lá; pela ficha da igreja, entra já conferido. Recusado, fica guardado.
--   3. A eleição parcial: uma ata da diretoria que RECOMPÕE a ata principal (recompoe_id), só com os cargos eleitos e
--      sem validade própria (a regularidade continua olhando só a principal). Ao conferir: quem sai deixa o cargo na
--      véspera da posse do novo (encerrado_em); a validade da principal nunca aumenta e, se o eleito termina antes,
--      passa a ser o fim dele (o menor mandato, pergunta 2); na parcial do presidente da igreja, o acesso passa para o
--      eleito (pergunta 3).
-- Nada se apaga. A volta está em C:/MCP/bancada/projetos/comep/trabalho/construcao/volta-onda1-diretoria.sql.


-- ---------------------------------------------------------------------
-- 1. As colunas
-- ---------------------------------------------------------------------
alter table public.igrejas
  add column mandato_max_anos smallint
    constraint igrejas_mandato_max_anos check (mandato_max_anos is null or mandato_max_anos between 1 and 20);
comment on column public.igrejas.mandato_max_anos is
  'O mandato máximo da diretoria pelo estatuto da igreja, em anos (a secretaria informa). Só avisa: a ata que passa dele entra, e a secretaria vê o aviso ao conferir.';
-- (sem grant de update: só a função salvar_mandato_do_estatuto muda; quem vê a ficha inteira lê por fichas_das_igrejas)

alter table public.igreja_documentos
  add column recompoe_id uuid references public.igreja_documentos (id),
  add constraint igreja_documentos_recompoe check (
    recompoe_id is null or (tipo = 'ata_diretoria' and valido_ate is null and not muda_natureza and recompoe_id <> id)
  );
comment on column public.igreja_documentos.recompoe_id is
  'A eleição parcial: a ata principal da diretoria que esta ata recompõe (só com os cargos eleitos). Sem validade própria: a da diretoria é a da principal.';
create index igreja_documentos_recompoe on public.igreja_documentos (recompoe_id) where recompoe_id is not null;

-- o que espera a conferência continua único por tipo e período, agora separando a eleição parcial da ata da diretoria toda
drop index public.igreja_documentos_um_em_analise;
create unique index igreja_documentos_um_em_analise
  on public.igreja_documentos (igreja_id, tipo, coalesce(valido_de, date '1900-01-01'),
                               coalesce(recompoe_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where situacao = 'pendente' and arquivado_em is null and tipo <> 'outro';

alter table public.igreja_diretoria
  drop constraint if exists igreja_diretoria_ordem_check,
  add constraint igreja_diretoria_ordem check (ordem is null or ordem between 1 and 200),
  add column substitui_id uuid references public.igreja_diretoria (id),
  add column encerrado_em date,
  add column acrescentado_em timestamptz,
  add column acrescentado_por uuid references public.pessoas (id),
  add column conferencia text check (conferencia is null or conferencia in ('pendente', 'conferido', 'recusado')),
  add column conferido_por uuid references public.pessoas (id),
  add column conferido_em timestamptz,
  add column motivo_recusa text check (motivo_recusa is null or length(motivo_recusa) between 3 and 500),
  add constraint igreja_diretoria_encerrado check (
    encerrado_em is null or (inicio is not null and fim is not null and encerrado_em between inicio and fim)
  ),
  add constraint igreja_diretoria_acrescentado check ((acrescentado_em is null) = (conferencia is null)),
  add constraint igreja_diretoria_conferencia check (
    (conferencia is not null and conferencia <> 'pendente') = (conferido_em is not null)
    and (coalesce(conferencia, '') = 'recusado') = (motivo_recusa is not null)
  );
comment on column public.igreja_diretoria.substitui_id is
  'Na eleição parcial: o cargo da diretoria em vigor que este eleito substitui (vazio: um cargo que não existia).';
comment on column public.igreja_diretoria.encerrado_em is
  'O último dia no cargo de quem saiu por uma eleição parcial (a véspera da posse do eleito). O fim do mandato da ata não muda.';
comment on column public.igreja_diretoria.conferencia is
  'O cargo acrescentado depois à mesma ata: pendente, conferido ou recusado (fica guardado, com o motivo). Vazio: o cargo veio com a ata.';
comment on column public.igreja_diretoria.ordem is 'A ordem na ata (até 200, contando os acrescentados recusados; ativos, no máximo 30).';
create index igreja_diretoria_substitui on public.igreja_diretoria (substitui_id) where substitui_id is not null;
create index igreja_diretoria_a_conferir on public.igreja_diretoria (documento_id) where conferencia = 'pendente' and arquivado_em is null;
create index igreja_diretoria_acrescentado_por on public.igreja_diretoria (acrescentado_por) where acrescentado_por is not null;
create index igreja_diretoria_conferido_por on public.igreja_diretoria (conferido_por) where conferido_por is not null;

-- a página que faltou, mandada junto com o cargo acrescentado: se os cargos forem recusados, ela sai da ata (arquivada)
alter table public.igreja_documento_partes add column acrescentada_em timestamptz;
comment on column public.igreja_documento_partes.acrescentada_em is
  'A parte juntada depois à ata, com os cargos acrescentados (o mesmo instante deles). Recusados os cargos, a parte é arquivada.';


-- ---------------------------------------------------------------------
-- 2. O limite do estatuto
-- ---------------------------------------------------------------------
create function interno.salvar_mandato_do_estatuto(p_igreja_id uuid, p_anos integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência informam o mandato do estatuto da igreja.' using errcode = '42501';
  end if;
  if p_anos is not null and p_anos not between 1 and 20 then
    raise exception 'O mandato do estatuto vai de 1 a 20 anos (ou fica em branco).' using errcode = 'P0001';
  end if;
  update public.igrejas set mandato_max_anos = p_anos where id = p_igreja_id and arquivado_em is null;
  if not found then
    raise exception 'Igreja não encontrada.' using errcode = 'P0001';
  end if;
end;
$$;


-- ---------------------------------------------------------------------
-- 3. A validade da ata principal: o MENOR mandato de quem está na diretoria dela
-- ---------------------------------------------------------------------
-- O menor fim entre as linhas da própria ata (as que vieram com ela e as acrescentadas conferidas, mesmo as de quem já
-- saiu: o mandato da ata não muda) e as linhas ATIVAS das eleições parciais conferidas. Assim a parcial nunca estende a
-- diretoria, o eleito que termina antes a encurta, e o interino que já foi substituído não a segura mais.
create function interno.recalcular_validade_da_ata(p_ata_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ate date;
begin
  select least(
    (select min(g.fim) from public.igreja_diretoria g
     where g.documento_id = p_ata_id and g.arquivado_em is null and coalesce(g.conferencia, 'conferido') = 'conferido'),
    (select min(g.fim) from public.igreja_diretoria g
     join public.igreja_documentos p on p.id = g.documento_id
     where p.recompoe_id = p_ata_id and p.situacao = 'conferido' and p.arquivado_em is null
       and g.arquivado_em is null and g.encerrado_em is null)
  ) into v_ate;
  if v_ate is not null then
    update public.igreja_documentos set valido_ate = v_ate
    where id = p_ata_id and recompoe_id is null and valido_ate is distinct from v_ate;
  end if;
end;
$$;


-- ---------------------------------------------------------------------
-- 4. A diretoria que vale hoje (o acesso do secretário da igreja e as telas usam esta)
-- ---------------------------------------------------------------------
-- A da ata principal conferida em vigor (menos quem saiu por eleição parcial e os acrescentados ainda não conferidos)
-- e os eleitos das eleições parciais conferidas dela, cada um no próprio mandato.
create or replace function interno.diretoria_que_vale(p_igreja_id uuid)
returns setof public.igreja_diretoria
language sql
stable
security definer
set search_path = ''
as $$
  select g.*
  from public.igreja_diretoria g
  join public.igreja_documentos d on d.id = g.documento_id
  left join public.igreja_documentos p on p.id = d.recompoe_id
  where g.igreja_id = p_igreja_id
    and g.arquivado_em is null
    and coalesce(g.conferencia, 'conferido') = 'conferido'
    and current_date between g.inicio and least(g.fim, coalesce(g.encerrado_em, g.fim))
    and d.igreja_id = p_igreja_id
    and d.tipo = 'ata_diretoria'
    and d.situacao = 'conferido'
    and d.arquivado_em is null
    and (
      (d.recompoe_id is null
       and (d.valido_de is null or d.valido_de <= current_date)
       and (d.valido_ate is null or d.valido_ate >= current_date))
      or
      (d.recompoe_id is not null
       and p.igreja_id = p_igreja_id
       and p.situacao = 'conferido'
       and p.arquivado_em is null
       and (p.valido_de is null or p.valido_de <= current_date)
       and p.valido_ate >= current_date)
    );
$$;


-- ---------------------------------------------------------------------
-- 5. O que a eleição parcial conferida muda
-- ---------------------------------------------------------------------
-- O cargo de presidente da igreja pelo nome do cargo, como a ata escreve: "Presidente", "Presidente da igreja",
-- "Pastor presidente", "Pr. presidente", "Presidente da diretoria", "Presidente geral" (com ou sem acento e
-- maiúsculas). Não é: "Vice-presidente", "Presidente do conselho fiscal", "Ex-presidente". A tela usa a mesma regra
-- (utilitarios/diretoria.ts, ehCargoDePresidente), para a ordem dos cargos e o acesso combinarem (M7 do portão).
create function interno.cargo_de_presidente(p_cargo text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    trim(regexp_replace(lower(translate(p_cargo,
      'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇáàâãäéèêëíìîïóòôõöúùûüç',
      'AAAAAEEEEIIIIOOOOOUUUUCaaaaaeeeeiiiiooooouuuuc')), '\s+', ' ', 'g'))
      ~ '^((pastora?|pra?\.?) )?presidente( (da|de|desta) (igreja|diretoria|associacao|instituicao)( .*)?| geral)?$',
    false);
$$;

create function interno.efeitos_da_parcial(p_id uuid)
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

    -- o cargo de presidente da igreja (quem sai é quem preside, ou o cargo é o de presidente, mesmo escrito pelo nome):
    -- o acesso passa para o eleito
    select v.pessoa_id into v_atual from public.vinculos_igreja v
    where v.igreja_id = v_doc.igreja_id and v.pastor_presidente and v.fim is null and v.arquivado_em is null
    limit 1;
    if (v_saiu.pessoa_id is not null and v_saiu.pessoa_id = v_atual) or interno.cargo_de_presidente(v_saiu.cargo) then
      if v_eleito.inicio > current_date then
        raise exception 'A posse do novo presidente da igreja é em %: confira esta ata a partir desse dia, quando o acesso passa para ele.',
          to_char(v_eleito.inicio, 'DD/MM/YYYY') using errcode = 'P0001';
      end if;
      if v_eleito.pessoa_id is not null and interno.associado_ativo(v_eleito.pessoa_id) then
        if v_atual is distinct from v_eleito.pessoa_id then
          update public.vinculos_igreja set pastor_presidente = false
          where igreja_id = v_doc.igreja_id and pastor_presidente and fim is null and arquivado_em is null;
          perform interno.tornar_pastor_presidente(v_eleito.pessoa_id, v_doc.igreja_id);
        end if;
      elsif v_atual is not null then
        -- o eleito ainda não é associado: quem presidia perde o acesso, e a igreja fica sem ele até o eleito se associar
        update public.vinculos_igreja set pastor_presidente = false
        where igreja_id = v_doc.igreja_id and pessoa_id = v_atual and pastor_presidente and fim is null and arquivado_em is null;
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
      || coalesce(v_cargos, '') || '). A diretoria vale até ' || to_char(v_principal.valido_ate, 'DD/MM/YYYY') || '.',
    '/minha-igreja/diretoria', 'igreja-dir:' || p_id || ':conferida', false, now());
end;
$$;


-- ---------------------------------------------------------------------
-- 6. Mandar o documento: agora também a eleição parcial (a definição de 20261207120000_antes_da_reuniao.sql, com o
--    recompoe_id e o substitui_id de cada eleito)
-- ---------------------------------------------------------------------
create or replace function interno.enviar_documento_igreja(p_igreja_id uuid, p_dados jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := (select interno.minha_pessoa_id());
  v_igreja public.igrejas;
  v_tipo public.tipo_documento_igreja;
  v_partes jsonb := p_dados -> 'partes';
  v_diretoria jsonb := p_dados -> 'diretoria';
  v_parte jsonb;
  v_membro jsonb;
  v_caminho text;
  v_tamanho bigint;
  v_ordem integer := 0;
  v_de date;
  v_ate date;
  v_inicio date;
  v_fim date;
  v_pessoa uuid;
  v_natureza text := nullif(p_dados ->> 'natureza', '');
  v_muda boolean;
  v_pela_secretaria boolean := false;
  v_canal text;
  v_confere boolean;
  v_id uuid;
  v_recompoe uuid;
  v_principal public.igreja_documentos;
  v_substitui uuid;
  v_substituidos uuid[] := '{}';
  v_linha public.igreja_diretoria;
begin
  if v_eu is null or not interno.cuido_da_igreja(p_igreja_id) then
    raise exception 'Só o presidente da igreja, a secretaria ou a presidência mandam os documentos dela.' using errcode = '42501';
  end if;
  select * into v_igreja from public.igrejas where id = p_igreja_id and arquivado_em is null;
  if not found then
    raise exception 'Igreja não encontrada.' using errcode = 'P0001';
  end if;
  -- O caminho: `pela_secretaria` sim (a ficha ou o cadastro da igreja, no módulo Igrejas) ou não (a Minha igreja).
  -- Sem ele (a tela de antes de 07/12/2026, até o site novo ser publicado), vale a regra de antes, sem o canal gravado.
  if coalesce(jsonb_typeof(p_dados -> 'pela_secretaria'), 'null') <> 'null' then
    if jsonb_typeof(p_dados -> 'pela_secretaria') <> 'boolean' then
      raise exception 'Diga se o documento é lançado pela ficha da igreja (sim ou não).' using errcode = 'P0001';
    end if;
    v_pela_secretaria := (p_dados -> 'pela_secretaria')::boolean;
    v_canal := case when v_pela_secretaria then 'igrejas' else 'portal' end;
  end if;
  if v_pela_secretaria and not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência lançam o documento pela ficha da igreja.' using errcode = '42501';
  end if;
  -- (07/12/2026) o que a secretaria ou a presidência lança pela ficha da igreja entra já conferido, mesmo quando ela
  -- preside aquela igreja; pela Minha igreja, espera a conferência. A igreja em análise que a própria pessoa
  -- cadastrou continua esperando outra pessoa: ninguém confere a análise da igreja que cadastrou.
  if v_canal is null then
    -- a regra de antes (20261204220000): a secretaria e a presidência que não presidem esta igreja mandam já conferido
    v_confere := (select interno.tenho_perfil('secretaria', 'presidencia'))
                 and not exists (select 1 from public.vinculos_igreja v
                                 where v.pessoa_id = v_eu and v.igreja_id = p_igreja_id and v.pastor_presidente
                                   and v.fim is null and v.arquivado_em is null)
                 and not (v_igreja.cadastro = 'em_analise' and v_igreja.cadastrada_por is not distinct from v_eu);
  else
    v_confere := v_pela_secretaria
                 and not (v_igreja.cadastro = 'em_analise' and v_igreja.cadastrada_por is not distinct from v_eu);
  end if;
  begin
    v_tipo := nullif(p_dados ->> 'tipo', '')::public.tipo_documento_igreja;
    v_de := nullif(p_dados ->> 'valido_de', '')::date;
    v_ate := nullif(p_dados ->> 'valido_ate', '')::date;
    v_muda := coalesce((p_dados ->> 'muda_natureza')::boolean, false);
    v_recompoe := nullif(p_dados ->> 'recompoe_id', '')::uuid;
  exception when others then
    raise exception 'O tipo do documento ou as datas estão num formato inválido.' using errcode = 'P0001';
  end;
  if v_tipo is null then
    raise exception 'Escolha o tipo do documento.' using errcode = 'P0001';
  end if;
  if v_tipo = 'outro' and coalesce(trim(p_dados ->> 'descricao'), '') = '' then
    raise exception 'Diga que documento é este.' using errcode = 'P0001';
  end if;

  -- (08/12/2026) a eleição parcial: recompõe a ata principal da diretoria desta igreja, conferida e ainda em vigor
  if v_recompoe is not null then
    if v_tipo <> 'ata_diretoria' then
      raise exception 'Só a ata da eleição parcial recompõe a diretoria.' using errcode = 'P0001';
    end if;
    select * into v_principal from public.igreja_documentos d
    where d.id = v_recompoe and d.igreja_id = p_igreja_id and d.tipo = 'ata_diretoria' and d.recompoe_id is null
      and d.situacao = 'conferido' and d.arquivado_em is null and d.valido_ate >= current_date;
    if not found then
      raise exception 'A eleição parcial recompõe a diretoria em vigor desta igreja (a ata dela, já conferida).' using errcode = 'P0001';
    end if;
  end if;

  -- as partes: de 1 a 20 arquivos na pasta da igreja, até 25 MB cada
  if v_partes is null or jsonb_typeof(v_partes) <> 'array' or jsonb_array_length(v_partes) not between 1 and 20 then
    raise exception 'Mande de 1 a 20 arquivos (partes) do documento.' using errcode = 'P0001';
  end if;
  for v_parte in select * from jsonb_array_elements(v_partes) loop
    v_caminho := v_parte ->> 'caminho';
    if v_caminho is null or v_caminho !~ ('^' || p_igreja_id::text || '/[A-Za-z0-9_-][A-Za-z0-9._-]{0,99}$') then
      raise exception 'Cada arquivo precisa estar na pasta da igreja.' using errcode = 'P0001';
    end if;
    begin
      v_tamanho := nullif(v_parte ->> 'tamanho', '')::bigint;
    exception when others then
      v_tamanho := -1;
    end;
    if v_tamanho is not null and (v_tamanho < 1 or v_tamanho > 26214400) then
      raise exception 'Cada arquivo pode ter até 25 MB. Mande o documento em partes.' using errcode = 'P0001';
    end if;
    if exists (select 1 from public.igreja_documento_partes x where x.arquivo_caminho = v_caminho) then
      raise exception 'Este arquivo já foi usado em outro documento.' using errcode = 'P0001';
    end if;
  end loop;
  if (select count(distinct x ->> 'caminho') from jsonb_array_elements(v_partes) x) <> jsonb_array_length(v_partes) then
    raise exception 'O mesmo arquivo foi mandado duas vezes.' using errcode = 'P0001';
  end if;

  -- a validade de cada tipo
  if v_tipo = 'alvara' then
    if v_ate is null then
      raise exception 'Informe até quando o alvará vale.' using errcode = 'P0001';
    end if;
    v_de := coalesce(v_de, make_date(extract(year from v_ate)::integer, 1, 1));
    if v_ate < v_de then
      raise exception 'A validade do alvará termina depois de começar.' using errcode = 'P0001';
    end if;
    -- o vencido só entra pela secretaria, para o histórico (pelo pastor, só o que vale agora ou o do próximo ano)
    if v_ate < current_date and not v_confere then
      raise exception 'Este alvará já venceu. Mande o que vale agora (ou o do próximo ano).' using errcode = 'P0001';
    end if;
    if v_ate - v_de > 1100 then
      raise exception 'O alvará vale no máximo 3 anos. Confira as datas.' using errcode = 'P0001';
    end if;
  elsif v_tipo = 'ata_diretoria' then
    if v_diretoria is null or jsonb_typeof(v_diretoria) <> 'array' or jsonb_array_length(v_diretoria) not between 1 and 30 then
      raise exception 'Informe a diretoria da ata (de 1 a 30 cargos), com o mandato de cada cargo.' using errcode = 'P0001';
    end if;
    v_de := null;
    v_ate := null;
    for v_membro in select * from jsonb_array_elements(v_diretoria) loop
      begin
        v_inicio := (v_membro ->> 'inicio')::date;
        v_fim := (v_membro ->> 'fim')::date;
        v_pessoa := nullif(v_membro ->> 'pessoa_id', '')::uuid;
        v_substitui := nullif(v_membro ->> 'substitui_id', '')::uuid;
      exception when others then
        raise exception 'As datas do mandato (ou o ministro) estão num formato inválido.' using errcode = 'P0001';
      end;
      if length(trim(coalesce(v_membro ->> 'cargo', ''))) < 2 then
        raise exception 'Cada linha da diretoria precisa do nome do cargo.' using errcode = 'P0001';
      end if;
      if v_inicio is null or v_fim is null then
        raise exception 'Cada cargo precisa da posse e do fim do mandato: não existe mandato sem prazo nem vitalício.' using errcode = 'P0001';
      end if;
      if v_fim <= v_inicio then
        raise exception 'O fim do mandato vem depois da posse.' using errcode = 'P0001';
      end if;
      if v_fim > (v_inicio + interval '20 years')::date then
        raise exception 'Mandato de mais de 20 anos não é aceito: confira no estatuto e na ata o tempo de cada cargo.' using errcode = 'P0001';
      end if;
      if v_pessoa is not null and not interno.associado_ativo(v_pessoa) then
        raise exception 'O cargo ligado a um ministro precisa ser de um ministro associado ativo.' using errcode = 'P0001';
      end if;
      if v_pessoa is null and length(trim(coalesce(v_membro ->> 'nome', ''))) < 5 then
        raise exception 'Escreva o nome completo de quem ocupa cada cargo (ou escolha um ministro associado).' using errcode = 'P0001';
      end if;
      if v_substitui is not null and v_recompoe is null then
        raise exception 'Só a eleição parcial substitui um cargo da diretoria em vigor.' using errcode = 'P0001';
      end if;
      if v_recompoe is not null then
        if v_fim < current_date then
          raise exception 'O mandato de quem foi eleito já terminou: confira as datas da ata.' using errcode = 'P0001';
        end if;
        if v_substitui is not null then
          -- o cargo que sai: da ata principal ou de uma eleição parcial dela já conferida, ainda ocupado
          select g.* into v_linha
          from public.igreja_diretoria g
          join public.igreja_documentos d on d.id = g.documento_id
          where g.id = v_substitui and g.igreja_id = p_igreja_id and g.arquivado_em is null and d.arquivado_em is null
            and coalesce(g.conferencia, 'conferido') = 'conferido'
            and (d.id = v_recompoe or (d.recompoe_id = v_recompoe and d.situacao = 'conferido'));
          if not found then
            raise exception 'O cargo que muda tem de ser da diretoria em vigor desta igreja.' using errcode = 'P0001';
          end if;
          if v_linha.encerrado_em is not null then
            raise exception 'O cargo de % já foi substituído por outra eleição parcial.', v_linha.cargo using errcode = 'P0001';
          end if;
          if v_inicio <= v_linha.inicio or v_inicio > v_linha.fim then
            raise exception 'A posse de quem foi eleito para % vem depois da posse de quem sai (%) e até o fim do mandato dele (%).',
              v_linha.cargo, to_char(v_linha.inicio, 'DD/MM/YYYY'), to_char(v_linha.fim, 'DD/MM/YYYY') using errcode = 'P0001';
          end if;
          if v_substitui = any (v_substituidos) then
            raise exception 'O mesmo cargo foi marcado duas vezes.' using errcode = 'P0001';
          end if;
          v_substituidos := v_substituidos || v_substitui;
        elsif v_inicio < v_principal.valido_de or v_inicio > v_principal.valido_ate then
          raise exception 'A posse do cargo novo fica dentro do mandato da diretoria em vigor (de % a %).',
            to_char(v_principal.valido_de, 'DD/MM/YYYY'), to_char(v_principal.valido_ate, 'DD/MM/YYYY') using errcode = 'P0001';
        end if;
      end if;
      -- a ata vale do primeiro dia da diretoria até o MENOR mandato
      v_de := least(v_de, v_inicio);
      v_ate := least(v_ate, v_fim);
    end loop;
    if v_recompoe is not null then
      -- a eleição parcial não tem validade própria: a da diretoria é a da principal (recalculada ao conferir)
      v_ate := null;
      v_muda := false;
    elsif v_ate < current_date and not v_confere then
      raise exception 'O mandato desta diretoria já terminou. Mande a ata da diretoria que está valendo (ou a da próxima).' using errcode = 'P0001';
    end if;
  else
    v_de := null;
    v_ate := null;
  end if;
  if v_tipo = 'cartao_cnpj' then
    if v_natureza is null or v_natureza not in ('organizacao_religiosa', 'associacao_privada') then
      raise exception 'Diga a natureza jurídica que está no Cartão CNPJ.' using errcode = 'P0001';
    end if;
  else
    v_natureza := null;
  end if;
  if v_tipo <> 'ata_diretoria' then
    v_muda := false;
  end if;

  -- o que esperava a conferência, do mesmo tipo e do mesmo período, é trocado pelo novo (e fica guardado); a eleição
  -- parcial só troca a eleição parcial da mesma diretoria, e a ata da diretoria toda só troca a ata da diretoria toda
  if v_tipo <> 'outro' then
    update public.igreja_documentos set arquivado_em = now()
    where igreja_id = p_igreja_id and tipo = v_tipo and situacao = 'pendente' and arquivado_em is null
      and coalesce(valido_de, date '1900-01-01') = coalesce(v_de, date '1900-01-01')
      and recompoe_id is not distinct from v_recompoe;
  end if;

  insert into public.igreja_documentos (igreja_id, tipo, descricao, arquivo_caminho, enviado_por, valido_de, valido_ate,
                                        natureza, muda_natureza, situacao, conferido_por, conferido_em, canal,
                                        motivo_conferencia, recompoe_id)
  values (p_igreja_id, v_tipo, left(nullif(trim(p_dados ->> 'descricao'), ''), 300), v_partes -> 0 ->> 'caminho', v_eu,
          v_de, v_ate, v_natureza, v_muda,
          (case when v_confere then 'conferido' else 'pendente' end)::public.situacao_documento_igreja,
          case when v_confere then v_eu end, case when v_confere then now() end,
          v_canal,
          case when v_confere then 'Lançado pela secretaria/presidência.' end,
          v_recompoe)
  returning id into v_id;

  for v_parte in select * from jsonb_array_elements(v_partes) loop
    v_ordem := v_ordem + 1;
    insert into public.igreja_documento_partes (documento_id, ordem, arquivo_caminho, nome_arquivo, tamanho)
    values (v_id, v_ordem, v_parte ->> 'caminho', left(nullif(trim(v_parte ->> 'nome'), ''), 200),
            nullif(v_parte ->> 'tamanho', '')::bigint);
  end loop;

  if v_tipo = 'ata_diretoria' then
    v_ordem := 0;
    for v_membro in select * from jsonb_array_elements(v_diretoria) loop
      v_ordem := v_ordem + 1;
      v_pessoa := nullif(v_membro ->> 'pessoa_id', '')::uuid;
      insert into public.igreja_diretoria (igreja_id, documento_id, ordem, cargo, pessoa_id, nome, inicio, fim, substitui_id)
      values (p_igreja_id, v_id, v_ordem, left(trim(v_membro ->> 'cargo'), 80), v_pessoa,
              left(coalesce((select p.nome from public.pessoas p where p.id = v_pessoa), trim(v_membro ->> 'nome')), 200),
              (v_membro ->> 'inicio')::date, (v_membro ->> 'fim')::date,
              case when v_recompoe is not null then nullif(v_membro ->> 'substitui_id', '')::uuid end);
    end loop;
    -- a igreja em análise mandou a diretoria de novo: o item volta para a secretaria
    if v_igreja.cadastro = 'em_analise' and v_recompoe is null then
      update public.igreja_analise_itens set situacao = 'analise', motivo = null, decidido_por = null, decidido_em = null
      where igreja_id = p_igreja_id and item = 'diretoria' and arquivado_em is null and situacao <> 'analise';
    end if;
  end if;

  if v_confere then
    perform interno.efeitos_do_documento(v_id);
    perform interno.efeitos_da_parcial(v_id);
  end if;
  return v_id;
end;
$$;


-- ---------------------------------------------------------------------
-- 7. Conferir o documento: a eleição parcial aceita faz os efeitos dela (a definição de 20261207120000)
-- ---------------------------------------------------------------------
create or replace function interno.conferir_documento_igreja(p_id uuid, p_aceito boolean, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := (select interno.minha_pessoa_id());
  v_doc public.igreja_documentos;
  v_proprio boolean;
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência conferem os documentos das igrejas.' using errcode = '42501';
  end if;
  select * into v_doc from public.igreja_documentos where id = p_id and arquivado_em is null for update;
  if not found then
    raise exception 'Documento não encontrado.' using errcode = 'P0001';
  end if;
  v_proprio := v_doc.enviado_por = v_eu;
  if v_proprio and (v_doc.canal is not null
                    or exists (select 1 from public.igrejas g
                               where g.id = v_doc.igreja_id and g.cadastro = 'em_analise' and g.cadastrada_por = v_eu)) then
    raise exception 'Ninguém confere o documento que ele mesmo mandou pela Minha igreja. Lançado pela ficha da igreja, no módulo Igrejas, ele já entra conferido.' using errcode = '42501';
  end if;
  if v_doc.situacao <> 'pendente' then
    raise exception 'Este documento já foi conferido.' using errcode = 'P0001';
  end if;
  if p_aceito is null then
    raise exception 'Diga se o documento foi aceito.' using errcode = 'P0001';
  end if;
  if not p_aceito and coalesce(trim(p_motivo), '') = '' then
    raise exception 'Para recusar, diga o motivo (ex.: ilegível, de outra igreja).' using errcode = 'P0001';
  end if;
  update public.igreja_documentos
  set situacao = case when p_aceito then 'conferido' else 'recusado' end::public.situacao_documento_igreja,
      motivo_recusa = case when p_aceito then null else trim(p_motivo) end,
      conferido_por = v_eu, conferido_em = now(),
      motivo_conferencia = case when v_proprio
                                then 'Lançado pela secretaria/presidência pela tela de antes de 07/12/2026; conferido por quem lançou.' end
  where id = p_id;
  if p_aceito then
    perform interno.efeitos_do_documento(p_id);
    perform interno.efeitos_da_parcial(p_id);
  end if;
end;
$$;


-- ---------------------------------------------------------------------
-- 8. Acrescentar cargos à mesma ata (o que faltou) e conferi-los
-- ---------------------------------------------------------------------
-- p_dados: { diretoria: [{cargo, pessoa_id | nome, inicio, fim}], partes: [{caminho, nome, tamanho}] (opcional),
--            pela_secretaria: true | false }. Devolve quantos cargos entraram.
create function interno.acrescentar_cargos(p_documento_id uuid, p_dados jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := (select interno.minha_pessoa_id());
  v_ata public.igreja_documentos;
  v_igreja public.igrejas;
  v_diretoria jsonb := p_dados -> 'diretoria';
  v_partes jsonb := coalesce(p_dados -> 'partes', '[]'::jsonb);
  v_pela boolean;
  v_membro jsonb;
  v_parte jsonb;
  v_caminho text;
  v_tamanho bigint;
  v_inicio date;
  v_fim date;
  v_pessoa uuid;
  v_ordem integer;
  v_ordem_parte integer;
  v_n integer;
  v_cargos text;
begin
  -- quem chama, antes de travar a linha da ata (m6 do portão); a mesma resposta para a ata que não existe e a de outra
  -- igreja
  select * into v_ata from public.igreja_documentos where id = p_documento_id and arquivado_em is null;
  if v_eu is null or not found or not interno.cuido_da_igreja(v_ata.igreja_id) then
    raise exception 'Só o presidente da igreja, a secretaria ou a presidência acrescentam cargos à ata dela.' using errcode = '42501';
  end if;
  select * into v_ata from public.igreja_documentos where id = p_documento_id and arquivado_em is null for update;
  if not found then
    raise exception 'Só o presidente da igreja, a secretaria ou a presidência acrescentam cargos à ata dela.' using errcode = '42501';
  end if;
  if p_dados is null or jsonb_typeof(p_dados -> 'pela_secretaria') is distinct from 'boolean' then
    raise exception 'Diga se o cargo é lançado pela ficha da igreja (sim ou não).' using errcode = 'P0001';
  end if;
  v_pela := (p_dados -> 'pela_secretaria')::boolean;
  if v_pela and not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência lançam o cargo pela ficha da igreja.' using errcode = '42501';
  end if;
  if v_ata.tipo <> 'ata_diretoria' or v_ata.recompoe_id is not null or v_ata.situacao <> 'conferido'
     or v_ata.valido_ate is null or v_ata.valido_ate < current_date then
    raise exception 'Os cargos se acrescentam à ata da diretoria já conferida e ainda em vigor (ou à da próxima diretoria).' using errcode = 'P0001';
  end if;
  select * into v_igreja from public.igrejas where id = v_ata.igreja_id and arquivado_em is null;
  if not found then
    raise exception 'Igreja não encontrada.' using errcode = 'P0001';
  end if;

  if v_diretoria is null or jsonb_typeof(v_diretoria) <> 'array' or jsonb_array_length(v_diretoria) not between 1 and 30 then
    raise exception 'Informe de 1 a 30 cargos para acrescentar à ata.' using errcode = 'P0001';
  end if;
  v_n := jsonb_array_length(v_diretoria);
  if (select count(*) from public.igreja_diretoria g
      where g.documento_id = v_ata.id and g.arquivado_em is null and coalesce(g.conferencia, 'conferido') <> 'recusado') + v_n > 30 then
    raise exception 'A ata fica com no máximo 30 cargos.' using errcode = 'P0001';
  end if;
  select coalesce(max(g.ordem), 0) into v_ordem from public.igreja_diretoria g where g.documento_id = v_ata.id;
  if v_ordem + v_n > 200 then
    raise exception 'Esta ata já recebeu cargos demais. Fale com a secretaria.' using errcode = 'P0001';
  end if;

  for v_membro in select * from jsonb_array_elements(v_diretoria) loop
    begin
      v_inicio := (v_membro ->> 'inicio')::date;
      v_fim := (v_membro ->> 'fim')::date;
      v_pessoa := nullif(v_membro ->> 'pessoa_id', '')::uuid;
    exception when others then
      raise exception 'As datas do mandato (ou o ministro) estão num formato inválido.' using errcode = 'P0001';
    end;
    if length(trim(coalesce(v_membro ->> 'cargo', ''))) < 2 then
      raise exception 'Cada linha precisa do nome do cargo.' using errcode = 'P0001';
    end if;
    if v_inicio is null or v_fim is null then
      raise exception 'Cada cargo precisa da posse e do fim do mandato: não existe mandato sem prazo nem vitalício.' using errcode = 'P0001';
    end if;
    if v_fim <= v_inicio then
      raise exception 'O fim do mandato vem depois da posse.' using errcode = 'P0001';
    end if;
    if v_fim > (v_inicio + interval '20 years')::date then
      raise exception 'Mandato de mais de 20 anos não é aceito: confira no estatuto e na ata o tempo de cada cargo.' using errcode = 'P0001';
    end if;
    if v_inicio < v_ata.valido_de or v_inicio > v_ata.valido_ate then
      raise exception 'A posse do cargo acrescentado fica dentro do mandato da ata (de % a %).',
        to_char(v_ata.valido_de, 'DD/MM/YYYY'), to_char(v_ata.valido_ate, 'DD/MM/YYYY') using errcode = 'P0001';
    end if;
    if v_fim < current_date then
      raise exception 'O mandato deste cargo já terminou: só entra na diretoria o cargo que ainda vale.' using errcode = 'P0001';
    end if;
    if v_pessoa is not null and not interno.associado_ativo(v_pessoa) then
      raise exception 'O cargo ligado a um ministro precisa ser de um ministro associado ativo.' using errcode = 'P0001';
    end if;
    if v_pessoa is null and length(trim(coalesce(v_membro ->> 'nome', ''))) < 5 then
      raise exception 'Escreva o nome completo de quem ocupa cada cargo (ou escolha um ministro associado).' using errcode = 'P0001';
    end if;
  end loop;

  -- a página que faltou (opcional): mais uma parte da mesma ata
  if jsonb_typeof(v_partes) <> 'array' then
    raise exception 'As páginas da ata vieram num formato inválido.' using errcode = 'P0001';
  end if;
  select coalesce(max(x.ordem), 0) into v_ordem_parte
  from public.igreja_documento_partes x where x.documento_id = v_ata.id and x.arquivado_em is null;
  if v_ordem_parte + jsonb_array_length(v_partes) > 20 then
    raise exception 'A ata fica com no máximo 20 partes.' using errcode = 'P0001';
  end if;
  for v_parte in select * from jsonb_array_elements(v_partes) loop
    v_caminho := v_parte ->> 'caminho';
    if v_caminho is null or v_caminho !~ ('^' || v_ata.igreja_id::text || '/[A-Za-z0-9_-][A-Za-z0-9._-]{0,99}$') then
      raise exception 'Cada arquivo precisa estar na pasta da igreja.' using errcode = 'P0001';
    end if;
    begin
      v_tamanho := nullif(v_parte ->> 'tamanho', '')::bigint;
    exception when others then
      v_tamanho := -1;
    end;
    if v_tamanho is not null and (v_tamanho < 1 or v_tamanho > 26214400) then
      raise exception 'Cada arquivo pode ter até 25 MB. Mande o documento em partes.' using errcode = 'P0001';
    end if;
    if exists (select 1 from public.igreja_documento_partes x where x.arquivo_caminho = v_caminho) then
      raise exception 'Este arquivo já foi usado em outro documento.' using errcode = 'P0001';
    end if;
  end loop;
  if (select count(distinct x ->> 'caminho') from jsonb_array_elements(v_partes) x) <> jsonb_array_length(v_partes) then
    raise exception 'O mesmo arquivo foi mandado duas vezes.' using errcode = 'P0001';
  end if;
  for v_parte in select * from jsonb_array_elements(v_partes) loop
    v_ordem_parte := v_ordem_parte + 1;
    insert into public.igreja_documento_partes (documento_id, ordem, arquivo_caminho, nome_arquivo, tamanho, acrescentada_em)
    values (v_ata.id, v_ordem_parte, v_parte ->> 'caminho', left(nullif(trim(v_parte ->> 'nome'), ''), 200),
            nullif(v_parte ->> 'tamanho', '')::bigint, now());
  end loop;

  for v_membro in select * from jsonb_array_elements(v_diretoria) loop
    v_ordem := v_ordem + 1;
    v_pessoa := nullif(v_membro ->> 'pessoa_id', '')::uuid;
    insert into public.igreja_diretoria (igreja_id, documento_id, ordem, cargo, pessoa_id, nome, inicio, fim,
                                         acrescentado_em, acrescentado_por, conferencia, conferido_por, conferido_em)
    values (v_ata.igreja_id, v_ata.id, v_ordem, left(trim(v_membro ->> 'cargo'), 80), v_pessoa,
            left(coalesce((select p.nome from public.pessoas p where p.id = v_pessoa), trim(v_membro ->> 'nome')), 200),
            (v_membro ->> 'inicio')::date, (v_membro ->> 'fim')::date,
            now(), v_eu, case when v_pela then 'conferido' else 'pendente' end,
            case when v_pela then v_eu end, case when v_pela then now() end);
  end loop;

  if v_pela then
    -- pela ficha da igreja, entra já conferido: a validade pode encurtar (o menor mandato), e quem preside fica sabendo
    perform interno.recalcular_validade_da_ata(v_ata.id);
    select string_agg(x ->> 'cargo', ', ') into v_cargos from jsonb_array_elements(v_diretoria) x;
    perform interno.notificar(
      interno.pastores_da_igreja(v_ata.igreja_id), 'documentos', 'Cargos acrescentados à diretoria',
      v_igreja.nome || ': a secretaria acrescentou à ata de ' || to_char(v_ata.valido_de, 'DD/MM/YYYY') || ' ' || v_cargos || '.',
      '/minha-igreja/diretoria', 'igreja-dir:' || v_ata.id || ':' || to_char(now(), 'YYYYMMDDHH24MISSUS') || ':lancado', false, now());
  end if;
  return v_n;
end;
$$;

-- A secretaria (ou a presidência) confere, pela ata que já está lá, os cargos acrescentados que ela VIU na página
-- (p_cargos, os ids da lista): o cargo acrescentado depois de a página abrir continua esperando (M1 do portão de
-- 09/12/2026). Se um dos vistos já foi conferido ou saiu, nada muda: ela abre a página de novo.
create function interno.conferir_cargos_acrescentados(p_documento_id uuid, p_cargos uuid[], p_aceito boolean, p_motivo text)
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
    -- a página que veio junto com os cargos recusados sai da ata (fica guardada, arquivada)
    update public.igreja_documento_partes set arquivado_em = now()
    where documento_id = v_ata.id and arquivado_em is null and acrescentada_em = any (v_instantes);
    perform interno.notificar(
      v_quem, 'documentos', 'Cargos da diretoria voltaram da conferência',
      v_igreja.nome || ': ' || left(trim(p_motivo), 500) || '. A ata e os outros cargos não mudam: corrija na Diretoria da Minha igreja.',
      '/minha-igreja/diretoria', 'igreja-dir:' || v_ata.id || ':' || to_char(now(), 'YYYYMMDDHH24MISSUS') || ':recusados', false, now());
  end if;
end;
$$;


-- ---------------------------------------------------------------------
-- 9. O aviso do documento recusado: a eleição parcial volta para a Diretoria (a definição de 20261126150000, só com o link)
-- ---------------------------------------------------------------------
create or replace function interno.notificar_documento_igreja()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_igreja public.igrejas;
  v_quem uuid[];
  v_s jsonb;
  v_ate text;
begin
  if new.situacao <> 'recusado' or old.situacao = 'recusado' then
    return null;
  end if;
  select * into v_igreja from public.igrejas where id = new.igreja_id;
  if v_igreja.cadastro = 'em_analise' then
    v_quem := array_remove(array[v_igreja.cadastrada_por], null);
  else
    v_quem := interno.pastores_da_igreja(new.igreja_id) || array_remove(array[new.enviado_por], null);
    v_s := interno.situacao_igreja(new.igreja_id);
    if v_s ->> 'situacao' = 'suspensa' and not coalesce((v_s ->> 'perfil_bloqueado')::boolean, false)
       and v_s ->> 'prazo_ate' is not null then
      v_ate := to_char((v_s ->> 'prazo_ate')::date, 'DD/MM/YYYY');
    end if;
  end if;
  perform interno.notificar(
    v_quem, 'documentos', 'Um documento voltou da conferência',
    v_igreja.nome || ': ' || coalesce(new.motivo_recusa, 'veja o motivo') || '. Mande o documento de novo'
      || coalesce(' até ' || v_ate, '') || '.',
    case when v_igreja.cadastro = 'em_analise' then '/cadastrar-minha-igreja'
         when new.recompoe_id is not null then '/minha-igreja/diretoria'
         else '/minha-igreja/documentos' end,
    'igreja-doc:' || new.id || ':recusado', false, now());
  return null;
end;
$$;


-- ---------------------------------------------------------------------
-- 10. Quem chama o quê (ninguém recebe DELETE; o visitante não chama nada daqui)
-- ---------------------------------------------------------------------
create function public.salvar_mandato_do_estatuto(p_igreja_id uuid, p_anos integer)
returns void language sql security invoker set search_path = '' as $$
  select interno.salvar_mandato_do_estatuto(p_igreja_id, p_anos);
$$;
create function public.acrescentar_cargos(p_documento_id uuid, p_dados jsonb)
returns integer language sql security invoker set search_path = '' as $$
  select interno.acrescentar_cargos(p_documento_id, p_dados);
$$;
create function public.conferir_cargos_acrescentados(p_documento_id uuid, p_cargos uuid[], p_aceito boolean, p_motivo text)
returns void language sql security invoker set search_path = '' as $$
  select interno.conferir_cargos_acrescentados(p_documento_id, p_cargos, p_aceito, p_motivo);
$$;

-- os ajudantes que só as outras funções do banco chamam (como dono) ficam fechados
revoke all on function interno.recalcular_validade_da_ata(uuid) from public;
revoke all on function interno.efeitos_da_parcial(uuid) from public;
revoke all on function interno.cargo_de_presidente(text) from public;
-- as internas que as públicas chamam
revoke all on function interno.salvar_mandato_do_estatuto(uuid, integer) from public;
grant execute on function interno.salvar_mandato_do_estatuto(uuid, integer) to authenticated;
revoke all on function interno.acrescentar_cargos(uuid, jsonb) from public;
grant execute on function interno.acrescentar_cargos(uuid, jsonb) to authenticated;
revoke all on function interno.conferir_cargos_acrescentados(uuid, uuid[], boolean, text) from public;
grant execute on function interno.conferir_cargos_acrescentados(uuid, uuid[], boolean, text) to authenticated;

revoke all on function public.salvar_mandato_do_estatuto(uuid, integer) from public, anon;
grant execute on function public.salvar_mandato_do_estatuto(uuid, integer) to authenticated;
revoke all on function public.acrescentar_cargos(uuid, jsonb) from public, anon;
grant execute on function public.acrescentar_cargos(uuid, jsonb) to authenticated;
revoke all on function public.conferir_cargos_acrescentados(uuid, uuid[], boolean, text) from public, anon;
grant execute on function public.conferir_cargos_acrescentados(uuid, uuid[], boolean, text) to authenticated;
