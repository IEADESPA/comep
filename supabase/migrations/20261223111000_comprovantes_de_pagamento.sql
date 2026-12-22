-- Os comprovantes de pagamento (decisão da coordenação do projeto de 22/12/2026, pergunta 14) ficam com a tesouraria, a
-- presidência e o Conselho Fiscal, além da própria pessoa. A secretaria continua com a foto e o documento do título, que
-- ela confere nas Inscrições e na ficha do ministro.
--
-- No balde "documentos", o comprovante de pagamento é o arquivo pagamento-<hora> da pasta da pessoa (enviarArquivo, em
-- src/dados/pedidos.ts). A parte da tesouraria e do Conselho Fiscal é a de antes (20261125133434). O secretário executivo,
-- que tem os dois perfis, vê pela tesouraria. Nenhum arquivo muda.

-- A troca da regra pede a tabela só para si por um instante. Se ela estiver ocupada, a migração desiste em 5 s, sem mudar nada, e é só
-- repetir: assim, quem está usando o sistema não fica esperando atrás dela.
set local lock_timeout = '5s';

drop policy "documentos: ver os próprios, ser da secretaria/presidência ou comprovante para a tesouraria e o Conselho Fiscal" on storage.objects;
create policy "documentos: os próprios, e os de cada perfil"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'documentos'
    and (
      (storage.foldername(name))[2] = (select interno.minha_pessoa_id())::text
      or (select interno.tenho_perfil('presidencia'))
      or (name !~* '/pagamento-' and (select interno.tenho_perfil('secretaria')))
      or (name ~ '^pessoas/[^/]+/pagamento-[^/]+$' and (select interno.tenho_perfil('tesouraria', 'conselho_fiscal')))
    )
  );
