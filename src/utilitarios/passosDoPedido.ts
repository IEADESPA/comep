// Os três passos do pedido de associação, no Início de quem pediu, no "Meu pedido" e na análise da secretaria.
// Durante a carga inicial (até a data das Configurações; padrão 10/12/2026), o pedido termina na secretaria: o passo 3 é
// "Você é associado", anterior ao sistema (Art. 7º, a), sem a assembleia (rodada 38, `meu-pedido-3`, aprovada em
// 27/11/2026). Depois da data, o caminho do estatuto: a secretaria confere e a Assembleia Ordinária aprova.
import { aprovadoNaCargaInicial } from './cargaInicial.ts'
import { formatarData, formatarDataDeInstante } from './formatos.ts'

export type EstadoDoPasso = 'feito' | 'agora' | 'depois'
export type PassoDoPedido = { titulo: string; detalhe: string; estado: EstadoDoPasso }

/** O mínimo do pedido que os passos usam. */
export type PedidoDosPassos = {
  situacao: string
  enviado_em: string | null
  criado_em: string
  assembleia_data: string | null
  itens?: readonly { situacao: string }[] | null
}

const TOTAL_DE_ITENS = 4

export function passosDoPedido(pedido: PedidoDosPassos | null, cargaAberta: boolean): PassoDoPedido[] {
  const associado = (estado: EstadoDoPasso): PassoDoPedido => ({
    titulo: 'Você é associado',
    detalhe: 'anterior ao sistema, com o seu número',
    estado,
  })
  const assembleia = 'Aprovação na assembleia'
  const conferidos = (pedido?.itens ?? []).filter((i) => i.situacao === 'aprovado').length

  if (!pedido || pedido.situacao === 'recusado' || pedido.situacao === 'desistiu') {
    return [
      { titulo: 'Fazer o pedido', detalhe: 'os seus dados e os documentos', estado: 'agora' },
      { titulo: cargaAberta ? 'A secretaria confere' : 'Análise da secretaria', detalhe: 'depois do envio', estado: 'depois' },
      cargaAberta ? associado('depois') : { titulo: assembleia, detalhe: 'na Assembleia Ordinária', estado: 'depois' },
    ]
  }
  const enviado: PassoDoPedido = {
    titulo: 'Pedido enviado',
    detalhe: formatarDataDeInstante(pedido.enviado_em ?? pedido.criado_em),
    estado: 'feito',
  }
  const conferiu: PassoDoPedido = { titulo: 'A secretaria conferiu', detalhe: `os ${TOTAL_DE_ITENS} itens`, estado: 'feito' }

  // A carga inicial (26/11/2026): o associado anterior ao sistema entra sem a assembleia (Art. 7º, a)
  if (aprovadoNaCargaInicial(pedido)) {
    return [enviado, conferiu, { titulo: 'Você é associado', detalhe: 'anterior ao sistema (Art. 7º, a)', estado: 'feito' }]
  }
  if (cargaAberta && pedido.situacao !== 'aprovado') {
    if (pedido.situacao === 'aguardando_assembleia') return [enviado, conferiu, associado('agora')]
    return [
      enviado,
      {
        titulo: 'A secretaria confere',
        detalhe: pedido.situacao === 'pendencia' ? 'um item voltou: corrija só ele' : `${conferidos} de ${TOTAL_DE_ITENS} itens conferidos`,
        estado: 'agora',
      },
      associado('depois'),
    ]
  }

  const analise = 'Análise da secretaria'
  if (pedido.situacao === 'enviado' || pedido.situacao === 'pendencia') {
    return [
      enviado,
      {
        titulo: analise,
        detalhe: pedido.situacao === 'pendencia' ? 'falta corrigir o que foi recusado' : `${conferidos} de ${TOTAL_DE_ITENS} itens aprovados`,
        estado: 'agora',
      },
      { titulo: assembleia, detalhe: 'na próxima Assembleia Ordinária', estado: 'depois' },
    ]
  }
  return [
    enviado,
    { titulo: analise, detalhe: 'concluída', estado: 'feito' },
    {
      titulo: assembleia,
      detalhe:
        pedido.situacao === 'aprovado'
          ? 'aprovado'
          : pedido.assembleia_data
            ? `em ${formatarData(pedido.assembleia_data)}`
            : 'na próxima Assembleia Ordinária',
      estado: pedido.situacao === 'aprovado' ? 'feito' : 'agora',
    },
  ]
}
