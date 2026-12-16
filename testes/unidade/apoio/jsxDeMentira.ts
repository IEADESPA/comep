// O react/jsx-runtime de mentira (no lugar do de verdade, pelas `trocas` do montar.ts): cria os mesmos elementos e anota
// cada um. O desenho no servidor (renderToStaticMarkup) devolve só o texto, sem os cliques; com a lista, o teste acha o
// botão ou a imagem que a tela desenhou e chama o onClick ou o onLoad dela.

import { createElement, Fragment, type ElementType } from 'react'

export { Fragment }

type Props = Record<string, unknown>

/** Os elementos criados desde a última limpeza (o teste esvazia antes de desenhar: `desenhados.length = 0`). */
export const desenhados: { tipo: unknown; props: Props; chave: string | undefined }[] = []

export function jsx(tipo: ElementType, props: Props, chave?: string) {
  desenhados.push({ tipo, props, chave })
  return createElement(tipo, chave === undefined ? props : { ...props, key: chave })
}

export const jsxs = jsx
