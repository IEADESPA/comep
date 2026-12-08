-- =====================================================================
-- FASE 5.5 — ANTES DA REUNIÃO DE 14/12/2026: três correções decididas pelo presidente do COMEP
--
-- 1. S1-02 (decisão de 25/11/2026): quem só tem login, sem perfil, lia o cadastro inteiro de todas as igrejas (o CNPJ, o
--    endereço, o telefone, o e-mail e o nome de quem preside). Agora:
--      - a conta comum, ou o ministro de outra igreja, lê só o que o site mostra: o nome, a sigla, o bairro e a
--        denominação (as colunas públicas da tabela; é o que deixa o nome da igreja aparecer nas outras listas);
--      - o ministro ligado àquela igreja (vínculo atual, associado ativo) vê a ficha inteira dela, o mesmo que quem
--        preside, sem editar (a política de alterar não muda);
--      - quem cadastrou a igreja que está em análise continua vendo a ficha dela;
--      - a secretaria e a presidência continuam vendo todas (só elas abrem as telas com a ficha: Igrejas, Ministros,
--        Inscrições e Credenciais);
--      - os documentos (a ata) continuam só com quem preside e a secretaria (as políticas deles não mudam).
--    A ficha inteira sai por `fichas_das_igrejas`; a lista para escolher a igreja (o pedido de associação, a troca e a
--    correção), por `igrejas_para_escolher`. A visão das pendências da credencial deixa de ler o CNPJ direto.
--
-- 2. S4 (S2-03; decisão de 25/11/2026): o consentimento do WhatsApp, que o termo chama de opcional, valia "sim" para
--    quem nunca escolheu. Agora nasce "não" e só vale "sim" para quem ligou. O "sim" gravado até aqui nasceu marcado
--    (a tela do termo vinha com o WhatsApp ligado, e a linha criada só com os aniversariantes ganhava o padrão "sim"):
--    pela decisão do presidente de 07/12/2026 ("pode pedir de novo a escolha do WhatsApp"), ele não vale como
--    consentimento e volta a "não"; a pessoa escolhe de novo, com a opção desmarcada. Nada se apaga: a auditoria guarda
--    o antes de cada linha. Os aniversariantes sempre nasceram "não" e ficam como estão. A pessoa vê a mudança em
--    Meu perfil › Privacidade, "Quem mexeu nos meus dados", que passa a mostrar as escolhas de avisos e aparições.
--
-- 3. A conferência dos documentos da igreja (decisão de 07/12/2026): o documento que a secretaria ou a presidência
--    lança pela ficha da igreja (o módulo Igrejas: a ficha e o cadastro da igreja) entra já conferido, mesmo quando
--    a pessoa preside aquela igreja; fica gravado por onde chegou (`canal`) e o motivo (`motivo_conferencia`), e por
--    eles na auditoria. O que chega pela Minha igreja (o portal de quem preside) continua na fila da secretaria, e
--    ninguém confere o que ele mesmo mandou por lá. A tela diz o caminho (`pela_secretaria`, sim ou não); sem ele (a
--    tela de antes, enquanto o site novo não é publicado), vale a regra de antes e o canal fica vazio, para a migração
--    poder entrar antes do site sem mudar nada para quem usa. O documento sem o canal gravado (o de antes desta
--    migração) pode ser conferido por quem o mandou, se ele for da secretaria ou da presidência: é o caso do
--    presidente, que travou ao lançar os documentos da própria igreja; ele não ganha poder novo, porque poderia lançar
--    de novo pela ficha.
--    A igreja em análise que a própria pessoa cadastrou continua esperando outra pessoa (a análise não é de quem
--    cadastrou). As outras travas de "ninguém faz o próprio" (pagamentos, despesas, perfis, o próprio pedido de
--    associação, a correção do próprio cadastro, ativar a igreja que cadastrou) não mudam.
--
-- `enviar_documento_igreja` parte da definição de 20261204220000_termo_presidente_da_igreja.sql (a do texto
-- "presidente da igreja"); `conferir_documento_igreja`, da de 20261119100100_regularizacao_igrejas.sql;
-- `minha_privacidade`, da de 20261128090000_termo_adiar_e_retirar.sql; `privacidade_de`, da de
-- 20261121120000_termo_privacidade.sql; `historico_dos_meus_dados`, da de 20261126170000_igreja_edita_ministros.sql.
-- "create or replace" mantém as permissões. Nada se apaga.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. S1-02: as igrejas
-- ---------------------------------------------------------------------
revoke select on public.igrejas from authenticated;
grant select (id, nome, sigla, denominacao_id, bairro_id) on public.igrejas to authenticated;

