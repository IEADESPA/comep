// O useEmPartes de mentira (no lugar de src/estado/useEmPartes.ts, para desenhar uma tela com o renderToStaticMarkup, que não
// roda os efeitos): toda lista recebe os itens que o teste pôs em `listaPronta`, já carregados. Como o useCarregarDeMentira.ts.
import type * as DeVerdade from '../../../src/estado/useEmPartes.ts'

export const listaPronta: { itens: unknown[] } = { itens: [] }

export const useEmPartes: typeof DeVerdade.useEmPartes = <T>() => ({
  itens: listaPronta.itens as T[],
  temMais: false,
  carregando: false,
  erro: null,
  aviso: null,
  carregarMais: () => {},
})
