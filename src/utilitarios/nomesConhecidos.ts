// "Também conhecida como" (rodada 39, tela 9.26, parte 6): o que a tela confere antes de acrescentar um nome. O banco
// confere de novo (interno.salvar_nomes_conhecidos): de 2 a 80 letras, sem caractere invisível, sem repetir, até 20.
import { chaveDaIgreja } from './nomeDeIgreja.ts'

export const MAXIMO_DE_NOMES = 20

/** O mesmo nome, com ou sem acento, maiúscula ou "Igreja" na frente. */
function mesmoNome(a: string, b: string): boolean {
  if (a.toLocaleLowerCase('pt-BR') === b.toLocaleLowerCase('pt-BR')) return true
  const chave = chaveDaIgreja(a)
  return chave !== '' && chave === chaveDaIgreja(b)
}

/** O problema do nome novo, ou null. */
export function problemaNoNome(nome: string, nomes: readonly string[]): string | null {
  if (nome.length < 2) return 'O nome tem pelo menos 2 letras.'
  if (nome.length > 80) return 'O nome tem no máximo 80 letras.'
  if (nomes.some((n) => mesmoNome(n, nome))) return 'Este nome já está na lista.'
  if (nomes.length >= MAXIMO_DE_NOMES) return `Até ${MAXIMO_DE_NOMES} nomes por igreja.`
  return null
}

/** Os nomes mudaram (a ordem conta: é a ordem das etiquetas)? */
export function nomesMudaram(antes: readonly string[], agora: readonly string[]): boolean {
  return antes.length !== agora.length || antes.some((n, i) => n !== agora[i])
}
