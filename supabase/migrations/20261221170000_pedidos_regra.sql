-- Os pedidos do titular (a exclusão dos dados e a retirada do consentimento), issues #204 e #205:
--
--   1. A lista de pedidos de Administração › Termo de uso de dados fica só com quem os responde, a secretaria e a
--      presidência, como a própria tabela (#204). Os outros perfis que abrem a tela veem as versões e os aceites, e a
--      lista vem vazia.
--   2. Quem pede não responde o próprio pedido, em todos os tipos (#205). A regra, que era da retirada, sobe para antes
--      da escolha do tipo. As outras regras da retirada ficam como estavam.
--
-- O resto de cada função é o da versão mais nova: interno.versoes_do_termo, da 20261128090000_termo_adiar_e_retirar.sql;
-- interno.responder_pedido_titular, da 20261128110000_termo_desistiu_e_perfis_na_retirada.sql. O create or replace
-- guarda as permissões. Nenhuma tabela nem dado muda.


-- ---------------------------------------------------------------------
-- 1. As versões do termo: os pedidos só para a secretaria e a presidência
-- ---------------------------------------------------------------------
create or replace function interno.versoes_do_termo()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_pessoas uuid[] := interno.pessoas_do_comep_termo();
  -- os pedidos do titular (com o valor em aberto) são de quem os responde
  v_responde_pedidos boolean := (select interno.tenho_perfil('secretaria', 'presidencia'));
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia', 'admin_tecnico')) then
    raise exception 'Só a secretaria, a presidência e o administrador técnico veem as versões do termo.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'pessoas', cardinality(v_pessoas),
    'versoes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'versao', t.versao, 'resumo', t.resumo, 'partes', t.partes, 'mudancas', to_jsonb(t.mudancas), 'minuta', t.minuta,
        'vale_a_partir', t.vale_a_partir, 'publicado_em', t.publicado_em,
        'aceites', (select count(*) from public.termo_aceites a where a.termo_id = t.id and a.arquivado_em is null and a.pessoa_id = any (v_pessoas)),
        'faltam', (select count(*) from unnest(v_pessoas) x where not exists (
                     select 1 from public.termo_aceites a where a.termo_id = t.id and a.pessoa_id = x and a.arquivado_em is null))
      ) order by t.versao desc)
      from public.termos_uso t where t.arquivado_em is null
    ), '[]'::jsonb),
    'pedidos', case when v_responde_pedidos then coalesce((
      select jsonb_agg(jsonb_build_object('id', pt.id, 'nome', p.nome, 'pessoa_id', p.id, 'tipo', pt.tipo, 'texto', pt.texto,
                                          'situacao', pt.situacao, 'resposta', pt.resposta, 'criado_em', pt.criado_em,
                                          'responder_ate', pt.responder_ate,
                                          'em_aberto', interno.valor_em_aberto(p.id))
                       order by pt.criado_em desc)
      from public.pedidos_titular pt join public.pessoas p on p.id = pt.pessoa_id
      where pt.arquivado_em is null
    ), '[]'::jsonb) else '[]'::jsonb end
  );
end;
$$;


-- ---------------------------------------------------------------------
-- 2. Responder o pedido do titular: ninguém responde o próprio, em todos os tipos
-- ---------------------------------------------------------------------
create or replace function interno.responder_pedido_titular(p_id uuid, p_atendido boolean, p_resposta text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := (select interno.minha_pessoa_id());
  v_pedido public.pedidos_titular;
  v_situacao text;
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência respondem os pedidos de exclusão.' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_resposta, ''))) < 3 then
    raise exception 'Escreva a resposta (o que foi feito, ou por que a lei manda guardar).' using errcode = 'P0001';
  end if;
  select * into v_pedido from public.pedidos_titular
  where id = p_id and situacao = 'pendente' and arquivado_em is null for update;
  if not found then
    raise exception 'Pedido não encontrado ou já respondido.' using errcode = 'P0001';
  end if;
  -- em todos os tipos de pedido
  if v_pedido.pessoa_id = v_eu then
    raise exception 'Ninguém responde o próprio pedido: peça a outra pessoa da diretoria.' using errcode = '42501';
  end if;
  v_situacao := case when coalesce(p_atendido, false) then 'atendido' else 'recusado' end;
  if v_pedido.tipo = 'retirada' then
    -- as mesmas regras do desligamento registrado pela diretoria
    if interno.tem_poder_de_direcao(v_pedido.pessoa_id) and not (select interno.tenho_perfil('presidencia')) then
      raise exception 'Esta pessoa tem cargo ou perfil da diretoria: a resposta é da presidência.' using errcode = '42501';
    end if;
    if coalesce(p_atendido, false) then
      -- os perfis de acesso saem primeiro, com o motivo da retirada (menos o Administrador técnico)
      update public.perfis_acesso
      set arquivado_em = now(),
          motivo_retirada = 'Retirada do consentimento (LGPD, art. 8º, § 5º): pedido atendido em '
                            || to_char(current_date, 'DD/MM/YYYY') || '.'
      where pessoa_id = v_pedido.pessoa_id and arquivado_em is null and perfil <> 'admin_tecnico';
      if exists (
        select 1 from public.associados a where a.pessoa_id = v_pedido.pessoa_id and a.arquivado_em is null and a.situacao = 'ativo'
      ) then
        perform interno.registrar_desligamento(
          v_pedido.pessoa_id, 'I', current_date,
          'Pedido pelo sistema em ' || to_char(v_pedido.criado_em, 'DD/MM/YYYY') || ': retirada do consentimento (LGPD, art. 8º, § 5º).');
      end if;
    else
      v_situacao := 'desistiu';
    end if;
  end if;
  update public.pedidos_titular
  set situacao = v_situacao, resposta = trim(p_resposta), respondido_por = v_eu, respondido_em = now()
  where id = v_pedido.id;
end;
$$;
