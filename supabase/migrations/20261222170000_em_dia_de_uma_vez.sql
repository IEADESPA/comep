-- =====================================================================
-- QUEM ESTÁ EM DIA, CALCULADO DE UMA VEZ (issues #220 e #223)
--
-- A situação das igrejas perguntava ao banco, ministro por ministro, se ele está em dia; a situação da contribuição, cobrança
-- por cobrança, se há um pagamento informado no prazo; e os números do Financeiro montavam a lista inteira, com os nomes e as
-- igrejas, só para contar quem está em atraso. Agora cada uma lê as cobranças vencidas uma vez. O resultado é o MESMO.
--
--   1. interno.cobrancas_descobertas: a regra de interno.coberta_por_informe (pergunta 23) para todas as cobranças em aberto,
--      num lugar só. É uma visão, e não uma função, para o Postgres juntar com a consulta de quem usa. Ela não olha o dia: quem
--      usa diz "vencimento < current_date" dentro da própria função, como antes, e a regra do dia continua só nas funções.
--   2. interno.situacao_contribuicao é a de 20261126130300, e interno.situacao_das_igrejas, a de 20261128203000: só muda de
--      onde vem o "em dia". Quem não é da diretoria nem do Conselho Fiscal continua lendo só as próprias cobranças.
--   3. interno.numeros_do_financeiro é a de 20261121090000: só muda a conta do "em_atraso".
--   4. Dois índices em public.notificacoes para interno.situacao_dos_avisos, que não muda.
--
-- O create or replace guarda o dono, as permissões e os comentários. Nenhum dado muda, e o site de antes funciona com o banco
-- novo. Os índices ficam por último: a criação segura as gravações de avisos (a leitura não), e assim por menos tempo.
-- O teste: testes/banco/em_dia_de_uma_vez.test.ts.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. As cobranças em aberto sem pagamento informado no prazo
-- ---------------------------------------------------------------------
create view interno.cobrancas_descobertas
with (security_invoker = true)
as
select c.id, c.pessoa_id, c.vencimento, c.valor
from public.cobrancas c
where c.situacao = 'aberta' and c.arquivado_em is null
  and not exists (
    select 1 from public.informes_pagamento i
    where i.cobranca_id = c.id and i.situacao = 'pendente' and i.arquivado_em is null
      and (i.criado_em at time zone 'America/Belem')::date <= c.vencimento
  );
comment on view interno.cobrancas_descobertas is
  'As cobranças em aberto sem pagamento informado até o vencimento: a regra de interno.coberta_por_informe, para ler todas de uma vez. Quem usa compara o vencimento com o dia. Fora da API.';
revoke all on interno.cobrancas_descobertas from public, anon, authenticated;


-- ---------------------------------------------------------------------
-- 2. A situação da contribuição
-- ---------------------------------------------------------------------
create or replace function interno.situacao_contribuicao()
returns table (
  pessoa_id              uuid,
  nome                   text,
  numero_registro        integer,
  igreja                 text,
  categoria_contribuicao public.categoria_contribuicao,
  jubilado               boolean,
  cobrancas_vencidas     integer,
  valor_vencido          numeric,
  em_dia                 boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with quem as materialized (
    select (select auth.uid()) is null
           or (select interno.tenho_perfil('secretaria', 'presidencia', 'tesouraria', 'conselho_fiscal')) as ve_outros
  ),
  -- só uma das duas partes roda: as de todos, para quem vê os outros; senão, só as da própria pessoa (pelo índice)
  vencidas as (
    select c.pessoa_id, c.valor
    from interno.cobrancas_descobertas c
    where c.vencimento < current_date and (select q.ve_outros from quem q)
    union all
    select c.pessoa_id, c.valor
    from interno.cobrancas_descobertas c
    where c.vencimento < current_date and not (select q.ve_outros from quem q)
      and c.pessoa_id = (select interno.minha_pessoa_id())
  )
  select
    v.pessoa_id,
    v.nome,
    v.numero_registro,
    v.igreja,
    v.categoria_contribuicao,
    v.jubilado,
    coalesce(e.vencidas, 0),
    coalesce(e.valor_vencido, 0),
    coalesce(e.vencidas, 0) = 0
  from public.vw_associados v
  left join (
    select x.pessoa_id, count(*)::integer as vencidas, sum(x.valor) as valor_vencido
    from vencidas x
    group by x.pessoa_id
  ) e on e.pessoa_id = v.pessoa_id
  where v.situacao = 'ativo'
    and (
      (select auth.uid()) is null
      or v.pessoa_id = (select interno.minha_pessoa_id())
      or (select interno.tenho_perfil('secretaria', 'presidencia'))
      or (
        (select interno.tenho_perfil('tesouraria', 'conselho_fiscal'))
        and (
          exists (select 1 from public.cobrancas c where c.pessoa_id = v.pessoa_id)
          or exists (select 1 from public.informes_pagamento i where i.pessoa_id = v.pessoa_id)
          or exists (select 1 from public.planos_contribuicao pc where pc.pessoa_id = v.pessoa_id)
        )
      )
    );
$$;


-- ---------------------------------------------------------------------
-- 3. A situação das igrejas
-- ---------------------------------------------------------------------
create or replace function interno.situacao_das_igrejas()
returns table (
  igreja_id            uuid,
  situacao             jsonb,
  ministros            integer,
  ministros_em_dia     integer,
  filiais              integer,
  documentos_pendentes integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência veem a situação das igrejas.' using errcode = '42501';
  end if;
  return query
  select g.id,
         interno.situacao_igreja(g.id),
         coalesce(m.ministros, 0),
         coalesce(m.em_dia, 0),
         (select count(*)::integer from public.igreja_filiais f where f.igreja_id = g.id and f.arquivado_em is null),
         (select count(*)::integer from public.igreja_documentos d
          where d.igreja_id = g.id and d.arquivado_em is null and d.situacao = 'pendente')
  from public.igrejas g
  left join (
    select v.igreja_id as da_igreja,
           count(*)::integer as ministros,
           (count(*) filter (where atrasado.pessoa_id is null))::integer as em_dia
    from public.vinculos_igreja v
    join public.associados a on a.pessoa_id = v.pessoa_id and a.arquivado_em is null and a.situacao = 'ativo'
    left join (
      select distinct c.pessoa_id from interno.cobrancas_descobertas c where c.vencimento < current_date
    ) atrasado on atrasado.pessoa_id = v.pessoa_id
    where v.fim is null and v.arquivado_em is null
    group by v.igreja_id
  ) m on m.da_igreja = g.id
  where g.arquivado_em is null;
end;
$$;


-- ---------------------------------------------------------------------
-- 4. Os números do Financeiro
-- ---------------------------------------------------------------------
create or replace function interno.numeros_do_financeiro()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_exercicio integer := interno.exercicio_de(current_date);
  v_saldo numeric;
  v_contribuicoes jsonb;
  v_recebido numeric;
  v_informes jsonb;
  v_despesas jsonb;
  v_atraso integer;
begin
  if not (select interno.tenho_perfil('tesouraria', 'presidencia', 'conselho_fiscal')) then
    raise exception 'Só a tesouraria, a presidência e o Conselho Fiscal veem os números do financeiro.' using errcode = '42501';
  end if;

  select coalesce(sum(saldo), 0) into v_saldo from public.vw_saldos_contas;

  -- o recebido: as entradas do caixa ligadas às cobranças do exercício
  select coalesce(round(sum(l.valor), 2), 0) into v_recebido
  from public.lancamentos l
  join public.cobrancas c on c.id = l.cobranca_id
  where l.situacao = 'efetivado' and l.arquivado_em is null and c.exercicio = v_exercicio and c.arquivado_em is null;

  select jsonb_build_object(
    'previsto',  coalesce(round(sum(valor), 2), 0),
    'recebido',  v_recebido,
    'em_aberto', coalesce(round(sum(valor) filter (where situacao = 'aberta' and vencimento < current_date), 2), 0)
  )
  into v_contribuicoes
  from public.cobrancas
  where exercicio = v_exercicio and situacao <> 'cancelada' and arquivado_em is null;

  select jsonb_build_object('quantidade', count(*), 'valor', coalesce(round(sum(valor), 2), 0))
  into v_informes
  from public.informes_pagamento
  where situacao = 'pendente' and arquivado_em is null;

  select jsonb_build_object('quantidade', count(*), 'valor', coalesce(round(sum(valor), 2), 0))
  into v_despesas
  from public.lancamentos
  where situacao = 'aguardando_autorizacao' and arquivado_em is null;

  -- o mesmo que contar os que não estão em dia na vw_situacao_contribuicao, sem montar os nomes e as igrejas: quem deve tem
  -- cobrança, e por isso a tesouraria, o Conselho Fiscal e a presidência contam as mesmas pessoas
  select count(*) into v_atraso
  from public.associados a
  where a.arquivado_em is null and a.situacao = 'ativo'
    and exists (select 1 from interno.cobrancas_descobertas c where c.pessoa_id = a.pessoa_id and c.vencimento < current_date);

  return jsonb_build_object(
    'exercicio', v_exercicio,
    'saldo', round(v_saldo, 2),
    'contribuicoes', v_contribuicoes,
    'em_atraso', v_atraso,
    'para_conferir', v_informes,
    'despesas_esperando', v_despesas
  );
end;
$$;


-- ---------------------------------------------------------------------
-- 5. A situação dos avisos: a contagem dos 7 dias e a data do último envio
-- ---------------------------------------------------------------------
create index notificacoes_criado_em on public.notificacoes (criado_em);
create index notificacoes_ultimo_envio on public.notificacoes (push_enviado_em) where push_enviado_em is not null;
