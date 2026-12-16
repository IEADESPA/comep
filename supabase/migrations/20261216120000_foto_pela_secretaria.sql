-- A secretaria e a presidência também enviam a foto do ministro, pela ficha dele (decisão da coordenação do projeto de
-- 16/12/2026, issue #170). Sem a foto a credencial não se imprime, e quem não usa o sistema ficaria sem a impressa.
--
-- O caminho da foto (pessoas.foto_caminho) a secretaria e a presidência já podiam gravar ("pessoas: editar o próprio
-- cadastro, ou secretaria/presidência", 20261111125148). Faltava o arquivo: o balde "documentos" só aceitava a pasta da
-- própria pessoa. A política daquela pasta (20261112153856) continua igual; esta se soma a ela e abre só o necessário:
--   - só a foto, com o nome que a tela grava (pessoas/<pessoa>/foto-<hora>.jpg): nem comprovante de pagamento nem
--     documento do título na pasta de outra pessoa;
--   - só de quem é ministro associado, com ou sem conta no sistema (o cadastro arquivado, não).
-- Continua sem política de alterar nem de apagar: cada troca é um arquivo novo, e a auditoria de pessoas guarda quem
-- trocou (o ministro vê em "Quem mexeu nos meus dados").
create policy "documentos: a secretaria e a presidência enviam a foto do ministro"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'documentos'
    and name ~ '^pessoas/[0-9a-f-]{36}/foto-[0-9]+\.jpg$'
    and (select interno.tenho_perfil('secretaria', 'presidencia'))
    and exists (
      select 1
      from public.associados a
      where a.pessoa_id::text = (storage.foldername(objects.name))[2]
        and a.arquivado_em is null
    )
  );
