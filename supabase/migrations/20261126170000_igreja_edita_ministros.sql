-- Rodada 36 (desenho correcao-igreja-3, aprovado em 25/11/2026; plano PLANO-igreja-correcao.md, 2.2 e 6-A): quem
-- preside a igreja muda DIRETO, sem documento e sem esperar a secretaria do COMEP, o título dos ministros dela (pôr,
-- trocar, suspender e devolver), a data da consagração, a função e o ponto de encontro, e informa quem saiu da igreja.
-- Pode dar o mesmo acesso a até 2 secretários da igreja (ministros associados, da diretoria da ata conferida, com
-- vínculo na igreja), até o fim do mandato deles. Cada mudança fica em `mudancas_igreja` (quem, como, o antes e o
-- depois) e na auditoria de sempre; a secretaria do COMEP desfaz com o motivo; o ministro vê quem mexeu nos dados dele.
--
-- As 3 notas da revisão do módulo 7: o secretário precisa do vínculo atual com a igreja; só a igreja regular edita
-- (interno.igrejas_que_presido); ninguém mexe no próprio dado.
--
-- O título suspenso continua o mesmo título (com `suspenso_em`): o ministro continua associado e vota, mas não pode ser
-- votado (o mandato novo é recusado); a credencial e a conferência pelo QR mostram a suspensão; o motivo, só o COMEP.
--
-- Cuidados com as outras frentes: não reescreve interno.meus_perfis, interno.registrar_diretoria,
-- interno.dados_credenciais nem interno.validar_credencial (as funções públicas da credencial passam a chamar uma casca
-- que acrescenta `titulo_suspenso`). Não toca nas regras de situação e prazo da regularização.

-- ---------------------------------------------------------------------
-- 1. Colunas novas
-- ---------------------------------------------------------------------
alter table public.titulos_pessoa
  add column suspenso_em  timestamptz,
  add column suspenso_por uuid references public.pessoas (id),
  add constraint titulos_pessoa_suspensao check ((suspenso_em is null) = (suspenso_por is null));
comment on column public.titulos_pessoa.suspenso_em is
  'O título suspenso pela igreja (rodada 36): continua o mesmo título; o ministro vota, mas não pode ser votado.';
create index titulos_pessoa_suspenso_por on public.titulos_pessoa (suspenso_por);

alter table public.vinculos_igreja
  add column filial_id uuid references public.igreja_filiais (id);
comment on column public.vinculos_igreja.filial_id is 'O ponto de encontro (filial da própria igreja) onde o ministro serve.';
create index vinculos_igreja_filial on public.vinculos_igreja (filial_id);


-- ---------------------------------------------------------------------
-- 2. O acesso do secretário da igreja
-- ---------------------------------------------------------------------
create table public.igreja_editores (
  id                 uuid primary key default gen_random_uuid(),
  igreja_id          uuid not null references public.igrejas (id),
  pessoa_id          uuid not null references public.pessoas (id),
  diretoria_id       uuid not null references public.igreja_diretoria (id),
  cargo              text not null check (length(trim(cargo)) between 2 and 80),
  ate                date not null,
  confirmou_estatuto boolean not null check (confirmou_estatuto),
  dado_por           uuid not null references public.pessoas (id),
  retirado_em        timestamptz,
  retirado_por       uuid references public.pessoas (id),
  arquivado_em       timestamptz,
  criado_por         uuid default auth.uid(),
  criado_em          timestamptz not null default now(),
  atualizado_em      timestamptz not null default now(),
  constraint igreja_editores_retirada check ((retirado_em is null) = (retirado_por is null))
);
comment on table public.igreja_editores is
  'O acesso que quem preside a igreja dá a até 2 secretários (rodada 36): mudam os ministros da igreja como quem preside. '
  'Vale até o fim do mandato deles na diretoria (ate); acaba antes se quem preside tirar, se ele sair da igreja, deixar '
  'de ser associado ativo ou se a igreja deixar de estar regular (volta sozinho se ela se regularizar). Nada se apaga.';
comment on column public.igreja_editores.confirmou_estatuto is 'Quem preside confirmou que o estatuto da igreja permite dar o acesso.';
create index igreja_editores_igreja on public.igreja_editores (igreja_id);
create index igreja_editores_pessoa on public.igreja_editores (pessoa_id);
create index igreja_editores_diretoria on public.igreja_editores (diretoria_id);
create index igreja_editores_dado_por on public.igreja_editores (dado_por);
create index igreja_editores_retirado_por on public.igreja_editores (retirado_por);
select interno.aplicar_padroes('public.igreja_editores');
alter table public.igreja_editores enable row level security;
-- sem leitura direta: tudo pelas funções


-- ---------------------------------------------------------------------
-- 3. As mudanças que a igreja faz (a base do "Desfazer" e do "Quem mexeu")
-- ---------------------------------------------------------------------
create table public.mudancas_igreja (
  id               uuid primary key default gen_random_uuid(),
  igreja_id        uuid not null references public.igrejas (id),
  pessoa_id        uuid not null references public.pessoas (id),
  campo            text not null check (campo in ('titulo', 'suspensao', 'devolucao', 'consagracao', 'funcao', 'desvinculo')),
  antes            text not null check (length(antes) between 1 and 300),
  depois           text not null check (length(depois) between 1 and 300),
  titulo_pessoa_id uuid references public.titulos_pessoa (id),
  vinculo_id       uuid references public.vinculos_igreja (id),
  valor_anterior   jsonb not null default '{}'::jsonb,
  valor_novo       jsonb not null default '{}'::jsonb,
  observacao       text check (observacao is null or length(observacao) <= 500),
  papel            text not null check (papel in ('preside', 'secretario')),
  feito_por        uuid not null references public.pessoas (id),
  desfeita_em      timestamptz,
  desfeita_por     uuid references public.pessoas (id),
  motivo_desfazer  text check (motivo_desfazer is null or length(motivo_desfazer) <= 500),
  arquivado_em     timestamptz,
  criado_por       uuid default auth.uid(),
  criado_em        timestamptz not null default now(),
  atualizado_em    timestamptz not null default now(),
  constraint mudancas_igreja_referencia check (
    (campo in ('funcao', 'desvinculo')) = (vinculo_id is not null)
    and (campo in ('titulo', 'suspensao', 'devolucao', 'consagracao')) = (titulo_pessoa_id is not null)),
  constraint mudancas_igreja_desfeita check (
    (desfeita_em is null) = (desfeita_por is null) and (desfeita_em is null) = (motivo_desfazer is null))
);
comment on table public.mudancas_igreja is
  'Cada mudança que a igreja (quem preside ou o secretário com acesso) fez nos dados de um ministro (rodada 36): o antes e '
  'o depois para ler, quem e como, e o desfazer da secretaria do COMEP. Sem leitura direta: a observação (e o motivo da '
  'suspensão) só a secretaria e a presidência do COMEP leem, pela função. Nada se apaga.';
comment on column public.mudancas_igreja.valor_anterior is 'O que volta no Desfazer (só para o banco).';
comment on column public.mudancas_igreja.valor_novo is 'O que a mudança gravou: o Desfazer confere que o dado ainda é este.';
create index mudancas_igreja_pessoa on public.mudancas_igreja (pessoa_id, criado_em desc);
create index mudancas_igreja_quando on public.mudancas_igreja (criado_em desc);
create index mudancas_igreja_igreja on public.mudancas_igreja (igreja_id);
create index mudancas_igreja_titulo on public.mudancas_igreja (titulo_pessoa_id);
create index mudancas_igreja_vinculo on public.mudancas_igreja (vinculo_id);
create index mudancas_igreja_feito_por on public.mudancas_igreja (feito_por);
create index mudancas_igreja_desfeita_por on public.mudancas_igreja (desfeita_por);
select interno.aplicar_padroes('public.mudancas_igreja');
alter table public.mudancas_igreja enable row level security;
-- sem leitura direta: tudo pelas funções


