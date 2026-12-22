-- A Auditoria do administrador técnico (decisão da coordenação do projeto de 22/12/2026, pergunta 13): ele vê que houve
-- uma mudança, onde e quando, sem nomes nem valores. A regra é do banco, e a tela segue o que ele entrega.
--
--   1. A tabela da auditoria só a presidência lê.
--   2. public.auditoria_resumida, só para o administrador técnico, devolve o número do registro, a área e a hora. Quem fez,
--      o registro mudado, o antes e o depois não saem dela.
--
-- Os gatilhos que gravam a auditoria e as funções que a leem por dentro (quem mexeu nos meus dados, quem liberou a
-- cobrança) não mudam: elas rodam com o dono do banco e têm as próprias regras. Nenhum dado muda.

-- A troca da regra pede a tabela só para si por um instante. Se ela estiver ocupada, a migração desiste em 5 s, sem mudar nada, e é só
-- repetir: assim, quem está usando o sistema não fica esperando atrás dela.
set local lock_timeout = '5s';


-- ---------------------------------------------------------------------
-- 1. A tabela: só a presidência
-- ---------------------------------------------------------------------
drop policy "auditoria: presidência e administrador técnico" on public.auditoria;
create policy "auditoria: só a presidência"
  on public.auditoria for select to authenticated
  using ((select interno.tenho_perfil('presidencia')));


-- ---------------------------------------------------------------------
-- 2. O resumo: houve uma mudança, onde e quando
-- ---------------------------------------------------------------------
-- p_desde: o começo do período (nulo: desde sempre). p_antes_de: o último registro já lido (nulo: do mais novo), para o
-- "Carregar mais". p_areas: só estas áreas (nulo: todas). p_limite: no máximo 100 por vez.
create function interno.auditoria_resumida(p_desde timestamptz, p_antes_de bigint, p_areas text[], p_limite integer)
returns table (id bigint, tabela text, ocorrido_em timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select interno.tenho_perfil('admin_tecnico')) then
    raise exception 'O resumo da auditoria é do administrador técnico.' using errcode = '42501';
  end if;
  return query
    select a.id, a.tabela, a.ocorrido_em
    from public.auditoria a
    where (p_desde is null or a.ocorrido_em >= p_desde)
      and (p_antes_de is null or a.id < p_antes_de)
      and (p_areas is null or a.tabela = any (p_areas))
    order by a.id desc
    limit greatest(least(coalesce(p_limite, 100), 100), 0);
end;
$$;
comment on function interno.auditoria_resumida(timestamptz, bigint, text[], integer) is
  'A auditoria para o administrador técnico: houve uma mudança, onde e quando, sem nomes nem valores (22/12/2026).';

create function public.auditoria_resumida(p_desde timestamptz, p_antes_de bigint, p_areas text[], p_limite integer)
returns table (id bigint, tabela text, ocorrido_em timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
  select * from interno.auditoria_resumida(p_desde, p_antes_de, p_areas, p_limite);
$$;

revoke all on function interno.auditoria_resumida(timestamptz, bigint, text[], integer) from public;
grant execute on function interno.auditoria_resumida(timestamptz, bigint, text[], integer) to authenticated;
revoke all on function public.auditoria_resumida(timestamptz, bigint, text[], integer) from public, anon;
grant execute on function public.auditoria_resumida(timestamptz, bigint, text[], integer) to authenticated;
