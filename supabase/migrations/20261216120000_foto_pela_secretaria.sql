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
-- 2. O arquivo da foto da pessoa: a regra do nome, uma só para o cadastro e para o pedido de associação
-- ---------------------------------------------------------------------
-- Desde o começo a tela grava foto-<hora>.jpg; a dos dados de teste é foto-semente.png.
create function interno.caminho_da_foto(p_caminho text, p_pessoa_id uuid)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_caminho is null or p_caminho ~ ('^pessoas/' || p_pessoa_id || '/foto-[a-z0-9]{1,40}\.(jpg|png)$');
$$;
comment on function interno.caminho_da_foto(text, uuid) is
  'O caminho é o do arquivo da foto da própria pessoa (ou vazio). Issue #170.';
-- os gatilhos abaixo a chamam com o acesso de quem grava
revoke all on function interno.caminho_da_foto(text, uuid) from public;
grant execute on function interno.caminho_da_foto(text, uuid) to authenticated;


-- ---------------------------------------------------------------------
-- 3. O caminho da foto, no cadastro (pessoas.foto_caminho)
-- ---------------------------------------------------------------------
-- Quem grava continua o mesmo: a própria pessoa, a secretaria e a presidência ("pessoas: editar o próprio cadastro, ou
-- secretaria/presidência", 20261111125148). A regra do gatilho validar_foto_pessoa:
--   - o arquivo da foto da própria pessoa, em toda gravação: a da tela, a da aprovação do pedido e a do dono do banco;
--   - de outra pessoa, só a foto de associado ativo, como no balde.
-- Vale na gravação de uma foto nova: nenhuma linha muda aqui, e tirar a foto continua podendo.
create or replace function interno.validar_foto_pessoa()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.foto_caminho is null or (tg_op = 'UPDATE' and new.foto_caminho is not distinct from old.foto_caminho) then
    return new;
  end if;
  if not interno.caminho_da_foto(new.foto_caminho, new.id) then
    raise exception 'A foto precisa ser o arquivo da foto da própria pessoa.' using errcode = 'P0001';
  end if;
  -- sem login (o dono do banco: os dados de teste, uma restauração), só a regra de cima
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


-- ---------------------------------------------------------------------
-- 4. A foto do pedido de associação, que a aprovação leva para o cadastro
-- ---------------------------------------------------------------------
-- A mesma regra já no envio: depois de ir para a assembleia, o pedido não volta para a pessoa trocar a foto. O resto é a
-- definição de 20261125141911. Vale na gravação de uma foto nova: o pedido em aberto anda como antes.
create or replace function interno.conferir_arquivos_do_pedido()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not interno.caminho_seguro(new.foto_caminho, new.pessoa_id)
     or not interno.caminho_seguro(new.comprovante_caminho, new.pessoa_id) then
    raise exception 'Os arquivos do pedido precisam ser os enviados pelo próprio candidato.' using errcode = 'P0001';
  end if;
  if not interno.caminho_da_foto(new.foto_caminho, new.pessoa_id)
     and (tg_op = 'INSERT' or new.foto_caminho is distinct from old.foto_caminho) then
    raise exception 'A foto do pedido precisa ser o arquivo da foto da própria pessoa. Envie a foto de novo.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
