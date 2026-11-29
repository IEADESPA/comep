// O tempo limite dos pedidos ao servidor. Quando o banco trava, o pedido desiste e a tela mostra o erro com o
// "Tentar de novo", em vez de ficar no "Carregando…" para sempre. Fica num ponto só: o `fetch` do cliente do Supabase
// (src/dados/cliente.ts), por onde passam as leituras, as gravações, os arquivos e a entrada no sistema.
//
// - A leitura (GET, HEAD): 20 s. A gravação (POST, PATCH, PUT, DELETE): 30 s. As funções do banco (rpc) vão por POST,
//   e daqui não se sabe qual só lê: todas ficam com os 30 s.
// - O envio de arquivo: 30 s e mais 8 s por MB (cerca de 1 Mbit/s, o celular com sinal fraco). Cada parte dos
//   documentos das igrejas vai até 25 MB, e 30 s cortariam o envio de quem está com a internet lenta.
// - O relógio para quando a resposta começa a chegar: o banco travado não responde nada, e o arquivo grande que já
//   está descendo (o documento da correção) não é cortado no meio.
// - O pedido que estoura o tempo termina com o erro de pedido cancelado (AbortError). A biblioteca do PostgREST não
//   repete esse erro sozinha, e a tela mostra a mensagem de sempre ("Não foi possível concluir agora. Tente de novo em
//   instantes.") com o "Tentar de novo". O limite vale por tentativa: nas leituras, o 503 de um instante, que a
//   biblioteca repete sozinha (até 3 vezes), dá à nova tentativa os seus 20 s.
// - Sem AbortSignal.timeout nem AbortSignal.any: o primeiro não para quando a resposta chega (cortaria o arquivo que
//   está descendo), e o segundo falta nos iPhones com o iOS anterior ao 17.4.

/** A leitura (GET e HEAD). */
export const LIMITE_DA_LEITURA = 20_000
/** A gravação e as funções do banco (POST, PATCH, PUT, DELETE). */
export const LIMITE_DA_GRAVACAO = 30_000
/** O tempo a mais por MB enviado (cerca de 1 Mbit/s). */
export const A_MAIS_POR_MEGA = 8_000

const MEGA = 1024 * 1024
const LEITURA = new Set(['GET', 'HEAD', 'OPTIONS'])

/** O tamanho, em bytes, do arquivo que vai no corpo do pedido (o texto das gravações conta como zero). */
function tamanhoDoArquivo(corpo: unknown): number {
  if (typeof Blob !== 'undefined' && corpo instanceof Blob) return corpo.size
  if (corpo instanceof ArrayBuffer || ArrayBuffer.isView(corpo)) return corpo.byteLength
  // o Storage manda o arquivo dentro de um FormData
  if (typeof FormData !== 'undefined' && corpo instanceof FormData) {
    let total = 0
    for (const [, valor] of corpo.entries()) total += tamanhoDoArquivo(valor)
    return total
  }
  return 0
}

/** Quanto o pedido pode esperar pela resposta, em milissegundos. */
export function limiteDoPedido(metodo: string | undefined, corpo: unknown): number {
  if (LEITURA.has((metodo ?? 'GET').toUpperCase())) return LIMITE_DA_LEITURA
  return LIMITE_DA_GRAVACAO + Math.ceil((tamanhoDoArquivo(corpo) / MEGA) * A_MAIS_POR_MEGA)
}

/** O `fetch` com o tempo limite de cada pedido. O sinal de quem chama continua valendo. */
export function comTempoLimite(buscar: typeof fetch): typeof fetch {
  return (endereco, init) => {
    const deQuemChama = init?.signal ?? undefined
    if (deQuemChama?.aborted) return Promise.reject(deQuemChama.reason)

    const metodo = init?.method ?? (typeof Request !== 'undefined' && endereco instanceof Request ? endereco.method : undefined)
    const limite = limiteDoPedido(metodo, init?.body)
    const controle = new AbortController()
    const desistirJunto = () => controle.abort(deQuemChama?.reason)
    deQuemChama?.addEventListener('abort', desistirJunto, { once: true })
    const relogio = setTimeout(() => {
      controle.abort(new DOMException(`O servidor não respondeu em ${Math.round(limite / 1000)} s.`, 'AbortError'))
    }, limite)

    return buscar(endereco, { ...init, signal: controle.signal }).finally(() => {
      clearTimeout(relogio)
      deQuemChama?.removeEventListener('abort', desistirJunto)
    })
  }
}