-- ---------------------------------------------------------------------
-- 4. O título suspenso
-- ---------------------------------------------------------------------
create function interno.titulo_suspenso(p_pessoa_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select tp.suspenso_em is not null
    from public.titulos_pessoa tp
    where tp.pessoa_id = p_pessoa_id and tp.arquivado_em is null
    order by tp.criado_em desc
    limit 1
  ), false);
$$;

-- Vota, mas não é votado: o mandato novo (ou que ainda vale) de quem está com o título suspenso é recusado. A diretoria
-- registrada pela assembleia (interno.registrar_diretoria) passa por aqui; a eleição usa a mesma função.
create function interno.recusar_mandato_titulo_suspenso()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.arquivado_em is null and new.encerrado_em is null and new.fim >= current_date
     and interno.titulo_suspenso(new.pessoa_id) then
    raise exception '% está com o título suspenso pela igreja: vota, mas não pode ser votado.',
      coalesce((select p.nome from public.pessoas p where p.id = new.pessoa_id), 'O ministro')
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger recusar_mandato_titulo_suspenso
  before insert on public.mandatos
  for each row execute function interno.recusar_mandato_titulo_suspenso();


-- ---------------------------------------------------------------------
-- 5. Quem edita: a igreja regular que eu presido, ou em que tenho o acesso
-- ---------------------------------------------------------------------
-- A diretoria que vale hoje: a da ata conferida em vigor, com o mandato de hoje.
create function interno.diretoria_que_vale(p_igreja_id uuid)
returns setof public.igreja_diretoria
language sql
stable
security definer
set search_path = ''
as $$
  select g.*
  from public.igreja_diretoria g
  join public.igreja_documentos d on d.id = g.documento_id
  where g.igreja_id = p_igreja_id
    and g.arquivado_em is null
    and current_date between g.inicio and g.fim
    and d.igreja_id = p_igreja_id
    and d.tipo = 'ata_diretoria'
    and d.situacao = 'conferido'
    and d.arquivado_em is null
    and (d.valido_de is null or d.valido_de <= current_date)
    and (d.valido_ate is null or d.valido_ate >= current_date);
$$;

-- O vínculo atual da pessoa com a igreja (o que não tem fim)
create function interno.tem_vinculo_atual(p_pessoa_id uuid, p_igreja_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.vinculos_igreja v
    where v.pessoa_id = p_pessoa_id and v.igreja_id = p_igreja_id and v.fim is null and v.arquivado_em is null
  );
$$;

