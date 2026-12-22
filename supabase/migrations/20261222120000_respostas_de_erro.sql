-- As respostas de erro das funções, do mesmo jeito em todas (issue #203).
--
-- A conferência de quem pode vem antes das outras: quem não pode recebe sempre a mesma resposta, seja qual for o registro
-- pedido; quem pode continua recebendo a de sempre ("não encontrado", "já foi cancelado" etc.).
--
--   . Quando a permissão é só do perfil, ela é conferida antes de buscar o registro.
--   . Quando depende do registro (a igreja da filial, o autor do pedido, o dono da inscrição), o registro é buscado, a
--     permissão é conferida e só depois vem o "não encontrado".
--   . O "is not true" recusa também quando a comparação dá vazio.
--
-- O resto de cada função é, letra por letra, o da versão mais nova dela (o arquivo está em cada uma). O create or replace
-- guarda as permissões. Nenhuma tabela nem dado muda. A varredura que confere todas: testes/banco/respostas_de_erro.test.ts.


-- ---------------------------------------------------------------------
-- 1. Igrejas: as filiais
-- ---------------------------------------------------------------------
-- interno.salvar_filial: a versão de 20261204220000_termo_presidente_da_igreja.sql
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
  v_achou boolean := true;
begin
  if p_id is not null then
    select f.igreja_id into p_igreja_id from public.igreja_filiais f where f.id = p_id and f.arquivado_em is null;
    v_achou := found;
  end if;
  if ((select interno.tenho_perfil('secretaria', 'presidencia')) or p_igreja_id in (select interno.igrejas_que_presido())) is not true then
    raise exception 'Só o presidente da igreja (regular), a secretaria ou a presidência cuidam das filiais.' using errcode = '42501';
  end if;
  if not v_achou then
    raise exception 'Filial não encontrada.' using errcode = 'P0001';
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

-- interno.arquivar_filial: a versão de 20261204220000_termo_presidente_da_igreja.sql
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
  if ((select interno.tenho_perfil('secretaria', 'presidencia')) or v_igreja in (select interno.igrejas_que_presido())) is not true then
    raise exception 'Só o presidente da igreja (regular), a secretaria ou a presidência cuidam das filiais.' using errcode = '42501';
  end if;
  if not found then
    raise exception 'Filial não encontrada.' using errcode = 'P0001';
  end if;
  update public.igreja_filiais set arquivado_em = now() where id = p_id;
end;
$$;


-- ---------------------------------------------------------------------
-- 2. Ministros: a correção do cadastro, a identidade e a foto da credencial
-- ---------------------------------------------------------------------
-- interno.pedir_correcao_dado: a versão de 20261204220000_termo_presidente_da_igreja.sql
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
  select v.igreja_id into v_igreja from public.vinculos_igreja v
  where v.pessoa_id = p_pessoa_id and v.fim is null and v.arquivado_em is null
  limit 1;
  if p_pessoa_id <> v_eu and (v_igreja is null or v_igreja not in (select interno.igrejas_que_presido())) then
    raise exception 'Só o próprio ministro ou o presidente da igreja dele pedem a correção.' using errcode = '42501';
  end if;
  if not interno.associado_ativo(p_pessoa_id) then
    raise exception 'A correção é do cadastro de um associado ativo.' using errcode = 'P0001';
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

-- interno.identidade_pessoa: a versão de 20261113190000_revisao_fase3.sql
create or replace function interno.identidade_pessoa(p_pessoa_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (p_pessoa_id = (select interno.minha_pessoa_id()) or (select interno.tenho_perfil('secretaria', 'presidencia'))) is not true then
    raise exception 'CPF e filiação: só a própria pessoa, a secretaria ou a presidência veem.' using errcode = '42501';
  end if;
  return (select jsonb_build_object('cpf', cpf, 'nome_pai', nome_pai, 'nome_mae', nome_mae) from public.pessoas where id = p_pessoa_id);
end;
$$;

-- interno.registrar_foto_publica: a versão de 20261113190000_revisao_fase3.sql
create or replace function interno.registrar_foto_publica(p_codigo text, p_caminho text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_credencial public.credenciais;
begin
  select * into v_credencial from public.credenciais
  where codigo = p_codigo and substituida_em is null and renovada_em is null and arquivado_em is null for update;
  if not found then
    raise exception 'Credencial não encontrada.' using errcode = 'P0001';
  end if;
  if (v_credencial.pessoa_id = (select interno.minha_pessoa_id()) or (select interno.tenho_perfil('secretaria', 'presidencia'))) is not true then
    raise exception 'Sem permissão para esta credencial.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.associados a where a.pessoa_id = v_credencial.pessoa_id and a.arquivado_em is null and a.situacao = 'ativo') then
    raise exception 'Só associado ativo tem credencial.' using errcode = 'P0001';
  end if;
  if p_caminho is null or split_part(p_caminho, '/', 1) <> p_codigo
     or p_caminho !~ '^[0-9a-f]{32}/[A-Za-z0-9_-][A-Za-z0-9._-]{0,99}$' or position('..' in p_caminho) > 0
     or not exists (select 1 from storage.objects where bucket_id = 'credenciais' and name = p_caminho) then
    raise exception 'A foto precisa estar na pasta desta credencial.' using errcode = 'P0001';
  end if;
  update public.credenciais set foto_publica = p_caminho where id = v_credencial.id;
end;
$$;


-- ---------------------------------------------------------------------
-- 3. Financeiro: o plano, o pagamento informado, o balanço e o modelo exclusivo
-- ---------------------------------------------------------------------
-- interno.escolher_plano: a versão de 20261216150000_mensalidade_zero.sql
create or replace function interno.escolher_plano(p_pessoa_id uuid, p_exercicio integer, p_tipo public.tipo_valor)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_atual public.tipo_valor;
  v_categoria public.categoria_contribuicao;
  v_mes date := date_trunc('month', current_date)::date;
  v_desde date;
  v_trocadas date[];
  v_meses date[];
  v_competencia date;
  v_vencimento date;
  v_valor numeric;
  v_anual public.cobrancas;
begin
  if p_tipo not in ('mensal', 'anual') then
    raise exception 'Escolha mensal ou anual.' using errcode = 'P0001';
  end if;
  if (p_pessoa_id = (select interno.minha_pessoa_id()) or (select interno.tenho_perfil('tesouraria', 'presidencia'))) is not true then
    raise exception 'Só o próprio associado ou a tesouraria escolhem o plano.' using errcode = '42501';
  end if;
  select v.categoria_contribuicao into v_categoria
  from public.associados a join public.vw_associados v on v.id = a.id
  where a.pessoa_id = p_pessoa_id and a.arquivado_em is null and a.situacao = 'ativo';
  if not found then
    raise exception 'Só associado ativo tem plano de contribuição.' using errcode = 'P0001';
  end if;
  -- o anual só com valor anual em vigor no exercício: de janeiro a março de 2027, só o mensal (I-2 do portão do bloco 14)
  if p_tipo = 'anual' and interno.valor_vigente(v_categoria, 'anual', make_date(p_exercicio, 4, 1)) is null then
    raise exception 'Neste exercício não há valor anual em vigor: por enquanto, só o plano mensal.' using errcode = 'P0001';
  end if;
  -- uma troca de cada vez para a mesma pessoa
  perform pg_advisory_xact_lock(hashtext('comep: plano ' || p_pessoa_id::text));
  -- as cobranças do exercício ficam presas até o fim: um pagamento registrado ao mesmo tempo espera e vê a troca
  perform 1 from public.cobrancas where pessoa_id = p_pessoa_id and exercicio = p_exercicio for update;

  select tipo into v_atual from public.planos_contribuicao
  where pessoa_id = p_pessoa_id and exercicio = p_exercicio and arquivado_em is null;
  if v_atual = p_tipo then
    return; -- já é este o plano
  end if;

  if exists (
    select 1 from public.cobrancas where pessoa_id = p_pessoa_id and exercicio = p_exercicio and tipo in ('mensal', 'anual')
  ) then
    if p_tipo = 'anual' then
      -- sem nenhuma mensalidade paga (ou informada) no exercício, todas viram o anual; com alguma, só deste mês em diante
      v_desde := case when exists (
        select 1 from public.cobrancas c
        where c.pessoa_id = p_pessoa_id and c.exercicio = p_exercicio and c.tipo = 'mensal' and c.arquivado_em is null
          and (c.situacao = 'paga' or exists (select 1 from public.informes_pagamento i where i.cobranca_id = c.id and i.situacao = 'pendente' and i.arquivado_em is null))
      ) then v_mes else '-infinity'::date end;
      -- a anuidade de R$ 0,00 isenta (#172), mas não apaga o que a pessoa já devia: a mensalidade vencida de um mês em que
      -- ela é zero continua em aberto
      select array_agg(c.competencia order by c.competencia) into v_trocadas
      from public.cobrancas c
      where c.pessoa_id = p_pessoa_id and c.exercicio = p_exercicio and c.tipo = 'mensal' and c.situacao = 'aberta'
        and c.arquivado_em is null and c.competencia >= v_desde
        and not exists (select 1 from public.informes_pagamento i where i.cobranca_id = c.id and i.situacao = 'pendente' and i.arquivado_em is null)
        and (c.vencimento >= interno.hoje_comep() or interno.valor_vigente(v_categoria, 'anual', c.competencia) is distinct from 0);
      if coalesce(cardinality(v_trocadas), 0) = 0 then
        raise exception 'Não há mensalidades em aberto deste mês até março para trocar pelo anual.' using errcode = 'P0001';
      end if;
      -- o anual começa no primeiro mês em que a anuidade é maior que zero e vence com a mensalidade dele; sem nenhum, as
      -- mensalidades saem e nenhum anual nasce
      v_meses := interno.meses_cobrados_do_anual(v_categoria, v_trocadas);
      select min(c.vencimento) into v_vencimento
      from public.cobrancas c
      where c.pessoa_id = p_pessoa_id and c.exercicio = p_exercicio and c.tipo = 'mensal' and c.situacao = 'aberta'
        and c.arquivado_em is null and c.competencia = any (v_meses);
      v_competencia := v_meses[1];
      -- o exercício inteiro (desde abril): o anual cheio, que vence na AGO; senão, proporcional aos meses trocados. Cada
      -- mês pelo anual em vigor nele (o I1 do portão do reajuste: depois de um valor novo no meio do exercício, já nasce
      -- nele), só nos meses que ele substitui (o N3 da reconferência: o mês pago ou a conferir no meio fica de fora)
      v_valor := interno.anual_dos_meses(v_categoria, v_meses);
      if v_valor is null and v_meses is not null then
        raise exception 'Não há valor anual em vigor para esta categoria.' using errcode = 'P0001';
      end if;
      if cardinality(v_meses) >= 12 and v_competencia = make_date(p_exercicio, 4, 1) then
        -- se a AGO já passou, com a primeira mensalidade trocada (como o anual que nasce depois dela, M4)
        v_vencimento := case when interno.vencimento_anual(p_exercicio) < interno.hoje_comep()
                             then greatest(interno.vencimento_anual(p_exercicio), v_vencimento)
                             else interno.vencimento_anual(p_exercicio) end;
      end if;
      update public.cobrancas c
      set situacao = 'cancelada', cancelada_como = 'plano', observacao = 'Plano trocado para anual.'
      where c.pessoa_id = p_pessoa_id and c.exercicio = p_exercicio and c.tipo = 'mensal' and c.situacao = 'aberta'
        and c.arquivado_em is null and c.competencia = any (v_trocadas);
      if v_meses is not null then
        insert into public.cobrancas (pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor, observacao,
                                      meses_do_anual)
        values (p_pessoa_id, p_exercicio, 'anual', v_competencia, v_vencimento, v_categoria, v_valor,
                case when cardinality(v_meses) < 12 then 'Anual proporcional: ' || cardinality(v_meses) || ' meses (até março).' end,
                v_meses);
      end if;
    else
      select * into v_anual from public.cobrancas
      where pessoa_id = p_pessoa_id and exercicio = p_exercicio and tipo = 'anual' and situacao <> 'cancelada'
        and arquivado_em is null
      order by competencia desc limit 1;
      if found then
        if v_anual.situacao = 'paga' then
          raise exception 'O anual deste exercício já está pago: não há o que trocar.' using errcode = 'P0001';
        end if;
        if exists (select 1 from public.informes_pagamento i where i.cobranca_id = v_anual.id and i.situacao = 'pendente' and i.arquivado_em is null) then
          raise exception 'O anual tem pagamento informado, aguardando a tesouraria.' using errcode = 'P0001';
        end if;
        -- a anuidade que já venceu continua devida (#172): a mensalidade de R$ 0,00 não a apaga. O que a anuidade cobra sai da
        -- categoria dela (a pessoa pode ter mudado de categoria depois); a mensalidade que a trocaria, da categoria de hoje
        if v_anual.vencimento < interno.hoje_comep() and exists (
          select 1 from unnest(interno.meses_do_anual(v_anual)) m (mes)
          where interno.valor_vigente(v_anual.categoria, 'anual', m.mes) > 0 and interno.valor_vigente(v_categoria, 'mensal', m.mes) = 0
        ) then
          raise exception 'A anuidade já venceu e continua devida: a mensalidade de R$ 0,00 não a apaga.' using errcode = 'P0001';
        end if;
        update public.cobrancas
        set situacao = 'cancelada', cancelada_como = 'plano', observacao = 'Plano trocado para mensal.'
        where id = v_anual.id;
      end if;
    end if;
  end if;

  update public.planos_contribuicao set arquivado_em = now()
  where pessoa_id = p_pessoa_id and exercicio = p_exercicio and arquivado_em is null;
  insert into public.planos_contribuicao (pessoa_id, exercicio, tipo) values (p_pessoa_id, p_exercicio, p_tipo);

  if p_tipo = 'mensal' and exists (
    select 1 from public.cobrancas where pessoa_id = p_pessoa_id and exercicio = p_exercicio and tipo in ('mensal', 'anual')
  ) then
    -- sem o dia: voltam só os meses que a pessoa já tinha, também os vencidos (ela continua devendo o que devia)
    perform interno.gerar_cobrancas_pessoa(p_pessoa_id, p_exercicio, null);
  end if;
end;
$$;

-- interno.informar_pagamento: a versão de 20261112210000_revisao_fase2.sql
create or replace function interno.informar_pagamento(
  p_cobrancas   uuid[],
  p_data        date,
  p_forma       text,
  p_comprovante text,
  p_observacao  text
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := (select interno.minha_pessoa_id());
  v_cobranca public.cobrancas;
  v_criados integer := 0;
begin
  if v_eu is null then
    raise exception 'Entre no sistema para informar o pagamento.' using errcode = '42501';
  end if;
  if coalesce(array_length(p_cobrancas, 1), 0) = 0 then
    raise exception 'Escolha qual mensalidade (ou anuidade) você pagou.' using errcode = 'P0001';
  end if;
  if p_data is null or p_data > current_date then
    raise exception 'Informe a data do pagamento (não pode ser futura).' using errcode = 'P0001';
  end if;
  perform interno.conferir_data_pagamento(p_data);
  if coalesce(trim(p_forma), '') = '' then
    raise exception 'Informe a forma de pagamento (PIX, depósito, dinheiro…).' using errcode = 'P0001';
  end if;
  if p_comprovante is not null and not interno.caminho_seguro(p_comprovante, v_eu) then
    raise exception 'O comprovante precisa ser um arquivo enviado por você.' using errcode = 'P0001';
  end if;

  if exists (select 1 from unnest(p_cobrancas) x
             where not exists (select 1 from public.cobrancas c where c.id = x and c.pessoa_id = v_eu)) then
    raise exception 'Só se informa pagamento das próprias contribuições.' using errcode = '42501';
  end if;
  for v_cobranca in select * from public.cobrancas where id = any (p_cobrancas) for update loop
    if v_cobranca.pessoa_id <> v_eu then
      raise exception 'Só se informa pagamento das próprias contribuições.' using errcode = '42501';
    end if;
    if v_cobranca.situacao <> 'aberta' then
      raise exception 'Uma das contribuições escolhidas já está paga ou cancelada.' using errcode = 'P0001';
    end if;
    if exists (select 1 from public.informes_pagamento where cobranca_id = v_cobranca.id and situacao = 'pendente') then
      raise exception 'Uma das contribuições escolhidas já tem pagamento informado, aguardando a tesouraria.' using errcode = 'P0001';
    end if;
    insert into public.informes_pagamento (cobranca_id, pessoa_id, data_pagamento, valor, forma, comprovante_caminho, observacao)
    values (v_cobranca.id, v_eu, p_data, v_cobranca.valor, trim(p_forma), p_comprovante, nullif(trim(p_observacao), ''));
    v_criados := v_criados + 1;
  end loop;
  if v_criados <> array_length(p_cobrancas, 1) then
    raise exception 'Contribuição não encontrada.' using errcode = 'P0001';
  end if;
  return v_criados;
end;
$$;

-- interno.devolver_balanco: a versão de 20261112200100_prestacao_contas.sql
create or replace function interno.devolver_balanco(p_balanco_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_balanco public.balancos;
begin
  if not (select interno.tenho_perfil('presidencia', 'conselho_fiscal')) then
    raise exception 'Neste passo, só quem analisa o balanço pode devolvê-lo.' using errcode = '42501';
  end if;
  select * into v_balanco from public.balancos where id = p_balanco_id and arquivado_em is null for update;
  if not found then
    raise exception 'Balanço não encontrado.' using errcode = 'P0001';
  end if;
  if not (
    (v_balanco.situacao = 'analise_diretoria' and (select interno.tenho_perfil('presidencia')))
    or (v_balanco.situacao = 'aguardando_parecer' and (select interno.tenho_perfil('conselho_fiscal')))
  ) then
    raise exception 'Neste passo, só quem analisa o balanço pode devolvê-lo.' using errcode = '42501';
  end if;
  if coalesce(trim(p_motivo), '') = '' then
    raise exception 'Informe o que precisa ser corrigido.' using errcode = 'P0001';
  end if;
  update public.balancos set situacao = 'devolvido', motivo_devolucao = trim(p_motivo) where id = p_balanco_id;
  perform interno.evento_balanco(p_balanco_id,
    case v_balanco.situacao when 'analise_diretoria' then 'Devolvido pela diretoria para correção'
                            else 'Devolvido pelo Conselho Fiscal para correção' end,
    p_motivo);
end;
$$;

-- interno.desfazer_pagamento_exclusivo: a versão de 20261121090000_financeiro_blindagem.sql
create or replace function interno.desfazer_pagamento_exclusivo(p_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_modelo public.credencial_modelos;
begin
  if not (select interno.tenho_perfil('tesouraria', 'presidencia')) then
    raise exception 'Só a tesouraria ou a presidência cancelam lançamentos.' using errcode = '42501';
  end if;
  select * into v_modelo from public.credencial_modelos where id = p_id and tipo = 'exclusivo' for update;
  if not found or v_modelo.exclusivo_lancamento_id is null then
    raise exception 'Este modelo não tem pagamento para desfazer.' using errcode = 'P0001';
  end if;
  perform interno.cancelar_lancamento(v_modelo.exclusivo_lancamento_id,
                                      'Pagamento do modelo exclusivo desfeito: ' || coalesce(nullif(trim(p_motivo), ''), 'sem motivo'));
end;
$$;


-- ---------------------------------------------------------------------
-- 4. Diretoria e comissões
-- ---------------------------------------------------------------------
-- interno.encerrar_mandato: a versão de 20261114140000_revisao_fase4.sql
create or replace function interno.encerrar_mandato(p_id uuid, p_data date, p_motivo text, p_encontro_id uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := (select interno.minha_pessoa_id());
  v_mandato public.mandatos;
begin
  select * into v_mandato from public.mandatos where id = p_id and arquivado_em is null for update;
  if (v_mandato.pessoa_id = v_eu or (select interno.tenho_perfil('presidencia'))) is not true then
    raise exception 'Só a presidência (ou a própria pessoa, renunciando) encerra um mandato.' using errcode = '42501';
  end if;
  if not found then
    raise exception 'Mandato não encontrado.' using errcode = 'P0001';
  end if;
  if v_mandato.encerrado_em is not null then
    raise exception 'Este mandato já foi encerrado.' using errcode = 'P0001';
  end if;
  if coalesce(trim(p_motivo), '') = '' then
    raise exception 'Informe o motivo (ex.: renúncia).' using errcode = 'P0001';
  end if;
  if p_data is null or p_data < v_mandato.inicio or p_data > v_mandato.fim then
    raise exception 'A data precisa estar dentro do mandato.' using errcode = 'P0001';
  end if;
  if v_mandato.pessoa_id <> v_eu and v_mandato.cargo in ('presidente', 'vice_presidente', 'conselheiro_fiscal')
     and v_mandato.inicio < current_date
     and not exists (
       select 1 from public.encontros e
       where e.id = p_encontro_id and e.tipo in ('ago', 'age') and e.instalada_em is not null and e.arquivado_em is null
     ) then
    raise exception 'Tirar alguém do cargo de presidente, vice ou do Conselho Fiscal pede a assembleia (instalada) que tratou disso. Renúncia: a própria pessoa encerra.'
      using errcode = 'P0001';
  end if;
  update public.mandatos
  set encerrado_em = p_data,
      motivo_encerramento = trim(p_motivo) || case when p_encontro_id is not null then ' (assembleia registrada no sistema)' else '' end
  where id = p_id;
end;
$$;

-- interno.arquivar_registro_comissao: a versão de 20261114200000_comissoes.sql
create or replace function interno.arquivar_registro_comissao(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_registro public.comissao_registros;
begin
  select * into v_registro from public.comissao_registros where id = p_id and arquivado_em is null for update;
  if ((select interno.tenho_perfil('secretaria', 'presidencia'))
      or (v_registro.autor_id = (select interno.minha_pessoa_id()) and interno.coordeno_a_comissao(v_registro.comissao_id))) is not true then
    raise exception 'Só quem registrou (sendo coordenador) ou a diretoria tiram o registro.' using errcode = '42501';
  end if;
  if not found then
    raise exception 'Registro não encontrado.' using errcode = 'P0001';
  end if;
  update public.comissao_registros set arquivado_em = now() where id = p_id;
end;
$$;


-- ---------------------------------------------------------------------
-- 5. Assembleias, reuniões e votações
-- ---------------------------------------------------------------------
-- interno.convocar_encontro: a versão de 20261114140000_revisao_fase4.sql
create or replace function interno.convocar_encontro(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_encontro public.encontros;
  v_config public.config_assembleias;
  v_dia date;
  v_limite date;
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'A convocação de assembleia é do presidente (Art. 16, §2º).' using errcode = '42501';
  end if;
  select * into v_encontro from public.encontros where id = p_id and arquivado_em is null for update;
  if not found then
    raise exception 'Encontro não encontrado.' using errcode = 'P0001';
  end if;
  if not (select interno.pode_conduzir(v_encontro.tipo)) then
    raise exception 'A convocação de assembleia é do presidente (Art. 16, §2º).' using errcode = '42501';
  end if;
  if v_encontro.situacao <> 'agendado' then
    raise exception 'Este encontro já foi convocado ou cancelado.' using errcode = 'P0001';
  end if;
  if v_encontro.inicio <= now() then
    raise exception 'A data do encontro já passou.' using errcode = 'P0001';
  end if;
  select * into v_config from public.config_assembleias where id;

  if v_encontro.tipo in ('ago', 'age') then
    v_dia := (v_encontro.inicio at time zone 'America/Belem')::date;
    v_limite := current_date + v_config.antecedencia_dias;
    if v_dia < v_limite then
      raise exception 'A convocação precisa de pelo menos % dias de antecedência (Art. 16, §2º): a assembleia pode ser a partir de %.',
        v_config.antecedencia_dias, to_char(v_limite, 'DD/MM/YYYY') using errcode = 'P0001';
    end if;
    if not exists (select 1 from public.encontro_pauta where encontro_id = p_id and arquivado_em is null) then
      raise exception 'A convocação precisa da pauta (Art. 16, §3º).' using errcode = 'P0001';
    end if;
    if coalesce(trim(v_encontro.edital), '') = '' then
      raise exception 'Escreva o texto do edital antes de convocar.' using errcode = 'P0001';
    end if;
    if v_encontro.tipo = 'ago'
       and (not (extract(month from v_dia)::integer = any (v_config.meses_ago)) or extract(day from v_dia) < v_config.dia_minimo_ago) then
      raise exception 'A Assembleia Ordinária só pode ser nos meses e dias das regras (Art. 16, §6º).' using errcode = 'P0001';
    end if;
    if v_encontro.tipo = 'age' and coalesce(trim(v_encontro.fundamento), '') = '' then
      raise exception 'Informe quem pediu a Assembleia Extraordinária: 3/5 dos associados ou a maioria do Conselho Diretor (Art. 16, §3º).'
        using errcode = 'P0001';
    end if;
  end if;

  update public.encontros
  set situacao = 'convocado', convocado_em = now(), convocado_por = (select interno.minha_pessoa_id()),
      segunda_chamada_minutos = v_config.minutos_segunda_chamada
  where id = p_id;
end;
$$;

-- interno.cancelar_encontro: a versão de 20261114140000_revisao_fase4.sql
create or replace function interno.cancelar_encontro(p_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_encontro public.encontros;
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só o presidente cancela uma assembleia convocada.' using errcode = '42501';
  end if;
  select * into v_encontro from public.encontros where id = p_id and arquivado_em is null for update;
  if not found then
    raise exception 'Encontro não encontrado.' using errcode = 'P0001';
  end if;
  if not (select interno.pode_conduzir(v_encontro.tipo)) then
    raise exception 'Só o presidente cancela uma assembleia convocada.' using errcode = '42501';
  end if;
  if v_encontro.situacao not in ('agendado', 'convocado') then
    raise exception 'Este encontro já foi realizado ou cancelado.' using errcode = 'P0001';
  end if;
  if v_encontro.instalada_em is not null then
    raise exception 'A assembleia já foi instalada: aconteceu e fica registrada (não se cancela).' using errcode = 'P0001';
  end if;
  if coalesce(trim(p_motivo), '') = '' then
    raise exception 'Informe o motivo do cancelamento.' using errcode = 'P0001';
  end if;
  update public.encontros
  set situacao = 'cancelado', cancelado_em = now(), motivo_cancelamento = trim(p_motivo)
  where id = p_id;
end;
$$;

-- interno.assinar_pedido_age: a versão de 20261117150000_pedidos_age.sql
create or replace function interno.assinar_pedido_age(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := (select interno.minha_pessoa_id());
  v_pedido public.pedidos_age;
begin
  if v_eu is null then
    raise exception 'Entre no sistema para assinar.' using errcode = '42501';
  end if;
  if not (interno.associado_apto(v_eu) or interno.do_conselho_diretor(v_eu)) then
    raise exception 'Assinam os associados em dia (ou os membros do Conselho Diretor).' using errcode = '42501';
  end if;
  -- uma assinatura de cada vez no mesmo pedido (a conta da meta não se perde)
  select * into v_pedido from public.pedidos_age where id = p_id and arquivado_em is null for update;
  if not found or v_pedido.situacao <> 'coletando' then
    raise exception 'Este pedido não está colhendo assinaturas.' using errcode = 'P0001';
  end if;
  if v_pedido.prazo < current_date then
    raise exception 'O prazo para assinar este pedido terminou.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.pedido_age_assinaturas
             where pedido_id = p_id and pessoa_id = v_eu and arquivado_em is null and retirada_em is null) then
    raise exception 'Você já assinou este pedido.' using errcode = 'P0001';
  end if;
  insert into public.pedido_age_assinaturas (pedido_id, pessoa_id) values (p_id, v_eu);
  perform interno.conferir_meta_pedido_age(p_id);
  return interno.detalhe_pedido_age(p_id);
end;
$$;

-- interno.retirar_assinatura_age: a versão de 20261117150000_pedidos_age.sql
create or replace function interno.retirar_assinatura_age(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := (select interno.minha_pessoa_id());
begin
  update public.pedido_age_assinaturas set retirada_em = now()
  where pedido_id = p_id and pessoa_id = v_eu and arquivado_em is null and retirada_em is null;
  if not found then
    raise exception 'Você não assinou este pedido.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.pedidos_age where id = p_id and arquivado_em is null and situacao = 'coletando') then
    raise exception 'Só se retira a assinatura enquanto o pedido colhe assinaturas.' using errcode = 'P0001';
  end if;
end;
$$;

-- interno.cancelar_pedido_age: a versão de 20261117150000_pedidos_age.sql
create or replace function interno.cancelar_pedido_age(p_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pedido public.pedidos_age;
begin
  select * into v_pedido from public.pedidos_age where id = p_id and arquivado_em is null for update;
  if (v_pedido.autor_id = (select interno.minha_pessoa_id())) is not true then
    raise exception 'Só quem abriu o pedido o cancela.' using errcode = '42501';
  end if;
  if not found then
    raise exception 'Pedido não encontrado.' using errcode = 'P0001';
  end if;
  if v_pedido.situacao <> 'coletando' then
    raise exception 'Só se cancela o pedido enquanto ele colhe assinaturas.' using errcode = 'P0001';
  end if;
  if coalesce(length(trim(p_motivo)), 0) < 3 then
    raise exception 'Diga o motivo do cancelamento.' using errcode = 'P0001';
  end if;
  update public.pedidos_age set situacao = 'cancelado', cancelado_em = now(), motivo_cancelamento = trim(p_motivo) where id = p_id;
end;
$$;

-- interno.votar: a versão de 20261117130000_votacoes.sql
create or replace function interno.votar(p_id uuid, p_opcoes uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.votacoes;
  v_eu uuid := (select interno.minha_pessoa_id());
  v_escolhas uuid[];
  v_validas integer;
begin
  if v_eu is null then
    raise exception 'Entre no sistema para votar.' using errcode = '42501';
  end if;
  if not interno.associado_ativo(v_eu) then
    raise exception 'Você não está entre os que votam nesta votação (associado ativo).' using errcode = '42501';
  end if;
  -- um voto de cada vez na mesma votação (a contagem não se perde)
  select * into v from public.votacoes where id = p_id and arquivado_em is null for update;
  if not found or v.situacao <> 'aberta' then
    raise exception 'Esta votação não está aberta.' using errcode = 'P0001';
  end if;
  if v.fecha_em is not null and v.fecha_em <= now() then
    raise exception 'O prazo para votar terminou.' using errcode = 'P0001';
  end if;
  if not interno.pode_votar(p_id, v_eu) then
    raise exception 'Você não está entre os que votam nesta votação (associado ativo%).',
      case v.quem_vota when 'em_dia' then ' e em dia' when 'presentes' then ', em dia e presente na assembleia' else '' end
      using errcode = '42501';
  end if;
  if exists (select 1 from public.votacao_votantes where votacao_id = p_id and pessoa_id = v_eu and arquivado_em is null) then
    raise exception 'Você já votou nesta votação.' using errcode = 'P0001';
  end if;
  select array_agg(distinct x) into v_escolhas from unnest(coalesce(p_opcoes, '{}'::uuid[])) x;
  if v_escolhas is null or cardinality(v_escolhas) < 1 or cardinality(v_escolhas) > v.max_escolhas then
    raise exception 'Escolha de 1 a % opção(ões).', v.max_escolhas using errcode = 'P0001';
  end if;
  select count(*) into v_validas from public.votacao_opcoes o
  where o.votacao_id = p_id and o.arquivado_em is null and o.id = any (v_escolhas);
  if v_validas <> cardinality(v_escolhas) then
    raise exception 'Opção inválida.' using errcode = 'P0001';
  end if;
  insert into public.votacao_votantes (votacao_id, pessoa_id, opcoes)
  values (p_id, v_eu, case when v.secreta then null else v_escolhas end);
  update public.votacao_apuracao set votos = votos + 1 where votacao_id = p_id and opcao_id = any (v_escolhas);
end;
$$;


-- ---------------------------------------------------------------------
-- 6. Eventos e patrimônio
-- ---------------------------------------------------------------------
-- interno.cancelar_inscricao: a versão de 20261121090000_financeiro_blindagem.sql
create or replace function interno.cancelar_inscricao(p_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inscricao public.evento_inscricoes;
  v_motivo text := coalesce(nullif(trim(p_motivo), ''), 'Cancelada');
begin
  select * into v_inscricao from public.evento_inscricoes where id = p_id and arquivado_em is null for update;
  if ((select interno.tenho_perfil('secretaria', 'tesouraria', 'presidencia'))
      or v_inscricao.pessoa_id = (select interno.minha_pessoa_id())) is not true then
    raise exception 'Só a secretaria, a presidência ou o próprio inscrito cancelam a inscrição.' using errcode = '42501';
  end if;
  if not found or v_inscricao.situacao = 'cancelada' then
    raise exception 'Inscrição não encontrada (ou já cancelada).' using errcode = 'P0001';
  end if;
  if v_inscricao.pago_em is not null then
    if not (select interno.tenho_perfil('tesouraria', 'presidencia')) then
      raise exception 'A inscrição já foi paga: a devolução é com a tesouraria.' using errcode = 'P0001';
    end if;
    if coalesce(trim(p_motivo), '') = '' then
      raise exception 'Informe o motivo: o pagamento da inscrição vai ser estornado.' using errcode = 'P0001';
    end if;
    -- o estorno: o lançamento é cancelado (e a inscrição volta a esperar o pagamento, antes de ser cancelada)
    perform interno.cancelar_lancamento(v_inscricao.lancamento_id, 'Estorno da inscrição nº ' || v_inscricao.numero || ': ' || v_motivo);
  elsif not ((select interno.tenho_perfil('secretaria', 'presidencia'))
             or (v_inscricao.pessoa_id is not null and v_inscricao.pessoa_id = (select interno.minha_pessoa_id()))) then
    raise exception 'Só a secretaria, a presidência ou o próprio inscrito cancelam a inscrição.' using errcode = '42501';
  end if;
  update public.evento_inscricoes
  set situacao = 'cancelada', cancelada_em = now(), motivo = v_motivo
  where id = p_id;
end;
$$;

-- interno.cancelar_emprestimo: a versão de 20261117110000_patrimonio.sql
create or replace function interno.cancelar_emprestimo(p_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_emprestimo public.emprestimos;
begin
  select * into v_emprestimo from public.emprestimos where id = p_id and arquivado_em is null for update;
  if (interno.cuido_do_patrimonio() or v_emprestimo.solicitante_id = (select interno.minha_pessoa_id())
      or v_emprestimo.igreja_id in (select interno.igrejas_que_presido())) is not true then
    raise exception 'Só quem pediu, o presidente da igreja ou a equipe cancelam.' using errcode = '42501';
  end if;
  if not found or v_emprestimo.situacao not in ('solicitado', 'aprovado') then
    raise exception 'Só se cancela um pedido antes da retirada.' using errcode = 'P0001';
  end if;
  update public.emprestimos
  set situacao = 'cancelado', motivo = coalesce(nullif(trim(p_motivo), ''), 'Cancelado')
  where id = p_id;
end;
$$;
