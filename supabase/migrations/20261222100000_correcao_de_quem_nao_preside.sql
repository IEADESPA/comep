-- =====================================================================
-- A CORREÇÃO DA IGREJA PEDIDA POR QUEM DEIXOU DE PRESIDIR (issue #212)
--
-- Só quem preside a igreja pede a correção do nome e do CNPJ dela (D-10), e a presidência é conferida no pedido. Entre o
-- pedido e a resposta, quem pediu pode deixar de presidir. Agora a aceitação confere de novo, como já fazia com o CNPJ que
-- outra igreja passou a usar, a igreja que saiu do cadastro e o título suspenso: não aplica e diz para recusar com o motivo,
-- que vai para o sino de quem pediu. Nada muda sozinho nem some da fila.
--
-- Quem preside é o de interno.quem_preside_a_igreja (o vínculo de presidente aberto, associado ativo): com a igreja
-- suspensa, a presidência continua, e o pedido também. O pedido do cadastro de um ministro não muda.
--
-- interno.aplicar_correcao parte da 20261127190000; só entra a conferência do começo. As permissões continuam as mesmas.
-- =====================================================================
create or replace function interno.aplicar_correcao(p_pedido public.pedidos_correcao)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_funcao text;
begin
  -- #212: o pedido da igreja vale enquanto quem o fez preside a igreja (regular ou suspensa). Quem deixou de presidir não
  -- muda mais o nome nem o CNPJ dela: a secretaria recusa, e quem preside agora pede de novo
  if p_pedido.campo in ('igreja_nome', 'igreja_cnpj')
     and p_pedido.pedido_por not in (select interno.quem_preside_a_igreja(p_pedido.igreja_id)) then
    raise exception 'Quem pediu não preside mais esta igreja. Recuse o pedido com esse motivo.' using errcode = 'P0001';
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
