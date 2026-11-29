// A igreja que o ministro escreveu no pedido (rodada 38, 13.11, aprovada em 27/11/2026). Na reunião de 03/12 nenhuma
// igreja está no sistema: o ministro é aprovado com a igreja escrita e fica "em regularização". Para a secretaria ligar
// depois, de uma vez, quem escreveu a mesma igreja, o sistema junta os nomes parecidos: com ou sem "Igreja",
// abreviado ou não, com ou sem acento, maiúscula, sinal ou palavra de ligação.

const PALAVRAS_QUE_NAO_CONTAM = new Set(['igreja', 'igr', 'ig', 'de', 'da', 'do', 'das', 'dos', 'e'])

/** O nome reduzido ao que distingue uma igreja da outra (vazio quando não sobra nada). */
export function chaveDaIgreja(nome: string): string {
  return nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((p) => p && !PALAVRAS_QUE_NAO_CONTAM.has(p))
    .join(' ')
}

/** Os dois nomes são da mesma igreja (nome vazio não junta com nada). */
export function mesmaIgreja(a: string, b: string): boolean {
  const chave = chaveDaIgreja(a)
  return chave !== '' && chave === chaveDaIgreja(b)
}

/**
 * O pedido em 3 passos (rodada 38, 13.9): o candidato procura ou escreve o nome da igreja. Se o nome bate com uma igreja
 * do sistema, ela é a escolhida; senão (null), a igreja vai como ele escreveu.
 */
export function igrejaPeloNome<T extends { nome: string }>(escrito: string, igrejas: readonly T[]): T | null {
  return igrejas.find((i) => mesmaIgreja(escrito, i.nome)) ?? null
}
