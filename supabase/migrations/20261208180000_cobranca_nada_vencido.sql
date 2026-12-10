-- =====================================================================
-- Onda 1, entrega 1: as respostas do presidente às perguntas do PR da cobrança automática (rodada 41, 08/12/2026), a
-- tela da liberação revista (10.12, rodada 42, R1 e R2, aprovadas em 09/12/2026) e as perguntas 3 e 4 (09/12/2026)
--
-- A 20261208090000 e a 20261208090100 já estão no comep-teste e não mudam no lugar: as mudanças vêm aqui.
--
--   * a AGO NÃO tem data fixa (pode ser no começo de abril, ou uma AGE em março com efeito em abril): a liberação perde
--     o piso de 29/04/2027. Continua um ato da tesouraria ou da presidência, uma vez só (a primeira data vale), com a
--     auditoria. No lugar do piso, a trava (R2): ela só abre quando cada valor de mensalidade e de anuidade que a
--     cobrança vai usar (das categorias que pagam: o que vale no início do exercício do primeiro mês que nasce, pelo
--     qual o anual é cobrado, e os que entram em vigor depois) tem a data da assembleia que o aprovou e a ata; sem
--     nenhum, também não. Uma AGE em 01/03 com os valores desde 01/04 libera já em março. Os textos deixam de citar a
--     data da AGO;
--   * NENHUMA mensalidade nasce vencida: na liberação, a que já venceu não é gerada (liberada até 10/04, as 12;
--     liberada em 29/04/2027, abril, que venceu em 10/04, não nasce: 11, a primeira vencendo em 10/05). A que vence no
--     próprio dia da liberação ainda não venceu: nasce. Isso substitui a regra da 20261208090000, em que abril nascia
--     vencendo em 10/05 (a `interno.vencimento_depois_da_liberacao` sai). Nos anos seguintes nada muda: abril nasce em
--     1º de abril, vencendo no dia 10;
--   * o anual cobre os mesmos meses que nasceriam no mensal (R1): na liberação no meio do exercício, ele é proporcional
--     (11/12, como o de quem entra no meio, a pergunta 18) e vence com a primeira mensalidade que nasce. O anual inteiro
--     (a liberação até o vencimento de abril) vence na AGO, como sempre, mas nunca antes do dia da liberação: com a AGO
--     em 03/04 e a liberação em 05/04, vence em 10/04. Só o exercício da liberação; os outros, o vencimento de sempre;
--   * o "Gerar agora" continua esperando a liberação (resposta 1), uma pessoa basta (resposta 3) e a liberação é uma
--     vez só, com a rotina seguindo sozinha nos anos seguintes (resposta 4). O reajuste no meio do ano é a issue #136;
--   * a liberação GERA NA HORA as cobranças do exercício do dia (a pergunta 3 de 09/12/2026): liberada no dia do
--     vencimento, o mês nasce vencendo nesse dia, sem esperar a rotina da madrugada (que o faria nascer vencido). É um
--     ato só: grava o dia e gera na mesma transação; se a geração falhar, nada é liberado. Pega antes a trava da rotina e
--     do botão e percorre os associados na mesma ordem;
--   * o associado cadastrado DEPOIS da liberação, mesmo com a admissão antiga, é cobrado só a partir do cadastro, sem
--     nenhuma mensalidade vencida (a pergunta 4 de 09/12/2026): a primeira mensalidade é a que vence depois do dia do
--     cadastro (associados.criado_em, em Parauapebas; a rotina só gera na madrugada seguinte). O anual cobre os mesmos
--     meses.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. O primeiro mês que nasce, liberada num dia: o primeiro cuja mensalidade ainda não venceu nesse dia (nula sem o dia)
-- ---------------------------------------------------------------------
create function interno.primeiro_mes_que_nasce(p_liberacao date)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select case when p_liberacao <= date_trunc('month', p_liberacao)::date + (c.dia_vencimento_mensal - 1)
              then date_trunc('month', p_liberacao)::date
              else (date_trunc('month', p_liberacao) + interval '1 month')::date end
  from public.config_financeiro c
  where c.id and p_liberacao is not null;