create function interno.igrejas_que_edito()
returns table (igreja_id uuid, papel text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, 'preside'::text
  from interno.igrejas_que_presido() as p(id)
  union
  select e.igreja_id, 'secretario'::text
  from public.igreja_editores e
  where e.pessoa_id = (select interno.minha_pessoa_id())
    and e.retirado_em is null
    and e.arquivado_em is null
    and e.ate >= current_date
    and interno.associado_ativo(e.pessoa_id)
    and interno.tem_vinculo_atual(e.pessoa_id, e.igreja_id)
    and exists (select 1 from interno.diretoria_que_vale(e.igreja_id) g where g.id = e.diretoria_id)
    and interno.situacao_igreja(e.igreja_id) ->> 'situacao' = 'regular'
    and e.igreja_id not in (select x from interno.igrejas_que_presido() x);
$$;

create function interno.minhas_igrejas_para_editar()
returns table (igreja_id uuid, nome text, papel text)
language sql
stable
security definer
set search_path = ''
as $$
  select e.igreja_id, g.nome, e.papel
  from interno.igrejas_que_edito() e
  join public.igrejas g on g.id = e.igreja_id
  order by g.nome;
$$;

-- Quem pode mexer neste ministro, e como. O ministro de outra igreja e o que não existe recebem o mesmo erro.
create function interno.editor_do_ministro(p_pessoa_id uuid)
returns table (vinculo_id uuid, igreja_id uuid, papel text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu      uuid := (select interno.minha_pessoa_id());
  v_vinculo public.vinculos_igreja;
  v_papel   text;
begin
  if v_eu is not null and p_pessoa_id = v_eu then
    raise exception 'Ninguém muda o próprio dado por aqui: peça a correção à secretaria do COMEP (Meu perfil › Correções).'
      using errcode = '42501';
  end if;
  select v.* into v_vinculo
  from public.vinculos_igreja v
  join public.associados a on a.pessoa_id = v.pessoa_id and a.arquivado_em is null and a.situacao = 'ativo'
  where v.pessoa_id = p_pessoa_id and v.fim is null and v.arquivado_em is null
  for update of v;
  if v_eu is not null and found then
    select e.papel into v_papel from interno.igrejas_que_edito() e where e.igreja_id = v_vinculo.igreja_id;
  end if;
  if v_papel is null then
    raise exception 'Só quem preside a igreja do ministro, ou o secretário dela com acesso, muda este dado.'
      using errcode = '42501';
  end if;
  if v_vinculo.pastor_presidente then
    raise exception 'Os dados de quem preside a igreja só mudam pela secretaria do COMEP.' using errcode = '42501';
  end if;
  return query select v_vinculo.id, v_vinculo.igreja_id, v_papel;
end;
$$;


-- ---------------------------------------------------------------------
-- 6. O registro da mudança e o aviso ao ministro
-- ---------------------------------------------------------------------
create function interno.grupo_da_mudanca(p_campo text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when p_campo in ('funcao', 'desvinculo') then 'vinculo' else 'titulo' end;
$$;

create function interno.nome_da_mudanca(p_campo text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_campo
    when 'titulo' then 'Título'
    when 'suspensao' then 'Suspensão do título'
    when 'devolucao' then 'Devolução do título'
    when 'consagracao' then 'Data da consagração'
    when 'funcao' then 'Função'
    when 'desvinculo' then 'Saída da igreja'
  end;
$$;

-- "Pr. André (preside a Igreja Vida Nova)" ou "Pb. Daniel (secretário da Igreja Vida Nova, com acesso)"
create function interno.quem_mudou(p_pessoa_id uuid, p_igreja_id uuid, p_papel text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select p.nome from public.pessoas p where p.id = p_pessoa_id), 'A igreja') || ' ('
    || case when p_papel = 'preside' then 'preside a ' else 'secretário da ' end
    || coalesce((select g.nome from public.igrejas g where g.id = p_igreja_id), 'igreja')
    || case when p_papel = 'preside' then '' else ', com acesso' end || ')';
$$;

create function interno.registrar_mudanca_igreja(
  p_igreja_id        uuid,
  p_pessoa_id        uuid,
  p_papel            text,
  p_campo            text,
  p_antes            text,
  p_depois           text,
  p_titulo_pessoa_id uuid,
  p_vinculo_id       uuid,
  p_valor_anterior   jsonb,
  p_valor_novo       jsonb,
  p_observacao       text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  insert into public.mudancas_igreja (igreja_id, pessoa_id, campo, antes, depois, titulo_pessoa_id, vinculo_id,
                                      valor_anterior, valor_novo, observacao, papel, feito_por)
  values (p_igreja_id, p_pessoa_id, p_campo, left(p_antes, 300), left(p_depois, 300), p_titulo_pessoa_id, p_vinculo_id,
          coalesce(p_valor_anterior, '{}'::jsonb), coalesce(p_valor_novo, '{}'::jsonb), p_observacao, p_papel,
          (select interno.minha_pessoa_id()))
  returning id into v_id;
  return v_id;
end;
$$;

-- O texto livre (observação, motivo): sem espaços sobrando e sem caracteres de controle (a quebra de linha pode)
create function interno.texto_da_igreja(p_texto text, p_maximo integer, p_obrigatorio boolean, p_mensagem text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_texto text := nullif(trim(p_texto), '');
begin
  if v_texto is null then
    if p_obrigatorio then
      raise exception '%', p_mensagem using errcode = 'P0001';
    end if;
    return null;
  end if;
  if length(v_texto) > p_maximo or v_texto ~ '[\x01-\x08\x0B\x0C\x0E-\x1F\x7F]' then
    raise exception '%', p_mensagem using errcode = 'P0001';
  end if;
  return v_texto;
end;
$$;

create function interno.conferir_data_da_igreja(p_data date, p_mensagem text)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_data is null then
    raise exception '%', p_mensagem using errcode = 'P0001';
  end if;
  if p_data > current_date then
    raise exception 'A data não pode ser no futuro.' using errcode = 'P0001';
  end if;
  if p_data < date '1900-01-01' then
    raise exception 'Confira a data: ela está antiga demais.' using errcode = 'P0001';
  end if;
end;
$$;


-- ---------------------------------------------------------------------
-- 7. O que quem preside (e o secretário com acesso) muda
-- ---------------------------------------------------------------------
-- O título novo vale na hora; o anterior fica no histórico (titulos_pessoa).
create function interno.igreja_mudar_titulo(p_pessoa_id uuid, p_titulo_id uuid, p_desde date, p_observacao text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ctx    record;
  v_atual  public.titulos_pessoa;
  v_antes  text;
  v_depois text;
  v_obs    text;
  v_novo   uuid;
  v_id     uuid;
begin
  select * into v_ctx from interno.editor_do_ministro(p_pessoa_id);
  select tm.nome into v_depois from public.titulos_ministeriais tm where tm.id = p_titulo_id and tm.arquivado_em is null;
  if v_depois is null then
    raise exception 'Escolha um título da lista.' using errcode = 'P0001';
  end if;
  perform interno.conferir_data_da_igreja(p_desde, 'Informe a data da consagração.');
  v_obs := interno.texto_da_igreja(p_observacao, 500, false, 'A observação tem até 500 letras.');
  select tp.* into v_atual from public.titulos_pessoa tp
  where tp.pessoa_id = p_pessoa_id and tp.arquivado_em is null
  order by tp.criado_em desc limit 1
  for update;
  if v_atual.titulo_id = p_titulo_id then
    raise exception 'O ministro já tem este título.' using errcode = 'P0001';
  end if;
  if v_atual.suspenso_em is not null then
    raise exception 'O título dele está suspenso: devolva o título antes de mudar.' using errcode = 'P0001';
  end if;
  v_antes := coalesce((select tm.nome from public.titulos_ministeriais tm where tm.id = v_atual.titulo_id), '—');

  insert into public.titulos_pessoa (pessoa_id, titulo_id, desde)
  values (p_pessoa_id, p_titulo_id, p_desde)
  returning id into v_novo;
  v_id := interno.registrar_mudanca_igreja(v_ctx.igreja_id, p_pessoa_id, v_ctx.papel, 'titulo', v_antes, v_depois,
                                           v_novo, null, jsonb_build_object('titulo_pessoa_id', v_atual.id),
                                           jsonb_build_object('titulo_pessoa_id', v_novo), v_obs);
  perform interno.notificar(
    array[p_pessoa_id], 'recado', 'A sua igreja mudou o seu título',
    interno.quem_mudou((select interno.minha_pessoa_id()), v_ctx.igreja_id, v_ctx.papel)
      || ' mudou o seu título: ' || v_antes || ' → ' || v_depois || '.',
    '/meu-perfil/privacidade', 'mudanca:' || v_id);
  return v_id;
end;
$$;

create function interno.igreja_suspender_titulo(p_pessoa_id uuid, p_motivo text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ctx    record;
  v_atual  public.titulos_pessoa;
  v_nome   text;
  v_motivo text;
  v_id     uuid;
begin
  select * into v_ctx from interno.editor_do_ministro(p_pessoa_id);
  v_motivo := interno.texto_da_igreja(p_motivo, 500, true,
    'Diga o motivo da suspensão, em até 500 letras (só a secretaria do COMEP lê).');
  select tp.* into v_atual from public.titulos_pessoa tp
  where tp.pessoa_id = p_pessoa_id and tp.arquivado_em is null
  order by tp.criado_em desc limit 1
  for update;
  if v_atual.id is null then
    raise exception 'O ministro não tem título para suspender.' using errcode = 'P0001';
  end if;
  if v_atual.suspenso_em is not null then
    raise exception 'O título dele já está suspenso.' using errcode = 'P0001';
  end if;
  v_nome := (select tm.nome from public.titulos_ministeriais tm where tm.id = v_atual.titulo_id);

  update public.titulos_pessoa
  set suspenso_em = now(), suspenso_por = (select interno.minha_pessoa_id())
  where id = v_atual.id;
  v_id := interno.registrar_mudanca_igreja(v_ctx.igreja_id, p_pessoa_id, v_ctx.papel, 'suspensao', v_nome,
                                           'suspenso pela igreja', v_atual.id, null, '{}'::jsonb, '{}'::jsonb, v_motivo);
  -- o aviso não leva o motivo
  perform interno.notificar(
    array[p_pessoa_id], 'recado', 'A sua igreja suspendeu o seu título',
    interno.quem_mudou((select interno.minha_pessoa_id()), v_ctx.igreja_id, v_ctx.papel)
      || ' suspendeu o seu título (' || v_nome || '). Você continua associado e vota nas assembleias, mas não pode ser '
      || 'votado enquanto durar a suspensão.',
    '/meu-perfil/privacidade', 'mudanca:' || v_id);
  return v_id;
end;
$$;

create function interno.igreja_devolver_titulo(p_pessoa_id uuid, p_observacao text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ctx   record;
  v_atual public.titulos_pessoa;
  v_nome  text;
  v_obs   text;
  v_id    uuid;
begin
  select * into v_ctx from interno.editor_do_ministro(p_pessoa_id);
  v_obs := interno.texto_da_igreja(p_observacao, 500, false, 'A observação tem até 500 letras.');
  select tp.* into v_atual from public.titulos_pessoa tp
  where tp.pessoa_id = p_pessoa_id and tp.arquivado_em is null
  order by tp.criado_em desc limit 1
  for update;
  if v_atual.suspenso_em is null then
    raise exception 'O título dele não está suspenso.' using errcode = 'P0001';
  end if;
  v_nome := (select tm.nome from public.titulos_ministeriais tm where tm.id = v_atual.titulo_id);

  update public.titulos_pessoa set suspenso_em = null, suspenso_por = null where id = v_atual.id;
  v_id := interno.registrar_mudanca_igreja(v_ctx.igreja_id, p_pessoa_id, v_ctx.papel, 'devolucao', 'suspenso pela igreja',
                                           v_nome, v_atual.id, null,
                                           jsonb_build_object('suspenso_em', v_atual.suspenso_em, 'suspenso_por', v_atual.suspenso_por),
                                           '{}'::jsonb, v_obs);
  perform interno.notificar(
    array[p_pessoa_id], 'recado', 'A sua igreja devolveu o seu título',
    interno.quem_mudou((select interno.minha_pessoa_id()), v_ctx.igreja_id, v_ctx.papel)
      || ' devolveu o seu título (' || v_nome || '): a suspensão acabou.',
    '/meu-perfil/privacidade', 'mudanca:' || v_id);
  return v_id;
end;
$$;

create function interno.igreja_mudar_consagracao(p_pessoa_id uuid, p_desde date)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ctx    record;
  v_atual  public.titulos_pessoa;
  v_antes  text;
  v_depois text;
  v_id     uuid;
begin
  select * into v_ctx from interno.editor_do_ministro(p_pessoa_id);
  perform interno.conferir_data_da_igreja(p_desde, 'Informe a data da consagração.');
  select tp.* into v_atual from public.titulos_pessoa tp
  where tp.pessoa_id = p_pessoa_id and tp.arquivado_em is null
  order by tp.criado_em desc limit 1
  for update;
  if v_atual.id is null then
    raise exception 'O ministro não tem título: ponha o título, com a data da consagração.' using errcode = 'P0001';
  end if;
  if v_atual.desde = p_desde then
    raise exception 'A data da consagração já é esta.' using errcode = 'P0001';
  end if;
  v_antes := coalesce(to_char(v_atual.desde, 'DD/MM/YYYY'), '—');
  v_depois := to_char(p_desde, 'DD/MM/YYYY');

  update public.titulos_pessoa set desde = p_desde where id = v_atual.id;
  v_id := interno.registrar_mudanca_igreja(v_ctx.igreja_id, p_pessoa_id, v_ctx.papel, 'consagracao', v_antes, v_depois,
                                           v_atual.id, null, jsonb_build_object('desde', v_atual.desde),
                                           jsonb_build_object('desde', p_desde), null);
  perform interno.notificar(
    array[p_pessoa_id], 'recado', 'A sua igreja mudou a data da sua consagração',
    interno.quem_mudou((select interno.minha_pessoa_id()), v_ctx.igreja_id, v_ctx.papel)
      || ' mudou a data da sua consagração: ' || v_antes || ' → ' || v_depois || '.',
    '/meu-perfil/privacidade', 'mudanca:' || v_id);
  return v_id;
end;
$$;

-- A função e o ponto de encontro (só um ponto da própria igreja)
create function interno.igreja_mudar_funcao(p_pessoa_id uuid, p_funcao text, p_filial_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ctx     record;
  v_vinculo public.vinculos_igreja;
  v_funcao  text := nullif(trim(p_funcao), '');
  v_ponto   text;
  v_antes   text;
  v_depois  text;
  v_id      uuid;
begin
  select * into v_ctx from interno.editor_do_ministro(p_pessoa_id);
  if v_funcao is null or length(v_funcao) > 80 or v_funcao ~ '[[:cntrl:]]' then
    raise exception 'Informe a função, em até 80 letras.' using errcode = 'P0001';
  end if;
  if p_filial_id is not null then
    select f.nome into v_ponto from public.igreja_filiais f
    where f.id = p_filial_id and f.igreja_id = v_ctx.igreja_id and f.arquivado_em is null;
    if v_ponto is null then
      raise exception 'Escolha um ponto de encontro da sua igreja.' using errcode = 'P0001';
    end if;
  end if;
  select * into v_vinculo from public.vinculos_igreja where id = v_ctx.vinculo_id;
  if v_vinculo.funcao is not distinct from v_funcao and v_vinculo.filial_id is not distinct from p_filial_id then
    raise exception 'A função e o ponto de encontro já são estes.' using errcode = 'P0001';
  end if;
  v_antes := coalesce(nullif(concat_ws(' · ', v_vinculo.funcao,
                                       (select f.nome from public.igreja_filiais f where f.id = v_vinculo.filial_id)), ''), '—');
  v_depois := concat_ws(' · ', v_funcao, v_ponto);

  update public.vinculos_igreja set funcao = v_funcao, filial_id = p_filial_id where id = v_vinculo.id;
  v_id := interno.registrar_mudanca_igreja(v_ctx.igreja_id, p_pessoa_id, v_ctx.papel, 'funcao', v_antes, v_depois,
                                           null, v_vinculo.id,
                                           jsonb_build_object('funcao', v_vinculo.funcao, 'filial_id', v_vinculo.filial_id),
                                           jsonb_build_object('funcao', v_funcao, 'filial_id', p_filial_id), null);
  perform interno.notificar(
    array[p_pessoa_id], 'recado', 'A sua igreja mudou a sua função',
    interno.quem_mudou((select interno.minha_pessoa_id()), v_ctx.igreja_id, v_ctx.papel)
      || ' mudou a sua função: ' || v_antes || ' → ' || v_depois || '.',
    '/meu-perfil/privacidade', 'mudanca:' || v_id);
  return v_id;
end;
$$;

-- "Saiu da igreja" (rodada 36, pergunta 3): o vínculo termina na data; ele continua associado e votando, e recebe no
-- sino o pedido de informar a igreja nova (Meu perfil). A secretaria vê "sem igreja".
create function interno.igreja_desvincular(p_pessoa_id uuid, p_data date, p_observacao text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ctx     record;
  v_vinculo public.vinculos_igreja;
  v_igreja  text;
  v_obs     text;
  v_id      uuid;
begin
  select * into v_ctx from interno.editor_do_ministro(p_pessoa_id);
  perform interno.conferir_data_da_igreja(p_data, 'Informe a data em que ele saiu da igreja.');
  v_obs := interno.texto_da_igreja(p_observacao, 500, false, 'A observação tem até 500 letras.');
  select * into v_vinculo from public.vinculos_igreja where id = v_ctx.vinculo_id;
  if v_vinculo.inicio is not null and p_data < v_vinculo.inicio then
    raise exception 'A data da saída é antes da entrada dele na igreja (%).', to_char(v_vinculo.inicio, 'DD/MM/YYYY')
      using errcode = 'P0001';
  end if;
  v_igreja := (select g.nome from public.igrejas g where g.id = v_ctx.igreja_id);

  update public.vinculos_igreja set fim = p_data where id = v_vinculo.id;
  v_id := interno.registrar_mudanca_igreja(v_ctx.igreja_id, p_pessoa_id, v_ctx.papel, 'desvinculo', v_igreja,
                                           'Saiu em ' || to_char(p_data, 'DD/MM/YYYY'), null, v_vinculo.id,
                                           jsonb_build_object('fim', null), jsonb_build_object('fim', p_data), v_obs);
  perform interno.notificar(
    array[p_pessoa_id], 'recado', 'A sua igreja informou que você saiu',
    'A ' || v_igreja || ' informou que você saiu da igreja em ' || to_char(p_data, 'DD/MM/YYYY')
      || '. Você continua associado ao COMEP: informe a sua igreja nova em Meu perfil.',
    '/meu-perfil', 'mudanca:' || v_id);
  return v_id;
end;
$$;

-- Os ministros da igreja, para o painel de quem preside (e do secretário com acesso). Sem o CPF nem o contato.
create function interno.ministros_da_igreja_para_editar(p_igreja_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_eu uuid := (select interno.minha_pessoa_id());
begin
  if p_igreja_id is null or not exists (select 1 from interno.igrejas_que_edito() e where e.igreja_id = p_igreja_id) then
    raise exception 'Só quem preside a igreja, ou o secretário dela com acesso, vê os ministros para mudar.'
      using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'pessoa_id', v.pessoa_id,
      'nome', p.nome,
      'numero_registro', a.numero_registro,
      'em_dia', interno.esta_em_dia(v.pessoa_id),
      'titulo_id', t.titulo_id,
      'titulo', tm.nome,
      'titulo_desde', t.desde,
      'titulo_suspenso', t.suspenso_em is not null,
      'funcao', v.funcao,
      'filial_id', v.filial_id,
      'ponto', f.nome,
      'preside', v.pastor_presidente,
      'voce', v.pessoa_id = v_eu,
      'pode_editar', not v.pastor_presidente and v.pessoa_id is distinct from v_eu
    ) order by v.pastor_presidente desc, p.nome)
    from public.vinculos_igreja v
    join public.associados a on a.pessoa_id = v.pessoa_id and a.arquivado_em is null and a.situacao = 'ativo'
    join public.pessoas p on p.id = v.pessoa_id
    left join lateral (
      select tp.titulo_id, tp.desde, tp.suspenso_em
      from public.titulos_pessoa tp
      where tp.pessoa_id = v.pessoa_id and tp.arquivado_em is null
      order by tp.criado_em desc
      limit 1
    ) t on true
    left join public.titulos_ministeriais tm on tm.id = t.titulo_id
    left join public.igreja_filiais f on f.id = v.filial_id
    where v.igreja_id = p_igreja_id and v.fim is null and v.arquivado_em is null
  ), '[]'::jsonb);
end;
$$;

-- Os pontos de encontro da igreja (o secretário com acesso não lê as filiais direto)
create function interno.pontos_da_igreja_para_editar(p_igreja_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_igreja_id is null or not exists (select 1 from interno.igrejas_que_edito() e where e.igreja_id = p_igreja_id) then
    raise exception 'Só quem preside a igreja, ou o secretário dela com acesso, vê os ministros para mudar.'
      using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', f.id, 'nome', f.nome, 'tipo', f.tipo) order by f.nome)
    from public.igreja_filiais f
    where f.igreja_id = p_igreja_id and f.arquivado_em is null
  ), '[]'::jsonb);
end;
$$;


-- ---------------------------------------------------------------------
-- 8. O acesso do secretário: só quem preside dá e tira
-- ---------------------------------------------------------------------
create function interno.quem_edita_a_igreja(p_igreja_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_eu uuid := (select interno.minha_pessoa_id());
begin
  if p_igreja_id is null or p_igreja_id not in (select x from interno.igrejas_que_presido() x) then
    raise exception 'Só quem preside a igreja vê e dá o acesso aos ministros dela.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'maximo', 2,
    'acessos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', e.id,
        'pessoa_id', e.pessoa_id,
        'nome', p.nome,
        'cargo', e.cargo,
        'ate', e.ate,
        'dado_em', e.criado_em,
        -- parado (saiu da igreja, deixou de ser associado): continua contando no limite até quem preside tirar
        'vale', interno.associado_ativo(e.pessoa_id) and interno.tem_vinculo_atual(e.pessoa_id, e.igreja_id)
      ) order by e.criado_em)
      from public.igreja_editores e
      join public.pessoas p on p.id = e.pessoa_id
      where e.igreja_id = p_igreja_id and e.retirado_em is null and e.arquivado_em is null and e.ate >= current_date
    ), '[]'::jsonb),
    -- a diretoria da ata que vale hoje, menos quem preside; o motivo vai em código (a tela escreve a frase)
    'candidatos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'diretoria_id', c.id,
        'cargo', c.cargo,
        'nome', c.nome,
        'pessoa_id', c.pessoa_id,
        'ate', c.fim,
        'pode', c.motivo is null,
        'motivo', c.motivo
      ) order by c.ordem nulls last, c.cargo)
      from (
        select g.id, g.cargo, g.nome, g.pessoa_id, g.fim, g.ordem,
               case
                 when g.pessoa_id is null or not interno.associado_ativo(g.pessoa_id) then 'nao_associado'
                 when not interno.tem_vinculo_atual(g.pessoa_id, p_igreja_id) then 'outra_igreja'
                 when not interno.esta_em_dia(g.pessoa_id) then 'em_atraso'
                 when exists (select 1 from public.igreja_editores e
                              where e.igreja_id = p_igreja_id and e.pessoa_id = g.pessoa_id and e.retirado_em is null
                                and e.arquivado_em is null and e.ate >= current_date) then 'tem_acesso'
               end as motivo
        from interno.diretoria_que_vale(p_igreja_id) g
        where g.pessoa_id is distinct from v_eu
      ) c
    ), '[]'::jsonb)
  );