alter policy "igrejas: todos com login leem" on public.igrejas rename to "igrejas: todos com login leem só as colunas públicas";

-- As igrejas de que a pessoa vê a ficha inteira (além da secretaria e da presidência, que veem todas)
create function interno.igrejas_que_vejo_inteiras()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  -- o ministro (associado ativo) ligado hoje à igreja: quem preside, o secretário dela e os outros ministros
  select v.igreja_id
  from public.vinculos_igreja v
  where v.pessoa_id = (select interno.minha_pessoa_id())
    and v.fim is null
    and v.arquivado_em is null
    and interno.associado_ativo(v.pessoa_id)
  union
  -- e a igreja de que ela cuida (a que preside sem bloqueio e a que cadastrou e está em análise)
  select x from interno.igrejas_que_cuido() x;
$$;

-- A ficha inteira das igrejas que a pessoa pode ver (com p_id, só a daquela igreja)
create function interno.fichas_das_igrejas(p_id uuid default null)
returns setof public.igrejas
language sql
stable
security definer
set search_path = ''
as $$
  select g.*
  from public.igrejas g
  where (p_id is null or g.id = p_id)
    and ((select interno.tenho_perfil('secretaria', 'presidencia'))
         or g.id in (select x from interno.igrejas_que_vejo_inteiras() x));
$$;

-- A lista para escolher a igreja (o pedido de associação, a troca e a correção): só o que o site mostra
create function interno.igrejas_para_escolher()
returns table (id uuid, nome text, sigla text, denominacao text, bairro text)
language sql
stable
security definer
set search_path = ''
as $$
  select g.id, g.nome, g.sigla, d.nome, b.nome
  from public.igrejas g
  left join public.denominacoes d on d.id = g.denominacao_id
  left join public.bairros b on b.id = g.bairro_id
  where g.arquivado_em is null and g.cadastro <> 'em_analise'
  order by g.nome;
$$;

-- A pendência "Igreja sem CNPJ" da credencial, sem abrir o CNPJ para quem lê a lista
create function interno.igreja_sem_cnpj(p_igreja_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.igrejas g
    where g.id = p_igreja_id and g.cnpj is null and g.cadastro <> 'sem_registro'
  );
$$;

-- A visão de 20261119170000_credencial_modelos.sql, só com o CNPJ lido pela função acima
create or replace view public.vw_pendencias_credencial
with (security_invoker = true)
as
select
  v.id as associado_id,
  v.pessoa_id,
  v.numero_registro,
  v.nome,
  v.igreja_id,
  v.igreja,
  array_remove(
    array[case when p.foto_caminho is null then 'Sem foto' end]
    || coalesce(interno.pendencias_identidade(p.id), '{}'::text[])
    || array[
      case when v.titulo_id is null then 'Sem título' end,
      case when v.igreja_id is null then 'Sem igreja' end,
      case when v.igreja_id is not null and v.funcao is null and not v.pastor_presidente then 'Sem a função na igreja' end,
      case when v.igreja_id is not null and i.sigla is null then 'Igreja sem sigla' end,
      case when v.igreja_id is not null and interno.igreja_sem_cnpj(v.igreja_id) then 'Igreja sem CNPJ' end
    ],
    null
  ) as pendencias
