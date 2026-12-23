-- Mural: quando a presidência tira um aviso do ar, a secretaria recebe um recado no sino (#237), na mesma ação: qual
-- aviso, quem tirou e quando. Uma vez para cada pessoa que tem hoje o perfil da secretaria, dado à mão ou pelo cargo.
-- Quem tem o perfil da secretaria tira como secretaria: ninguém é avisado, e quem tirou nunca recebe de si mesmo.
--
-- O recado vai pelo caminho dos outros avisos à diretoria (interno.notificar, tipo 'recado'). A chave não é a do aviso
-- (aviso:<id>), que o banco tira do sino quando o aviso sai do mural.

create or replace function interno.arquivar_aviso(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_aviso public.avisos;
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria e a presidência tiram avisos do mural.' using errcode = '42501';
  end if;

  update public.avisos set arquivado_em = now() where id = p_id and arquivado_em is null returning * into v_aviso;
  if not found then
    raise exception 'Aviso não encontrado.' using errcode = 'P0001';
  end if;

  if not (select interno.tenho_perfil('secretaria')) then
    perform interno.notificar(
      interno.pessoas_com_perfil_ou_cargo(array['secretaria']::public.perfil_acesso[]),
      'recado',
      'Aviso tirado do mural',
      coalesce((select p.nome from public.pessoas p where p.usuario_id = (select auth.uid())), 'A presidência')
        || ' tirou do mural o aviso “' || v_aviso.titulo || '”, em '
        || to_char(v_aviso.arquivado_em at time zone 'America/Belem', 'DD/MM/YYYY')
        || ', às ' || interno.hora_curta(v_aviso.arquivado_em) || '.',
      '/avisos',
      'aviso-tirado:' || p_id
    );
  end if;
end;
$$;
