-- =====================================================================
-- FASE 5.5 — OS ACHADOS IMPORTANTES DA REVISÃO DO FINANCEIRO (S4-01, S4-02 e S4-07, 29/11/2026)
--
-- S4-01. O saldo inicial de uma conta mudava sem lançamento e sem ninguém ver: a tesouraria baixava o saldo de uma
--   conta (ou criava uma conta com saldo negativo) e o mês que o Conselho Fiscal já tinha aprovado continuava
--   "aprovado, valendo" com o saldo trocado. Agora (o caminho mais conservador, até a decisão do presidente):
--   - o saldo inicial não é negativo;
--   - depois do primeiro lançamento da conta, o saldo inicial (o valor e a data) não muda mais: a correção é um
--     lançamento no Caixa, que fica no livro-caixa (e a saída espera a autorização do presidente);
--   - o saldo inicial que cai num mês já aprovado pelo Conselho Fiscal não muda, e a conta nova com saldo não começa
--     dentro desses meses;
--   - a aprovação do mês deixa de valer também quando o saldo do começo ou do fim do mês mudou.
--   O nome da conta continua mudando.
-- S4-02. A ficha do evento ligava ao evento um lançamento de outra origem (a contribuição, a perna de uma
--   transferência), e as finanças do evento contavam como receita o que não era dele. Agora o evento só recebe o que
--   foi lançado no Caixa: nada de contribuição, transferência, modelo exclusivo, patrimônio ou despesa recusada.
-- S4-07. O estorno da contribuição (o lançamento cancelado) devolvia a cobrança para "em aberto" sem avisar quem
--   pagou. Agora ele recebe o aviso no sino, com o motivo e o link de "Minhas mensalidades".
--
-- Só troca funções (create or replace mantém as permissões); nenhuma tabela nova, nada se apaga.
-- =====================================================================


-- ---------------------------------------------------------------------
-- S4-01. As contas: criar e alterar (o resto é o mesmo de 20261112210000)
-- ---------------------------------------------------------------------

-- O último mês com as contas aprovadas pelo Conselho Fiscal que inclui a data (ou vem depois dela): o saldo inicial
-- com essa data entra no saldo desses meses. Nulo quando não há.
create function interno.mes_aprovado_desde(p_data date)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select max(m.competencia)
  from public.conselho_meses m
  where m.arquivado_em is null and (m.competencia + interval '1 month')::date > p_data;
$$;

create or replace function interno.criar_conta(p_nome text, p_tipo public.tipo_conta, p_saldo_inicial numeric, p_saldo_inicial_em date)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limite   date := interno.fim_periodo_fechado();
  v_aprovado date;
  v_id       uuid;
