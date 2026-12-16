-- =====================================================================
-- O "Marcar todos" do sino marca só o que a pessoa viu (issue #143, m5; achado no portão do #142, 09/12/2026)
--
-- Antes, o site mandava null para interno.marcar_notificacoes_lidas, e o banco marcava TODOS os não lidos da pessoa,
-- também o aviso que chegou depois da última leitura do sino: a pessoa podia nunca ver um aviso novo.
--
--   1. A leitura do sino (interno.minhas_notificacoes) diz até onde chegou: 'ultima_chegada' é quando chegou
--      (criado_em) o aviso mais novo que ela viu, entre os da lista e os que ficam fora dela e entram na contagem
--      ('nao_lidas'). A chegada, e não o 'quando' (a ordem do sino): o aviso dos documentos nasce na primeira leitura
--      do dia com o 'quando' no passado. Ela sai da mesma passada da contagem: a leitura, pedida em toda página, não
--      fica mais pesada. O resto da função é igual ao da 20261128203000; o site de antes ignora a chave nova.
--   2. A função nova interno.marcar_todas_notificacoes_lidas(p_ate): marca os meus não lidos que chegaram até p_ate
--      (a 'ultima_chegada' da leitura que a tela mostra). Sem a data, não marca nada. Nome novo, e não outra versão
--      de marcar_notificacoes_lidas: o PostgREST escolhe entre as versões pelo nome dos parâmetros.
--   3. interno.marcar_notificacoes_lidas fica como está: o site de antes (e o aplicativo guardado no aparelho, até
--      atualizar) a chama com a lista e com null.
-- Nenhuma tabela muda; nada se apaga. A volta: projetos/comep/trabalho/construcao/volta-sino-menores.sql, na bancada.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. A leitura do sino diz até onde chegou
-- ---------------------------------------------------------------------
create or replace function interno.minhas_notificacoes(p_limite integer default 30)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := (select interno.minha_pessoa_id());
begin
  if v_eu is null then
    return jsonb_build_object('itens', '[]'::jsonb, 'nao_lidas', 0, 'ultima_chegada', null);
  end if;
  -- os avisos do dia: só quando o dia ainda não foi gerado, e só se ninguém estiver gerando agora (a trava é a mesma
  -- da geração; quem a pega aqui gera, e a geração a pega de novo na mesma transação, sem esperar)
  if not exists (select 1 from public.config_notificacoes where id and ultimo_dia_gerado = current_date)
     and pg_try_advisory_xact_lock(hashtext('comep: avisos do dia')) then
    perform interno.gerar_avisos_do_dia();
  end if;
  return jsonb_build_object(
    'itens', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', n.id, 'tipo', n.tipo, 'titulo', n.titulo, 'texto', n.texto, 'link', n.link, 'urgente', n.urgente,
        'quando', n.quando, 'lida_em', n.lida_em,
        'enviada_por', (select nome from public.pessoas where id = n.enviada_por)
      ) order by n.quando desc, n.criado_em desc)
      from (
        select * from public.notificacoes
        where pessoa_id = v_eu and arquivado_em is null
        order by quando desc, criado_em desc
        limit greatest(1, least(coalesce(p_limite, 30), 100))
      ) n
    ), '[]'::jsonb)
  ) || (
    -- numa passada só (toda página pede esta leitura): os não lidos e até onde o "Marcar todos" marca (#143), que é a
    -- chegada do aviso mais novo que esta leitura viu
    select jsonb_build_object('nao_lidas', count(*) filter (where lida_em is null), 'ultima_chegada', max(criado_em))
    from public.notificacoes
    where pessoa_id = v_eu and arquivado_em is null
  );
end;
$$;


-- ---------------------------------------------------------------------
-- 2. "Marcar todos": só os que chegaram até a leitura que a tela mostra
-- ---------------------------------------------------------------------
create function interno.marcar_todas_notificacoes_lidas(p_ate timestamptz)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := (select interno.minha_pessoa_id());
  v_n integer;
begin
  if v_eu is null then
    raise exception 'Entre no sistema para ver os seus avisos.' using errcode = '42501';
  end if;
  -- sem a data (nula), a comparação não vale para nenhum: não marca nada
  update public.notificacoes
  set lida_em = now()
  where pessoa_id = v_eu and lida_em is null and arquivado_em is null
    and criado_em <= p_ate;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

create function public.marcar_todas_notificacoes_lidas(p_ate timestamptz)
returns integer language sql security invoker set search_path = '' as $$ select interno.marcar_todas_notificacoes_lidas(p_ate); $$;


-- ---------------------------------------------------------------------
-- 3. Permissões: só quem tem login
-- ---------------------------------------------------------------------
revoke all on function interno.marcar_todas_notificacoes_lidas(timestamptz) from public, anon;
grant execute on function interno.marcar_todas_notificacoes_lidas(timestamptz) to authenticated;
revoke all on function public.marcar_todas_notificacoes_lidas(timestamptz) from public, anon;
grant execute on function public.marcar_todas_notificacoes_lidas(timestamptz) to authenticated;
