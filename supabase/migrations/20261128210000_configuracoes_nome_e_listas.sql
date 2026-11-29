-- =====================================================================
-- Configurações em cartões (configuracoes-2, 32.2, rodada 38, aprovada em 27/11/2026)
--
-- A tela nova das Configurações abre em cartões, um por assunto. Duas partes dela pedem o banco:
--
--   1. Dados do COMEP: o desenho traz o Nome e a Sigla, que a dados_comep não tinha (o site os escrevia no código).
--      Entram como colunas, com os valores de hoje de partida. Quem muda é quem já mudava os outros dados (a
--      secretaria, a presidência e o administrador técnico), e a mudança fica na auditoria, como o resto da linha.
--      Os dois passam pela mesma limpeza do nome e do telefone das pessoas (interno.sem_invisiveis) e não podem ficar
--      vazios. A chave PIX e a conta do COMEP NÃO entram aqui: o visitante lê esta tabela (fin-lancamento, depois).
--   2. As listas: ao lado de cada título de ministro e de cada bairro, quantos usam ("14 ministros", "6 igrejas").
--      public.uso_das_listas() conta os associados ativos pelo título de hoje (o último registrado, como na
--      vw_associados) e as igrejas que não foram arquivadas pelo bairro. Só quem vê as Configurações chama (a
--      secretaria, a tesouraria, a presidência e o administrador técnico); os outros recebem o mesmo 42501.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. O nome e a sigla do COMEP
-- ---------------------------------------------------------------------
alter table public.dados_comep
  add column nome  text not null default 'Conselho de Ministros Evangélicos de Parauapebas'
    check (char_length(nome) between 3 and 120),
  add column sigla text not null default 'COMEP'
    check (char_length(sigla) between 2 and 20);
comment on column public.dados_comep.nome is 'O nome do COMEP, como aparece no site (Configurações › Dados do COMEP).';
comment on column public.dados_comep.sigla is 'A sigla do COMEP, como aparece no site (Configurações › Dados do COMEP).';

grant update (nome, sigla) on public.dados_comep to authenticated;

create function interno.limpar_nome_e_sigla_do_comep()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.nome is distinct from old.nome then
    new.nome := interno.sem_invisiveis(new.nome);
    if coalesce(new.nome, '') = '' then
      raise exception 'Escreva o nome do COMEP.' using errcode = 'P0001';
    end if;
    if char_length(new.nome) not between 3 and 120 then
      raise exception 'O nome do COMEP precisa ter de 3 a 120 letras.' using errcode = 'P0001';
    end if;
  end if;
  if tg_op = 'INSERT' or new.sigla is distinct from old.sigla then
    new.sigla := interno.sem_invisiveis(new.sigla);
    if coalesce(new.sigla, '') = '' then
      raise exception 'Escreva a sigla do COMEP.' using errcode = 'P0001';
    end if;
    if char_length(new.sigla) not between 2 and 20 then
      raise exception 'A sigla precisa ter de 2 a 20 letras.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;
comment on function interno.limpar_nome_e_sigla_do_comep() is
  'Limpa o nome e a sigla do COMEP em toda gravação (como o nome das pessoas) e explica o limite.';

create trigger limpar_nome_e_sigla_do_comep
  before insert or update of nome, sigla on public.dados_comep
  for each row execute function interno.limpar_nome_e_sigla_do_comep();

revoke all on function interno.limpar_nome_e_sigla_do_comep() from public;


-- ---------------------------------------------------------------------
-- 2. Quantos usam cada título e cada bairro (Configurações › As listas)
-- ---------------------------------------------------------------------
create function interno.uso_das_listas()
returns table (lista text, id uuid, usos integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not interno.tenho_perfil('secretaria', 'tesouraria', 'presidencia', 'admin_tecnico') then
    raise exception 'Só quem cuida das Configurações vê as listas.' using errcode = '42501';
  end if;

  return query
  select 'titulos_ministeriais'::text, t.id, count(atual.pessoa_id)::integer
  from public.titulos_ministeriais t
  left join lateral (
    select a.pessoa_id
    from public.associados a
    where a.arquivado_em is null
      and a.situacao = 'ativo'
      and (
        select tp.titulo_id
        from public.titulos_pessoa tp
        where tp.pessoa_id = a.pessoa_id and tp.arquivado_em is null
        order by tp.criado_em desc
        limit 1
      ) = t.id
  ) atual on true
  where t.arquivado_em is null
  group by t.id;

  return query
  select 'bairros'::text, b.id, count(i.id)::integer
  from public.bairros b
  left join public.igrejas i on i.bairro_id = b.id and i.arquivado_em is null
  where b.arquivado_em is null
  group by b.id;
end;
$$;
comment on function interno.uso_das_listas() is
  'Quantos associados ativos têm cada título hoje e quantas igrejas há em cada bairro (Configurações › As listas).';

create function public.uso_das_listas()
returns table (lista text, id uuid, usos integer)
language sql
stable
security invoker
set search_path = ''
as $$
  select * from interno.uso_das_listas();
$$;

revoke all on function interno.uso_das_listas() from public;
grant execute on function interno.uso_das_listas() to authenticated;
revoke all on function public.uso_das_listas() from public, anon;
grant execute on function public.uso_das_listas() to authenticated;
