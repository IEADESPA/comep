-- =====================================================================
-- O pedido em 3 passos (rodada 38, 13.9, aprovada em 27/11/2026): o bairro da igreja escrita
--
-- Na reunião de lançamento nenhuma igreja está no sistema: o ministro escreve o nome da igreja dele. O desenho põe, ao
-- lado, o bairro, que ajuda a secretaria a achar a igreja quando ela for cadastrada e a separar duas igrejas de nome
-- igual. É opcional, curto (até 80 letras) e não aceita caractere invisível (o mesmo teste do nome e do telefone,
-- 20261125133624). Não é dado pessoal. A auditoria do pedido guarda a linha inteira, com ele (aplicar_padroes).
-- (Decisão do coordenador de 28/11/2026, com o presidente conferindo na homologação.)
-- =====================================================================

alter table public.pedidos_associacao
  add column igreja_bairro text
    constraint pedidos_associacao_igreja_bairro_tamanho check (char_length(igreja_bairro) <= 80)
    constraint pedidos_associacao_igreja_bairro_limpo check (not interno.tem_caractere_invisivel(igreja_bairro));
comment on column public.pedidos_associacao.igreja_bairro is
  'O bairro da igreja que o candidato escreveu (opcional): ajuda a secretaria a achar a igreja quando ela for cadastrada.';

-- O candidato escreve ao pedir e corrige na pendência (as regras do pedido conferem quando)
grant insert (igreja_bairro), update (igreja_bairro) on public.pedidos_associacao to authenticated;
