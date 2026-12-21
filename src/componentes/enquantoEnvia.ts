import type { MouseEvent } from 'react'

/**
 * O campo de arquivo no meio do envio (#195): com `disabled`, o navegador tira dele o foco do teclado, e a pessoa perde o
 * lugar. Fica `aria-disabled` (o leitor de tela diz que está indisponível), e o toque no meio do envio não abre a escolha
 * do arquivo. Uso: `<input type="file" {...enquantoEnvia(enviando)} />`.
 */
export function enquantoEnvia(enviando: boolean) {
  return {
    'aria-disabled': enviando,
    onClick: (e: MouseEvent<HTMLInputElement>) => {
      if (enviando) e.preventDefault()
    },
  }
}
