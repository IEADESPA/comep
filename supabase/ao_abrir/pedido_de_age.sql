-- Passo do dia em que o módulo Assembleias abrir (`pronto: true` em src/componentes/menu.ts, issue #109): copiar este
-- arquivo para supabase/migrations com o número do dia, no mesmo PR. Fica fora de migrations para não rodar antes.
-- Quem lembra é testes/banco/pedido_de_age_com_o_modulo.test.ts. Rodar duas vezes não muda nada.
grant execute on function public.criar_pedido_age(jsonb), interno.criar_pedido_age(jsonb) to authenticated;
