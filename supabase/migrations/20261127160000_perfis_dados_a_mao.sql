-- =====================================================================
-- Perfis de acesso dados à mão: a tela da rodada 38 (perfis-2, 32.1, aprovada em 27/11/2026)
--
-- No lançamento (03/12/2026) a Diretoria fica "Em breve": todo perfil da diretoria e do Conselho Fiscal é dado à
-- mão pela presidência, em Administração › Perfis de acesso. A tela nova pede o motivo e mostra quem deu e quando.
--
--   1. O motivo de dar e o de tirar ficam na própria linha e, por ela, na auditoria. Só a auditoria mostra o motivo:
--      a coluna não é lida pela API.
--   2. dar_perfil e tirar_perfil: o caminho da tela. Só a presidência (como antes); só os 4 perfis da tela
--      (Presidência, Secretaria, Tesouraria e Conselho Fiscal); só a quem já tem acesso ao sistema (login); sempre
--      com o motivo. Quem recebe o perfil é avisado no sino. As regras de antes (ninguém dá a si mesmo; só a associado
--      ativo; Conselho Fiscal × diretoria; o último perfil de Presidência) continuam nos gatilhos de perfis_acesso.
--   3. O "Administrador técnico" não se dá pela API, nem pela tela nem direto na tabela: só a IEADESPA, que cuida do
--      banco, dá esse perfil (pergunta 11 da rodada 38; S9-06 da revisão do bloco 14).
--   4. Quem sai do COMEP (desligamento ou falecimento) perde as linhas dos perfis da diretoria e do Conselho Fiscal
--      dados à mão (S9-10): o banco já não as deixava valer, mas elas continuavam na lista da presidência e no menu.
--
-- Sem prazo (pergunta 10 da rodada 38): o perfil dado à mão entra sem "até quando" no lançamento, e a presidência
-- revê a lista em 31/01/2027. O "até quando" obrigatório vem depois, e mexe em interno.tenho_perfil.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. O motivo de dar e o de tirar
-- ---------------------------------------------------------------------
alter table public.perfis_acesso
  add column motivo text check (motivo is null or length(trim(motivo)) between 3 and 500),
  add column motivo_retirada text check (motivo_retirada is null or length(trim(motivo_retirada)) between 3 and 500);
comment on column public.perfis_acesso.motivo is
  'Por que o perfil foi dado à mão (tela Perfis de acesso). Fica na auditoria; a API não lê.';
comment on column public.perfis_acesso.motivo_retirada is
  'Por que o perfil foi tirado (tela Perfis de acesso, ou a saída do COMEP). Fica na auditoria; a API não lê.';

-- A leitura pela API continua com as mesmas colunas de antes: o motivo só aparece na auditoria
-- (presidência e administrador técnico). A escrita continua como era (inserir pessoa e perfil; arquivar).
revoke select on public.perfis_acesso from authenticated;
grant select (id, pessoa_id, perfil, arquivado_em, criado_por, criado_em, atualizado_em) on public.perfis_acesso to authenticated;


-- ---------------------------------------------------------------------
-- 2. O nome de cada perfil, para as mensagens e o aviso
-- ---------------------------------------------------------------------
create function interno.nome_do_perfil(p_perfil public.perfil_acesso)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_perfil
           when 'ministro' then 'Ministro'
           when 'presidente_igreja' then 'Presidente de igreja'
           when 'secretaria' then 'Secretaria'
           when 'tesouraria' then 'Tesouraria'
           when 'presidencia' then 'Presidência'
           when 'admin_tecnico' then 'Administrador técnico'
           when 'conselho_fiscal' then 'Conselho Fiscal'
         end;
$$;


-- ---------------------------------------------------------------------
-- 3. O "Administrador técnico" só pelo dono do banco
--    (o SQL Editor e as migrações rodam sem login: auth.uid() vazio)
-- ---------------------------------------------------------------------
create function interno.admin_tecnico_so_pelo_banco()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null then
    raise exception 'O perfil Administrador técnico só a IEADESPA, que cuida do banco, dá.' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- "admin_..." vem antes de "validar_concessao_perfil" na ordem dos gatilhos: a mensagem é esta, mesmo para si mesmo
create trigger admin_tecnico_so_pelo_banco
  before insert on public.perfis_acesso
  for each row
  when (new.perfil = 'admin_tecnico')
  execute function interno.admin_tecnico_so_pelo_banco();


