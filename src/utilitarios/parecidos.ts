// O aviso de ministro já cadastrado (decisão do presidente de 25/11/2026): ao cadastrar um ministro, se já existe
// alguém com o mesmo nome, e-mail ou telefone, a tela mostra quem é e pede confirmação antes de salvar.

/** O que bateu com quem já está no cadastro. */
export type CampoParecido = 'nome' | 'email' | 'telefone'

/** A situação no COMEP de quem já está no cadastro; "sem_associacao" = tem cadastro, mas não é associado. */
export type SituacaoDoParecido = 'ativo' | 'desligado' | 'falecido' | 'arquivado' | 'sem_associacao'

const NOME_DO_CAMPO: Record<CampoParecido, string> = { nome: 'nome', email: 'e-mail', telefone: 'telefone' }

const TEXTO_DA_SITUACAO: Record<SituacaoDoParecido, string> = {
  ativo: 'associado ativo',
  desligado: 'desligado do COMEP',
  falecido: 'falecido',
  arquivado: 'cadastro de associado arquivado',
  sem_associacao: 'não é associado (fez o pedido de associação ou só criou o login)',
}

/** "mesmo nome", "mesmo nome e telefone", "mesmo nome, e-mail e telefone" */
export function oQueBate(campos: readonly CampoParecido[]): string {
  const nomes = campos.map((c) => NOME_DO_CAMPO[c])
  const lista = nomes.length > 1 ? `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}` : nomes.join('')
  return `mesmo ${lista}`
}

export function situacaoDoParecido(situacao: SituacaoDoParecido): string {
  return TEXTO_DA_SITUACAO[situacao]
}

/** Só quem tem cadastro de associado (não arquivado) tem a ficha em Ministros para abrir. */
export function temFicha(situacao: SituacaoDoParecido): boolean {
  return situacao === 'ativo' || situacao === 'desligado' || situacao === 'falecido'
}

/**
 * O aviso mostra até 10 (quem já tem número primeiro); o banco diz quantos batem ao todo. "e mais 2 no cadastro", ou
 * null quando todos estão na lista (ou o total não veio).
 */
export function maisNoCadastro(parecidos: readonly { total?: number }[]): string | null {
  const total = parecidos[0]?.total
  if (total === undefined) return null
  const fora = total - parecidos.length
  return fora > 0 ? `e mais ${fora} no cadastro: procure pelo nome em Ministros` : null
}
