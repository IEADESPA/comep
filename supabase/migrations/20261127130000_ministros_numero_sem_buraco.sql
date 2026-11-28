-- =====================================================================
-- Lançamento de 03/12/2026 — a revisão do portão dos ministros (27/11/2026): o número sem buraco e o aviso de
-- repetido na aprovação da reunião
--
-- 1. O número de registro sem buraco (I3 e M5). A identidade do banco gastava um número a cada tentativa que falhava
--    depois de tirá-lo (a pessoa que já tinha número, a marca de pastor presidente velha, o cadastro recusado depois
--    da data). Agora o número vem de um contador numa linha só (interno.numeracao_associados), atualizado na mesma
--    transação do associado: se qualquer coisa falha, o contador volta junto, e o número seguinte é o que faltava.
--    Duas aprovações ao mesmo tempo esperam uma pela outra na linha do contador (são poucas, de duas pessoas).
--    Como na identidade de antes, o número é do banco: não se escolhe ao criar e não muda depois.
--    O contador começa do maior número que já existe (na produção, vazia, do 0: o primeiro associado leva o nº 1).
-- 2. A aprovação na carga inicial confere ANTES de escrever (para a mensagem certa na tela):
--    - a pessoa que já tem número no COMEP;
--    - a marca de pastor presidente também no pedido que já esperava a AGO (a igreja pode ter ganhado presidente, ou
--      ficado sem registro, depois que o pedido foi para a AGO). A mensagem diz a saída: "Tirar a marca de pastor
--      presidente". O resto da função é igual a 20261126130500_carga_inicial.sql.
-- 3. O aviso de repetido na aprovação da reunião (I2; decisão do presidente de 25/11/2026: avisar e pedir
--    confirmação, sem travar): parecidos_do_pedido devolve quem já está no cadastro com o mesmo nome, e-mail ou
--    telefone do candidato (a mesma procura do "Cadastrar ministro"), fora o próprio candidato. Só a secretaria e a
--    presidência.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. O número de registro sem buraco
-- ---------------------------------------------------------------------
create table interno.numeracao_associados (
  id            boolean primary key default true check (id),
  ultimo        integer not null check (ultimo >= 0),
  criado_por    uuid default auth.uid(),
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
comment on table interno.numeracao_associados is
  'Uma linha: o último nº de registro dado. Atualizada na mesma transação do associado (a falha não gasta número). Fora da API.';
select interno.aplicar_padroes('interno.numeracao_associados');
alter table interno.numeracao_associados enable row level security;
revoke all on interno.numeracao_associados from public, anon, authenticated;
insert into interno.numeracao_associados (id, ultimo)
select true, coalesce(max(a.numero_registro), 0) from public.associados a;

-- a identidade sai; a coluna continua obrigatória e única (associados_numero_registro_key)
alter table public.associados alter column numero_registro drop identity;
comment on column public.associados.numero_registro is
  'Nº de registro do associado (carteirinha). Dado pelo banco, na ordem, sem buraco (interno.numeracao_associados).';

create function interno.numero_registro_do_banco()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_numero integer;
begin
  if tg_op = 'INSERT' then
    if new.numero_registro is not null then
      raise exception 'O número de registro é dado pelo banco, na ordem.' using errcode = 'P0001';
    end if;
    update interno.numeracao_associados set ultimo = ultimo + 1 where id returning ultimo into v_numero;
    new.numero_registro := v_numero;
  elsif new.numero_registro is distinct from old.numero_registro then
    raise exception 'O número de registro não muda.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
comment on function interno.numero_registro_do_banco() is
  'Dá o próximo nº de registro ao associado novo (sem buraco: o contador volta com a falha) e não deixa o número mudar.';

-- O nome faz o gatilho rodar depois de carga_inicial_no_cadastro e proteger_associado: o número é tirado por último,
-- depois das conferências (e, se algo falhar depois, o contador volta junto).
create trigger tirar_numero_registro
  before insert or update of numero_registro on public.associados
  for each row execute function interno.numero_registro_do_banco();


-- ---------------------------------------------------------------------
-- 2. A aprovação na carga inicial: tudo o que trava, conferido antes de escrever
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

  -- a igreja: a escolhida agora, ou a do pedido; a que ainda está em análise trava antes de escrever
  v_igreja := coalesce(p_igreja_id, v_pedido.igreja_id);
  if v_igreja is null then
    raise exception 'Escolha a igreja cadastrada do candidato antes de aprovar (cadastre a igreja, se preciso).' using errcode = 'P0001';
  end if;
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

  -- os itens que ainda não foram conferidos: quem aprova confere de uma vez
  insert into public.pedidos_associacao_itens (pedido_id, item, situacao, conferido_por, conferido_em)
  select p_pedido_id, i.item, 'aprovado', v_eu, now()
  from unnest(interno.itens_do_pedido()) as i (item)
  on conflict (pedido_id, item) do update
  set situacao = 'aprovado', motivo = null, conferido_por = excluded.conferido_por, conferido_em = excluded.conferido_em
  where public.pedidos_associacao_itens.situacao = 'analise';

  -- o aceite do diretor na ficha (Art. 7º), pela mesma passagem de "Mandar para a AGO" (os mesmos gatilhos conferem)
  if v_pedido.situacao in ('enviado', 'pendencia') then
    update public.pedidos_associacao set igreja_id = v_igreja, situacao = 'aguardando_assembleia' where id = p_pedido_id;
  elsif v_igreja is distinct from v_pedido.igreja_id then
    update public.pedidos_associacao set igreja_id = v_igreja where id = p_pedido_id;
  end if;
  select * into v_pedido from public.pedidos_associacao where id = p_pedido_id;

  -- o associado anterior ao sistema (Art. 7º, a), admitido hoje, com o número na ordem (o contador do item 1)
  insert into public.associados (pessoa_id, forma_admissao, admitido_em)
  values (v_pedido.pessoa_id, 'cadastro_inicial', current_date)
  returning id, numero_registro into v_associado, v_numero;

  insert into public.titulos_pessoa (pessoa_id, titulo_id, desde)
  values (v_pedido.pessoa_id, v_pedido.titulo_id, v_pedido.titulo_desde);

  insert into public.vinculos_igreja (pessoa_id, igreja_id, funcao, pastor_presidente)
  values (v_pedido.pessoa_id, v_pedido.igreja_id, nullif(trim(v_pedido.funcao), ''), v_pedido.pastor_presidente);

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
-- 3. O aviso de repetido na aprovação da reunião
-- ---------------------------------------------------------------------
create function interno.parecidos_do_pedido(p_pedido_id uuid)
returns table (pessoa_id uuid, nome text, numero_registro integer, situacao text, mesmo text[])
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_pessoa public.pessoas;
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência procuram no cadastro.' using errcode = '42501';
  end if;
  select p.* into v_pessoa
  from public.pedidos_associacao d
  join public.pessoas p on p.id = d.pessoa_id
  where d.id = p_pedido_id and d.arquivado_em is null;
  if not found then
    raise exception 'Pedido não encontrado.' using errcode = 'P0001';
  end if;

  return query
  select x.pessoa_id, x.nome, x.numero_registro, x.situacao, x.mesmo
  from interno.parecidos_no_cadastro(v_pessoa.nome, v_pessoa.email, v_pessoa.telefone) x
  where x.pessoa_id <> v_pessoa.id;
end;
$$;
comment on function interno.parecidos_do_pedido(uuid) is
  'O aviso de repetido na aprovação do pedido: quem já está no cadastro com o mesmo nome, e-mail ou telefone do candidato, fora ele. Só a secretaria e a presidência.';

create function public.parecidos_do_pedido(p_pedido_id uuid)
returns table (pessoa_id uuid, nome text, numero_registro integer, situacao text, mesmo text[])
language sql
stable
security invoker
set search_path = ''
as $$
  select * from interno.parecidos_do_pedido(p_pedido_id);
$$;


-- ---------------------------------------------------------------------
-- 4. Quem executa
-- ---------------------------------------------------------------------
revoke all on function interno.numero_registro_do_banco() from public;
revoke all on function interno.parecidos_do_pedido(uuid) from public;
grant execute on function interno.parecidos_do_pedido(uuid) to authenticated;
revoke all on function public.parecidos_do_pedido(uuid) from public, anon;
grant execute on function public.parecidos_do_pedido(uuid) to authenticated;
