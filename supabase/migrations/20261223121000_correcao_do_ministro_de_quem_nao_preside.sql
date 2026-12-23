-- =====================================================================
-- A CORREÇÃO DO CADASTRO DE UM MINISTRO, PEDIDA POR QUEM DEIXOU DE PRESIDIR A IGREJA (coordenação, 22/12/2026)
--
-- A #212 (20261222100000) já não aceita o pedido do nome e do CNPJ da igreja feito por quem deixou de presidi-la. A mesma
-- regra passa a valer para o pedido que quem preside faz pelo ministro da igreja dele: não se aplica, e a secretaria recusa
-- com esse motivo, que vai para o sino de quem pediu. O pedido do próprio ministro não muda. A igreja é a do pedido (a do
-- ministro no dia em que ele foi feito). Nada muda sozinho nem some da fila.
--
-- E a tela passa a saber disso antes de alguém tocar em "Aceitar": public.correcoes_de_quem_nao_preside.
--
-- interno.aplicar_correcao parte da 20261222100000; só muda a conferência do começo. As permissões continuam as mesmas.
-- =====================================================================
create function interno.quem_pediu_nao_preside(p_pedido public.pedidos_correcao)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  -- o pedido do próprio ministro não depende de quem preside
  select p_pedido.pedido_por is distinct from p_pedido.pessoa_id
     and p_pedido.pedido_por not in (select interno.quem_preside_a_igreja(p_pedido.igreja_id));
$$;
comment on function interno.quem_pediu_nao_preside(public.pedidos_correcao) is
  'O pedido de correção foi feito por quem presidia a igreja (pela igreja ou por um ministro dela) e não a preside mais?';
revoke all on function interno.quem_pediu_nao_preside(public.pedidos_correcao) from public, anon, authenticated;

create or replace function interno.aplicar_correcao(p_pedido public.pedidos_correcao)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_funcao text;
begin
  -- o pedido de quem preside vale enquanto ele preside a igreja (a #212, para o nome e o CNPJ da igreja; desde
  -- 22/12/2026, também para o cadastro de um ministro): a secretaria recusa, e quem preside agora pede de novo
  if interno.quem_pediu_nao_preside(p_pedido) then
    raise exception 'Quem pediu não preside mais % igreja. Recuse o pedido com esse motivo.',
      case when p_pedido.pessoa_id is null then 'esta' else 'a' end using errcode = 'P0001';
  end if;
  case p_pedido.campo
    when 'nome' then
      update public.pessoas set nome = p_pedido.valor_pedido where id = p_pedido.pessoa_id;
    when 'telefone' then
      update public.pessoas set telefone = p_pedido.valor_pedido where id = p_pedido.pessoa_id;
    when 'email' then
      if exists (select 1 from public.pessoas where id = p_pedido.pessoa_id and usuario_id is not null) then
        raise exception 'O ministro já entra no sistema: o e-mail é o do login. Recuse o pedido com esse motivo.' using errcode = 'P0001';
      end if;
      update public.pessoas set email = p_pedido.valor_pedido where id = p_pedido.pessoa_id;
    when 'cpf', 'nome_mae', 'nome_pai' then
      if interno.gravar_identidade(p_pedido.pessoa_id, jsonb_build_object(p_pedido.campo, p_pedido.valor_pedido)) = 'cpf_repetido' then
        raise exception 'Este CPF já está no cadastro de outra pessoa. Recuse o pedido com esse motivo.' using errcode = 'P0001';
      end if;
    when 'titulo' then
      -- a linha nova do título viria sem a suspensão, e ela sumiria sem a igreja saber
      if interno.titulo_suspenso(p_pedido.pessoa_id) then
        raise exception 'O título dele está suspenso pela igreja: o título não muda enquanto durar a suspensão. Recuse o pedido com esse motivo.'
          using errcode = 'P0001';
      end if;
      insert into public.titulos_pessoa (pessoa_id, titulo_id) values (p_pedido.pessoa_id, p_pedido.titulo_pedido_id);
    when 'funcao' then
      update public.vinculos_igreja set funcao = p_pedido.valor_pedido
      where pessoa_id = p_pedido.pessoa_id and fim is null and arquivado_em is null;
      if not found then
        raise exception 'O ministro está sem igreja no cadastro: corrija a igreja antes.' using errcode = 'P0001';
      end if;
    when 'igreja' then
      select v.funcao into v_funcao from public.vinculos_igreja v
      where v.pessoa_id = p_pedido.pessoa_id and v.fim is null and v.arquivado_em is null
      limit 1;
      -- cadastro errado: a igreja certa entra hoje e a anterior fica no histórico (como na troca de igreja)
      perform public.mudar_igreja(p_pedido.pessoa_id, p_pedido.igreja_pedida_id, v_funcao, current_date, false);
    when 'igreja_nome' then
      update public.igrejas set nome = p_pedido.valor_pedido where id = p_pedido.igreja_id and arquivado_em is null;
      if not found then
        raise exception 'A igreja não está mais no cadastro. Recuse o pedido com esse motivo.' using errcode = 'P0001';
      end if;
    when 'igreja_cnpj' then
      -- outra igreja pode ter passado a usar o CNPJ depois do pedido
      if exists (
        select 1 from public.igrejas g
        where g.cnpj = p_pedido.valor_pedido and g.id <> p_pedido.igreja_id and g.arquivado_em is null
      ) then
        raise exception 'Este CNPJ já está no cadastro de outra igreja. Recuse o pedido com esse motivo.' using errcode = 'P0001';
      end if;
      update public.igrejas set cnpj = p_pedido.valor_pedido where id = p_pedido.igreja_id and arquivado_em is null;
      if not found then
        raise exception 'A igreja não está mais no cadastro. Recuse o pedido com esse motivo.' using errcode = 'P0001';
      end if;
    else
      raise exception 'Dado desconhecido.' using errcode = 'P0001';
  end case;
end;
$$;

-- Os pedidos pendentes que não valem mais, para a página de conferir e as filas avisarem logo
create function interno.correcoes_de_quem_nao_preside()
returns setof uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência conferem os pedidos de correção.' using errcode = '42501';
  end if;
  return query
  select p.id from public.pedidos_correcao p
  where p.situacao = 'pendente' and p.campo is not null and p.arquivado_em is null and interno.quem_pediu_nao_preside(p);
end;
$$;
create function public.correcoes_de_quem_nao_preside()
returns setof uuid language sql stable security invoker set search_path = '' as $$
  select interno.correcoes_de_quem_nao_preside();
$$;
comment on function public.correcoes_de_quem_nao_preside() is
  'Os pedidos de correção pendentes de quem deixou de presidir a igreja. Só a secretaria e a presidência.';
revoke all on function interno.correcoes_de_quem_nao_preside() from public, anon;
revoke all on function public.correcoes_de_quem_nao_preside() from public, anon;
grant execute on function interno.correcoes_de_quem_nao_preside() to authenticated;
grant execute on function public.correcoes_de_quem_nao_preside() to authenticated;
