// A busca da igreja (rodada 39, tela 9.26, aprovada pelo presidente em 08/12/2026). A busca roda no servidor
// (public.buscar_igrejas); aqui só o que a tela mostra: o pedaço achado marcado no nome e o porquê de cada resultado.

/** As palavras que não distinguem uma igreja (as mesmas de nomeDeIgreja.ts e da busca no banco). */
const PALAVRAS_QUE_NAO_CONTAM = new Set(['igreja', 'igr', 'ig', 'de', 'da', 'do', 'das', 'dos', 'e'])

/** Uma letra sem acento e minúscula (o mesmo comprimento do texto, para marcar no original). */
function letraSimples(c: string): string {
  const simples = c.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  return simples.length === 1 ? simples : ' '
}

const ehLetraOuNumero = (c: string) => /[a-z0-9]/.test(c)

export type Parte = { texto: string; marcado: boolean }

/**
 * O texto em partes, com o pedaço achado pela busca marcado: cada palavra da busca no começo de uma palavra do texto
 * (ou, se não houver e a busca for uma palavra só, em qualquer lugar), com ou sem acento; as marcas vizinhas, separadas só por espaço ou sinal,
 * viram uma só ("Água Viva"). `palavraInteira` (a igreja achada por um nome parecido): a palavra que começa com a da
 * busca fica marcada inteira ("Águas Vivas", como no desenho).
 */
export function partesMarcadas(texto: string, busca: string, { palavraInteira = false } = {}): Parte[] {
  const simples = Array.from(texto, letraSimples).join('')
  const todas = Array.from(busca, letraSimples)
    .join('')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
  const queContam = todas.filter((p) => !PALAVRAS_QUE_NAO_CONTAM.has(p))
  const palavras = queContam.length > 0 ? queContam : todas
  const marca = new Array<boolean>(texto.length).fill(false)
  for (const p of palavras) {
    const lugares: number[] = []
    for (let i = simples.indexOf(p); i >= 0; i = simples.indexOf(p, i + 1)) lugares.push(i)
    const noComeco = lugares.filter((i) => i === 0 || !ehLetraOuNumero(simples[i - 1]))
    // no meio de uma palavra, só quando a busca é uma palavra só (o pedaço da sigla: "fav" em IBFAV); com várias, o
    // "ad" de "AD Água Viva" marcaria "Comunid[ad]e"
    const noMeio = palavras.length === 1 ? lugares.slice(0, 1) : []
    for (const i of noComeco.length > 0 ? noComeco : noMeio) {
      let fim = i + p.length
      if (palavraInteira && noComeco.length > 0) while (fim < texto.length && ehLetraOuNumero(simples[fim])) fim++
      marca.fill(true, i, fim)
    }
  }
  // junta as marcas separadas só por espaço ou sinal
  for (let i = 0; i < texto.length; i++) {
    if (marca[i] || ehLetraOuNumero(simples[i])) continue
    let fim = i
    while (fim < texto.length && !marca[fim] && !ehLetraOuNumero(simples[fim])) fim++
    if (i > 0 && marca[i - 1] && fim < texto.length && marca[fim]) marca.fill(true, i, fim)
    i = fim - 1
  }
  const partes: Parte[] = []
  for (let i = 0; i < texto.length; i++) {
    const ultima = partes[partes.length - 1]
    if (ultima && ultima.marcado === marca[i]) ultima.texto += texto[i]
    else partes.push({ texto: texto[i], marcado: marca[i] })
  }
  return partes.length > 0 ? partes : [{ texto, marcado: false }]
}

export type JeitoDeAchar = 'cnpj' | 'sigla' | 'nome' | 'nome_conhecido'

/** "achada pelo nome", "pela sigla", "pelo CNPJ que você digitou", "pelo nome conhecido "…"". */
export function comoFoiAchada(a: { achada_por: JeitoDeAchar; parecido: boolean; nome_conhecido: string | null }): string {
  switch (a.achada_por) {
    case 'cnpj':
      return 'pelo CNPJ que você digitou'
    case 'sigla':
      return 'pela sigla'
    case 'nome_conhecido':
      return `pelo nome conhecido "${a.nome_conhecido ?? ''}"${a.parecido ? ', parecido' : ''}`
    default:
      return a.parecido ? 'pelo nome, parecido' : 'pelo nome'
  }
}

/** O texto é um CNPJ inteiro (com ou sem pontos; o CNPJ novo aceita letras nos 12 primeiros). */
export function pareceCnpj(texto: string): boolean {
  return /^[0-9A-Z]{12}[0-9]{2}$/.test(texto.replace(/[\s./-]/g, '').toUpperCase())
}

/** A tela só procura com 2 letras ou números (sem contar o espaço e o sinal), como o servidor. */
export function vaiProcurar(texto: string): boolean {
  return Array.from(texto, letraSimples).filter(ehLetraOuNumero).length >= 2
}
