// O roteiro do lançamento (docs/lancamento.md) marca os blocos SQL que os testes rodam (<!-- teste: <nome> -->). O teste
// lê o MESMO bloco do arquivo, para o roteiro e a prova não se desencontrarem.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/** O bloco ```sql logo depois da marca `<!-- teste: <nome>` no roteiro do lançamento. */
export function blocoDoRoteiro(nome: string): string {
  const marca = `<!-- teste: ${nome}`
  const roteiro = readFileSync(join(import.meta.dirname, '..', '..', 'docs', 'lancamento.md'), 'utf8').replace(/\r\n/g, '\n')
  const inicio = roteiro.indexOf(marca)
  const achado = inicio < 0 ? null : /```sql\n([\s\S]*?)\n```/.exec(roteiro.slice(inicio))
  if (!achado) throw new Error(`O bloco "${nome}" não está em docs/lancamento.md.`)
  return achado[1]
}
