-- =====================================================================
-- A CREDENCIAL, ANTES DE O MÓDULO ABRIR (issue #163, 15/12/2026)
--
-- 1. O título suspenso na lista da secretaria. Os dados da credencial e a consulta pública do QR Code já dizem se o
--    título está suspenso pela igreja (20261126170000; PROJETO.md, 4.2); faltava a lista do módulo. Só o sim ou não: o
--    motivo continua só na ficha do ministro, para a secretaria e a presidência.
-- 2. O obrigatório não sai da credencial (PROJETO.md, 4.5): o banco recusa salvar e pôr em uso um desenho sem ele.
-- 3. Na posse, a credencial nova nasce sem a foto pública da antiga, que fica na pasta do código antigo.
--
-- Não toca em dado nenhum: nem nas versões gravadas do desenho (elas não mudam nem se apagam; a frase de voto que a
-- faixa antiga trazia sai no aplicativo, ao desenhar), nem na que está em uso.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. O título suspenso na lista
-- ---------------------------------------------------------------------
-- A definição de 20261126150000_regras_regularizacao.sql, só com o campo titulo_suspenso
create or replace function interno.lista_credenciais()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência veem a lista das credenciais.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'fim_mandato', (select c.fim_mandato from public.config_credencial c where c.id),
    'dias_readequacao', (select c.dias_readequacao from public.config_igrejas c where c.id),
    'credenciais', coalesce((
      select jsonb_agg(jsonb_build_object(
        'pessoa_id', pc.pessoa_id,
        'numero_registro', pc.numero_registro,
        'nome', pc.nome,
        'igreja_id', pc.igreja_id,
        'igreja', pc.igreja,
        'pendencias', to_jsonb(pc.pendencias),
        'em_dia', interno.esta_em_dia(pc.pessoa_id),
        'readequacao', interno.em_readequacao(pc.pessoa_id),
        'prazo_readequacao', interno.prazo_readequacao(pc.igreja_id),
        'modelo_id', q.modelo_id,
        'modelo', m.nome,
        'valida_ate', coalesce(cr.valida_ate, (select c.fim_mandato from public.config_credencial c where c.id)),
        'titulo_suspenso', interno.titulo_suspenso(pc.pessoa_id)
      ) order by pc.nome)
      from public.vw_pendencias_credencial pc
      left join interno.modelos_dos_associados(interno.modelos_ativos(), current_date) q on q.pessoa_id = pc.pessoa_id
      left join public.credencial_modelos m on m.id = q.modelo_id
      left join public.credenciais cr on cr.pessoa_id = pc.pessoa_id
        and cr.substituida_em is null and cr.renovada_em is null and cr.arquivado_em is null
    ), '[]'::jsonb)
  );
end;
$$;


