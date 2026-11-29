-- =====================================================================
-- Lançamento de 03/12/2026 — o ministro "em regularização" (rodada 38, aprovada pelo presidente em 27/11/2026)
--
-- Substitui a regra de 18/11/2026 de que a aprovação do ministro exige a igreja cadastrada. Na reunião, as igrejas
-- ainda estão entrando no sistema: o ministro escolhe a igreja da lista ou escreve o nome dela, e é aprovado assim
-- mesmo. Fica "em regularização", com prazo até a próxima AGO (28/04/2027) para se ligar a uma igreja.
--
-- 1. O prazo: uma data nova na configuração da carga inicial (padrão 28/04/2027). Quem é do COMEP lê; só a
--    presidência muda. Passado o prazo, nada automático: a secretaria vê "prazo vencido" e decide.
-- 2. Os ministros a ligar: a igreja que o ministro escreveu, a função e a marca "Eu presido esta igreja", guardadas
--    até a secretaria ligar a igreja. A visão `vw_ministros_a_ligar` mostra a lista à secretaria e à presidência, e a
--    cada ministro só a própria pendência.
-- 3. A aprovação na carga inicial com a igreja só escrita: o associado nasce sem vínculo, e a igreja escrita vai para
--    a lista. A marca de presidente fica guardada (é conferida ao ligar). "Mandar para a AGO" continua exigindo a
--    igreja cadastrada: a regra nova é da carga inicial.
-- 4. Ligar o ministro a uma igreja (`ligar_ministro_a_igreja`, para a tela 9.23 da frente da Igreja): só a secretaria
--    e a presidência, nunca o próprio cadastro; a igreja já conferida; a marca de presidente confirmada pelas regras
--    de hoje. O ministro e quem preside a igreja recebem o aviso no sino. Qualquer vínculo novo da pessoa (também o
--    feito na ficha) tira a pendência.
-- 5. O pedido sem o documento do título e sem a foto:
--    - sem o documento, o pedido nasce "com pendência", com a mensagem do que falta; o candidato manda pelo Meu pedido e
--      reenvia. A aprovação (a da carga e a "Mandar para a AGO") espera o documento;
--    - sem a foto, a aprovação não espera: o item da foto não conta, e a foto fica como pendência no perfil (o ministro
--      manda pelo Meu perfil).
--
-- O resto de regras_pedido é igual a 20261126130500_carga_inicial.sql; o resto de aprovar_na_carga_inicial, igual a
-- 20261127130000_ministros_numero_sem_buraco.sql; o resto de regras_pedido_itens, igual a
-- 20261118150000_correcao_e_conferencia.sql; o resto de exigir_dados_pedido, igual a 20261112140648_seguranca_revisao.sql.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. O prazo para o ministro se ligar a uma igreja
-- ---------------------------------------------------------------------
alter table public.config_carga_inicial
  add column prazo_ligar_igreja date not null default date '2027-04-28';
comment on column public.config_carga_inicial.prazo_ligar_igreja is
  'O ministro aprovado com a igreja só escrita (27/11/2026) tem até esta data (padrão: a AGO de 28/04/2027) para se ligar a uma igreja. Passado o prazo, nada automático. Só a presidência muda.';
grant update (prazo_ligar_igreja) on public.config_carga_inicial to authenticated;

create function interno.prazo_ligar_igreja()
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select c.prazo_ligar_igreja from public.config_carga_inicial c where c.id), date '2027-04-28');
$$;


-- ---------------------------------------------------------------------
-- 2. Os ministros a ligar a uma igreja
-- ---------------------------------------------------------------------
create table public.ministros_a_ligar (
  id                uuid primary key default gen_random_uuid(),
  pessoa_id         uuid not null references public.pessoas (id),
  pedido_id         uuid references public.pedidos_associacao (id),
  igreja_informada  text not null check (char_length(trim(igreja_informada)) between 1 and 200),
  funcao            text check (char_length(funcao) <= 120),
  pastor_presidente boolean not null default false,
  -- a ligação
  igreja_id         uuid references public.igrejas (id),
  vinculo_id        uuid references public.vinculos_igreja (id),
  ligado_por        uuid references public.pessoas (id),
  ligado_em         timestamptz,
  arquivado_em      timestamptz,
  criado_por        uuid default auth.uid(),
  criado_em         timestamptz not null default now(),
  atualizado_em     timestamptz not null default now(),
  constraint ministros_a_ligar_ligacao check ((ligado_em is null) = (igreja_id is null) and (ligado_em is null) = (vinculo_id is null))
);
comment on table public.ministros_a_ligar is
  'O ministro aprovado na carga inicial com a igreja só escrita (27/11/2026): "em regularização" até a secretaria ligar uma igreja. Aberto = ligado_em vazio.';
