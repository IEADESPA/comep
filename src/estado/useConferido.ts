import { useCallback, useState } from 'react'
import { useUmaVez } from './useUmaVez'

/**
 * A confirmação que pede o "Conferi" antes de gravar o que não se desfaz pela tela (liberar a cobrança automática,
 * reajustar as cobranças em aberto): sem o "Conferi", o botão fica travado (`podeConfirmar`) e `confirmar` não grava
 * nada; com ele, a gravação roda uma vez só, mesmo no clique dobrado (useUmaVez).
 */
export function useConferido(gravar: () => Promise<void>): {
  conferi: boolean
  marcar: (conferi: boolean) => void
  podeConfirmar: boolean
  enviando: boolean
  confirmar: () => Promise<void>
} {
  const [conferi, marcar] = useState(false)
  const [enviando, umaVez] = useUmaVez()
  const confirmar = useCallback(async () => {
    if (!conferi) return
    await umaVez(gravar)
  }, [conferi, umaVez, gravar])
  return { conferi, marcar, podeConfirmar: conferi && !enviando, enviando, confirmar }
}