-- ---------------------------------------------------------------------
-- 4. Dar um perfil (tela Perfis de acesso › "+ Dar um perfil")
-- ---------------------------------------------------------------------
create function interno.dar_perfil(p_pessoa_id uuid, p_perfil public.perfil_acesso, p_motivo text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu     uuid := (select interno.minha_pessoa_id());
  v_motivo text := nullif(regexp_replace(trim(coalesce(p_motivo, '')), '\s+', ' ', 'g'), '');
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

create function public.dar_perfil(p_pessoa_id uuid, p_perfil public.perfil_acesso, p_motivo text)
returns uuid language sql security invoker set search_path = '' as $$
  select interno.dar_perfil(p_pessoa_id, p_perfil, p_motivo);
$$;


-- ---------------------------------------------------------------------
-- 5. Tirar um perfil (tela Perfis de acesso › "Tirar")
-- ---------------------------------------------------------------------
create function interno.tirar_perfil(p_perfil_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_motivo text := nullif(regexp_replace(trim(coalesce(p_motivo, '')), '\s+', ' ', 'g'), '');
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

  -- o gatilho proteger_ultima_presidencia não deixa tirar o último perfil de Presidência
  update public.perfis_acesso
  set arquivado_em = now(), motivo_retirada = v_motivo
  where id = p_perfil_id;
end;
$$;

create function public.tirar_perfil(p_perfil_id uuid, p_motivo text)
returns void language sql security invoker set search_path = '' as $$
  select interno.tirar_perfil(p_perfil_id, p_motivo);
$$;


-- ---------------------------------------------------------------------
-- 6. Quem sai do COMEP perde as linhas dos perfis dados à mão (S9-10)
-- ---------------------------------------------------------------------
create function interno.arquivar_perfis_de_quem_saiu(p_pessoa_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_motivo constant text := 'Saiu do COMEP (desligamento ou falecimento registrado).';
begin
  update public.perfis_acesso
  set arquivado_em = now(), motivo_retirada = v_motivo
  where pessoa_id = p_pessoa_id and arquivado_em is null
    and perfil in ('secretaria', 'tesouraria', 'conselho_fiscal');

  -- A Presidência à parte: se for a última que vale, a trava (interno.proteger_ultima_presidencia) não deixa
  -- arquivar, e a saída não pode ser barrada por isso. A linha fica, mas não vale: interno.tenho_perfil não conta
  -- quem saiu do COMEP. Só a recusa da trava (P0001) é engolida aqui.
  begin
    update public.perfis_acesso
    set arquivado_em = now(), motivo_retirada = v_motivo
    where pessoa_id = p_pessoa_id and arquivado_em is null and perfil = 'presidencia';
  exception when raise_exception then
    null;
  end;
end;
$$;

create function interno.arquivar_perfis_ao_sair()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform interno.arquivar_perfis_de_quem_saiu(new.pessoa_id);
  return null;
end;
$$;

create trigger arquivar_perfis_ao_sair
  after update of situacao on public.associados
  for each row
  when (old.situacao = 'ativo' and new.situacao in ('desligado', 'falecido') and new.arquivado_em is null)
  execute function interno.arquivar_perfis_ao_sair();

-- Quem já saiu antes desta migração (no banco de teste; a produção nasce vazia)
do $$
declare
  v_pessoa uuid;
begin
  for v_pessoa in
    select distinct pa.pessoa_id
    from public.perfis_acesso pa
    where pa.arquivado_em is null
      and pa.perfil in ('secretaria', 'tesouraria', 'presidencia', 'conselho_fiscal')
      and interno.saiu_do_comep(pa.pessoa_id)
  loop
    perform interno.arquivar_perfis_de_quem_saiu(v_pessoa);
  end loop;
end;
$$;


-- ---------------------------------------------------------------------
-- 7. Quem executa
-- ---------------------------------------------------------------------
revoke all on function interno.nome_do_perfil(public.perfil_acesso) from public;
revoke all on function interno.admin_tecnico_so_pelo_banco() from public;
revoke all on function interno.arquivar_perfis_de_quem_saiu(uuid) from public;
revoke all on function interno.arquivar_perfis_ao_sair() from public;

revoke all on function interno.dar_perfil(uuid, public.perfil_acesso, text) from public;
grant execute on function interno.dar_perfil(uuid, public.perfil_acesso, text) to authenticated;
revoke all on function public.dar_perfil(uuid, public.perfil_acesso, text) from public, anon;
grant execute on function public.dar_perfil(uuid, public.perfil_acesso, text) to authenticated;

revoke all on function interno.tirar_perfil(uuid, text) from public;
grant execute on function interno.tirar_perfil(uuid, text) to authenticated;
revoke all on function public.tirar_perfil(uuid, text) from public, anon;
grant execute on function public.tirar_perfil(uuid, text) to authenticated;