create unique index ministros_a_ligar_aberto on public.ministros_a_ligar (pessoa_id) where ligado_em is null and arquivado_em is null;
create index ministros_a_ligar_pedido on public.ministros_a_ligar (pedido_id);
create index ministros_a_ligar_igreja on public.ministros_a_ligar (igreja_id);
create index ministros_a_ligar_vinculo on public.ministros_a_ligar (vinculo_id);
create index ministros_a_ligar_ligado_por on public.ministros_a_ligar (ligado_por);
select interno.aplicar_padroes('public.ministros_a_ligar');

revoke all on public.ministros_a_ligar from anon, authenticated;
grant select on public.ministros_a_ligar to authenticated;
alter table public.ministros_a_ligar enable row level security;
create policy "ministros a ligar: a secretaria e a presidência; o ministro, o próprio"
  on public.ministros_a_ligar for select to authenticated
  using (
    (select interno.tenho_perfil('secretaria', 'presidencia'))
    or pessoa_id = (select interno.minha_pessoa_id())
  );

create view public.vw_ministros_a_ligar
with (security_invoker = true)
as
select l.pessoa_id, p.nome, a.numero_registro, l.igreja_informada, l.pastor_presidente, l.funcao,
       l.criado_em as desde, interno.prazo_ligar_igreja() as prazo, current_date > interno.prazo_ligar_igreja() as prazo_vencido
from public.ministros_a_ligar l
join public.pessoas p on p.id = l.pessoa_id
left join public.associados a on a.pessoa_id = l.pessoa_id and a.arquivado_em is null
where l.ligado_em is null and l.arquivado_em is null;
comment on view public.vw_ministros_a_ligar is
  'Os ministros "em regularização" (27/11/2026): a igreja que escreveram, o prazo e se venceu. A secretaria e a presidência veem todos; o ministro, só o próprio.';
grant select on public.vw_ministros_a_ligar to authenticated;

-- Qualquer vínculo novo da pessoa (a ligação da secretaria ou a ficha) tira a pendência
create function interno.fechar_ministro_a_ligar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.fim is null and new.arquivado_em is null then
    update public.ministros_a_ligar
    set igreja_id = new.igreja_id, vinculo_id = new.id, ligado_por = (select interno.minha_pessoa_id()), ligado_em = now()
    where pessoa_id = new.pessoa_id and ligado_em is null and arquivado_em is null;
  end if;
  return null;
end;
$$;
create trigger fechar_ministro_a_ligar
  after insert on public.vinculos_igreja
  for each row execute function interno.fechar_ministro_a_ligar();


-- ---------------------------------------------------------------------
-- 3. O que o pedido exige: a foto e o documento do título podem vir depois
-- ---------------------------------------------------------------------
create or replace function interno.exigir_dados_pedido(p public.pedidos_associacao)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if p.titulo_id is null then
    raise exception 'Informe o título ministerial (Art. 7º).' using errcode = 'P0001';
  end if;
  if p.igreja_id is null and coalesce(trim(p.igreja_informada), '') = '' then
    raise exception 'Informe a sua igreja (Art. 7º, §1º).' using errcode = 'P0001';
  end if;
  -- a foto e o documento do título podem vir depois (27/11/2026): sem o documento, o pedido fica com pendência
  if not interno.caminho_seguro(p.foto_caminho, p.pessoa_id) or not interno.caminho_seguro(p.comprovante_caminho, p.pessoa_id) then
    raise exception 'Os arquivos do pedido precisam ser os enviados pelo próprio candidato.' using errcode = 'P0001';
  end if;
  if not (p.declara_principios_fe and p.declara_estatuto and p.consente_lgpd) then
    raise exception 'É preciso marcar as três declarações (princípios de fé, estatuto e LGPD).' using errcode = 'P0001';
  end if;
end;
$$;

create function interno.falta_documento_do_titulo()
returns text
language sql
immutable
set search_path = ''
as $$
  select 'Falta o documento do título: fotografe a credencial da denominação ou o certificado de consagração e mande por aqui.';
$$;

create or replace function interno.regras_pedido()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_diretoria boolean := (select interno.tenho_perfil('secretaria', 'presidencia'));
  v_eu        uuid := (select interno.minha_pessoa_id());
