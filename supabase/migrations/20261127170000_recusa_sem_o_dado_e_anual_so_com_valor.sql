-- O portão da revisão do bloco 14 (27/11/2026), antes do lançamento de 03/12/2026.
--
-- I-1 (LGPD): a secretaria recusa a correção do CPF ou da filiação e, no motivo, escreve o dado ("o RG traz o CPF
--   ..."). A migração 20261127113000 mascarou na auditoria o dado de hoje, o pedido e a frase, mas não o motivo
--   (`resposta`). E o motivo ia inteiro no aviso (o sino e a notificação no celular, que aparece na tela bloqueada).
--   Agora:
--   1. a auditoria guarda o motivo dessas recusas como "(protegido)", como os outros três campos;
--   2. o aviso da recusa desses campos diz que o pedido foi recusado e onde ler o motivo (Meu perfil › Correções), sem
--      o motivo. Quem pediu lê o motivo inteiro na tela dos pedidos, depois de entrar no sistema.
--   O aviso se corrige num gatilho da tabela `notificacoes`, e não na função que responde: a função muda também no ramo
--   da correção com prova (anexo), e o gatilho vale para as duas versões, sem que uma desfaça a outra.
--
-- I-2: de janeiro a março de 2027, só o plano mensal (decisão do presidente de 27/11/2026). No lançamento, os valores
--   passam a valer em 01/01/2027 (docs/lancamento.md, passo 2): no exercício 2026/2027 não há valor anual em vigor.
--   Antes, quem escolhia o anual antes da geração ficava SEM cobrança nenhuma (a geração não achava o valor anual e não
--   caía no mensal). Agora:
--   3. `escolher_plano` recusa o anual enquanto não houver valor anual em vigor no exercício (o mesmo dia que a troca já
--      usava: 1º de abril);
--   4. `gerar_cobrancas_pessoa` cobra como mensal quem tem o anual sem valor anual em vigor (o anual escolhido antes).
--   O anual volta sozinho no exercício de abril de 2027, que já tem o valor anual.

-- ---------------------------------------------------------------------
-- 1. A auditoria: o motivo da recusa do CPF e da filiação também vai mascarado
--    (o resto igual a 20261127113000_auditoria_mascara_correcao_e_push.sql)
-- ---------------------------------------------------------------------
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
    -- o pedido de correção do CPF e da filiação: o dado de hoje, o pedido, a frase com os dois (S9-03) e o motivo da
    -- recusa, que pode repetir o dado (I-1 do portão)
    when 'pedidos_correcao' then
      case when coalesce(v_depois ->> 'campo', '') in ('cpf', 'nome_mae', 'nome_pai')
             or coalesce(v_antes ->> 'campo', '') in ('cpf', 'nome_mae', 'nome_pai')
           then array['valor_atual', 'valor_pedido', 'texto', 'resposta'] end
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
  'correção desses campos, com o motivo da recusa), as chaves do aviso no aparelho (inscricoes_push) e o segredo da '
  'portaria (27/11/2026).';


-- ---------------------------------------------------------------------
-- 2. O aviso da recusa do CPF e da filiação vai sem o motivo
-- ---------------------------------------------------------------------
create function interno.aviso_da_recusa_sem_o_motivo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pedido public.pedidos_correcao;
begin
  -- a chave do aviso da resposta é 'correcao:<id do pedido>' (responder_correcao)
  if new.chave !~ '^correcao:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return new;
  end if;
  select * into v_pedido from public.pedidos_correcao where id = substr(new.chave, 10)::uuid;
  if not found or v_pedido.situacao <> 'recusado' or coalesce(v_pedido.campo, '') not in ('cpf', 'nome_mae', 'nome_pai') then
    return new;
  end if;
  -- "CPF: o pedido foi recusado. Motivo: …" fica "CPF: o pedido foi recusado. O motivo está em …"
  new.texto :=
    case when position(' Motivo: ' in new.texto) > 0 then split_part(new.texto, ' Motivo: ', 1)
         else coalesce(interno.nome_do_campo(v_pedido.campo), 'A correção no cadastro') || ': o pedido foi recusado.' end
    || ' O motivo está em '
    || case when new.link like '/minha-igreja%' then 'Minha igreja › Ministros' else 'Meu perfil › Correções' end
    || '.';
  return new;
end;
$$;

comment on function interno.aviso_da_recusa_sem_o_motivo() is
  'I-1 do portão do bloco 14 (27/11/2026): o aviso da recusa da correção do CPF ou da filiação não leva o motivo, que '
  'pode repetir o dado (o aviso aparece na tela do celular). Quem pediu lê o motivo na tela dos pedidos.';

revoke all on function interno.aviso_da_recusa_sem_o_motivo() from public;

create trigger aviso_da_recusa_sem_o_motivo
  before insert on public.notificacoes
  for each row
  when (new.chave like 'correcao:%')
  execute function interno.aviso_da_recusa_sem_o_motivo();


-- ---------------------------------------------------------------------
-- 3 e 4. O plano anual só com valor anual em vigor no exercício
--    (o resto igual a 20261114163000_respostas_diretoria_revisao.sql)
-- ---------------------------------------------------------------------
create or replace function interno.gerar_cobrancas_pessoa(p_pessoa_id uuid, p_exercicio integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_assoc       record;
  v_config      public.config_financeiro;
  v_plano       public.tipo_valor;
  v_inicio      date := make_date(p_exercicio, 4, 1);
  v_primeiro    date;
  v_meses       integer;
  v_competencia date;
  v_valor       numeric;
  v_criadas     integer := 0;
begin
  -- a mesma trava da troca de plano: gerar e trocar ao mesmo tempo não duplicam cobranças
  perform pg_advisory_xact_lock(hashtext('comep: plano ' || p_pessoa_id::text));
  select a.pessoa_id, a.admitido_em, a.jubilado, v.categoria_contribuicao
  into v_assoc
  from public.associados a
  join public.vw_associados v on v.id = a.id
  where a.pessoa_id = p_pessoa_id and a.arquivado_em is null and a.situacao = 'ativo';
  if not found or v_assoc.jubilado then
    return 0; -- não é associado ativo, ou é jubilado (isento)
  end if;

  select * into v_config from public.config_financeiro where id;
  select tipo into v_plano from public.planos_contribuicao
  where pessoa_id = p_pessoa_id and exercicio = p_exercicio and arquivado_em is null;
  v_primeiro := greatest(v_inicio, date_trunc('month', coalesce(v_assoc.admitido_em, v_inicio))::date);
  if v_primeiro > make_date(p_exercicio + 1, 3, 1) then
    return 0; -- admitido depois do fim do exercício
  end if;

  -- o anual só com valor anual em vigor no exercício; sem ele (de janeiro a março de 2027), o anual escolhido antes
  -- é cobrado como mensal (I-2 do portão do bloco 14)
  v_valor := interno.valor_vigente(v_assoc.categoria_contribuicao, 'anual', v_inicio);
  if coalesce(v_plano, 'mensal') = 'anual' and v_valor is not null then
    -- o anual cobre do primeiro mês até março; admitido no meio paga só os meses que faltam (pergunta 18)
    v_meses := 12 - ((extract(year from v_primeiro)::integer - p_exercicio) * 12 + extract(month from v_primeiro)::integer - 4);
    if not exists (
      select 1 from public.cobrancas c
      where c.pessoa_id = p_pessoa_id and c.exercicio = p_exercicio and c.tipo in ('mensal', 'anual')
        and (c.situacao <> 'cancelada' or (c.tipo = 'anual' and c.cancelada_como = 'manual'))
        and c.arquivado_em is null
    ) then
      insert into public.cobrancas (pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor, observacao)
      values (p_pessoa_id, p_exercicio, 'anual', v_primeiro,
              case when v_primeiro = v_inicio then interno.vencimento_anual(p_exercicio)
                   else v_primeiro + (v_config.dia_vencimento_mensal - 1) end,
              v_assoc.categoria_contribuicao,
              case when v_meses = 12 then v_valor else round(v_valor * v_meses / 12.0, 2) end,
              case when v_meses < 12 then 'Anual proporcional: ' || v_meses || ' meses (até março).' end);
      v_criadas := 1;
    end if;
    return v_criadas;
  end if;

  -- Mensal
  if exists (
    select 1 from public.cobrancas c
    where c.pessoa_id = p_pessoa_id and c.exercicio = p_exercicio and c.tipo = 'anual'
      and (c.situacao <> 'cancelada' or c.cancelada_como = 'manual') and c.arquivado_em is null
  ) then
    return 0;
  end if;
  for m in 0..11 loop
    v_competencia := (v_inicio + make_interval(months => m))::date;
    continue when v_competencia < v_primeiro;
    v_valor := interno.valor_vigente(v_assoc.categoria_contribuicao, 'mensal', v_competencia);
    continue when v_valor is null;
    if not exists (
      select 1 from public.cobrancas c
      where c.pessoa_id = p_pessoa_id and c.tipo = 'mensal' and c.competencia = v_competencia
        and (c.situacao <> 'cancelada' or c.cancelada_como = 'manual') and c.arquivado_em is null
    ) then
      insert into public.cobrancas (pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor)
      values (p_pessoa_id, p_exercicio, 'mensal', v_competencia, v_competencia + (v_config.dia_vencimento_mensal - 1),
              v_assoc.categoria_contribuicao, v_valor);
      v_criadas := v_criadas + 1;
    end if;
  end loop;
  return v_criadas;
end;
$$;

create or replace function interno.escolher_plano(p_pessoa_id uuid, p_exercicio integer, p_tipo public.tipo_valor)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_atual public.tipo_valor;
  v_categoria public.categoria_contribuicao;
  v_mes date := date_trunc('month', current_date)::date;
  v_desde date;
  v_meses integer;
  v_competencia date;
  v_vencimento date;
  v_valor numeric;
  v_anual public.cobrancas;
begin
  if p_tipo not in ('mensal', 'anual') then
    raise exception 'Escolha mensal ou anual.' using errcode = 'P0001';
  end if;
  if not (p_pessoa_id = (select interno.minha_pessoa_id()) or (select interno.tenho_perfil('tesouraria', 'presidencia'))) then
    raise exception 'Só o próprio associado ou a tesouraria escolhem o plano.' using errcode = '42501';
  end if;
  select v.categoria_contribuicao into v_categoria
  from public.associados a join public.vw_associados v on v.id = a.id
  where a.pessoa_id = p_pessoa_id and a.arquivado_em is null and a.situacao = 'ativo';
  if not found then
    raise exception 'Só associado ativo tem plano de contribuição.' using errcode = 'P0001';
  end if;
  -- o anual só com valor anual em vigor no exercício: de janeiro a março de 2027, só o mensal (I-2 do portão do bloco 14)
  if p_tipo = 'anual' and interno.valor_vigente(v_categoria, 'anual', make_date(p_exercicio, 4, 1)) is null then
    raise exception 'Neste exercício não há valor anual em vigor: por enquanto, só o plano mensal.' using errcode = 'P0001';
  end if;
  -- uma troca de cada vez para a mesma pessoa
  perform pg_advisory_xact_lock(hashtext('comep: plano ' || p_pessoa_id::text));
  -- as cobranças do exercício ficam presas até o fim: um pagamento registrado ao mesmo tempo espera e vê a troca
  perform 1 from public.cobrancas where pessoa_id = p_pessoa_id and exercicio = p_exercicio for update;

  select tipo into v_atual from public.planos_contribuicao
  where pessoa_id = p_pessoa_id and exercicio = p_exercicio and arquivado_em is null;
  if v_atual = p_tipo then
    return; -- já é este o plano
  end if;

  if exists (
    select 1 from public.cobrancas where pessoa_id = p_pessoa_id and exercicio = p_exercicio and tipo in ('mensal', 'anual')
  ) then
    if p_tipo = 'anual' then
      -- sem nenhuma mensalidade paga (ou informada) no exercício, todas viram o anual; com alguma, só deste mês em diante
      v_desde := case when exists (
        select 1 from public.cobrancas c
        where c.pessoa_id = p_pessoa_id and c.exercicio = p_exercicio and c.tipo = 'mensal' and c.arquivado_em is null
          and (c.situacao = 'paga' or exists (select 1 from public.informes_pagamento i where i.cobranca_id = c.id and i.situacao = 'pendente' and i.arquivado_em is null))
      ) then v_mes else '-infinity'::date end;
      select count(*), min(c.competencia), min(c.vencimento) into v_meses, v_competencia, v_vencimento
      from public.cobrancas c
      where c.pessoa_id = p_pessoa_id and c.exercicio = p_exercicio and c.tipo = 'mensal' and c.situacao = 'aberta'
        and c.arquivado_em is null and c.competencia >= v_desde
        and not exists (select 1 from public.informes_pagamento i where i.cobranca_id = c.id and i.situacao = 'pendente' and i.arquivado_em is null);
      if v_meses = 0 then
        raise exception 'Não há mensalidades em aberto deste mês até março para trocar pelo anual.' using errcode = 'P0001';
      end if;
      -- o exercício inteiro (desde abril): o anual cheio, que vence na AGO; senão, proporcional aos meses
      v_valor := interno.valor_vigente(v_categoria, 'anual', make_date(p_exercicio, 4, 1));
      if v_valor is null then
        raise exception 'Não há valor anual em vigor para esta categoria.' using errcode = 'P0001';
      end if;
      if v_meses >= 12 and v_competencia = make_date(p_exercicio, 4, 1) then
        v_vencimento := interno.vencimento_anual(p_exercicio);
      else
        v_valor := round(v_valor * v_meses / 12.0, 2);
      end if;
      update public.cobrancas c
      set situacao = 'cancelada', cancelada_como = 'plano', observacao = 'Plano trocado para anual.'
      where c.pessoa_id = p_pessoa_id and c.exercicio = p_exercicio and c.tipo = 'mensal' and c.situacao = 'aberta'
        and c.arquivado_em is null and c.competencia >= v_desde
        and not exists (select 1 from public.informes_pagamento i where i.cobranca_id = c.id and i.situacao = 'pendente' and i.arquivado_em is null);
      insert into public.cobrancas (pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor, observacao)
      values (p_pessoa_id, p_exercicio, 'anual', v_competencia, v_vencimento, v_categoria, v_valor,
              case when v_meses < 12 then 'Anual proporcional: ' || v_meses || ' meses (até março).' end);
    else
      select * into v_anual from public.cobrancas
      where pessoa_id = p_pessoa_id and exercicio = p_exercicio and tipo = 'anual' and situacao <> 'cancelada'
        and arquivado_em is null
      order by competencia desc limit 1;
      if found then
        if v_anual.situacao = 'paga' then
          raise exception 'O anual deste exercício já está pago: não há o que trocar.' using errcode = 'P0001';
        end if;
        if exists (select 1 from public.informes_pagamento i where i.cobranca_id = v_anual.id and i.situacao = 'pendente' and i.arquivado_em is null) then
          raise exception 'O anual tem pagamento informado, aguardando a tesouraria.' using errcode = 'P0001';
        end if;
        update public.cobrancas
        set situacao = 'cancelada', cancelada_como = 'plano', observacao = 'Plano trocado para mensal.'
        where id = v_anual.id;
      end if;
    end if;
  end if;

  update public.planos_contribuicao set arquivado_em = now()
  where pessoa_id = p_pessoa_id and exercicio = p_exercicio and arquivado_em is null;
  insert into public.planos_contribuicao (pessoa_id, exercicio, tipo) values (p_pessoa_id, p_exercicio, p_tipo);

  if p_tipo = 'mensal' and exists (
    select 1 from public.cobrancas where pessoa_id = p_pessoa_id and exercicio = p_exercicio and tipo in ('mensal', 'anual')
  ) then
    perform interno.gerar_cobrancas_pessoa(p_pessoa_id, p_exercicio);
  end if;
end;
$$;