$$;
comment on function interno.primeiro_mes_que_nasce(date) is
  'O primeiro mês cuja mensalidade ainda não venceu no dia da liberação: o que já venceu não nasce (nenhuma mensalidade '
  'nasce vencida; rodada 41, 08/12/2026). Liberada até o dia 10, o próprio mês; depois, o seguinte. Nula sem o dia.';


-- ---------------------------------------------------------------------
-- 2. A liberação: sem o piso de data (a AGO não tem data fixa); uma vez só, só a tesouraria ou a presidência; gera na
--    hora o exercício do dia (a pergunta 3)
-- ---------------------------------------------------------------------
create or replace function interno.liberar_cobranca_automatica(p_hoje date)
returns date
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_desde          date;
  v_desde_valor    date;
  v_em_vigor       integer;
  v_sem_assembleia integer;
  v_pessoa         uuid;
begin
  if not (select interno.tenho_perfil('tesouraria', 'presidencia')) then
    raise exception 'Só a tesouraria ou a presidência liberam a cobrança.' using errcode = '42501';
  end if;
  -- a mesma trava da rotina e do botão, antes de tudo (antes da linha da configuração e das travas por pessoa): a
  -- liberação gera, e um espera o outro terminar
  perform pg_advisory_xact_lock(hashtext('comep: gerar cobranças'));
  select c.cobranca_automatica_desde into v_desde from public.config_financeiro c where c.id for update;
  if v_desde is not null then
    return v_desde; -- a primeira liberação vale
  end if;
  -- a trava (R2 da rodada 42): os valores que a cobrança vai usar, aprovados pela assembleia (a data e a ata). São os
  -- de mensalidade e de anuidade das categorias que pagam: o que vale no início do exercício do primeiro mês que nasce
  -- (o anual é cobrado pelo valor desse dia, interno.valor_vigente) e os que entram em vigor depois dele
  v_desde_valor := make_date(interno.exercicio_de(interno.primeiro_mes_que_nasce(p_hoje)), 4, 1);
  select count(*)::integer,
         count(*) filter (where v.aprovado_em_assembleia is null or nullif(trim(v.ata), '') is null)::integer
  into v_em_vigor, v_sem_assembleia
  from (
    (select distinct on (vc.categoria, vc.tipo) vc.aprovado_em_assembleia, vc.ata
     from public.valores_contribuicao vc
     where vc.arquivado_em is null and vc.vigente_desde <= v_desde_valor
       and vc.tipo in ('mensal', 'anual') and vc.categoria <> 'jubilado'
     order by vc.categoria, vc.tipo, vc.vigente_desde desc, vc.criado_em desc)
    union all
    select vc.aprovado_em_assembleia, vc.ata
    from public.valores_contribuicao vc
    where vc.arquivado_em is null and vc.vigente_desde > v_desde_valor
      and vc.tipo in ('mensal', 'anual') and vc.categoria <> 'jubilado'
  ) v;
  if v_em_vigor = 0 or v_sem_assembleia > 0 then
    raise exception 'A cobrança só é liberada com os valores aprovados pela assembleia: cada valor de mensalidade e de anuidade, o de agora e os de depois, precisa da data da assembleia e da ata (Financeiro › Contribuições › Valores e planos).'
      using errcode = 'P0001';
  end if;
  update public.config_financeiro set cobranca_automatica_desde = p_hoje where id;
  -- na hora (a pergunta 3, 09/12/2026): o exercício do dia, pela mesma geração da rotina e do botão e na mesma ordem.
  -- Liberada no dia do vencimento, o mês nasce vencendo nesse dia, sem esperar a madrugada. Na mesma transação: se a
  -- geração falhar para alguém, nada é liberado (como o "Gerar agora")
  for v_pessoa in
    select a.pessoa_id from public.associados a
    where a.arquivado_em is null and a.situacao = 'ativo'
    order by a.numero_registro
  loop
    perform interno.gerar_cobrancas_pessoa(v_pessoa, interno.exercicio_de(p_hoje));
  end loop;
  return p_hoje;
