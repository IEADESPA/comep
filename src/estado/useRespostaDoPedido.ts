import { useEffect } from 'react'
import type { Resultado } from '../dados/cliente'

/** O pedido que espera a resposta: da secretaria (enviado) ou da assembleia (mandado para a AGO). */
const ESPERANDO: readonly string[] = ['enviado', 'aguardando_assembleia']

/**
 * O Meu pedido esperando a resposta ("Pode guardar o celular. A resposta aparece aqui e no sino"; issue #154): confere a
 * situação do pedido quando a tela volta a ficar à vista (o celular desbloqueado, a aba de volta) e a cada 5 minutos com
 * ela à vista, como o sino (useSino). Mudou (ou o pedido sumiu): `recarregar`, a tela inteira de novo. Cada conferência
 * é a leitura inteira do pedido: por isso os 5 minutos, para a aba esquecida à vista não pesar no banco. A que falha (o
 * celular ainda sem internet ao desbloquear) não mostra erro, e a próxima tenta de novo.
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
    const relogio = window.setInterval(conferir, 5 * 60_000)
    document.addEventListener('visibilitychange', conferir)
    return () => {
      ativo = false
      window.clearInterval(relogio)
      document.removeEventListener('visibilitychange', conferir)
    }
  }, [situacao, buscarPedido, recarregar])
}