end;
$$;

create function interno.dar_acesso_editor(p_igreja_id uuid, p_diretoria_id uuid, p_confirmou_estatuto boolean)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu        uuid := (select interno.minha_pessoa_id());
  v_linha     public.igreja_diretoria;
  v_ativos    integer;
  v_id        uuid;
begin
  if p_igreja_id is null or p_igreja_id not in (select x from interno.igrejas_que_presido() x) then
    raise exception 'Só quem preside a igreja vê e dá o acesso aos ministros dela.' using errcode = '42501';
  end if;
  -- um pedido por vez na mesma igreja (o limite de 2 não se fura com dois cliques)
  perform 1 from public.igrejas where id = p_igreja_id for update;
  if p_confirmou_estatuto is distinct from true then
    raise exception 'Confirme que o estatuto da igreja permite dar este acesso.' using errcode = 'P0001';
  end if;
  select g.* into v_linha from interno.diretoria_que_vale(p_igreja_id) g where g.id = p_diretoria_id;
  if v_linha.id is null then
    raise exception 'Escolha alguém da diretoria da ata que vale hoje.' using errcode = 'P0001';
  end if;
  if v_linha.pessoa_id = v_eu then
    raise exception 'Quem preside já muda os ministros: o acesso é para um secretário.' using errcode = 'P0001';
  end if;
  if v_linha.pessoa_id is null or not interno.associado_ativo(v_linha.pessoa_id) then
    raise exception 'Só um ministro associado ao COMEP recebe o acesso.' using errcode = 'P0001';
  end if;
  if not interno.tem_vinculo_atual(v_linha.pessoa_id, p_igreja_id) then
    raise exception 'Ele é de outra igreja: o acesso é só para quem tem vínculo com esta.' using errcode = 'P0001';
  end if;
  if not interno.esta_em_dia(v_linha.pessoa_id) then
    raise exception 'Ele está com a mensalidade do COMEP em atraso: o acesso é só para quem está em dia.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.igreja_editores e
             where e.igreja_id = p_igreja_id and e.pessoa_id = v_linha.pessoa_id and e.retirado_em is null
               and e.arquivado_em is null and e.ate >= current_date) then
    raise exception 'Ele já tem o acesso.' using errcode = 'P0001';
  end if;
  select count(*) into v_ativos from public.igreja_editores e
  where e.igreja_id = p_igreja_id and e.retirado_em is null and e.arquivado_em is null and e.ate >= current_date;
  if v_ativos >= 2 then
    raise exception 'A igreja dá o acesso a no máximo 2 secretários. Tire o acesso de um antes de dar a outro.'
      using errcode = 'P0001';
  end if;

  insert into public.igreja_editores (igreja_id, pessoa_id, diretoria_id, cargo, ate, confirmou_estatuto, dado_por)
  values (p_igreja_id, v_linha.pessoa_id, v_linha.id, v_linha.cargo, v_linha.fim, true, v_eu)
  returning id into v_id;
  perform interno.notificar(
    array[v_linha.pessoa_id], 'recado', 'Você recebeu o acesso aos ministros da igreja',
    interno.quem_mudou(v_eu, p_igreja_id, 'preside') || ' deu a você o acesso para mudar os dados dos ministros da igreja, até '
      || to_char(v_linha.fim, 'DD/MM/YYYY') || '.',
    '/minha-igreja/ministros', 'acesso-igreja:' || v_id);
  return v_id;
