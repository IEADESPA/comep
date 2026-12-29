-- Avisos no celular: a tela avisa quando os envios estão falhando (issue #253).
--
-- O aviso que falha 5 vezes sai da fila e deixa de contar como atrasado (#229): se todos os envios falhassem, a tela não
-- mostrava nada. Agora interno.situacao_dos_avisos conta, com o que o banco já guarda, as pessoas sem receber desde o
-- último envio certo. É falha geral com 2 pessoas ou mais, cada uma com 3 tentativas ou mais em 15 minutos ou mais, e
-- nenhum envio certo depois; um aparelho isolado não conta. O primeiro envio certo zera a conta.
--
--   1. interno.pode_sair_em: a hora a partir da qual o aviso pode sair (o silêncio da noite). Estava dentro de
--      interno.envio_atrasado, que passa a usá-la e responde o mesmo de antes.
--   2. interno.situacao_dos_avisos: a de 20261228110000_situacao_dos_avisos.sql, com a conta nova (pessoas_sem_receber) e o
--      atraso só com a rotina parada. O envio manda 3 avisos por pessoa a cada rodada: quem recebia 19 ou mais de uma vez
--      tinha aviso de mais de 30 minutos na fila com o envio funcionando, e a tela dizia que ele podia ter parado.
--
-- Nenhuma tabela nem dado muda, nem a função de envio (supabase/functions/enviar-avisos). O site de antes funciona com
-- este banco. O teste: testes/banco/envios_falhando.test.ts.


-- ---------------------------------------------------------------------
-- 1. A partir de quando o aviso pode sair
-- ---------------------------------------------------------------------
-- Das 22h às 7h, o de quem escolheu o silêncio espera. O que entra na fila depois das 21h30 já conta a partir das 7h: teria
-- menos de 30 minutos (o prazo de interno.envio_atrasado) antes do silêncio.
create function interno.pode_sair_em(p_entrou_em timestamptz, p_espera_a_noite boolean)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select case
    when p_espera_a_noite then greatest(
      p_entrou_em,
      -- as 7h do dia; para quem entrou depois das 21h30, as 7h do dia seguinte
      (date_trunc('day', p_entrou_em at time zone 'America/Belem' + interval '2 hours 30 minutes') + interval '7 hours') at time zone 'America/Belem'
    )
    else p_entrou_em
  end;
$$;
comment on function interno.pode_sair_em(timestamptz, boolean) is
  'A hora a partir da qual o aviso que entrou na fila pode ir ao celular, com o silêncio da noite (#253).';
revoke all on function interno.pode_sair_em(timestamptz, boolean) from public;

create or replace function interno.envio_atrasado(p_entrou_em timestamptz, p_espera_a_noite boolean, p_agora timestamptz)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_agora - interval '30 minutes' > interno.pode_sair_em(p_entrou_em, p_espera_a_noite);
$$;


-- ---------------------------------------------------------------------
-- 2. A conta de quem está sem receber
-- ---------------------------------------------------------------------
create or replace function interno.situacao_dos_avisos()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  -- com menos pessoas, o defeito pode ser só do aparelho; com menos tentativas ou menos tempo, um tropeço da rede (uma
  -- rodada só manda até 3 avisos por pessoa)
  c_pessoas constant integer := 2;
  c_tentativas constant integer := 3;
  c_tempo constant interval := interval '15 minutes';
  v_ultimo_envio timestamptz;
  v_rodando boolean;
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia', 'admin_tecnico')) then
    raise exception 'Só a secretaria, a presidência e o administrador técnico veem a situação dos avisos.' using errcode = '42501';
  end if;
  select max(push_enviado_em) into v_ultimo_envio from public.notificacoes;
  -- a rotina deu sinal nos últimos 15 minutos (3 rodadas): um envio certo, ou uma tentativa que falhou. A hora da tentativa é
  -- a da última mudança do aviso; o lido, o arquivado e o que a limpeza dos dados apagou (#97) ficam de fora, porque a mudança
  -- deles pode ser essa
  v_rodando := coalesce(v_ultimo_envio > now() - interval '15 minutes', false) or exists (
    select 1 from public.notificacoes n
    where n.push_enviado_em is null and n.push_tentativas > 0 and n.lida_em is null and n.arquivado_em is null
      and n.atualizado_em > now() - interval '15 minutes'
      and n.texto <> 'Apagado a pedido (LGPD).'
  );
  return jsonb_build_object(
    'pessoas', cardinality(interno.pessoas_do_comep()),
    'ativaram', (select count(*) from public.notificacao_preferencias where arquivado_em is null and ativou_em is not null),
    'recusaram', (select count(*) from public.notificacao_preferencias where arquivado_em is null and ativou_em is null and recusou_em is not null),
    'aparelhos', (select count(*) from public.inscricoes_push where arquivado_em is null),
    'pessoas_com_aparelho', (select count(distinct pessoa_id) from public.inscricoes_push where arquivado_em is null),
    'ultimo_envio', v_ultimo_envio,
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
      select e.entrou_em, not v_rodando and interno.envio_atrasado(e.entrou_em, n.espera_a_noite, now()) as atrasado
      from interno.fila_do_celular n
      join (select i.pessoa_id, min(i.criado_em) as desde from public.inscricoes_push i where i.arquivado_em is null group by i.pessoa_id) a
        on a.pessoa_id = n.pessoa_id
      -- o aviso entra na fila quando nasce, ou quando a pessoa passa a ter onde receber
      cross join lateral (select greatest(n.criado_em, n.ativou_em, a.desde) as entrou_em) e
    ) f
  ) || (
    -- os envios falhando: as pessoas com 3 tentativas ou mais sem nenhum aparelho receber, somadas de todos os avisos que só
    -- puderam sair depois do último envio certo, de qualquer pessoa. O aviso já lido, ou de que o envio desistiu, conta: a
    -- falha houve. A soma, e não um aviso só: quem lê no sino tira o aviso da fila antes da terceira tentativa
    select jsonb_build_object('pessoas_sem_receber', case when count(*) >= c_pessoas then count(*) else 0 end)
    from (
      select n.pessoa_id
      from public.notificacoes n
      left join public.notificacao_preferencias pr on pr.pessoa_id = n.pessoa_id and pr.arquivado_em is null
      cross join lateral (select interno.pode_sair_em(n.criado_em, coalesce(pr.silencio_noite, false) and not n.urgente) as desde) s
      where n.push_enviado_em is null and n.push_tentativas > 0
        -- o envio só pega avisos dos últimos 3 dias: os de antes disso não falharam depois do último envio (usa o índice)
        and n.criado_em > coalesce(v_ultimo_envio, '-infinity') - interval '4 days'
        and s.desde > coalesce(v_ultimo_envio, '-infinity')
        -- quem ainda tem aparelho; e o tirado por 20 recusas seguidas ('falhou'), que na falha geral acontece com todos.
        -- Quem desligou os avisos não conta
        and exists (select 1 from public.inscricoes_push i where i.pessoa_id = n.pessoa_id and (i.arquivado_em is null or i.motivo_arquivo = 'falhou'))
        -- a inscrição que o navegador encerrou é defeito só dela: o que nasceu antes disso não conta
        and not exists (select 1 from public.inscricoes_push i where i.pessoa_id = n.pessoa_id and i.motivo_arquivo = 'expirou' and i.arquivado_em > n.criado_em)
      group by n.pessoa_id
      having sum(n.push_tentativas) >= c_tentativas and min(n.criado_em) < now() - c_tempo
    ) p
  );
end;
$$;
