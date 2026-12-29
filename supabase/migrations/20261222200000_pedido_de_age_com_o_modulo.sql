-- O pedido de AGE só funciona com o módulo Assembleias aberto. Ele está "Em breve" (`pronto: false`, src/componentes/menu.ts):
-- até lá, ninguém abre pedido novo. Os pedidos que existem, assinar, retirar, cancelar, ver e marcar a AGE continuam.
-- A permissão, e não uma recusa dentro da função: `create or replace` guarda as permissões, e uma versão nova da função não reabre.
-- No dia da abertura, ela volta com supabase/ao_abrir/pedido_de_age.sql.
revoke execute on function public.criar_pedido_age(jsonb), interno.criar_pedido_age(jsonb) from authenticated;
