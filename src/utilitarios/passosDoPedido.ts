// Os passos do pedido de associação: no Início de quem pediu, no "Meu pedido", no "Enviado" e no site.
// Durante a carga inicial (até a data das Configurações; padrão 10/12/2026), o pedido termina na secretaria: o passo 3 é
// "Você é associado", anterior ao sistema (Art. 7º, a), sem a assembleia (rodada 38, `meu-pedido-3`, aprovada em
// 27/11/2026). Depois da data, o caminho do estatuto em 4 passos: a secretaria confere, a Assembleia Ordinária aprova e
// o número sai na aprovação (a variante 4 do desenho; revisão do delta, M-3).
import { aprovadoNaCargaInicial } from './cargaInicial.ts'
import { diaIsoDeInstante, formatarData, formatarDataDeInstante, horaCurta } from './formatos.ts'

export type EstadoDoPasso = 'feito' | 'agora' | 'depois'
export type PassoDoPedido = { titulo: string; detalhe: string; estado: EstadoDoPasso }

/** O mínimo do pedido que os passos usam. */
export type PedidoDosPassos = {
  situacao: string
  enviado_em: string | null
  criado_em: string
  assembleia_data: string | null
  /** quando a secretaria aceitou a ficha (o "conferiu ... em 17/12/2026", depois da carga) */
  aceite_diretor_em?: string | null
  /** sem a foto (ela pode vir depois), a secretaria confere 3 itens */
  foto_caminho?: string | null
  itens?: readonly { situacao: string }[] | null
}

/** O que mais a tela sabe: a data da próxima Assembleia Ordinária, se já está marcada. */
export type ExtrasDosPassos = { proximaAgo?: string | null }

const NA_PROXIMA_AGO = 'na próxima Assembleia Ordinária (abril ou outubro)'

export function passosDoPedido(pedido: PedidoDosPassos | null, cargaAberta: boolean, extras: ExtrasDosPassos = {}): PassoDoPedido[] {
  const associado = (estado: EstadoDoPasso): PassoDoPedido => ({
    titulo: 'Você é associado',
    detalhe: 'anterior ao sistema, com o seu número',
    estado,
  })
  const associadoNaAgo = (estado: EstadoDoPasso): PassoDoPedido => ({
    titulo: 'Você é associado',
    detalhe: estado === 'feito' ? 'com o seu número' : 'o número sai na aprovação',
    estado,
  })
  const ago = (estado: EstadoDoPasso, detalhe: string): PassoDoPedido => ({ titulo: 'A Assembleia Ordinária aprova', detalhe, estado })

  if (!pedido || pedido.situacao === 'recusado' || pedido.situacao === 'desistiu') {
    const fazer: PassoDoPedido = { titulo: 'Fazer o pedido', detalhe: 'os seus dados e os documentos', estado: 'agora' }
    const confere: PassoDoPedido = { titulo: 'A secretaria confere', detalhe: 'depois do envio', estado: 'depois' }
    if (cargaAberta) return [fazer, confere, associado('depois')]
    return [fazer, confere, ago('depois', 'abril ou outubro'), associadoNaAgo('depois')]
  }

  const totalDeItens = pedido.foto_caminho === null ? 3 : 4
  const conferidos = (pedido.itens ?? []).filter((i) => i.situacao === 'aprovado').length
  const instante = pedido.enviado_em ?? pedido.criado_em
  const confere: PassoDoPedido = {
    titulo: 'A secretaria confere',
    detalhe: pedido.situacao === 'pendencia' ? 'um item voltou: corrija só ele' : `${conferidos} de ${totalDeItens} itens conferidos`,
    estado: 'agora',
  }

  // A carga inicial (26/11/2026): o associado anterior ao sistema entra sem a assembleia (Art. 7º, a)
  if (aprovadoNaCargaInicial(pedido) || (cargaAberta && pedido.situacao !== 'aprovado')) {
    const enviado: PassoDoPedido = {
      titulo: 'Pedido enviado',
      detalhe: `${formatarDataDeInstante(instante)}, às ${horaCurta(instante)}`,
      estado: 'feito',
    }
    const conferiu: PassoDoPedido = { titulo: 'A secretaria conferiu', detalhe: `os ${totalDeItens} itens`, estado: 'feito' }
    if (aprovadoNaCargaInicial(pedido)) {
      return [enviado, conferiu, { titulo: 'Você é associado', detalhe: 'anterior ao sistema (Art. 7º, a)', estado: 'feito' }]
    }
    if (pedido.situacao === 'aguardando_assembleia') return [enviado, conferiu, associado('agora')]
    return [enviado, confere, associado('depois')]
  }

  // Depois da data: o caminho do estatuto, com a Assembleia Ordinária (Art. 7º)
  const enviado: PassoDoPedido = { titulo: 'Pedido enviado', detalhe: formatarDataDeInstante(instante), estado: 'feito' }
  if (pedido.situacao === 'enviado' || pedido.situacao === 'pendencia') {
    return [enviado, confere, ago('depois', NA_PROXIMA_AGO), associadoNaAgo('depois')]
  }
  const conferiu: PassoDoPedido = {
    titulo: 'A secretaria conferiu',
    detalhe: pedido.aceite_diretor_em
      ? `os ${totalDeItens} itens, em ${formatarDataDeInstante(pedido.aceite_diretor_em)}`
      : `os ${totalDeItens} itens`,
    estado: 'feito',
  }
  if (pedido.situacao === 'aprovado') {
    return [
      enviado,
      conferiu,
      { titulo: 'A Assembleia Ordinária aprovou', detalhe: `em ${formatarData(pedido.assembleia_data)}`, estado: 'feito' },
      associadoNaAgo('feito'),
    ]
  }
  return [
    enviado,
    conferiu,
    ago('agora', extras.proximaAgo ? `a próxima é em ${formatarData(extras.proximaAgo)}` : NA_PROXIMA_AGO),
    associadoNaAgo('depois'),
  ]
}

/** O Início ainda mostra as boas-vindas até 7 dias depois da aprovação (13.10; hoje no formato aaaa-mm-dd). */
export function aprovadoHaPouco(pedido: { situacao: string; decisao_em: string | null } | null, hoje: string): boolean {
  if (!pedido || pedido.situacao !== 'aprovado' || !pedido.decisao_em) return false
  const dia = diaIsoDeInstante(pedido.decisao_em)
  const dias = (Date.parse(`${hoje}T00:00:00Z`) - Date.parse(`${dia}T00:00:00Z`)) / 86_400_000
  return dias >= 0 && dias <= 7
}

/** Quando o arquivo foi mandado (o nome dele leva o instante: pessoas/<id>/foto-<instante>.jpg). */
export function mandadoEm(caminho: string | null): string | null {
  const instante = caminho?.match(/-(\d{13})\.[a-z0-9]+$/i)?.[1]
  return instante ? new Date(Number(instante)).toISOString() : null
}

/**
 * A data da foto no Meu pedido (13.10): "tirada em", pelo instante do nome do arquivo (a foto tirada de novo leva a
 * data dela); o arquivo sem o instante fica com a data do envio do pedido.
 */
export function quandoAFotoVeio(fotoCaminho: string, enviadoEm: string): string {
  const em = mandadoEm(fotoCaminho)
  return em ? `tirada em ${formatarDataDeInstante(em)}` : `enviada em ${formatarDataDeInstante(enviadoEm)}`
}
