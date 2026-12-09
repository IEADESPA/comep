-- =====================================================================
-- ONDA 1 — A BUSCA DA IGREJA (rodada 39, tela 9.26, aprovada pelo presidente em 08/12/2026)
--
-- O pedido do presidente na tela 9.23 (27/11/2026): a mesma igreja é chamada de muitos jeitos, e o ministro marca a
-- errada. Agora uma busca só, no servidor, serve aos três lugares que escolhem a igreja (o "Quero me associar", a troca
-- de igreja em Meu perfil e a secretaria ligando o ministro "em regularização"):
--   * acha pelo CNPJ (só o inteiro, com ou sem pontos; aceita o CNPJ com letras), pela sigla, pelo nome (a razão
--     social, como no Cartão CNPJ) e pelos nomes conhecidos, com ou sem acento, em maiúscula ou minúscula e por um
--     pedaço; "parecido" quando as palavras batem pelo começo ("água viva" acha "Águas Vivas");
--   * o texto comprido (o que o ministro escreveu no pedido, com o bairro ou o "AD": "AD Água Viva Cidade Nova", que a
--     secretaria vê já na busca do "Ligar à igreja"; M1 do portão de 08/12/2026): a sigla inteira entre as palavras
--     acha, para qualquer login; e, para a secretaria e a presidência (que ligam o ministro e veem o CNPJ e a situação
--     para distinguir), com três palavras ou mais basta que duas batam (a de uma ou duas letras, só inteira), e as que
--     mais batem vêm primeiro. Com uma ou duas palavras, e para o ministro no pedido e na troca, continuam todas (senão
--     quem tem a igreja fora do sistema veria as que só dividem duas palavras com a dele, e marcaria a errada);
--   * devolve a qualquer login só o nome, a sigla, o bairro e por onde achou (S1-02; pergunta 2 da rodada: sem a
--     denominação). O CNPJ e a situação, só à secretaria e à presidência. O CNPJ digitado nunca volta para quem digitou;
--   * nunca a igreja arquivada nem a que está em análise; no máximo 20.
-- Os nomes conhecidos (pergunta 1): o campo novo "Também conhecida como", com até 20 nomes de 2 a 80 letras. Quem muda:
-- a secretaria, a presidência e quem preside a igreja, sem conferência (não é documento), pela função
-- `salvar_nomes_conhecidos`; a auditoria guarda o antes e o depois. Ninguém grava direto na tabela, e a coluna só sai
-- pela ficha da igreja (`fichas_das_igrejas`). Eles servem só para achar a igreja: não vão para a credencial, o recibo
-- nem o site.
-- Sem extensão nova (sem unaccent nem pg_trgm): o PGlite dos testes e a produção ficam iguais. Nada se apaga.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. A chave de busca: sem acento, minúscula, só letras e números (o resto vira espaço)
-- ---------------------------------------------------------------------
create function interno.chave_de_busca(p_texto text)
returns text
language sql
immutable
set search_path = ''
as $$
  select btrim(regexp_replace(
    lower(translate(coalesce(p_texto, ''),
      'ÁÀÂÃÄÅáàâãäåÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñÝýÿ',
      'AAAAAAaaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNnYyy')),
    '[^a-z0-9]+', ' ', 'g'));
$$;
comment on function interno.chave_de_busca(text) is
  'O texto para comparar na busca: sem acento, minúsculo, só letras e números separados por um espaço.';

-- As palavras da busca que distinguem uma igreja (as de ligação e "igreja" não contam, como em nomeDeIgreja.ts)
create function interno.palavras_da_busca(p_chave text)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select coalesce(array_agg(w), '{}')
  from unnest(string_to_array(coalesce(p_chave, ''), ' ')) w
  where w <> '' and w <> all (array['igreja', 'igr', 'ig', 'de', 'da', 'do', 'das', 'dos', 'e']);
$$;

