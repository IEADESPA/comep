-- =====================================================================
-- FASE 5.5 — A Q5 DA RODADA 38: O QUE A ATIVAÇÃO DA IGREJA PEDE (decisão do presidente de 27/11/2026)
--
-- "O que é obrigatório para ativar uma igreja? Os dados, o endereço, quem preside e o Cartão CNPJ. O estatuto, a ata e
-- o alvará podem vir nos 30 dias depois da ativação." Até aqui, a ativação pedia também o estatuto e a ata conferidos,
-- o item da diretoria aprovado e nenhum documento na fila: a igreja sem esses documentos ficava parada "em análise".
--
-- O que muda em interno.ativar_igreja (o resto é o mesmo de 20261119100100):
--   - os itens "dados" e "endereco" aprovados. O item da diretoria deixa de ser exigido (decisão do coordenador de
--     28/11/2026, pelo texto da Q5: a igreja sem a ata ativa). Ele continua como está, pedindo a ata para ser aprovado;
--     a diretoria e o mandato são conferidos quando a ata chegar, na conferência do documento;
--   - quem preside informado: o nome de quem preside no cadastro da igreja (no pedido do pastor, o nome dele; é ele
--     quem vira o pastor presidente na ativação);
--   - o Cartão CNPJ conferido (antes ele vinha junto com o estatuto e a ata);
--   - o documento na fila: o estatuto, a ata, o alvará e os outros não barram, e continuam esperando a conferência. O
--     Cartão CNPJ na fila barra, mesmo com outro já conferido: vale a natureza do Cartão conferido, e o da fila pode
--     trocá-la.
--
-- O que falta na ativação segue as regras de 26/11/2026 (20261126150000 e 20261126150200): o documento que nunca veio
-- (ou que ainda espera a conferência) tem os dias para mandar contados da ativação (igrejas.ativada_em), sem suspender;
-- passado o prazo, a igreja fica suspensa. A natureza é a do Cartão conferido (associação privada: os 120 dias).
-- =====================================================================

create or replace function interno.ativar_igreja(p_igreja_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_igreja public.igrejas;
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência ativam a igreja.' using errcode = '42501';
  end if;
  select * into v_igreja from public.igrejas where id = p_igreja_id and arquivado_em is null for update;
  if not found or v_igreja.cadastro <> 'em_analise' then
    raise exception 'A igreja não está em análise.' using errcode = 'P0001';
  end if;
  if v_igreja.cadastrada_por = (select interno.minha_pessoa_id()) then
    raise exception 'Ninguém ativa a igreja que ele mesmo cadastrou.' using errcode = '42501';
  end if;
  if exists (select 1 from public.igreja_analise_itens i
             where i.igreja_id = p_igreja_id and i.arquivado_em is null and i.item in ('dados', 'endereco')
               and i.situacao <> 'aprovado') then
    raise exception 'Para ativar, os dados e o endereço da igreja precisam estar aprovados.' using errcode = 'P0001';
  end if;
  if coalesce(trim(v_igreja.presidente_nome), '') = '' then
    raise exception 'Para ativar, falta quem preside a igreja.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.igreja_documentos d
             where d.igreja_id = p_igreja_id and d.tipo = 'cartao_cnpj' and d.situacao = 'pendente' and d.arquivado_em is null) then
    raise exception 'Há um Cartão CNPJ esperando a conferência: confira-o antes de ativar.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.igreja_documentos d
                 where d.igreja_id = p_igreja_id and d.tipo = 'cartao_cnpj' and d.situacao = 'conferido' and d.arquivado_em is null) then
    raise exception 'Para ativar, o Cartão CNPJ precisa estar conferido.' using errcode = 'P0001';
  end if;
  update public.igrejas set cadastro = 'completo' where id = p_igreja_id;
  perform interno.ajustar_prazo_natureza(p_igreja_id);
  perform interno.tornar_pastor_presidente(v_igreja.cadastrada_por, p_igreja_id);
end;
$$;
