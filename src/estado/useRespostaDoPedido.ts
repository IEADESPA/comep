import { useEffect } from 'react'
import type { Resultado } from '../dados/cliente'

/** De quantos em quantos segundos o Meu pedido confere a resposta, com a tela à vista. */
export const SEGUNDOS_PARA_CONFERIR = 30

/** O pedido que espera a resposta: da secretaria (enviado) ou da assembleia (mandado para a AGO). */
const ESPERANDO: readonly string[] = ['enviado', 'aguardando_assembleia']

/**
 * O Meu pedido esperando a resposta ("Pode guardar o celular. A resposta aparece aqui e no sino"; issue #154): confere a
 * situação do pedido quando a tela volta a ficar à vista (o celular desbloqueado, a aba de volta) e a cada 30 segundos
 * com ela à vista, como o sino (useSino). Mudou: `recarregar`, a tela inteira de novo. A conferência é leve (só o pedido);
 * a que falha (o celular ainda sem internet ao desbloquear) não mostra erro, e a próxima tenta de novo.
 */
export function useRespostaDoPedido(
  situacao: string | undefined,
  buscarPedido: () => Promise<Resultado<{ situacao: string } | null>>,
  recarregar: () => void,
): void {
  useEffect(() => {
    if (situacao === undefined || !ESPERANDO.includes(situacao)) return
    let ativo = true
    const conferir = () => {
      if (document.visibilityState !== 'visible') return
      void buscarPedido().then(
        (r) => {
          if (ativo && r.erro === null && r.dados?.situacao !== situacao) recarregar()
        },
        () => {}, // sem conexão: a próxima conferência tenta de novo
      )
    }
    const relogio = window.setInterval(conferir, SEGUNDOS_PARA_CONFERIR * 1000)
    document.addEventListener('visibilitychange', conferir)
    return () => {
      ativo = false
      window.clearInterval(relogio)
      document.removeEventListener('visibilitychange', conferir)
    }
  }, [situacao, buscarPedido, recarregar])
}
