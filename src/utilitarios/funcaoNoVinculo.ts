// A função gravada no vínculo do ministro com a igreja, para mostrar ao lado da marca de presidente da igreja.
// Desde 04/12/2026 a função "Pastor presidente" passou a "Presidente da igreja" (o COMEP é um conselho de
// ministros): com a marca na mesma linha, a função igual a ela só repetiria o texto, e some.

/** A função para mostrar, ou null quando está vazia ou só repete a marca de presidente da igreja. */
export function funcaoSemRepetir(funcao: string | null | undefined, presidenteDaIgreja: boolean): string | null {
  const limpa = (funcao ?? '').trim()
  if (limpa === '') return null
  if (presidenteDaIgreja && limpa.toLowerCase() === 'presidente da igreja') return null
  return limpa
}
