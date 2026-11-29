-- =====================================================================
-- Lançamento de 03/12/2026 — a fila ao vivo dos pedidos de associação (rodada 38, `inscricoes-ao-vivo`, aprovada em
-- 27/11/2026)
--
-- Na reunião, duas pessoas conferem ao mesmo tempo (a secretária do Conselho e o presidente).
-- 1. Quem está conferindo o pedido (conferindo_por, conferindo_desde), por 10 minutos:
--    - "Pegar o próximo" (pegar_proximo_pedido) abre o pedido mais antigo que ninguém está conferindo; nunca o próprio;
--    - abrir um pedido (pegar_pedido) o põe na mão de quem abriu; se já está com outro, a recusa diz com quem;
--    - quem pega um pedido solta o que tinha na mão (um por vez); "largar" solta na hora; sem decisão, em 10 minutos
--      o pedido volta para a fila;
--    - com o pedido na mão de outro, ninguém mais decide nem confere item; a decisão (a situação que muda) tira o
--      pedido da mão de quem conferia.
-- 2. O próximo número de registro, mostrado antes de aprovar ("com o próximo número: nº 0016"). A aprovação confirma.
-- 3. As notas da secretaria sobre o ministro: o recado (o ministro vê, no Meu pedido e na ficha) e a anotação interna
--    (só a secretaria e a presidência). Só se acrescentam: a mais nova vale; nada se muda nem se apaga.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. Quem está conferindo o pedido
-- ---------------------------------------------------------------------
alter table public.pedidos_associacao
  add column conferindo_por   uuid references public.pessoas (id),
  add column conferindo_desde timestamptz,
  add constraint pedidos_associacao_conferindo check ((conferindo_por is null) = (conferindo_desde is null));
comment on column public.pedidos_associacao.conferindo_por is
  'Quem da secretaria ou da presidência está conferindo o pedido agora (a fila da reunião, 27/11/2026). Vale por 10 minutos.';
create index pedidos_associacao_conferindo_por on public.pedidos_associacao (conferindo_por);
create index pedidos_associacao_fila on public.pedidos_associacao (enviado_em) where situacao = 'enviado' and arquivado_em is null;

-- Quem está com o pedido agora (vazio quando ninguém, ou quando passaram os 10 minutos)
create function interno.quem_confere(p_por uuid, p_desde timestamptz)
returns uuid
language sql
stable
set search_path = ''
as $$
  select case when p_por is not null and p_desde > now() - interval '10 minutes' then p_por end;
$$;

create function interno.mensagem_com_outro(p_pessoa uuid, p_desde timestamptz)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select 'Este pedido está com ' || coalesce((select p.nome from public.pessoas p where p.id = p_pessoa), 'outra pessoa')
    || ' desde ' || to_char(p_desde at time zone 'America/Belem', 'HH24"h"MI')
    || '. Se ninguém decidir, ele volta para a fila em 10 minutos.';
$$;