-- "Parecido": cada palavra da busca é o começo de alguma palavra do nome
create function interno.palavras_batem(p_alvo text, p_palavras text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select cardinality(p_palavras) > 0 and not exists (
    select 1 from unnest(p_palavras) w
    where not exists (select 1 from unnest(string_to_array(coalesce(p_alvo, ''), ' ')) a where starts_with(a, w))
  );
$$;

-- Quantas palavras da busca batem: o começo de alguma palavra do nome; a de uma ou duas letras ("AD"), só a palavra
-- inteira (senão o "ad" de "AD Água Viva" bateria com "Adventista"). A palavra repetida conta uma vez ("nova nova
-- batista" não acha a igreja em que só "nova" bate; R2 da reconferência)
create function interno.palavras_que_batem(p_alvo text, p_palavras text[])
returns integer
language sql
immutable
set search_path = ''
as $$
  select count(distinct w)::int from unnest(p_palavras) w
  where exists (
    select 1 from unnest(string_to_array(coalesce(p_alvo, ''), ' ')) a
    where case when length(w) <= 2 then a = w else starts_with(a, w) end
  );
$$;


-- ---------------------------------------------------------------------
-- 2. "Também conhecida como"
-- ---------------------------------------------------------------------
create function interno.nomes_conhecidos_validos(p_nomes text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_nomes is not null and cardinality(p_nomes) <= 20 and not exists (
    select 1 from unnest(p_nomes) n
    where n is null or length(n) not between 2 and 80 or n <> btrim(n) or interno.tem_caractere_invisivel(n)
  );
$$;

alter table public.igrejas
  add column nomes_conhecidos text[] not null default '{}'
    constraint igrejas_nomes_conhecidos_validos check (interno.nomes_conhecidos_validos(nomes_conhecidos));
comment on column public.igrejas.nomes_conhecidos is
  'Também conhecida como (rodada 39, 08/12/2026): os nomes pelos quais o povo chama a igreja. Só para achá-la na busca; '
  'não vão para a credencial, o recibo nem o site. Grava-se só por salvar_nomes_conhecidos.';
-- sem grant de select nem de update à API: a coluna sai pela ficha (fichas_das_igrejas) e entra pela função

create function interno.salvar_nomes_conhecidos(p_igreja_id uuid, p_nomes text[])
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limpos text[] := '{}';
  v_chaves text[] := '{}';
  v_nome   text;
  v_limpo  text;
  v_chave  text;
begin
  -- quem não é da secretaria nem da presidência recebe o mesmo "sem permissão" para a igreja que não existe
  if not ((select interno.tenho_perfil('secretaria', 'presidencia'))
          or p_igreja_id in (select x from interno.igrejas_que_cuido() x)) then
    raise exception 'Só a secretaria, a presidência ou quem preside a igreja mudam os nomes pelos quais ela é conhecida.'
      using errcode = '42501';
  end if;
  perform 1 from public.igrejas where id = p_igreja_id and arquivado_em is null for update;
  if not found then
    raise exception 'Esta igreja não está no sistema.' using errcode = 'P0001';
  end if;
  if cardinality(coalesce(p_nomes, '{}')) > 40 then
    raise exception 'Até 20 nomes por igreja.' using errcode = 'P0001';
  end if;
  foreach v_nome in array coalesce(p_nomes, '{}') loop
    if interno.tem_caractere_invisivel(v_nome) then
      raise exception 'Um dos nomes tem um caractere que não aparece. Escreva o nome de novo.' using errcode = 'P0001';
    end if;
    v_limpo := btrim(regexp_replace(coalesce(v_nome, ''), '\s+', ' ', 'g'));
    continue when v_limpo = '';
    if length(v_limpo) not between 2 and 80 then
      raise exception 'Cada nome tem de 2 a 80 letras.' using errcode = 'P0001';
    end if;
    v_chave := interno.chave_de_busca(v_limpo);
    if v_chave = '' then
      raise exception 'Escreva o nome com letras.' using errcode = 'P0001';
    end if;
    -- o mesmo nome com outro acento ou outra maiúscula fica uma vez só
    continue when v_chave = any (v_chaves);
    v_chaves := v_chaves || v_chave;
    v_limpos := v_limpos || v_limpo;
  end loop;
  if cardinality(v_limpos) > 20 then
    raise exception 'Até 20 nomes por igreja.' using errcode = 'P0001';
  end if;
  update public.igrejas set nomes_conhecidos = v_limpos where id = p_igreja_id;
  return v_limpos;
end;
$$;
comment on function interno.salvar_nomes_conhecidos(uuid, text[]) is
  'Grava a lista inteira de nomes conhecidos da igreja (a secretaria, a presidência ou quem preside a igreja; sem conferência).';


-- ---------------------------------------------------------------------
-- 3. A busca
-- ---------------------------------------------------------------------
create function interno.buscar_igrejas(p_texto text)
returns table (
  id             uuid,
  nome           text,
  sigla          text,
  bairro         text,
  achada_por     text,
  parecido       boolean,
  nome_conhecido text,
  cnpj           text,
  situacao       text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_texto    text := left(coalesce(p_texto, ''), 200);
  v_q        text;
  v_junto    text;
  v_palavras text[];
  v_cnpj     text;
  v_ve_tudo  boolean := (select interno.tenho_perfil('secretaria', 'presidencia'));
begin
  if auth.uid() is null then
    raise exception 'Entre no sistema para procurar a igreja.' using errcode = '42501';
  end if;
  v_q := interno.chave_de_busca(v_texto);
  v_junto := replace(v_q, ' ', '');
  v_palavras := interno.palavras_da_busca(v_q);
  -- o CNPJ só inteiro: 14 caracteres depois de tirar os pontos, a barra, o traço e os espaços (12 letras ou números e
  -- os 2 dígitos), nunca um pedaço, para ninguém descobrir CNPJ chutando números
  v_cnpj := upper(regexp_replace(v_texto, '[[:space:]./-]', '', 'g'));
  if v_cnpj !~ '^[0-9A-Z]{12}[0-9]{2}$' then
    v_cnpj := null;
  end if;
  if length(v_junto) < 2 and v_cnpj is null then
    return;
  end if;

  return query
  with candidatas as (
    select g.id as igreja, g.nome as g_nome, g.sigla as g_sigla, b.nome as g_bairro, g.cnpj as g_cnpj,
           g.nomes_conhecidos as g_conhecidos,
           interno.chave_de_busca(g.nome) as k_nome, replace(interno.chave_de_busca(g.sigla), ' ', '') as k_sigla
    from public.igrejas g
    left join public.bairros b on b.id = g.bairro_id
    where g.arquivado_em is null and g.cadastro <> 'em_analise'
  ),
  conhecidos as (
    select c.igreja, n as conhecido, interno.chave_de_busca(n) as k_conhecido
    from candidatas c, unnest(c.g_conhecidos) n
  ),
  achados as (
    select c.igreja, 1 as ordem, 0 as pontos, 'cnpj' as por, false as par, null::text as qual
    from candidatas c where v_cnpj is not null and c.g_cnpj = v_cnpj
    union all
    select c.igreja, 2, 0, 'sigla', false, null from candidatas c where v_junto <> '' and c.k_sigla = v_junto
    union all
    select c.igreja, 3, 0, 'nome', false, null from candidatas c where v_q <> '' and position(v_q in c.k_nome) > 0
    union all
    select k.igreja, 4, 0, 'nome_conhecido', false, k.conhecido from conhecidos k where v_q <> '' and position(v_q in k.k_conhecido) > 0
    union all
    select c.igreja, 5, 0, 'sigla', false, null from candidatas c where length(v_junto) >= 2 and position(v_junto in c.k_sigla) > 0
    union all
    select c.igreja, 6, 0, 'nome', true, null from candidatas c where interno.palavras_batem(c.k_nome, v_palavras)
    union all
    select k.igreja, 7, 0, 'nome_conhecido', true, k.conhecido from conhecidos k where interno.palavras_batem(k.k_conhecido, v_palavras)
    -- o texto comprido (M1 do portão): a sigla inteira entre as palavras ("ieadmav cidade nova"); a de uma ou duas
    -- letras não, para o "AD" do texto não achar a igreja de sigla "AD"
    union all
    select c.igreja, 8, 0, 'sigla', false, null from candidatas c
    where cardinality(v_palavras) >= 2 and length(c.k_sigla) >= 3 and c.k_sigla = any (v_palavras)
    -- e, para a secretaria e a presidência, com três palavras ou mais duas que batem bastam; as que mais batem vêm
    -- primeiro (o ministro, no pedido e na troca, continua com todas as palavras)
    union all
    select x.igreja, 9, x.pontos, 'nome', true, null
    from (select c.igreja, interno.palavras_que_batem(c.k_nome, v_palavras) as pontos
          from candidatas c where v_ve_tudo and cardinality(v_palavras) >= 3) x
    where x.pontos >= 2
    union all
    select x.igreja, 9, x.pontos, 'nome_conhecido', true, x.conhecido
    from (select k.igreja, k.conhecido, interno.palavras_que_batem(k.k_conhecido, v_palavras) as pontos
          from conhecidos k where v_ve_tudo and cardinality(v_palavras) >= 3) x
    where x.pontos >= 2
  ),
  melhor as (
    select distinct on (a.igreja) a.igreja, a.ordem, a.pontos, a.por, a.par, a.qual
    from achados a
    order by a.igreja, a.ordem, a.pontos desc
  )
  select c.igreja, c.g_nome, c.g_sigla, c.g_bairro, m.por, m.par, m.qual,
         case when v_ve_tudo then c.g_cnpj end,
         case when v_ve_tudo then interno.situacao_igreja(c.igreja) ->> 'situacao' end
  from melhor m
  join candidatas c on c.igreja = m.igreja
  order by m.ordem, m.pontos desc, c.g_nome
  limit 20;
end;
$$;
comment on function interno.buscar_igrejas(text) is
  'A busca da igreja (9.26): CNPJ inteiro, sigla, nome e nomes conhecidos; para a secretaria e a presidência, com três '
  'palavras ou mais, duas que batem bastam (as que mais batem primeiro). A qualquer login, só nome, sigla, bairro e por onde achou; o CNPJ e a situação '
  'só à secretaria e à presidência.';


-- ---------------------------------------------------------------------
-- 4. As portas da API e as permissões
-- ---------------------------------------------------------------------
create function public.buscar_igrejas(p_texto text)
returns table (id uuid, nome text, sigla text, bairro text, achada_por text, parecido boolean, nome_conhecido text, cnpj text, situacao text)
language sql stable security invoker set search_path = '' as $$
  select * from interno.buscar_igrejas(p_texto);
$$;
create function public.salvar_nomes_conhecidos(p_igreja_id uuid, p_nomes text[])
returns text[]
language sql volatile security invoker set search_path = '' as $$
  select interno.salvar_nomes_conhecidos(p_igreja_id, p_nomes);
$$;
-- o prazo para ligar a igreja escrita (a regra de 27/11/2026), só a data: o candidato lê no "Seguir com o nome que
-- escrevi" ("em regularização, com prazo até a próxima assembleia"); a configuração continua fechada
create function public.prazo_ligar_igreja()
returns date
language sql stable security invoker set search_path = '' as $$
  select interno.prazo_ligar_igreja();
$$;
comment on function public.prazo_ligar_igreja() is
  'O prazo para ligar a igreja escrita no pedido (só a data), para qualquer login: o "Seguir com o nome que escrevi" (9.26).';

revoke all on function interno.chave_de_busca(text) from public;
revoke all on function interno.palavras_da_busca(text) from public;
revoke all on function interno.palavras_batem(text, text[]) from public;
revoke all on function interno.palavras_que_batem(text, text[]) from public;
revoke all on function interno.nomes_conhecidos_validos(text[]) from public;
grant execute on function interno.chave_de_busca(text) to authenticated;
grant execute on function interno.palavras_da_busca(text) to authenticated;
grant execute on function interno.palavras_batem(text, text[]) to authenticated;
grant execute on function interno.palavras_que_batem(text, text[]) to authenticated;
-- a restrição da coluna roda com quem muda a igreja (qualquer update na linha): o service_role também
grant execute on function interno.nomes_conhecidos_validos(text[]) to authenticated, service_role;
revoke all on function interno.buscar_igrejas(text) from public;
grant execute on function interno.buscar_igrejas(text) to authenticated;
revoke all on function interno.salvar_nomes_conhecidos(uuid, text[]) from public;
grant execute on function interno.salvar_nomes_conhecidos(uuid, text[]) to authenticated;
revoke all on function public.buscar_igrejas(text) from public, anon;
grant execute on function public.buscar_igrejas(text) to authenticated;
revoke all on function public.salvar_nomes_conhecidos(uuid, text[]) from public, anon;
grant execute on function public.salvar_nomes_conhecidos(uuid, text[]) to authenticated;
revoke all on function public.prazo_ligar_igreja() from public, anon;
grant execute on function public.prazo_ligar_igreja() to authenticated;
