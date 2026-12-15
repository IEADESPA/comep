// Para o teste da ligação do Meu pedido com o gancho da resposta (respostaDoPedido.test.ts; issue #154, portão de
// 14/12/2026): fica no lugar do useCarregar (a tela recebe o pedido já carregado, sem ir ao banco) e do
// useRespostaDoPedido (anota com o que a tela o chamou e, com `parar`, para o desenho ali, sem precisar dos dados do
// resto da tela). O teste liga este arquivo no lugar dos dois ao montar a tela (montar.ts, `trocas`).

import { buscarFimDaCargaInicial } from '../../../src/dados/cargaInicial'
import type { Resultado } from '../../../src/dados/cliente'

type Chamada = {
  situacao: string | undefined
  buscarPedido: () => Promise<Resultado<{ situacao: string } | null>>
  recarregar: () => void
}

/** O que a tela recebe ao carregar, a recarga dela, se o desenho para no gancho e com o que ela o chamou. */
export const meuPedidoDeMentira: { dados: unknown; recarregar: () => void; parar: boolean; chamada: Chamada | null } = {
  dados: { pedido: { situacao: 'enviado' } },
  recarregar: () => {},
  parar: true,
  chamada: null,
}

/** O desenho parou no gancho (o teste espera este erro). */
export class ParouNoGancho extends Error {}

export function useCarregar(buscar: unknown): [unknown, () => void] {
  // a data da carga inicial (useCargaInicial): sem a data, fechada
  if (buscar === buscarFimDaCargaInicial) return [{ situacao: 'ok', dados: null }, () => {}]
  return [{ situacao: 'ok', dados: meuPedidoDeMentira.dados }, meuPedidoDeMentira.recarregar]
}

export function useRespostaDoPedido(situacao: Chamada['situacao'], buscarPedido: Chamada['buscarPedido'], recarregar: Chamada['recarregar']): void {
  meuPedidoDeMentira.chamada = { situacao, buscarPedido, recarregar }
  if (meuPedidoDeMentira.parar) throw new ParouNoGancho()
}
