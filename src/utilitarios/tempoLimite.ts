// O tempo limite dos pedidos ao servidor. Quando o banco trava, o pedido desiste e a tela mostra o erro com o
// "Tentar de novo", em vez de ficar no "Carregando…" para sempre. Fica num ponto só: o `fetch` do cliente do Supabase
// (src/dados/cliente.ts), por onde passam as leituras, as gravações, os arquivos e a entrada no sistema.
//
// - Até a resposta começar a chegar: a leitura (GET, HEAD), 20 s; a gravação (POST, PATCH, PUT, DELETE), 30 s. As
//   funções do banco (rpc) vão por POST: as que só leem, da lista de src/utilitarios/funcoesDeLeitura.ts (conferida
//   com as migrações por um teste), são leitura; as outras ficam como gravação.
// - O envio de arquivo: 30 s e mais 16 s por MB (cerca de 0,5 Mbit/s, o celular com sinal fraco). Cada parte dos
//   documentos das igrejas vai até 25 MB (430 s).
// - Depois que a resposta começa a chegar, o corpo pode demorar (o arquivo grande que está descendo), mas não pode
//   parar: 20 s sem chegar nada, enquanto alguém espera o pedaço seguinte, e o pedido desiste (o sinal do celular caiu).
// - O pedido que estoura o tempo termina com o erro de pedido cancelado (AbortError). A biblioteca do PostgREST não
//   repete esse erro sozinha. O limite vale por tentativa: nas leituras, o 503 de um instante, que ela repete sozinha,
//   dá à nova tentativa os seus 20 s.
// - A mensagem do erro leva a marca da leitura ou da gravação: na gravação, a tela avisa que pode ter sido gravado
//   (src/utilitarios/mensagemDeErro.ts).
// - O sinal de quem chama continua valendo até o fim do corpo.
// - Sem AbortSignal.timeout nem AbortSignal.any: o primeiro não para quando a resposta chega (cortaria o arquivo que
//   está descendo), e o segundo falta nos iPhones com o iOS anterior ao 17.4.

import { FUNCOES_DE_LEITURA } from './funcoesDeLeitura.ts'

/** A leitura (GET e HEAD), até a resposta começar a chegar. */
export const LIMITE_DA_LEITURA = 20_000
/** A gravação e as funções do banco que gravam (POST, PATCH, PUT, DELETE), até a resposta começar a chegar. */
export const LIMITE_DA_GRAVACAO = 30_000
/** O tempo a mais por MB enviado (cerca de 0,5 Mbit/s). */
export const A_MAIS_POR_MEGA = 16_000
/** O corpo da resposta que para de chegar. */
export const LIMITE_DO_SILENCIO = 20_000

export type TipoDoPedido = 'leitura' | 'gravacao'

const MEGA = 1024 * 1024
const LEITURA = new Set(['GET', 'HEAD', 'OPTIONS'])
const MARCA: Record<TipoDoPedido, string> = { leitura: '[tempo esgotado: leitura]', gravacao: '[tempo esgotado: gravação]' }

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

function tipoDo(metodo: string | undefined): TipoDoPedido {
  return LEITURA.has((metodo ?? 'GET').toUpperCase()) ? 'leitura' : 'gravacao'
}

