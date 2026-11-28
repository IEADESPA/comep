-- S5-05 (revisão das telas gerais, 27/11/2026): o pedido de correção do e-mail não guarda o e-mail de hoje.
--
-- A regra (PROJETO.md, decisão 12): quem preside a igreja vê dos ministros dela só o nome, o telefone, o nº, o título e
-- a função. A lista dos ministros e a tabela `pessoas` já cumprem. Mas o pedido de correção do e-mail (que só se faz
-- para o ministro que ainda não tem login, e portanto sempre por quem preside a igreja dele) gravava o valor de hoje em
-- `valor_atual` e na frase `texto`, e a política de leitura entrega a quem preside os pedidos da igreja: ele lia o
-- e-mail que não pode ler.
--
-- A correção vale para qualquer caminho que grave o pedido (a função de hoje e as que vierem): antes de gravar, o
-- pedido de e-mail fica sem o valor de hoje. A comparação "o dado já está assim no cadastro" continua, porque a
-- função compara com o cadastro antes de gravar. A secretaria vê o e-mail de hoje na ficha do ministro.

create function interno.correcao_sem_o_email_de_hoje()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.campo = 'email' then
    new.valor_atual := null;
    new.texto := left(format('E-mail: (o de hoje não aparece aqui) → %s', coalesce(new.valor_pedido, '')), 1000);
  end if;
  return new;
end;
$$;

comment on function interno.correcao_sem_o_email_de_hoje() is
  'S5-05: o pedido de correção do e-mail não guarda o e-mail de hoje (quem preside lê os pedidos da igreja e não pode ler o e-mail do ministro).';

revoke all on function interno.correcao_sem_o_email_de_hoje() from public;

create trigger pedidos_correcao_sem_o_email_de_hoje
  before insert on public.pedidos_correcao
  for each row execute function interno.correcao_sem_o_email_de_hoje();

-- Os pedidos de e-mail já gravados: tirar o valor de hoje. A auditoria é imutável e guarda o que havia, mas quem
-- preside não lê a auditoria.
update public.pedidos_correcao
   set valor_atual = null,
       texto = left(format('E-mail: (o de hoje não aparece aqui) → %s', coalesce(valor_pedido, '')), 1000)
 where campo = 'email' and (valor_atual is not null or texto not like 'E-mail: (o de hoje não aparece aqui)%');