end;
$$;
comment on function interno.liberar_cobranca_automatica(date) is
  'A liberação da cobrança, depois da AGO (decisão do presidente de 07/12/2026; a AGO não tem data fixa, rodada 41): só '
  'a tesouraria ou a presidência, uma vez só, e só com os valores que a cobrança vai usar (o que vale no início do '
  'exercício do primeiro mês que nasce e os de depois) aprovados pela assembleia (a data e a ata; R2 da rodada 42); '
  'grava o dia, gera na hora as cobranças do exercício do dia (a pergunta 3 de 09/12/2026; um ato só: se a geração '
  'falhar, nada é liberado) e devolve a data que vale (a primeira; liberar de novo não gera). Pega a trava da rotina e '
  'do botão antes de tudo. Fica na auditoria. O p_hoje existe para o teste: a API chama '
  'public.liberar_cobranca_automatica(), com o dia de hoje.';

comment on function public.liberar_cobranca_automatica() is
  'Libera a cobrança depois da AGO (só a tesouraria ou a presidência, uma vez só), com o dia de hoje em Parauapebas, e '
  'gera na hora as cobranças do exercício.';

comment on column public.config_financeiro.cobranca_automatica_desde is
  'O dia em que a cobrança foi liberada. Ela espera a AGO, que pode mudar os valores (decisão do presidente de '
  '07/12/2026). Nula: nada é gerado, nem pela rotina diária nem pelo botão "Gerar agora" (falha fechada). A tesouraria '
  'ou a presidência liberam depois da AGO, uma vez só, por public.liberar_cobranca_automatica(), que gera na hora; a '
  'API não muda a coluna direto. Na liberação, a mensalidade que já venceu não nasce (interno.primeiro_mes_que_nasce); '
  'quem é cadastrado depois dela paga só a partir do cadastro (interno.gerar_cobrancas_pessoa).';


-- ---------------------------------------------------------------------
-- 3. O anual vence na AGO que abre o exercício (como na 20261114160000); no exercício da liberação, nunca antes do
--    dia dela: aí vence com a primeira mensalidade que nasce. O gatilho que acerta o anual quando a AGO muda usa esta função
-- ---------------------------------------------------------------------
create or replace function interno.vencimento_anual(p_exercicio integer)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  with base as (
    select coalesce(
      (select min((e.inicio at time zone 'America/Belem')::date)
       from public.encontros e
       where e.tipo = 'ago' and e.arquivado_em is null and e.situacao in ('convocado', 'realizado')
         and (e.inicio at time zone 'America/Belem')::date >= make_date(p_exercicio, 4, 1)
         and (e.inicio at time zone 'America/Belem')::date < make_date(p_exercicio, 10, 1)),
      make_date(p_exercicio, 4, (select c.dia_vencimento_anual from public.config_financeiro c where c.id))
    ) as dia
  )
  select case
           when c.cobranca_automatica_desde is not null
                and p_exercicio = interno.exercicio_de(c.cobranca_automatica_desde)
                and b.dia < c.cobranca_automatica_desde
             then interno.primeiro_mes_que_nasce(c.cobranca_automatica_desde) + (c.dia_vencimento_mensal - 1)
           else b.dia
         end
  from base b
  left join public.config_financeiro c on c.id;
$$;
comment on function interno.vencimento_anual(integer) is
  'O anual vence na data da AGO que abre o exercício (pergunta 18); antes de ela ser convocada, no dia das configurações. '
  'No exercício da liberação da cobrança, nunca antes do dia dela: vence com a primeira mensalidade que nasce (rodada 41).';