begin
  if tg_op = 'INSERT' then
    -- sem o documento do título, o pedido vai "com pendência", com o que falta (27/11/2026)
    new.situacao := case when new.comprovante_caminho is null then 'pendencia' else 'enviado' end;
    new.enviado_em := now();
    new.declaracoes_em := now();
    new.mensagem_pendencia := case when new.comprovante_caminho is null then interno.falta_documento_do_titulo() end;
    new.motivo_recusa := null;
    new.assembleia_data := null;
    new.assembleia_ata := null;
    new.associado_id := null;
    new.aceite_diretor_por := null;
    new.aceite_diretor_em := null;
    new.decisao_por := null;
    new.decisao_em := null;
    perform interno.exigir_dados_pedido(new);
    return new;
  end if;

  if new.pessoa_id is distinct from old.pessoa_id then
    raise exception 'O pedido não pode mudar de pessoa.' using errcode = 'P0001';
  end if;
  if old.situacao in ('aprovado', 'recusado', 'desistiu') then
    raise exception 'Este pedido já foi encerrado e não pode mais ser alterado.' using errcode = 'P0001';
  end if;

  if not v_diretoria then
    if new.mensagem_pendencia is distinct from old.mensagem_pendencia
       or new.motivo_recusa is distinct from old.motivo_recusa
       or new.assembleia_data is distinct from old.assembleia_data
       or new.assembleia_ata is distinct from old.assembleia_ata
       or new.associado_id is distinct from old.associado_id then
      raise exception 'Só a diretoria registra a análise do pedido.' using errcode = '42501';
    end if;
    if old.situacao = 'aguardando_assembleia' then
      raise exception 'O pedido já foi encaminhado à assembleia e não pode mais ser alterado.' using errcode = 'P0001';
    end if;
    if old.situacao = 'enviado' and new.situacao is distinct from 'desistiu' then
      raise exception 'O pedido está em análise e não pode ser alterado. Para corrigir algo, peça à secretaria que o devolva com pendência.'
        using errcode = 'P0001';
    end if;
  end if;

  if new.situacao is distinct from old.situacao then
    if new.situacao in ('pendencia', 'aguardando_assembleia', 'recusado', 'aprovado') and new.pessoa_id = v_eu then
      raise exception 'Ninguém decide o próprio pedido: outra pessoa da secretaria ou da presidência precisa fazer isso.'
        using errcode = '42501';
    end if;

    if new.situacao = 'enviado' and old.situacao = 'pendencia' and new.pessoa_id = v_eu then
      new.enviado_em := now();
      new.declaracoes_em := now();
      perform interno.exigir_dados_pedido(new);
      if new.comprovante_caminho is null then
        raise exception 'Mande a foto do documento do título (a credencial da denominação ou o certificado de consagração) para reenviar o pedido.'
          using errcode = 'P0001';
      end if;
    elsif new.situacao = 'desistiu' and new.pessoa_id = v_eu then
      new.decisao_por := v_eu;
      new.decisao_em := now();
    elsif new.situacao = 'pendencia' and old.situacao = 'enviado' and v_diretoria then
      if coalesce(trim(new.mensagem_pendencia), '') = '' then
        raise exception 'Escreva o que o candidato precisa corrigir.' using errcode = 'P0001';
      end if;
    elsif new.situacao = 'aguardando_assembleia' and old.situacao in ('enviado', 'pendencia') and v_diretoria then
      -- a igreja cadastrada; só a aprovação da carga inicial passa com a igreja escrita (27/11/2026)
      if new.igreja_id is null
         and coalesce(current_setting('comep.carga_igreja_escrita', true), '') is distinct from new.id::text then
        raise exception 'Escolha a igreja cadastrada do candidato antes de encaminhar (cadastre a igreja, se preciso).'
          using errcode = 'P0001';
      end if;
      perform interno.exigir_dados_pedido(new);
      if new.comprovante_caminho is null then
        raise exception 'Falta o documento do título: a aprovação espera o candidato mandar (ele manda pelo Meu pedido).'
          using errcode = 'P0001';
      end if;
      new.aceite_diretor_por := v_eu;
      new.aceite_diretor_em := now();
    elsif new.situacao = 'recusado' and v_diretoria then
      if coalesce(trim(new.motivo_recusa), '') = '' then
        raise exception 'Informe o motivo da recusa.' using errcode = 'P0001';
      end if;
      new.decisao_por := v_eu;
      new.decisao_em := now();
    elsif new.situacao = 'aprovado' and old.situacao = 'aguardando_assembleia' and v_diretoria then
      -- sem a data da assembleia, só com o associado anterior ao sistema da carga inicial (26/11/2026)
      if (new.assembleia_data is null and not exists (
            select 1 from public.associados a
            where a.id = new.associado_id and a.pessoa_id = new.pessoa_id and a.forma_admissao = 'cadastro_inicial'
          ))
         or new.assembleia_data > current_date then
        raise exception 'Informe a data da Assembleia Ordinária que aprovou (não pode ser data futura).' using errcode = 'P0001';
      end if;
      if new.associado_id is null or not exists (
        select 1 from public.associados a where a.id = new.associado_id and a.pessoa_id = new.pessoa_id
      ) then
        raise exception 'Use "Registrar aprovação" para aprovar o pedido.' using errcode = 'P0001';
      end if;
      new.decisao_por := v_eu;
      new.decisao_em := now();
    else
      raise exception 'Mudança de situação não permitida (de % para %).', old.situacao, new.situacao
        using errcode = 'P0001';
    end if;
  end if;

  return new;
