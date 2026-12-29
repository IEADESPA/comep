import { useCallback, useEffect, useRef, useState } from 'react'
import { semEnterSegurado } from '../utilitarios/teclado'

/**
 * Evita o clique duplo nas ações que gravam (lançar, transferir, autorizar…):
 * enquanto uma ação está rodando, as outras chamadas são ignoradas.
 * Devolve [ocupado, executar]; use `ocupado` para desabilitar o botão.
 */
export function useUmaVez(): [boolean, <T>(acao: () => Promise<T>) => Promise<T | undefined>] {
  const travado = useRef(false)
  const [ocupado, setOcupado] = useState(false)
  const executar = useCallback(async <T>(acao: () => Promise<T>): Promise<T | undefined> => {
    if (travado.current) return undefined
    travado.current = true
    setOcupado(true)
    try {
      return await acao()
    } finally {
      travado.current = false
      setOcupado(false)
    }
  }, [])
  return [ocupado, executar]
}

/** Sozinhas, não tiram a pessoa dali: o leitor de tela usa o Control para calar a fala. */
const SO_MODIFICADORA = ['Control', 'Shift', 'Alt', 'AltGraph', 'Meta', 'CapsLock']

/**
 * O `useUmaVez` da tela em que o foco volta ao botão quando o banco recusa (#258): o botão desligado durante o envio perde o
 * foco do teclado, que ia para o começo da página. A ação diz se gravou: `false`, recusada. O foco não volta:
 * - depois do que deu certo: outro Enter ou Espaço gravaria de novo;
 * - se o botão estava sem o anel do teclado, como no clique e no toque: um Espaço para rolar a página enviaria de novo;
 * - se a pessoa clicou ou apertou outra tecla no meio do envio: ela já saiu dali.
 * Vale o anel, e não como o botão foi acionado: quem chegou pelo Tab e clicou com o mouse também recebe o foco de volta, e só
 * reenviaria o que foi recusado. O `foiDoTeclado` não serve: o `submit` do formulário não traz a conta de cliques.
 */
export function useUmaVezComFoco(): [boolean, (acao: () => Promise<boolean>) => Promise<boolean | undefined>] {
  const [ocupado, umaVez] = useUmaVez()
  const voltarPara = useRef<HTMLElement | null>(null)
  useEffect(() => {
    const botao = voltarPara.current
    if (ocupado || !botao) return
    voltarPara.current = null
    if (document.activeElement !== document.body) return
    // a tecla Enter que ainda está segurada não envia de novo
    botao.addEventListener('keydown', semEnterSegurado)
    botao.focus({ preventScroll: true })
  }, [ocupado])
  const executar = useCallback(
    (acao: () => Promise<boolean>) =>
      umaVez(async () => {
        const comFoco = document.activeElement as HTMLElement | null
        const doTeclado = comFoco?.tagName === 'BUTTON' && comFoco.matches(':focus-visible')
        voltarPara.current = null
        let saiu = false
        const reparar = (evento: Event) => {
          if (!['Enter', ...SO_MODIFICADORA].includes((evento as KeyboardEvent).key)) saiu = true
        }
        document.addEventListener('pointerdown', reparar, true)
        document.addEventListener('keydown', reparar, true)
        try {
          const gravou = await acao()
          if (!gravou && doTeclado && !saiu) voltarPara.current = comFoco
          return gravou
        } finally {
          document.removeEventListener('pointerdown', reparar, true)
          document.removeEventListener('keydown', reparar, true)
        }
      }),
    [umaVez],
  )
  return [ocupado, executar]
}
