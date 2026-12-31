-- =====================================================================
-- "Tenho um código" (#112), pelas telas 13.13 a 13.17 e as oito respostas de 22/12/2026: quem já abriu uma conta e já tem o
-- cadastro feito pela secretaria entra nele, sem ficar com dois cadastros.
--
--   1. A secretaria procura a conta (contas_para_ligar) e a liga ANTES ao cadastro (preparar_ligacao). Ela confere os dados que
--      brigam e confirma que é a mesma pessoa; só então sai o código, que é daquela conta e de mais nenhuma.
--   2. A pessoa, com a conta dela aberta, digita o código (usar_codigo_ligado): a conta passa para o cadastro da secretaria,
--      e o cadastro que nasceu com a conta é arquivado, com tudo o que tinha. Nada se apaga.
--
-- O código ligado é um código de primeiro acesso como os outros (12 letras e números, 7 dias, um por vez; quem passa a
-- dirigir perde o que estava pendente), só que não serve no Primeiro acesso: a porta única é interno.codigo_valido.
-- =====================================================================

-- Esta migração troca funções que a da digital (#99) também muda. Aplicada depois dela, desfaria a mudança da outra sem dar erro: por isso
-- se recusa, antes de qualquer coisa.
do $$
begin
  if to_regprocedure('interno.falta_a_digital()') is not null then
    raise exception 'Nada foi mudado: "Tenho um código" (#112) tem de entrar antes da migração da digital (#99), que já está neste banco.';
  end if;
end;
$$;

-- A regra dos arquivos e as chaves pedem as tabelas só para si por um instante. Se alguma estiver ocupada, a migração desiste em 5 s, sem
-- mudar nada, e é só repetir: assim, quem está usando o sistema não fica esperando atrás dela.
set local lock_timeout = '5s';


-- ---------------------------------------------------------------------
-- 1. As tabelas (a volta desta migração as deixa no lugar se já tiverem linhas: por isso o "if not exists")
-- ---------------------------------------------------------------------
create table if not exists public.ligacoes_cadastro (
  id            uuid primary key default gen_random_uuid(),
  codigo_id     uuid not null unique references public.codigos_acesso (id),
  -- o cadastro da secretaria, que fica
  pessoa_id     uuid not null references public.pessoas (id),
  -- o cadastro que nasceu com a conta, arquivado quando o código é usado
  conta_pessoa_id uuid not null references public.pessoas (id),
  usuario_id    uuid references auth.users (id) on delete set null,
  -- os dados que brigavam e a secretaria conferiu antes do código: só o nome do campo, nunca o valor
  divergencias  text[] not null default '{}',
  -- o código foi entregue em mãos, com o documento conferido (a ficha sem telefone, ou com um número antigo)
  em_maos       boolean not null default false,
  ligado_em     timestamptz,
  arquivado_em  timestamptz,
  -- quem da secretaria ou da presidência desistiu, com arquivado_em, antes de a pessoa digitar o código
  desistiu_por  uuid,
  criado_por    uuid default auth.uid(),
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint ligacoes_cadastro_dois_cadastros check (pessoa_id <> conta_pessoa_id)
);
comment on table public.ligacoes_cadastro is
  'A conta que a secretaria ligou a um cadastro que já existia. Vale enquanto o código vale; com ligado_em, a pessoa já usou.';
create index if not exists ligacoes_cadastro_pessoa on public.ligacoes_cadastro (pessoa_id);
create index if not exists ligacoes_cadastro_conta on public.ligacoes_cadastro (conta_pessoa_id);
create index if not exists ligacoes_cadastro_usuario on public.ligacoes_cadastro (usuario_id);

create table if not exists public.tentativas_codigo (
  id            uuid primary key default gen_random_uuid(),
  usuario_id    uuid references auth.users (id) on delete set null,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
comment on table public.tentativas_codigo is 'Cada código errado digitado em "Tenho um código": 5 em 15 minutos, a conta espera. Fora da API.';
create index if not exists tentativas_codigo_usuario on public.tentativas_codigo (usuario_id, criado_em);

select interno.aplicar_padroes(t.tabela)
from unnest(array['public.ligacoes_cadastro', 'public.tentativas_codigo']::regclass[]) t (tabela)
where not exists (select 1 from pg_catalog.pg_trigger g where g.tgrelid = t.tabela and g.tgname = 'proibir_exclusao');

revoke all on public.ligacoes_cadastro, public.tentativas_codigo from anon, authenticated;
alter table public.ligacoes_cadastro enable row level security;
alter table public.tentativas_codigo enable row level security;
grant select on public.ligacoes_cadastro to authenticated;
drop policy if exists "ligações de cadastro: a secretaria e a presidência leem" on public.ligacoes_cadastro;
create policy "ligações de cadastro: a secretaria e a presidência leem"
  on public.ligacoes_cadastro for select to authenticated
  using ((select interno.tenho_perfil('secretaria', 'presidencia')));


-- ---------------------------------------------------------------------
-- 2. O código ligado a uma conta não vale em nenhuma outra porta (o Primeiro acesso e a conferência dele)
--    (igual a 20261112140648_seguranca_revisao.sql, mais a última condição)
-- ---------------------------------------------------------------------
create or replace function interno.codigo_valido(p_codigo text, p_finalidade public.finalidade_codigo)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select c.id
  from interno.codigos_segredos s
  join public.codigos_acesso c on c.id = s.codigo_id
  join public.pessoas p on p.id = c.pessoa_id
  where s.hash = interno.hash_codigo(p_codigo)
    and c.finalidade = p_finalidade
    and c.usado_em is null
    and c.arquivado_em is null
    and c.expira_em > now()
    and p.arquivado_em is null
    and not exists (select 1 from public.ligacoes_cadastro l where l.codigo_id = c.id);
$$;

-- A ordem das travas é uma só, para dois caminhos nunca esperarem um pelo outro: o cadastro da pessoa, a trava do código dela
-- (codigo_acesso) e, por fim, as linhas dos códigos. Já era assim em quem registra um mandato ou dá um perfil (a linha nova segura
-- o cadastro, e o gatilho pega a trava) e no Primeiro acesso (o cadastro e depois o código). Só gerar o código começava pela trava.
-- (igual a 20261127113100_codigos_arquivados_ao_dar_perfil.sql, mais a linha do cadastro e a recusa da ficha que não está ativa)
create or replace function interno.gerar_codigo_acesso(p_pessoa_id uuid, p_finalidade public.finalidade_codigo)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_usuario   uuid;
  v_arquivada timestamptz;
  v_codigo    text;
  v_id        uuid;
  v_impede    text[];
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia', 'admin_tecnico')) then
    raise exception 'Só a secretaria, a presidência ou o administrador técnico geram códigos de acesso.' using errcode = '42501';
  end if;

  -- o cadastro antes da trava do código, como em todos os outros caminhos
  perform 1 from public.pessoas where id = p_pessoa_id for key share;
  -- S9-02: se a presidência está dando um perfil a esta pessoa agora, espera; a conferência abaixo já vê o perfil
  perform pg_advisory_xact_lock(hashtext('codigo_acesso'), hashtext(p_pessoa_id::text));

  select usuario_id, arquivado_em into v_usuario, v_arquivada from public.pessoas where id = p_pessoa_id;
  if not found or v_arquivada is not null then
    raise exception 'Pessoa não encontrada.' using errcode = 'P0001';
  end if;

  if interno.tem_poder_de_direcao(p_pessoa_id) and not (select interno.tenho_perfil('presidencia')) then
    raise exception 'Esta pessoa tem cargo ou perfil da diretoria ou do Conselho Fiscal: só a presidência gera o código de acesso dela.'
      using errcode = '42501';
  end if;

  if p_finalidade = 'primeiro_acesso' and v_usuario is not null then
    raise exception 'Esta pessoa já tem login. Para trocar a senha, gere um código de nova senha.' using errcode = 'P0001';
  end if;
  -- quem foi desligado volta pela assembleia, e não pela ficha antiga (coordenação, 31/12/2026); a de quem faleceu não recebe código
  if p_finalidade = 'primeiro_acesso' then
    v_impede := interno.o_que_impede_a_ficha(p_pessoa_id);
    if 'ficha_desligado' = any (v_impede) then
      raise exception 'Esta ficha é de quem foi desligado do COMEP: para voltar, a pessoa faz um pedido de associação, e a assembleia decide.'
        using errcode = 'P0001';
    elsif cardinality(v_impede) > 0 then
      raise exception 'Esta ficha é de um associado falecido. Confira se abriu a ficha certa.' using errcode = 'P0001';
    end if;
  end if;
  if p_finalidade = 'nova_senha' and v_usuario is null then
    raise exception 'Esta pessoa ainda não tem login. Gere um código de primeiro acesso.' using errcode = 'P0001';
  end if;

  update public.codigos_acesso
  set arquivado_em = now()
  where pessoa_id = p_pessoa_id and finalidade = p_finalidade and usado_em is null and arquivado_em is null;

  v_codigo := interno.novo_codigo();
  insert into public.codigos_acesso (pessoa_id, finalidade, expira_em)
  values (p_pessoa_id, p_finalidade, now() + interval '7 days')
  returning id into v_id;
  insert into interno.codigos_segredos (codigo_id, hash) values (v_id, interno.hash_codigo(v_codigo));

  return v_codigo;
end;
$$;


-- ---------------------------------------------------------------------
-- 3. As conferências
-- ---------------------------------------------------------------------

-- O que impede pela ficha: a de quem foi desligado, ou faleceu, não recebe conta. O desligado volta pela assembleia, com um pedido de
-- associação (PROJETO.md, seção 4.2), e quem está ligado à ficha antiga não consegue fazer o pedido.
-- A regra mora só aqui: o preparo, o código (o ligado e o de primeiro acesso) e a tela perguntam a esta função. Lista vazia = pode.
create function interno.o_que_impede_a_ficha(p_pessoa_id uuid)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select case when bool_or(a.situacao = 'ativo') is not false then '{}' else array_agg(distinct 'ficha_' || a.situacao) end
  from public.associados a where a.pessoa_id = p_pessoa_id and a.arquivado_em is null;
$$;

-- O que impede de arquivar a conta. Lista vazia = pode.
-- Só passa a conta que a própria pessoa abriu e que ainda não tem vida no COMEP: qualquer linha dela numa tabela que não
-- esteja na lista abaixo impede, também a arquivada e a de uma tabela que ainda vai nascer.
create function interno.o_que_impede_ligar(p_conta_id uuid)
returns text[]
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  -- o que a conta aberta pode ter e fica guardado no cadastro arquivado
  v_fica    constant text[] := array[
    'codigos_acesso.pessoa_id', 'evento_inscricoes.pessoa_id', 'inscricoes_push.pessoa_id', 'ligacoes_cadastro.conta_pessoa_id', 'notas_da_secretaria.pessoa_id',
    'notificacao_preferencias.pessoa_id', 'notificacoes.pessoa_id', 'pedidos_associacao.decisao_por', 'pedidos_associacao.pessoa_id',
    'pedidos_correcao.pedido_por', 'pedidos_correcao.pessoa_id', 'pedidos_titular.pessoa_id', 'privacidade_escolhas.pessoa_id',
    'tentativas_cpf.pessoa_id', 'termo_aceites.pessoa_id', 'termo_adiamentos.pessoa_id'];
  v_impede  text[] := '{}';
  v_coluna  record;
  v_tem     boolean;
begin
  if not exists (select 1 from public.pessoas p
                 where p.id = p_conta_id and p.arquivado_em is null and p.usuario_id is not null and p.criado_por = p.usuario_id) then
    v_impede := v_impede || 'nao_e_conta_aberta'::text;
  end if;
  if exists (select 1 from public.pedidos_associacao a
             where a.pessoa_id = p_conta_id and a.situacao = 'aguardando_assembleia' and a.arquivado_em is null) then
    v_impede := v_impede || 'pedido_na_assembleia'::text;
  end if;
  if exists (select 1 from public.pedidos_titular t
             where t.pessoa_id = p_conta_id and t.situacao = 'pendente' and t.arquivado_em is null) then
    v_impede := v_impede || 'pedido_do_titular_sem_resposta'::text;
  end if;
  if exists (select 1 from public.pedidos_correcao c
             where p_conta_id in (c.pessoa_id, c.pedido_por) and c.situacao = 'pendente' and c.arquivado_em is null) then
    v_impede := v_impede || 'pedido_de_correcao_sem_resposta'::text;
  end if;
  -- a inscrição em evento cancelada fica guardada com a conta; a que vale impede
  if exists (select 1 from public.evento_inscricoes i where i.pessoa_id = p_conta_id and i.situacao <> 'cancelada') then
    v_impede := v_impede || 'evento_inscricoes'::text;
  end if;
  for v_coluna in
    select k.conrelid::regclass as onde, r.relname::text as tabela, a.attname::text as coluna
    from pg_catalog.pg_constraint k
    join pg_catalog.pg_class r on r.oid = k.conrelid
    join pg_catalog.pg_attribute a on a.attrelid = k.conrelid and a.attnum = any (k.conkey)
    where k.contype = 'f' and k.confrelid = 'public.pessoas'::regclass
    order by 2, 3
  loop
    if v_coluna.tabela || '.' || v_coluna.coluna = any (v_fica) or v_coluna.tabela = any (v_impede) then
      continue;
    end if;
    execute format('select exists (select 1 from %s where %I = $1)', v_coluna.onde, v_coluna.coluna) into v_tem using p_conta_id;
    if v_tem then
      v_impede := v_impede || v_coluna.tabela;
    end if;
  end loop;
  return v_impede;
end;
$$;

-- Os dados da conta contra os do cadastro, um por um: { campo: 'igual' | 'difere' | 'so_na_conta' | 'so_no_cadastro' | 'vazio' }.
-- Mesmo "igual" não é prova sozinho: o que está na conta foi a própria pessoa que escreveu.
create function interno.comparar_cadastros(p_conta_id uuid, p_pessoa_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_object_agg(d.campo, case
           when d.da_conta is null and d.do_cadastro is null then 'vazio'
           when d.do_cadastro is null then 'so_na_conta'
           when d.da_conta is null then 'so_no_cadastro'
           when d.da_conta = d.do_cadastro and (d.campo <> 'telefone' or tc.ddd is null or ts.ddd is null or tc.ddd = ts.ddd) then 'igual'
           else 'difere' end)
  from public.pessoas c
  cross join public.pessoas s
  -- a comparação de telefone do projeto olha os 8 últimos números; aqui, o DDD também, quando os dois têm
  cross join lateral (select substring(regexp_replace(c.telefone, '\D', '', 'g') from '^0*(?:55)?0*([1-9]\d)\d{8,9}$') as ddd) tc
  cross join lateral (select substring(regexp_replace(s.telefone, '\D', '', 'g') from '^0*(?:55)?0*([1-9]\d)\d{8,9}$') as ddd) ts
  cross join lateral (values
    ('nome', nullif(trim(interno.nome_para_comparar(c.nome)), ''), nullif(trim(interno.nome_para_comparar(s.nome)), '')),
    ('cpf', c.cpf, s.cpf),
    ('nome_mae', nullif(trim(interno.nome_para_comparar(c.nome_mae)), ''), nullif(trim(interno.nome_para_comparar(s.nome_mae)), '')),
    ('nome_pai', nullif(trim(interno.nome_para_comparar(c.nome_pai)), ''), nullif(trim(interno.nome_para_comparar(s.nome_pai)), '')),
    ('telefone', interno.telefone_para_comparar(c.telefone), interno.telefone_para_comparar(s.telefone)),
    ('email', nullif(lower(trim(c.email)), ''), nullif(lower(trim(s.email)), ''))
  ) d (campo, da_conta, do_cadastro)
  where c.id = p_conta_id and s.id = p_pessoa_id;
$$;

-- O CPF só com o meio à mostra: dá para conferir com a pessoa, e não vai inteiro para a tela
create function interno.cpf_para_conferir(p_cpf text)
returns text
language sql
immutable
set search_path = ''
as $$
  select '•••.' || substr(p_cpf, 4, 3) || '.' || substr(p_cpf, 7, 3) || '-••';
$$;

-- Os campos que brigam, tirados da comparação
create function interno.campos_que_brigam(p_dados jsonb)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array(select key from jsonb_each_text(p_dados) where value = 'difere' order by key);
$$;


-- ---------------------------------------------------------------------
-- 4. A secretaria procura a conta: as abertas com o mesmo nome, telefone ou e-mail do cadastro, a que tem mais dados iguais antes
--    [{ conta_id, nome, numero, email, criada_em, dados, impedimentos, pedido }]: dados = interno.comparar_cadastros; numero =
--    o de associado, quando a conta já é de um
--    (o CPF não acha: dois cadastros em uso não podem ter o mesmo; a data de nascimento o sistema não guarda)
-- ---------------------------------------------------------------------
create function interno.contas_para_ligar(p_pessoa_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.pessoas;
begin
  if (select interno.tenho_perfil('secretaria', 'presidencia')) is not true then
    raise exception 'Só a secretaria ou a presidência ligam uma conta a um cadastro.' using errcode = '42501';
  end if;
  select * into v from public.pessoas where id = p_pessoa_id and arquivado_em is null;
  if not found then
    raise exception 'Pessoa não encontrada.' using errcode = 'P0001';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'conta_id', x.id, 'nome', x.nome, 'email', x.email, 'criada_em', x.criado_em, 'dados', x.dados,
      'numero', (select a.numero_registro from public.associados a
                 where a.pessoa_id = x.id and a.arquivado_em is null order by a.criado_em desc limit 1),
      'impedimentos', to_jsonb(interno.o_que_impede_a_ficha(v.id) || interno.o_que_impede_ligar(x.id)),
      'pedido', (select a.situacao from public.pedidos_associacao a
                 where a.pessoa_id = x.id and a.arquivado_em is null order by a.criado_em desc limit 1)
    ) order by (select count(*) from jsonb_each_text(x.dados) where value = 'igual') desc, x.criado_em desc), '[]')
    from (
      select p.id, p.nome, p.email, p.criado_em, interno.comparar_cadastros(p.id, v.id) as dados
      from public.pessoas p
      where p.arquivado_em is null and p.usuario_id is not null and p.criado_por = p.usuario_id and p.id <> v.id
    ) x
    where 'igual' in (x.dados ->> 'nome', x.dados ->> 'telefone', x.dados ->> 'email')
  );
end;
$$;


-- ---------------------------------------------------------------------
-- 5. A secretaria liga a conta ao cadastro e recebe o código para mandar
--    { situacao: 'impedida', motivos }: pela ficha (o_que_impede_a_ficha) ou pela conta (o_que_impede_ligar)
--    { situacao: 'confirmar', campos, dados, valores }: falta a secretaria conferir os dados que brigam (campos, que voltam em
--      p_conferidas) ou dizer que confirmou, por outro meio, que é a mesma pessoa (p_confirmo_a_pessoa). Essa confirmação é
--      pedida sempre, ainda que tudo bata. dados = interno.comparar_cadastros, com o que não deu para comparar; valores = o
--      que está escrito em cada lado, { campo: { ficha, conta } }, com o CPF só no meio.
--    { situacao: 'em_maos' }: o cadastro não tem telefone que sirva; o código só sai com p_em_maos (a secretaria está com a
--      pessoa e conferiu o documento). Com o telefone antigo, é ela quem escolhe p_em_maos.
--    { situacao: 'pronta', codigo, expira_em }
-- ---------------------------------------------------------------------
create function interno.preparar_ligacao(p_pessoa_id uuid, p_conta_id uuid, p_conferidas text[], p_confirmo_a_pessoa boolean, p_em_maos boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_impede text[];
  v_dados  jsonb;
  v_campos text[];
  v_codigo text;
begin
  if (select interno.tenho_perfil('secretaria', 'presidencia')) is not true then
    raise exception 'Só a secretaria ou a presidência ligam uma conta a um cadastro.' using errcode = '42501';
  end if;
  -- um preparo de cada vez, e nunca junto com o registro da diretoria (interno.validar_mandato pega a mesma trava): o preparo arquiva
  -- também o código que a conta tinha em OUTRA ficha, e a posse segura as fichas uma a uma, na ordem em que vieram
  perform pg_advisory_xact_lock(hashtext('comep: mandatos'));
  -- a ordem de sempre (gerar_codigo_acesso, acima), com os dois cadastros por id. Aqui nenhum dos dois muda: "no key" não segura
  -- quem só aponta para eles
  perform 1 from public.pessoas where id in (p_pessoa_id, p_conta_id) order by id for no key update;
  perform pg_advisory_xact_lock(hashtext('codigo_acesso'), hashtext(p_pessoa_id::text));
  if not exists (select 1 from public.pessoas where id = p_pessoa_id and arquivado_em is null) then
    raise exception 'Pessoa não encontrada.' using errcode = 'P0001';
  end if;
  -- a mesma regra de gerar o código, aqui antes da comparação
  if interno.tem_poder_de_direcao(p_pessoa_id) and (select interno.tenho_perfil('presidencia')) is not true then
    raise exception 'Esta pessoa tem cargo ou perfil da diretoria ou do Conselho Fiscal: só a presidência liga a conta dela.'
      using errcode = '42501';
  end if;

  v_impede := interno.o_que_impede_a_ficha(p_pessoa_id) || interno.o_que_impede_ligar(p_conta_id);
  if cardinality(v_impede) > 0 then
    return jsonb_build_object('situacao', 'impedida', 'motivos', v_impede);
  end if;
  v_dados := interno.comparar_cadastros(p_conta_id, p_pessoa_id);
  v_campos := interno.campos_que_brigam(v_dados);
  if not v_campos <@ coalesce(p_conferidas, '{}') or p_confirmo_a_pessoa is not true then
    return jsonb_build_object('situacao', 'confirmar', 'campos', v_campos, 'dados', v_dados, 'valores', (
      select jsonb_build_object(
        'nome', jsonb_build_object('ficha', s.nome, 'conta', c.nome),
        'cpf', jsonb_build_object('ficha', interno.cpf_para_conferir(s.cpf), 'conta', interno.cpf_para_conferir(c.cpf)),
        'nome_mae', jsonb_build_object('ficha', s.nome_mae, 'conta', c.nome_mae),
        'nome_pai', jsonb_build_object('ficha', s.nome_pai, 'conta', c.nome_pai),
        'telefone', jsonb_build_object('ficha', s.telefone, 'conta', c.telefone),
        'email', jsonb_build_object('ficha', s.email, 'conta', c.email))
      from public.pessoas s, public.pessoas c where s.id = p_pessoa_id and c.id = p_conta_id));
  end if;
  -- o número com DDD, como o WhatsApp precisa (numeroDoWhatsApp, em src/utilitarios/whatsapp.ts)
  if p_em_maos is not true
     and (select length(regexp_replace(coalesce(telefone, ''), '\D', '', 'g')) from public.pessoas where id = p_pessoa_id) < 10 then
    return jsonb_build_object('situacao', 'em_maos');
  end if;

  -- uma ligação esperando por conta: a de antes cai, com o código dela
  update public.codigos_acesso set arquivado_em = now()
  where usado_em is null and arquivado_em is null
    and id in (select l.codigo_id from public.ligacoes_cadastro l where l.conta_pessoa_id = p_conta_id);
  -- as regras do código (quem dirige, quem já tem login, um por vez) são as de sempre
  v_codigo := interno.gerar_codigo_acesso(p_pessoa_id, 'primeiro_acesso');
  insert into public.ligacoes_cadastro (codigo_id, pessoa_id, conta_pessoa_id, usuario_id, divergencias, em_maos)
  select s.codigo_id, p_pessoa_id, p_conta_id, c.usuario_id, v_campos, p_em_maos is true
  from interno.codigos_segredos s, public.pessoas c
  where s.hash = interno.hash_codigo(v_codigo) and c.id = p_conta_id;
  return jsonb_build_object('situacao', 'pronta', 'codigo', v_codigo, 'expira_em', (
    select k.expira_em from interno.codigos_segredos s join public.codigos_acesso k on k.id = s.codigo_id
    where s.hash = interno.hash_codigo(v_codigo)));
end;
$$;

-- A secretaria desiste da ligação que preparou, enquanto a pessoa não digitou o código: a ligação e o código são arquivados.
--    { situacao: 'desistida' }: também a que já não valia (vencida, trocada, desistida antes)
--    { situacao: 'usada' }: a pessoa já digitou o código; nada muda
create function interno.desistir_ligacao(p_ligacao_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.ligacoes_cadastro;
begin
  if (select interno.tenho_perfil('secretaria', 'presidencia')) is not true then
    raise exception 'Só a secretaria ou a presidência desistem de uma ligação.' using errcode = '42501';
  end if;
  select * into v from public.ligacoes_cadastro where id = p_ligacao_id;
  if not found then
    raise exception 'Ligação não encontrada.' using errcode = 'P0001';
  end if;
  -- as travas do preparo, na mesma ordem; se a pessoa está usando o código agora, espera, e o que vale é lido depois
  perform 1 from public.pessoas where id in (v.pessoa_id, v.conta_pessoa_id) order by id for no key update;
  perform pg_advisory_xact_lock(hashtext('codigo_acesso'), hashtext(v.pessoa_id::text));
  -- a mesma regra de gerar o código
  if interno.tem_poder_de_direcao(v.pessoa_id) and (select interno.tenho_perfil('presidencia')) is not true then
    raise exception 'Esta pessoa tem cargo ou perfil da diretoria ou do Conselho Fiscal: só a presidência desiste da ligação dela.'
      using errcode = '42501';
  end if;

  update public.ligacoes_cadastro set arquivado_em = now(), desistiu_por = (select auth.uid())
  where id = v.id and ligado_em is null and arquivado_em is null;
  update public.codigos_acesso set arquivado_em = now() where id = v.codigo_id and usado_em is null and arquivado_em is null;
  select * into v from public.ligacoes_cadastro where id = v.id;
  return jsonb_build_object('situacao', case when v.ligado_em is null then 'desistida' else 'usada' end);
end;
$$;

-- A linha do tempo da ficha: { so_presidencia, ficha_impede, ligacoes }, a mais nova primeiro. so_presidencia: a pessoa dirige, e quem
-- está olhando não é da presidência. ficha_impede: interno.o_que_impede_a_ficha. O código nunca aparece de novo.
create function interno.ligacoes_da_ficha(p_pessoa_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select interno.tenho_perfil('secretaria', 'presidencia')) is not true then
    raise exception 'Só a secretaria ou a presidência ligam uma conta a um cadastro.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.pessoas where id = p_pessoa_id and arquivado_em is null) then
    raise exception 'Pessoa não encontrada.' using errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'so_presidencia', interno.tem_poder_de_direcao(p_pessoa_id) and (select interno.tenho_perfil('presidencia')) is not true,
    'ficha_impede', to_jsonb(interno.o_que_impede_a_ficha(p_pessoa_id)),
    'ligacoes', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', l.id, 'estado', e.estado,
        'conta_id', a.id, 'conta_email', a.email, 'conta_criada_em', a.criado_em,
        'preparada_em', l.criado_em,
        'preparada_por', (select q.nome from public.pessoas q where q.usuario_id = l.criado_por limit 1),
        'conferidos', l.divergencias, 'em_maos', l.em_maos,
        'tem_pedido', exists (select 1 from public.pedidos_associacao d where d.pessoa_id = a.id),
        'expira_em', k.expira_em, 'ligado_em', l.ligado_em,
        'encerrada_em', case e.estado when 'vencida' then k.expira_em when 'trocada' then k.arquivado_em else l.arquivado_em end,
        'encerrada_por', (select q.nome from public.pessoas q where q.usuario_id = l.desistiu_por limit 1)
      ) order by l.criado_em desc, l.id), '[]')
      from public.ligacoes_cadastro l
      join public.codigos_acesso k on k.id = l.codigo_id
      join public.pessoas a on a.id = l.conta_pessoa_id
      cross join lateral (select case
        when l.ligado_em is not null and l.arquivado_em is null then 'ligada'
        when l.ligado_em is not null then 'desfeita'
        when l.arquivado_em is not null then 'desistida'
        when k.expira_em <= coalesce(k.arquivado_em, now()) then 'vencida'
        when k.arquivado_em is not null then 'trocada'
        else 'esperando' end as estado) e
      where l.pessoa_id = p_pessoa_id));
