-- O prazo de 30 dias conectado também no servidor (issue #206). Até aqui, só o aplicativo o conferia (DIAS_CONECTADO, em
-- src/dados/autenticacao.ts; os dois números mudam juntos).
-- De hora em hora, a rotina apaga a sessão com mais de 30 dias da entrada, e o token de renovação vai junto (a chave
-- estrangeira da Auth). Sem a sessão, a Auth não renova mais o login: o token de agora ainda vale até 1 hora, e a pessoa
-- entra de novo. É o que a própria Auth faz com o tempo máximo da sessão, que só existe no plano pago. Nenhum pedido passa por
-- aqui: se a rotina falhar, ninguém fica sem o sistema.
-- Desligar na hora: select cron.unschedule('encerrar-sessoes-vencidas');

create function interno.encerrar_sessoes_vencidas()
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_total integer;
begin
  delete from auth.sessions where created_at < now() - interval '30 days';
  get diagnostics v_total = row_count;
  return v_total;
end;
$$;
comment on function interno.encerrar_sessoes_vencidas() is
  'A rotina de hora em hora que encerra a sessão com mais de 30 dias da entrada (issue #206). Devolve quantas encerrou. Só o '
  'dono do banco roda (o pg_cron).';
revoke all on function interno.encerrar_sessoes_vencidas() from public;

select interno.agendar_rotina('encerrar-sessoes-vencidas', '17 * * * *', 'select interno.encerrar_sessoes_vencidas()');
