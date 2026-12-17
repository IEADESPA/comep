import type { KeyboardEvent } from 'react'

/**
 * Para o `onKeyDown` do formulário que pergunta antes de gravar: a tecla Enter segurada se repete sozinha, e a repetição
 * confirmava a pergunta que a primeira abriu (#191). Só vale a tecla apertada de novo.
 */
export function semEnterSegurado(evento: KeyboardEvent): void {
  if (evento.repeat && evento.key === 'Enter') evento.preventDefault()
}