create function interno.pegar_pedido(p_pedido_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu     uuid := (select interno.minha_pessoa_id());
  v_pedido public.pedidos_associacao;
  v_outro  uuid;
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência conferem o pedido de associação.' using errcode = '42501';
  end if;
  select * into v_pedido from public.pedidos_associacao where id = p_pedido_id and arquivado_em is null for update;
  if not found then
    raise exception 'Pedido não encontrado.' using errcode = 'P0001';
  end if;
  if v_pedido.pessoa_id = v_eu then
    raise exception 'Ninguém confere o próprio pedido: outra pessoa da secretaria ou da presidência precisa fazer isso.'
      using errcode = '42501';
  end if;
  if v_pedido.situacao not in ('enviado', 'pendencia') then
    return;
  end if;
  v_outro := interno.quem_confere(v_pedido.conferindo_por, v_pedido.conferindo_desde);
  if v_outro is not null and v_outro <> v_eu then
    raise exception '%', interno.mensagem_com_outro(v_outro, v_pedido.conferindo_desde) using errcode = 'P0001';
  end if;
  -- um por vez: o que estava na mão volta para a fila
  update public.pedidos_associacao
  set conferindo_por = null, conferindo_desde = null
  where conferindo_por = v_eu and id <> p_pedido_id;
  update public.pedidos_associacao
  set conferindo_por = v_eu, conferindo_desde = now()
  where id = p_pedido_id;
end;
$$;

create function interno.pegar_proximo_pedido()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := (select interno.minha_pessoa_id());
  v_id uuid;
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência conferem o pedido de associação.' using errcode = '42501';
  end if;
  select p.id into v_id
  from public.pedidos_associacao p
  where p.situacao = 'enviado'
    and p.arquivado_em is null
    and p.pessoa_id is distinct from v_eu
    and coalesce(interno.quem_confere(p.conferindo_por, p.conferindo_desde), v_eu) = v_eu
  order by p.enviado_em, p.criado_em
  limit 1
  for update skip locked;
  if v_id is null then
    return null;
  end if;
  perform interno.pegar_pedido(v_id);
  return v_id;
end;
$$;

create function interno.largar_pedido(p_pedido_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência conferem o pedido de associação.' using errcode = '42501';
  end if;
  update public.pedidos_associacao
  set conferindo_por = null, conferindo_desde = null
  where id = p_pedido_id and conferindo_por = (select interno.minha_pessoa_id());
end;
$$;

-- A decisão: só quem está com o pedido (ou ninguém); decidido, ele sai da mão de quem conferia
create function interno.fila_do_pedido()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_outro uuid;
begin
  if new.situacao is distinct from old.situacao then
    v_outro := interno.quem_confere(old.conferindo_por, old.conferindo_desde);
    if v_outro is not null
       and v_outro is distinct from (select interno.minha_pessoa_id())
       and (select interno.tenho_perfil('secretaria', 'presidencia')) then
      raise exception '%', interno.mensagem_com_outro(v_outro, old.conferindo_desde) using errcode = 'P0001';
    end if;
    new.conferindo_por := null;
    new.conferindo_desde := null;
  end if;
  return new;
end;
$$;
create trigger fila_do_pedido
  before update on public.pedidos_associacao
  for each row execute function interno.fila_do_pedido();

-- A conferência de item: só quem está com o pedido (ou ninguém)
create function interno.fila_do_item()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_por   uuid;
  v_desde timestamptz;
  v_outro uuid;
begin
  select p.conferindo_por, p.conferindo_desde into v_por, v_desde from public.pedidos_associacao p where p.id = new.pedido_id;
  v_outro := interno.quem_confere(v_por, v_desde);
  if v_outro is not null and v_outro is distinct from (select interno.minha_pessoa_id()) then
    raise exception '%', interno.mensagem_com_outro(v_outro, v_desde) using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger fila_do_item
  before insert or update on public.pedidos_associacao_itens
  for each row execute function interno.fila_do_item();


-- ---------------------------------------------------------------------
-- 2. O próximo número de registro (mostrado antes de aprovar)
-- ---------------------------------------------------------------------
create function interno.proximo_numero_registro()
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência veem o próximo número.' using errcode = '42501';
  end if;
  return coalesce((select n.ultimo from interno.numeracao_associados n where n.id), 0) + 1;
end;
$$;


-- ---------------------------------------------------------------------
-- 3. As notas da secretaria: o recado ao ministro e a anotação interna
-- ---------------------------------------------------------------------
create table public.notas_da_secretaria (
  id            uuid primary key default gen_random_uuid(),
  pessoa_id     uuid not null references public.pessoas (id),
  pedido_id     uuid references public.pedidos_associacao (id),
  tipo          text not null check (tipo in ('recado', 'anotacao')),
  texto         text not null check (char_length(trim(texto)) between 1 and 1000),
  por           uuid references public.pessoas (id) default (interno.minha_pessoa_id()),
  arquivado_em  timestamptz,
  criado_por    uuid default auth.uid(),
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
comment on table public.notas_da_secretaria is
  'O recado ao ministro (ele vê, no Meu pedido e na ficha) e a anotação interna (só a secretaria e a presidência), 27/11/2026. A mais nova de cada tipo vale; nada se muda.';
create index notas_da_secretaria_pessoa on public.notas_da_secretaria (pessoa_id, tipo, criado_em desc);
create index notas_da_secretaria_pedido on public.notas_da_secretaria (pedido_id);
create index notas_da_secretaria_por on public.notas_da_secretaria (por);
select interno.aplicar_padroes('public.notas_da_secretaria');

revoke all on public.notas_da_secretaria from anon, authenticated;
grant select on public.notas_da_secretaria to authenticated;
grant insert (pessoa_id, pedido_id, tipo, texto) on public.notas_da_secretaria to authenticated;
alter table public.notas_da_secretaria enable row level security;
create policy "notas: a secretaria e a presidência leem; o ministro, o recado dele"
  on public.notas_da_secretaria for select to authenticated
  using (
    (select interno.tenho_perfil('secretaria', 'presidencia'))
    or (tipo = 'recado' and pessoa_id = (select interno.minha_pessoa_id()))
  );
create policy "notas: a secretaria e a presidência escrevem, nunca sobre si"
  on public.notas_da_secretaria for insert to authenticated
  with check (
    (select interno.tenho_perfil('secretaria', 'presidencia'))
    and pessoa_id is distinct from (select interno.minha_pessoa_id())
  );


-- ---------------------------------------------------------------------
-- 4. As funções que as telas chamam, e quem executa
-- ---------------------------------------------------------------------
create function public.pegar_pedido(p_pedido_id uuid)
returns void language sql security invoker set search_path = '' as $$ select interno.pegar_pedido(p_pedido_id); $$;
create function public.pegar_proximo_pedido()
returns uuid language sql security invoker set search_path = '' as $$ select interno.pegar_proximo_pedido(); $$;
create function public.largar_pedido(p_pedido_id uuid)
returns void language sql security invoker set search_path = '' as $$ select interno.largar_pedido(p_pedido_id); $$;
create function public.proximo_numero_registro()
returns integer language sql stable security invoker set search_path = '' as $$ select interno.proximo_numero_registro(); $$;

revoke all on function interno.quem_confere(uuid, timestamptz) from public;
revoke all on function interno.mensagem_com_outro(uuid, timestamptz) from public;
revoke all on function interno.fila_do_pedido() from public;
revoke all on function interno.fila_do_item() from public;
revoke all on function interno.pegar_pedido(uuid) from public;
revoke all on function interno.pegar_proximo_pedido() from public;
revoke all on function interno.largar_pedido(uuid) from public;
revoke all on function interno.proximo_numero_registro() from public;
grant execute on function interno.pegar_pedido(uuid) to authenticated;
grant execute on function interno.pegar_proximo_pedido() to authenticated;
grant execute on function interno.largar_pedido(uuid) to authenticated;
grant execute on function interno.proximo_numero_registro() to authenticated;
revoke all on function public.pegar_pedido(uuid) from public, anon;
revoke all on function public.pegar_proximo_pedido() from public, anon;
revoke all on function public.largar_pedido(uuid) from public, anon;
revoke all on function public.proximo_numero_registro() from public, anon;
grant execute on function public.pegar_pedido(uuid) to authenticated;
grant execute on function public.pegar_proximo_pedido() to authenticated;
grant execute on function public.largar_pedido(uuid) to authenticated;
grant execute on function public.proximo_numero_registro() to authenticated;
