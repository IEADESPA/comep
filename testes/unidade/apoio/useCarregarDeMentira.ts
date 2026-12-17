// O useCarregar de mentira (no lugar de src/estado/useCarregar.ts, para desenhar uma tela com o renderToStaticMarkup):
// o desenho no servidor não roda os efeitos, e a busca de verdade deixaria a tela no "Carregando…". Aqui a busca não
// sai: toda tela desenhada recebe a carga que o teste pôs em `cargaPronta`, já respondida.
// Os tipos e a assinatura vêm do arquivo de verdade: se ele mudar, o `tsc -b` (tsconfig.testes.json) avisa aqui.

import type { Resultado } from '../../../src/dados/cliente.ts'
import type * as DeVerdade from '../../../src/estado/useCarregar.ts'
import type { Carga, OpcoesDaCarga } from '../../../src/estado/useCarregar.ts'

export type { Carga, OpcoesDaCarga }

/** A carga que as telas recebem no próximo desenho (o teste troca antes de desenhar). */
export const cargaPronta: { atual: Carga<unknown> } = { atual: { situacao: 'carregando' } }

/** A busca que a última tela desenhada pediu: o teste pode fazê-la e pôr a resposta em `cargaPronta`. */
export const buscaPedida: { atual: () => Promise<Resultado<unknown>> } = { atual: () => Promise.reject(new Error('Nenhuma tela pediu busca.')) }

export const useCarregar: typeof DeVerdade.useCarregar = <T>(buscar: () => Promise<Resultado<T>>) => {
  buscaPedida.atual = buscar
  return [cargaPronta.atual as Carga<T>, () => {}, () => {}]
}
