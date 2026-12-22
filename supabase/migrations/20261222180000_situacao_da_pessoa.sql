-- =====================================================================
-- A SITUAÇÃO DA CONTRIBUIÇÃO DE UMA PESSOA (issue #221)
--
-- As telas que mostram a situação de uma pessoa (o Início, a ficha, Meu perfil, Como pagar, Minhas mensalidades e os
-- pagamentos do ministro) filtravam a public.vw_situacao_contribuicao, que calcula a de todos antes do filtro. A função
-- daqui recebe a pessoa e calcula só a dela.
--
-- O resultado é o MESMO da visão filtrada: as mesmas colunas, a mesma regra (Art. 11, com o pagamento informado no prazo)
-- e as mesmas permissões. A própria pessoa, a secretaria e a presidência veem; a tesouraria e o Conselho Fiscal, só de quem
-- tem cobrança, pagamento informado ou plano (S6-04). Quem não pode ver recebe o que já recebia: nenhuma linha, igual para
-- quem existe e para quem não existe.
--
-- Só acrescenta: a visão e interno.situacao_contribuicao() ficam como estão (as listas de todos usam), e o site de antes
-- funciona com o banco novo. Quem mudar a regra numa muda na outra: o teste testes/banco/situacao_da_pessoa.test.ts compara as
-- duas, pessoa por pessoa, para cada perfil.
-- =====================================================================

create function interno.situacao_contribuicao_de(p_pessoa_id uuid)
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
  select
    v.pessoa_id,
    v.nome,
    v.numero_registro,
    v.igreja,
    v.categoria_contribuicao,
    v.jubilado,
    e.vencidas,
    e.valor_vencido,
    e.vencidas = 0
  from public.vw_associados v
  cross join lateral (
    select count(*)::integer as vencidas, coalesce(sum(c.valor), 0) as valor_vencido
    from public.cobrancas c
    where c.pessoa_id = v.pessoa_id and c.situacao = 'aberta' and c.vencimento < current_date and c.arquivado_em is null
      and not interno.coberta_por_informe(c.id, c.vencimento)
  ) e
  where v.pessoa_id = p_pessoa_id
    and v.situacao = 'ativo'
    and (
      (select auth.uid()) is null
      or p_pessoa_id = (select interno.minha_pessoa_id())
      or (select interno.tenho_perfil('secretaria', 'presidencia'))
      or (
        (select interno.tenho_perfil('tesouraria', 'conselho_fiscal'))
        and (
          exists (select 1 from public.cobrancas c where c.pessoa_id = p_pessoa_id)
          or exists (select 1 from public.informes_pagamento i where i.pessoa_id = p_pessoa_id)
          or exists (select 1 from public.planos_contribuicao pc where pc.pessoa_id = p_pessoa_id)
        )
      )
    );
$$;

create function public.situacao_contribuicao_de(p_pessoa_id uuid)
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
security invoker
set search_path = ''
as $$
  select * from interno.situacao_contribuicao_de(p_pessoa_id);
$$;
comment on function public.situacao_contribuicao_de(uuid) is
  'A linha da vw_situacao_contribuicao de uma pessoa, calculada só para ela. Quem não pode ver não recebe linha nenhuma.';

revoke all on function interno.situacao_contribuicao_de(uuid) from public, anon;
revoke all on function public.situacao_contribuicao_de(uuid) from public, anon;
grant execute on function interno.situacao_contribuicao_de(uuid) to authenticated;
grant execute on function public.situacao_contribuicao_de(uuid) to authenticated;
