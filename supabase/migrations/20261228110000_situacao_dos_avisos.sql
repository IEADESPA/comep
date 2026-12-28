-- Avisos no celular: a situação do envio mais clara, e o aviso vencido fora da fila (issue #229).
--
--   1. interno.fila_do_celular: o que ainda vai ao celular, numa regra só, para o envio e para a tela. É a regra que estava
--      dentro de interno.push_pendentes, com uma a mais: o aviso do mural com a validade vencida não vai. Ele só sai desta
--      fila: nada é arquivado nem marcado, e o mural e o sino continuam como estão. Com a validade nova, volta.
--   2. interno.envio_atrasado: o que passou do tempo normal de espera (30 minutos, sem contar o silêncio da noite).
--   3. interno.push_pendentes lê a fila de 1. Mesma assinatura e mesmo retorno: a função de envio
--      (supabase/functions/enviar-avisos) não muda e não precisa ser publicada de novo.
--   4. interno.situacao_dos_avisos conta a mesma fila. Antes contava também o que o envio não ia mandar (o assunto que a
--      pessoa desligou e o aviso de que o envio já desistiu). Diz desde quando esperam e quantos estão atrasados.
--
-- Nenhuma tabela nem dado muda. O site de antes funciona com este banco; o novo precisa dele: primeiro o banco.
-- O teste: testes/banco/situacao_dos_avisos.test.ts.


-- ---------------------------------------------------------------------
-- 1. A fila do celular
-- ---------------------------------------------------------------------
-- Só de quem ativou, no assunto que a pessoa quer, ainda não lido nem enviado, dos últimos 3 dias e com menos de 5
-- tentativas. "espera_a_noite": das 22h às 7h, este espera (quem usa confere a hora). Falta ter um aparelho: quem usa
-- cruza com public.inscricoes_push.
create view interno.fila_do_celular
with (security_invoker = true)
as
select n.id, n.pessoa_id, n.titulo, n.texto, n.link, n.urgente, n.quando, n.criado_em, n.enviada_por, pr.ativou_em,
       pr.silencio_noite and not n.urgente as espera_a_noite
from public.notificacoes n
join public.notificacao_preferencias pr on pr.pessoa_id = n.pessoa_id and pr.arquivado_em is null and pr.ativou_em is not null
where n.arquivado_em is null and n.push_enviado_em is null and n.lida_em is null
  and n.quando > now() - interval '3 days' and n.push_tentativas < 5
  and not (n.tipo = any (pr.tipos_desligados))
  -- o aviso do mural vencido, pela ligação que a notificação guarda com ele (interno.notificar_aviso_mural)
  and not exists (
    select 1 from public.avisos a
    where n.tipo = 'mural' and n.chave = 'aviso:' || a.id
      and a.valido_ate < (now() at time zone 'America/Belem')::date
  );
comment on view interno.fila_do_celular is
  'O que ainda vai ao celular (#229): a regra única do envio (interno.push_pendentes) e da tela (interno.situacao_dos_avisos). Fora da API.';
revoke all on interno.fila_do_celular from public, anon, authenticated;


-- ---------------------------------------------------------------------
-- 2. O que passou do tempo normal
-- ---------------------------------------------------------------------
-- Por que 30 minutos: o envio roda de 5 em 5 minutos e desiste do aviso na 5ª tentativa. Com a rotina funcionando, em uns
-- 25 minutos ele já saiu da fila, mesmo que o aparelho não responda; o que passa de 30 é a rotina parada ou a fila cheia.
-- O silêncio da noite não conta: o que entra na fila das 21h30 às 7h pode sair só às 7h, e o prazo dele começa ali (o das
-- 21h30 às 22h teria menos de 30 minutos antes do silêncio).
create function interno.envio_atrasado(p_entrou_em timestamptz, p_espera_a_noite boolean, p_agora timestamptz)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_agora - interval '30 minutes' > case
    when p_espera_a_noite then greatest(
      p_entrou_em,
      -- as 7h do dia; para quem entrou depois das 21h30, as 7h do dia seguinte
      (date_trunc('day', p_entrou_em at time zone 'America/Belem' + interval '2 hours 30 minutes') + interval '7 hours') at time zone 'America/Belem'
    )
    else p_entrou_em
  end;
$$;
comment on function interno.envio_atrasado(timestamptz, boolean, timestamptz) is
  'O aviso espera o envio ao celular há mais de 30 minutos, sem contar o silêncio da noite (#229).';
revoke all on function interno.envio_atrasado(timestamptz, boolean, timestamptz) from public;


-- ---------------------------------------------------------------------
-- 3. O envio lê a fila
-- ---------------------------------------------------------------------
-- interno.push_pendentes é a de 20261221180000_recado_remetente.sql, letra por letra, com só estas mudanças: "linhas" lê
-- interno.fila_do_celular no lugar das condições que passaram para ela, e o silêncio da noite usa o espera_a_noite.
create or replace function interno.push_pendentes(p_limite integer default 200)
returns table (
  notificacao_id uuid,
  inscricao_id   uuid,
  endpoint       text,
  p256dh         text,
  auth           text,
  titulo         text,
  texto          text,
  link           text,
  urgente        boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- quantos avisos de uma mesma pessoa entram em cada lote (o resto vai nos lotes seguintes, de 5 em 5 minutos)
  c_avisos_por_pessoa constant integer := 3;
  v_limite integer := greatest(1, least(coalesce(p_limite, 200), 1000));
  v_hora time := (now() at time zone 'America/Belem')::time;
  v_noite boolean := v_hora >= time '22:00' or v_hora < time '07:00';
begin
  perform interno.gerar_avisos_do_dia();
  return query
  with linhas as (
    select n.id as aviso, n.pessoa_id as pessoa, n.quando as quando_aviso, i.id as aparelho, i.endpoint as e_endpoint,
           i.p256dh as e_p256dh, i.auth as e_auth, n.titulo as e_titulo,
           -- quem mandou, na primeira linha (#208): como o "Mandado por" do sino
           case when quem.nome is null then n.texto else 'Mandado por ' || quem.nome || E'\n' || n.texto end as e_texto,
           n.link as e_link, n.urgente as e_urgente
    from interno.fila_do_celular n
    join public.inscricoes_push i on i.pessoa_id = n.pessoa_id and i.arquivado_em is null
    left join public.pessoas quem on quem.id = n.enviada_por
    where not (n.espera_a_noite and v_noite)
  ),
  avisos as (
    select l.aviso, l.quando_aviso, count(*) as aparelhos,
           row_number() over (partition by l.pessoa order by l.quando_aviso, l.aviso) as vez
    from linhas l
    group by l.aviso, l.pessoa, l.quando_aviso
  ),
  escolhidos as (
    select a.aviso, a.vez, a.quando_aviso,
           coalesce(sum(a.aparelhos) over (order by a.vez, a.quando_aviso, a.aviso
                                           rows between unbounded preceding and 1 preceding), 0) as antes
    from avisos a
    where a.vez <= c_avisos_por_pessoa
  )
  select l.aviso, l.aparelho, l.e_endpoint, l.e_p256dh, l.e_auth, l.e_titulo, l.e_texto, l.e_link, l.e_urgente
  from linhas l
  join escolhidos e on e.aviso = l.aviso
  where e.antes < v_limite
  order by e.vez, e.quando_aviso, e.aviso, l.aparelho;
end;
$$;


-- ---------------------------------------------------------------------
-- 4. A tela conta a mesma fila
-- ---------------------------------------------------------------------
-- interno.situacao_dos_avisos é a de 20261120230000_notificacoes.sql, com só a contagem do que espera trocada.
create or replace function interno.situacao_dos_avisos()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia', 'admin_tecnico')) then
    raise exception 'Só a secretaria, a presidência e o administrador técnico veem a situação dos avisos.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'pessoas', cardinality(interno.pessoas_do_comep()),
    'ativaram', (select count(*) from public.notificacao_preferencias where arquivado_em is null and ativou_em is not null),
    'recusaram', (select count(*) from public.notificacao_preferencias where arquivado_em is null and ativou_em is null and recusou_em is not null),
    'aparelhos', (select count(*) from public.inscricoes_push where arquivado_em is null),
    'pessoas_com_aparelho', (select count(distinct pessoa_id) from public.inscricoes_push where arquivado_em is null),
    'ultimo_envio', (select max(push_enviado_em) from public.notificacoes),
    'notificacoes_7_dias', (select count(*) from public.notificacoes where criado_em > now() - interval '7 days')
  ) || (
    -- quantos esperam o envio e desde quando; e, deles, os que passaram do normal
    select jsonb_build_object(
      'esperando_envio', count(*),
      'esperando_desde', min(f.entrou_em),
      'atrasados', count(*) filter (where f.atrasado),
      'atrasados_desde', min(f.entrou_em) filter (where f.atrasado)
    )
    from (
      select e.entrou_em, interno.envio_atrasado(e.entrou_em, n.espera_a_noite, now()) as atrasado
      from interno.fila_do_celular n
      join (select i.pessoa_id, min(i.criado_em) as desde from public.inscricoes_push i where i.arquivado_em is null group by i.pessoa_id) a
        on a.pessoa_id = n.pessoa_id
      -- o aviso entra na fila quando nasce, ou quando a pessoa passa a ter onde receber
      cross join lateral (select greatest(n.criado_em, n.ativou_em, a.desde) as entrou_em) e
    ) f
  );
end;
$$;
