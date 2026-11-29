-- Revisão permanente, bloco 14 (27/11/2026), antes do lançamento de 03/12/2026.
--
-- S9-03 (LGPD): o CPF e a filiação entravam em claro na auditoria pelo pedido de correção. A auditoria só mascarava a
--   tabela `pessoas` (revisão da Fase 3, 13/11), mas o pedido de correção guarda o dado de hoje (`valor_atual`), o
--   pedido (`valor_pedido`) e a frase com os dois (`texto`), e o gatilho copia a linha inteira. Quem lê a auditoria (a
--   presidência e o administrador técnico, que não lê o cadastro) lia por ali. Agora, quando o pedido é do CPF, do
--   nome da mãe ou do nome do pai, os três campos vão como "(protegido)": a auditoria mostra que houve o pedido, de
--   quem, de que campo e como foi respondido, não o valor. O pedido em si continua inteiro para quem atende.
-- S9-13: o endereço e as duas chaves do aviso no aparelho (`inscricoes_push`) também ficavam em claro. Mesma máscara.
--
-- A auditoria não se altera nem se apaga: o que já entrou fica (só no banco de teste, com dados de mentira; a produção
-- ainda não tem pedidos nem aparelhos). Cada tabela nova com dado pessoal ou segredo precisa entrar nesta lista.

create or replace function interno.registrar_auditoria()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_antes   jsonb;
  v_depois  jsonb;
  v_campo   text;
  v_campos  text[];
begin
  if tg_op in ('UPDATE', 'DELETE') then
    v_antes := to_jsonb(old);
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    v_depois := to_jsonb(new);
  end if;

  -- Não registra UPDATE que não mudou nada (além do carimbo atualizado_em)
  if tg_op = 'UPDATE' and (v_antes - 'atualizado_em') = (v_depois - 'atualizado_em') then
    return null;
  end if;

  -- Dado pessoal e segredo não vão em claro: a auditoria mostra que mudou, não o valor
  v_campos := case tg_table_name
    -- o CPF e a filiação (revisão da Fase 3)
    when 'pessoas' then array['cpf', 'nome_pai', 'nome_mae']
    -- o pedido de correção do CPF e da filiação: o dado de hoje, o pedido e a frase com os dois (S9-03)
    when 'pedidos_correcao' then
      case when coalesce(v_depois ->> 'campo', '') in ('cpf', 'nome_mae', 'nome_pai')
             or coalesce(v_antes ->> 'campo', '') in ('cpf', 'nome_mae', 'nome_pai')
           then array['valor_atual', 'valor_pedido', 'texto'] end
    -- o endereço e as duas chaves do aviso no aparelho (S9-13)
    when 'inscricoes_push' then array['endpoint', 'p256dh', 'auth']
  end;
  if v_campos is not null then
    foreach v_campo in array v_campos loop
      if v_depois ->> v_campo is not null then
        v_depois := jsonb_set(v_depois, array[v_campo], to_jsonb(
          case when tg_op = 'UPDATE' and (v_antes ->> v_campo) is distinct from (v_depois ->> v_campo)
               then '(protegido — alterado)' else '(protegido)' end));
      end if;
      if v_antes ->> v_campo is not null then
        v_antes := jsonb_set(v_antes, array[v_campo], to_jsonb('(protegido)'::text));
      end if;
    end loop;
  end if;

  -- O segredo da portaria nunca vai para a auditoria: com ele, refaz-se o código de qualquer minuto
  if tg_table_name = 'encontro_portarias' then
    if v_depois ? 'segredo' then
      v_depois := jsonb_set(v_depois, '{segredo}', to_jsonb('(protegido)'::text));
    end if;
    if v_antes ? 'segredo' then
      v_antes := jsonb_set(v_antes, '{segredo}', to_jsonb('(protegido)'::text));
    end if;
  end if;

  insert into public.auditoria (tabela, registro_id, operacao, dados_antes, dados_depois, usuario_id)
  values (tg_table_name, coalesce(v_depois ->> 'id', v_antes ->> 'id'), tg_op, v_antes, v_depois, auth.uid());

  return null;
end;
$$;

comment on function interno.registrar_auditoria() is
  'Gatilho da auditoria (toda tabela, por interno.aplicar_padroes). Mascara o CPF e a filiação (pessoas e os pedidos de '
  'correção desses campos), as chaves do aviso no aparelho (inscricoes_push) e o segredo da portaria (27/11/2026).';
