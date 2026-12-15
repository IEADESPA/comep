-- =====================================================================
-- FASE 5.5 — quem lê a diretoria, as assembleias e as reuniões (issue #157)
--
-- A regra de "quem é do COMEP" (interno.sou_do_comep, de 14/11/2026) passa a valer também aqui:
--   1. a diretoria e o Conselho Fiscal (com o histórico), os encontros convocados e a pauta são de quem é do COMEP; os
--      rascunhos continuam só da secretaria e da presidência. O site não muda: mostra a diretoria em exercício
--      (diretoria_publica) e as convocações das assembleias (convocacoes_publicas) a qualquer pessoa;
--   2. o motivo do encerramento de um mandato fica com a secretaria, a presidência e a própria pessoa (decisão do
--      presidente, 15/12/2026): a mesma regra dos desligamentos. Os outros veem que o mandato acabou e quando. Na tabela,
--      a leitura direta dá só as colunas da lista (o molde de pessoas e igrejas): o motivo sai pela visão;
--   3. as duas funções do esquema "interno" que não diziam quem as executa passam a dizer, como todas as outras.
--
-- Nenhum dado muda. As telas e o site leem as mesmas visões e funções, com os mesmos nomes e colunas.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. A diretoria
-- ---------------------------------------------------------------------
-- Os motivos que a pessoa pode ver. A visão lê esta lista uma vez por consulta, e não uma vez por mandato.
create function interno.motivos_do_encerramento()
returns table (mandato_id uuid, motivo text)
language sql
stable
security definer
set search_path = ''
as $$
  select m.id, m.motivo_encerramento
  from public.mandatos m
  where m.encerrado_em is not null
    and (m.pessoa_id = (select interno.minha_pessoa_id()) or (select interno.tenho_perfil('secretaria', 'presidencia')));
$$;
revoke all on function interno.motivos_do_encerramento() from public;
grant execute on function interno.motivos_do_encerramento() to authenticated;

-- Só as colunas da lista. O "vigente" faz a conta de interno.fim_efetivo com as duas datas: passar a linha inteira
-- para a função pediria a leitura de todas as colunas (o teste do banco confere que as duas contas dão no mesmo).
create or replace view public.vw_mandatos
with (security_invoker = true)
as
select
  m.id,
  m.pessoa_id,
  interno.nome_de_mandatario(m.pessoa_id) as nome,
  m.cargo,
  case when m.cargo = 'conselheiro_fiscal' then 'conselho_fiscal' else 'conselho_diretor' end as orgao,
  m.inicio,
  m.fim,
  m.encerrado_em,
  mo.motivo as motivo_encerramento,
  m.encontro_id,
  e.titulo as encontro_titulo,
  (current_date between m.inicio and coalesce(m.encerrado_em - 1, m.fim) and not interno.saiu_do_comep(m.pessoa_id)) as vigente
from public.mandatos m
left join public.encontros e on e.id = m.encontro_id
left join interno.motivos_do_encerramento() mo on mo.mandato_id = m.id
where m.arquivado_em is null;

-- a visão era a única a chamá-la com quem lê; as funções do banco a usam por dentro
revoke execute on function interno.fim_efetivo(public.mandatos) from authenticated;

revoke select on public.mandatos from authenticated;
grant select (id, pessoa_id, cargo, inicio, fim, encerrado_em, encontro_id, arquivado_em) on public.mandatos to authenticated;

drop policy "mandatos: todos com login veem a diretoria e o Conselho Fiscal" on public.mandatos;
create policy "mandatos: quem é do COMEP vê"
  on public.mandatos for select to authenticated using (arquivado_em is null and (select interno.sou_do_comep()));


-- ---------------------------------------------------------------------
-- 2. Os encontros (a pauta acompanha: a política dela é "a dos encontros que a pessoa vê")
-- ---------------------------------------------------------------------
drop policy "encontros: convocados para todos; rascunhos, secretaria e presidência" on public.encontros;
create policy "encontros: convocados, quem é do COMEP; rascunhos, a diretoria"
  on public.encontros for select to authenticated
  using (
    arquivado_em is null
    and (select interno.sou_do_comep())
    and ((situacao <> 'agendado' and convocado_em is not null) or (select interno.tenho_perfil('secretaria', 'presidencia')))
  );


-- ---------------------------------------------------------------------
-- 3. Quem executa as duas funções
-- ---------------------------------------------------------------------
-- a restrição da coluna (pessoas.cpf) roda com quem grava o cadastro, em qualquer mudança na linha
revoke all on function interno.cpf_valido(text) from public;
grant execute on function interno.cpf_valido(text) to authenticated, service_role;
-- função de gatilho: ninguém a chama
revoke all on function interno.proteger_versao_modelo() from public;
