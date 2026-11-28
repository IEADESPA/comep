-- =====================================================================
-- Lançamento de 03/12/2026 — a carga inicial dos associados (decisão do presidente de 26/11/2026)
--
-- O COMEP recomeça do zero, sem lista prévia: na reunião de 03/12, os ministros se cadastram ao vivo pelo "Quero me
-- associar". Quem se cadastra até a data da configuração (padrão 10/12/2026) entra como associado anterior ao
-- sistema (Art. 7º, a), sem a aprovação da assembleia. Depois dela, vale o fluxo normal: o pedido e a AGO.
--
-- 1. A configuração: a data de fim da carga inicial. Quem é do COMEP lê; só a presidência muda (com auditoria).
-- 2. Depois da data, o associado "anterior ao sistema" não nasce mais: nem pelo "Cadastrar ministro"
--    (cadastrar_associado), nem pela aprovação direta, nem pela tabela. O dono do banco (manutenção) não passa por aqui.
-- 3. A aprovação na carga inicial, num passo só (para a reunião: 2 pessoas, de 30 a 60 pedidos):
--    - os itens que ainda não foram conferidos ficam aprovados por quem aprova (o item recusado trava: é para
--      devolver ao candidato);
--    - o aceite do diretor na ficha (Art. 7º), pela mesma passagem de "Mandar para a AGO": valem os mesmos gatilhos
--      (a igreja cadastrada, os dados, os itens e a marca de pastor presidente, S6-03);
--    - o associado nasce como anterior ao sistema (cadastro_inicial), admitido hoje, com o número na ordem; tudo o que
--      pode travar é conferido ANTES, para a falha não gastar número;
--    - o pedido fecha como aprovado, sem a data da assembleia.
-- 4. As regras do pedido (regras_pedido): o pedido aprovado sem a data da assembleia só vale com o associado da
--    carga inicial. O resto da função é igual a 20261112140648_seguranca_revisao.sql.
--
-- A numeração continua a do banco (identidade): começa do 1 na produção, que está vazia. Nenhuma lista antiga.
-- "Registrar aprovação" (aprovar_pedido, com a data livre) não muda.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. A configuração
-- ---------------------------------------------------------------------
create table public.config_carga_inicial (
  id            boolean primary key default true check (id),
  termina_em    date not null default date '2026-12-10',
  criado_por    uuid default auth.uid(),
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
comment on table public.config_carga_inicial is
  'A carga inicial (26/11/2026): até termina_em (inclusive, no fuso de Parauapebas), quem se cadastra entra como associado anterior ao sistema, sem a AGO. Só a presidência muda.';
select interno.aplicar_padroes('public.config_carga_inicial');
insert into public.config_carga_inicial (id) values (true);

revoke all on public.config_carga_inicial from anon, authenticated;
grant select on public.config_carga_inicial to authenticated;
grant update (termina_em) on public.config_carga_inicial to authenticated;
alter table public.config_carga_inicial enable row level security;
create policy "carga inicial: quem é do COMEP lê"
  on public.config_carga_inicial for select to authenticated using ((select interno.sou_do_comep()));
create policy "carga inicial: a presidência muda a data"
  on public.config_carga_inicial for update to authenticated
  using ((select interno.tenho_perfil('presidencia'))) with check ((select interno.tenho_perfil('presidencia')));

create function interno.carga_inicial_termina_em()
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select termina_em from public.config_carga_inicial where id;
$$;

-- O dia do fim ainda vale (o banco está no fuso America/Belem: current_date é o dia de Parauapebas)
create function interno.carga_inicial_aberta()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select current_date <= coalesce(interno.carga_inicial_termina_em(), date '2026-12-10');
$$;

create function interno.mensagem_carga_fechada()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select 'A carga inicial terminou em ' || to_char(interno.carga_inicial_termina_em(), 'DD/MM/YYYY')
    || ': o ministro novo faz o pedido de associação, e a Assembleia Ordinária aprova.';
$$;


-- ---------------------------------------------------------------------
-- 2. Depois da data, o associado anterior ao sistema não nasce mais
-- ---------------------------------------------------------------------
create function interno.carga_inicial_no_cadastro()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.forma_admissao = 'cadastro_inicial' and (select auth.uid()) is not null and not interno.carga_inicial_aberta() then
    raise exception '%', interno.mensagem_carga_fechada() using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger carga_inicial_no_cadastro
  before insert or update of forma_admissao on public.associados
  for each row execute function interno.carga_inicial_no_cadastro();


-- ---------------------------------------------------------------------
-- 3. As regras do pedido: o aprovado sem a data da assembleia, só pela carga inicial
-- ---------------------------------------------------------------------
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
    new.situacao := 'enviado';
    new.enviado_em := now();
    new.declaracoes_em := now();
    new.mensagem_pendencia := null;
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
    elsif new.situacao = 'desistiu' and new.pessoa_id = v_eu then
      new.decisao_por := v_eu;
      new.decisao_em := now();
    elsif new.situacao = 'pendencia' and old.situacao = 'enviado' and v_diretoria then
      if coalesce(trim(new.mensagem_pendencia), '') = '' then
        raise exception 'Escreva o que o candidato precisa corrigir.' using errcode = 'P0001';
      end if;
    elsif new.situacao = 'aguardando_assembleia' and old.situacao in ('enviado', 'pendencia') and v_diretoria then
      if new.igreja_id is null then
        raise exception 'Escolha a igreja cadastrada do candidato antes de encaminhar (cadastre a igreja, se preciso).'
          using errcode = 'P0001';
      end if;
      perform interno.exigir_dados_pedido(new);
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


-- ---------------------------------------------------------------------
-- 4. A aprovação na carga inicial, num passo só
-- ---------------------------------------------------------------------
create function interno.aprovar_na_carga_inicial(p_pedido_id uuid, p_igreja_id uuid)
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
  if exists (
    select 1 from public.pedidos_associacao_itens i
    where i.pedido_id = p_pedido_id and i.situacao = 'recusado' and i.arquivado_em is null
  ) then
    raise exception 'Há item recusado no pedido: aprove o item, se ele estiver certo, ou devolva o pedido ao candidato.'
      using errcode = 'P0001';
  end if;

  -- a igreja: a escolhida agora, ou a do pedido; a que ainda está em análise trava antes de gastar o número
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

  -- o associado anterior ao sistema (Art. 7º, a), admitido hoje, com o número na ordem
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
comment on function interno.aprovar_na_carga_inicial(uuid, uuid) is
  'A carga inicial (26/11/2026): confere os itens, dá o aceite do diretor e aprova o pedido como associado anterior ao sistema, sem a AGO, até a data da configuração. Devolve o número de registro.';

create function public.aprovar_na_carga_inicial(p_pedido_id uuid, p_igreja_id uuid)
returns integer
language sql
security invoker
set search_path = ''
as $$
  select interno.aprovar_na_carga_inicial(p_pedido_id, p_igreja_id);
$$;


-- ---------------------------------------------------------------------
-- 5. Quem executa
-- ---------------------------------------------------------------------
revoke all on function interno.carga_inicial_termina_em() from public;
revoke all on function interno.carga_inicial_aberta() from public;
revoke all on function interno.mensagem_carga_fechada() from public;
revoke all on function interno.carga_inicial_no_cadastro() from public;
revoke all on function interno.aprovar_na_carga_inicial(uuid, uuid) from public;
grant execute on function interno.aprovar_na_carga_inicial(uuid, uuid) to authenticated;
revoke all on function public.aprovar_na_carga_inicial(uuid, uuid) from public, anon;
grant execute on function public.aprovar_na_carga_inicial(uuid, uuid) to authenticated;
