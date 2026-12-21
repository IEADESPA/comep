-- O aviso do recado no celular diz quem mandou (issue #208).
--
-- O sino já mostra "Mandado por <nome>" embaixo do recado (public.minhas_notificacoes, o nome de quem mandou). No
-- celular, a notificação levava só o título e o texto. Agora o texto que vai ao celular começa com a mesma linha,
-- "Mandado por <nome>", e depois o texto do recado. No começo, e não no fim como no sino: o celular corta o fim do texto
-- longo, e a linha sumiria com o aviso fechado.
--
-- Vale para todo aviso que tem quem mandou (public.notificacoes.enviada_por), como no sino. O aviso automático, que não
-- tem, vai como antes. O título, o link, a tabela e o sino não mudam: só o texto que o envio pega. A função de envio
-- (supabase/functions/enviar-avisos) e o service worker (public/avisos-sw.js) repassam o texto como vem: não mudam e
-- não precisam ser publicados de novo.
--
-- interno.push_pendentes é a de 20261125132435_seguranca_avisos_no_celular.sql, letra por letra, com só estas mudanças:
-- o nome de quem mandou (left join public.pessoas) e o texto com a linha "Mandado por". Mesma assinatura e mesmo
-- retorno: o "create or replace" mantém as permissões (só a public.push_pendentes, do service_role, chama esta).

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
    from public.notificacoes n
    join public.notificacao_preferencias pr on pr.pessoa_id = n.pessoa_id and pr.arquivado_em is null and pr.ativou_em is not null
    join public.inscricoes_push i on i.pessoa_id = n.pessoa_id and i.arquivado_em is null
    left join public.pessoas quem on quem.id = n.enviada_por
    where n.arquivado_em is null and n.push_enviado_em is null and n.lida_em is null
      and n.quando > now() - interval '3 days' and n.push_tentativas < 5
      and not (n.tipo = any (pr.tipos_desligados))
      and (n.urgente or not (pr.silencio_noite and v_noite))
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