end;
$$;

-- O cadastro que nasceu com a conta e foi arquivado quando a pessoa digitou o código: só para consulta
create function interno.cadastro_arquivado(p_ligacao_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.ligacoes_cadastro;
begin
  if (select interno.tenho_perfil('secretaria', 'presidencia')) is not true then
    raise exception 'Só a secretaria ou a presidência veem o cadastro arquivado.' using errcode = '42501';
  end if;
  select * into v from public.ligacoes_cadastro where id = p_ligacao_id and ligado_em is not null and arquivado_em is null;
  if not found then
    raise exception 'Ligação não encontrada.' using errcode = 'P0001';
  end if;
  return (
    select jsonb_build_object(
      'ficha', jsonb_build_object('nome', s.nome, 'numero', (
        select a.numero_registro from public.associados a
        where a.pessoa_id = s.id and a.arquivado_em is null order by a.criado_em desc limit 1)),
      'aberto_em', c.criado_em, 'arquivado_em', c.arquivado_em,
      'dados', jsonb_build_object('nome', c.nome, 'cpf', interno.cpf_para_conferir(c.cpf), 'nome_mae', c.nome_mae,
        'nome_pai', c.nome_pai, 'telefone', c.telefone, 'email', c.email),
      'pedido', (
        select jsonb_build_object('id', p.id, 'situacao', p.situacao, 'enviado_em', p.enviado_em, 'decisao_em', p.decisao_em)
        from public.pedidos_associacao p where p.pessoa_id = c.id order by p.criado_em desc limit 1),
      'tem_foto', c.foto_caminho is not null
        or exists (select 1 from public.pedidos_associacao p where p.pessoa_id = c.id and p.foto_caminho is not null),
      'tem_documento', exists (select 1 from public.pedidos_associacao p where p.pessoa_id = c.id and p.comprovante_caminho is not null),
      'termo_em', (select max(t.criado_em) from public.termo_aceites t where t.pessoa_id = c.id))
    from public.pessoas c, public.pessoas s where c.id = v.conta_pessoa_id and s.id = v.pessoa_id);
end;
$$;


-- ---------------------------------------------------------------------
-- 6. A pessoa digita o código
--    { situacao: 'invalido' }: não existe, venceu, já foi usado, foi trocado ou não é desta conta. Sempre a mesma resposta.
--    { situacao: 'espera' }: no quinto erro em 15 minutos, e daí até eles passarem, também para o código certo.
--    { situacao: 'conferir', pedido, ficha_fora }: é desta conta, mas algo mudou depois do preparo; a secretaria confere e prepara
--      de novo. pedido = há um pedido de associação esperando a resposta, que continua como estava. ficha_fora = a ficha é de quem foi
--      desligado, ou faleceu (o_que_impede_a_ficha).
--    { situacao: 'ligada', pessoa_id, nome, numero, pedido }: pedido = havia um pedido de associação aberto, encerrado aqui.
-- ---------------------------------------------------------------------
create function interno.usar_codigo_ligado(p_codigo text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_usuario uuid := (select auth.uid());
  v         public.ligacoes_cadastro;
  v_nome    text;
  v_pedido  boolean;
  v_erros   integer;
  v_fora    boolean;
begin
  if v_usuario is null then
    raise exception 'Entre no sistema para usar o código.' using errcode = '42501';
  end if;
  -- uma chamada por conta de cada vez: as duas abas, e a conta das tentativas
  perform pg_advisory_xact_lock(hashtext('codigo_ligado'), hashtext(v_usuario::text));

  select l.* into v
  from interno.codigos_segredos s
  join public.ligacoes_cadastro l on l.codigo_id = s.codigo_id
  where s.hash = interno.hash_codigo(p_codigo) and l.usuario_id = v_usuario;

  -- a segunda aba: já está ligada por este código
  if v.ligado_em is not null and v.pessoa_id = (select interno.minha_pessoa_id()) then
    return interno.resposta_da_ligacao(v);
  end if;

  select count(*) into v_erros from public.tentativas_codigo t
  where t.usuario_id = v_usuario and t.criado_em > now() - interval '15 minutes';
  if v_erros >= 5 then
    return jsonb_build_object('situacao', 'espera');
  end if;

  if v.id is not null then
    -- um uso de cada vez no sistema (só quem tem um código seu chega aqui): cada um segura o próprio cadastro e, no fim, avisa a
    -- secretaria e a presidência; dois da diretoria entrando juntos esperariam cada um pelo cadastro do outro
    perform pg_advisory_xact_lock(hashtext('codigo_ligado: uso'));
    -- a ordem das outras funções: o pedido de associação (quem decide na assembleia), os cadastros e a trava do código. Assim
    -- o pedido não vai para a assembleia no meio, e o que vale é conferido depois das travas
    perform 1 from public.pedidos_associacao where pessoa_id = v.conta_pessoa_id order by id for update;
    -- (o login muda de cadastro: os dois são segurados inteiros já aqui, e não só na hora de gravar)
    perform 1 from public.pessoas where id in (v.pessoa_id, v.conta_pessoa_id) order by id for update;
    perform pg_advisory_xact_lock(hashtext('codigo_acesso'), hashtext(v.pessoa_id::text));
  end if;
  if exists (
    select 1
    from public.ligacoes_cadastro l
    join public.codigos_acesso c on c.id = l.codigo_id
    join public.pessoas s on s.id = l.pessoa_id
    join public.pessoas a on a.id = l.conta_pessoa_id
    where l.id = v.id and l.ligado_em is null and l.arquivado_em is null
      and c.usado_em is null and c.arquivado_em is null and c.expira_em > now()
      and s.usuario_id is null and s.arquivado_em is null
      and a.usuario_id = v_usuario and a.arquivado_em is null
  ) is not true then
    insert into public.tentativas_codigo (usuario_id) values (v_usuario);
    return jsonb_build_object('situacao', case when v_erros = 4 then 'espera' else 'invalido' end);
  end if;

  v_fora := cardinality(interno.o_que_impede_a_ficha(v.pessoa_id)) > 0;
  if v_fora or cardinality(interno.o_que_impede_ligar(v.conta_pessoa_id)) > 0
     or not interno.campos_que_brigam(interno.comparar_cadastros(v.conta_pessoa_id, v.pessoa_id)) <@ v.divergencias then
    return jsonb_build_object('situacao', 'conferir', 'ficha_fora', v_fora, 'pedido', exists (
      select 1 from public.pedidos_associacao
      where pessoa_id = v.conta_pessoa_id and situacao in ('enviado', 'pendencia', 'aguardando_assembleia') and arquivado_em is null));
  end if;

  -- a própria pessoa desiste do pedido de associação aberto: ela já é do COMEP pelo cadastro da secretaria
  update public.pedidos_associacao set situacao = 'desistiu'
  where pessoa_id = v.conta_pessoa_id and situacao in ('enviado', 'pendencia') and arquivado_em is null;
  v_pedido := found;
  -- as escolhas e os aparelhos da conta param com ela; no outro cadastro, a pessoa escolhe de novo
  update public.privacidade_escolhas set arquivado_em = now() where pessoa_id = v.conta_pessoa_id and arquivado_em is null;
  update public.notificacao_preferencias set arquivado_em = now() where pessoa_id = v.conta_pessoa_id and arquivado_em is null;
  update public.inscricoes_push set arquivado_em = now(), motivo_arquivo = 'outra_pessoa' where pessoa_id = v.conta_pessoa_id and arquivado_em is null;

  -- nesta ordem: o login é de um cadastro só
  update public.pessoas set usuario_id = null, arquivado_em = now() where id = v.conta_pessoa_id;
  update public.pessoas set usuario_id = v_usuario, email = (select u.email from auth.users u where u.id = v_usuario)
  where id = v.pessoa_id returning nome into v_nome;
  update public.codigos_acesso set usado_em = now() where id = v.codigo_id;
  -- a conta agora abre outro cadastro: quem estava com ela aberta em outro aparelho entra de novo, como na troca de senha por
  -- código (20261112140648_seguranca_revisao.sql); este aparelho continua
  delete from auth.refresh_tokens where user_id = v_usuario::text and session_id is distinct from (auth.jwt() ->> 'session_id')::uuid;
  delete from auth.sessions where user_id = v_usuario and id is distinct from (auth.jwt() ->> 'session_id')::uuid;
  update public.ligacoes_cadastro set ligado_em = now() where id = v.id returning * into v;

  perform interno.notificar(
    interno.pessoas_com_perfil_ou_cargo(array['secretaria', 'presidencia']::public.perfil_acesso[]),
    'pedido', v_nome || ' ligou a conta ao cadastro',
    'Usou o código que a secretaria gerou em ' || interno.dia_mes(v.criado_em) || '.'
      || case when v_pedido then ' O pedido de associação saiu da lista de pedidos.' else '' end,
    '/ministros/' || v.pessoa_id, 'ligacao:' || v.id);
  return interno.resposta_da_ligacao(v);
end;
$$;

create function interno.resposta_da_ligacao(p public.ligacoes_cadastro)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'situacao', 'ligada',
    'pessoa_id', p.pessoa_id,
    'nome', (select s.nome from public.pessoas s where s.id = p.pessoa_id),
    'numero', (select a.numero_registro from public.associados a
               where a.pessoa_id = p.pessoa_id and a.arquivado_em is null order by a.criado_em desc limit 1),
    'pedido', exists (select 1 from public.pedidos_associacao d
                      where d.pessoa_id = p.conta_pessoa_id and d.situacao = 'desistiu' and d.decisao_em = p.ligado_em));
$$;


-- ---------------------------------------------------------------------
-- 7. O que estava na conta continua sendo da pessoa: "Baixar os meus dados" e os arquivos que ela mandou
--    Só para o login que usou o código: se a ligação foi um engano e outra pessoa ficou com o cadastro, ela não vê nada daqui.
--    Ligação desfeita à mão se ARQUIVA (arquivado_em), além de devolver o login à conta.
-- ---------------------------------------------------------------------
create function interno.meus_cadastros()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select interno.minha_pessoa_id()
  union
  select l.conta_pessoa_id from public.ligacoes_cadastro l
  where l.pessoa_id = (select interno.minha_pessoa_id()) and l.usuario_id = (select auth.uid())
    and l.ligado_em is not null and l.arquivado_em is null;
$$;
comment on function interno.meus_cadastros() is
  'O cadastro de quem está logado e os que nasceram com a conta e foram arquivados quando ela foi ligada a ele.';

create policy "documentos: o titular vê os da conta que foi ligada"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'documentos'
    and (storage.foldername(name))[1] = 'pessoas'
    and (storage.foldername(name))[2] in (select x::text from interno.meus_cadastros() x)
  );

