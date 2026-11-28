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

type PessoaEmbutida = { nome: string } | null

/**
 * Os ids distintos das linhas em que a pessoa veio vazia na consulta (o cadastro que a RLS não mostra a quem vê).
 * Usado onde a mesma tela serve à secretaria (que recebe o nome na consulta) e à tesouraria (que não recebe).
 */
export function idsSemPessoa<T extends Record<P, PessoaEmbutida>, P extends PropertyKey>(
  linhas: readonly T[],
  pessoa: P,
  id: keyof T,
): string[] {
  return idsDasLinhas(
    linhas.filter((l) => l[pessoa] === null),
    [id],
  )
}

/** Completa pelo mapa a pessoa que veio vazia; a que veio na consulta fica como está. */
export function completarPessoa<T extends Record<P, PessoaEmbutida>, P extends PropertyKey>(
  linhas: readonly T[],
  pessoa: P,
  id: keyof T,
  mapa: ReadonlyMap<string, string>,
): T[] {
  return linhas.map((l) => {
    if (l[pessoa] !== null) return l
    const achada = pessoaDoMapa(mapa, l[id] as string | null)
    return achada ? { ...l, [pessoa]: achada } : l
  })
}

/** Divide a lista em lotes (o endereço da consulta tem tamanho limitado). */
export function emLotes<T>(itens: readonly T[], tamanho: number): T[][] {
  const lotes: T[][] = []
  for (let i = 0; i < itens.length; i += tamanho) lotes.push(itens.slice(i, i + tamanho))
  return lotes
}
