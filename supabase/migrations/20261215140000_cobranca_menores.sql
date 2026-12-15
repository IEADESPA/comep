-- Os menores do portão da cobrança automática (issue #144; o portão de 09/12/2026). Duas regras do presidente, que até
-- aqui só valiam no instante da liberação, passam a valer também depois dela:
--   * M1: nada é cobrado sem o valor aprovado em assembleia, com a data e a ata. O valor de mensalidade ou de anuidade
--     lançado sem a assembleia não é cobrado: vale o último aprovado (sem nenhum, nada nasce), até a tesouraria informar
--     a assembleia. O aviso do reajuste (a 10.13, issue #136) continua mostrando o valor novo e dizendo que ela falta;
--   * M3, M4 e M5: nenhuma mensalidade nasce vencida, seja qual for o dia em que se gera. A geração passa a saber esse
--     dia: o mês que já venceu nele não nasce, mesmo com o dia de vencimento mudado depois da liberação (M3) ou com a
--     rotina parada no dia do vencimento (M5); e o anual inteiro de quem chega depois da AGO vence com a primeira
--     mensalidade, como na liberação (M4; a R1 da rodada 42).
-- Na troca de plano nada muda: quem escolhe o anual e volta ao mensal continua devendo os meses que já devia.
-- O M2 (a ata só de quebra de linha) e o texto fixo da tela (M8) já foram resolvidos na #135 e na #136.
-- A volta (o plano de volta do PR): cada função recriada volta à versão de antes, letra por letra; saem as funções
-- novas e a coluna.


-- ---------------------------------------------------------------------
-- 1. O valor que a cobrança pode usar (M1): a regra única da geração, da troca de plano, da prévia da liberação e das
--    telas. Antes da liberação, todo valor conta (nada é cobrado, e a própria liberação só abre com a assembleia em cada
--    um). A taxa de inscrição e o jubilado ficam fora da regra, como na trava da liberação
-- ---------------------------------------------------------------------
alter table public.valores_contribuicao add column assembleia_informada_em timestamptz;
comment on column public.valores_contribuicao.assembleia_informada_em is
  'Quando a assembleia foi informada num valor já lançado sem ela (o "só informar"). Nulo: o valor já nasceu com ela, ou '
  'ainda não a tem.';

create function interno.valor_conta(p_categoria public.categoria_contribuicao, p_tipo public.tipo_valor,
                                    p_aprovado_em_assembleia date, p_ata text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_tipo = 'inscricao' or p_categoria = 'jubilado' or interno.tem_assembleia(p_aprovado_em_assembleia, p_ata)
      or exists (select 1 from public.config_financeiro c where c.id and c.cobranca_automatica_desde is null);
$$;
comment on function interno.valor_conta(public.categoria_contribuicao, public.tipo_valor, date, text) is
  'Um valor pode ser cobrado? Depois da liberação, a mensalidade e a anuidade só com a data da assembleia e a ata '
  '(interno.tem_assembleia). A taxa de inscrição, o jubilado e tudo antes da liberação: sempre.';

create or replace function interno.valor_vigente(p_categoria public.categoria_contribuicao, p_tipo public.tipo_valor, p_data date)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select v.valor
  from public.valores_contribuicao v
  where v.categoria = p_categoria and v.tipo = p_tipo and v.vigente_desde <= p_data and v.arquivado_em is null
    and interno.valor_conta(v.categoria, v.tipo, v.aprovado_em_assembleia, v.ata)
  order by v.vigente_desde desc, v.criado_em desc
  limit 1;
$$;
comment on function interno.valor_vigente(public.categoria_contribuicao, public.tipo_valor, date) is
  'O valor que a cobrança usa num dia: o de vigência mais recente entre os que podem ser cobrados (interno.valor_conta). '
  'O lançado mais recente, com ou sem a assembleia, é o de interno.valor_vigente_linha (o aviso do reajuste).';

-- O valor que a cobrança usou quando nasceu (para refazer a conta do anual pela história): o de
-- interno.valor_vigente_no_instante, só entre os que já tinham a assembleia naquele instante
create function interno.valor_cobrado_no_instante(p_categoria public.categoria_contribuicao, p_tipo public.tipo_valor,
                                                  p_data date, p_instante timestamptz)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select v.valor
  from public.valores_contribuicao v
  where v.categoria = p_categoria and v.tipo = p_tipo and v.vigente_desde <= p_data
    and v.criado_em <= p_instante and (v.arquivado_em is null or v.arquivado_em > p_instante)
    and interno.valor_conta(v.categoria, v.tipo, v.aprovado_em_assembleia, v.ata)
    and (v.assembleia_informada_em is null or v.assembleia_informada_em <= p_instante)
  order by v.vigente_desde desc, v.criado_em desc
  limit 1;
$$;
comment on function interno.valor_cobrado_no_instante(public.categoria_contribuicao, public.tipo_valor, date, timestamptz) is
  'O valor que a cobrança nascida num instante usou num mês: sem o que foi lançado, aprovado ou arquivado depois.';

-- o comep-teste já está liberado e tem os valores do começo sem a assembleia: eles ganham uma, de mentira. Na produção
-- (a linha do ambiente sem o "de teste"), nada muda
update public.valores_contribuicao v
set aprovado_em_assembleia = '2026-03-21', ata = 'Ata de teste (de mentira)'
where coalesce((select a.de_teste from interno.ambiente a where a.id), false)
  and not interno.tem_assembleia(v.aprovado_em_assembleia, v.ata);

-- "Em vigor" nas telas é o valor que a cobrança usa
create or replace view public.vw_valores_vigentes
with (security_invoker = true)
as
select distinct on (categoria, tipo)
  id, categoria, tipo, valor, vigente_desde, aprovado_em_assembleia, ata, observacao
from public.valores_contribuicao
where arquivado_em is null
  and vigente_desde <= current_date
  and interno.valor_conta(categoria, tipo, aprovado_em_assembleia, ata)
order by categoria, tipo, vigente_desde desc, criado_em desc;


-- ---------------------------------------------------------------------
-- 2. O "só informar" guarda quando a assembleia foi informada (o resto igual à 20261210090000, letra por letra)
-- ---------------------------------------------------------------------
create or replace function interno.informar_assembleia_dos_valores(p_ids uuid[], p_data date, p_ata text, p_hoje date)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ata        text := nullif(btrim(coalesce(p_ata, ''), E' \t\r\n ​‌‍⁠﻿'), '');
  v_pedidos    integer;
  v_achados    integer;
  v_ja_tem     integer;
  v_informados integer;
begin
  if not (select interno.tenho_perfil('tesouraria', 'presidencia')) then
    raise exception 'Só a tesouraria ou a presidência informam a assembleia dos valores.' using errcode = '42501';
  end if;
  if p_data is null then
    raise exception 'Informe a data da assembleia que aprovou os valores.' using errcode = 'P0001';
  end if;
  if p_data > p_hoje then
    raise exception 'A data da assembleia não pode ser depois de hoje.' using errcode = 'P0001';
  end if;
  if p_data < date '1900-01-01' then
    raise exception 'Confira a data da assembleia: ela está antiga demais.' using errcode = 'P0001';
  end if;
  if not interno.tem_assembleia(p_data, v_ata) then
    raise exception 'Informe a ata da assembleia (o número ou a referência).' using errcode = 'P0001';
  end if;
  if length(v_ata) > 200 then
    raise exception 'A ata tem no máximo 200 caracteres.' using errcode = 'P0001';
  end if;
  select count(distinct i)::integer into v_pedidos from unnest(p_ids) as i where i is not null;
  if v_pedidos = 0 then
    raise exception 'Escolha ao menos um valor.' using errcode = 'P0001';
  end if;
  -- um ato só: as linhas travadas; o valor arquivado, o que não existe ou o que já tem a assembleia recusam tudo
  select count(*)::integer,
         count(*) filter (where interno.tem_assembleia(vc.aprovado_em_assembleia, vc.ata))::integer
  into v_achados, v_ja_tem
  from (
    select vc.aprovado_em_assembleia, vc.ata
    from public.valores_contribuicao vc
    where vc.id = any (p_ids) and vc.arquivado_em is null
    for update
  ) vc;
  if v_achados <> v_pedidos then
    raise exception 'Um dos valores escolhidos não existe ou foi arquivado: nada foi informado.' using errcode = 'P0001';
  end if;
  if v_ja_tem > 0 then
    raise exception 'Um dos valores escolhidos já tem a assembleia: para mudar, arquive e lance de novo. Nada foi informado.'
      using errcode = 'P0001';
  end if;
  update public.valores_contribuicao vc
  set aprovado_em_assembleia = p_data, ata = v_ata, assembleia_informada_em = now()
  where vc.id = any (p_ids) and vc.arquivado_em is null;
  get diagnostics v_informados = row_count;
  return v_informados;
end;
$$;


-- ---------------------------------------------------------------------
-- 3. O anual em aberto mês a mês: a parte da geração usa o valor que a cobrança usou (o resto igual à 20261210090000)
-- ---------------------------------------------------------------------
create or replace function interno.anual_mes_a_mes(p_cobranca_id uuid, p_vigente_desde date, p_a_partir_de date)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select round(sum(coalesce(
           -- (3) o reajuste previsto: do mês escolhido em diante, nos meses que o valor escolhido governa hoje
           case when p_vigente_desde is not null and m.mes >= p_a_partir_de and agora.vigente_desde = p_vigente_desde
                then agora.valor end,
           -- (2) o último reajuste da cobrança que alcançou o mês: do mês dele em diante, se o mês era do seu valor
           (select cr.anual_novo
            from public.cobrancas_reajustadas cr
            join public.reajustes_cobrancas r on r.id = cr.reajuste_id and r.arquivado_em is null
            where cr.cobranca_id = c.id and cr.arquivado_em is null and cr.anual_novo is not null
              and m.mes >= r.a_partir_de
              and (interno.valor_vigente_no_instante(c.categoria, 'anual', m.mes, r.criado_em)).vigente_desde = r.vigente_desde
            order by r.criado_em desc, r.id desc
            limit 1),
           -- (1) a geração: o anual que a cobrança usou no mês quando nasceu (o aprovado até ali, M1)
           interno.valor_cobrado_no_instante(c.categoria, 'anual', m.mes, c.criado_em),
           -- uma cobrança de antes de qualquer valor lançado: o de hoje
           agora.valor
         )) / 12.0, 2)
  from public.cobrancas c
  cross join lateral unnest(interno.meses_do_anual(c)) m (mes)
  cross join lateral interno.valor_vigente_linha(c.categoria, 'anual', m.mes) agora
  where c.id = p_cobranca_id and c.tipo = 'anual';
$$;


-- ---------------------------------------------------------------------
-- 4. A geração sabe o dia em que gera (M3, M4 e M5; o resto igual à 20261210090000). Sem o dia, como antes: é a volta do
--    anual para o mensal (interno.escolher_plano), em que os meses já vencidos continuam devidos
-- ---------------------------------------------------------------------
drop function interno.gerar_cobrancas_pessoa(uuid, integer);
create function interno.gerar_cobrancas_pessoa(p_pessoa_id uuid, p_exercicio integer, p_hoje date default null)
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
  -- o primeiro mês que ainda não venceu no dia em que se gera (nulo sem o dia: a volta do anual para o mensal)
  v_de_hoje     date := interno.primeiro_mes_que_nasce(p_hoje);
  v_meses       date[];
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
    -- só os meses que faltam, cada um por 1/12 do anual em vigor nele (o I1 do portão do reajuste: depois de um valor
    -- novo no meio do exercício, o anual já nasce nele). A prévia da liberação faz esta mesma conta
    -- o mês que já venceu no dia em que se gera também fica de fora (M3 e M5), menos na volta da jubilação desfeita
    if not exists (
      select 1 from public.cobrancas c
      where c.pessoa_id = p_pessoa_id and c.exercicio = p_exercicio and c.cancelada_como = 'jubilado' and c.arquivado_em is null
    ) then
      v_primeiro := greatest(v_primeiro, v_de_hoje);
    end if;
    if v_primeiro > make_date(p_exercicio + 1, 3, 1) then
      return 0; -- o exercício inteiro já venceu
    end if;
    v_meses := interno.meses_ate_marco(v_primeiro, p_exercicio);
    if not exists (
      select 1 from public.cobrancas c
      where c.pessoa_id = p_pessoa_id and c.exercicio = p_exercicio and c.tipo in ('mensal', 'anual')
        and (c.situacao <> 'cancelada' or (c.tipo = 'anual' and c.cancelada_como = 'manual'))
        and c.arquivado_em is null
    ) then
      insert into public.cobrancas (pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor, observacao,
                                    meses_do_anual)
      values (p_pessoa_id, p_exercicio, 'anual', v_primeiro,
              -- na AGO; se ela já passou no dia em que se gera, com a primeira mensalidade (M4, como na liberação, R1)
              case when v_primeiro = v_inicio
                   then interno.vencimento_anual_liberada_em(p_exercicio, coalesce(p_hoje, v_config.cobranca_automatica_desde))
                   else v_primeiro + (v_config.dia_vencimento_mensal - 1) end,
              v_assoc.categoria_contribuicao,
              interno.anual_dos_meses(v_assoc.categoria_contribuicao, v_meses),
              case when cardinality(v_meses) < 12 then 'Anual proporcional: ' || cardinality(v_meses) || ' meses (até março).' end,
              v_meses);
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
    -- nenhuma mensalidade nasce vencida, seja qual for o dia em que se gera (M3 e M5); a que a jubilação desfeita tinha
    -- cancelado não nasce: volta
    continue when v_competencia < v_de_hoje and not exists (
      select 1 from public.cobrancas c
      where c.pessoa_id = p_pessoa_id and c.tipo = 'mensal' and c.competencia = v_competencia
        and c.cancelada_como = 'jubilado' and c.arquivado_em is null
    );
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
comment on function interno.gerar_cobrancas_pessoa(uuid, integer, date) is
  'Gera o que faltar no exercício para um associado ativo. O p_hoje é o dia em que se gera: nada nasce vencido nele (a '
  'rotina, a liberação e o "Gerar agora" o passam). Nulo: os meses já vencidos também voltam (a troca do anual pelo mensal).';


-- ---------------------------------------------------------------------
-- 5. Os três que geram passam o dia: a rotina, a liberação e o botão (o resto igual, letra por letra)
-- ---------------------------------------------------------------------
create or replace function interno.rodar_cobrancas(p_agora timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hoje      date := interno.hoje_comep(p_agora);
  -- só o exercício de hoje: ele começou em 1º de abril (nunca o seguinte antecipado; o B5 do portão)
  v_exercicio integer := interno.exercicio_de(interno.hoje_comep(p_agora));
  v_pessoa    uuid;
  v_total     integer := 0;
  v_falharam  uuid[] := '{}';
begin
  -- a mesma trava do botão, antes das travas por pessoa: um espera o outro terminar (sem a trava em cruz)
  perform pg_advisory_xact_lock(hashtext('comep: gerar cobranças'));

  -- a espera da AGO: sem a liberação, nada; liberada, só do dia dela em diante (o dia, não o início do exercício)
  if not interno.cobranca_liberada(v_hoje) then
    return 0;
  end if;

  for v_pessoa in
    select a.pessoa_id from public.associados a
    where a.arquivado_em is null and a.situacao = 'ativo'
    order by a.numero_registro
  loop
    -- cada associado na sua própria subtransação: a falha de um não desfaz nem para os outros
    begin
      v_total := v_total + interno.gerar_cobrancas_pessoa(v_pessoa, v_exercicio, v_hoje);
    exception when others then
      v_falharam := v_falharam || v_pessoa;
    end;
  end loop;

  -- o aviso só quando criou: um por dia (a chave tem o dia)
  if v_total > 0 then
    perform interno.notificar(
      interno.quem_cuida_das_cobrancas(), 'mensalidade', 'Cobranças novas geradas',
      'O sistema gerou sozinho ' || v_total || case when v_total = 1 then ' cobrança nova' else ' cobranças novas' end
        || ' (exercício ' || v_exercicio || '/' || (v_exercicio + 1) || '). Confira em Financeiro › Contribuições › Cobranças do ano.',
      '/financeiro/contribuicoes/cobrancas', 'cobrancas-geradas:' || to_char(v_hoje, 'YYYY-MM-DD'));
  end if;

  -- a falha: só o número (nenhum nome nem a mensagem do erro, que pode trazer dado)
  if cardinality(v_falharam) > 0 then
    perform interno.notificar(
      interno.pessoas_com_perfil(array['admin_tecnico']::public.perfil_acesso[]) || interno.quem_cuida_das_cobrancas(),
      'recado', 'A rotina das cobranças falhou',
      'A rotina das cobranças não conseguiu gerar as de ' || cardinality(v_falharam)
        || case when cardinality(v_falharam) = 1 then ' associado' else ' associados' end
        || ' hoje. Os outros foram gerados. O administrador técnico confere; enquanto isso, "Gerar agora" tenta de novo.',
      '/financeiro/contribuicoes/cobrancas', 'cobrancas-falhou:' || to_char(v_hoje, 'YYYY-MM-DD'));
  end if;

  return v_total;
end;
$$;

create or replace function interno.liberar_cobranca_automatica(p_hoje date)
returns date
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_desde          date;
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
  -- a trava (R2 da rodada 42): cada valor que a cobrança vai usar (interno.valores_da_liberacao, o mesmo conjunto que a
  -- tela mostra) aprovado pela assembleia (a data e a ata); sem nenhum, também não
  select count(*)::integer, count(*) filter (where v.sem_assembleia)::integer
  into v_em_vigor, v_sem_assembleia
  from interno.valores_da_liberacao(p_hoje) v;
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
    perform interno.gerar_cobrancas_pessoa(v_pessoa, interno.exercicio_de(p_hoje), p_hoje);
  end loop;
  return p_hoje;
end;
$$;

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
    v_total := v_total + interno.gerar_cobrancas_pessoa(v_pessoa, p_exercicio, interno.hoje_comep());
  end loop;
  return v_total;
end;
$$;


-- ---------------------------------------------------------------------
-- 6. Mexer na AGO não puxa o vencimento do anual para antes do dia em que ele nasceu (M4; o resto igual à 20261114160000)
-- ---------------------------------------------------------------------
create or replace function interno.acertar_vencimento_anual()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.cobrancas c
  set vencimento = interno.vencimento_anual(c.exercicio)
  where c.tipo = 'anual' and c.situacao = 'aberta' and c.arquivado_em is null
    and c.competencia = make_date(c.exercicio, 4, 1)
    and c.exercicio in (interno.exercicio_de((old.inicio at time zone 'America/Belem')::date),
                        interno.exercicio_de((new.inicio at time zone 'America/Belem')::date))
    and c.vencimento is distinct from interno.vencimento_anual(c.exercicio)
    -- o anual de quem chegou depois da AGO venceu com a primeira mensalidade (M4): mexer nela não o puxa para antes do
    -- dia em que ele nasceu
    and not (interno.vencimento_anual(c.exercicio) < (c.criado_em at time zone 'America/Belem')::date
             and c.vencimento >= (c.criado_em at time zone 'America/Belem')::date);
  return null;
end;
$$;


-- ---------------------------------------------------------------------
-- 7. Permissões: as funções novas são internas. Só interno.valor_conta é de quem tem login: a view dos valores em vigor
--    a chama com o papel de quem consulta (ela só diz se um valor pode ser cobrado)
-- ---------------------------------------------------------------------
revoke all on function interno.valor_conta(public.categoria_contribuicao, public.tipo_valor, date, text) from public, anon;
grant execute on function interno.valor_conta(public.categoria_contribuicao, public.tipo_valor, date, text) to authenticated;
revoke all on function interno.valor_cobrado_no_instante(public.categoria_contribuicao, public.tipo_valor, date, timestamptz) from public, anon, authenticated;
revoke all on function interno.gerar_cobrancas_pessoa(uuid, integer, date) from public, anon, authenticated;
