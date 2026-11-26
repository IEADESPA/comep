// S6-04 (LGPD): a tesouraria e o Conselho Fiscal não leem a tabela das pessoas. Os nomes que as telas do Financeiro
// e do Conselho Fiscal mostram ("de quem", "conferido por", "assinado por") vêm de uma consulta à parte, na visão
// vw_pessoas_financeiro, e voltam para cada linha no formato que a tela já usa: { id, nome } ou null.

/** Os ids distintos (sem os vazios) das colunas pedidas, na ordem em que aparecem. */
export function idsDasLinhas<T>(linhas: readonly T[], colunas: readonly (keyof T)[]): string[] {
  const ids = new Set<string>()
  for (const linha of linhas) {
    for (const coluna of colunas) {
      const id = linha[coluna]
      if (typeof id === 'string' && id) ids.add(id)
    }
  }
  return [...ids]
}

/** A pessoa da linha ({ id, nome }), ou null quando não há id ou o nome não veio. */
export function pessoaDoMapa(mapa: ReadonlyMap<string, string>, id: string | null | undefined): { id: string; nome: string } | null {
  const nome = id ? mapa.get(id) : undefined
  return id && nome !== undefined ? { id, nome } : null
}

/** Divide a lista em lotes (o endereço da consulta tem tamanho limitado). */
export function emLotes<T>(itens: readonly T[], tamanho: number): T[][] {
  const lotes: T[][] = []
  for (let i = 0; i < itens.length; i += tamanho) lotes.push(itens.slice(i, i + tamanho))
  return lotes
}
