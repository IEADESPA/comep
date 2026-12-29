-- Quem arquiva a ficha de associado de alguém é sempre outra pessoa (decisão da coordenação do projeto de 22/12/2026,
-- pergunta 12), como já é nos pagamentos, nos pedidos e no desligamento. Vale para a secretaria e a presidência, também
-- quando a própria vem no meio de uma lista. O resto da função é o da versão mais nova (20261114163000); o gatilho e as
-- permissões continuam. Sem ninguém logado (as rotinas do banco), nada muda.

create or replace function interno.proteger_associado()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    -- quem foi desligado (ou registrado como falecido) só volta pela assembleia (novo pedido de associação)
    if new.forma_admissao <> 'assembleia' and exists (
      select 1 from public.associados a where a.pessoa_id = new.pessoa_id and a.situacao in ('desligado', 'falecido')
    ) then
      raise exception 'Esta pessoa foi desligada do COMEP: a readmissão é pela assembleia (pedido de associação).' using errcode = 'P0001';
    end if;
    -- cadastrar de novo não muda a jubilação: ela só muda pela assembleia (14/11/2026)
    if exists (
      select 1 from public.associados a where a.pessoa_id = new.pessoa_id and a.situacao = 'ativo' and a.jubilado is distinct from new.jubilado
    ) then
      raise exception 'A jubilação só muda pela assembleia (item da pauta), não pelo cadastro.' using errcode = 'P0001';
    end if;
    return new;
  end if;
  if old.arquivado_em is null and new.arquivado_em is not null then
    if old.pessoa_id = (select interno.minha_pessoa_id()) then
      raise exception 'Ninguém arquiva a própria ficha: outra pessoa da secretaria ou da presidência precisa fazer isso.'
        using errcode = '42501';
    end if;
    if old.situacao <> 'ativo' then
      raise exception 'Desligamento e falecimento ficam no histórico: este cadastro não se arquiva.' using errcode = 'P0001';
    end if;
    if exists (select 1 from public.mandatos m where m.pessoa_id = old.pessoa_id and m.arquivado_em is null
               and interno.fim_efetivo(m) >= current_date) then
      raise exception 'Esta pessoa tem cargo na diretoria ou no Conselho Fiscal: encerre o mandato antes.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;
