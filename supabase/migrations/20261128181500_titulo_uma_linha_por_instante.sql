-- O título que vale é uma linha só (reconferência do ramo fase-5.5/titulo-suspenso, R-2, 28/11/2026, antes do
-- lançamento de 02/12/2026).
--
-- A linha de `titulos_pessoa` que vale é a mais nova sem arquivar: `order by criado_em desc limit 1`, em todo lugar que
-- escolhe o título (a suspensão, a ficha, a credencial, as funções da igreja e da secretaria, as views e o site). A
-- `criado_em` é a hora da transação (`default now()`): duas linhas do mesmo ministro gravadas juntas empatavam, e a
-- escolha entre elas podia mudar de uma consulta para a outra. A suspensão da igreja caía numa e a outra passava a
-- valer: a suspensão não pegava.
--
-- O `id` não serve de desempate: é um uuid aleatório (`gen_random_uuid()`), não a ordem de criação. Em vez de trocar a
-- ordem em todo lugar, a tabela proíbe o empate: duas linhas vivas (sem arquivar) do mesmo ministro não têm a mesma
-- `criado_em`. Nenhum caminho do sistema grava duas linhas de título da mesma pessoa numa transação (a tela grava uma
-- por vez); só a API, com duas linhas num pedido, chegava lá. Desarquivar uma linha que nasceu junto com a que vale
-- também é recusado.

do $$
begin
  if exists (
    select 1 from public.titulos_pessoa
    where arquivado_em is null
    group by pessoa_id, criado_em
    having count(*) > 1
  ) then
    raise exception 'Há ministros com duas linhas de título vivas gravadas no mesmo instante: arquive uma delas (a que não vale) antes desta migração.';
  end if;
end;
$$;

create unique index titulos_pessoa_uma_por_instante
  on public.titulos_pessoa (pessoa_id, criado_em)
  where arquivado_em is null;
comment on index public.titulos_pessoa_uma_por_instante is
  'O título que vale é uma linha só (R-2, 28/11/2026): duas linhas vivas do mesmo ministro não têm a mesma criado_em, '
  'e a ordem por criado_em desc não empata.';

-- O comentário do gatilho (20261128160000) prometia mais do que ele faz: o dono das tabelas, por fora das funções
-- do sistema, ainda consegue gravar uma linha já suspensa (pendência declarada; a API não tem a coluna).
comment on function interno.titulo_suspenso_nao_muda() is
  'O título suspenso pela igreja não muda pela tabela (I-A, 28/11/2026; inteira desde a 20261128160000): enquanto '
  'durar a suspensão, nenhuma linha entra, se arquiva, se desarquiva ou muda de pessoa, de título ou de data de '
  'criação; e quem suspende (a igreja, o Desfazer da devolução) só suspende a linha que vale. Ela só acaba pela '
  'devolução da igreja ou pelo Desfazer da secretaria do COMEP, com o motivo.';
