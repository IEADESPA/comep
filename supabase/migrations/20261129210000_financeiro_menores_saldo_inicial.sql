-- =====================================================================
-- FASE 5.5 — OS MENORES DO PORTÃO DO FINANCEIRO (o saldo inicial, 29/11/2026)
--
-- Decisão do presidente (29/11/2026): todas as contas começam zeradas, o saldo negativo não é aceito e, depois do
-- primeiro lançamento, o saldo inicial não muda. Sobre a migração 20261129200000:
-- M-2. O lançamento cancelado ou recusado não entra no saldo e não volta (interno.proteger_lancamento): não tranca
--   mais o saldo inicial. O lançamento feito por engano e cancelado deixa a tesouraria acertar o saldo. O que espera a
--   autorização do presidente continua trancando (ele ainda pode valer).
-- M-3. A recusa pelo mês aprovado pelo Conselho Fiscal diz o motivo de verdade: ou a conta já existia nesses meses (o
--   saldo dela não muda mais; a correção é um lançamento de ajuste no Caixa), ou a data nova cai dentro deles (use uma
--   data depois). A regra é a mesma.
-- M-7. O saldo infinito ou grande demais para a conta (até R$ 9.999.999.999,99) dá a mensagem, não o erro do banco.
--
-- Só troca as duas funções (create or replace mantém as permissões, repetidas no fim); nada se apaga.
-- =====================================================================

-- O saldo inicial que a conta aceita: um número, não negativo e que cabe na coluna numeric(12, 2). Nulo quando aceita;
-- senão, a mensagem da recusa.
create function interno.recusa_do_saldo_inicial(p_saldo_inicial numeric, p_saldo_inicial_em date)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_saldo_inicial is null or p_saldo_inicial = 'NaN'::numeric or p_saldo_inicial_em is null
      or p_saldo_inicial_em > current_date
      then 'Informe o saldo inicial (pode ser zero) e a data dele (não futura).'
    when p_saldo_inicial < 0 then 'O saldo inicial não pode ser negativo.'
    when round(p_saldo_inicial, 2) >= 10000000000 then 'O saldo inicial é grande demais: o máximo é R$ 9.999.999.999,99.'
  end;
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
  v_recusa   text := interno.recusa_do_saldo_inicial(p_saldo_inicial, p_saldo_inicial_em);
  v_id       uuid;
begin
  if not (select interno.tenho_perfil('tesouraria', 'presidencia')) then
    raise exception 'Só a tesouraria ou a presidência criam contas.' using errcode = '42501';
  end if;
  if coalesce(trim(p_nome), '') = '' or p_tipo is null then
    raise exception 'Informe o nome e o tipo da conta.' using errcode = 'P0001';
  end if;
  if v_recusa is not null then
    raise exception '%', v_recusa using errcode = 'P0001';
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
  v_recusa   text := interno.recusa_do_saldo_inicial(p_saldo_inicial, p_saldo_inicial_em);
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
  if v_recusa is not null then
    raise exception '%', v_recusa using errcode = 'P0001';
  end if;
  if (round(p_saldo_inicial, 2), p_saldo_inicial_em) is distinct from (v_conta.saldo_inicial, v_conta.saldo_inicial_em) then
    if v_limite is not null and least(p_saldo_inicial_em, v_conta.saldo_inicial_em) <= v_limite then
      raise exception 'O saldo inicial desta conta faz parte de um período já fechado na prestação de contas (até %): não muda mais.',
        to_char(v_limite, 'DD/MM/YYYY') using errcode = 'P0001';
    end if;
    -- M-2: o cancelado e o recusado não entram no saldo nem voltam; o que espera a autorização ainda pode valer
    if exists (select 1 from public.lancamentos
               where conta_id = p_conta_id and arquivado_em is null and situacao not in ('cancelado', 'recusado')) then
      raise exception 'A conta "%" já tem lançamentos: o saldo inicial não muda mais. Para corrigir o saldo, faça um lançamento de ajuste no Caixa (a saída espera a autorização do presidente).',
        v_conta.nome using errcode = 'P0001';
    end if;
    -- a conta com saldo zero que só troca a data não muda o saldo de nenhum mês
    if round(p_saldo_inicial, 2) <> 0 or v_conta.saldo_inicial <> 0 then
      -- M-3: o motivo de verdade, em cada caso
      v_aprovado := interno.mes_aprovado_desde(v_conta.saldo_inicial_em);
      if v_aprovado is not null then
        raise exception 'O Conselho Fiscal já aprovou as contas até %, e esta conta já existia nesses meses (desde %): o saldo inicial dela não muda mais. Para corrigir o saldo, faça um lançamento de ajuste no Caixa (a saída espera a autorização do presidente).',
          to_char(v_aprovado, 'MM/YYYY'), to_char(v_conta.saldo_inicial_em, 'DD/MM/YYYY') using errcode = 'P0001';
      end if;
      v_aprovado := interno.mes_aprovado_desde(p_saldo_inicial_em);
      if v_aprovado is not null then
        raise exception 'O Conselho Fiscal já aprovou as contas até %: o saldo inicial não pode ter data nesses meses. Use uma data a partir de %.',
          to_char(v_aprovado, 'MM/YYYY'), to_char((v_aprovado + interval '1 month')::date, 'DD/MM/YYYY') using errcode = 'P0001';
      end if;
    end if;
  end if;
  update public.contas_financeiras
  set nome = trim(p_nome), saldo_inicial = round(p_saldo_inicial, 2), saldo_inicial_em = p_saldo_inicial_em
  where id = p_conta_id;
end;
$$;


-- ---------------------------------------------------------------------
-- Permissões (as mesmas de 20261112210000; a função nova é só de dentro)
-- ---------------------------------------------------------------------
revoke all on function interno.recusa_do_saldo_inicial(numeric, date) from public;
revoke all on function interno.criar_conta(text, public.tipo_conta, numeric, date) from public;
revoke all on function interno.alterar_conta(uuid, text, numeric, date) from public;
grant execute on function interno.criar_conta(text, public.tipo_conta, numeric, date) to authenticated;
grant execute on function interno.alterar_conta(uuid, text, numeric, date) to authenticated;
