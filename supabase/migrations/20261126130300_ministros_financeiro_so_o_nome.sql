-- =====================================================================
-- Lançamento de 03/12/2026 — Ministros e inscrições (revisão do módulo 6, S6-04, LGPD)
--
-- Decisão do presidente (25/11/2026): a tesouraria e o Conselho Fiscal veem SÓ o nome e o número do ministro, e só de
-- quem tem cobrança ou lançamento; sem e-mail, sem telefone e sem as observações da secretaria. Antes, as políticas de
-- leitura de pessoas, associados, vínculos e títulos davam a eles o cadastro de todos (até de quem não é associado).
--
--   1. quem aparece no financeiro: quem tem cobrança, pagamento informado ou plano de contribuição, e quem fez alguma
--      coisa num registro do financeiro (lançou, autorizou, conferiu, fechou o balanço, deu o parecer, perguntou,
--      respondeu, assinou). As telas mostram esses nomes ("lançado por", "conferido por", "assinado por");
--   2. a visão própria vw_pessoas_financeiro: o id, o nome e o número de registro de quem aparece no financeiro, para a
--      secretaria, a tesouraria, a presidência e o Conselho Fiscal. Os nomes do Financeiro e do Conselho Fiscal vêm dela;
--   3. as quatro políticas de leitura voltam a ser da própria pessoa, da secretaria e da presidência;
--   4. a lista "em dia / em atraso" (vw_situacao_contribuicao) continua com as mesmas colunas (a igreja e a categoria
--      são da contribuição, e a tela aprovada das Contribuições usa), agora pela função: a pessoa vê a própria linha, a
--      secretaria e a presidência veem todos, e a tesouraria e o Conselho Fiscal veem quem tem cobrança, pagamento
--      informado ou plano;
--   5. o caixa (vw_lancamentos) continua com o nome de quem lançou e de quem autorizou, pela mesma função.
--
-- Sem login (o dono do banco, na manutenção), as funções devolvem tudo; o visitante não tem permissão de chamá-las.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1 e 2. Quem aparece no financeiro, e a visão própria
-- ---------------------------------------------------------------------
create function interno.pessoas_no_financeiro()
returns table (id uuid, usuario_id uuid, nome text, numero_registro integer)
language sql
stable
security definer
set search_path = ''
as $$
  with quem (pessoa_id) as (
    select pessoa_id from public.cobrancas
    union select confirmado_por from public.cobrancas
    union select pessoa_id from public.informes_pagamento
    union select analisado_por from public.informes_pagamento
    union select pessoa_id from public.planos_contribuicao
    union select autorizado_por from public.lancamentos
    union select p.id from public.lancamentos l join public.pessoas p on p.usuario_id = l.criado_por
    union select fechado_por from public.balancos
    union select analisado_por from public.balancos
    union select parecer_por from public.balancos
    union select assembleia_registrada_por from public.balancos
    union select pessoa_id from public.balanco_eventos
    union select enviado_por from public.orcamentos
    union select aprovacao_registrada_por from public.orcamentos
    union select decidido_por from public.conselho_meses
    union select pessoa_id from public.conselho_assinaturas
    union select perguntado_por from public.esclarecimentos
    union select respondido_por from public.esclarecimentos
  )
  select p.id, p.usuario_id, p.nome, a.numero_registro
  from quem q
  join public.pessoas p on p.id = q.pessoa_id
  left join public.associados a on a.pessoa_id = p.id and a.arquivado_em is null
  where (select auth.uid()) is null
     or (select interno.tenho_perfil('secretaria', 'tesouraria', 'presidencia', 'conselho_fiscal'));
$$;
comment on function interno.pessoas_no_financeiro() is
  'S6-04: quem aparece no financeiro (cobrança, pagamento informado, plano, ou quem agiu num registro do financeiro), com o nome e o número. Só para a secretaria, a tesouraria, a presidência e o Conselho Fiscal.';

create view public.vw_pessoas_financeiro
with (security_invoker = true)
as
select f.id, f.nome, f.numero_registro
from interno.pessoas_no_financeiro() f;
comment on view public.vw_pessoas_financeiro is
  'Os nomes do Financeiro e do Conselho Fiscal (S6-04, LGPD): só o nome e o número de registro, e só de quem aparece no financeiro. Sem e-mail, telefone nem observações.';


-- ---------------------------------------------------------------------
-- 3. O cadastro (pessoas, associados, vínculos e títulos): a própria pessoa, a secretaria e a presidência
-- ---------------------------------------------------------------------
alter policy "pessoas: ver o próprio cadastro ou ser da diretoria" on public.pessoas
  using (
    usuario_id = (select auth.uid())
    or (select interno.tenho_perfil('secretaria', 'presidencia'))
  );