from public.vw_associados v
join public.associados a on a.id = v.id
join public.pessoas p on p.id = v.pessoa_id
left join public.igrejas i on i.id = v.igreja_id
where v.situacao = 'ativo' and a.arquivado_em is null;

create function public.fichas_das_igrejas(p_id uuid default null)
returns setof public.igrejas language sql stable security invoker set search_path = '' as $$
  select * from interno.fichas_das_igrejas(p_id);
$$;
create function public.igrejas_para_escolher()
returns table (id uuid, nome text, sigla text, denominacao text, bairro text)
language sql stable security invoker set search_path = '' as $$
  select * from interno.igrejas_para_escolher();
$$;


-- ---------------------------------------------------------------------
-- 2. S4: o WhatsApp nasce "não"
-- ---------------------------------------------------------------------
alter table public.privacidade_escolhas alter column receber_whatsapp set default false;
comment on column public.privacidade_escolhas.receber_whatsapp is
  'Opcional (LGPD, art. 7º, I, e art. 8º): só vale "sim" para quem ligou. Sem escolha, é "não" (decisão de 25/11/2026).';

-- o "sim" que nasceu marcado não vale como consentimento (decisão do presidente de 07/12/2026): volta a "não", e a
-- pessoa escolhe de novo (o gatilho da auditoria guarda o "sim" de antes de cada linha)
update public.privacidade_escolhas set receber_whatsapp = false where receber_whatsapp and arquivado_em is null;

create or replace function interno.minha_privacidade()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_eu uuid := (select interno.minha_pessoa_id());
  v_esc public.privacidade_escolhas;
begin
  if v_eu is null then
    raise exception 'Entre no sistema para ver a sua privacidade.' using errcode = '42501';
  end if;
  select * into v_esc from public.privacidade_escolhas where pessoa_id = v_eu and arquivado_em is null;
  return jsonb_build_object(
    'receber_whatsapp', coalesce(v_esc.receber_whatsapp, false),
    'aparecer_aniversariantes', coalesce(v_esc.aparecer_aniversariantes, false),
    'aceites', coalesce((
      select jsonb_agg(jsonb_build_object('termo_id', t.id, 'versao', t.versao, 'aceito_em', a.aceito_em, 'aparelho', a.aparelho) order by t.versao desc)
      from public.termo_aceites a join public.termos_uso t on t.id = a.termo_id
      where a.pessoa_id = v_eu and a.arquivado_em is null
    ), '[]'::jsonb),
    'pedidos', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'tipo', tipo, 'texto', texto, 'situacao', situacao, 'resposta', resposta,
                                          'criado_em', criado_em, 'respondido_em', respondido_em, 'responder_ate', responder_ate)
                       order by criado_em desc)
      from public.pedidos_titular where pessoa_id = v_eu and arquivado_em is null
    ), '[]'::jsonb),
    'quem_mexeu', interno.quem_mexeu_nos_dados(v_eu, 90)
  );
end;
$$;