-- interno.meus_dados: igual a 20261217100000_baixar_dados.sql; onde lia só o cadastro de hoje (v_eu), passa a ler também os
-- que foram arquivados na ligação (v_meus), e ganha cadastros_anteriores.
create or replace function interno.meus_dados()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_eu      uuid := (select interno.minha_pessoa_id());
  v_usuario uuid := (select auth.uid());
  v_meus    uuid[] := array(select interno.meus_cadastros());
begin
  if v_eu is null then
    raise exception 'Entre no sistema para baixar os seus dados.' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'gerado_em', now(),

    -- ---------- o cadastro e a conta ----------
    'cadastro', (
      select to_jsonb(x) from (
        select p.nome, p.email, p.telefone, p.cpf, p.nome_mae, p.nome_pai, p.foto_caminho is not null as tem_foto, p.criado_em
        from public.pessoas p where p.id = v_eu
      ) x),
    -- os cadastros que nasceram com a conta, arquivados quando ela foi ligada a este (ligacoes_cadastro)
    'cadastros_anteriores', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select p.nome, p.email, p.telefone, p.cpf, p.nome_mae, p.nome_pai, p.foto_caminho is not null as tem_foto, p.criado_em, p.arquivado_em
        from public.pessoas p where p.id = any (v_meus) and p.id <> v_eu order by p.criado_em desc
      ) x),
    'conta', (
      select to_jsonb(x) from (
        select u.email, u.created_at as criada_em, u.last_sign_in_at as ultimo_acesso from auth.users u where u.id = v_usuario
      ) x),
    'sessoes', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        -- o refreshed_at do Supabase é sem fuso, em UTC
        select s.created_at as entrou_em, s.refreshed_at at time zone 'UTC' as usada_em, s.user_agent as navegador, host(s.ip) as ip
        from auth.sessions s where s.user_id = v_usuario order by s.created_at desc
      ) x),
    'codigos', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select c.finalidade, c.criado_em, c.expira_em, c.usado_em, c.arquivado_em
        from public.codigos_acesso c where c.pessoa_id = any (v_meus) order by c.criado_em desc
      ) x),
    'tentativas_cpf', (
      select coalesce(jsonb_agg(t.criado_em order by t.criado_em desc), '[]'::jsonb) from public.tentativas_cpf t where t.pessoa_id = any (v_meus)),
    'perfis', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select a.perfil, a.criado_em as desde, a.arquivado_em from public.perfis_acesso a where a.pessoa_id = any (v_meus) order by a.criado_em desc
      ) x),

    -- ---------- a associação, os títulos e a igreja ----------
    'associacao', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select a.numero_registro as numero, a.situacao, a.forma_admissao, a.admitido_em, a.assembleia_data, a.assembleia_ata, a.jubilado, a.arquivado_em,
               (select coalesce(jsonb_agg(d), '[]'::jsonb) from (
                  select g.inciso, g.data, g.arquivado_em from public.desligamentos g where g.associado_id = a.id order by g.data desc
                ) d) as desligamentos
        from public.associados a where a.pessoa_id = any (v_meus) order by a.criado_em desc
      ) x),
    'pedidos_associacao', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select p.situacao, p.enviado_em, t.nome as titulo, p.titulo_desde, g.nome as igreja, p.igreja_informada, p.igreja_bairro,
               p.denominacao_informada, p.funcao, p.pastor_presidente as preside, p.observacoes, p.foto_caminho is not null as tem_foto,
               p.comprovante_caminho is not null as tem_comprovante, p.declara_principios_fe, p.declara_estatuto, p.consente_lgpd,
               p.declaracoes_em, p.mensagem_pendencia, p.aceite_diretor_em as aceite_em, p.assembleia_data, p.assembleia_ata,
               p.motivo_recusa, p.decisao_em, p.arquivado_em,
               (select coalesce(jsonb_agg(i), '[]'::jsonb) from (
                  select n.item, n.situacao, n.motivo, n.conferido_em, n.arquivado_em
                  from public.pedidos_associacao_itens n where n.pedido_id = p.id order by n.arquivado_em desc nulls first, n.criado_em
                ) i) as itens
        from public.pedidos_associacao p
        left join public.titulos_ministeriais t on t.id = p.titulo_id
        left join public.igrejas g on g.id = p.igreja_id
        where p.pessoa_id = any (v_meus) order by p.criado_em desc
      ) x),
    -- a anotação da secretaria não é para a pessoa (a regra de leitura da tabela é a mesma)
    'recados', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select n.texto, n.criado_em, n.arquivado_em
        from public.notas_da_secretaria n where n.pessoa_id = any (v_meus) and n.tipo = 'recado' order by n.criado_em desc
      ) x),
    'titulos', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select t.nome as titulo, p.desde, p.criado_em as registrado_em, p.suspenso_em, p.arquivado_em
        from public.titulos_pessoa p join public.titulos_ministeriais t on t.id = p.titulo_id
        where p.pessoa_id = any (v_meus) order by p.arquivado_em desc nulls first, p.criado_em desc
      ) x),
    'igrejas', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select g.nome as igreja, v.funcao, v.inicio, v.fim, v.pastor_presidente as preside, f.nome as ponto, v.arquivado_em
        from public.vinculos_igreja v
        join public.igrejas g on g.id = v.igreja_id
        left join public.igreja_filiais f on f.id = v.filial_id
        where v.pessoa_id = any (v_meus) order by v.arquivado_em desc nulls first, v.criado_em desc
      ) x),
    'igrejas_a_ligar', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select m.igreja_informada, m.funcao, m.pastor_presidente as preside, g.nome as igreja, m.ligado_em, m.arquivado_em
        from public.ministros_a_ligar m left join public.igrejas g on g.id = m.igreja_id
        where m.pessoa_id = any (v_meus) order by m.criado_em desc
      ) x),
    'trocas_de_igreja', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select g.nome as igreja, t.igreja_informada, t.funcao, t.pastor_presidente as preside, t.a_partir_de, t.observacao, t.situacao,
               t.motivo_recusa, t.criado_em as pedido_em, t.decidido_em, t.arquivado_em
        from public.pedidos_troca_igreja t left join public.igrejas g on g.id = t.igreja_id
        where t.pessoa_id = any (v_meus) order by t.criado_em desc
      ) x),
    -- a ata que a igreja mandou de novo antes da conferência (interno.enviar_documento_igreja) foi trocada pela nova: os
    -- cargos dela não entram. A que espera a conferência, ou não foi aceita, entra dizendo isso
    'diretorias', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select g.nome as igreja, d.cargo, d.nome, d.inicio, d.fim, d.encerrado_em,
               coalesce(nullif(a.situacao::text, 'conferido'), d.conferencia) as conferencia, d.arquivado_em
        from public.igreja_diretoria d
        join public.igrejas g on g.id = d.igreja_id
        left join public.igreja_documentos a on a.id = d.documento_id
        where d.pessoa_id = any (v_meus) and (a.arquivado_em is null or a.situacao = 'conferido')
        order by d.inicio desc nulls last, d.criado_em desc
      ) x),
    'acessos_da_igreja', (
      select coalesce(jsonb_agg(x order by x.desde desc), '[]'::jsonb) from (
        select g.nome as igreja, 'ministros' as acesso, e.cargo, e.criado_em as desde, e.ate, e.retirado_em, e.arquivado_em
        from public.igreja_editores e join public.igrejas g on g.id = e.igreja_id where e.pessoa_id = any (v_meus)
        union all
        select g.nome, 'recibos', null, r.criado_em, r.ate, r.retirado_em, r.arquivado_em
        from public.igreja_acessos_recibos r join public.igrejas g on g.id = r.igreja_id where r.pessoa_id = any (v_meus)
      ) x),
    'pontos_de_encontro', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select g.nome as igreja, f.tipo, f.nome, f.arquivado_em
        from public.igreja_filiais f join public.igrejas g on g.id = f.igreja_id where f.responsavel_id = any (v_meus) order by f.nome
      ) x),
    'igrejas_cadastradas', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select g.nome as igreja, g.criado_em as em from public.igrejas g where g.cadastrada_por = any (v_meus) order by g.criado_em desc
      ) x)
  )

  -- ---------- os cargos no COMEP ----------
  || jsonb_build_object(
    'mandatos', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select m.cargo, m.inicio, m.fim, e.titulo as encontro, m.documento, m.encerrado_em, m.motivo_encerramento, m.arquivado_em
        from public.mandatos m left join public.encontros e on e.id = m.encontro_id
        where m.pessoa_id = any (v_meus) order by m.inicio desc
      ) x),
    'comissoes', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select c.nome as comissao, m.coordenador, m.desde, m.ate, m.arquivado_em
        from public.comissao_membros m join public.comissoes c on c.id = m.comissao_id
        where m.pessoa_id = any (v_meus) order by m.desde desc
      ) x),
    -- o evento em rascunho ainda não é de ninguém ver
    'eventos_responsavel', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select e.titulo, e.tipo, e.inicio from public.eventos e
        where e.responsavel_id = any (v_meus) and e.publicado_em is not null order by e.inicio desc nulls last
      ) x),
    'assinaturas', (
      select coalesce(jsonb_agg(x order by x.em desc), '[]'::jsonb) from (
        select a.assinada_secretario_em as em, e.titulo as ata, a.assinada_secretario_cargo as como, null::date as mes, null::integer as exercicio, a.arquivado_em
        from public.atas a join public.encontros e on e.id = a.encontro_id where a.assinada_secretario_por = any (v_meus)
        union all
        select a.assinada_presidente_em, e.titulo, a.assinada_presidente_cargo, null, null, a.arquivado_em
        from public.atas a join public.encontros e on e.id = a.encontro_id where a.assinada_presidente_por = any (v_meus)
        union all
        select s.assinado_em, null, null, m.competencia, b.exercicio, s.arquivado_em
        from public.conselho_assinaturas s
        left join public.conselho_meses m on m.id = s.mes_id
        left join public.balancos b on b.id = s.balanco_id
        where s.pessoa_id = any (v_meus)
      ) x),

    -- ---------- as contribuições, os recibos e a credencial ----------
    'planos', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select p.exercicio, p.tipo, p.arquivado_em from public.planos_contribuicao p where p.pessoa_id = any (v_meus) order by p.exercicio desc, p.criado_em desc
      ) x),
    'contribuicoes', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select c.tipo, c.competencia, c.exercicio, c.categoria, c.vencimento, c.valor, c.situacao, c.cancelada_como, c.pago_em, c.valor_pago,
               c.forma_pagamento, c.confirmado_em, c.meses_do_anual, c.arquivado_em,
               -- a única observação que a tela mostra a quem paga (src/telas/Contribuicoes.tsx)
               case when c.observacao like 'Pagamento estornado:%' then c.observacao end as estorno,
               (select coalesce(jsonb_agg(r), '[]'::jsonb) from (
                  select j.criado_em as em, j.valor_antes as antes, j.valor_depois as depois, j.arquivado_em
                  from public.cobrancas_reajustadas j where j.cobranca_id = c.id order by j.criado_em
                ) r) as reajustes
        from public.cobrancas c where c.pessoa_id = any (v_meus) order by c.vencimento desc, c.criado_em desc
      ) x),
    'pagamentos_informados', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select c.tipo, c.competencia, c.exercicio, i.criado_em as enviado_em, i.data_pagamento, i.valor, i.forma,
               i.comprovante_caminho is not null as tem_comprovante, i.observacao, i.situacao, i.motivo_recusa, i.analisado_em, i.arquivado_em
        from public.informes_pagamento i join public.cobrancas c on c.id = i.cobranca_id
        where i.pessoa_id = any (v_meus) order by i.criado_em desc
      ) x),
    'recibos', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select r.tipo, r.competencia, r.exercicio, r.ano, r.numero, r.codigo, r.nome, r.numero_registro, r.valor, r.forma, r.pago_em,
               r.confirmado_em, r.recebido_por_papel as recebido_por, r.situacao, r.motivo_cancelamento, r.cancelado_em
        from public.recibos r where r.pessoa_id = any (v_meus) order by r.ano desc, r.numero desc
      ) x),
    'credenciais', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select c.codigo, c.foto_publica is not null as foto_publica, c.criado_em as emitida_em, c.valida_ate, c.renovada_em, c.substituida_em, c.arquivado_em
        from public.credenciais c where c.pessoa_id = any (v_meus) order by c.criado_em desc
      ) x),

    -- ---------- as assembleias, os votos e os pedidos de assembleia ----------
    'presencas', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select e.titulo as encontro, e.inicio, p.confirmou_em, p.presente_em, p.forma, p.arquivado_em
        from public.encontro_presencas p join public.encontros e on e.id = p.encontro_id
        where p.pessoa_id = any (v_meus) order by e.inicio desc
      ) x),
    'justificativas', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select e.titulo as encontro, e.inicio, j.texto, j.enviada_em, j.situacao, j.decidida_em, j.motivo_decisao, j.arquivado_em
        from public.justificativas_falta j join public.encontros e on e.id = j.encontro_id
        where j.pessoa_id = any (v_meus) order by e.inicio desc
      ) x),
    -- a pauta de um encontro em preparo ainda é rascunho: entra depois da convocação, como na tela. O item arquivado é o
    -- rascunho que a secretaria trocou ou tirou antes de convocar (interno.salvar_encontro regrava a pauta): não entra
    'pauta_sobre_mim', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select e.titulo as encontro, e.inicio, case when i.desligamento_pessoa_id = any (v_meus) then 'desligamento' else 'jubilacao' end as sobre,
               i.titulo as item, i.descricao
        from public.encontro_pauta i join public.encontros e on e.id = i.encontro_id
        where v_meus && array[i.desligamento_pessoa_id, i.jubilacao_pessoa_id]
          and i.arquivado_em is null
          and e.convocado_em is not null and e.situacao <> 'agendado' and e.arquivado_em is null
        order by e.inicio desc
      ) x),
    -- a votação, só para quem já pode ler os documentos daquela assembleia (a mesma regra da tela). A arquivada é o placar
    -- errado, que interno.registrar_votacao trocou pelo certo: não entra
    'deliberacoes_sobre_mim', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select e.titulo as encontro, e.inicio, d.desligamento_inciso as inciso, d.maioria, d.votantes, d.a_favor, d.contra, d.abstencoes,
               d.aprovada
        from public.deliberacoes d join public.encontros e on e.id = d.encontro_id
        where d.desligamento_pessoa_id = any (v_meus) and d.arquivado_em is null and interno.leio_documentos_da_assembleia(d.encontro_id)
        order by e.inicio desc
      ) x),
    -- no voto secreto, o banco não guarda em quem a pessoa votou
    'votos', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select t.titulo as votacao, v.votou_em, t.secreta, v.arquivado_em,
               case when t.secreta then '[]'::jsonb else (
                 select coalesce(jsonb_agg(o.texto order by o.ordem), '[]'::jsonb) from public.votacao_opcoes o where o.id = any (v.opcoes)
               ) end as escolhas
        from public.votacao_votantes v join public.votacoes t on t.id = v.votacao_id
        where v.pessoa_id = any (v_meus) order by v.votou_em desc
      ) x),
    'pedidos_age', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select p.titulo, p.justificativa, p.pauta, p.prazo, p.situacao, p.criado_em, p.atingido_em, p.cancelado_em, p.motivo_cancelamento, p.arquivado_em
        from public.pedidos_age p where p.autor_id = any (v_meus) order by p.criado_em desc
      ) x),
    'assinaturas_age', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select p.titulo as pedido, a.assinado_em, a.retirada_em, a.arquivado_em
        from public.pedido_age_assinaturas a join public.pedidos_age p on p.id = a.pedido_id
        where a.pessoa_id = any (v_meus) order by a.assinado_em desc
      ) x),

    -- ---------- os eventos e os empréstimos ----------
    -- com a conta aberta, a pessoa pode inscrever outra (o nome e o telefone são digitados): dessa, só o evento e a data. É a
    -- inscrição dela quando o nome ou o telefone é o do cadastro; e o nome só vem se for o dela
    'inscricoes', (
      select coalesce(jsonb_agg(
               case when x.de_outra then jsonb_build_object('de_outra', true, 'evento', x.evento, 'inicio', x.inicio, 'inscrito_em', x.inscrito_em)
                    else to_jsonb(x) end), '[]'::jsonb)
      from (
        select not (n.meu or t.meu) as de_outra, e.titulo as evento, e.inicio, i.numero, case when n.meu then i.nome end as nome, i.telefone,
               i.igreja, i.situacao, i.valor, i.pago_em, i.cancelada_em, i.aceite_em, i.criado_em as inscrito_em, i.arquivado_em
        from public.evento_inscricoes i
        join public.eventos e on e.id = i.evento_id
        join public.pessoas p on p.id = i.pessoa_id
        cross join lateral (select coalesce(interno.nome_para_comparar(i.nome) = interno.nome_para_comparar(p.nome), false) as meu) n
        cross join lateral (select coalesce(interno.telefone_para_comparar(i.telefone) = interno.telefone_para_comparar(p.telefone), false) as meu) t
        where i.pessoa_id = any (v_meus) order by i.criado_em desc
      ) x),
    'emprestimos', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select g.nome as igreja, v.titulo as evento, e.finalidade, e.retirada, e.devolucao, e.situacao, e.motivo, e.termo_aceito_em,
               e.criado_em as pedido_em, e.decidido_em, e.retirado_em, e.devolvido_em, e.observacao_devolucao, e.arquivado_em,
               (select coalesce(jsonb_agg(i), '[]'::jsonb) from (
                  select p.nome, t.quantidade, t.devolvida, t.arquivado_em
                  from public.emprestimo_itens t join public.patrimonio_itens p on p.id = t.item_id where t.emprestimo_id = e.id order by p.nome
                ) i) as itens
        from public.emprestimos e
        left join public.igrejas g on g.id = e.igreja_id
        left join public.eventos v on v.id = e.evento_id
        where e.solicitante_id = any (v_meus) order by e.criado_em desc
      ) x)
  )

  -- ---------- os pedidos, o termo, os avisos, os arquivos e o histórico ----------
  || jsonb_build_object(
    -- o pedido que a pessoa fez pelo cadastro de outra (quem preside a igreja): só o dado pedido e a situação
    'correcoes', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select c.de, c.pedido_por = any (v_meus) as pedi_eu, c.campo,
               case when c.de <> 'outra_pessoa' then c.valor_atual end as valor_atual,
               case when c.de <> 'outra_pessoa' then c.valor_pedido end as valor_pedido,
               case when c.de <> 'outra_pessoa' then c.texto end as texto,
               case when c.de <> 'outra_pessoa' then (select g.nome from public.igrejas g where g.id = c.igreja_id) end as igreja,
               c.situacao,
               case when c.de <> 'outra_pessoa' then c.resposta end as resposta,
               c.criado_em as pedido_em, c.respondido_em, c.arquivado_em,
               case when c.de = 'outra_pessoa' then '[]'::jsonb else (
                 select coalesce(jsonb_agg(a), '[]'::jsonb) from (
                   select n.documento, n.nome_arquivo, n.criado_em as enviado_em, n.apagar_em, n.apagado_em, n.arquivado_em
                   from public.pedidos_correcao_anexos n where n.pedido_id = c.id order by n.criado_em
                 ) a) end as anexos
        from (
          select k.*, case when k.pessoa_id = any (v_meus) then 'mim' when k.pessoa_id is null then 'igreja' else 'outra_pessoa' end as de
          from public.pedidos_correcao k where k.pessoa_id = any (v_meus) or k.pedido_por = any (v_meus)
        ) c order by c.criado_em desc
      ) x),
    'pedidos_titular', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select p.tipo, p.texto, p.situacao, p.resposta, p.criado_em as pedido_em, p.responder_ate, p.respondido_em, p.arquivado_em
        from public.pedidos_titular p where p.pessoa_id = any (v_meus) order by p.criado_em desc
      ) x),
    'termos', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select t.versao, a.aceito_em, a.aparelho, a.dado_sensivel, a.arquivado_em
        from public.termo_aceites a join public.termos_uso t on t.id = a.termo_id where a.pessoa_id = any (v_meus) order by t.versao desc
      ) x),
    'termos_adiados', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select t.versao, a.primeiro_em, a.arquivado_em
        from public.termo_adiamentos a join public.termos_uso t on t.id = a.termo_id where a.pessoa_id = any (v_meus) order by t.versao desc
      ) x),
    'escolhas', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select e.receber_whatsapp, e.aparecer_aniversariantes, e.arquivado_em
        from public.privacidade_escolhas e where e.pessoa_id = any (v_meus) order by e.arquivado_em desc nulls first
      ) x),
    'preferencias', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select p.ativou_em, p.recusou_em, p.tipos_desligados, p.silencio_noite, p.arquivado_em
        from public.notificacao_preferencias p where p.pessoa_id = any (v_meus) order by p.arquivado_em desc nulls first
      ) x),
    'aparelhos', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select i.aparelho, i.criado_em as desde, i.ultimo_envio_em as ultimo_aviso_em, i.arquivado_em
        from public.inscricoes_push i where i.pessoa_id = any (v_meus) order by i.criado_em desc
      ) x),
    -- o texto do aviso automático pode citar outra pessoa ("Pr. Fulano pediu…"): dele, só o título. O recado que alguém do
    -- COMEP escreveu para a pessoa (enviada_por, sem a chave dos automáticos) vem inteiro
    'avisos', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select n.titulo, case when n.enviada_por is not null and n.chave is null then n.texto end as texto, n.quando, n.lida_em, n.arquivado_em
        from public.notificacoes n where n.pessoa_id = any (v_meus) order by n.quando desc
      ) x),
    -- os arquivos, pelo tipo e pela data: os da pasta da pessoa, a cópia pública da foto e os da igreja que ela mesma mandou
    'arquivos', (
      select coalesce(jsonb_agg(x order by x.em desc), '[]'::jsonb) from (
        select case
                 when o.bucket_id = 'correcoes' then 'correcao'
                 when o.bucket_id = 'credenciais' then 'credencial'
                 when o.bucket_id = 'igrejas' then 'igreja'
                 else coalesce(substring(o.name from '^pessoas/[^/]+/(foto|comprovante|pagamento)-'), 'outro')
               end as tipo,
               o.created_at as em
        from storage.objects o
        where (o.bucket_id = 'documentos' and o.name like 'pessoas/%/%' and split_part(o.name, '/', 2) = any (v_meus::text[]))
           or (o.bucket_id = 'correcoes' and o.name like '%/%' and split_part(o.name, '/', 1) = any (v_meus::text[]))
           or (o.bucket_id = 'credenciais' and split_part(o.name, '/', 1) in (select c.codigo from public.credenciais c where c.pessoa_id = any (v_meus)))
           or (o.bucket_id = 'igrejas' and o.owner = v_usuario)
      ) x),
    -- o "Quem mexeu nos meus dados" desde o começo (a tela mostra os últimos 90 dias), com o papel no lugar do nome
    'historico', (
      with da_igreja as (
        select m.criado_em as em, jsonb_build_object(
          'tipo', 'igreja', 'em', m.criado_em, 'quem', g.nome, 'como', m.papel, 'igreja', g.nome, 'campo', m.campo,
          'antes', m.antes, 'depois', m.depois, 'desfeita', m.desfeita_em is not null, 'desfeita_em', m.desfeita_em
        ) as item
        from public.mudancas_igreja m join public.igrejas g on g.id = m.igreja_id where m.pessoa_id = any (v_meus)
      ),
      -- o que a igreja mudou já vem ali em cima, com o antes e o depois
      ja_contados as (
        select m.criado_em as em from public.mudancas_igreja m where m.pessoa_id = any (v_meus)
        union
        select m.desfeita_em from public.mudancas_igreja m where m.pessoa_id = any (v_meus) and m.desfeita_em is not null
      ),
      registros as (
        select a.tabela, a.operacao, a.usuario_id, a.ocorrido_em, a.dados_antes, a.dados_depois
        from public.auditoria a where a.tabela = 'pessoas' and a.registro_id = any (v_meus::text[])
        union all
        select a.tabela, a.operacao, a.usuario_id, a.ocorrido_em, null, null
        from public.auditoria a
        where coalesce(a.dados_depois ->> 'pessoa_id', a.dados_antes ->> 'pessoa_id') = any (v_meus::text[])
          and a.tabela in ('associados', 'vinculos_igreja', 'titulos_pessoa', 'cobrancas', 'informes_pagamento',
                           'pedidos_correcao', 'pedidos_associacao', 'perfis_acesso', 'privacidade_escolhas')
      ),
      da_auditoria as (
        select r.ocorrido_em as em, jsonb_build_object(
          'tipo', case when r.tabela = 'pessoas' then 'cadastro' else 'outro' end,
          'em', r.ocorrido_em,
          'quem', case
            when r.usuario_id is null then 'O sistema'
            -- era do COMEP naquele dia
            when exists (
              select 1 from public.perfis_acesso f join public.pessoas q on q.id = f.pessoa_id
              where q.usuario_id = r.usuario_id and f.perfil in ('secretaria', 'tesouraria', 'presidencia', 'admin_tecnico')
                and f.criado_em <= r.ocorrido_em and (f.arquivado_em is null or f.arquivado_em >= r.ocorrido_em)
            ) then 'O COMEP'
            else 'Outra pessoa com acesso'
          end,
          'proprio', coalesce(r.usuario_id = v_usuario, false),
          'operacao', r.operacao
        ) || case when r.tabela = 'pessoas' then jsonb_build_object('campos', (
            -- só o nome do dado que mudou, nunca o valor
            select coalesce(jsonb_agg(k order by k), '[]'::jsonb)
            from jsonb_object_keys(coalesce(r.dados_depois, '{}'::jsonb)) k
            where r.operacao = 'UPDATE' and k not in ('atualizado_em', 'criado_em', 'criado_por')
              and (r.dados_antes -> k) is distinct from (r.dados_depois -> k)
          )) else jsonb_build_object('o_que', r.tabela) end as item
        from registros r where r.ocorrido_em not in (select j.em from ja_contados j)
      )
      select coalesce(jsonb_agg(t.item order by t.em desc), '[]'::jsonb)
      from (select em, item from da_igreja union all select em, item from da_auditoria) t)
  );