-- ---------------------------------------------------------------------
-- 2. O obrigatório não sai
-- ---------------------------------------------------------------------
-- Recusa o desenho em que um obrigatório não aparece inteiro e legível pelo menos uma vez (na frente ou no verso): o
-- nome, o nº de registro, a validade, o QR Code, a foto, o nome e o símbolo do COMEP e, no de readequação, a faixa.
-- A mesma conta do editor (conferirObrigatorios, em src/utilitarios/modeloCredencial.ts), fora a cor e o que está por
-- cima, que só o editor confere. As medidas mínimas são escolha técnica, a confirmar com o presidente.
create function interno.exigir_obrigatorios(p_desenho jsonb, p_tipo text)
returns void
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_faltam text;
begin
  with itens as (
    select
      i.tipo, i.arquivo, coalesce(i.texto, '') as texto, coalesce(i.quebrar, false) as quebrar,
      coalesce(i.x, 0) as x, coalesce(i.y, 0) as y, coalesce(i.w, 10) as w, coalesce(i.h, 5) as h,
      coalesce(i.rotacao, 0)::double precision as giro, coalesce(i.opacidade, 1) as opacidade, coalesce(i.tamanho, 7) as tamanho,
      -- a menor letra que o texto pode ter, em mm (sem mínimo escolhido, diminui até 45%)
      case when i.tipo = 'texto' and coalesce(i.encolher, true)
           then least(coalesce(i.tamanho, 7), greatest(5.2, coalesce(i.minimo, coalesce(i.tamanho, 7) * 0.45)))
           else coalesce(i.tamanho, 7) end * 25.4 / 72 as letra,
      -- cada dado ocupa o de costume: um nome de 20 letras, um nº de 4, uma data de 10
      length(regexp_replace(
        replace(replace(coalesce(i.texto, ''), '{nome}', repeat('n', 20)), '{numero}', repeat('n', 4)), '\{[a-z_]+\}', repeat('n', 10), 'g'
      )) as letras,
      coalesce((p_desenho #>> '{cartao,largura}')::numeric, 85.6) as largura_cartao,
      coalesce((p_desenho #>> '{cartao,altura}')::numeric, 53.98) as altura_cartao
    from jsonb_array_elements((p_desenho #> '{frente,elementos}') || (p_desenho #> '{verso,elementos}')) as e (item)
    cross join lateral jsonb_to_record(e.item) as i (
      tipo text, arquivo text, texto text, quebrar boolean, encolher boolean, x numeric, y numeric, w numeric, h numeric,
      rotacao numeric, opacidade numeric, tamanho numeric, minimo numeric
    )
  ),
  -- inteiro no cartão, com o giro, e do tamanho de se ler
  legiveis as (
    select i.* from itens i
    cross join lateral (select (i.w * abs(cosd(i.giro)) + i.h * abs(sind(i.giro))) / 2 as largura,
                               (i.w * abs(sind(i.giro)) + i.h * abs(cosd(i.giro))) / 2 as altura) as meia
    where i.x + i.w / 2 - meia.largura >= -0.05 and i.x + i.w / 2 + meia.largura <= i.largura_cartao + 0.05
      and i.y + i.h / 2 - meia.altura >= -0.05 and i.y + i.h / 2 + meia.altura <= i.altura_cartao + 0.05
      and case i.tipo
            when 'qr' then least(i.w, i.h) >= 15
            when 'foto' then i.w >= 18 and i.h >= 24
            when 'imagem' then least(i.w, i.h) >= 5 and i.opacidade > 0.5
            when 'texto' then i.tamanho >= 5.2 and i.opacidade > 0.5 and i.h >= i.letra
              and i.w * case when i.quebrar then greatest(1, floor(i.h / (i.letra * 1.15))) else 1 end >= i.letras * i.letra * 0.5
            -- a faixa em pé leva o texto em pé
            when 'faixa' then i.tamanho >= 5.2 and least(i.w, i.h) >= i.letra and greatest(i.w, i.h) >= i.letras * i.letra * 0.5
            else false
          end
  )
  select string_agg(o.nome, ', ' order by o.n) into v_faltam
  from (values
    (1, 'o nome', exists (select 1 from legiveis l where l.tipo = 'texto' and position('{nome}' in l.texto) > 0)),
    (2, 'o nº de registro', exists (select 1 from legiveis l where l.tipo = 'texto' and position('{numero}' in l.texto) > 0)),
    (3, 'a validade', exists (select 1 from legiveis l where l.tipo = 'texto' and position('{validade}' in l.texto) > 0)),
    (4, 'o QR Code', exists (select 1 from legiveis l where l.tipo = 'qr')),
    (5, 'a foto', exists (select 1 from legiveis l where l.tipo = 'foto')),
    -- a linha da assinatura ("Presidente do COMEP") não é o cabeçalho
    (6, 'o nome do COMEP', exists (select 1 from legiveis l where l.tipo = 'texto' and position('{' in l.texto) = 0
                                     and replace(l.texto, 'Presidente do COMEP', '') ~ '\mCOMEP\M')),
    (7, 'o símbolo do COMEP', exists (select 1 from legiveis l where l.tipo = 'imagem' and l.arquivo = 'logo')),
    (8, 'a faixa "Em readequação"', p_tipo <> 'readequacao'
                                     or exists (select 1 from legiveis l where l.tipo = 'faixa' and l.texto ~* 'readequa(c|ç)(a|ã)o'))
  ) as o (n, nome, tem)
  where not o.tem;
  if v_faltam is not null then
    raise exception 'Na credencial falta, ou não dá para ler: %. É obrigatório e não sai. Abra o desenho no editor, acerte e salve.', v_faltam
      using errcode = 'P0001';
  end if;
end;
$$;
revoke all on function interno.exigir_obrigatorios(jsonb, text) from public;

-- A definição de 20261119170000_credencial_modelos.sql, só com a conferência dos obrigatórios
create or replace function interno.salvar_versao_modelo(p_modelo_id uuid, p_desenho jsonb, p_descricao text, p_usar boolean)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_modelo public.credencial_modelos;
  v_id uuid;
begin
  perform interno.exigir_cuidar_dos_modelos();
  if coalesce(trim(p_descricao), '') = '' then
    raise exception 'Descreva o que mudou (ex.: logo oficial no cabeçalho).' using errcode = 'P0001';
  end if;
  select * into v_modelo from public.credencial_modelos where id = p_modelo_id and arquivado_em is null for update;
  if not found then
    raise exception 'Modelo não encontrado.' using errcode = 'P0001';
  end if;
  insert into public.modelos_credencial (modelo, descricao, modelo_id) values (p_desenho, trim(p_descricao), p_modelo_id)
  returning id into v_id;
  -- depois do insert: o formato do desenho já foi conferido pela tabela (recusado aqui, nada se grava)
  perform interno.exigir_obrigatorios(p_desenho, v_modelo.tipo);
  if p_usar then
    update public.credencial_modelos set versao_id = v_id, em_uso = true where id = p_modelo_id;
    if v_modelo.tipo = 'padrao' then
      update public.config_credencial set modelo_id = v_id where id;
    end if;
  end if;
  return v_id;
end;
$$;

-- A definição de 20261119170000_credencial_modelos.sql, só com a conferência ao pôr em uso: vale para qualquer caminho
-- ("Salvar e usar", "Usar" na lista de versões e "Pôr em uso"). Nome, ordem, regra e pagamento não passam por ela.
create or replace function interno.proteger_modelo_credencial()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_trocou boolean;
begin
  if tg_op = 'UPDATE' then
    if new.tipo is distinct from old.tipo then
      raise exception 'O tipo do modelo não muda: crie outro modelo.' using errcode = 'P0001';
    end if;
    if old.arquivado_em is not null then
      raise exception 'Este modelo já está arquivado.' using errcode = 'P0001';
    end if;
    if new.arquivado_em is not null and new.tipo in ('padrao', 'readequacao') then
      raise exception 'O modelo padrão e o da readequação não se arquivam.' using errcode = 'P0001';
    end if;
  end if;
  if new.versao_id is not null then
    v_trocou := tg_op = 'INSERT' or new.versao_id is distinct from old.versao_id;
    if v_trocou and not exists (select 1 from public.modelos_credencial v
                                where v.id = new.versao_id and v.modelo_id = new.id and v.arquivado_em is null) then
      raise exception 'Esta versão do desenho não é deste modelo.' using errcode = 'P0001';
    end if;
    -- pôr em uso (ou trocar a que está em uso) pede os obrigatórios; a que já está em uso não é conferida de novo
    if new.em_uso and (v_trocou or not old.em_uso) then
      perform interno.exigir_obrigatorios((select v.modelo from public.modelos_credencial v where v.id = new.versao_id), new.tipo);
    end if;
  end if;
  return new;
end;
$$;


-- ---------------------------------------------------------------------
-- 3. A posse: a credencial nova sem a foto pública da antiga
-- ---------------------------------------------------------------------
-- A definição de 20261113190000_revisao_fase3.sql, só sem copiar o endereço da foto, que leva o código antigo. O código
-- novo só aparece quando alguém abre a credencial, e aí a foto vai para a pasta dela (src/dados/credencial.ts).
create or replace function interno.registrar_novo_mandato(p_fim date)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_config public.config_credencial;
  v_atual public.credenciais;
  v_renovadas integer := 0;
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência registram o novo mandato.' using errcode = '42501';
  end if;
  select * into v_config from public.config_credencial where id for update;
  if v_config.fim_mandato is null then
    raise exception 'Informe primeiro o fim do mandato em curso (Configurações → Credencial).' using errcode = 'P0001';
  end if;
  if p_fim is null or p_fim <= v_config.fim_mandato or p_fim <= current_date then
    raise exception 'O fim do novo mandato precisa ser depois do fim do mandato atual e depois de hoje.' using errcode = 'P0001';
  end if;

  for v_atual in
    select c.* from public.credenciais c
    where c.substituida_em is null and c.renovada_em is null and c.arquivado_em is null
      and exists (select 1 from public.associados a where a.pessoa_id = c.pessoa_id and a.arquivado_em is null and a.situacao = 'ativo')
    order by c.pessoa_id
    for update
  loop
    update public.credenciais
    set renovada_em = now(), valida_ate = v_config.fim_mandato
    where id = v_atual.id;
    insert into public.credenciais (pessoa_id, codigo)
    values (v_atual.pessoa_id, replace(gen_random_uuid()::text, '-', ''));
    v_renovadas := v_renovadas + 1;
  end loop;

  update public.config_credencial set fim_mandato = p_fim where id;
  return v_renovadas;
end;
$$;
