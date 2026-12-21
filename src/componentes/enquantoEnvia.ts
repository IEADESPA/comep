import { useEffect, useRef, type MouseEvent } from 'react'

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

/**
 * Depois do envio que deu certo (#199), o botão do arquivo dá lugar a outra coisa (o cartão com "Trocar", a caixa da ata,
 * o "Tirar a imagem de fundo", as propriedades da imagem nova): o foco do teclado vai para ela, e não para o começo da
 * página, como na ata anexada (o `focar` do LinkArquivo, #195). Uso: `const [alvo, pedirFoco] = useFocoDepoisDoEnvio()`;
 * `pedirFoco()` no envio que deu certo; `alvo` no ref do que toma o lugar (com `tabIndex={-1}`, se não for botão nem
 * campo). O pedido vale uma vez, quando o alvo está na tela: o que já estava lá (a troca de lado, o item escolhido de
 * novo) não puxa o foco.
 */
export function useFocoDepoisDoEnvio<T extends HTMLElement>() {
  const alvo = useRef<T>(null)
  const pedido = useRef(false)
  // sem a lista de dependências: confere a cada desenho, porque o alvo aparece quando a tela de fora guarda o arquivo
  useEffect(() => {
    if (!pedido.current || !alvo.current) return
    pedido.current = false
    alvo.current.focus()
  })
  const pedir = () => {
    pedido.current = true
  }
  return [alvo, pedir] as const
}
