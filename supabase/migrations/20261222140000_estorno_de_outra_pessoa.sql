-- O estorno da contribuição (a mensalidade, a anuidade e a taxa de inscrição) é feito por outra pessoa da tesouraria ou da
-- presidência, como já era ao conferir, registrar e cancelar a cobrança (20261112210000) e ao desfazer o pagamento do
-- modelo exclusivo (20261216130000), com a mesma frase.
--
-- O resto da função é, letra por letra, o da versão mais nova dela (20261121090000_financeiro_blindagem.sql). O create or
-- replace guarda as permissões. Nenhuma tabela nem dado muda.
create or replace function interno.cancelar_lancamento(p_lancamento_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lancamento public.lancamentos;
begin
  if not (select interno.tenho_perfil('tesouraria', 'presidencia')) then
    raise exception 'Só a tesouraria ou a presidência cancelam lançamentos.' using errcode = '42501';
  end if;
  if coalesce(trim(p_motivo), '') = '' then
    raise exception 'Informe o motivo do cancelamento.' using errcode = 'P0001';
  end if;
  select * into v_lancamento from public.lancamentos where id = p_lancamento_id for update;
  if not found or v_lancamento.situacao in ('cancelado', 'recusado') then
    raise exception 'Este lançamento já está cancelado ou recusado.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.cobrancas c
             where c.id = v_lancamento.cobranca_id and c.pessoa_id = (select interno.minha_pessoa_id())) then
    raise exception 'Ninguém desfaz o próprio pagamento: outra pessoa da tesouraria ou da presidência precisa fazer isso.'
      using errcode = '42501';
  end if;
  update public.lancamentos set situacao = 'cancelado', motivo = trim(p_motivo)
  where id = p_lancamento_id or (v_lancamento.transferencia_id is not null and transferencia_id = v_lancamento.transferencia_id);
end;
$$;
