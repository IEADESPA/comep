import { useCallback, useEffect, useRef, useState } from 'react'
import { semEnterSegurado } from '../utilitarios/teclado'

/**
 * Evita o clique duplo nas ações que gravam (lançar, transferir, autorizar…):
 * enquanto uma ação está rodando, as outras chamadas são ignoradas.
 * Devolve [ocupado, executar]; use `ocupado` para desabilitar o botão.
 *
 * O botão desligado perde o foco do teclado. Se no fim ele continua na tela (o banco recusou, por exemplo) e ninguém pegou
 * o foco, ele volta para o botão, e a tecla Enter que ainda está segurada não envia de novo (#258).
 */
export function useUmaVez(): [boolean, <T>(acao: () => Promise<T>) => Promise<T | undefined>] {
  const travado = useRef(false)
  const [ocupado, setOcupado] = useState(false)
  const botao = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (ocupado || !botao.current) return
    if (document.activeElement === document.body) {
      botao.current.addEventListener('keydown', semEnterSegurado)
      botao.current.focus({ preventScroll: true })
    }
    botao.current = null
  }, [ocupado])
  const executar = useCallback(async <T>(acao: () => Promise<T>): Promise<T | undefined> => {
    if (travado.current) return undefined
    travado.current = true
    const comFoco = document.activeElement as HTMLElement | null
    botao.current = comFoco?.tagName === 'BUTTON' ? comFoco : null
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
