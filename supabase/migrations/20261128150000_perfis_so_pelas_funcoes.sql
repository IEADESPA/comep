-- =====================================================================
-- Perfis de acesso: dar e tirar só pelas funções (as correções do portão de 28/11/2026: I-1, T-1 e M-1)
--
--   1. Desde a fundação, a presidência gravava direto em perfis_acesso pela API (inserir a pessoa e o perfil;
--      arquivar). Por esse caminho, contornava as regras da tela Perfis de acesso (20261127160000): o motivo, só os 4
--      perfis da tela, só a quem já tem acesso ao sistema e o aviso no sino. Agora a API só LÊ a tabela: dar e tirar,
--      só por public.dar_perfil e public.tirar_perfil. Sem a permissão de gravar e sem as políticas de gravação,
--      ninguém com login grava direto, nem se uma permissão voltar por engano.
--      Os caminhos automáticos já gravam por funções do banco (security definer) e não mudam: o perfil Ministro e o
--      Presidente de igreja pelo cadastro, os perfis do cargo pelo mandato e a saída do COMEP. O dono do banco (o SQL
--      Editor e as migrações) continua gravando, e os gatilhos de perfis_acesso continuam valendo para todos.
--   2. O motivo de dar e o de tirar passam pela mesma limpeza do nome e do telefone (interno.sem_invisiveis, de
--      20261125184044): o que não aparece sai, o espaço diferente vira espaço. Um motivo só com caracteres invisíveis
--      não conta. dar_perfil e tirar_perfil são iguais aos de 20261127160000, menos a linha do motivo.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. A API não grava mais direto em perfis_acesso
--    (o revoke da tabela também tira o insert (pessoa_id, perfil) e o update (arquivado_em) por coluna da fundação)
-- ---------------------------------------------------------------------
revoke insert, update on public.perfis_acesso from authenticated;

drop policy "perfis: só a presidência concede" on public.perfis_acesso;
drop policy "perfis: só a presidência retira (arquiva)" on public.perfis_acesso;

comment on table public.perfis_acesso is
  'Perfis de acesso de cada pessoa. A API só lê; dar e tirar à mão só por public.dar_perfil e public.tirar_perfil '
  '(com o motivo). Nada se apaga: o perfil tirado fica arquivado.';


-- ---------------------------------------------------------------------
-- 2. Dar um perfil: o motivo sem os caracteres que não aparecem
-- ---------------------------------------------------------------------
create or replace function interno.dar_perfil(p_pessoa_id uuid, p_perfil public.perfil_acesso, p_motivo text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu     uuid := (select interno.minha_pessoa_id());
  v_motivo text := nullif(interno.sem_invisiveis(p_motivo), '');
  v_nome   text;
  v_login  uuid;
  v_quem   text;
  v_id     uuid;
begin
  -- quem não é da presidência recebe o mesmo erro, a pessoa existindo ou não
  if v_eu is null or not (select interno.tenho_perfil('presidencia')) then
    raise exception 'Só a presidência dá perfis de acesso.' using errcode = '42501';
  end if;
  if p_perfil = 'admin_tecnico' then
    raise exception 'O perfil Administrador técnico só a IEADESPA, que cuida do banco, dá.' using errcode = '42501';
  end if;
  if p_perfil is null or p_perfil not in ('secretaria', 'tesouraria', 'presidencia', 'conselho_fiscal') then
    raise exception 'Os perfis Ministro e Presidente de igreja vêm do cadastro de associado: não se dão por aqui.'
      using errcode = 'P0001';
  end if;
  if v_motivo is null or length(v_motivo) not between 3 and 500 then
    raise exception 'Escreva o motivo (de 3 a 500 letras): ele fica na auditoria.' using errcode = 'P0001';
  end if;

  select p.nome, p.usuario_id into v_nome, v_login
  from public.pessoas p
  where p.id = p_pessoa_id and p.arquivado_em is null;
  if v_nome is null or v_login is null then
    raise exception 'Escolha na lista uma pessoa que já tem acesso ao sistema.' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.perfis_acesso pa
    where pa.pessoa_id = p_pessoa_id and pa.perfil = p_perfil and pa.arquivado_em is null
  ) then
    raise exception '% já tem o perfil %.', v_nome, interno.nome_do_perfil(p_perfil) using errcode = 'P0001';
  end if;

  -- os gatilhos de perfis_acesso conferem o resto: ninguém dá a si mesmo, só a associado ativo, Conselho Fiscal ×
  -- diretoria; e os códigos de acesso pendentes da pessoa são arquivados (S9-02)
  insert into public.perfis_acesso (pessoa_id, perfil, motivo)
  values (p_pessoa_id, p_perfil, v_motivo)
  returning id into v_id;

  select p.nome into v_quem from public.pessoas p where p.id = v_eu;
  perform interno.notificar(
    array[p_pessoa_id],
    'recado',
    'Você recebeu o perfil ' || interno.nome_do_perfil(p_perfil),
    format('%s deu a você o perfil %s no sistema do COMEP. Se o menu ainda não mudou, feche e abra o sistema de novo.',
           coalesce(v_quem, 'A presidência'), interno.nome_do_perfil(p_perfil)),
    '/painel',
    'perfil:' || v_id::text,
    false,
    now(),
    v_eu
  );
  return v_id;
end;
$$;


-- ---------------------------------------------------------------------
-- 3. Tirar um perfil: o motivo sem os caracteres que não aparecem
-- ---------------------------------------------------------------------
create or replace function interno.tirar_perfil(p_perfil_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_motivo text := nullif(interno.sem_invisiveis(p_motivo), '');
  v_linha  public.perfis_acesso;
begin
  -- quem não é da presidência recebe o mesmo erro, a linha existindo ou não
  if (select interno.minha_pessoa_id()) is null or not (select interno.tenho_perfil('presidencia')) then
    raise exception 'Só a presidência tira perfis de acesso.' using errcode = '42501';
  end if;
  if v_motivo is null or length(v_motivo) not between 3 and 500 then
    raise exception 'Escreva o motivo (de 3 a 500 letras): ele fica na auditoria.' using errcode = 'P0001';
  end if;

  select * into v_linha from public.perfis_acesso where id = p_perfil_id for update;
  if not found or v_linha.arquivado_em is not null then
    raise exception 'Este perfil já não está valendo. Atualize a lista.' using errcode = 'P0001';
  end if;
  if v_linha.perfil in ('ministro', 'presidente_igreja') then
    raise exception 'Os perfis Ministro e Presidente de igreja vêm do cadastro de associado: não se tiram por aqui.'
      using errcode = 'P0001';
  end if;

  -- os gatilhos de perfis_acesso conferem o resto: o último perfil de Presidência não sai
  -- (proteger_ultima_presidencia), e o Administrador técnico só a IEADESPA tira (20261128101500)
  update public.perfis_acesso
  set arquivado_em = now(), motivo_retirada = v_motivo
  where id = p_perfil_id;
end;
$$;
