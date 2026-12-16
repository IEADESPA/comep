-- A secretaria e a presidência também enviam a foto do ministro, pela ficha dele (decisão da coordenação do projeto de
-- 16/12/2026, issue #170). Sem a foto a credencial não se imprime, e quem não usa o sistema ficaria sem a impressa.
-- A finalidade é a credencial: por isso, só a foto, e só de associado ativo.


-- ---------------------------------------------------------------------
-- 1. O arquivo, no balde "documentos"
-- ---------------------------------------------------------------------
-- O balde só aceitava a pasta da própria pessoa. A política daquela pasta (20261112153856) continua igual; esta se soma
-- a ela e abre só o necessário:
--   - só a foto, com o nome que a tela grava (pessoas/<pessoa>/foto-<hora>.jpg): nem comprovante de pagamento nem
--     documento do título na pasta de outra pessoa;
--   - só de associado ativo, com ou sem conta no sistema (o jubilado e o ministro em readequação são ativos): o
--     desligado, o falecido e o cadastro arquivado não têm credencial a imprimir.
-- Continua sem política de alterar nem de apagar: cada troca é um arquivo novo, e a auditoria de pessoas guarda quem
-- trocou (o ministro vê em "Quem mexeu nos meus dados"). O nome da política cabe nos 63 bytes do banco.
create policy "documentos: a secretaria e a presidência enviam a foto"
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
        and a.situacao = 'ativo'
    )
  );


-- ---------------------------------------------------------------------
-- 2. O caminho da foto, no cadastro (pessoas.foto_caminho)
-- ---------------------------------------------------------------------
-- Quem grava continua o mesmo: a própria pessoa, a secretaria e a presidência ("pessoas: editar o próprio cadastro, ou
-- secretaria/presidência", 20261111125148). O gatilho (o mesmo de 20261112140648) passa a exigir:
--   - o arquivo da foto da própria pessoa, em toda gravação: a da tela, a da aprovação do pedido e a do dono do banco.
--     Desde o começo a tela grava foto-<hora>.jpg; a dos dados de teste é foto-semente.png;
--   - de outra pessoa, só a foto de associado ativo, como no balde.
-- O que já está gravado não é conferido de novo: nenhuma linha muda aqui, e o cadastro antigo continua a ser editado.
-- Tirar a foto também não passa pela regra.
create or replace function interno.validar_foto_pessoa()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.foto_caminho is null or (tg_op = 'UPDATE' and new.foto_caminho is not distinct from old.foto_caminho) then
    return new;
  end if;
  if new.foto_caminho !~ ('^pessoas/' || new.id || '/foto-[a-z0-9]{1,40}\.(jpg|png)$') then
    raise exception 'A foto precisa ser o arquivo da foto da própria pessoa.' using errcode = 'P0001';
  end if;
  -- sem login (o dono do banco), só a regra de cima
  if (select auth.uid()) is not null
     and new.id is distinct from (select interno.minha_pessoa_id())
     and not exists (
       select 1 from public.associados a
       where a.pessoa_id = new.id and a.arquivado_em is null and a.situacao = 'ativo'
     ) then
    raise exception 'Só se envia a foto de quem é associado ativo.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
