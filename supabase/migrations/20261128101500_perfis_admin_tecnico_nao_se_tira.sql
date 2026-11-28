-- =====================================================================
-- Perfis de acesso: o "Administrador técnico" também não se TIRA pela API (decisão de 28/11/2026)
--
-- A 20261127160000 já barrou o DAR (pergunta 11 da rodada 38; S9-06): só a IEADESPA, que cuida do banco, dá esse
-- perfil. Agora o TIRAR segue a mesma regra. Na tela Perfis de acesso, a linha do Administrador técnico continua na
-- lista, mas sem o "Tirar"; aqui o banco barra o tirar_perfil e também a gravação direta do arquivado_em (que só a
-- presidência tinha pela API, desde a fundação; a 20261128150000 fecha essa gravação para todos). O SQL Editor e as
-- migrações rodam sem login (auth.uid() vazio): por eles, a IEADESPA continua tirando.
--
-- Não toca nos caminhos automáticos: a saída do COMEP (S9-10) e os perfis Ministro e Presidente de igreja não
-- arquivam o Administrador técnico.
-- =====================================================================

create function interno.admin_tecnico_nao_se_tira_pela_api()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null then
    raise exception 'O perfil Administrador técnico só a IEADESPA, que cuida do banco, tira.' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- "admin_..." vem antes de "proibir_desarquivar_perfil" e de "proteger_ultima_presidencia" na ordem dos gatilhos
create trigger admin_tecnico_nao_se_tira_pela_api
  before update of arquivado_em on public.perfis_acesso
  for each row
  when (old.perfil = 'admin_tecnico' and old.arquivado_em is null and new.arquivado_em is not null)
  execute function interno.admin_tecnico_nao_se_tira_pela_api();

revoke all on function interno.admin_tecnico_nao_se_tira_pela_api() from public;
