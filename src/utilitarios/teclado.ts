import type { KeyboardEvent, MouseEvent } from 'react'

/**
 * Para o `onKeyDown` do formulário que pergunta antes de gravar: a tecla Enter segurada se repete sozinha, e a repetição
 * confirmava a pergunta que a primeira abriu (#191). Só vale a tecla apertada de novo.
 */
export function semEnterSegurado(evento: Pick<KeyboardEvent, 'key' | 'repeat' | 'preventDefault'>): void {
  if (evento.repeat && evento.key === 'Enter') evento.preventDefault()
}

/**
 * Para o `onClick` do botão que abre a pergunta: diz se ele foi acionado pelo teclado (a conta de cliques do navegador fica em
 * 0, também no Enter dentro de um campo). Só então o foco vai para o "Confirmar": com o mouse ou o toque, um Espaço para rolar
 * a tela gravaria (#191).
 */
export function foiDoTeclado(evento: MouseEvent): boolean {
  return evento.detail === 0
}
