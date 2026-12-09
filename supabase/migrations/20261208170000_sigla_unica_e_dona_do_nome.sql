-- =====================================================================
-- ONDA 1 — A SIGLA DA IGREJA (as duas recomendações aprovadas pelo presidente em 08/12/2026, PR #140)
--
-- As migrações 20261208150000, 20261208150100 e 20261208160000 já estão no banco de teste e não mudam no lugar.
--   * A sigla é única pela MESMA regra da busca (sem acento, maiúscula, ponto nem espaço: "IBFAV", "I.B.F.A.V." e
--     "IBF AV" são a mesma sigla), entre as igrejas não arquivadas (também a que está em análise). Antes era só sem
--     maiúscula e sem os espaços das pontas. A conferência (um gatilho) dá a mensagem de sempre, "Já existe uma igreja
--     com essa sigla.", a quem quer que grave: a secretaria na ficha, quem preside a igreja no portal, o cadastro e o
--     pedido de cadastro. O índice único é a última guarda (duas gravações ao mesmo tempo). O índice de antes
--     (igrejas_sigla_unica) fica: ele é mais fraco e não atrapalha.
--   * A sigla oficial ganha do nome conhecido (S1 da reconferência 2): quando uma igreja recebe ou muda a sigla (ou volta
--     do arquivo com ela), o nome igual a essa sigla, pela mesma regra, sai do "Também conhecida como" das outras igrejas
--     não arquivadas, na mesma transação. A auditoria guarda o antes e o depois de cada uma (o gatilho de sempre), e quem
--     preside cada uma recebe um aviso no sino, sem dizer qual igreja tomou a sigla (como a mensagem de 20261208160000).
--     O nome conhecido da própria igreja fica. A igreja arquivada não é mexida.
-- A migração NÃO entra se já houver siglas repetidas por essa regra (a produção não fica num estado quebrado): ela para
-- com a lista, e a secretaria corrige ou arquiva antes. Os nomes conhecidos que já forem a sigla de outra igreja saem
-- aqui mesmo, do mesmo jeito (com a auditoria e o aviso). Nada se apaga além do item do nome conhecido.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 0. Antes de tudo: não entra com siglas repetidas pela regra nova
-- ---------------------------------------------------------------------
do $$
declare
  v_repetidas text;
begin
  select string_agg(format('%s (%s)', t.chave, t.siglas), '; ' order by t.chave)
    into v_repetidas
    from (select k.chave, string_agg(k.sigla, ' | ' order by k.sigla) as siglas
            from (select replace(interno.chave_de_busca(g.sigla), ' ', '') as chave, g.sigla
                    from public.igrejas g
                   where g.sigla is not null and g.arquivado_em is null) k
           where k.chave <> ''
           group by k.chave
          having count(*) > 1) t;
  if v_repetidas is not null then
    raise exception 'Há siglas repetidas pela regra da busca (sem acento, maiúscula, ponto nem espaço) entre as igrejas não arquivadas: %. Corrija a sigla ou arquive a igreja antes desta migração.', v_repetidas
      using errcode = 'P0001';
  end if;
end
$$;


-- ---------------------------------------------------------------------
-- 1. A chave da sigla: a da busca, sem os espaços ("I.B.F.A.V." e "IBF AV" viram "ibfav")
-- ---------------------------------------------------------------------
create function interno.chave_da_sigla(p_sigla text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(replace(interno.chave_de_busca(p_sigla), ' ', ''), '');
$$;
comment on function interno.chave_da_sigla(text) is
  'A sigla para comparar (a regra da busca, sem os espaços): o índice único da sigla e o nome conhecido igual a ela.';


-- ---------------------------------------------------------------------
-- 2. A sigla é única pela regra da busca: a conferência com a mensagem e o índice
-- ---------------------------------------------------------------------
create function interno.conferir_sigla_unica()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_chave text := interno.chave_da_sigla(new.sigla);
begin
  if v_chave is null or new.arquivado_em is not null then
    return new;
  end if;
  if exists (select 1 from public.igrejas g
              where g.id <> new.id and g.sigla is not null and g.arquivado_em is null
                and interno.chave_da_sigla(g.sigla) = v_chave) then
    raise exception 'Já existe uma igreja com essa sigla.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
comment on function interno.conferir_sigla_unica() is
  'A sigla é única pela regra da busca entre as igrejas não arquivadas, com a mensagem de sempre (o índice é a última guarda).';

create trigger sigla_unica_pela_busca
  before insert or update of sigla, arquivado_em on public.igrejas
  for each row execute function interno.conferir_sigla_unica();

create unique index igrejas_sigla_unica_busca on public.igrejas (interno.chave_da_sigla(sigla))
  where sigla is not null and arquivado_em is null;


-- ---------------------------------------------------------------------
-- 3. A sigla oficial ganha do nome conhecido
-- ---------------------------------------------------------------------
-- Tira das outras igrejas não arquivadas o nome conhecido igual à sigla (pela chave): a auditoria de sempre guarda o
-- antes e o depois, e quem preside cada uma recebe o aviso. Devolve quantas igrejas mudaram.
create function interno.tirar_sigla_dos_nomes_conhecidos(p_igreja_id uuid, p_chave text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_igreja  record;
  v_ficam   text[];
  v_saem    text[];
  v_lista   text;
  v_mudaram integer := 0;
begin
  if p_chave is null then
    return 0;
  end if;
  for v_igreja in
    select g.id, g.nome, g.nomes_conhecidos
      from public.igrejas g
     where g.id <> p_igreja_id and g.arquivado_em is null
       and exists (select 1 from unnest(g.nomes_conhecidos) n where interno.chave_da_sigla(n) = p_chave)
     order by g.nome, g.id
       for update
  loop
    select coalesce(array_agg(t.n order by t.o) filter (where interno.chave_da_sigla(t.n) is distinct from p_chave), '{}'),
           array_agg(t.n order by t.o) filter (where interno.chave_da_sigla(t.n) = p_chave)
      into v_ficam, v_saem
      from unnest(v_igreja.nomes_conhecidos) with ordinality as t(n, o);
    update public.igrejas set nomes_conhecidos = v_ficam where id = v_igreja.id;
    -- "ZZTOP"; "ZZTOP" e "ZZ TOP"; "A", "B" e "C"
    v_lista := case when cardinality(v_saem) = 1 then format('"%s"', v_saem[1])
                    else array_to_string(array(select format('"%s"', s) from unnest(v_saem[1:cardinality(v_saem) - 1]) s), ', ')
                         || format(' e "%s"', v_saem[cardinality(v_saem)]) end;
    perform interno.notificar(
      interno.pastores_da_igreja(v_igreja.id),
      'documentos',
      'Nome conhecido retirado',
      v_igreja.nome || ': '
        || case when cardinality(v_saem) = 1 then 'o nome ' || v_lista || ' saiu' else 'os nomes ' || v_lista || ' saíram' end
        || ' de "Também conhecida como", porque agora '
        || case when cardinality(v_saem) = 1 then 'é' else 'são' end || ' a sigla de outra igreja.',
      '/minha-igreja',
      null);
    v_mudaram := v_mudaram + 1;
  end loop;
  return v_mudaram;
end;
$$;
comment on function interno.tirar_sigla_dos_nomes_conhecidos(uuid, text) is
  'Tira das outras igrejas não arquivadas o nome conhecido igual à sigla de p_igreja_id, com a auditoria e o aviso a quem preside cada uma.';

create function interno.sigla_ganha_do_nome_conhecido()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_outra record;
begin
  if new.arquivado_em is not null then
    return null;
  end if;
  perform interno.tirar_sigla_dos_nomes_conhecidos(new.id, interno.chave_da_sigla(new.sigla));
  -- a igreja que volta do arquivo traz os nomes conhecidos de antes: o que for a sigla de outra sai dela
  if tg_op = 'UPDATE' and old.arquivado_em is not null then
    for v_outra in
      select g.id, g.sigla from public.igrejas g
       where g.id <> new.id and g.sigla is not null and g.arquivado_em is null
         and interno.chave_da_sigla(g.sigla) in (select interno.chave_da_sigla(n) from unnest(new.nomes_conhecidos) n)
    loop
      perform interno.tirar_sigla_dos_nomes_conhecidos(v_outra.id, interno.chave_da_sigla(v_outra.sigla));
    end loop;
  end if;
  return null;
end;
$$;
comment on function interno.sigla_ganha_do_nome_conhecido() is
  'A igreja que recebe ou muda a sigla (ou volta do arquivo) tira esse nome do "Também conhecida como" das outras; a que '
  'volta do arquivo perde o nome conhecido que for a sigla de outra.';

create trigger sigla_ganha_do_nome_conhecido
  after insert or update of sigla, arquivado_em on public.igrejas
  for each row execute function interno.sigla_ganha_do_nome_conhecido();

-- Os nomes conhecidos que já são a sigla de outra igreja saem agora, do mesmo jeito
do $$
declare
  v_igreja record;
begin
  for v_igreja in
    select g.id, g.sigla from public.igrejas g
     where g.sigla is not null and g.arquivado_em is null
     order by g.nome, g.id
  loop
    perform interno.tirar_sigla_dos_nomes_conhecidos(v_igreja.id, interno.chave_da_sigla(v_igreja.sigla));
  end loop;
end
$$;


-- ---------------------------------------------------------------------
-- Permissões
-- ---------------------------------------------------------------------
-- a função do índice roda com quem muda a igreja (qualquer insert ou update da sigla ou do arquivo): o login e o
-- service_role; ela chama a chave da busca, que também precisa
revoke all on function interno.chave_da_sigla(text) from public;
grant execute on function interno.chave_da_sigla(text) to authenticated, service_role;
grant execute on function interno.chave_de_busca(text) to service_role;
revoke all on function interno.conferir_sigla_unica() from public;
revoke all on function interno.tirar_sigla_dos_nomes_conhecidos(uuid, text) from public;
revoke all on function interno.sigla_ganha_do_nome_conhecido() from public;
