-- O valor lançado depois do vencimento não cobra o mês de quem já estava isento (issue #247). Corrigida a data ou a ata de um
-- R$ 0,00 (o de antes é arquivado e o certo, lançado), um valor maior que zero que só chegava depois trazia de volta, já vencido,
-- o mês que o R$ 0,00 certo cobria. As duas regras do PROJETO.md valem juntas:
--   * quem estava isento de verdade no vencimento não passa a dever por um valor lançado depois;
--   * o R$ 0,00 lançado por engano tem volta, também dos meses vencidos, mesmo com um R$ 0,00 mais antigo em vigor: no vencimento
--     o mês era do valor maior que zero que o engano trocou ou cobriu.
-- Vale nos dois caminhos em que o mês isento volta: o da rotina diária (interno.mensalidades_que_voltam) e o do reajuste
-- (interno.ja_tinha_o_mes, também na anuidade). As duas são as da 20261223122000 e da 20261223122100, com a condição a mais; o resto
-- igual, letra por letra. Nenhuma cobrança muda aqui, e antes da liberação nada é gerado. A volta (o plano de volta do PR): as duas na
-- versão de antes, e a nova sai.

create function interno.segue_isento(p_categoria public.categoria_contribuicao, p_tipo public.tipo_valor, p_mes date, p_vencimento date)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  with recursive valores as (
    -- os que cobrem o mês, também os arquivados, com o dia em que cada um passou a contar (lançado e com a assembleia) e o em que saiu
    select v.valor, v.vigente_desde, v.criado_em,
           interno.hoje_comep(greatest(v.criado_em, v.assembleia_informada_em)) as entrou,
           coalesce(interno.hoje_comep(v.arquivado_em), 'infinity'::date) as saiu
    from public.valores_contribuicao v
    where v.categoria = p_categoria and v.tipo = p_tipo and v.vigente_desde <= p_mes
      and interno.valor_conta(v.categoria, v.tipo, v.aprovado_em_assembleia, v.ata)
  ),
  zero as (
    -- o R$ 0,00 em vigor
    select * from valores where valor = 0 and saiu = 'infinity' order by vigente_desde desc, criado_em desc limit 1
  ),
  acima as (
    -- os que valem no lugar dele: os maiores que zero e os R$ 0,00 já arquivados
    select v.* from valores v, zero z where (v.vigente_desde, v.criado_em) > (z.vigente_desde, z.criado_em)
  ),
  corrente as (
    -- de cada valor maior que zero lançado antes do vencimento, quem ficou no lugar dele ao sair: o lançado no mesmo dia, ou o que já
    -- valia por cima, também de antes do vencimento
    select a.*, a.vigente_desde as primeiro_desde, a.saiu as primeiro_saiu
    from acima a
    where a.valor > 0 and a.entrou < p_vencimento
    union
    select a.*, c.primeiro_desde, c.primeiro_saiu
    from corrente c
    join acima a on a.saiu > c.saiu
      and (a.entrou = c.saiu
           or (a.entrou < least(c.saiu, p_vencimento) and (a.vigente_desde, a.criado_em) > (c.vigente_desde, c.criado_em)))
  )
  select exists (
    select 1 from zero z
    where not exists (
      -- no vencimento, o mês era do valor maior que zero, ou do engano no lugar dele, e não do R$ 0,00
      select 1 from corrente c
      where c.saiu >= p_vencimento
        and (z.entrou < c.primeiro_saiu
             -- o R$ 0,00 lançado depois que o valor saiu é a correção: ela só devolve o mês se o valor também voltou, desde o mesmo mês
             or (c.valor > 0 and c.saiu > z.entrou
                 and date_trunc('month', c.vigente_desde) <= date_trunc('month', c.primeiro_desde)))
    )
  );
$$;
comment on function interno.segue_isento(public.categoria_contribuicao, public.tipo_valor, date, date) is
  'O mês, já vencido, segue isento? Sim, se um R$ 0,00 em vigor o cobria de verdade no vencimento: o valor maior que zero lançado (ou '
  'aprovado) do vencimento em diante não cobra. Não, se no vencimento valia um maior que zero, ou só um R$ 0,00 por engano, já arquivado, '
  'o tinha trocado ou coberto.';
revoke all on function interno.segue_isento(public.categoria_contribuicao, public.tipo_valor, date, date) from public, anon, authenticated;

create or replace function interno.mensalidades_que_voltam(p_hoje date, p_pessoa_id uuid default null)
returns table (pessoa_id uuid, exercicio integer, competencia date, vencimento date, categoria public.categoria_contribuicao, valor numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select u.pessoa_id, u.exercicio, u.competencia, u.vencimento, z.categoria, m.valor
  from (
    -- a última isenção de cada mês é a que vale
    select distinct on (c.pessoa_id, c.competencia) c.pessoa_id, c.exercicio, c.competencia, c.vencimento, c.isenta_por
    from public.cobrancas c
    where c.exercicio = interno.exercicio_de(p_hoje) and c.isenta_por is not null and c.situacao = 'cancelada' and c.arquivado_em is null
      and c.vencimento < p_hoje and (p_pessoa_id is null or c.pessoa_id = p_pessoa_id)
    order by c.pessoa_id, c.competencia, c.atualizado_em desc
  ) u
  join public.associados a on a.pessoa_id = u.pessoa_id and a.arquivado_em is null and a.situacao = 'ativo' and not a.jubilado
  join public.vw_associados v on v.id = a.id
  join public.valores_contribuicao z on z.id = u.isenta_por and z.arquivado_em is not null
  -- o mês continua isento por outro R$ 0,00? Então não volta
  cross join lateral (
    select interno.valor_vigente(z.categoria, z.tipo, u.competencia) as do_plano,
           interno.valor_vigente(z.categoria, 'mensal', u.competencia) as valor
  ) m
  where m.do_plano <> 0 and m.valor <> 0
    -- nem o valor lançado depois do vencimento cobra o mês que já estava isento (#247)
    and not interno.segue_isento(z.categoria, z.tipo, u.competencia, u.vencimento)
    and not interno.segue_isento(z.categoria, 'mensal', u.competencia, u.vencimento)
    -- quem passou ao anual só recupera o mês quando volta ao mensal, como na geração (PROJETO.md)
    and (interno.valor_do_plano(u.pessoa_id, v.categoria_contribuicao, u.competencia)).tipo is distinct from 'anual'
    and not exists (
      select 1 from public.cobrancas x
      where x.pessoa_id = u.pessoa_id and x.exercicio = u.exercicio and x.arquivado_em is null
        and (x.situacao <> 'cancelada' or x.cancelada_como = 'manual')
        and case x.tipo when 'mensal' then x.competencia = u.competencia
                        when 'anual' then u.competencia = any (interno.meses_do_anual(x))
                        else false end
    );
$$;
comment on function interno.mensalidades_que_voltam(date, uuid) is
  'Os meses já vencidos que um R$ 0,00 lançado por engano (e arquivado) tinha isentado e que não são mais isentos, com o valor da '
  'categoria que os isentou. O valor lançado depois do vencimento não traz o mês de quem já estava isento (interno.segue_isento). Os que '
  'ainda não venceram nascem na geração.';

create or replace function interno.ja_tinha_o_mes(p_pessoa_id uuid, p_mes date, p_no_anual boolean)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.cobrancas c
    where c.pessoa_id = p_pessoa_id and c.exercicio = interno.exercicio_de(p_mes) and c.arquivado_em is null
      and c.situacao = 'cancelada'
      and case c.tipo when 'mensal' then c.competencia = p_mes
                      when 'anual' then p_mes = any (interno.meses_do_anual(c))
                      else false end
      and case c.cancelada_como
            when 'jubilado' then true
            when 'plano' then c.tipo = 'anual' or not p_no_anual
            when 'isenta' then exists (
              select 1
              from public.cobrancas_reajustadas h
              join public.reajustes_cobrancas r on r.id = h.reajuste_id
              where h.cobranca_id = c.id and h.valor_depois = 0
                and not exists (
                  select 1 from public.valores_contribuicao v
                  where v.categoria = c.categoria and v.tipo = c.tipo and v.vigente_desde = r.vigente_desde
                    and v.valor = 0 and v.arquivado_em is null
                )
            )
            -- só a data ou a ata foi corrigida: o mês continua isento
            and interno.valor_vigente(c.categoria, c.tipo, p_mes) is distinct from 0
            -- e o valor lançado depois do vencimento não cobra o mês que já estava isento (#247). O mês do anual vence como a mensalidade
            and not interno.segue_isento(c.categoria, c.tipo, p_mes,
                                         case c.tipo when 'mensal' then c.vencimento else interno.vencimento_da_mensalidade(p_mes, null) end)
            else false end
  );
$$;
comment on function interno.ja_tinha_o_mes(uuid, date, boolean) is
  'A pessoa já tinha este mês (a mensalidade dele ou um anual que o cobria), cancelado pela troca de plano, pela jubilação ou '
  'pelo reajuste para um R$ 0,00 que depois foi arquivado, se o mês não é mais isento? Ele não nasce: volta, mesmo já vencido. '
  'O valor lançado depois do vencimento não traz o mês de quem já estava isento (interno.segue_isento). No plano anual, sem '
  'contar a mensalidade que a troca tirou.';