create or replace function interno.privacidade_de(p_pessoa uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_esc public.privacidade_escolhas;
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia', 'tesouraria')) then
    raise exception 'Só a secretaria, a tesouraria e a presidência veem as escolhas de privacidade de outra pessoa.' using errcode = '42501';
  end if;
  select * into v_esc from public.privacidade_escolhas where pessoa_id = p_pessoa and arquivado_em is null;
  return jsonb_build_object('receber_whatsapp', coalesce(v_esc.receber_whatsapp, false));
end;
$$;

-- "Quem mexeu nos meus dados" (Meu perfil › Privacidade) passa a mostrar as escolhas de avisos e aparições (reconferência
-- de 07/12/2026, R-4): quem tinha o "sim" vê que "O sistema mudou as suas escolhas" no dia desta migração, e o que a
-- própria pessoa muda aparece como "Você mudou". Só o nome do dado, nunca o valor (a regra da função). Parte da definição
-- de 20261126170000_igreja_edita_ministros.sql; a única mudança é 'privacidade_escolhas' na lista das tabelas.
create or replace function interno.historico_dos_meus_dados()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_eu      uuid := (select interno.minha_pessoa_id());
  v_usuario uuid := (select auth.uid());
  v_desde   timestamptz := now() - interval '90 days';
begin
  if v_eu is null then
    raise exception 'Entre no sistema para ver o histórico dos seus dados.' using errcode = '42501';
  end if;
  return coalesce((
    with momentos as (
      select m.criado_em as t from public.mudancas_igreja m where m.pessoa_id = v_eu
      union
      select m.desfeita_em from public.mudancas_igreja m where m.pessoa_id = v_eu and m.desfeita_em is not null
      union
      select c.respondido_em from public.pedidos_correcao c where c.pessoa_id = v_eu and c.respondido_em is not null
    ),
    da_igreja as (
      select m.criado_em as em, jsonb_build_object(
        'tipo', 'igreja',
        'em', m.criado_em,
        'quem', q.nome,
        'como', m.papel,
        'igreja', g.nome,
        'campo', m.campo,
        'antes', m.antes,
        'depois', m.depois,
        'desfeita', m.desfeita_em is not null,
        'desfeita_em', m.desfeita_em
      ) as item
      from public.mudancas_igreja m
      join public.pessoas q on q.id = m.feito_por
      join public.igrejas g on g.id = m.igreja_id
      where m.pessoa_id = v_eu and m.arquivado_em is null and m.criado_em > v_desde
      order by m.criado_em desc
      limit 60
    ),
    correcoes as (
      select c.respondido_em as em, jsonb_build_object(
        'tipo', 'correcao',
        'em', c.respondido_em,
        'quem', r.nome,
        'campo', c.campo,
        'documento', (select a.documento from public.pedidos_correcao_anexos a
                      where a.pedido_id = c.id and a.papel = 'prova' and a.arquivado_em is null
                      order by a.criado_em desc limit 1),
        'pedido_por_mim', c.pedido_por = v_eu
      ) as item
      from public.pedidos_correcao c
      left join public.pessoas r on r.id = c.respondido_por
      where c.pessoa_id = v_eu and c.situacao = 'atendido' and c.campo is not null and c.arquivado_em is null
        and c.respondido_em > v_desde
      order by c.respondido_em desc
      limit 60
    ),
    achados as (
      (select a.tabela, a.operacao, a.usuario_id, a.ocorrido_em, a.dados_antes, a.dados_depois
         from public.auditoria a
        where a.tabela = 'pessoas' and a.registro_id = v_eu::text and a.ocorrido_em > v_desde
        order by a.ocorrido_em desc
        limit 60)
      union all
      (select a.tabela, a.operacao, a.usuario_id, a.ocorrido_em, null::jsonb, null::jsonb
         from public.auditoria a
        where coalesce(a.dados_depois ->> 'pessoa_id', a.dados_antes ->> 'pessoa_id') = v_eu::text
          and a.tabela in ('associados', 'vinculos_igreja', 'titulos_pessoa', 'cobrancas', 'informes_pagamento',
                           'pedidos_correcao', 'pedidos_associacao', 'perfis_acesso', 'privacidade_escolhas')
          and a.ocorrido_em > v_desde
        order by a.ocorrido_em desc
        limit 60)
    ),
    da_auditoria as (
      select a.ocorrido_em as em, case when a.tabela = 'pessoas' then jsonb_build_object(
          'tipo', 'cadastro',
          'em', a.ocorrido_em,
          'quem', coalesce(p.nome, 'O sistema'),
          'proprio', a.usuario_id is not distinct from v_usuario and v_usuario is not null,
          'operacao', a.operacao,
          -- só o nome dos campos que mudaram, nunca o valor
          'campos', coalesce((
            select jsonb_agg(k order by k)
            from jsonb_object_keys(coalesce(a.dados_depois, '{}'::jsonb)) k
            where a.operacao = 'UPDATE' and k not in ('atualizado_em', 'criado_em', 'criado_por')
              and (a.dados_antes -> k) is distinct from (a.dados_depois -> k)
          ), '[]'::jsonb)
        ) else jsonb_build_object(
          'tipo', 'outro',
          'em', a.ocorrido_em,
          'quem', coalesce(p.nome, 'O sistema'),
          'proprio', a.usuario_id is not distinct from v_usuario and v_usuario is not null,
          'o_que', a.tabela,
          'operacao', a.operacao
        ) end as item
      from achados a
      left join public.pessoas p on p.usuario_id = a.usuario_id
      where a.ocorrido_em not in (select t from momentos)
    )
    select jsonb_agg(t.item order by t.em desc)
    from (
      select * from (
        select em, item from da_igreja
        union all
        select em, item from correcoes
        union all
        select em, item from da_auditoria
      ) u
      order by u.em desc
      limit 60
    ) t
  ), '[]'::jsonb);
end;
$$;


-- ---------------------------------------------------------------------
-- 3. A conferência dos documentos da igreja
-- ---------------------------------------------------------------------
alter table public.igreja_documentos
  add column canal text check (canal is null or canal in ('igrejas', 'portal')),
  add column motivo_conferencia text check (motivo_conferencia is null or length(motivo_conferencia) between 3 and 300);
comment on column public.igreja_documentos.canal is
  'Por onde o documento chegou: "igrejas" (a ficha ou o cadastro da igreja, pela secretaria ou pela presidência) ou "portal" (a Minha igreja). Vazio: mandado pela tela de antes de 07/12/2026, que não dizia o caminho.';
comment on column public.igreja_documentos.motivo_conferencia is
  'Por que o documento foi conferido por quem o mandou (sem uma segunda pessoa). Fica na auditoria.';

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
                                        natureza, muda_natureza, situacao, conferido_por, conferido_em, canal,
                                        motivo_conferencia)
  values (p_igreja_id, v_tipo, left(nullif(trim(p_dados ->> 'descricao'), ''), 300), v_partes -> 0 ->> 'caminho', v_eu,
          v_de, v_ate, v_natureza, v_muda,
          (case when v_confere then 'conferido' else 'pendente' end)::public.situacao_documento_igreja,
          case when v_confere then v_eu end, case when v_confere then now() end,
          v_canal,
          case when v_confere then 'Lançado pela secretaria/presidência.' end)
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

