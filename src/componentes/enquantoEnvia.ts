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
 * `pedirFoco()` no envio que deu certo, junto da mudança que põe o alvo na tela; `alvo` no ref do que toma o lugar (com
 * `tabIndex={-1}`, se não for botão nem campo). O pedido vale só no desenho seguinte e no mesmo `onde` (o lado do
 * cartão, no editor): se o alvo não aparece ali (a pessoa trocou de lado no meio do envio), ele morre, e o que aparece
 * depois (a volta ao lado, o item escolhido pela lista) não puxa o foco (#199, portão).
 */
export function useFocoDepoisDoEnvio<T extends HTMLElement>(onde: unknown = null) {
  const alvo = useRef<T>(null)
  const pedido = useRef<{ onde: unknown } | null>(null)
  // sem a lista de dependências: o desenho seguinte ao pedido pode vir de qualquer mudança (a tela de fora guarda o arquivo)
  useEffect(() => {
    const feito = pedido.current
    if (!feito) return
    pedido.current = null
    if (Object.is(feito.onde, onde)) alvo.current?.focus()
  })
  const pedir = () => {
    pedido.current = { onde }
  }
  return [alvo, pedir] as const
}
