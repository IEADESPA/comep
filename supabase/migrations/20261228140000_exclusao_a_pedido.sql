-- A exclusão a pedido, do lado de quem pede e da secretaria (telas 23.7, 23.8 e 23.9; issues #213 e #97; decisões de 22/12/2026).
--
--   * Quem está só no pedido de associação desiste e pede para apagar os dados, sem esperar resposta.
--   * "Mudei de ideia": dentro dos 30 dias, a exclusão para na hora. O desligamento, quem desfaz é a secretaria ou a presidência. Vale o dia
--     em que a pessoa tocou (coordenação, 31/12/2026): quem tocou no prazo não o perde pela demora; quem não tocou volta pela assembleia.
--   * Quem deu um sinal de volta depois da retirada é avisado, e a secretaria marca "Confirmado com a pessoa" (coordenação, 31/12/2026).
--   * Nos 30 dias, o login de quem saiu abre uma página só, e o banco recusa o resto.
--   * A data em que os dados saem vem sempre daqui. Com a limpeza desligada, ela vem vazia: a tela não promete um dia.
--
-- A limpeza (20261228130000) continua desligada: nada aqui liga.

set local lock_timeout = '5s';

-- ---------------------------------------------------------------------
-- 1. O pedido do titular guarda a volta atrás e a situação de antes
-- ---------------------------------------------------------------------
alter table public.pedidos_titular
  add column if not exists desistiu_em           timestamptz,
  add column if not exists desistiu_por          uuid references public.pessoas (id),
  add column if not exists como_desistiu         text check (length(trim(como_desistiu)) between 3 and 500),
  add column if not exists pedido_associacao_id  uuid references public.pedidos_associacao (id),
  add column if not exists situacao_antes        public.situacao_pedido,
  add constraint pedidos_titular_volta_atras check (desistiu_em is null or situacao = 'desistiu');
create index pedidos_titular_desistiu_por on public.pedidos_titular (desistiu_por);
create index pedidos_titular_pedido_associacao on public.pedidos_titular (pedido_associacao_id);
comment on column public.pedidos_titular.desistiu_em is
  'Quando a pessoa voltou atrás (a resposta de antes, se houve, continua em respondido_em: é a prova dela).';
comment on column public.pedidos_titular.como_desistiu is
  'Como a pessoa pediu para parar a exclusão, escrito por quem a parou (vazio: ela mesma, pelo sistema).';
comment on column public.pedidos_titular.pedido_associacao_id is
  'O pedido de associação que fechou junto com este, de quem está só no pedido; situacao_antes é o ponto em que ele estava.';

-- ---------------------------------------------------------------------
-- 2. As contas: num lugar só, para a limpeza, a tela e a secretaria
-- ---------------------------------------------------------------------
-- O último pedido de retirada, se ele foi atendido, mesmo que depois a pessoa tenha voltado atrás. (O que ela cancelou antes da
-- resposta tem a própria pessoa em respondido_por.)
create function interno.retirada_atendida(p_pessoa uuid)
returns public.pedidos_titular
language sql
stable
security definer
set search_path = ''
as $$
  select t.* from public.pedidos_titular t
  where t.id = (
      select x.id from public.pedidos_titular x
      where x.pessoa_id = p_pessoa and x.tipo = 'retirada' and x.arquivado_em is null
      order by x.criado_em desc, x.id desc limit 1)
    and (t.situacao = 'atendido' or (t.desistiu_em is not null and t.respondido_por is distinct from t.pessoa_id));
$$;

-- O dia em que os dados saem: a limpeza conta os mesmos 30 dias, do mesmo ponto (interno.limpeza_conta_desde)
create function interno.limpeza_dia(p_retirada public.pedidos_titular)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select interno.hoje_comep(interno.limpeza_conta_desde(p_retirada)) + 30;
$$;

-- Ainda dá para voltar atrás? A regra mora só aqui: vale para a pessoa e para a secretaria, até a véspera do dia em que os dados saem. De quem
-- já tocou em "Mudei de ideia", conta o dia em que tocou, e não o dia em que a secretaria desfaz a saída.
create function interno.da_para_voltar_atras(p_retirada public.pedidos_titular)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select interno.hoje_comep(case when p_retirada.situacao = 'desistiu' then p_retirada.desistiu_em else interno.limpeza_agora() end)
         < interno.limpeza_dia(p_retirada);
$$;

-- O desligamento que a retirada registrou: nasceu na mesma transação da resposta. Vazio: não houve, já foi desfeito, ou a pessoa saiu
-- por outro motivo.
create function interno.desligamento_da_retirada(p_retirada public.pedidos_titular)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select d.id
  from public.desligamentos d join public.associados a on a.id = d.associado_id
  where a.pessoa_id = p_retirada.pessoa_id and a.arquivado_em is null and a.situacao = 'desligado'
    and d.arquivado_em is null and d.inciso = 'I' and d.criado_em = p_retirada.respondido_em;
$$;

create function interno.exclusao_ja_feita(p_retirada public.pedidos_titular)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from interno.limpezas_dados l where l.pessoa_id = p_retirada.pessoa_id and l.criado_em >= p_retirada.criado_em);
$$;

