-- =====================================================================
-- Lançamento de 03/12/2026 — Ministros e inscrições: o aviso de ministro já cadastrado
--
-- Decisão do presidente (25/11/2026): ao cadastrar um ministro, se já existe alguém com o mesmo nome, e-mail ou
-- telefone, a tela mostra "já existe" e pede confirmação antes de salvar (no dia 03/12 o cadastro é ao vivo, e a mesma
-- pessoa cadastrada duas vezes vira dois números). O banco procura os parecidos:
--   * o nome sem acento, sem maiúscula e sem os espaços a mais;
--   * o e-mail sem maiúscula;
--   * o telefone só pelos números, comparando os 8 últimos (com ou sem o DDD, o +55 e o 9 da frente).
-- Campo vazio não conta. Só a secretaria e a presidência perguntam (elas já leem o cadastro inteiro).
-- O CPF não entra no cadastro (vai na ficha): o CPF repetido o banco já barra (pessoas_cpf_unico).
-- =====================================================================

create function interno.nome_para_comparar(p_nome text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(
    regexp_replace(
      lower(translate(coalesce(p_nome, ''),
                      'áàâãäåéèêëíìîïóòôõöúùûüçñýÁÀÂÃÄÅÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑÝ',
                      'aaaaaaeeeeiiiiooooouuuucnyaaaaaaeeeeiiiiooooouuuucny')),
      '\s+', ' ', 'g'),
    ' ');
$$;

create function interno.telefone_para_comparar(p_telefone text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when char_length(d) >= 8 then right(d, 8) end
  from (select regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g') as d) x;
$$;

create function interno.parecidos_no_cadastro(p_nome text, p_email text, p_telefone text)
returns table (pessoa_id uuid, nome text, numero_registro integer, situacao text, mesmo text[])
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_nome     text;
  v_email    text;
  v_telefone text;
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência procuram no cadastro.' using errcode = '42501';
  end if;
  if char_length(coalesce(p_nome, '')) > 200 or char_length(coalesce(p_email, '')) > 254
     or char_length(coalesce(p_telefone, '')) > 40 then
    raise exception 'O nome, o e-mail ou o telefone estão grandes demais.' using errcode = 'P0001';
  end if;
  v_nome := trim(interno.nome_para_comparar(p_nome));
  if v_nome = '' then
    v_nome := null;
  end if;
  v_email := nullif(lower(trim(coalesce(p_email, ''))), '');
  v_telefone := interno.telefone_para_comparar(p_telefone);

  return query
  select
    p.id,
    p.nome,
    a.numero_registro,
    case
      when a.id is null then 'sem_associacao'
      when a.arquivado_em is not null then 'arquivado'
      else a.situacao::text
    end,
    array_remove(array[
      case when v_nome is not null and trim(interno.nome_para_comparar(p.nome)) = v_nome then 'nome' end,
      case when v_email is not null and lower(trim(p.email)) = v_email then 'email' end,
      case when v_telefone is not null and interno.telefone_para_comparar(p.telefone) = v_telefone then 'telefone' end
    ], null)
  from public.pessoas p
  left join lateral (
    select x.id, x.numero_registro, x.situacao, x.arquivado_em
    from public.associados x
    where x.pessoa_id = p.id
    order by (x.arquivado_em is null) desc, x.criado_em desc
    limit 1
  ) a on true
  where p.arquivado_em is null
    and (
      (v_nome is not null and trim(interno.nome_para_comparar(p.nome)) = v_nome)
      or (v_email is not null and lower(trim(p.email)) = v_email)
      or (v_telefone is not null and interno.telefone_para_comparar(p.telefone) = v_telefone)
    )
  order by p.nome
  limit 10;
end;
$$;
comment on function interno.parecidos_no_cadastro(text, text, text) is
  'Quem já está no cadastro com o mesmo nome (sem acento), e-mail ou telefone (os 8 últimos números): o aviso antes de cadastrar um ministro. Só a secretaria e a presidência.';

create function public.parecidos_no_cadastro(p_nome text, p_email text, p_telefone text)
returns table (pessoa_id uuid, nome text, numero_registro integer, situacao text, mesmo text[])
language sql
stable
security invoker
set search_path = ''
as $$
  select * from interno.parecidos_no_cadastro(p_nome, p_email, p_telefone);
$$;

revoke all on function interno.nome_para_comparar(text) from public;
revoke all on function interno.telefone_para_comparar(text) from public;
revoke all on function interno.parecidos_no_cadastro(text, text, text) from public;
grant execute on function interno.parecidos_no_cadastro(text, text, text) to authenticated;
revoke all on function public.parecidos_no_cadastro(text, text, text) from public, anon;
grant execute on function public.parecidos_no_cadastro(text, text, text) to authenticated;
