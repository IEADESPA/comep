-- =====================================================================
-- O AVISO DA DECISÃO DO PEDIDO DE ASSOCIAÇÃO (issue #154; achado P1-01 do revisor permanente, 14/12/2026)
--
-- O Meu pedido diz "A resposta aparece aqui e no sino", mas só a pendência avisava (20261120230000). Agora quem pediu
-- recebe no sino (e no celular, se ativou) cada decisão da secretaria ou da assembleia:
--   * a aprovação, na carga inicial (aprovar_na_carga_inicial) e pela Assembleia Ordinária (aprovar_pedido), com o
--     número de associado; o link leva ao Início, onde ficam as boas-vindas nos 7 dias seguintes;
--   * a recusa (na análise ou na assembleia), SEM o motivo: ele é texto livre da secretaria e o aviso aparece na tela
--     do celular; quem pediu lê o motivo no Meu pedido (como o I-1 do bloco 14, 20261127170000);
--   * o "Mandar para a AGO" (a ficha aceita pela secretaria, Art. 7º), sem prometer a convocação no sino: ela só vai
--     aos associados ativos (20261120230000); a data da assembleia aparece nos passos do Meu pedido;
--   * a pendência ("um item volta"), como já era.
-- A desistência e o reenvio são do próprio candidato: não avisam.
--
-- Um aviso só por decisão: a aprovação da carga inicial passa por "esperando a AGO" e "aprovado" na mesma transação.
-- Por isso o aviso sai no fim da transação (como o do comprovante, 20261208160000) e só conta a situação que ficou.
-- Cada decisão tem a chave própria ('pedido:<id>:aprovado', ':recusado', ':assembleia'): não se repete.
--
-- O site de antes segue igual com esta migração (só o gatilho muda; as telas e as funções que ele chama são as
-- mesmas). Nada se apaga.
-- =====================================================================

create or replace function interno.notificar_pedido_associacao()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_agora  public.situacao_pedido;
  v_numero integer;
  v_quem   text;
begin
  if new.situacao is not distinct from old.situacao then
    return null;
  end if;
  -- no fim da transação: a situação deste momento já pode ter mudado (a aprovação da carga inicial passa por
  -- "esperando a AGO"); só a que ficou avisa
  select p.situacao into v_agora from public.pedidos_associacao p where p.id = new.id;
  if v_agora is distinct from new.situacao then
    return null;
  end if;

  if new.situacao = 'pendencia' then
    -- cada pendência é um aviso novo
    perform interno.notificar(
      array[new.pessoa_id], 'pedido', 'O seu pedido tem pendência',
      coalesce(nullif(trim(new.mensagem_pendencia), ''), 'A secretaria pediu uma correção no seu pedido de associação.'),
      '/meu-pedido', 'pedido:' || new.id || ':pendencia:' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISSUS'), false, now());

  elsif new.situacao = 'aguardando_assembleia' then
    perform interno.notificar(
      array[new.pessoa_id], 'pedido', 'O seu pedido vai para a Assembleia Ordinária',
      'A secretaria conferiu o seu pedido. Quem decide é a Assembleia Ordinária (Art. 7º): a data aparece no Meu pedido '
      || 'quando for marcada, e a resposta chega no sino.',
      '/meu-pedido', 'pedido:' || new.id || ':assembleia', false, now());

  elsif new.situacao = 'aprovado' then
    -- o número como na tela (0007; acima de 9999, inteiro)
    select a.numero_registro into v_numero from public.associados a where a.id = new.associado_id;
    v_quem := coalesce(
      'o associado nº ' || lpad(v_numero::text, greatest(4, length(v_numero::text)), '0'),
      'associado do COMEP');
    perform interno.notificar(
      array[new.pessoa_id], 'pedido', 'Pedido aprovado: bem-vindo ao COMEP!',
      case
        when new.assembleia_data is null then 'Você é ' || v_quem || '.'
        else 'Aprovado na Assembleia Ordinária de ' || to_char(new.assembleia_data, 'DD/MM/YYYY') || ': você é ' || v_quem || '.'
      end || ' O sistema se abriu para você: Meu perfil, Minhas mensalidades e os módulos do COMEP.',
      '/painel', 'pedido:' || new.id || ':aprovado', false, now());

  elsif new.situacao = 'recusado' then
    -- sem o motivo (o aviso aparece na tela do celular): ele fica no Meu pedido
    perform interno.notificar(
      array[new.pessoa_id], 'pedido', 'O seu pedido foi recusado', 'O motivo está no Meu pedido.',
      '/meu-pedido', 'pedido:' || new.id || ':recusado', false, now());
  end if;
  return null;
end;
$$;
comment on function interno.notificar_pedido_associacao() is
  'O aviso da decisão do pedido de associação para quem pediu (no fim da transação, só a situação que ficou): a '
  'pendência, o "Mandar para a AGO", a aprovação com o número e a recusa, sem o motivo (issue #154; portão de '
  '14/12/2026).';

-- no fim da transação (a aprovação da carga inicial passa por "esperando a AGO" antes de "aprovado")
drop trigger notificar_pedido_associacao on public.pedidos_associacao;
create constraint trigger notificar_pedido_associacao
  after update of situacao on public.pedidos_associacao
  deferrable initially deferred
  for each row execute function interno.notificar_pedido_associacao();

-- Permissões (create or replace mantém as de antes; repetida aqui para ficar claro)
revoke all on function interno.notificar_pedido_associacao() from public;