-- ---------------------------------------------------------------------
-- 3. Uma página só: quem saiu e está esperando a exclusão
-- ---------------------------------------------------------------------
-- A retirada foi atendida por alguém, a pessoa não tem associação ativa nem perfil, e nada disso aconteceu de novo depois. Quem voltou
-- atrás no prazo continua na página até a secretaria desfazer o desligamento. Quem está só no pedido de associação não entra
-- aqui: a retirada dele não tem quem responda.
create function interno.so_esta_pagina(p_pessoa uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_retirada public.pedidos_titular := interno.retirada_atendida(p_pessoa);
begin
  if v_retirada.id is null or v_retirada.respondido_por is null then
    return false;
  end if;
  if v_retirada.situacao = 'desistiu'
     and (interno.desligamento_da_retirada(v_retirada) is null or not interno.da_para_voltar_atras(v_retirada)) then
    return false;
  end if;
  return not exists (
      select 1 from public.associados a
      where a.pessoa_id = p_pessoa and a.arquivado_em is null and (a.situacao = 'ativo' or a.criado_em > v_retirada.respondido_em))
    and not exists (
      select 1 from public.desligamentos d join public.associados a on a.id = d.associado_id
      where a.pessoa_id = p_pessoa and d.arquivado_em is null and d.criado_em > v_retirada.respondido_em)
    and not exists (
      select 1 from public.perfis_acesso f
      where f.pessoa_id = p_pessoa and (f.arquivado_em is null or f.criado_em > v_retirada.respondido_em));
end;
$$;

-- A ficha de quem está logado, sempre: só para as três funções da página (minha_exclusao, mudar_de_ideia e meus_dados, esta também por
-- interno.meus_cadastros)
create function interno.minha_ficha()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id
  from public.pessoas p
  where p.usuario_id = (select auth.uid())
    and p.arquivado_em is null
  limit 1;
$$;

-- O ponto único da trava: para o resto do banco (as regras das tabelas, dos arquivos e as funções), quem está na página única é como um
-- login sem cadastro. A função nova que usar interno.minha_pessoa_id() já nasce fechada para ele.
create or replace function interno.minha_pessoa_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select f.id from (select interno.minha_ficha() as id) f where not interno.so_esta_pagina(f.id);
$$;

-- Editar o próprio cadastro também passa por ela (ver o próprio nome continua: é por ele que o site reconhece a conta)
alter policy "pessoas: editar o próprio cadastro, ou secretaria/presidência" on public.pessoas
  using (id = (select interno.minha_pessoa_id()) or (select interno.tenho_perfil('secretaria', 'presidencia')))
  with check (id = (select interno.minha_pessoa_id()) or (select interno.tenho_perfil('secretaria', 'presidencia')));

-- Os arquivos da conta que foi ligada ao cadastro (#112): interno.meus_cadastros passa a servir também quem está na página única, para baixar
-- os dados; a regra dos arquivos continua fechada para ele.
alter policy "documentos: o titular vê os da conta que foi ligada" on storage.objects
  using (
    bucket_id = 'documentos'
    and (storage.foldername(name))[1] = 'pessoas'
    and (select interno.minha_pessoa_id()) is not null
    and (storage.foldername(name))[2] in (select x::text from interno.meus_cadastros() x)
  );

-- ---------------------------------------------------------------------
-- 4. Pequenas trocas em funções grandes
-- ---------------------------------------------------------------------
-- Cada uma troca um trecho da definição que estiver no banco, e não a função inteira: outros trabalhos também mexem nelas. Se o trecho
-- não estiver lá uma vez exata, a migração para.
do $$
declare
  v_troca record;
  v_def   text;
begin
  for v_troca in
    select * from (values
      -- a pessoa na página única também baixa os dados dela, e o arquivo diz quando ela voltou atrás e quando a volta foi confirmada
      ('interno.meus_dados()', 'v_eu      uuid := (select interno.minha_pessoa_id());', 'v_eu      uuid := (select interno.minha_ficha());'),
      ('interno.meus_dados()', 'p.responder_ate, p.respondido_em, p.arquivado_em', 'p.responder_ate, p.respondido_em, p.desistiu_em, p.volta_confirmada_em, p.arquivado_em'),
      ('interno.meus_cadastros()', '  select interno.minha_pessoa_id()
  union
  select l.conta_pessoa_id from public.ligacoes_cadastro l
  where l.pessoa_id = (select interno.minha_pessoa_id())',
       '  select interno.minha_ficha()
  union
  select l.conta_pessoa_id from public.ligacoes_cadastro l
  where l.pessoa_id = (select interno.minha_ficha())'),
      -- o aviso de que a conta foi ligada: o nome só no texto, que é o que sai do sino dos outros (parte 5)
      ('interno.usar_codigo_ligado(text)', '''pedido'', v_nome || '' ligou a conta ao cadastro'',
    ''Usou o código',
       '''pedido'', ''Conta ligada ao cadastro'',
    v_nome || '' usou o código'),
      -- quem pediu para apagar e voltou atrás ainda pode ter a conta ligada: a marca é da própria pessoa, no pedido que já fica com a conta
      ('interno.o_que_impede_ligar(uuid)', '''pedidos_titular.pessoa_id'', ', '''pedidos_titular.desistiu_por'', ''pedidos_titular.pessoa_id'', ''pedidos_titular.respondido_por'', '),
      -- "Continuar com o pedido": só o pedido que as funções deste arquivo reabrem (quem usa o aplicativo não consegue pôr a marca)
      ('interno.regras_pedido()', 'if old.situacao in (''aprovado'', ''recusado'', ''desistiu'') then',
       'if old.situacao = ''desistiu'' and current_setting(''comep.reabrir_pedido'', true) = old.id::text then
    return new;
  end if;
  if old.situacao in (''aprovado'', ''recusado'', ''desistiu'') then'),
      -- a volta atrás tem data própria
      ('interno.limpeza_impede_refazer(uuid,timestamptz)', 't.situacao = ''desistiu'' and t.respondido_em > p_de',
       't.situacao = ''desistiu'' and coalesce(t.desistiu_em, t.respondido_em) > p_de'),
      -- o pedido novo toma o lugar dos avisos do anterior no sino da secretaria e da presidência
      ('interno.pedir_retirada(text,boolean)', 'returning id, responder_ate into v_id, v_prazo;', 'returning id, responder_ate into v_id, v_prazo;
  perform interno.recolher_avisos_da_exclusao(v_eu);'),
      -- a lista do que sai passa a ter coluna que não é de texto (uma data, uma ligação): vazia, sem dizer o tipo
      ('interno.apagar_dados_da_pessoa(uuid,timestamptz)', 'string_agg(format(''%1$I = case when %1$I is not null then %2$L end'', s.coluna, s.troca), '', '') as trocas',
       'string_agg(case when s.troca is null then format(''%I = null'', s.coluna)
                       else format(''%1$I = case when %1$I is not null then %2$L end'', s.coluna, s.troca) end, '', '') as trocas')
    ) x (funcao, de, para)
  loop
    v_def := pg_get_functiondef(v_troca.funcao::regprocedure);
    if (length(v_def) - length(replace(v_def, v_troca.de, ''))) <> length(v_troca.de) then
      raise exception 'A função % mudou: confira o trecho "%" antes de aplicar.', v_troca.funcao, v_troca.de;
    end if;
    execute replace(v_def, v_troca.de, v_troca.para);
  end loop;
end;
$$;

-- Os avisos da ligação que já foram mandados ficam como os novos
update public.notificacoes
set titulo = 'Conta ligada ao cadastro', texto = regexp_replace(titulo, ' ligou a conta ao cadastro$', '') || ' usou' || substr(texto, 5)
where chave like 'ligacao:%' and titulo like '% ligou a conta ao cadastro' and texto like 'Usou %';

-- ---------------------------------------------------------------------
-- 5. O que sai de quem nunca foi associado
-- ---------------------------------------------------------------------
-- A mesma lista de antes. De quem nunca teve número (só o pedido de associação), saem também o nome, a igreja e o título: não há
-- registro de associado a guardar. Cada linha cai em um grupo só, e por isso é gravada uma vez, com todas as colunas dela.
-- A ficha da conta que foi ligada ao cadastro de um associado (limpeza_fichas_de), vista sozinha, também é dele.
create function interno.limpeza_foi_associado(p_fichas uuid[])
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_foi boolean := exists (select 1 from public.associados a where a.pessoa_id = any (p_fichas));
begin
  if not v_foi and to_regclass('public.ligacoes_cadastro') is not null then
    execute $sql$
      select exists (
        select 1 from public.ligacoes_cadastro l
        join public.associados a on a.pessoa_id = l.pessoa_id
        join public.pessoas c on c.id = l.conta_pessoa_id and c.usuario_id is null and c.arquivado_em is not null
        where l.conta_pessoa_id = any ($1) and l.ligado_em is not null and l.arquivado_em is null)
    $sql$ into v_foi using p_fichas;
  end if;
  return v_foi;
end;
$$;

-- Os avisos que a secretaria e a presidência receberam sobre os pedidos de retirada destas fichas. O texto deles diz o nome da pessoa: o aviso
-- novo sobre um pedido, com o nome no texto, precisa do começo da chave dele aqui.
create function interno.avisos_da_exclusao(p_fichas uuid[])
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select n.id from public.notificacoes n
  where n.chave in (
    select c.comeco || t.id
    from public.pedidos_titular t cross join (values ('retirada:'), ('exclusao-do-pedido:'), ('exclusao-desistiu:')) c (comeco)
    where t.pessoa_id = any (p_fichas));
$$;

create or replace function interno.limpeza_o_que_sai()
returns table (tabela text, da_pessoa text, coluna text, dado text, troca text)
language sql
immutable
set search_path = ''
as $$
  select v.tabela, v.da_pessoa || g.condicao, v.coluna, v.dado,
         case v.troca when 'texto' then 'Apagado a pedido (LGPD).' when 'nome' then 'Pessoa apagada (LGPD)' when '' then null else v.troca end
  from (values
    ('todos', 'public.pessoas',              'id = any ($1)',        'telefone',              'telefone',                  ''),
    ('todos', 'public.pessoas',              'id = any ($1)',        'email',                 'email',                     ''),
    ('todos', 'public.pessoas',              'id = any ($1)',        'cpf',                   'cpf',                       ''),
    ('todos', 'public.pessoas',              'id = any ($1)',        'nome_pai',              'filiacao',                  ''),
    ('todos', 'public.pessoas',              'id = any ($1)',        'nome_mae',              'filiacao',                  ''),
    ('todos', 'public.pessoas',              'id = any ($1)',        'foto_caminho',          'foto',                      ''),
    ('nunca', 'public.pessoas',              'id = any ($1)',        'nome',                  'nome',                      'nome'),
    ('todos', 'public.pedidos_associacao',   'pessoa_id = any ($1)', 'foto_caminho',          'foto',                      ''),
    ('todos', 'public.pedidos_associacao',   'pessoa_id = any ($1)', 'comprovante_caminho',   'comprovante_do_titulo',     ''),
    ('todos', 'public.pedidos_associacao',   'pessoa_id = any ($1)', 'observacoes',           'texto_escrito_pela_pessoa', ''),
    ('nunca', 'public.pedidos_associacao',   'pessoa_id = any ($1)', 'igreja_id',             'igreja_e_titulo',           ''),
    ('nunca', 'public.pedidos_associacao',   'pessoa_id = any ($1)', 'igreja_informada',      'igreja_e_titulo',           ''),
    ('nunca', 'public.pedidos_associacao',   'pessoa_id = any ($1)', 'igreja_bairro',         'igreja_e_titulo',           ''),
    ('nunca', 'public.pedidos_associacao',   'pessoa_id = any ($1)', 'denominacao_informada', 'igreja_e_titulo',           ''),
    ('nunca', 'public.pedidos_associacao',   'pessoa_id = any ($1)', 'funcao',                'igreja_e_titulo',           ''),
    ('nunca', 'public.pedidos_associacao',   'pessoa_id = any ($1)', 'titulo_id',             'igreja_e_titulo',           ''),
    ('nunca', 'public.pedidos_associacao',   'pessoa_id = any ($1)', 'titulo_desde',          'igreja_e_titulo',           ''),
    ('todos', 'public.credenciais',          'pessoa_id = any ($1)', 'foto_publica',          'foto_da_credencial',        ''),
    ('todos', 'public.pedidos_correcao',     'pessoa_id = any ($1)', 'texto',                 'pedido_de_correcao',        'texto'),
    ('todos', 'public.pedidos_correcao',     'pessoa_id = any ($1)', 'valor_atual',           'pedido_de_correcao',        ''),
    ('todos', 'public.pedidos_correcao',     'pessoa_id = any ($1)', 'valor_pedido',          'pedido_de_correcao',        'texto'),
    ('todos', 'public.pedidos_correcao',     'pessoa_id = any ($1)', 'resposta',              'pedido_de_correcao',        'texto'),
    ('todos', 'public.evento_inscricoes',    'pessoa_id = any ($1)', 'telefone',              'inscricao_em_evento',       ''),
    ('todos', 'public.evento_inscricoes',    'pessoa_id = any ($1)', 'origem',                'inscricao_em_evento',       ''),
    ('nunca', 'public.evento_inscricoes',    'pessoa_id = any ($1)', 'nome',                  'inscricao_em_evento',       'nome'),
    ('nunca', 'public.evento_inscricoes',    'pessoa_id = any ($1)', 'igreja',                'inscricao_em_evento',       ''),
    ('todos', 'public.justificativas_falta', 'pessoa_id = any ($1)', 'texto',                 'texto_escrito_pela_pessoa', 'texto'),
    ('todos', 'public.pedidos_troca_igreja', 'pessoa_id = any ($1)', 'observacao',            'texto_escrito_pela_pessoa', ''),
    ('todos', 'public.pedidos_titular',      'pessoa_id = any ($1)', 'texto',                 'texto_escrito_pela_pessoa', 'texto'),
    ('todos', 'public.inscricoes_push',      'pessoa_id = any ($1)', 'endpoint',              'aviso_no_celular',          'https://apagado.invalid/'),
    ('todos', 'public.inscricoes_push',      'pessoa_id = any ($1)', 'p256dh',                'aviso_no_celular',          'texto'),
    ('todos', 'public.inscricoes_push',      'pessoa_id = any ($1)', 'auth',                  'aviso_no_celular',          'texto'),
    ('todos', 'public.inscricoes_push',      'pessoa_id = any ($1)', 'aparelho',              'aviso_no_celular',          ''),
    ('todos', 'public.notificacoes',         'pessoa_id = any ($1)', 'titulo',                'aviso_do_sino',             'texto'),
    ('todos', 'public.notificacoes',         'pessoa_id = any ($1)', 'texto',                 'aviso_do_sino',             'texto'),
    -- o nome sai também do sino dos outros; o título, o dia e o endereço do aviso ficam
    ('nunca', 'public.notificacoes',         'id in (select interno.avisos_da_exclusao($1))', 'texto', 'aviso_do_sino',   'texto'),
    ('nunca', 'public.notificacoes',         'chave in (select ''ligacao:'' || l.id from public.ligacoes_cadastro l where l.pessoa_id = any ($1))', 'texto', 'aviso_do_sino', 'texto')
  ) as v (de_quem, tabela, da_pessoa, coluna, dado, troca)
  join (values
    ('foi',   ' and interno.limpeza_foi_associado($1)'),
    ('nunca', ' and not interno.limpeza_foi_associado($1)')
  ) as g (quem, condicao) on v.de_quem = 'todos' or v.de_quem = g.quem;
$$;

-- ---------------------------------------------------------------------
-- 6. Voltar atrás
-- ---------------------------------------------------------------------
-- A trava é a da limpeza, na mesma ordem: os pedidos de associação e, depois, a pessoa. Se a limpeza estiver apagando agora, espera; e
-- quem chega depois encontra "já foi apagado".
create function interno.travar_para_a_exclusao(p_pessoa uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.pedidos_associacao d where d.pessoa_id = p_pessoa order by d.id for update;
  perform 1 from public.pessoas p where p.id = p_pessoa for update;
end;
$$;

-- O pedido de exclusão vira desistência, e o de associação que fechou junto volta ao ponto em que estava
create function interno.cancelar_exclusao(p_retirada public.pedidos_titular, p_por uuid, p_como text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- a resposta dada fica como estava; o pedido que ninguém respondeu fecha com a própria pessoa como quem o fechou
  update public.pedidos_titular
  set situacao = 'desistiu', desistiu_em = coalesce(desistiu_em, now()), desistiu_por = coalesce(desistiu_por, p_por), como_desistiu = p_como,
      respondido_em = coalesce(respondido_em, now()), respondido_por = case when respondido_em is null then p_por else respondido_por end,
      resposta = coalesce(resposta, 'A própria pessoa desistiu do pedido, pelo sistema.')
  where id = p_retirada.id;
  if p_retirada.pedido_associacao_id is not null then
    perform set_config('comep.reabrir_pedido', p_retirada.pedido_associacao_id::text, true);
    update public.pedidos_associacao
    set situacao = p_retirada.situacao_antes, decisao_por = null, decisao_em = null
    where id = p_retirada.pedido_associacao_id and situacao = 'desistiu';
    perform set_config('comep.reabrir_pedido', '', true);
  end if;
end;
$$;

-- Só o último aviso sobre a exclusão de uma pessoa fica no sino da secretaria e da presidência, e nenhum depois que ela para a exclusão: quem
-- pede e volta atrás várias vezes não o enche. Os de antes saem do sino e não vão mais ao celular, mas ficam guardados. (Na ordem do envio,
-- para um não travar o outro.)
create function interno.recolher_avisos_da_exclusao(p_pessoa uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.notificacoes n set arquivado_em = now()
  from (
    select x.id from public.notificacoes x
    where x.arquivado_em is null and x.id in (select interno.avisos_da_exclusao(array[p_pessoa])) order by x.id for update) v
  where n.id = v.id;
$$;

create function interno.o_numero(p_pessoa uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select lpad(a.numero_registro::text, greatest(4, length(a.numero_registro::text)), '0')
  from public.associados a where a.pessoa_id = p_pessoa and a.arquivado_em is null order by a.criado_em desc limit 1;
$$;

-- "Desistir do pedido", "Mudei de ideia" e "Continuar com o pedido": a própria pessoa
create function interno.mudar_de_ideia()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu       uuid := (select interno.minha_ficha());
  v_ultima   public.pedidos_titular;
  v_nome     text;
  v_numero   text;
  v_saiu     boolean;
begin
  if v_eu is null then
    raise exception 'Entre no sistema para voltar atrás.' using errcode = '42501';
  end if;
  perform interno.travar_para_a_exclusao(v_eu);
  select * into v_ultima from public.pedidos_titular t
  where t.pessoa_id = v_eu and t.tipo = 'retirada' and t.arquivado_em is null
  order by t.criado_em desc, t.id desc limit 1 for update;
  if v_ultima.id is null or v_ultima.situacao not in ('pendente', 'atendido')
     or (v_ultima.situacao = 'atendido' and not interno.so_esta_pagina(v_eu) and interno.limpeza_voltou(v_eu, v_ultima.respondido_em)) then
    raise exception 'Não há pedido para cancelar.' using errcode = 'P0001';
  end if;
  if interno.exclusao_ja_feita(v_ultima) then
    raise exception 'Os seus dados já foram apagados: não dá mais para voltar atrás por aqui.' using errcode = 'P0001';
  end if;
  if v_ultima.situacao = 'atendido' and not interno.da_para_voltar_atras(v_ultima) then
    raise exception 'Os 30 dias para voltar atrás terminaram em %. %', to_char(interno.limpeza_dia(v_ultima) - 1, 'DD/MM/YYYY'),
      case when v_ultima.respondido_por is null then 'Para se associar, mande um pedido novo.' else 'Agora, a volta é pela assembleia: fale com a secretaria.' end
      using errcode = 'P0001';
  end if;
  v_saiu := v_ultima.situacao = 'atendido' and interno.desligamento_da_retirada(v_ultima) is not null;
  perform interno.cancelar_exclusao(v_ultima, v_eu, null);

  select p.nome into v_nome from public.pessoas p where p.id = v_eu;
  v_numero := interno.o_numero(v_eu);
  perform interno.recolher_avisos_da_exclusao(v_eu);
  perform interno.notificar(
    array(select x from unnest(interno.quem_responde_ao_titular()) x where x <> v_eu), 'pedido',
    case when v_saiu then 'Quer voltar ao COMEP' when v_ultima.pedido_associacao_id is not null then 'Continua com o pedido de associação' else 'Desistiu da exclusão' end,
    case
      when v_saiu then v_nome || coalesce(', nº ' || v_numero, '') || ', mudou de ideia no prazo: nada é apagado. Desfaça o desligamento: '
        || 'a pessoa está esperando.'
      when v_ultima.pedido_associacao_id is not null then v_nome || ' voltou atrás: o pedido de associação está de novo com a secretaria, no ponto em que estava.'
      else v_nome || ' desistiu do pedido de exclusão dos dados. Não precisa responder.' end,
    '/configuracoes/termo', 'exclusao-desistiu:' || v_ultima.id, false, now());
end;
$$;

-- Este cadastro é de quem está logado? O de hoje ou o da conta que foi ligada a ele (#112), também depois de trocar de login: na dúvida, outra
-- pessoa confirma. (interno.limpeza_fichas_de só conta a ligação feita com o login de hoje: lá, na dúvida, nada se apaga.)
create function interno.e_cadastro_meu(p_pessoa_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_pessoa_id = (select interno.minha_pessoa_id())
      or exists (
        select 1 from public.ligacoes_cadastro l
        where l.conta_pessoa_id = p_pessoa_id and l.pessoa_id = (select interno.minha_pessoa_id()) and l.ligado_em is not null);
$$;

-- Por que quem está logado não pode parar esta exclusão (vazio: pode). A lista usa para mostrar o botão; a função, para recusar.
create function interno.por_que_nao_parar(p_retirada public.pedidos_titular)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_retirada.id is null
     or (p_retirada.situacao = 'desistiu' and interno.desligamento_da_retirada(p_retirada) is null)
     or (p_retirada.situacao = 'atendido' and not interno.so_esta_pagina(p_retirada.pessoa_id)
         and interno.limpeza_voltou(p_retirada.pessoa_id, p_retirada.respondido_em)) then
    return 'Não há exclusão para parar nesta pessoa.';
  end if;
  if interno.e_cadastro_meu(p_retirada.pessoa_id) then
    return 'Ninguém confirma a própria volta: peça a outra pessoa da secretaria ou à presidência.';
  end if;
  if interno.exclusao_ja_feita(p_retirada) then
    return 'Os dados desta pessoa já foram apagados: a volta é pela assembleia.';
  end if;
  if not interno.da_para_voltar_atras(p_retirada) then
    return 'Os 30 dias terminaram em ' || to_char(interno.limpeza_dia(p_retirada) - 1, 'DD/MM/YYYY') || ': agora, a volta é só pela assembleia.';
  end if;
  -- quem tinha perfil ou cargo da diretoria quando saiu: a mesma regra do desligamento
  if not (select interno.tenho_perfil('presidencia')) and (
    exists (
      select 1 from public.perfis_acesso f
      where f.pessoa_id = p_retirada.pessoa_id and f.arquivado_em = p_retirada.respondido_em
        and f.perfil in ('secretaria', 'tesouraria', 'presidencia', 'admin_tecnico', 'conselho_fiscal'))
    or exists (
      select 1 from public.mandatos m
      where m.pessoa_id = p_retirada.pessoa_id and m.arquivado_em is null and m.motivo_encerramento = 'Desligado do COMEP (Art. 8º)'
        and m.encerrado_em >= interno.hoje_comep(p_retirada.respondido_em))
  ) then
    return 'Esta pessoa era da diretoria: quem desfaz é a presidência.';
  end if;
  return null;
end;
$$;

-- "Parar a exclusão" (23.9): a secretaria ou a presidência, a pedido da pessoa feito dentro dos 30 dias, e sem assembleia. O associado volta com
-- o mesmo número e só com o perfil de Ministro. Os outros perfis, os cargos, as comissões e a presidência da igreja não voltam sozinhos.
create function interno.desfazer_desligamento(p_pessoa_id uuid, p_como_pediu text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu           uuid := (select interno.minha_pessoa_id());
  v_retirada     public.pedidos_titular;
  v_desligamento uuid;
  v_nao          text;
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência param a exclusão.' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_como_pediu, ''))) not between 3 and 500 then
    raise exception 'Escreva como a pessoa pediu (de 3 a 500 letras).' using errcode = 'P0001';
  end if;
  perform interno.travar_para_a_exclusao(p_pessoa_id);
  v_retirada := interno.retirada_atendida(p_pessoa_id);
  v_nao := interno.por_que_nao_parar(v_retirada);
  if v_nao is not null then
    raise exception '%', v_nao using errcode = 'P0001';
  end if;
  v_desligamento := interno.desligamento_da_retirada(v_retirada);
  perform interno.cancelar_exclusao(v_retirada, v_eu, trim(p_como_pediu));
  if v_desligamento is not null then
    update public.associados a set situacao = 'ativo'
    where a.id = (select d.associado_id from public.desligamentos d where d.id = v_desligamento);
    update public.desligamentos set arquivado_em = now() where id = v_desligamento;
  end if;
  -- o aviso que pedia para responder ou desfazer já não pede nada
  perform interno.recolher_avisos_da_exclusao(p_pessoa_id);
  perform interno.notificar(
    array[p_pessoa_id], 'pedido',
    case when v_desligamento is not null then 'Você voltou ao COMEP' else 'A exclusão dos seus dados parou' end,
    case when v_desligamento is not null
         then 'O seu desligamento foi desfeito, e nada foi apagado. O seu número é o mesmo: ' || interno.o_numero(p_pessoa_id)
              || '. Os perfis de acesso e os cargos de antes não voltam sozinhos.'
         when v_retirada.pedido_associacao_id is not null then 'Nada foi apagado, e o seu pedido de associação continua do ponto em que estava.'
         else 'Nada foi apagado.' end,
    '/painel', 'exclusao-parada:' || v_retirada.id, false, now());
end;
$$;

-- "Confirmado com a pessoa": quem deu um sinal de volta disse à secretaria que fica. Nada muda no cadastro dela; só os lembretes param. Se um
-- dia quiser sair, ela pede de novo, e o pedido novo recomeça do zero.
create function interno.confirmar_volta(p_pessoa_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu       uuid := (select interno.minha_pessoa_id());
  v_retirada public.pedidos_titular;
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência confirmam a volta.' using errcode = '42501';
  end if;
  if interno.e_cadastro_meu(p_pessoa_id) then
    raise exception 'Ninguém confirma a própria volta: peça a outra pessoa da secretaria ou à presidência.' using errcode = 'P0001';
  end if;
  perform interno.travar_para_a_exclusao(p_pessoa_id);
  select * into v_retirada from interno.limpeza_volta_por_confirmar(p_pessoa_id);
  if v_retirada.id is null then
    raise exception 'Não há volta para confirmar nesta pessoa.' using errcode = 'P0001';
  end if;
  update public.pedidos_titular set volta_confirmada_em = now(), volta_confirmada_por = v_eu where id = v_retirada.id;
  -- os lembretes de todo mês e o aviso da pessoa já não pedem nada: saem do sino, e ficam guardados (na ordem do envio)
  update public.notificacoes n set arquivado_em = now()
  from (
    select x.id from public.notificacoes x
    where x.arquivado_em is null and (x.chave = 'limpeza-volta:' || v_retirada.id or x.chave like 'limpeza-conferir:%:' || p_pessoa_id)
    order by x.id for update) v
  where n.id = v.id;
end;
$$;

-- ---------------------------------------------------------------------
-- 7. Quem está só no pedido de associação
-- ---------------------------------------------------------------------
-- Nunca foi associado e não tem perfil de acesso
create function interno.so_tem_o_pedido(p_pessoa uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (select 1 from public.associados a where a.pessoa_id = p_pessoa)
     and not exists (select 1 from public.perfis_acesso f where f.pessoa_id = p_pessoa and f.arquivado_em is null);
$$;

-- "Desistir e apagar os meus dados" (23.7): o pedido de associação fecha, a retirada nasce atendida e a secretaria é avisada. Tudo ou nada.
create function interno.apagar_meu_pedido(p_motivo text, p_entendi boolean)
returns date
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu     uuid := (select interno.minha_pessoa_id());
  v_motivo text := nullif(trim(coalesce(p_motivo, '')), '');
  v_pedido public.pedidos_associacao;
  v_ultima public.pedidos_titular;
  v_id     uuid;
begin
  if v_eu is null then
    raise exception 'Entre no sistema para fazer o pedido.' using errcode = '42501';
  end if;
  if not coalesce(p_entendi, false) then
    raise exception 'Marque o "Entendi" para apagar os seus dados.' using errcode = 'P0001';
  end if;
  if length(v_motivo) > 2000 then
    raise exception 'O motivo pode ter até 2.000 letras.' using errcode = 'P0001';
  end if;
  perform interno.travar_para_a_exclusao(v_eu);
  if not interno.so_tem_o_pedido(v_eu) then
    raise exception 'Isto é para quem ainda não é do COMEP: use "Retirar o consentimento", em Meu perfil › Privacidade.' using errcode = 'P0001';
  end if;
  select * into v_ultima from public.pedidos_titular t
  where t.pessoa_id = v_eu and t.tipo = 'retirada' and t.arquivado_em is null order by t.criado_em desc, t.id desc limit 1;
  if v_ultima.situacao = 'pendente' or (v_ultima.situacao = 'atendido' and not interno.limpeza_voltou(v_eu, v_ultima.criado_em)) then
    raise exception 'Você já pediu para apagar os seus dados.' using errcode = 'P0001';
  end if;
  select * into v_pedido from public.pedidos_associacao p
  where p.pessoa_id = v_eu and p.arquivado_em is null and p.situacao in ('enviado', 'pendencia', 'aguardando_assembleia');
  if v_pedido.situacao = 'aguardando_assembleia' then
    raise exception 'O seu pedido de associação já foi para a assembleia. Para desistir agora, fale com a secretaria.' using errcode = 'P0001';
  end if;
  if v_pedido.id is not null then
    update public.pedidos_associacao set situacao = 'desistiu' where id = v_pedido.id;
  end if;
  insert into public.pedidos_titular (pessoa_id, tipo, texto, situacao, resposta, respondido_em, pedido_associacao_id, situacao_antes)
  values (v_eu, 'retirada', v_motivo, 'atendido', 'Atendido na hora: quem ainda não é associado não espera resposta.', now(), v_pedido.id, v_pedido.situacao)
  returning id into v_id;
  perform interno.recolher_avisos_da_exclusao(v_eu);
  perform interno.notificar(
    interno.quem_responde_ao_titular(), 'pedido', 'Desistiu e pediu para apagar os dados',
    (select p.nome from public.pessoas p where p.id = v_eu)
      || case when v_pedido.id is null then ', que ainda não tinha mandado o pedido de associação,' else ' desistiu do pedido de associação e' end
      || ' pediu para apagar os dados (LGPD). Não precisa de resposta.',
    '/configuracoes/termo', 'exclusao-do-pedido:' || v_id, false, now());
  return (interno.minha_exclusao() ->> 'sai_em')::date;
end;
$$;

-- Com a exclusão marcada, um pedido de associação novo deixaria os dois valendo ao mesmo tempo: o caminho é "Continuar com o pedido"
create function interno.pedido_novo_durante_a_exclusao()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_retirada public.pedidos_titular := interno.retirada_atendida(new.pessoa_id);
begin
  if v_retirada.situacao = 'atendido' and v_retirada.respondido_por is null and new.pessoa_id = (select interno.minha_ficha())
     and interno.da_para_voltar_atras(v_retirada) and not interno.limpeza_voltou(new.pessoa_id, v_retirada.criado_em) then
    raise exception 'Você pediu para apagar os seus dados. Se mudou de ideia, abra Meu perfil › Privacidade e toque em "%".',
      case when v_retirada.pedido_associacao_id is null then 'Mudei de ideia' else 'Continuar com o pedido' end using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger pedido_novo_durante_a_exclusao
  before insert on public.pedidos_associacao
  for each row execute function interno.pedido_novo_durante_a_exclusao();

-- ---------------------------------------------------------------------
-- 8. O que a pessoa vê
-- ---------------------------------------------------------------------
-- situacao: nenhuma, esperando (a resposta), nos_30_dias, passou (os 30 dias, e os dados ainda estão aqui) ou voltando (mudou de ideia; falta
-- a secretaria). sai_em só vem com a limpeza ligada e sem nada pendente; com pendência, vem conferindo, sem dizer o motivo. sinal_de_volta: o
-- que aconteceu depois da retirada, até a secretaria confirmar com a pessoa.
create function interno.minha_exclusao()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_eu       uuid := (select interno.minha_ficha());
  v_ultima   public.pedidos_titular;
  v_pagina   boolean;
  v_situacao text := 'nenhuma';
  v_ligada   boolean := interno.limpeza_ligada();
  v_confere  boolean := false;
begin
  if v_eu is null then
    raise exception 'Entre no sistema para ver o pedido.' using errcode = '42501';
  end if;
  v_pagina := interno.so_esta_pagina(v_eu);
  select * into v_ultima from public.pedidos_titular t
  where t.pessoa_id = v_eu and t.tipo = 'retirada' and t.arquivado_em is null
  order by t.criado_em desc, t.id desc limit 1;
  if v_ultima.situacao = 'pendente' then
    v_situacao := 'esperando';
  elsif v_ultima.situacao = 'desistiu' and v_pagina then
    v_situacao := 'voltando';
  elsif v_ultima.situacao = 'atendido'
        and (v_pagina or not interno.limpeza_voltou(v_eu, case when v_ultima.respondido_por is null then v_ultima.criado_em else v_ultima.respondido_em end)) then
    v_situacao := case when interno.da_para_voltar_atras(v_ultima) then 'nos_30_dias' else 'passou' end;
    v_confere := v_ligada and array_remove(interno.limpeza_impedimentos(v_eu), 'prazo') <> '{}';
  end if;
  return jsonb_build_object(
    'situacao', v_situacao,
    'so_esta_pagina', v_pagina,
    'nome', (select p.nome from public.pessoas p where p.id = v_eu),
    'numero', interno.o_numero(v_eu),
    'pedido_em', case when v_situacao <> 'nenhuma' then v_ultima.criado_em end,
    'responder_ate', case when v_situacao = 'esperando' then v_ultima.responder_ate end,
    'saiu_em', case when v_pagina then (select d.data from public.desligamentos d where d.id = interno.desligamento_da_retirada(v_ultima)) end,
    'voltar_ate', case when v_situacao = 'nos_30_dias' then interno.limpeza_dia(v_ultima) - 1 end,
    'sai_em', case when v_situacao = 'nos_30_dias' and v_ligada and not v_confere then interno.limpeza_dia(v_ultima) end,
    -- quem ainda não pediu vê, antes de confirmar, o dia em que sairia
    'se_pedir_hoje', case when v_situacao = 'nenhuma' and v_ligada then interno.hoje_comep(interno.limpeza_agora()) + 30 end,
    'limpeza_ligada', v_ligada,
    'conferindo', v_confere,
    'tem_pedido', v_situacao <> 'nenhuma' and v_ultima.pedido_associacao_id is not null,
    'sinal_de_volta', case when v_situacao = 'nenhuma' then interno.limpeza_sinal_por_confirmar(v_eu) end
  );
end;
$$;

-- ---------------------------------------------------------------------
-- 9. O que a secretaria e a presidência acompanham (23.9)
-- ---------------------------------------------------------------------
create function interno.exclusao_json(p_pedido public.pedidos_titular)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_apagado  timestamptz := (select min(l.criado_em) from interno.limpezas_dados l where l.pedido_id = p_pedido.id);
  v_ligada   boolean := interno.limpeza_ligada();
  v_atendida public.pedidos_titular := interno.retirada_atendida(p_pedido.pessoa_id);
  v_etapa    text := p_pedido.situacao;
  v_impede   text[] := '{}';
  v_confirma boolean := false;
  v_dia      date;
begin
  if v_apagado is not null then
    v_etapa := 'apagado';
  elsif v_atendida.id = p_pedido.id then
    v_dia := interno.limpeza_dia(p_pedido);
    if p_pedido.situacao = 'desistiu' then
      v_etapa := case when interno.desligamento_da_retirada(p_pedido) is not null and interno.da_para_voltar_atras(p_pedido) then 'voltando' else 'desistiu' end;
    elsif not interno.so_esta_pagina(p_pedido.pessoa_id)
          and interno.limpeza_voltou(p_pedido.pessoa_id, case when p_pedido.respondido_por is null then p_pedido.criado_em else p_pedido.respondido_em end) then
      v_etapa := 'voltou';
    else
      v_etapa := case when interno.da_para_voltar_atras(p_pedido) then 'nos_30_dias' else 'passou' end;
      v_impede := array_remove(interno.limpeza_impedimentos(p_pedido.pessoa_id), 'prazo');
    end if;
    -- a conta é cara: só para quem já se sabe que voltou
    if (v_etapa = 'voltou' or 'voltou' = any (v_impede)) and not interno.e_cadastro_meu(p_pedido.pessoa_id) then
      v_confirma := exists (select 1 from interno.limpeza_volta_por_confirmar(p_pedido.pessoa_id));
    end if;
  end if;
  return jsonb_build_object(
    'id', p_pedido.id, 'pessoa_id', p_pedido.pessoa_id, 'tipo', p_pedido.tipo, 'texto', p_pedido.texto, 'situacao', p_pedido.situacao,
    'resposta', p_pedido.resposta, 'criado_em', p_pedido.criado_em, 'responder_ate', p_pedido.responder_ate, 'respondido_em', p_pedido.respondido_em,
    'nome', (select p.nome from public.pessoas p where p.id = p_pedido.pessoa_id),
    'numero', interno.o_numero(p_pedido.pessoa_id),
    'em_aberto', interno.valor_em_aberto(p_pedido.pessoa_id),
    'do_pedido', p_pedido.tipo = 'retirada' and p_pedido.respondido_em is not null and p_pedido.respondido_por is null,
    'tem_pedido', p_pedido.pedido_associacao_id is not null,
    'etapa', v_etapa,
    'voltar_ate', case when v_etapa = 'nos_30_dias' then v_dia - 1 end,
    'sai_em', case when v_etapa = 'nos_30_dias' and v_ligada then v_dia end,
    'limpeza_ligada', v_ligada,
    -- um impedimento sem frase própria (que a limpeza ganhe depois) nunca some: vira "algo a conferir"
    'falta', (
      select string_agg(y.texto, ', ' order by y.ordem)
      from (
        select distinct coalesce(x.ordem, 9) as ordem, coalesce(x.texto, 'algo a conferir') as texto
        from unnest(v_impede) as i (codigo)
        left join (values (1, 'pedido_pendente', 'pedido sem resposta'), (2, 'divida', 'dívida, pagamento por conferir ou bens emprestados'),
                          (3, 'mandato', 'mandato em vigor'), (4, 'perfil', 'perfil de acesso'), (5, 'guarda', 'dados guardados por um motivo da lei'),
                          (6, 'recusa', 'exclusão recusada por conferir')) x (ordem, codigo, texto) on x.codigo = i.codigo
      ) y),
    'apagado_em', v_apagado,
    'desistiu_em', p_pedido.desistiu_em,
    'pode_parar', v_etapa in ('nos_30_dias', 'voltando') and interno.por_que_nao_parar(p_pedido) is null,
    'tem_desligamento', v_etapa in ('nos_30_dias', 'voltando') and interno.desligamento_da_retirada(p_pedido) is not null,
    'pode_confirmar', v_confirma,
    'volta_confirmada_em', p_pedido.volta_confirmada_em
  );
end;
$$;

create function interno.pedidos_de_exclusao()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria e a presidência veem os pedidos de exclusão.' using errcode = '42501';
  end if;
  -- o que espera alguém primeiro; depois, do mais novo para o mais antigo
  return coalesce((
    select jsonb_agg(x.j order by (x.j ->> 'etapa' in ('pendente', 'voltando') or (x.j ->> 'pode_confirmar')::boolean) desc, x.criado_em desc, x.id)
    from (select t.id, t.criado_em, interno.exclusao_json(t) as j from public.pedidos_titular t where t.arquivado_em is null) x
  ), '[]'::jsonb);
end;
$$;

-- A página de um pedido: o mesmo da lista, com quem atendeu e o que saiu (os tipos de dado, nunca o dado)
create function interno.etapas_da_exclusao(p_pedido uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_pedido public.pedidos_titular;
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria e a presidência veem os pedidos de exclusão.' using errcode = '42501';
  end if;
  select * into v_pedido from public.pedidos_titular t where t.id = p_pedido and t.arquivado_em is null;
  if not found then
    raise exception 'Pedido não encontrado.' using errcode = 'P0001';
  end if;
  return interno.exclusao_json(v_pedido) || jsonb_build_object(
    'respondido_por', (select p.nome from public.pessoas p where p.id = v_pedido.respondido_por),
    'desistiu_por', (select p.nome from public.pessoas p where p.id = v_pedido.desistiu_por),
    'como_desistiu', v_pedido.como_desistiu,
    'volta_confirmada_por', (select p.nome from public.pessoas p where p.id = v_pedido.volta_confirmada_por),
    -- o último dia para voltar atrás, também depois que ele passou
    'prazo_ate', case when v_pedido.tipo = 'retirada' and (v_pedido.situacao = 'atendido' or v_pedido.respondido_por is distinct from v_pedido.pessoa_id)
                           and v_pedido.respondido_em is not null then interno.limpeza_dia(v_pedido) - 1 end,
    'saiu_do_comep', exists (
      select 1 from public.desligamentos d join public.associados a on a.id = d.associado_id
      where a.pessoa_id = v_pedido.pessoa_id and d.criado_em = v_pedido.respondido_em),
    'o_que_saiu', (
      select coalesce(jsonb_agg(distinct k.dado), '[]'::jsonb)
      from interno.limpezas_dados l cross join lateral jsonb_object_keys(l.o_que) k (dado) where l.pedido_id = v_pedido.id));
end;
$$;

-- A ficha de quem teve os dados apagados: o dia e o pedido (vazio: não foram apagados, ou a pessoa voltou depois)
create function interno.dados_apagados_de(p_pessoa_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria e a presidência veem os pedidos de exclusão.' using errcode = '42501';
  end if;
  return (
    select jsonb_build_object('apagado_em', l.criado_em, 'pedido_id', l.pedido_id)
    from interno.limpezas_dados l
    where l.pessoa_id = p_pessoa_id and not interno.limpeza_voltou(p_pessoa_id, l.criado_em) order by l.criado_em limit 1);
end;
$$;

-- ---------------------------------------------------------------------
-- 10. Pela API, e quem pode
-- ---------------------------------------------------------------------
create function public.minha_exclusao()
returns jsonb language sql stable security invoker set search_path = '' as $$ select interno.minha_exclusao(); $$;
create function public.mudar_de_ideia()
returns void language sql security invoker set search_path = '' as $$ select interno.mudar_de_ideia(); $$;
create function public.apagar_meu_pedido(p_motivo text, p_entendi boolean)
returns date language sql security invoker set search_path = '' as $$ select interno.apagar_meu_pedido(p_motivo, p_entendi); $$;
create function public.desfazer_desligamento(p_pessoa_id uuid, p_como_pediu text)
returns void language sql security invoker set search_path = '' as $$ select interno.desfazer_desligamento(p_pessoa_id, p_como_pediu); $$;
create function public.confirmar_volta(p_pessoa_id uuid)
returns void language sql security invoker set search_path = '' as $$ select interno.confirmar_volta(p_pessoa_id); $$;
create function public.pedidos_de_exclusao()
returns jsonb language sql stable security invoker set search_path = '' as $$ select interno.pedidos_de_exclusao(); $$;
create function public.etapas_da_exclusao(p_pedido uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$ select interno.etapas_da_exclusao(p_pedido); $$;
create function public.dados_apagados_de(p_pessoa_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$ select interno.dados_apagados_de(p_pessoa_id); $$;

do $$
declare
  v_funcao regprocedure;
  v_api    constant text[] := array['minha_exclusao', 'mudar_de_ideia', 'apagar_meu_pedido', 'desfazer_desligamento', 'confirmar_volta', 'pedidos_de_exclusao',
                                    'etapas_da_exclusao', 'dados_apagados_de'];
begin
  for v_funcao in
    select p.oid::regprocedure from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where (n.nspname in ('interno', 'public') and p.proname = any (v_api))
       or (n.nspname = 'interno' and p.proname in (
             'retirada_atendida', 'limpeza_dia', 'da_para_voltar_atras', 'desligamento_da_retirada', 'exclusao_ja_feita', 'so_esta_pagina', 'so_tem_o_pedido',
             'minha_ficha', 'limpeza_foi_associado', 'avisos_da_exclusao', 'recolher_avisos_da_exclusao', 'travar_para_a_exclusao', 'cancelar_exclusao', 'o_numero', 'e_cadastro_meu', 'por_que_nao_parar', 'pedido_novo_durante_a_exclusao',
             'exclusao_json'))
  loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', v_funcao);
  end loop;
  for v_funcao in
    select p.oid::regprocedure from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('interno', 'public') and p.proname = any (v_api)
  loop
    execute format('grant execute on function %s to authenticated', v_funcao);
  end loop;
end;
$$;
