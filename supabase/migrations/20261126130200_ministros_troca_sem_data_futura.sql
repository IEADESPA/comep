-- =====================================================================
-- Lançamento de 03/12/2026 — Ministros e inscrições (revisão do módulo 6, S6-05)
--
-- A troca de igreja não vale antes da data. A troca registrada encerra o vínculo de hoje e abre o novo na hora (o
-- ministro aparece na igreja nova, o pastor presidente perde o perfil da igreja anterior, a categoria da contribuição
-- muda). Por isso ela não aceita data futura: nem pela ficha do ministro, nem pela aprovação do pedido de troca (que
-- usa a data pedida pelo ministro quando a secretaria não escolhe outra). O pedido "a partir de" uma data futura fica
-- pendente até o dia, e a secretaria aprova nesse dia.
--
-- Mesma assinatura, mesma regra de acesso e o mesmo corpo de antes, com a conferência da data.
-- =====================================================================

create or replace function public.mudar_igreja(
  p_pessoa_id         uuid,
  p_igreja_id         uuid,
  p_funcao            text,
  p_data              date,
  p_pastor_presidente boolean
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_data date := coalesce(p_data, current_date);
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência registram troca de igreja.' using errcode = '42501';
  end if;
  if v_data > current_date then
    raise exception 'A troca de igreja vale na data registrada, e essa data ainda não chegou: registre (ou aprove) a troca no dia, a partir de %.',
      to_char(v_data, 'DD/MM/YYYY')
      using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.vinculos_igreja
    where pessoa_id = p_pessoa_id and igreja_id = p_igreja_id and fim is null and arquivado_em is null
  ) then
    raise exception 'O associado já está nesta igreja.' using errcode = 'P0001';
  end if;

  update public.vinculos_igreja
  set fim = v_data
  where pessoa_id = p_pessoa_id
    and fim is null
    and arquivado_em is null;

  insert into public.vinculos_igreja (pessoa_id, igreja_id, funcao, inicio, pastor_presidente)
  values (p_pessoa_id, p_igreja_id, nullif(trim(p_funcao), ''), v_data, coalesce(p_pastor_presidente, false));
end;
$$;
comment on function public.mudar_igreja(uuid, uuid, text, date, boolean) is
  'Troca de igreja (secretaria e presidência): encerra o vínculo de hoje e abre o novo; sem data futura (S6-05).';