-- ---------------------------------------------------------------------
-- 4. A geração de uma pessoa (o resto igual à 20261127170000): começa no primeiro mês que nasce; o vencimento é o de
--    sempre (o que já venceu na liberação não é gerado, então nada nasce vencido). Quem é cadastrado depois da
--    liberação começa no primeiro mês que vence depois do dia do cadastro (a pergunta 4)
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
  select a.pessoa_id, a.admitido_em, a.jubilado, v.categoria_contribuicao,
         (a.criado_em at time zone 'America/Belem')::date as cadastrado_em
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
  -- o primeiro mês: o do exercício, o da admissão e, na liberação, o primeiro que ainda não venceu nela. Quem é
  -- cadastrado depois da liberação (mesmo com a admissão antiga) paga só a partir do cadastro, sem nada vencido (a
  -- pergunta 4, 09/12/2026): o primeiro mês que vence DEPOIS do dia do cadastro, porque a rotina só gera na madrugada
  -- seguinte. Para quem foi cadastrado antes, esse piso nunca passa o da liberação. Sem a liberação, ele não vale (o
  -- greatest ignora o nulo)
  v_primeiro := greatest(v_inicio,
                         date_trunc('month', coalesce(v_assoc.admitido_em, v_inicio))::date,
                         coalesce(interno.primeiro_mes_que_nasce(v_config.cobranca_automatica_desde), v_inicio),
                         case when v_config.cobranca_automatica_desde is not null
                              then interno.primeiro_mes_que_nasce(v_assoc.cadastrado_em + 1) end);
  if v_primeiro > make_date(p_exercicio + 1, 3, 1) then
    return 0; -- admitido ou cadastrado depois do fim do exercício, ou o exercício inteiro venceu antes da liberação
  end if;

  -- o anual só com valor anual em vigor no exercício; sem ele (de janeiro a março de 2027), o anual escolhido antes
  -- é cobrado como mensal (I-2 do portão do bloco 14)
  v_valor := interno.valor_vigente(v_assoc.categoria_contribuicao, 'anual', v_inicio);
  if coalesce(v_plano, 'mensal') = 'anual' and v_valor is not null then
    -- o anual cobre do primeiro mês até março; admitido no meio (ou a liberação no meio, ou o cadastro depois dela) paga
    -- só os meses que faltam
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

-- A regra da 20261208090000 (abril vencendo no mês seguinte ao da liberação) sai: nada mais a usa
drop function interno.vencimento_depois_da_liberacao(date);


-- ---------------------------------------------------------------------
-- 5. O botão ("Gerar agora"): a mesma espera, sem a data da AGO no texto (o resto igual à 20261208090000)
-- ---------------------------------------------------------------------
create or replace function interno.gerar_cobrancas(p_exercicio integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total integer := 0;
  v_pessoa uuid;
begin
  if not (select interno.tenho_perfil('tesouraria', 'presidencia')) then
    raise exception 'Só a tesouraria ou a presidência geram cobranças.' using errcode = '42501';
  end if;
  -- a mesma espera da rotina: sem a liberação, nem o botão gera (resposta 1 do presidente, rodada 41)
  if not interno.cobranca_liberada(interno.hoje_comep()) then
    raise exception 'As cobranças esperam a liberação depois da AGO, que pode mudar os valores: até lá, nada é gerado, nem pelo "Gerar agora".'
      using errcode = 'P0001';
  end if;
  -- a mesma trava da rotina, antes das travas por pessoa, e a mesma ordem: sem a trava em cruz
  perform pg_advisory_xact_lock(hashtext('comep: gerar cobranças'));
  for v_pessoa in
    select a.pessoa_id from public.associados a
    where a.arquivado_em is null and a.situacao = 'ativo'
    order by a.numero_registro
  loop
    v_total := v_total + interno.gerar_cobrancas_pessoa(v_pessoa, p_exercicio);
  end loop;
  return v_total;
end;
$$;

comment on function interno.rodar_cobrancas(timestamptz) is
  'A rotina diária das cobranças (Onda 1, 07/12/2026): gera o que faltar no exercício de hoje, a partir do 1º dia dele '
  '(nunca o seguinte antecipado) para cada associado ativo, pela interno.gerar_cobrancas_pessoa, e avisa a tesouraria só '
  'quando cria. Sem a liberação depois da AGO (interno.cobranca_liberada), não gera nada; a liberação já gera o exercício '
  'na hora. Pega a trava do botão e da liberação antes de tudo. Só o dono do banco roda (o pg_cron, às 06h00 UTC). O '
  'p_agora existe para o teste.';


-- ---------------------------------------------------------------------
-- 6. Permissões: a função nova não é da API
-- ---------------------------------------------------------------------
revoke all on function interno.primeiro_mes_que_nasce(date) from public;
