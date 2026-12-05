-- =====================================================================
-- FASE 5.5 — "PRESIDENTE DA IGREJA", NÃO "PASTOR PRESIDENTE" (decisão do presidente do COMEP, 04/12/2026)
--
-- O COMEP é o Conselho de MINISTROS Evangélicos de Parauapebas, não um conselho de pastores. Em todo texto que uma
-- pessoa lê, "pastor presidente" passa a ser "presidente da igreja" ("Pastor e diretoria" passa a ser "Presidente e
-- diretoria"). Aqui mudam as mensagens que vêm do banco: os erros das funções, os avisos do sino e a função que a
-- credencial mostra para quem preside a igreja sem outra função escrita.
--
-- O que NÃO muda:
--   - o título ministerial "Pastor(a)" (a tabela titulos_ministeriais fica como está);
--   - os nomes internos (a coluna pastor_presidente, a função tornar_pastor_presidente, interno.pastores_da_igreja,
--     os nomes das políticas) e os comentários;
--   - o termo de uso de dados já publicado (versão 1): publicada, a versão não muda; a troca, se a diretoria quiser,
--     vai numa versão nova, pela tela do termo, e todos aceitam de novo;
--   - os avisos que já foram mandados (o histórico do sino guarda o que foi dito).
--
-- Cada função abaixo é a definição MAIS RECENTE dela (a migração de origem está no comentário), só com os textos
-- trocados: a lógica é a mesma. "create or replace" mantém as permissões. Nenhuma tabela nova; nada se apaga.
-- =====================================================================

-- interno.proteger_igreja — a definição de 20261119100100_regularizacao_igrejas.sql, só com os textos trocados.
create or replace function interno.proteger_igreja()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Manutenção pelo dono do banco (sem login) e secretaria/presidência: sem restrição
  if (select auth.uid()) is null or (select interno.tenho_perfil('secretaria', 'presidencia')) then
    return new;
  end if;
  -- o pastor corrige a igreja que ele cadastrou, enquanto ela está em análise (só pela função corrigir_cadastro_igreja)
  if old.cadastro = 'em_analise' and new.cadastro = 'em_analise' and old.cadastrada_por = (select interno.minha_pessoa_id())
     and new.cadastrada_por is not distinct from old.cadastrada_por and new.arquivado_em is not distinct from old.arquivado_em then
    return new;
  end if;
  if new.nome is distinct from old.nome
     or new.denominacao_id is distinct from old.denominacao_id
     or new.cnpj is distinct from old.cnpj
     or new.presidente_nome is distinct from old.presidente_nome
     or new.arquivado_em is distinct from old.arquivado_em
     or new.natureza_juridica is distinct from old.natureza_juridica
     or new.natureza_prazo is distinct from old.natureza_prazo
     or new.fundada_em is distinct from old.fundada_em
     or new.cadastro is distinct from old.cadastro
     or new.cadastrada_por is distinct from old.cadastrada_por then
    raise exception 'O presidente da igreja atualiza só o contato dela (endereço, bairro, CEP, telefone, e-mail, site, convenção, sigla e membros). O resto é com a secretaria.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

-- interno.validar_vinculo_igreja — a definição de 20261119100100_regularizacao_igrejas.sql, só com os textos trocados.
create or replace function interno.validar_vinculo_igreja()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cadastro text;
begin
  if new.fim is not null or new.arquivado_em is not null then
    return new;
  end if;
  select cadastro into v_cadastro from public.igrejas where id = new.igreja_id;
  if v_cadastro = 'em_analise' then
    raise exception 'A igreja ainda está em análise pela secretaria.' using errcode = 'P0001';
  end if;
  if new.pastor_presidente and v_cadastro = 'sem_registro' then
    raise exception 'Igreja sem registro não tem presidente marcado no COMEP: sem ata, não há mandato que o justifique.'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- interno.tornar_pastor_presidente — a definição de 20261119100100_regularizacao_igrejas.sql, só com os textos trocados.
create or replace function interno.tornar_pastor_presidente(p_pessoa_id uuid, p_igreja_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_atual public.vinculos_igreja;
begin
  if not interno.associado_ativo(p_pessoa_id) then
    raise exception 'O presidente da igreja precisa ser um ministro associado ativo.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.vinculos_igreja v
             where v.igreja_id = p_igreja_id and v.pastor_presidente and v.fim is null and v.arquivado_em is null
               and v.pessoa_id <> p_pessoa_id) then
    raise exception 'A igreja já tem um presidente marcado.' using errcode = 'P0001';
  end if;
  select * into v_atual from public.vinculos_igreja v
  where v.pessoa_id = p_pessoa_id and v.fim is null and v.arquivado_em is null;
  if found and v_atual.igreja_id = p_igreja_id then
    update public.vinculos_igreja set pastor_presidente = true where id = v_atual.id;
    return;
  end if;
  if found and v_atual.pastor_presidente then
    raise exception 'Ele já é presidente da igreja "%". A troca se faz primeiro na ficha dele.',
      (select g.nome from public.igrejas g where g.id = v_atual.igreja_id) using errcode = 'P0001';
  end if;
  if found then
    update public.vinculos_igreja set fim = greatest(current_date, coalesce(inicio, current_date)) where id = v_atual.id;
  end if;
  insert into public.vinculos_igreja (pessoa_id, igreja_id, funcao, inicio, pastor_presidente)
  values (p_pessoa_id, p_igreja_id, 'Presidente da igreja', current_date, true);
end;
$$;

-- interno.cadastrar_igreja — a definição de 20261119100100_regularizacao_igrejas.sql, só com os textos trocados.
create or replace function interno.cadastrar_igreja(p_dados jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.igrejas;
  v_registro boolean;
  v_presidente uuid;
  v_id uuid;
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência cadastram as igrejas.' using errcode = '42501';
  end if;
  begin
    v_registro := coalesce((p_dados ->> 'tem_registro')::boolean, true);
    v_presidente := nullif(p_dados ->> 'presidente_id', '')::uuid;
  exception when others then
    raise exception 'Dados do cadastro inválidos.' using errcode = 'P0001';
  end;
  v := interno.dados_da_igreja(p_dados, v_registro);
  if not v_registro and v_presidente is not null then
    raise exception 'Igreja sem registro não tem presidente marcado no COMEP: sem ata, não há mandato que o justifique.' using errcode = 'P0001';
  end if;
  perform interno.conferir_repetidos_igreja(v.cnpj, v.sigla, null);
  if v_presidente is not null then
    v.presidente_nome := coalesce(v.presidente_nome, (select p.nome from public.pessoas p where p.id = v_presidente));
  end if;
  insert into public.igrejas (nome, sigla, denominacao_id, cnpj, natureza_juridica, fundada_em, membros, endereco, bairro_id,
                              cep, telefone, email, site, convencao, presidente_nome, cadastro)
  values (v.nome, v.sigla, v.denominacao_id, v.cnpj, v.natureza_juridica, v.fundada_em, v.membros, v.endereco, v.bairro_id,
          v.cep, v.telefone, v.email, v.site, v.convencao, v.presidente_nome,
          case when v_registro then 'completo' else 'sem_registro' end)
  returning id into v_id;
  if v_presidente is not null then
    perform interno.tornar_pastor_presidente(v_presidente, v_id);
  end if;
  return v_id;
end;
$$;

-- interno.pedir_cadastro_igreja — a definição de 20261119100100_regularizacao_igrejas.sql, só com os textos trocados.
create or replace function interno.pedir_cadastro_igreja(p_dados jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := (select interno.minha_pessoa_id());
  v public.igrejas;
  v_id uuid;
begin
  if v_eu is null or not interno.associado_ativo(v_eu) then
    raise exception 'Só o ministro associado cadastra a própria igreja.' using errcode = '42501';
  end if;
  if exists (select 1 from public.vinculos_igreja vi
             where vi.pessoa_id = v_eu and vi.pastor_presidente and vi.fim is null and vi.arquivado_em is null) then
    raise exception 'Você já é presidente de uma igreja no COMEP.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.igrejas g where g.cadastrada_por = v_eu and g.cadastro = 'em_analise' and g.arquivado_em is null) then
    raise exception 'Você já tem uma igreja esperando a secretaria.' using errcode = 'P0001';
  end if;
  v := interno.dados_da_igreja(p_dados, true);
  perform interno.conferir_repetidos_igreja(v.cnpj, v.sigla, null);
  insert into public.igrejas (nome, sigla, denominacao_id, cnpj, natureza_juridica, fundada_em, membros, endereco, bairro_id,
                              cep, telefone, email, site, convencao, presidente_nome, cadastro, cadastrada_por)
  values (v.nome, v.sigla, v.denominacao_id, v.cnpj, v.natureza_juridica, v.fundada_em, v.membros, v.endereco, v.bairro_id,
          v.cep, v.telefone, v.email, v.site, v.convencao, (select p.nome from public.pessoas p where p.id = v_eu),
          'em_analise', v_eu)
  returning id into v_id;
  insert into public.igreja_analise_itens (igreja_id, item)
  select v_id, x from unnest(array['dados', 'endereco', 'diretoria']) x;
  return v_id;
end;
$$;

-- interno.conferir_item_igreja — a definição de 20261119100100_regularizacao_igrejas.sql, só com os textos trocados.
create or replace function interno.conferir_item_igreja(p_igreja_id uuid, p_item text, p_aprovar boolean, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_igreja public.igrejas;
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência conferem a igreja nova.' using errcode = '42501';
  end if;
  select * into v_igreja from public.igrejas where id = p_igreja_id and arquivado_em is null for update;
  if not found or v_igreja.cadastro <> 'em_analise' then
    raise exception 'A igreja não está em análise.' using errcode = 'P0001';
  end if;
  if v_igreja.cadastrada_por = (select interno.minha_pessoa_id()) then
    raise exception 'Ninguém confere a igreja que ele mesmo cadastrou.' using errcode = '42501';
  end if;
  if p_item is null or p_item not in ('dados', 'endereco', 'diretoria') then
    raise exception 'Item da conferência inválido.' using errcode = 'P0001';
  end if;
  if p_aprovar is null then
    raise exception 'Diga se o item foi aprovado.' using errcode = 'P0001';
  end if;
  if not p_aprovar and coalesce(trim(p_motivo), '') = '' then
    raise exception 'Para recusar, diga o motivo: ele volta para quem cadastrou.' using errcode = 'P0001';
  end if;
  if p_item = 'diretoria' and p_aprovar and not exists (
    select 1 from public.igreja_documentos d join public.igreja_diretoria g on g.documento_id = d.id
    where d.igreja_id = p_igreja_id and d.tipo = 'ata_diretoria' and d.arquivado_em is null and d.situacao <> 'recusado'
  ) then
    raise exception 'A igreja ainda não mandou a ata com a diretoria.' using errcode = 'P0001';
  end if;
  update public.igreja_analise_itens
  set situacao = case when p_aprovar then 'aprovado' else 'recusado' end,
      motivo = case when p_aprovar then null else left(trim(p_motivo), 500) end,
      decidido_por = (select interno.minha_pessoa_id()), decidido_em = now()
  where igreja_id = p_igreja_id and item = p_item and arquivado_em is null;
end;
$$;

-- interno.salvar_filial — a definição de 20261119100100_regularizacao_igrejas.sql, só com os textos trocados.
create or replace function interno.salvar_filial(p_id uuid, p_igreja_id uuid, p_dados jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tipo text := nullif(p_dados ->> 'tipo', '');
  v_nome text := nullif(trim(p_dados ->> 'nome'), '');
  v_bairro uuid;
  v_responsavel uuid;
  v_lat numeric;
  v_lon numeric;
  v_id uuid;
begin
  if p_id is not null then
    select f.igreja_id into p_igreja_id from public.igreja_filiais f where f.id = p_id and f.arquivado_em is null;
    if not found then
      raise exception 'Filial não encontrada.' using errcode = 'P0001';
    end if;
  end if;
  if not ((select interno.tenho_perfil('secretaria', 'presidencia')) or p_igreja_id in (select interno.igrejas_que_presido())) then
    raise exception 'Só o presidente da igreja (regular), a secretaria ou a presidência cuidam das filiais.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.igrejas g where g.id = p_igreja_id and g.arquivado_em is null and g.cadastro = 'completo') then
    raise exception 'Só a igreja com registro tem filiais no COMEP.' using errcode = 'P0001';
  end if;
  begin
    v_bairro := nullif(p_dados ->> 'bairro_id', '')::uuid;
    v_responsavel := nullif(p_dados ->> 'responsavel_id', '')::uuid;
    v_lat := nullif(p_dados ->> 'latitude', '')::numeric;
    v_lon := nullif(p_dados ->> 'longitude', '')::numeric;
  exception when others then
    raise exception 'O bairro, o responsável ou a localização estão num formato inválido.' using errcode = 'P0001';
  end;
  if v_tipo is null or v_tipo not in ('congregacao', 'ponto_de_culto', 'celula') then
    raise exception 'Escolha o tipo: congregação, ponto de culto ou célula.' using errcode = 'P0001';
  end if;
  if v_nome is null or length(v_nome) not between 3 and 120 then
    raise exception 'Informe o nome da filial.' using errcode = 'P0001';
  end if;
  if v_bairro is not null and not exists (select 1 from public.bairros b where b.id = v_bairro and b.arquivado_em is null) then
    raise exception 'Bairro não encontrado.' using errcode = 'P0001';
  end if;
  -- o COMEP cuida de ministros, não de membros: o responsável é ministro associado da igreja (ou fica sem responsável)
  if v_responsavel is not null and not exists (
    select 1 from public.vinculos_igreja vi
    join public.associados a on a.pessoa_id = vi.pessoa_id and a.arquivado_em is null and a.situacao = 'ativo'
    where vi.pessoa_id = v_responsavel and vi.igreja_id = p_igreja_id and vi.fim is null and vi.arquivado_em is null
  ) then
    raise exception 'O responsável precisa ser um ministro associado desta igreja. Se não houver, deixe sem responsável.' using errcode = 'P0001';
  end if;
  if (v_lat is null) <> (v_lon is null) or v_lat not between -90 and 90 or v_lon not between -180 and 180 then
    raise exception 'A localização não está certa. Cole de novo o link do Google Maps.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.igreja_filiais f where f.igreja_id = p_igreja_id and f.arquivado_em is null
               and lower(trim(f.nome)) = lower(v_nome) and f.id is distinct from p_id) then
    raise exception 'A igreja já tem uma filial com esse nome.' using errcode = 'P0001';
  end if;
  if p_id is null then
    insert into public.igreja_filiais (igreja_id, tipo, nome, bairro_id, responsavel_id, latitude, longitude)
    values (p_igreja_id, v_tipo, v_nome, v_bairro, v_responsavel, round(v_lat, 6), round(v_lon, 6))
    returning id into v_id;
    return v_id;
  end if;
  update public.igreja_filiais
  set tipo = v_tipo, nome = v_nome, bairro_id = v_bairro, responsavel_id = v_responsavel,
      latitude = round(v_lat, 6), longitude = round(v_lon, 6)
  where id = p_id;
  return p_id;
end;
$$;

-- interno.arquivar_filial — a definição de 20261119100100_regularizacao_igrejas.sql, só com os textos trocados.
create or replace function interno.arquivar_filial(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_igreja uuid;
begin
  select f.igreja_id into v_igreja from public.igreja_filiais f where f.id = p_id and f.arquivado_em is null;
  if not found then
    raise exception 'Filial não encontrada.' using errcode = 'P0001';
  end if;
  if not ((select interno.tenho_perfil('secretaria', 'presidencia')) or v_igreja in (select interno.igrejas_que_presido())) then
    raise exception 'Só o presidente da igreja (regular), a secretaria ou a presidência cuidam das filiais.' using errcode = '42501';
  end if;
  update public.igreja_filiais set arquivado_em = now() where id = p_id;
end;
$$;

-- interno.pedir_emprestimo — a definição de 20261119100100_regularizacao_igrejas.sql, só com os textos trocados.
create or replace function interno.pedir_emprestimo(p_dados jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := (select interno.minha_pessoa_id());
  v_config public.config_patrimonio;
  v_igreja uuid;
  v_evento uuid;
  v_retirada date;
  v_devolucao date;
  v_equipe boolean := interno.cuido_do_patrimonio();
  v_direto boolean := false;
  v_situacao text;
  v_id uuid;
  v_item jsonb;
  v_item_id uuid;
  v_qtd integer;
  v_falta text;
begin
  if v_eu is null then
    raise exception 'Entre no sistema para pedir.' using errcode = '42501';
  end if;
  begin
    v_igreja := nullif(p_dados ->> 'igreja_id', '')::uuid;
    v_evento := nullif(p_dados ->> 'evento_id', '')::uuid;
    v_retirada := (p_dados ->> 'retirada')::date;
    v_devolucao := (p_dados ->> 'devolucao')::date;
    v_direto := coalesce((p_dados ->> 'registrar_direto')::boolean, false);
  exception when others then
    raise exception 'Datas inválidas.' using errcode = 'P0001';
  end;
  select * into v_config from public.config_patrimonio where id;
  if v_retirada is null or v_devolucao is null or v_devolucao < v_retirada then
    raise exception 'Informe a retirada e a devolução (a devolução depois da retirada).' using errcode = 'P0001';
  end if;
  -- um pedido de cada vez na agenda (a reserva do evento já entra aprovada)
  perform pg_advisory_xact_lock(hashtext('comep: agenda do patrimônio'));
  if (v_igreja is null) = (v_evento is null) then
    raise exception 'O pedido é de uma igreja ou de um evento do COMEP.' using errcode = 'P0001';
  end if;
  -- registrar direto (já aprovado) é da secretaria e da presidência, que aprovam os pedidos
  if v_direto and not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Registrar o empréstimo direto é da secretaria ou da presidência.' using errcode = '42501';
  end if;
  if v_evento is not null then
    -- reserva para um evento do próprio COMEP: só quem cuida do patrimônio
    if not v_equipe then
      raise exception 'A reserva para os eventos do COMEP é da secretaria ou da presidência.' using errcode = '42501';
    end if;
    if not exists (select 1 from public.eventos where id = v_evento and arquivado_em is null and situacao in ('rascunho', 'publicado')) then
      raise exception 'Evento não encontrado (ou já realizado/cancelado).' using errcode = 'P0001';
    end if;
  else
    -- empréstimo à igreja: o presidente dela pede (ou a equipe, em nome da igreja)
    if not (v_igreja in (select interno.igrejas_que_presido()) or v_equipe) then
      raise exception 'Só o presidente da igreja (regular) pede os itens emprestados.' using errcode = '42501';
    end if;
    if not exists (select 1 from public.igrejas where id = v_igreja and arquivado_em is null) then
      raise exception 'Igreja não encontrada.' using errcode = 'P0001';
    end if;
    -- só a igreja regular: sem registro não há como fazer o contrato; suspensa, só depois de mandar o documento
    v_situacao := interno.situacao_igreja(v_igreja) ->> 'situacao';
    if v_situacao = 'sem_registro' then
      raise exception 'Igreja sem registro não pega empréstimos: sem CNPJ, não há como fazer o contrato.' using errcode = 'P0001';
    elsif v_situacao = 'em_analise' then
      raise exception 'A igreja ainda está em análise pela secretaria.' using errcode = 'P0001';
    elsif v_situacao <> 'regular' then
      raise exception 'A igreja está suspensa: os empréstimos voltam quando ela estiver regular.' using errcode = 'P0001';
    end if;
    if not coalesce((p_dados ->> 'aceite')::boolean, false) then
      raise exception 'Para pedir, aceite o termo de compromisso.' using errcode = 'P0001';
    end if;
    if v_config.exige_em_dia and not v_equipe and not interno.esta_em_dia(v_eu) then
      raise exception 'Para pedir, a sua contribuição precisa estar em dia.' using errcode = 'P0001';
    end if;
    if v_retirada < current_date + v_config.antecedencia_dias and not v_equipe then
      raise exception 'O pedido precisa de % dia(s) de antecedência.', v_config.antecedencia_dias using errcode = 'P0001';
    end if;
  end if;
  if v_retirada < current_date then
    raise exception 'A retirada não pode ser no passado.' using errcode = 'P0001';
  end if;
  if v_devolucao - v_retirada + 1 > v_config.prazo_maximo_dias then
    raise exception 'O empréstimo é de no máximo % dia(s).', v_config.prazo_maximo_dias using errcode = 'P0001';
  end if;
  if coalesce(length(trim(p_dados ->> 'finalidade')), 0) < 3 then
    raise exception 'Diga para que é (ex.: culto de aniversário da igreja).' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_dados -> 'itens') <> 'array' or jsonb_array_length(p_dados -> 'itens') = 0 then
    raise exception 'Escolha os itens.' using errcode = 'P0001';
  end if;

  insert into public.emprestimos (igreja_id, evento_id, solicitante_id, retirada, devolucao, finalidade, termo_texto, termo_aceito_em)
  values (v_igreja, v_evento, v_eu, v_retirada, v_devolucao, trim(p_dados ->> 'finalidade'),
          case when v_igreja is not null then v_config.texto_termo end, case when v_igreja is not null then now() end)
  returning id into v_id;
  for v_item in select * from jsonb_array_elements(p_dados -> 'itens') loop
    begin
      v_item_id := (v_item ->> 'item_id')::uuid;
      v_qtd := (v_item ->> 'quantidade')::integer;
    exception when others then
      raise exception 'Item ou quantidade inválidos.' using errcode = 'P0001';
    end;
    if v_qtd is null or v_qtd < 1 then
      raise exception 'A quantidade é pelo menos 1.' using errcode = 'P0001';
    end if;
    if not exists (select 1 from public.patrimonio_itens where id = v_item_id and arquivado_em is null and emprestavel) then
      raise exception 'Um dos itens não está disponível para empréstimo.' using errcode = 'P0001';
    end if;
    insert into public.emprestimo_itens (emprestimo_id, item_id, quantidade) values (v_id, v_item_id, v_qtd);
  end loop;
  -- já avisa se o período não tem o que foi pedido
  v_falta := interno.falta_no_periodo(v_id);
  if v_falta is not null then
    raise exception 'Não há o suficiente nesse período. %', v_falta using errcode = 'P0001';
  end if;
  -- a reserva para os eventos do COMEP e o empréstimo registrado direto pela secretaria já entram aprovados
  if v_evento is not null or v_direto then
    update public.emprestimos set situacao = 'aprovado', decidido_por = v_eu, decidido_em = now() where id = v_id;
  end if;
  return v_id;
end;
$$;

-- interno.registrar_documento_igreja — a definição de 20261114180000_igreja_instituicao.sql, só com os textos trocados.
create or replace function interno.registrar_documento_igreja(p_igreja_id uuid, p_tipo public.tipo_documento_igreja, p_caminho text, p_descricao text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not interno.cuido_da_igreja(p_igreja_id) then
    raise exception 'Só o presidente da igreja, a secretaria ou a presidência enviam os documentos dela.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.igrejas where id = p_igreja_id and arquivado_em is null) then
    raise exception 'Igreja não encontrada.' using errcode = 'P0001';
  end if;
  if p_tipo is null then
    raise exception 'Escolha o tipo do documento.' using errcode = 'P0001';
  end if;
  if p_caminho is null or p_caminho !~ ('^' || p_igreja_id::text || '/[A-Za-z0-9_-][A-Za-z0-9._-]{0,99}$') then
    raise exception 'O arquivo precisa estar na pasta da igreja.' using errcode = 'P0001';
  end if;
  if p_tipo = 'outro' and coalesce(trim(p_descricao), '') = '' then
    raise exception 'Diga que documento é este.' using errcode = 'P0001';
  end if;
  -- um em vigor por tipo: o anterior fica guardado (arquivado)
  if p_tipo <> 'outro' then
    update public.igreja_documentos set arquivado_em = now()
    where igreja_id = p_igreja_id and tipo = p_tipo and arquivado_em is null;
  end if;
  insert into public.igreja_documentos (igreja_id, tipo, descricao, arquivo_caminho, enviado_por)
  values (p_igreja_id, p_tipo, nullif(trim(p_descricao), ''), p_caminho, (select interno.minha_pessoa_id()))
  returning id into v_id;
  return v_id;
end;
$$;

-- interno.pedir_correcao — a definição de 20261114180000_igreja_instituicao.sql, só com os textos trocados.
create or replace function interno.pedir_correcao(p_pessoa_id uuid, p_texto text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := (select interno.minha_pessoa_id());
  v_igreja uuid;
  v_id uuid;
begin
  if v_eu is null then
    raise exception 'Entre no sistema para pedir a correção.' using errcode = '42501';
  end if;
  if not interno.associado_ativo(p_pessoa_id) then
    raise exception 'A correção é do cadastro de um associado ativo.' using errcode = 'P0001';
  end if;
  -- a igreja atual do ministro
  select v.igreja_id into v_igreja from public.vinculos_igreja v
  where v.pessoa_id = p_pessoa_id and v.fim is null and v.arquivado_em is null
  limit 1;
  if p_pessoa_id <> v_eu and (v_igreja is null or v_igreja not in (select interno.igrejas_que_presido())) then
    raise exception 'Só o próprio ministro ou o presidente da igreja dele pedem a correção.' using errcode = '42501';
  end if;
  if coalesce(length(trim(p_texto)), 0) < 5 then
    raise exception 'Diga o que precisa ser corrigido.' using errcode = 'P0001';
  end if;
  if (select count(*) from public.pedidos_correcao
      where pedido_por = v_eu and situacao = 'pendente' and arquivado_em is null) >= 20 then
    raise exception 'Há muitos pedidos esperando a secretaria. Aguarde a resposta dos anteriores.' using errcode = 'P0001';
  end if;
  insert into public.pedidos_correcao (pessoa_id, igreja_id, pedido_por, texto)
  values (p_pessoa_id, v_igreja, v_eu, trim(p_texto))
  returning id into v_id;
  return v_id;
end;
$$;

-- interno.salvar_diretoria_igreja — a definição de 20261114233000_revisao_fase5.sql, só com os textos trocados.
create or replace function interno.salvar_diretoria_igreja(p_igreja_id uuid, p_inicio date, p_fim date, p_membros jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_membro jsonb;
  v_quantos integer := 0;
begin
  if not interno.cuido_da_igreja(p_igreja_id) then
    raise exception 'Só o presidente da igreja, a secretaria ou a presidência mudam a diretoria dela.' using errcode = '42501';
  end if;
  -- uma gravação de cada vez por igreja (dois cliques não deixam duas diretorias)
  perform 1 from public.igrejas where id = p_igreja_id and arquivado_em is null for update;
  if not found then
    raise exception 'Igreja não encontrada.' using errcode = 'P0001';
  end if;
  if p_inicio is not null and p_fim is not null and p_fim < p_inicio then
    raise exception 'O fim do mandato vem depois do início.' using errcode = 'P0001';
  end if;
  if p_membros is null or jsonb_typeof(p_membros) <> 'array' or jsonb_array_length(p_membros) = 0
     or jsonb_array_length(p_membros) > 30 then
    raise exception 'Informe de 1 a 30 membros da diretoria (cargo e nome).' using errcode = 'P0001';
  end if;
  update public.igreja_diretoria set arquivado_em = now() where igreja_id = p_igreja_id and arquivado_em is null;
  for v_membro in select * from jsonb_array_elements(p_membros) loop
    if coalesce(trim(v_membro ->> 'cargo'), '') = '' or coalesce(trim(v_membro ->> 'nome'), '') = '' then
      raise exception 'Cada membro da diretoria precisa do cargo e do nome.' using errcode = 'P0001';
    end if;
    insert into public.igreja_diretoria (igreja_id, cargo, nome, inicio, fim)
    values (p_igreja_id, trim(v_membro ->> 'cargo'), trim(v_membro ->> 'nome'), p_inicio, p_fim);
    v_quantos := v_quantos + 1;
  end loop;
  return v_quantos;
end;
$$;

-- interno.enviar_documento_igreja — a definição de 20261126150100_documento_de_quem_preside.sql, só com os textos trocados.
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
  v_confere boolean;
  v_id uuid;
begin
  if v_eu is null or not interno.cuido_da_igreja(p_igreja_id) then
    raise exception 'Só o presidente da igreja, a secretaria ou a presidência mandam os documentos dela.' using errcode = '42501';
  end if;
  select * into v_igreja from public.igrejas where id = p_igreja_id and arquivado_em is null;
  if not found then
    raise exception 'Igreja não encontrada.' using errcode = 'P0001';
  end if;
  -- a secretaria e a presidência (que não presidem esta igreja) mandam já conferido, e podem registrar o histórico.
  -- "Presidir" é o vínculo de pastor presidente, com a igreja bloqueada ou não (S7-01), e a igreja em análise que
  -- ela mesma cadastrou: ninguém confere o documento que mandou.
  v_confere := (select interno.tenho_perfil('secretaria', 'presidencia'))
               and not exists (select 1 from public.vinculos_igreja v
                               where v.pessoa_id = v_eu and v.igreja_id = p_igreja_id and v.pastor_presidente
                                 and v.fim is null and v.arquivado_em is null)
               and not (v_igreja.cadastro = 'em_analise' and v_igreja.cadastrada_por is not distinct from v_eu);
  begin
    v_tipo := nullif(p_dados ->> 'tipo', '')::public.tipo_documento_igreja;
    v_de := nullif(p_dados ->> 'valido_de', '')::date;
    v_ate := nullif(p_dados ->> 'valido_ate', '')::date;
    v_muda := coalesce((p_dados ->> 'muda_natureza')::boolean, false);
  exception when others then
    raise exception 'O tipo do documento ou as datas estão num formato inválido.' using errcode = 'P0001';
  end;
  if v_tipo is null then
    raise exception 'Escolha o tipo do documento.' using errcode = 'P0001';
  end if;
  if v_tipo = 'outro' and coalesce(trim(p_dados ->> 'descricao'), '') = '' then
    raise exception 'Diga que documento é este.' using errcode = 'P0001';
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
      -- a ata vale do primeiro dia da diretoria até o MENOR mandato
      v_de := least(v_de, v_inicio);
      v_ate := least(v_ate, v_fim);
    end loop;
    if v_ate < current_date and not v_confere then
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

  -- o que esperava a conferência, do mesmo tipo e do mesmo período, é trocado pelo novo (e fica guardado)
  if v_tipo <> 'outro' then
    update public.igreja_documentos set arquivado_em = now()
    where igreja_id = p_igreja_id and tipo = v_tipo and situacao = 'pendente' and arquivado_em is null
      and coalesce(valido_de, date '1900-01-01') = coalesce(v_de, date '1900-01-01');
  end if;

  insert into public.igreja_documentos (igreja_id, tipo, descricao, arquivo_caminho, enviado_por, valido_de, valido_ate,
                                        natureza, muda_natureza, situacao, conferido_por, conferido_em)
  values (p_igreja_id, v_tipo, left(nullif(trim(p_dados ->> 'descricao'), ''), 300), v_partes -> 0 ->> 'caminho', v_eu,
          v_de, v_ate, v_natureza, v_muda,
          (case when v_confere then 'conferido' else 'pendente' end)::public.situacao_documento_igreja,
          case when v_confere then v_eu end, case when v_confere then now() end)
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
      insert into public.igreja_diretoria (igreja_id, documento_id, ordem, cargo, pessoa_id, nome, inicio, fim)
      values (p_igreja_id, v_id, v_ordem, left(trim(v_membro ->> 'cargo'), 80), v_pessoa,
              left(coalesce((select p.nome from public.pessoas p where p.id = v_pessoa), trim(v_membro ->> 'nome')), 200),
              (v_membro ->> 'inicio')::date, (v_membro ->> 'fim')::date);
    end loop;
    -- a igreja em análise mandou a diretoria de novo: o item volta para a secretaria
    if v_igreja.cadastro = 'em_analise' then
      update public.igreja_analise_itens set situacao = 'analise', motivo = null, decidido_por = null, decidido_em = null
      where igreja_id = p_igreja_id and item = 'diretoria' and arquivado_em is null and situacao <> 'analise';
    end if;
  end if;

  if v_confere then
    perform interno.efeitos_do_documento(v_id);
  end if;
  return v_id;
end;
$$;

-- interno.dados_credenciais — a definição de 20261126150000_regras_regularizacao.sql, só com os textos trocados.
create or replace function interno.dados_credenciais(p_pessoas uuid[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := (select interno.minha_pessoa_id());
  v_diretoria boolean := (select interno.tenho_perfil('secretaria', 'presidencia'));
  v_ids uuid[];
  v_pessoa uuid;
  v_lista jsonb := '[]'::jsonb;
  v_item jsonb;
  v_codigo text;
  v_credencial public.credenciais;
  v_config public.config_credencial;
  v_ativos public.credencial_modelos[] := interno.modelos_ativos();
  v_modelo uuid;
  v_usados uuid[] := '{}';
begin
  if v_eu is null then
    raise exception 'Entre no sistema para ver a credencial.' using errcode = '42501';
  end if;
  if p_pessoas is null or array_ndims(p_pessoas) <> 1 or cardinality(p_pessoas) not between 1 and 500 then
    raise exception 'Escolha de 1 a 500 credenciais.' using errcode = 'P0001';
  end if;
  -- sem repetir e sem vazios, na ordem pedida
  v_ids := array(
    select x from unnest(p_pessoas) with ordinality as t(x, n) where x is not null group by x order by min(n)
  );
  foreach v_pessoa in array v_ids loop
    if v_pessoa <> v_eu and not v_diretoria then
      raise exception 'Só a secretaria ou a presidência veem a credencial de outra pessoa.' using errcode = '42501';
    end if;
  end loop;
  select * into v_config from public.config_credencial where id;

  -- cria as credenciais que faltam em ordem fixa (duas telas ao mesmo tempo não se travam)
  for v_pessoa in
    select x from unnest(v_ids) x
    where exists (select 1 from public.associados a where a.pessoa_id = x and a.arquivado_em is null and a.situacao = 'ativo')
    order by x
  loop
    perform interno.codigo_credencial(v_pessoa);
  end loop;

  foreach v_pessoa in array v_ids loop
    select jsonb_build_object(
      'pessoa_id', v.pessoa_id,
      'nome', v.nome,
      'cpf', p.cpf,
      'nome_pai', p.nome_pai,
      'nome_mae', p.nome_mae,
      'numero_registro', v.numero_registro,
      'admitido_em', v.admitido_em,
      'titulo', v.titulo,
      'funcao', coalesce(v.funcao, case when v.pastor_presidente then 'Presidente da igreja' end),
      'igreja', v.igreja,
      'igreja_sigla', i.sigla,
      'igreja_cnpj', i.cnpj,
      'foto_caminho', p.foto_caminho,
      'em_dia', interno.esta_em_dia(v.pessoa_id),
      'jubilado', v.jubilado,
      'pendencias', coalesce(pc.pendencias, '{}'::text[]),
      'cargo', (select m.cargo from public.mandatos m
                where m.pessoa_id = v.pessoa_id and m.arquivado_em is null
                  and m.inicio <= current_date and interno.fim_efetivo(m) >= current_date
                order by m.inicio desc limit 1),
      'readequacao', coalesce(i.cadastro = 'sem_registro', false),
      'prazo_readequacao', case when i.cadastro = 'sem_registro' then interno.prazo_readequacao(i.id) end,
      'denominacao_logotipo', dn.logotipo
    )
    into v_item
    from public.vw_associados v
    join public.associados a on a.id = v.id
    join public.pessoas p on p.id = v.pessoa_id
    left join public.igrejas i on i.id = v.igreja_id
    left join public.denominacoes dn on dn.id = i.denominacao_id and dn.arquivado_em is null
    left join public.vw_pendencias_credencial pc on pc.associado_id = v.id
    where v.pessoa_id = v_pessoa and v.situacao = 'ativo' and a.arquivado_em is null;
    if v_item is not null then
      v_codigo := interno.codigo_credencial(v_pessoa);
      select * into v_credencial from public.credenciais where codigo = v_codigo;
      v_modelo := interno.escolher_modelo(interno.contexto_credencial(v_pessoa, current_date), v_ativos, current_date);
      if v_modelo is not null and not (v_modelo = any (v_usados)) then
        v_usados := v_usados || v_modelo;
      end if;
      v_item := v_item || jsonb_build_object(
        'codigo', v_credencial.codigo,
        'foto_publica', v_credencial.foto_publica,
        'valida_ate', coalesce(v_credencial.valida_ate, v_config.fim_mandato),
        'emitida_em', v_credencial.criado_em,
        'modelo_id', v_modelo
      );
      v_lista := v_lista || jsonb_build_array(v_item);
    end if;
  end loop;

  return jsonb_build_object(
    'fim_mandato', v_config.fim_mandato,
    'texto_verso', v_config.texto_verso,
    'credenciais', v_lista,
    -- o desenho de cada modelo usado (vazio = o desenho do sistema para o tipo)
    'modelos', coalesce((
      select jsonb_object_agg(m.id, jsonb_build_object('nome', m.nome, 'tipo', m.tipo, 'desenho', ve.modelo))
      from public.credencial_modelos m
      left join public.modelos_credencial ve on ve.id = m.versao_id
      where m.id = any (v_usados)
    ), '{}'::jsonb)
  );
end;
$$;

-- interno.gerar_avisos_do_dia — a definição de 20261126150000_regras_regularizacao.sql, só com os textos trocados.
create or replace function interno.gerar_avisos_do_dia(p_forcar boolean default false)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hoje date := current_date;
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

  update public.config_notificacoes set ultimo_dia_gerado = v_hoje where id;
  return v_criadas;
end;
$$;

-- interno.regras_pedido_presidente — a definição de 20261126130100_ministros_marca_presidente_pedido.sql, só com os textos trocados.
create or replace function interno.regras_pedido_presidente()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cadastro text;
begin
  if not new.pastor_presidente
     or new.igreja_id is null
     or new.arquivado_em is not null
     or new.situacao not in ('enviado', 'pendencia', 'aguardando_assembleia') then
    return new;
  end if;
  -- sem mudar a marca nem a igreja, só confere de novo em "Mandar para a AGO"
  if tg_op = 'UPDATE'
     and (new.pastor_presidente, new.igreja_id) is not distinct from (old.pastor_presidente, old.igreja_id)
     and not (new.situacao = 'aguardando_assembleia' and old.situacao <> 'aguardando_assembleia') then
    return new;
  end if;

  select g.cadastro into v_cadastro from public.igrejas g where g.id = new.igreja_id;
  if v_cadastro = 'sem_registro' then
    raise exception 'Igreja sem registro não tem presidente marcado no COMEP: tire a marca de presidente da igreja do pedido para seguir.'
      using errcode = 'P0001';
  end if;
  if exists (
    select 1
    from public.vinculos_igreja v
    where v.igreja_id = new.igreja_id
      and v.pastor_presidente
      and v.fim is null
      and v.arquivado_em is null
      and v.pessoa_id <> new.pessoa_id
  ) then
    raise exception 'A igreja já tem um presidente no COMEP: tire a marca de presidente da igreja do pedido para seguir (se a presidência da igreja mudou, a secretaria acerta na ficha do ministro depois da aprovação).'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- interno.notificar_igreja_ativada — a definição de 20261126160100_aviso_ativacao_igreja.sql, só com os textos trocados.
create or replace function interno.notificar_igreja_ativada()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.cadastro is distinct from 'em_analise' or new.cadastro is distinct from 'completo'
     or new.cadastrada_por is null or new.arquivado_em is not null then
    return null;
  end if;
  perform interno.notificar(
    array[new.cadastrada_por], 'documentos', 'A sua igreja foi ativada',
    new.nome || ': a secretaria do COMEP conferiu o cadastro, e a igreja está ativa. Você é o presidente dela.',
    '/minha-igreja', 'igreja-ativada:' || new.id, false, now());
  return null;
end;
$$;

-- interno.aprovar_na_carga_inicial — a definição de 20261127140000_ministro_em_regularizacao.sql, só com os textos trocados.
create or replace function interno.aprovar_na_carga_inicial(p_pedido_id uuid, p_igreja_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu        uuid := (select interno.minha_pessoa_id());
  v_pedido    public.pedidos_associacao;
  v_igreja    uuid;
  v_cadastro  text;
  v_associado uuid;
  v_numero    integer;
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência aprovam o pedido de associação.' using errcode = '42501';
  end if;
  if not interno.carga_inicial_aberta() then
    raise exception '%', interno.mensagem_carga_fechada() || ' Use "Mandar para a AGO".' using errcode = 'P0001';
  end if;

  select * into v_pedido from public.pedidos_associacao where id = p_pedido_id and arquivado_em is null for update;
  if not found then
    raise exception 'Pedido não encontrado.' using errcode = 'P0001';
  end if;
  if v_pedido.pessoa_id = v_eu then
    raise exception 'Ninguém decide o próprio pedido: outra pessoa da secretaria ou da presidência precisa fazer isso.'
      using errcode = '42501';
  end if;
  if v_pedido.situacao not in ('enviado', 'pendencia', 'aguardando_assembleia') then
    raise exception 'Este pedido não está mais em análise.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.pessoas p where p.id = v_pedido.pessoa_id and p.arquivado_em is not null) then
    raise exception 'O cadastro deste pedido foi arquivado: a pessoa já entrou pelo cadastro da secretaria. Recuse o pedido, com o motivo "Já é associado pelo cadastro da secretaria".'
      using errcode = 'P0001';
  end if;
  -- quem já tem número no COMEP não ganha outro
  select a.numero_registro into v_numero
  from public.associados a
  where a.pessoa_id = v_pedido.pessoa_id and a.arquivado_em is null
  limit 1;
  if found then
    raise exception 'Esta pessoa já é associada do COMEP, com o nº %: não precisa aprovar de novo. Recuse este pedido, com o motivo "Já é associado".', v_numero
      using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.pedidos_associacao_itens i
    where i.pedido_id = p_pedido_id and i.situacao = 'recusado' and i.arquivado_em is null
  ) then
    raise exception 'Há item recusado no pedido: aprove o item, se ele estiver certo, ou devolva o pedido ao candidato.'
      using errcode = 'P0001';
  end if;
  -- a aprovação espera o documento do título (a foto não: ela fica como pendência no perfil)
  if v_pedido.comprovante_caminho is null then
    raise exception 'Falta o documento do título: a aprovação espera o candidato mandar (ele manda pelo Meu pedido).'
      using errcode = 'P0001';
  end if;

  -- a igreja: a escolhida agora, ou a do pedido; sem nenhuma, a igreja que ele escreveu (fica "a ligar")
  v_igreja := coalesce(p_igreja_id, v_pedido.igreja_id);
  if v_igreja is null then
    if coalesce(trim(v_pedido.igreja_informada), '') = '' then
      raise exception 'Escolha a igreja do candidato antes de aprovar.' using errcode = 'P0001';
    end if;
  else
    select g.cadastro into v_cadastro from public.igrejas g where g.id = v_igreja and g.arquivado_em is null;
    if not found then
      raise exception 'Escolha a igreja cadastrada do candidato antes de aprovar (cadastre a igreja, se preciso).' using errcode = 'P0001';
    end if;
    if v_cadastro = 'em_analise' then
      raise exception 'A igreja ainda está em análise pela secretaria: confira a igreja antes de aprovar o ministro.' using errcode = 'P0001';
    end if;

    -- a marca de pastor presidente, também no pedido que já esperava a AGO (S6-03): a saída é tirar a marca
    if v_pedido.pastor_presidente then
      if v_cadastro = 'sem_registro' then
        raise exception 'Igreja sem registro não tem presidente marcado no COMEP. Use "Tirar a marca de presidente da igreja", no item "Igreja e título", e aprove de novo.'
          using errcode = 'P0001';
      end if;
      if exists (
        select 1
        from public.vinculos_igreja v
        where v.igreja_id = v_igreja
          and v.pastor_presidente
          and v.fim is null
          and v.arquivado_em is null
          and v.pessoa_id <> v_pedido.pessoa_id
      ) then
        raise exception 'A igreja já tem um presidente no COMEP. Use "Tirar a marca de presidente da igreja", no item "Igreja e título", e aprove de novo (se a presidência da igreja mudou, acerte na ficha do ministro depois).'
          using errcode = 'P0001';
      end if;
    end if;
  end if;

  -- os itens que ainda não foram conferidos: quem aprova confere de uma vez (sem foto, o item da foto fica de fora)
  insert into public.pedidos_associacao_itens (pedido_id, item, situacao, conferido_por, conferido_em)
  select p_pedido_id, i.item, 'aprovado', v_eu, now()
  from unnest(interno.itens_do_pedido()) as i (item)
  where i.item <> 'foto' or v_pedido.foto_caminho is not null
  on conflict (pedido_id, item) do update
  set situacao = 'aprovado', motivo = null, conferido_por = excluded.conferido_por, conferido_em = excluded.conferido_em
  where public.pedidos_associacao_itens.situacao = 'analise';

  -- o aceite do diretor na ficha (Art. 7º), pela mesma passagem de "Mandar para a AGO" (os mesmos gatilhos conferem);
  -- com a igreja só escrita, a passagem vale só para este pedido, nesta aprovação
  if v_igreja is null then
    perform set_config('comep.carga_igreja_escrita', p_pedido_id::text, true);
  end if;
  if v_pedido.situacao in ('enviado', 'pendencia') then
    update public.pedidos_associacao set igreja_id = v_igreja, situacao = 'aguardando_assembleia' where id = p_pedido_id;
  elsif v_igreja is distinct from v_pedido.igreja_id then
    update public.pedidos_associacao set igreja_id = v_igreja where id = p_pedido_id;
  end if;
  perform set_config('comep.carga_igreja_escrita', '', true);
  select * into v_pedido from public.pedidos_associacao where id = p_pedido_id;

  -- o associado anterior ao sistema (Art. 7º, a), admitido hoje, com o número na ordem
  insert into public.associados (pessoa_id, forma_admissao, admitido_em)
  values (v_pedido.pessoa_id, 'cadastro_inicial', current_date)
  returning id, numero_registro into v_associado, v_numero;

  insert into public.titulos_pessoa (pessoa_id, titulo_id, desde)
  values (v_pedido.pessoa_id, v_pedido.titulo_id, v_pedido.titulo_desde);

  if v_pedido.igreja_id is not null then
    insert into public.vinculos_igreja (pessoa_id, igreja_id, funcao, pastor_presidente)
    values (v_pedido.pessoa_id, v_pedido.igreja_id, nullif(trim(v_pedido.funcao), ''), v_pedido.pastor_presidente);
  else
    -- "em regularização": a igreja escrita, a função e a marca de presidente esperam a secretaria ligar a igreja
    insert into public.ministros_a_ligar (pessoa_id, pedido_id, igreja_informada, funcao, pastor_presidente)
    values (v_pedido.pessoa_id, p_pedido_id, left(trim(v_pedido.igreja_informada), 200), nullif(trim(v_pedido.funcao), ''),
            v_pedido.pastor_presidente);
  end if;

  update public.pessoas
  set foto_caminho = v_pedido.foto_caminho
  where id = v_pedido.pessoa_id and foto_caminho is null;

  update public.pedidos_associacao
  set situacao = 'aprovado', associado_id = v_associado
  where id = p_pedido_id;

  return v_numero;
end;
$$;

-- interno.ligar_ministro_a_igreja — a definição de 20261128173000_ministros_portao_regularizacao.sql, só com os textos trocados.
create or replace function interno.ligar_ministro_a_igreja(p_pessoa_id uuid, p_igreja_id uuid, p_confirmar_presidente boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu         uuid := (select interno.minha_pessoa_id());
  v_linha      public.ministros_a_ligar;
  v_igreja     public.igrejas;
  v_presidente boolean;
  v_nome       text;
  v_quem       uuid[];
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência ligam o ministro a uma igreja.' using errcode = '42501';
  end if;
  if p_pessoa_id = v_eu then
    raise exception 'Ninguém liga o próprio cadastro: outra pessoa da secretaria ou da presidência precisa fazer isso.'
      using errcode = '42501';
  end if;

  select * into v_linha
  from public.ministros_a_ligar
  where pessoa_id = p_pessoa_id and ligado_em is null and arquivado_em is null
  for update;
  if not found then
    raise exception 'Este ministro não está esperando a ligação a uma igreja.' using errcode = 'P0001';
  end if;
  select * into v_igreja from public.igrejas where id = p_igreja_id and arquivado_em is null;
  if not found then
    raise exception 'Igreja não encontrada.' using errcode = 'P0001';
  end if;
  if v_igreja.cadastro = 'em_analise' then
    raise exception 'A igreja ainda está em análise pela secretaria: confira a igreja antes de ligar o ministro.' using errcode = 'P0001';
  end if;

  -- a marca "Eu presido esta igreja", guardada no pedido, confirmada agora pelas regras de hoje
  v_presidente := v_linha.pastor_presidente and coalesce(p_confirmar_presidente, false);
  if v_presidente then
    if v_igreja.cadastro = 'sem_registro' then
      raise exception 'Igreja sem registro não tem presidente marcado no COMEP. Ligue sem a marca de presidente da igreja.'
        using errcode = 'P0001';
    end if;
    if exists (
      select 1
      from public.vinculos_igreja v
      where v.igreja_id = p_igreja_id
        and v.pastor_presidente
        and v.fim is null
        and v.arquivado_em is null
        and v.pessoa_id <> p_pessoa_id
    ) then
      raise exception 'A igreja já tem um presidente no COMEP. Ligue sem a marca de presidente da igreja (se a presidência da igreja mudou, acerte na ficha do ministro depois).'
        using errcode = 'P0001';
    end if;
  end if;

  -- o vínculo; o gatilho fechar_ministro_a_ligar tira a pendência e registra quem ligou
  insert into public.vinculos_igreja (pessoa_id, igreja_id, funcao, pastor_presidente)
  values (p_pessoa_id, p_igreja_id, v_linha.funcao, v_presidente);

  -- o aviso no sino: o ministro, e quem preside a igreja
  select p.nome into v_nome from public.pessoas p where p.id = p_pessoa_id;
  perform interno.notificar(
    array[p_pessoa_id], 'pedido', 'A sua igreja foi ligada ao seu cadastro',
    'A secretaria do COMEP ligou o seu cadastro à igreja ' || v_igreja.nome || '. Você não está mais em regularização.',
    '/meu-perfil', 'igreja-ligada:' || v_linha.id, false, now());
  select coalesce(array_agg(v.pessoa_id), '{}') into v_quem
  from public.vinculos_igreja v
  where v.igreja_id = p_igreja_id and v.pastor_presidente and v.fim is null and v.arquivado_em is null
    and v.pessoa_id <> p_pessoa_id;
  if cardinality(v_quem) > 0 then
    perform interno.notificar(
      v_quem, 'pedido', 'Um ministro foi ligado à sua igreja',
      v_nome || ' foi ligado à igreja ' || v_igreja.nome || ' pela secretaria do COMEP.',
      '/minha-igreja', 'igreja-ligada:' || v_linha.id || ':presidente', false, now());
  end if;
end;
$$;

-- interno.pedir_correcao_dado(p_pessoa_id uuid, p_campo text, p_valor text, p_referencia uuid) — a definição de 20261125184044_seguranca_nome_e_telefone_limpos.sql, só com os textos trocados.
create or replace function interno.pedir_correcao_dado(p_pessoa_id uuid, p_campo text, p_valor text, p_referencia uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu            uuid := (select interno.minha_pessoa_id());
  v_igreja        uuid;
  v_atual         text;
  v_pedido        text;
  v_titulo        uuid;
  v_igreja_pedida uuid;
  v_id            uuid;
begin
  if v_eu is null then
    raise exception 'Entre no sistema para pedir a correção.' using errcode = '42501';
  end if;
  if not interno.associado_ativo(p_pessoa_id) then
    raise exception 'A correção é do cadastro de um associado ativo.' using errcode = 'P0001';
  end if;
  select v.igreja_id into v_igreja from public.vinculos_igreja v
  where v.pessoa_id = p_pessoa_id and v.fim is null and v.arquivado_em is null
  limit 1;
  if p_pessoa_id <> v_eu and (v_igreja is null or v_igreja not in (select interno.igrejas_que_presido())) then
    raise exception 'Só o próprio ministro ou o presidente da igreja dele pedem a correção.' using errcode = '42501';
  end if;
  if p_campo is null
     or p_campo not in ('nome', 'telefone', 'email', 'cpf', 'nome_mae', 'nome_pai', 'titulo', 'funcao', 'igreja') then
    raise exception 'Escolha na lista o dado que precisa ser corrigido.' using errcode = 'P0001';
  end if;
  if p_campo in ('cpf', 'nome_mae', 'nome_pai') and p_pessoa_id <> v_eu then
    raise exception 'CPF e filiação: só a própria pessoa pede a correção.' using errcode = '42501';
  end if;
  if p_campo = 'email' and exists (select 1 from public.pessoas where id = p_pessoa_id and usuario_id is not null) then
    raise exception 'O e-mail de quem já entra no sistema é o do login e não se corrige por aqui.' using errcode = 'P0001';
  end if;

  v_atual := interno.valor_do_campo(p_pessoa_id, p_campo);

  if p_campo = 'titulo' then
    select t.id, t.nome into v_titulo, v_pedido
    from public.titulos_ministeriais t where t.id = p_referencia and t.arquivado_em is null;
    if v_titulo is null then
      raise exception 'Escolha o título na lista.' using errcode = 'P0001';
    end if;
  elsif p_campo = 'igreja' then
    select i.id, i.nome into v_igreja_pedida, v_pedido
    from public.igrejas i where i.id = p_referencia and i.arquivado_em is null;
    if v_igreja_pedida is null then
      raise exception 'Escolha a igreja na lista.' using errcode = 'P0001';
    end if;
    if v_igreja_pedida = v_igreja then
      raise exception 'O dado já está assim no cadastro.' using errcode = 'P0001';
    end if;
  else
    -- o nome e o telefone saem sem o que não aparece (colado de outro aplicativo), como no cadastro
    if p_campo in ('nome', 'telefone') then
      v_pedido := nullif(interno.sem_invisiveis(p_valor), '');
    else
      v_pedido := nullif(trim(regexp_replace(coalesce(p_valor, ''), '\s+', ' ', 'g')), '');
    end if;
    if v_pedido is null then
      raise exception 'Escreva como o dado deve ficar.' using errcode = 'P0001';
    end if;
    if length(v_pedido) > 300 then
      raise exception 'O texto passou do tamanho (300 letras).' using errcode = 'P0001';
    end if;
    -- os mesmos limites do cadastro: o que o aceite não conseguiria gravar é recusado já no pedido
    if p_campo = 'nome' and char_length(v_pedido) > 150 then
      raise exception 'O nome pode ter no máximo 150 letras.' using errcode = 'P0001';
    end if;
    if p_campo = 'telefone' and char_length(v_pedido) > 40 then
      raise exception 'O telefone pode ter no máximo 40 caracteres.' using errcode = 'P0001';
    end if;
    if p_campo = 'cpf' then
      v_pedido := regexp_replace(v_pedido, '[^0-9]', '', 'g');
      if length(v_pedido) <> 11 then
        raise exception 'O CPF tem 11 números.' using errcode = 'P0001';
      end if;
    elsif p_campo = 'telefone' then
      if length(regexp_replace(v_pedido, '[^0-9]', '', 'g')) not between 10 and 13 then
        raise exception 'Confira o telefone, com o DDD.' using errcode = 'P0001';
      end if;
    elsif p_campo = 'email' then
      v_pedido := lower(v_pedido);
      if v_pedido !~ '^[^@ ]+@[^@ ]+\.[^@ ]+$' then
        raise exception 'Confira o e-mail.' using errcode = 'P0001';
      end if;
    elsif p_campo = 'nome' and length(v_pedido) < 5 then
      raise exception 'Escreva o nome completo.' using errcode = 'P0001';
    elsif p_campo = 'funcao' and v_igreja is null then
      raise exception 'O ministro está sem igreja no cadastro: peça antes a correção da igreja.' using errcode = 'P0001';
    end if;
  end if;

  if v_pedido is not distinct from v_atual then
    raise exception 'O dado já está assim no cadastro.' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.pedidos_correcao
    where pessoa_id = p_pessoa_id and campo = p_campo and situacao = 'pendente' and arquivado_em is null
  ) then
    raise exception 'Já há um pedido de correção deste dado esperando a secretaria.' using errcode = 'P0001';
  end if;
  if (select count(*) from public.pedidos_correcao
      where pedido_por = v_eu and situacao = 'pendente' and arquivado_em is null) >= 20 then
    raise exception 'Há muitos pedidos esperando a secretaria. Aguarde a resposta dos anteriores.' using errcode = 'P0001';
  end if;

  insert into public.pedidos_correcao
    (pessoa_id, igreja_id, pedido_por, texto, campo, valor_atual, valor_pedido, titulo_pedido_id, igreja_pedida_id)
  values (
    p_pessoa_id, v_igreja, v_eu,
    left(format('%s: %s → %s', interno.nome_do_campo(p_campo), coalesce(v_atual, '(vazio)'), v_pedido), 1000),
    p_campo, v_atual, v_pedido, v_titulo, v_igreja_pedida
  )
  returning id into v_id;
  return v_id;
end;
$$;

-- interno.ativar_igreja — a definição de 20261128224700_ativar_igreja_q5.sql, só com os textos trocados.
create or replace function interno.ativar_igreja(p_igreja_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_igreja public.igrejas;
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência ativam a igreja.' using errcode = '42501';
  end if;
  select * into v_igreja from public.igrejas where id = p_igreja_id and arquivado_em is null for update;
  if not found or v_igreja.cadastro <> 'em_analise' then
    raise exception 'A igreja não está em análise.' using errcode = 'P0001';
  end if;
  if v_igreja.cadastrada_por = (select interno.minha_pessoa_id()) then
    raise exception 'Ninguém ativa a igreja que ele mesmo cadastrou.' using errcode = '42501';
  end if;
  if exists (select 1 from public.igreja_analise_itens i
             where i.igreja_id = p_igreja_id and i.arquivado_em is null and i.item in ('dados', 'endereco')
               and i.situacao <> 'aprovado') then
    raise exception 'Para ativar, os dados e o endereço da igreja precisam estar aprovados.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.igreja_analise_itens i
             where i.igreja_id = p_igreja_id and i.arquivado_em is null and i.item = 'diretoria' and i.situacao = 'recusado') then
    raise exception 'O item "Presidente e diretoria" foi recusado: para ativar, o presidente da igreja manda a ata de novo, e o item volta para a conferência.' using errcode = 'P0001';
  end if;
  if coalesce(interno.sem_invisiveis(v_igreja.presidente_nome), '') = '' then
    raise exception 'Para ativar, falta quem preside a igreja.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.igreja_documentos d
             where d.igreja_id = p_igreja_id and d.tipo = 'cartao_cnpj' and d.situacao = 'pendente' and d.arquivado_em is null) then
    raise exception 'Há um Cartão CNPJ esperando a conferência: confira-o antes de ativar.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.igreja_documentos d
                 where d.igreja_id = p_igreja_id and d.tipo = 'cartao_cnpj' and d.situacao = 'conferido' and d.arquivado_em is null) then
    raise exception 'Para ativar, o Cartão CNPJ precisa estar conferido.' using errcode = 'P0001';
  end if;
  update public.igrejas set cadastro = 'completo' where id = p_igreja_id;
  perform interno.ajustar_prazo_natureza(p_igreja_id);
  perform interno.tornar_pastor_presidente(v_igreja.cadastrada_por, p_igreja_id);
end;
$$;

-- ---------------------------------------------------------------------
-- A função gravada pelo sistema. interno.tornar_pastor_presidente escrevia "Pastor presidente" como a função do
-- vínculo (é o que a credencial e a ficha mostram). Os vínculos com exatamente esse texto passam a "Presidente da
-- igreja". Só a coluna funcao muda (os gatilhos de perfil e de validação olham outras colunas); a auditoria registra a
-- troca, e nada se apaga. As funções escritas à mão, com outro texto, ficam como estão.
-- ---------------------------------------------------------------------
update public.vinculos_igreja
set funcao = 'Presidente da igreja'
where funcao = 'Pastor presidente'
  and arquivado_em is null;
