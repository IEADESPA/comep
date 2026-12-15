-- =====================================================================
-- A CREDENCIAL: O TÍTULO SUSPENSO NA LISTA DA SECRETARIA (issue #163, 15/12/2026)
--
-- Os dados da credencial e a consulta pública do QR Code já dizem se o título está suspenso pela igreja
-- (20261126170000; PROJETO.md, 4.2). Faltava a lista do módulo. Só o sim ou não: o motivo continua só na ficha do
-- ministro, para a secretaria e a presidência.
--
-- Não toca em dado nenhum: nem nas versões gravadas do desenho (elas não mudam nem se apagam; a frase de voto que a
-- faixa antiga trazia sai no aplicativo, ao desenhar).
-- =====================================================================

-- A definição de 20261126150000_regras_regularizacao.sql, só com o campo titulo_suspenso
create or replace function interno.lista_credenciais()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência veem a lista das credenciais.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'fim_mandato', (select c.fim_mandato from public.config_credencial c where c.id),
    'dias_readequacao', (select c.dias_readequacao from public.config_igrejas c where c.id),
    'credenciais', coalesce((
      select jsonb_agg(jsonb_build_object(
        'pessoa_id', pc.pessoa_id,
        'numero_registro', pc.numero_registro,
        'nome', pc.nome,
        'igreja_id', pc.igreja_id,
        'igreja', pc.igreja,
        'pendencias', to_jsonb(pc.pendencias),
        'em_dia', interno.esta_em_dia(pc.pessoa_id),
        'readequacao', interno.em_readequacao(pc.pessoa_id),
        'prazo_readequacao', interno.prazo_readequacao(pc.igreja_id),
        'modelo_id', q.modelo_id,
        'modelo', m.nome,
        'valida_ate', coalesce(cr.valida_ate, (select c.fim_mandato from public.config_credencial c where c.id)),
        'titulo_suspenso', interno.titulo_suspenso(pc.pessoa_id)
      ) order by pc.nome)
      from public.vw_pendencias_credencial pc
      left join interno.modelos_dos_associados(interno.modelos_ativos(), current_date) q on q.pessoa_id = pc.pessoa_id
      left join public.credencial_modelos m on m.id = q.modelo_id
      left join public.credenciais cr on cr.pessoa_id = pc.pessoa_id
        and cr.substituida_em is null and cr.renovada_em is null and cr.arquivado_em is null
    ), '[]'::jsonb)
  );
end;
$$;
