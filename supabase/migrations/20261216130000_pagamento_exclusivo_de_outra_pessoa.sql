-- O pagamento do modelo exclusivo da credencial (issue #173): quem preside a igreja que paga, ou tem o acesso "Recibos"
-- dela, não registra nem desfaz esse pagamento; outra pessoa da tesouraria ou da presidência faz. É a regra que já vale
-- nas contribuições (interno.registrar_pagamento), com o mesmo texto.
--
-- A regra fica na tabela, e não em cada função, porque são quatro os caminhos que mudam o pagamento: receber, ligar a
-- entrada, desfazer e cancelar o lançamento no Caixa. Quem é da igreja sai da conta que já existe
-- (interno.igrejas_dos_meus_recibos, 20261209120000). Os pagamentos já registrados não mudam.

create function interno.pagamento_exclusivo_de_outra_pessoa()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.exclusivo_igreja_id in (select interno.igrejas_dos_meus_recibos()) then
    raise exception 'Ninguém registra o próprio pagamento: outra pessoa da tesouraria ou da presidência precisa fazer isso.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
comment on function interno.pagamento_exclusivo_de_outra_pessoa() is
  'O pagamento do modelo exclusivo só muda pela mão de quem não preside a igreja que paga nem tem o acesso "Recibos" dela (#173).';
revoke all on function interno.pagamento_exclusivo_de_outra_pessoa() from public;

create trigger pagamento_exclusivo_de_outra_pessoa
  before update on public.credencial_modelos
  for each row
  when ((old.exclusivo_pago_em, old.exclusivo_lancamento_id) is distinct from (new.exclusivo_pago_em, new.exclusivo_lancamento_id))
  execute function interno.pagamento_exclusivo_de_outra_pessoa();