-- Conferir (ou recusar com o motivo). Ninguém confere o que ele mesmo mandou pela Minha igreja; o documento mandado
-- pela tela de antes de 07/12/2026 (sem o canal gravado), quem é da secretaria ou da presidência e o mandou pode
-- resolver, menos o da igreja em análise que ele mesmo cadastrou (nem pela ficha ele entraria conferido).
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
  end if;
end;
$$;


-- ---------------------------------------------------------------------
-- 4. Permissões (ninguém recebe DELETE; o visitante não chama nada daqui)
-- ---------------------------------------------------------------------
revoke all on function interno.igrejas_que_vejo_inteiras() from public;
grant execute on function interno.igrejas_que_vejo_inteiras() to authenticated;
revoke all on function interno.fichas_das_igrejas(uuid) from public;
grant execute on function interno.fichas_das_igrejas(uuid) to authenticated;
revoke all on function interno.igrejas_para_escolher() from public;
grant execute on function interno.igrejas_para_escolher() to authenticated;
revoke all on function interno.igreja_sem_cnpj(uuid) from public;
grant execute on function interno.igreja_sem_cnpj(uuid) to authenticated;

revoke all on function public.fichas_das_igrejas(uuid) from public, anon;
grant execute on function public.fichas_das_igrejas(uuid) to authenticated;
revoke all on function public.igrejas_para_escolher() from public, anon;
grant execute on function public.igrejas_para_escolher() to authenticated;