alter policy "associados: ver o próprio ou ser da diretoria" on public.associados
  using (
    pessoa_id = (select interno.minha_pessoa_id())
    or (select interno.tenho_perfil('secretaria', 'presidencia'))
  );
alter policy "títulos da pessoa: ver os próprios ou ser da diretoria" on public.titulos_pessoa
  using (
    pessoa_id = (select interno.minha_pessoa_id())
    or (select interno.tenho_perfil('secretaria', 'presidencia'))
  );
alter policy "vínculos: ver os próprios ou ser da diretoria" on public.vinculos_igreja
  using (
    pessoa_id = (select interno.minha_pessoa_id())
    or (select interno.tenho_perfil('secretaria', 'presidencia'))
  );


-- ---------------------------------------------------------------------
-- 4. A lista "em dia / em atraso": as mesmas colunas e a mesma regra (Art. 11), pela função
-- ---------------------------------------------------------------------
create function interno.situacao_contribuicao()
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
    coalesce(e.vencidas, 0),
    coalesce(e.valor_vencido, 0),
    coalesce(e.vencidas, 0) = 0
  from public.vw_associados v
  left join lateral (
    select count(*)::integer as vencidas, sum(c.valor) as valor_vencido
    from public.cobrancas c
    where c.pessoa_id = v.pessoa_id and c.situacao = 'aberta' and c.vencimento < current_date and c.arquivado_em is null
      and not interno.coberta_por_informe(c.id, c.vencimento)
  ) e on true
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

create or replace view public.vw_situacao_contribuicao
with (security_invoker = true)
as
select s.pessoa_id, s.nome, s.numero_registro, s.igreja, s.categoria_contribuicao, s.jubilado, s.cobrancas_vencidas,
       s.valor_vencido, s.em_dia
from interno.situacao_contribuicao() s;
comment on view public.vw_situacao_contribuicao is
  'Em dia = nada vencido e não pago (Art. 11); o pagamento informado até o vencimento conta até a conferência. A tesouraria e o Conselho Fiscal veem só quem tem cobrança, pagamento informado ou plano (S6-04).';


-- ---------------------------------------------------------------------
-- 5. O caixa: os nomes de quem lançou e de quem autorizou, pela mesma função
-- ---------------------------------------------------------------------
create or replace view public.vw_lancamentos
with (security_invoker = true)
as
select
  l.id,
  l.conta_id,
  l.tipo,
  l.data,
  l.valor,
  l.descricao,
  l.comprovante_caminho,
  l.cobranca_id,
  l.transferencia_id,
  l.evento_id,
  l.situacao,
  l.motivo,
  l.autorizado_em,
  l.criado_em,
  c.nome as conta_nome,
  c.tipo as conta_tipo,
  c.saldo_inicial_em as conta_desde,
  cat.id as categoria_id,
  cat.nome as categoria_nome,
  cat.sistema as categoria_sistema,
  pa.id as autorizado_por_id,
  pa.nome as autorizado_por_nome,
  pl.id as lancado_por_id,
  pl.nome as lancado_por_nome,
  (l.situacao = 'efetivado' and l.data >= c.saldo_inicial_em) as no_saldo,
  o.origem ->> 'tipo' as origem,
  o.origem ->> 'texto' as origem_texto,
  o.origem ->> 'link' as origem_link
from public.lancamentos l
join public.contas_financeiras c on c.id = l.conta_id
join public.categorias_financeiras cat on cat.id = l.categoria_id
left join interno.pessoas_no_financeiro() pa on pa.id = l.autorizado_por
left join interno.pessoas_no_financeiro() pl on pl.usuario_id = l.criado_por
cross join lateral (select interno.origem_do_lancamento(l.id) as origem) o
where l.arquivado_em is null;
comment on view public.vw_lancamentos is
  'Lançamentos do caixa com a conta, a categoria, os nomes de quem lançou e de quem autorizou (pela visão do financeiro, S6-04), e a origem (de onde veio o valor, com o link).';


-- ---------------------------------------------------------------------
-- Permissões: as funções só para quem tem login; a visão, só leitura
-- ---------------------------------------------------------------------
revoke all on function interno.pessoas_no_financeiro() from public;
revoke all on function interno.situacao_contribuicao() from public;
grant execute on function interno.pessoas_no_financeiro() to authenticated;
grant execute on function interno.situacao_contribuicao() to authenticated;

revoke all on public.vw_pessoas_financeiro from anon, authenticated;
grant select on public.vw_pessoas_financeiro to authenticated;
