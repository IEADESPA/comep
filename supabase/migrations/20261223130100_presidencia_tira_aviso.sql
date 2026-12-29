-- Mural: a presidência também tira um aviso do ar (decisão da coordenação de 22/12/2026). Só tira: publicar e corrigir
-- continuam só com a secretaria (interno.salvar_aviso não muda), e o aviso tirado não volta. O sino e o celular acompanham
-- pelo gatilho de 20261222160000_mural_sino.sql, e a Auditoria guarda quem tirou, como já era com a secretaria.

-- interno.arquivar_aviso: a versão de 20261114230000_mural_painel.sql, com a presidência na permissão e na mensagem
create or replace function interno.arquivar_aviso(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria e a presidência tiram avisos do mural.' using errcode = '42501';
  end if;
  update public.avisos set arquivado_em = now() where id = p_id and arquivado_em is null;
  if not found then
    raise exception 'Aviso não encontrado.' using errcode = 'P0001';
  end if;
end;
$$;
