-- =====================================================================
-- Ministros: a revisão do delta (27/11/2026, PORTAO-ministros-delta.md)
--
-- I-1. Quem ainda não tem perfil (o candidato com o pedido aberto) não lia a data do fim da carga inicial: a política
--      da configuração exige ser do COMEP. As telas dele tratavam a carga como fechada e mostravam o caminho da
--      assembleia, e não o da reunião (a secretaria confere, e ele vira associado anterior ao sistema). O site ("Como se
--      associar") também precisa da data, para a faixa "Até 10/12/2026". A data não é dado pessoal: a função pública
--      fim_da_carga_inicial() devolve só ela, a quem tem login e ao visitante. A configuração continua fechada.
--
-- M-2. O aviso de repetido cortava em 10 pelo nome ANTES de tirar o próprio candidato, e quem já tem número podia
--      ficar de fora (os 10 primeiros pelo nome eram cadastros soltos). Agora: quem já tem número vem na frente, o
--      candidato sai antes do corte, e a coluna `total` diz quantos batem ao todo (a tela mostra "e mais N"). O
--      resto da conta é igual a 20261126130400 (o nome sem acento, o e-mail, o telefone pelos 8 últimos números) e a
--      20261127130000 (o aviso do pedido, só a secretaria e a presidência; o pedido arquivado não conta).
--
-- As funções públicas mudam só no resultado (uma coluna a mais); os argumentos são os mesmos: o código de antes
-- continua funcionando com elas.
-- =====================================================================


-- ---------------------------------------------------------------------
-- I-1. A data do fim da carga inicial, para quem não é do COMEP
-- ---------------------------------------------------------------------
create function public.fim_da_carga_inicial()
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select interno.carga_inicial_termina_em();
$$;
comment on function public.fim_da_carga_inicial() is
  'A data do fim da carga inicial (só ela): o candidato sem perfil e o visitante do site leem, para mostrar o caminho certo. A configuração continua fechada.';

revoke all on function public.fim_da_carga_inicial() from public;
grant execute on function public.fim_da_carga_inicial() to anon, authenticated;


-- ---------------------------------------------------------------------
-- M-2. O aviso de repetido: quem tem número na frente, o candidato fora antes do corte, e o total
-- ---------------------------------------------------------------------
drop function public.parecidos_do_pedido(uuid);
drop function public.parecidos_no_cadastro(text, text, text);
drop function interno.parecidos_do_pedido(uuid);
drop function interno.parecidos_no_cadastro(text, text, text);

create function interno.parecidos_no_cadastro(p_nome text, p_email text, p_telefone text, p_fora uuid default null)
returns table (pessoa_id uuid, nome text, numero_registro integer, situacao text, mesmo text[], total integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_nome     text;
  v_email    text;
  v_telefone text;
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência procuram no cadastro.' using errcode = '42501';
  end if;
  if char_length(coalesce(p_nome, '')) > 200 or char_length(coalesce(p_email, '')) > 254
     or char_length(coalesce(p_telefone, '')) > 40 then
    raise exception 'O nome, o e-mail ou o telefone estão grandes demais.' using errcode = 'P0001';
  end if;
  v_nome := trim(interno.nome_para_comparar(p_nome));
  if v_nome = '' then
    v_nome := null;
  end if;
  v_email := nullif(lower(trim(coalesce(p_email, ''))), '');
  v_telefone := interno.telefone_para_comparar(p_telefone);

  return query
  with achados as (
    select
      p.id as quem,
      p.nome as nome_dele,
      a.numero_registro as numero,
      case
        when a.id is null then 'sem_associacao'
        when a.arquivado_em is not null then 'arquivado'
        else a.situacao::text
      end as como_esta,
      array_remove(array[
        case when v_nome is not null and trim(interno.nome_para_comparar(p.nome)) = v_nome then 'nome' end,
        case when v_email is not null and lower(trim(p.email)) = v_email then 'email' end,
        case when v_telefone is not null and interno.telefone_para_comparar(p.telefone) = v_telefone then 'telefone' end
      ], null) as bate
    from public.pessoas p
    left join lateral (
      select x.id, x.numero_registro, x.situacao, x.arquivado_em
      from public.associados x
      where x.pessoa_id = p.id
      order by (x.arquivado_em is null) desc, x.criado_em desc
      limit 1
    ) a on true
    where p.arquivado_em is null
      and (p_fora is null or p.id <> p_fora)
      and (
        (v_nome is not null and trim(interno.nome_para_comparar(p.nome)) = v_nome)
        or (v_email is not null and lower(trim(p.email)) = v_email)
        or (v_telefone is not null and interno.telefone_para_comparar(p.telefone) = v_telefone)
      )
  )
  select h.quem, h.nome_dele, h.numero, h.como_esta, h.bate, (count(*) over ())::integer
  from achados h
  order by (h.numero is null), h.nome_dele
  limit 10;
end;
$$;
comment on function interno.parecidos_no_cadastro(text, text, text, uuid) is
  'Quem já está no cadastro com o mesmo nome (sem acento), e-mail ou telefone (os 8 últimos números), fora p_fora: até 10, quem tem número primeiro, com o total. Só a secretaria e a presidência.';

create function public.parecidos_no_cadastro(p_nome text, p_email text, p_telefone text)
returns table (pessoa_id uuid, nome text, numero_registro integer, situacao text, mesmo text[], total integer)
language sql
stable
security invoker
set search_path = ''
as $$
  select * from interno.parecidos_no_cadastro(p_nome, p_email, p_telefone, null);
$$;

create function interno.parecidos_do_pedido(p_pedido_id uuid)
returns table (pessoa_id uuid, nome text, numero_registro integer, situacao text, mesmo text[], total integer)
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

  -- o próprio candidato sai antes do corte em 10
  return query
  select * from interno.parecidos_no_cadastro(v_pessoa.nome, v_pessoa.email, v_pessoa.telefone, v_pessoa.id);
end;
$$;
comment on function interno.parecidos_do_pedido(uuid) is
  'O aviso de repetido na aprovação do pedido: quem já está no cadastro com o mesmo nome, e-mail ou telefone do candidato, fora ele (até 10, quem tem número primeiro, com o total). Só a secretaria e a presidência.';

create function public.parecidos_do_pedido(p_pedido_id uuid)
returns table (pessoa_id uuid, nome text, numero_registro integer, situacao text, mesmo text[], total integer)
language sql
stable
security invoker
set search_path = ''
as $$
  select * from interno.parecidos_do_pedido(p_pedido_id);
$$;

-- Quem executa (como antes: só quem tem login; a conferência do perfil é de dentro)
revoke all on function interno.parecidos_no_cadastro(text, text, text, uuid) from public;
grant execute on function interno.parecidos_no_cadastro(text, text, text, uuid) to authenticated;
revoke all on function public.parecidos_no_cadastro(text, text, text) from public, anon;
grant execute on function public.parecidos_no_cadastro(text, text, text) to authenticated;
revoke all on function interno.parecidos_do_pedido(uuid) from public;
grant execute on function interno.parecidos_do_pedido(uuid) to authenticated;
revoke all on function public.parecidos_do_pedido(uuid) from public, anon;
grant execute on function public.parecidos_do_pedido(uuid) to authenticated;