end;
$$;


-- ---------------------------------------------------------------------
-- 8. A API e quem pode
-- ---------------------------------------------------------------------
create function public.contas_para_ligar(p_pessoa_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$ select interno.contas_para_ligar(p_pessoa_id); $$;
create function public.preparar_ligacao(
  p_pessoa_id uuid, p_conta_id uuid, p_conferidas text[], p_confirmo_a_pessoa boolean default false, p_em_maos boolean default false)
returns jsonb language sql security invoker set search_path = '' as $$
  select interno.preparar_ligacao(p_pessoa_id, p_conta_id, p_conferidas, p_confirmo_a_pessoa, p_em_maos);
$$;
create function public.ligacoes_da_ficha(p_pessoa_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$ select interno.ligacoes_da_ficha(p_pessoa_id); $$;
create function public.cadastro_arquivado(p_ligacao_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$ select interno.cadastro_arquivado(p_ligacao_id); $$;
create function public.desistir_ligacao(p_ligacao_id uuid)
returns jsonb language sql security invoker set search_path = '' as $$ select interno.desistir_ligacao(p_ligacao_id); $$;
create function public.usar_codigo_ligado(p_codigo text)
returns jsonb language sql security invoker set search_path = '' as $$ select interno.usar_codigo_ligado(p_codigo); $$;

revoke all on function interno.o_que_impede_a_ficha(uuid) from public;
revoke all on function interno.o_que_impede_ligar(uuid) from public;
revoke all on function interno.comparar_cadastros(uuid, uuid) from public;
revoke all on function interno.campos_que_brigam(jsonb) from public;
revoke all on function interno.cpf_para_conferir(text) from public;
revoke all on function interno.resposta_da_ligacao(public.ligacoes_cadastro) from public;
revoke all on function interno.contas_para_ligar(uuid) from public;
revoke all on function interno.preparar_ligacao(uuid, uuid, text[], boolean, boolean) from public;
revoke all on function interno.ligacoes_da_ficha(uuid) from public;
revoke all on function interno.cadastro_arquivado(uuid) from public;
revoke all on function interno.desistir_ligacao(uuid) from public;
revoke all on function interno.usar_codigo_ligado(text) from public;
revoke all on function interno.meus_cadastros() from public;
grant execute on function interno.contas_para_ligar(uuid) to authenticated;
grant execute on function interno.preparar_ligacao(uuid, uuid, text[], boolean, boolean) to authenticated;
grant execute on function interno.ligacoes_da_ficha(uuid) to authenticated;
grant execute on function interno.cadastro_arquivado(uuid) to authenticated;
grant execute on function interno.desistir_ligacao(uuid) to authenticated;
grant execute on function interno.usar_codigo_ligado(text) to authenticated;
grant execute on function interno.meus_cadastros() to authenticated;

revoke all on function public.contas_para_ligar(uuid) from public, anon;
revoke all on function public.preparar_ligacao(uuid, uuid, text[], boolean, boolean) from public, anon;
revoke all on function public.ligacoes_da_ficha(uuid) from public, anon;
revoke all on function public.cadastro_arquivado(uuid) from public, anon;
revoke all on function public.desistir_ligacao(uuid) from public, anon;
revoke all on function public.usar_codigo_ligado(text) from public, anon;
grant execute on function public.contas_para_ligar(uuid) to authenticated;
grant execute on function public.preparar_ligacao(uuid, uuid, text[], boolean, boolean) to authenticated;
grant execute on function public.ligacoes_da_ficha(uuid) to authenticated;
grant execute on function public.cadastro_arquivado(uuid) to authenticated;
grant execute on function public.desistir_ligacao(uuid) to authenticated;
grant execute on function public.usar_codigo_ligado(text) to authenticated;