begin
  if not (select interno.tenho_perfil('tesouraria', 'presidencia')) then
    raise exception 'Só a tesouraria ou a presidência criam contas.' using errcode = '42501';
  end if;
  if coalesce(trim(p_nome), '') = '' or p_tipo is null then
    raise exception 'Informe o nome e o tipo da conta.' using errcode = 'P0001';
  end if;
  if p_saldo_inicial is null or p_saldo_inicial = 'NaN'::numeric or p_saldo_inicial_em is null or p_saldo_inicial_em > current_date then
    raise exception 'Informe o saldo inicial (pode ser zero) e a data dele (não futura).' using errcode = 'P0001';
  end if;
  if p_saldo_inicial < 0 then
    raise exception 'O saldo inicial não pode ser negativo.' using errcode = 'P0001';
  end if;
  if v_limite is not null and p_saldo_inicial_em <= v_limite then
    raise exception 'A data do saldo inicial cai num período já fechado na prestação de contas (até %). Use uma data depois disso.',
      to_char(v_limite, 'DD/MM/YYYY') using errcode = 'P0001';
  end if;
  v_aprovado := interno.mes_aprovado_desde(p_saldo_inicial_em);
  if round(p_saldo_inicial, 2) <> 0 and v_aprovado is not null then
    raise exception 'O Conselho Fiscal já aprovou as contas até %: a conta com saldo inicial começa depois disso.',
      to_char(v_aprovado, 'MM/YYYY') using errcode = 'P0001';
  end if;
  insert into public.contas_financeiras (nome, tipo, saldo_inicial, saldo_inicial_em)
  values (trim(p_nome), p_tipo, round(p_saldo_inicial, 2), p_saldo_inicial_em)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function interno.alterar_conta(p_conta_id uuid, p_nome text, p_saldo_inicial numeric, p_saldo_inicial_em date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conta    public.contas_financeiras;
  v_limite   date := interno.fim_periodo_fechado();
  v_aprovado date;
begin
  if not (select interno.tenho_perfil('tesouraria', 'presidencia')) then
    raise exception 'Só a tesouraria ou a presidência alteram contas.' using errcode = '42501';
  end if;
  -- a conta travada: o lançamento novo nela (a chave estrangeira) espera esta alteração terminar
  select * into v_conta from public.contas_financeiras where id = p_conta_id and arquivado_em is null for update;
  if not found then
    raise exception 'Conta não encontrada.' using errcode = 'P0001';
  end if;
  if coalesce(trim(p_nome), '') = '' then
    raise exception 'Informe o nome da conta.' using errcode = 'P0001';
  end if;
  if p_saldo_inicial is null or p_saldo_inicial = 'NaN'::numeric or p_saldo_inicial_em is null or p_saldo_inicial_em > current_date then
    raise exception 'Informe o saldo inicial (pode ser zero) e a data dele (não futura).' using errcode = 'P0001';
  end if;
  if p_saldo_inicial < 0 then
    raise exception 'O saldo inicial não pode ser negativo.' using errcode = 'P0001';
  end if;
  if (round(p_saldo_inicial, 2), p_saldo_inicial_em) is distinct from (v_conta.saldo_inicial, v_conta.saldo_inicial_em) then
    if v_limite is not null and least(p_saldo_inicial_em, v_conta.saldo_inicial_em) <= v_limite then
      raise exception 'O saldo inicial desta conta faz parte de um período já fechado na prestação de contas (até %): não muda mais.',
        to_char(v_limite, 'DD/MM/YYYY') using errcode = 'P0001';
    end if;
    if exists (select 1 from public.lancamentos where conta_id = p_conta_id and arquivado_em is null) then
      raise exception 'A conta "%" já tem lançamentos: o saldo inicial não muda mais. Para corrigir o saldo, faça um lançamento de ajuste no Caixa (a saída espera a autorização do presidente).',
        v_conta.nome using errcode = 'P0001';
    end if;
    -- a conta com saldo zero que só troca a data não muda o saldo de nenhum mês
    if round(p_saldo_inicial, 2) <> 0 or v_conta.saldo_inicial <> 0 then
      v_aprovado := interno.mes_aprovado_desde(least(p_saldo_inicial_em, v_conta.saldo_inicial_em));
      if v_aprovado is not null then
        raise exception 'O Conselho Fiscal já aprovou as contas até %: o saldo inicial desta conta faz parte desses meses e não muda mais.',
          to_char(v_aprovado, 'MM/YYYY') using errcode = 'P0001';
      end if;
    end if;
  end if;
  update public.contas_financeiras
  set nome = trim(p_nome), saldo_inicial = round(p_saldo_inicial, 2), saldo_inicial_em = p_saldo_inicial_em
  where id = p_conta_id;
end;
$$;

-- A aprovação vale enquanto as somas, a quantidade, a impressão digital e os saldos do começo e do fim forem os mesmos
create or replace function interno.aprovacao_vale(p_mes public.conselho_meses)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_mes.id is not null and p_mes.arquivado_em is null and p_mes.impressao is not null
     and (n ->> 'entradas')::numeric = p_mes.entradas
     and (n ->> 'saidas')::numeric = p_mes.saidas
     and (n ->> 'lancamentos')::integer = p_mes.lancamentos
     and n ->> 'impressao' = p_mes.impressao
     and (n ->> 'saldo_inicio')::numeric = p_mes.saldo_inicio
     and (n ->> 'saldo_fim')::numeric = p_mes.saldo_fim
  from (select interno.numeros_do_mes(p_mes.competencia) as n) x;
$$;


-- ---------------------------------------------------------------------
-- S4-02. O evento só recebe o lançamento sem outra origem (o resto é o mesmo de 20261114220000)
-- ---------------------------------------------------------------------
create or replace function interno.ligar_lancamento_evento(p_lancamento_id uuid, p_evento_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lancamento public.lancamentos;
  v_evento public.eventos;
begin
  if not (select interno.tenho_perfil('tesouraria', 'presidencia')) then
    raise exception 'Só a tesouraria ou a presidência ligam lançamentos aos eventos.' using errcode = '42501';
  end if;
  select * into v_lancamento from public.lancamentos where id = p_lancamento_id and arquivado_em is null for update;
  if not found or v_lancamento.situacao = 'cancelado' then
    raise exception 'Lançamento não encontrado.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.evento_inscricoes where lancamento_id = p_lancamento_id) then
    raise exception 'Este lançamento é o pagamento de uma inscrição: já está ligado ao evento.' using errcode = 'P0001';
  end if;
  if p_evento_id is not null then
    if v_lancamento.situacao = 'recusado' then
      raise exception 'Esta despesa foi recusada pelo presidente: não entra no evento.' using errcode = 'P0001';
    end if;
    -- a mesma regra de registrar_pagamento_exclusivo: uma origem por lançamento
    if v_lancamento.cobranca_id is not null or v_lancamento.transferencia_id is not null
       or exists (select 1 from public.credencial_modelos where exclusivo_lancamento_id = p_lancamento_id)
       or exists (select 1 from public.patrimonio_itens where lancamento_id = p_lancamento_id) then
      raise exception 'Este lançamento já tem outra origem (contribuição, transferência, modelo exclusivo ou patrimônio): não entra no evento. Ligue só o que foi lançado no Caixa.'
        using errcode = 'P0001';
    end if;
    select * into v_evento from public.eventos where id = p_evento_id and arquivado_em is null;
    if not found then
      raise exception 'Evento não encontrado.' using errcode = 'P0001';
    end if;
    if v_lancamento.tipo = 'saida' and v_evento.orcamento_aprovado_em is null then
      raise exception 'Despesa do evento só depois de o orçamento ser aprovado pela assembleia.' using errcode = 'P0001';
    end if;
  end if;
  update public.lancamentos set evento_id = p_evento_id where id = p_lancamento_id;
end;
$$;


-- ---------------------------------------------------------------------
-- S4-07. O estorno da contribuição avisa quem pagou (o resto é o mesmo de 20261121090000)
-- ---------------------------------------------------------------------
create or replace function interno.lancamento_cancelado_devolve_origem()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cobranca public.cobrancas;
begin
  if new.situacao = 'cancelado' and old.situacao is distinct from 'cancelado' then
    if new.cobranca_id is not null then
      update public.cobrancas
      set situacao = 'aberta', pago_em = null, valor_pago = null, forma_pagamento = null, confirmado_por = null, confirmado_em = null,
          observacao = left('Pagamento estornado: ' || coalesce(new.motivo, ''), 500)
      where id = new.cobranca_id and situacao = 'paga'
      returning * into v_cobranca;
      if found then
        perform interno.notificar(
          array[v_cobranca.pessoa_id], 'mensalidade', 'Pagamento estornado',
          'A tesouraria estornou o pagamento '
            || case v_cobranca.tipo
                 when 'inscricao' then 'da taxa de inscrição'
                 when 'anual' then 'da anuidade ' || v_cobranca.exercicio || '/' || (v_cobranca.exercicio + 1)
                 else 'da mensalidade de ' || to_char(v_cobranca.competencia, 'MM/YYYY')
               end
            || ' (' || interno.em_reais(new.valor) || ')' || coalesce(': ' || nullif(trim(new.motivo), ''), '')
            || '. Ela voltou a ficar em aberto.',
          '/minhas-mensalidades', 'estorno:' || new.id, false, now());
      end if;
      update public.informes_pagamento
      set situacao = 'cancelado', motivo_recusa = left('Pagamento estornado pela tesouraria: ' || coalesce(new.motivo, ''), 500)
      where cobranca_id = new.cobranca_id and situacao = 'confirmado';
    end if;
    update public.credencial_modelos set exclusivo_pago_em = null, exclusivo_lancamento_id = null
    where exclusivo_lancamento_id = new.id;
    update public.patrimonio_itens set lancamento_id = null where lancamento_id = new.id;
  end if;
  return null;
end;
$$;


-- ---------------------------------------------------------------------
-- Permissões (create or replace mantém as de antes; a função nova é só de dentro)
-- ---------------------------------------------------------------------
revoke all on function interno.mes_aprovado_desde(date) from public;
revoke all on function interno.criar_conta(text, public.tipo_conta, numeric, date) from public;
revoke all on function interno.alterar_conta(uuid, text, numeric, date) from public;
revoke all on function interno.aprovacao_vale(public.conselho_meses) from public;
revoke all on function interno.ligar_lancamento_evento(uuid, uuid) from public;
revoke all on function interno.lancamento_cancelado_devolve_origem() from public;