end;
$$;

create function interno.retirar_acesso_editor(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu     uuid := (select interno.minha_pessoa_id());
  v_acesso public.igreja_editores;
begin
  select * into v_acesso from public.igreja_editores where id = p_id and arquivado_em is null for update;
  if v_acesso.id is null or v_acesso.igreja_id not in (select x from interno.igrejas_que_presido() x) then
    raise exception 'Só quem preside a igreja vê e dá o acesso aos ministros dela.' using errcode = '42501';
  end if;
  if v_acesso.retirado_em is not null then
    raise exception 'Este acesso já foi tirado.' using errcode = 'P0001';
  end if;
  update public.igreja_editores set retirado_em = now(), retirado_por = v_eu where id = p_id;
  perform interno.notificar(
    array[v_acesso.pessoa_id], 'recado', 'O seu acesso aos ministros da igreja terminou',
    interno.quem_mudou(v_eu, v_acesso.igreja_id, 'preside') || ' tirou o seu acesso para mudar os dados dos ministros da igreja.',
    null, 'acesso-igreja-fim:' || p_id);
end;
$$;


-- ---------------------------------------------------------------------
-- 9. A secretaria do COMEP: as mudanças das igrejas e o Desfazer
-- ---------------------------------------------------------------------
create function interno.mudancas_das_igrejas(p_busca text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_busca text := nullif(trim(left(p_busca, 100)), '');
  v_mes   timestamp := date_trunc('month', now() at time zone 'America/Belem');
  v_padrao text;
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência do COMEP veem as mudanças das igrejas.' using errcode = '42501';
  end if;
  -- a busca é só texto: o curinga digitado vale como letra; sem acento e sem diferença de maiúscula
  if v_busca is not null then
    v_padrao := '%' || replace(replace(replace(
      translate(lower(v_busca), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc'),
      '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;
  return jsonb_build_object(
    'no_mes', (select count(*) from public.mudancas_igreja m
               where m.arquivado_em is null and (m.criado_em at time zone 'America/Belem') >= v_mes),
    'desfeitas_no_mes', (select count(*) from public.mudancas_igreja m
                         where m.arquivado_em is null and (m.desfeita_em at time zone 'America/Belem') >= v_mes),
    'pedidos_com_documento', (select count(*) from public.pedidos_correcao c
                              where c.situacao = 'pendente' and c.arquivado_em is null
                                and exists (select 1 from public.pedidos_correcao_anexos a
                                            where a.pedido_id = c.id and a.papel = 'prova' and a.arquivado_em is null)),
    'mudancas', coalesce((
      select jsonb_agg(x.item order by x.criado_em desc, x.id desc)
      from (
        select m.criado_em, m.id, jsonb_build_object(
          'id', m.id,
          'em', m.criado_em,
          'igreja_id', m.igreja_id,
          'igreja', g.nome,
          'pessoa_id', m.pessoa_id,
          'ministro', p.nome,
          'campo', m.campo,
          'antes', m.antes,
          'depois', m.depois,
          'observacao', m.observacao,
          'quem', q.nome,
          'papel', m.papel,
          -- o cargo do secretário na diretoria, no acesso que valia quando ele mudou ("1º secretário, com acesso")
          'cargo', case when m.papel = 'secretario' then (
            select e.cargo from public.igreja_editores e
            where e.igreja_id = m.igreja_id and e.pessoa_id = m.feito_por and e.criado_em <= m.criado_em
            order by e.criado_em desc limit 1) end,
          'desfeita_em', m.desfeita_em,
          'desfeita_por', d.nome,
          'motivo_desfazer', m.motivo_desfazer,
          'pode_desfazer', m.desfeita_em is null and not exists (
            select 1 from public.mudancas_igreja n
            where n.pessoa_id = m.pessoa_id and n.id <> m.id and n.desfeita_em is null and n.arquivado_em is null
              and interno.grupo_da_mudanca(n.campo) = interno.grupo_da_mudanca(m.campo)
              and (n.criado_em > m.criado_em or (n.criado_em = m.criado_em and n.id > m.id)))
        ) as item
        from public.mudancas_igreja m
        join public.igrejas g on g.id = m.igreja_id
        join public.pessoas p on p.id = m.pessoa_id
        join public.pessoas q on q.id = m.feito_por
        left join public.pessoas d on d.id = m.desfeita_por
        where m.arquivado_em is null
          and (v_padrao is null
               or translate(lower(p.nome), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc') like v_padrao escape '\'
               or translate(lower(g.nome), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc') like v_padrao escape '\')
        order by m.criado_em desc, m.id desc
        limit 300
      ) x
    ), '[]'::jsonb)
  );
end;
$$;

-- Desfaz só a mudança mais nova daquele dado daquele ministro (o título, a suspensão e a consagração são um dado; a
-- função e a saída da igreja, outro), e só se o dado ainda for o que a mudança gravou.
create function interno.desfazer_mudanca_igreja(p_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu      uuid := (select interno.minha_pessoa_id());
  v_m       public.mudancas_igreja;
  v_motivo  text;
  v_tp      public.titulos_pessoa;
  v_vinculo public.vinculos_igreja;
  v_ministro text;
  v_mudou   constant text := 'O dado já mudou depois desta mudança: confira a ficha do ministro.';
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência do COMEP desfazem a mudança da igreja.' using errcode = '42501';
  end if;
  v_motivo := interno.texto_da_igreja(p_motivo, 500, true, 'Diga o motivo, em até 500 letras: ele vai para quem mudou.');
  select * into v_m from public.mudancas_igreja where id = p_id and arquivado_em is null for update;
  if v_m.id is null then
    raise exception 'Mudança não encontrada.' using errcode = 'P0001';
  end if;
  if v_m.pessoa_id = v_eu then
    raise exception 'Ninguém desfaz a mudança do próprio cadastro: outra pessoa da secretaria ou da presidência precisa fazer isso.'
      using errcode = '42501';
  end if;
  if v_m.desfeita_em is not null then
    raise exception 'Esta mudança já foi desfeita.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.mudancas_igreja n
             where n.pessoa_id = v_m.pessoa_id and n.id <> v_m.id and n.desfeita_em is null and n.arquivado_em is null
               and interno.grupo_da_mudanca(n.campo) = interno.grupo_da_mudanca(v_m.campo)
               and (n.criado_em > v_m.criado_em or (n.criado_em = v_m.criado_em and n.id > v_m.id))) then
    raise exception 'Desfaça antes a mudança mais nova deste dado.' using errcode = 'P0001';
  end if;

  if interno.grupo_da_mudanca(v_m.campo) = 'titulo' then
    select tp.* into v_tp from public.titulos_pessoa tp
    where tp.pessoa_id = v_m.pessoa_id and tp.arquivado_em is null
    order by tp.criado_em desc limit 1
    for update;
    if v_tp.id is distinct from v_m.titulo_pessoa_id then
      raise exception '%', v_mudou using errcode = 'P0001';
    end if;
    if v_m.campo = 'titulo' then
      if v_tp.suspenso_em is not null then
        raise exception '%', v_mudou using errcode = 'P0001';
      end if;
      update public.titulos_pessoa set arquivado_em = now() where id = v_tp.id;
    elsif v_m.campo = 'suspensao' then
      if v_tp.suspenso_em is null then
        raise exception '%', v_mudou using errcode = 'P0001';
      end if;
      update public.titulos_pessoa set suspenso_em = null, suspenso_por = null where id = v_tp.id;
    elsif v_m.campo = 'devolucao' then
      if v_tp.suspenso_em is not null then
        raise exception '%', v_mudou using errcode = 'P0001';
      end if;
      update public.titulos_pessoa
      set suspenso_em = (v_m.valor_anterior ->> 'suspenso_em')::timestamptz,
          suspenso_por = (v_m.valor_anterior ->> 'suspenso_por')::uuid
      where id = v_tp.id;
    else -- consagracao
      if v_tp.desde is distinct from (v_m.valor_novo ->> 'desde')::date then
        raise exception '%', v_mudou using errcode = 'P0001';
      end if;
      update public.titulos_pessoa set desde = (v_m.valor_anterior ->> 'desde')::date where id = v_tp.id;
    end if;
  else
    select v.* into v_vinculo from public.vinculos_igreja v where v.id = v_m.vinculo_id for update;
    if v_vinculo.arquivado_em is not null then
      raise exception '%', v_mudou using errcode = 'P0001';
    end if;
    if v_m.campo = 'funcao' then
      if v_vinculo.fim is not null
         or v_vinculo.funcao is distinct from (v_m.valor_novo ->> 'funcao')
         or v_vinculo.filial_id is distinct from (v_m.valor_novo ->> 'filial_id')::uuid then
        raise exception '%', v_mudou using errcode = 'P0001';
      end if;
      update public.vinculos_igreja
      set funcao = v_m.valor_anterior ->> 'funcao', filial_id = (v_m.valor_anterior ->> 'filial_id')::uuid
      where id = v_vinculo.id;
    else -- desvinculo
      if v_vinculo.fim is distinct from (v_m.valor_novo ->> 'fim')::date then
        raise exception '%', v_mudou using errcode = 'P0001';
      end if;
      if exists (select 1 from public.vinculos_igreja v
                 where v.pessoa_id = v_m.pessoa_id and v.fim is null and v.arquivado_em is null) then
        raise exception 'Ele já está ligado a outra igreja: o vínculo antigo não volta.' using errcode = 'P0001';
      end if;
      update public.vinculos_igreja set fim = null where id = v_vinculo.id;
    end if;
  end if;

  update public.mudancas_igreja
  set desfeita_em = now(), desfeita_por = v_eu, motivo_desfazer = v_motivo
  where id = v_m.id;

  v_ministro := (select p.nome from public.pessoas p where p.id = v_m.pessoa_id);
  -- quem mudou recebe o motivo
  perform interno.notificar(
    array[v_m.feito_por], 'recado', 'A secretaria do COMEP desfez uma mudança',
    interno.nome_da_mudanca(v_m.campo) || ' de ' || v_ministro || ': ' || v_m.antes || ' → ' || v_m.depois
      || '. Motivo: ' || v_motivo || case when v_motivo ~ '[.!?…]$' then '' else '.' end,
    '/minha-igreja/ministros', 'mudanca-desfeita:' || v_m.id);
  -- o ministro, sem o motivo
  perform interno.notificar(
    array[v_m.pessoa_id], 'recado', 'A secretaria do COMEP desfez uma mudança da sua igreja',
    interno.nome_da_mudanca(v_m.campo) || ': a mudança de '
      || to_char(v_m.criado_em at time zone 'America/Belem', 'DD/MM/YYYY')
      || ' foi desfeita, e o dado voltou ao que era (' || v_m.antes || ').',
    '/meu-perfil/privacidade', 'mudanca-desfeita:' || v_m.id);
end;
$$;


-- ---------------------------------------------------------------------
-- 10. O ministro: o histórico dos meus dados (Meu perfil › Privacidade, "Quem mexeu nos meus dados")
-- ---------------------------------------------------------------------
-- Os últimos 90 dias: a mudança da igreja (quem, como e o antes e o depois), a correção conferida (com que documento)
-- e o resto da auditoria, inclusive o que o próprio ministro fez (rodada 36, pergunta 6). Sem a observação, o motivo
-- nem o valor dos dados protegidos. A auditoria das tabelas que a mudança da igreja, o Desfazer ou a resposta da
-- correção mexeram cai no mesmo instante (a mesma transação) e não se repete.
create function interno.historico_dos_meus_dados()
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
                           'pedidos_correcao', 'pedidos_associacao', 'perfis_acesso')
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
-- 11. A credencial e a conferência pelo QR mostram o título suspenso (o motivo, não)
-- ---------------------------------------------------------------------
-- Cascas sobre as funções de hoje (que outra frente também muda): elas autorizam; aqui só se acrescenta o campo.
create function interno.dados_credenciais_com_suspensao(p_pessoas uuid[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dados jsonb := interno.dados_credenciais(p_pessoas);
begin
  return jsonb_set(v_dados, '{credenciais}', coalesce((
    select jsonb_agg(c || jsonb_build_object('titulo_suspenso', interno.titulo_suspenso((c ->> 'pessoa_id')::uuid)) order by n)
    from jsonb_array_elements(coalesce(v_dados -> 'credenciais', '[]'::jsonb)) with ordinality as t(c, n)
  ), '[]'::jsonb));
end;
$$;

create function interno.validar_credencial_com_suspensao(p_codigo text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_dados jsonb := interno.validar_credencial(p_codigo);
begin
  if v_dados ->> 'situacao' in ('valida', 'vencida') then
    v_dados := v_dados || jsonb_build_object('titulo_suspenso', interno.titulo_suspenso(
      (select c.pessoa_id from public.credenciais c where c.codigo = p_codigo and c.arquivado_em is null)));
  end if;
  return v_dados;
end;
$$;

create or replace function public.dados_credenciais(p_pessoas uuid[])
returns jsonb language sql security invoker set search_path = '' as $$
  select interno.dados_credenciais_com_suspensao(p_pessoas) || jsonb_build_object('modelo', interno.modelo_credencial_em_uso());
$$;

create or replace function public.validar_credencial(p_codigo text)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select interno.validar_credencial_com_suspensao(p_codigo);
$$;


-- ---------------------------------------------------------------------
-- 12. Funções pela API
-- ---------------------------------------------------------------------
create function public.igreja_mudar_titulo(p_pessoa_id uuid, p_titulo_id uuid, p_desde date, p_observacao text)
returns uuid language sql security invoker set search_path = '' as $$
  select interno.igreja_mudar_titulo(p_pessoa_id, p_titulo_id, p_desde, p_observacao);
$$;
create function public.igreja_suspender_titulo(p_pessoa_id uuid, p_motivo text)
returns uuid language sql security invoker set search_path = '' as $$
  select interno.igreja_suspender_titulo(p_pessoa_id, p_motivo);
$$;
create function public.igreja_devolver_titulo(p_pessoa_id uuid, p_observacao text)
returns uuid language sql security invoker set search_path = '' as $$
  select interno.igreja_devolver_titulo(p_pessoa_id, p_observacao);
$$;
create function public.igreja_mudar_consagracao(p_pessoa_id uuid, p_desde date)
returns uuid language sql security invoker set search_path = '' as $$
  select interno.igreja_mudar_consagracao(p_pessoa_id, p_desde);
$$;
create function public.igreja_mudar_funcao(p_pessoa_id uuid, p_funcao text, p_filial_id uuid)
returns uuid language sql security invoker set search_path = '' as $$
  select interno.igreja_mudar_funcao(p_pessoa_id, p_funcao, p_filial_id);
$$;
create function public.igreja_desvincular(p_pessoa_id uuid, p_data date, p_observacao text)
returns uuid language sql security invoker set search_path = '' as $$
  select interno.igreja_desvincular(p_pessoa_id, p_data, p_observacao);
$$;
create function public.ministros_da_igreja_para_editar(p_igreja_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select interno.ministros_da_igreja_para_editar(p_igreja_id);
$$;
create function public.pontos_da_igreja_para_editar(p_igreja_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select interno.pontos_da_igreja_para_editar(p_igreja_id);
$$;
create function public.minhas_igrejas_para_editar()
returns table (igreja_id uuid, nome text, papel text) language sql stable security invoker set search_path = '' as $$
  select * from interno.minhas_igrejas_para_editar();
$$;
create function public.quem_edita_a_igreja(p_igreja_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select interno.quem_edita_a_igreja(p_igreja_id);
$$;
create function public.dar_acesso_editor(p_igreja_id uuid, p_diretoria_id uuid, p_confirmou_estatuto boolean)
returns uuid language sql security invoker set search_path = '' as $$
  select interno.dar_acesso_editor(p_igreja_id, p_diretoria_id, p_confirmou_estatuto);
$$;
create function public.retirar_acesso_editor(p_id uuid)
returns void language sql security invoker set search_path = '' as $$
  select interno.retirar_acesso_editor(p_id);
$$;
create function public.mudancas_das_igrejas(p_busca text)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select interno.mudancas_das_igrejas(p_busca);
$$;
create function public.desfazer_mudanca_igreja(p_id uuid, p_motivo text)
returns void language sql security invoker set search_path = '' as $$
  select interno.desfazer_mudanca_igreja(p_id, p_motivo);
$$;
create function public.historico_dos_meus_dados()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select interno.historico_dos_meus_dados();
$$;


-- ---------------------------------------------------------------------
-- Permissões
-- ---------------------------------------------------------------------
revoke all on public.igreja_editores from anon, authenticated;
revoke all on public.mudancas_igreja from anon, authenticated;

revoke all on function interno.titulo_suspenso(uuid) from public;
revoke all on function interno.recusar_mandato_titulo_suspenso() from public;
revoke all on function interno.diretoria_que_vale(uuid) from public;
revoke all on function interno.tem_vinculo_atual(uuid, uuid) from public;
revoke all on function interno.igrejas_que_edito() from public;
revoke all on function interno.minhas_igrejas_para_editar() from public;
revoke all on function interno.editor_do_ministro(uuid) from public;
revoke all on function interno.grupo_da_mudanca(text) from public;
revoke all on function interno.nome_da_mudanca(text) from public;
revoke all on function interno.quem_mudou(uuid, uuid, text) from public;
revoke all on function interno.registrar_mudanca_igreja(uuid, uuid, text, text, text, text, uuid, uuid, jsonb, jsonb, text) from public;
revoke all on function interno.texto_da_igreja(text, integer, boolean, text) from public;
revoke all on function interno.conferir_data_da_igreja(date, text) from public;
revoke all on function interno.igreja_mudar_titulo(uuid, uuid, date, text) from public;
revoke all on function interno.igreja_suspender_titulo(uuid, text) from public;
revoke all on function interno.igreja_devolver_titulo(uuid, text) from public;
revoke all on function interno.igreja_mudar_consagracao(uuid, date) from public;
revoke all on function interno.igreja_mudar_funcao(uuid, text, uuid) from public;
revoke all on function interno.igreja_desvincular(uuid, date, text) from public;
revoke all on function interno.ministros_da_igreja_para_editar(uuid) from public;
revoke all on function interno.pontos_da_igreja_para_editar(uuid) from public;
revoke all on function interno.quem_edita_a_igreja(uuid) from public;
revoke all on function interno.dar_acesso_editor(uuid, uuid, boolean) from public;
revoke all on function interno.retirar_acesso_editor(uuid) from public;
revoke all on function interno.mudancas_das_igrejas(text) from public;
revoke all on function interno.desfazer_mudanca_igreja(uuid, text) from public;
revoke all on function interno.historico_dos_meus_dados() from public;
revoke all on function interno.dados_credenciais_com_suspensao(uuid[]) from public;
revoke all on function interno.validar_credencial_com_suspensao(text) from public;

-- as funções públicas rodam como quem está logado
grant execute on function interno.igreja_mudar_titulo(uuid, uuid, date, text) to authenticated;
grant execute on function interno.igreja_suspender_titulo(uuid, text) to authenticated;
grant execute on function interno.igreja_devolver_titulo(uuid, text) to authenticated;
grant execute on function interno.igreja_mudar_consagracao(uuid, date) to authenticated;
grant execute on function interno.igreja_mudar_funcao(uuid, text, uuid) to authenticated;
grant execute on function interno.igreja_desvincular(uuid, date, text) to authenticated;
grant execute on function interno.ministros_da_igreja_para_editar(uuid) to authenticated;
grant execute on function interno.pontos_da_igreja_para_editar(uuid) to authenticated;
grant execute on function interno.minhas_igrejas_para_editar() to authenticated;
grant execute on function interno.quem_edita_a_igreja(uuid) to authenticated;
grant execute on function interno.dar_acesso_editor(uuid, uuid, boolean) to authenticated;
grant execute on function interno.retirar_acesso_editor(uuid) to authenticated;
grant execute on function interno.mudancas_das_igrejas(text) to authenticated;
grant execute on function interno.desfazer_mudanca_igreja(uuid, text) to authenticated;
grant execute on function interno.historico_dos_meus_dados() to authenticated;
grant execute on function interno.dados_credenciais_com_suspensao(uuid[]) to authenticated;
grant execute on function interno.validar_credencial_com_suspensao(text) to anon, authenticated;

revoke all on function public.igreja_mudar_titulo(uuid, uuid, date, text) from public, anon;
revoke all on function public.igreja_suspender_titulo(uuid, text) from public, anon;
revoke all on function public.igreja_devolver_titulo(uuid, text) from public, anon;
revoke all on function public.igreja_mudar_consagracao(uuid, date) from public, anon;
revoke all on function public.igreja_mudar_funcao(uuid, text, uuid) from public, anon;
revoke all on function public.igreja_desvincular(uuid, date, text) from public, anon;
revoke all on function public.ministros_da_igreja_para_editar(uuid) from public, anon;
revoke all on function public.pontos_da_igreja_para_editar(uuid) from public, anon;
revoke all on function public.minhas_igrejas_para_editar() from public, anon;
revoke all on function public.quem_edita_a_igreja(uuid) from public, anon;
revoke all on function public.dar_acesso_editor(uuid, uuid, boolean) from public, anon;
revoke all on function public.retirar_acesso_editor(uuid) from public, anon;
revoke all on function public.mudancas_das_igrejas(text) from public, anon;
revoke all on function public.desfazer_mudanca_igreja(uuid, text) from public, anon;
revoke all on function public.historico_dos_meus_dados() from public, anon;
grant execute on function public.igreja_mudar_titulo(uuid, uuid, date, text) to authenticated;
grant execute on function public.igreja_suspender_titulo(uuid, text) to authenticated;
grant execute on function public.igreja_devolver_titulo(uuid, text) to authenticated;
grant execute on function public.igreja_mudar_consagracao(uuid, date) to authenticated;
grant execute on function public.igreja_mudar_funcao(uuid, text, uuid) to authenticated;
grant execute on function public.igreja_desvincular(uuid, date, text) to authenticated;
grant execute on function public.ministros_da_igreja_para_editar(uuid) to authenticated;
grant execute on function public.pontos_da_igreja_para_editar(uuid) to authenticated;
grant execute on function public.minhas_igrejas_para_editar() to authenticated;
grant execute on function public.quem_edita_a_igreja(uuid) to authenticated;
grant execute on function public.dar_acesso_editor(uuid, uuid, boolean) to authenticated;
grant execute on function public.retirar_acesso_editor(uuid) to authenticated;
grant execute on function public.mudancas_das_igrejas(text) to authenticated;
grant execute on function public.desfazer_mudanca_igreja(uuid, text) to authenticated;
grant execute on function public.historico_dos_meus_dados() to authenticated;
