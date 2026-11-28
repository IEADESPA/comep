-- S7-06 (a) (revisão do módulo de Igrejas, 26/11/2026; decisão do agente principal: ajustar ao desenho aprovado):
-- o desenho diz "O pastor recebe o aviso pelo sino" quando a secretaria ativa a igreja que ele cadastrou pelo sistema,
-- e o sino ficava mudo. Um gatilho, no mesmo padrão dos avisos de 20261120230000_notificacoes.sql (o item devolvido e o
-- documento recusado), avisa quem cadastrou quando a igreja passa de "em análise" para o cadastro completo. A chave do
-- aviso é a igreja: ativar de novo não repete. A igreja cadastrada pela secretaria (sem `cadastrada_por`) e a igreja sem
-- registro que se regulariza não são ativação de igreja nova: não avisam. A função ativar_igreja não muda.
-- O item (b) da revisão (o aviso e o motivo na recusa do cadastro) fica para depois do lançamento.

create function interno.notificar_igreja_ativada()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.cadastro is distinct from 'em_analise' or new.cadastro is distinct from 'completo'
     or new.cadastrada_por is null or new.arquivado_em is not null then
    return null;
  end if;
  perform interno.notificar(
    array[new.cadastrada_por], 'documentos', 'A sua igreja foi ativada',
    new.nome || ': a secretaria do COMEP conferiu o cadastro, e a igreja está ativa. Você é o pastor presidente dela.',
    '/minha-igreja', 'igreja-ativada:' || new.id, false, now());
  return null;
end;
$$;
create trigger notificar_igreja_ativada
  after update of cadastro on public.igrejas
  for each row execute function interno.notificar_igreja_ativada();

revoke all on function interno.notificar_igreja_ativada() from public;