/** O nome da função do banco chamada pelo endereço (`/rest/v1/rpc/<nome>`), ou `undefined`. */
function funcaoDoBanco(endereco: string): string | undefined {
  return /\/rest\/v1\/rpc\/([a-z0-9_]+)(?:[?#]|$)/.exec(endereco)?.[1]
}

/** Leitura ou gravação: pelo método, e a função do banco que só lê é leitura, embora vá por POST. */
function tipoDoPedido(metodo: string | undefined, endereco: string): TipoDoPedido {
  const funcao = funcaoDoBanco(endereco)
  return funcao !== undefined && FUNCOES_DE_LEITURA.has(funcao) ? 'leitura' : tipoDo(metodo)
}

function limiteDo(tipo: TipoDoPedido, corpo: unknown): number {
  if (tipo === 'leitura') return LIMITE_DA_LEITURA
  return LIMITE_DA_GRAVACAO + Math.ceil((tamanhoDoArquivo(corpo) / MEGA) * A_MAIS_POR_MEGA)
}

/** Quanto o pedido pode esperar até a resposta começar a chegar, em milissegundos (pelo método e pelo arquivo). */
export function limiteDoPedido(metodo: string | undefined, corpo: unknown): number {
  return limiteDo(tipoDo(metodo), corpo)
}

/** O erro do tempo esgotado, com a marca da leitura ou da gravação. */
function tempoEsgotado(tipo: TipoDoPedido, texto: string): DOMException {
  return new DOMException(`${MARCA[tipo]} ${texto}`, 'AbortError')
}

/** Se a mensagem do erro é a do tempo esgotado: de uma leitura ou de uma gravação. */
export function tempoEsgotadoEm(mensagem: string): TipoDoPedido | null {
  if (mensagem.includes(MARCA.leitura)) return 'leitura'
  if (mensagem.includes(MARCA.gravacao)) return 'gravacao'
  return null
}

/**
 * Os status sem corpo (a especificação do Fetch). O Chromium e o WebKit entregam o 204 com um corpo vazio, e não com o
 * corpo nulo do Node; e a Response nova com corpo e um desses status é recusada (TypeError). Sem passar direto, toda
 * gravação respondida com 204 (o `update` sem `select`, como o arquivar) caía em "Não foi possível concluir agora"
 * (o e2e do PR #134, 08/12/2026).
 */
const STATUS_SEM_CORPO: ReadonlySet<number> = new Set([101, 103, 204, 205, 304])

/**
 * A mesma resposta, com o corpo vigiado: cada pedaço esperado tem até LIMITE_DO_SILENCIO para chegar. O relógio só
 * corre enquanto alguém espera o pedaço seguinte (o corpo que ninguém lê não desiste). `aoTerminar` desliga o sinal de
 * quem chama quando o corpo termina, falha ou é deixado de lado. A resposta sem corpo passa como veio.
 */
function vigiarCorpo(resposta: Response, desistir: (erro: DOMException) => void, tipo: TipoDoPedido, aoTerminar: () => void): Response {
  const original = resposta.body
  if (!original || STATUS_SEM_CORPO.has(resposta.status)) {
    aoTerminar()
    return resposta
  }
  const leitor = original.getReader()
  const segundos = LIMITE_DO_SILENCIO / 1000
  const corpo = new ReadableStream<Uint8Array>({
    async pull(saida) {
      const relogio = setTimeout(
        () => desistir(tempoEsgotado(tipo, `O servidor parou de responder no meio da resposta (${segundos} s sem chegar nada).`)),
        LIMITE_DO_SILENCIO,
      )
      try {
        const { done, value } = await leitor.read()
        if (done) {
          aoTerminar()
          saida.close()
        } else saida.enqueue(value)
      } catch (erro) {
        aoTerminar()
        saida.error(erro)
      } finally {
        clearTimeout(relogio)
      }
    },
    cancel(motivo) {
      aoTerminar()
      return leitor.cancel(motivo)
    },
    // sem fila: o pedaço só é pedido (e o relógio só corre) quando alguém lê
  }, { highWaterMark: 0 })
  const vigiada = new Response(corpo, { status: resposta.status, statusText: resposta.statusText, headers: resposta.headers })
  Object.defineProperties(vigiada, { url: { value: resposta.url }, redirected: { value: resposta.redirected } })
  return vigiada
}

/** O `fetch` com o tempo limite de cada pedido. O sinal de quem chama continua valendo. */
export function comTempoLimite(buscar: typeof fetch): typeof fetch {
  return (endereco, init) => {
    const deQuemChama = init?.signal ?? undefined
    if (deQuemChama?.aborted) return Promise.reject(deQuemChama.reason)

    const pedido = typeof Request !== 'undefined' && endereco instanceof Request ? endereco : undefined
    const metodo = init?.method ?? pedido?.method
    const tipo = tipoDoPedido(metodo, pedido ? pedido.url : String(endereco))
    const limite = limiteDo(tipo, init?.body)
    const controle = new AbortController()
    const desistirJunto = () => controle.abort(deQuemChama?.reason)
    deQuemChama?.addEventListener('abort', desistirJunto, { once: true })
    const largarQuemChama = () => deQuemChama?.removeEventListener('abort', desistirJunto)
    const relogio = setTimeout(() => controle.abort(tempoEsgotado(tipo, `O servidor não respondeu em ${Math.round(limite / 1000)} s.`)), limite)

    return buscar(endereco, { ...init, signal: controle.signal }).then(
      (resposta) => {
        clearTimeout(relogio)
        return vigiarCorpo(resposta, (erro) => controle.abort(erro), tipo, largarQuemChama)
      },
      (erro: unknown) => {
        clearTimeout(relogio)
        largarQuemChama()
        throw erro
      },
    )
  }
}
