-- O pagamento do modelo exclusivo da credencial (issue #173): quem preside a igreja que paga, ou tem o acesso "Recibos"
-- dela, não registra nem desfaz esse pagamento; outra pessoa da tesouraria ou da presidência faz. É a regra que já vale
-- nas contribuições (interno.registrar_pagamento).
--
-- A regra fica na tabela, e não em cada função, porque são quatro os caminhos que mudam o pagamento: receber, ligar a
-- entrada, desfazer e cancelar o lançamento no Caixa. Os pagamentos já registrados não mudam.

-- A conta de quem é parte no pagamento. É outra que a de ver os recibos (interno.igrejas_dos_meus_recibos), que pede o
-- associado ativo: esta vale em qualquer situação da ficha. A marca de quem preside é só do associado ativo
-- (interno.sincronizar_perfil_ministro); para os outros, conta todo vínculo com a igreja, o atual e os de antes.
create function interno.igrejas_em_que_sou_parte()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select v.igreja_id
  from public.vinculos_igreja v
  where v.pessoa_id = (select interno.minha_pessoa_id())
    and ((v.pastor_presidente and v.fim is null and v.arquivado_em is null) or not interno.associado_ativo(v.pessoa_id))
  union
  select e.igreja_id
  from public.igreja_acessos_recibos e
  where e.pessoa_id = (select interno.minha_pessoa_id())
    and e.retirado_em is null and e.arquivado_em is null and e.ate >= current_date;
$$;
comment on function interno.igrejas_em_que_sou_parte() is
  'As igrejas cujo pagamento outra pessoa registra e desfaz: a que a pessoa preside e a do acesso "Recibos", qualquer que seja a situação da ficha; sem a ficha ativa, toda igreja a que ela é ou foi ligada (#173).';
revoke all on function interno.igrejas_em_que_sou_parte() from public;
grant execute on function interno.igrejas_em_que_sou_parte() to authenticated;

-- A mesma conta, para a tela trocar o botão pelo porquê
create function public.igrejas_em_que_sou_parte()
returns uuid[]
language sql
stable
security invoker
set search_path = ''
as $$
  select array(select interno.igrejas_em_que_sou_parte());
$$;
comment on function public.igrejas_em_que_sou_parte() is
  'As igrejas cujo pagamento a própria pessoa não registra nem desfaz (#173).';
revoke all on function public.igrejas_em_que_sou_parte() from public, anon;
grant execute on function public.igrejas_em_que_sou_parte() to authenticated;

create function interno.pagamento_exclusivo_de_outra_pessoa()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.exclusivo_igreja_id in (select interno.igrejas_em_que_sou_parte()) then
    raise exception 'Ninguém % o próprio pagamento: outra pessoa da tesouraria ou da presidência precisa fazer isso.',
      case when new.exclusivo_pago_em is null then 'desfaz' else 'registra' end
      using errcode = '42501';
  end if;
  return new;
end;
$$;
comment on function interno.pagamento_exclusivo_de_outra_pessoa() is
  'O pagamento do modelo exclusivo só muda pela mão de quem não é parte na igreja que paga (#173).';
revoke all on function interno.pagamento_exclusivo_de_outra_pessoa() from public;

create trigger pagamento_exclusivo_de_outra_pessoa
  before update on public.credencial_modelos
  for each row
  when ((old.exclusivo_pago_em, old.exclusivo_lancamento_id) is distinct from (new.exclusivo_pago_em, new.exclusivo_lancamento_id))
  execute function interno.pagamento_exclusivo_de_outra_pessoa();