end;
$$;

-- "Mandar para a AGO" com todos os itens aprovados; sem a foto, o item da foto não conta (ela vem pelo perfil)
create or replace function interno.regras_pedido_itens()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.situacao = 'aguardando_assembleia' and old.situacao is distinct from 'aguardando_assembleia' then
    if (select count(*) from public.pedidos_associacao_itens i
        where i.pedido_id = new.id and i.situacao = 'aprovado' and i.arquivado_em is null
          and (i.item <> 'foto' or new.foto_caminho is not null))
       < cardinality(interno.itens_do_pedido()) - (case when new.foto_caminho is null then 1 else 0 end) then
      raise exception 'Confira e aprove todos os itens do pedido antes de mandar para a AGO.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;


-- ---------------------------------------------------------------------
-- 4. A aprovação na carga inicial, também com a igreja só escrita
-- ---------------------------------------------------------------------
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
        raise exception 'Igreja sem registro não tem pastor presidente no COMEP. Use "Tirar a marca de pastor presidente", no item "Igreja e título", e aprove de novo.'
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
        raise exception 'A igreja já tem um pastor presidente no COMEP. Use "Tirar a marca de pastor presidente", no item "Igreja e título", e aprove de novo (se a presidência da igreja mudou, acerte na ficha do ministro depois).'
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


-- ---------------------------------------------------------------------
-- 5. Ligar o ministro a uma igreja
-- ---------------------------------------------------------------------
create function interno.ligar_ministro_a_igreja(p_pessoa_id uuid, p_igreja_id uuid, p_confirmar_presidente boolean)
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
      raise exception 'Igreja sem registro não tem pastor presidente no COMEP. Ligue sem a marca de pastor presidente.'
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
      raise exception 'A igreja já tem um pastor presidente no COMEP. Ligue sem a marca de pastor presidente (se a presidência da igreja mudou, acerte na ficha do ministro depois).'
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
    'A secretaria do COMEP ligou o seu cadastro à igreja ' || v_igreja.nome || '. A pendência da igreja saiu do seu perfil.',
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
comment on function interno.ligar_ministro_a_igreja(uuid, uuid, boolean) is
  'O ministro aprovado com a igreja só escrita (27/11/2026): a secretaria liga a igreja; a marca de presidente guardada é confirmada pelas regras de hoje. Avisa o ministro e quem preside a igreja.';

create function public.ligar_ministro_a_igreja(p_pessoa_id uuid, p_igreja_id uuid, p_confirmar_presidente boolean)
returns void
language sql
security invoker
set search_path = ''
as $$
  select interno.ligar_ministro_a_igreja(p_pessoa_id, p_igreja_id, p_confirmar_presidente);
$$;


-- ---------------------------------------------------------------------
-- 6. Quem executa
-- ---------------------------------------------------------------------
revoke all on function interno.prazo_ligar_igreja() from public;
grant execute on function interno.prazo_ligar_igreja() to authenticated;
revoke all on function interno.fechar_ministro_a_ligar() from public;
revoke all on function interno.falta_documento_do_titulo() from public;
grant execute on function interno.falta_documento_do_titulo() to authenticated;
revoke all on function interno.ligar_ministro_a_igreja(uuid, uuid, boolean) from public;
grant execute on function interno.ligar_ministro_a_igreja(uuid, uuid, boolean) to authenticated;
revoke all on function public.ligar_ministro_a_igreja(uuid, uuid, boolean) from public, anon;
grant execute on function public.ligar_ministro_a_igreja(uuid, uuid, boolean) to authenticated;
