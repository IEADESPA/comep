// O tempo limite dos pedidos ao servidor (src/utilitarios/tempoLimite.ts): quando o banco trava, o pedido desiste e a
// tela sai do "Carregando…" com o erro e o "Tentar de novo", em vez de esperar para sempre. Um ponto só: o `fetch` do
// cliente do Supabase (src/dados/cliente.ts), por onde passam as leituras, as gravações, os arquivos e a entrada.
// O servidor de mentira nunca responde (ou para no meio da resposta): o pedido só termina quando o sinal desiste, como
// no navegador. O relógio também é de mentira (mock.timers): o teste passa 20 s em um instante. Rodar: npm test

import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, it, mock } from 'node:test'
import { AuthClient } from '@supabase/auth-js'
import { PostgrestClient } from '@supabase/postgrest-js'
import { StorageClient } from '@supabase/storage-js'
import { proximaCarga } from '../../src/utilitarios/carga.ts'
import { GRAVACAO_SEM_RESPOSTA, mensagemDeErro, NAO_FOI_POSSIVEL, SEM_CONEXAO } from '../../src/utilitarios/mensagemDeErro.ts'
import { comTempoLimite, limiteDoPedido, tempoEsgotadoEm } from '../../src/utilitarios/tempoLimite.ts'

const MEGA = 1024 * 1024
const ENDERECO = 'https://exemplo.invalido/rest/v1/igrejas'

/** O servidor travado: cada pedido fica sem resposta e só termina quando o sinal desiste (como o fetch do navegador). */
function servidorTravado() {
  const pedidos: { metodo: string }[] = []
  const buscar = ((_endereco: RequestInfo | URL, init?: RequestInit) => {
    pedidos.push({ metodo: init?.method ?? 'GET' })
    return new Promise<Response>((_responder, desistir) => {
      init?.signal?.addEventListener('abort', () => desistir(init.signal?.reason))
    })
  }) as typeof fetch
  return { buscar, pedidos }
}

/**
 * O servidor que responde na hora (os cabeçalhos) e manda o corpo aos pedaços, um a cada `intervalo` ms: `pedacos`
 * pedaços de uma lista em JSON. Com `terminar`, fecha a lista; sem ele, para de mandar no meio (o sinal do celular
 * caiu). Como no navegador, o corpo falha com o motivo do sinal quando o sinal desiste.
 */
function servidorAosPedacos(pedacos: number, intervalo: number, terminar: boolean) {
  const sinais: AbortSignal[] = []
  const buscar = ((_endereco: RequestInfo | URL, init?: RequestInit) => {
    const sinal = init?.signal ?? undefined
    if (sinal) sinais.push(sinal)
    const texto = new TextEncoder()
    let enviados = 0
    const corpo = new ReadableStream<Uint8Array>({
      start(saida) {
        sinal?.addEventListener('abort', () => saida.error(sinal.reason))
        const mandar = () => {
          if (sinal?.aborted) return
          if (enviados === pedacos) {
            if (terminar) {
              saida.enqueue(texto.encode(']'))
              saida.close()
            }
            return
          }
          enviados++
          saida.enqueue(texto.encode(enviados === 1 ? '[0' : ',0'))
          setTimeout(mandar, intervalo)
        }
        setTimeout(mandar, intervalo)
      },
    })
    return Promise.resolve(new Response(corpo, { status: 200, headers: { 'content-type': 'application/json' } }))
  }) as typeof fetch
  return { buscar, sinais }
}

type Fim = { como: 'esperando' } | { como: 'respondeu'; valor: unknown } | { como: 'desistiu'; erro: unknown }

/** Acompanha um pedido: `fim()` diz se ele ainda espera, ou como terminou. */
function acompanhar(pedido: Promise<unknown>): () => Fim {
  let fim: Fim = { como: 'esperando' }
  pedido.then(
    (valor) => (fim = { como: 'respondeu', valor }),
    (erro) => (fim = { como: 'desistiu', erro }),
  )
  return () => fim
}

/** O erro com que o pedido desistiu. */
function erroDe(fim: Fim): DOMException | null {
  return fim.como === 'desistiu' ? (fim.erro as DOMException) : null
}

/** Deixa as promessas andarem (o pedido sai depois de alguns `await`): o setImmediate não é de mentira. */
const andar = () => new Promise<void>((pronto) => setImmediate(pronto))

/** Passa o relógio de mentira e deixa as promessas andarem. */
async function passar(ms: number) {
  await andar()
  mock.timers.tick(ms)
  await andar()
  await andar()
}

beforeEach(() => mock.timers.enable({ apis: ['setTimeout'] }))
afterEach(() => mock.timers.reset())

describe('o tempo limite de cada pedido', () => {
  it('a leitura (GET, HEAD e OPTIONS; sem método, é GET): 20 s', () => {
    assert.equal(limiteDoPedido('GET', undefined), 20_000)
    assert.equal(limiteDoPedido('HEAD', undefined), 20_000)
    assert.equal(limiteDoPedido('OPTIONS', undefined), 20_000)
    assert.equal(limiteDoPedido(undefined, undefined), 20_000)
  })

  it('a gravação (POST, PATCH, DELETE), pelo método: 30 s (a função do banco que só lê, pelo endereço, fica abaixo)', () => {
    assert.equal(limiteDoPedido('POST', '{"p_igreja_id":"0"}'), 30_000)
    assert.equal(limiteDoPedido('PATCH', '{"nome":"Igreja Fictícia"}'), 30_000)
    assert.equal(limiteDoPedido('DELETE', undefined), 30_000)
    assert.equal(limiteDoPedido('post', undefined), 30_000)
  })

  it('o envio de arquivo: 30 s e mais 16 s por MB (cerca de 0,5 Mbit/s); os 25 MB das igrejas, 430 s', () => {
    assert.equal(limiteDoPedido('POST', new Blob([new Uint8Array(25 * MEGA)])), 430_000)
    // o Storage manda o arquivo dentro de um FormData
    const formulario = new FormData()
    formulario.append('cacheControl', '3600')
    formulario.append('', new Blob([new Uint8Array(MEGA)]), 'ata.pdf')
    assert.equal(limiteDoPedido('POST', formulario), 46_000)
    assert.equal(limiteDoPedido('PUT', new ArrayBuffer(5 * MEGA)), 110_000)
    assert.equal(limiteDoPedido('PUT', new Uint8Array(10 * MEGA)), 190_000)
  })
})

describe('o servidor que não responde', () => {
  it('a leitura desiste em 20 s, e não antes, com o erro de pedido cancelado (AbortError) marcado como leitura', async () => {
    const { buscar } = servidorTravado()
    const fim = acompanhar(comTempoLimite(buscar)(ENDERECO))
    await passar(19_999)
    assert.equal(fim().como, 'esperando')
    await passar(1)
    const erro = erroDe(fim())
    assert.equal(erro?.name, 'AbortError')
    assert.equal(tempoEsgotadoEm(erro?.message ?? ''), 'leitura')
    assert.match(erro?.message ?? '', /não respondeu em 20 s/)
  })

  it('a gravação desiste em 30 s, marcada como gravação', async () => {
    const { buscar } = servidorTravado()
    const fim = acompanhar(comTempoLimite(buscar)(ENDERECO, { method: 'POST', body: '{"nome":"Igreja Fictícia"}' }))
    await passar(29_999)
    assert.equal(fim().como, 'esperando')
    await passar(1)
    assert.equal(tempoEsgotadoEm(erroDe(fim())?.message ?? ''), 'gravacao')
  })

  it('o método vem também do Request (sem o init): o POST num Request tem os 30 s', async () => {
    const { buscar } = servidorTravado()
    const fim = acompanhar(comTempoLimite(buscar)(new Request(ENDERECO, { method: 'POST', body: '{}' })))
    await passar(20_000)
    assert.equal(fim().como, 'esperando')
    await passar(10_000)
    assert.equal(tempoEsgotadoEm(erroDe(fim())?.message ?? ''), 'gravacao')
  })

  it('o envio de 25 MB não é cortado em 30 s: desiste só em 430 s', async () => {
    const { buscar } = servidorTravado()
    const arquivo = new Blob([new Uint8Array(25 * MEGA)], { type: 'application/pdf' })
    const fim = acompanhar(comTempoLimite(buscar)(ENDERECO, { method: 'POST', body: arquivo }))
    await passar(429_999)
    assert.equal(fim().como, 'esperando')
    await passar(1)
    assert.equal(fim().como, 'desistiu')
  })

  it('quem chama ainda pode desistir antes (o sinal dele vale, com o motivo dele)', async () => {
    const { buscar } = servidorTravado()
    const meu = new AbortController()
    const fim = acompanhar(comTempoLimite(buscar)(ENDERECO, { signal: meu.signal }))
    await passar(1_000)
    meu.abort(new DOMException('A tela fechou.', 'AbortError'))
    await andar()
    assert.equal(erroDe(fim())?.message, 'A tela fechou.')
    // o sinal que já chega cancelado: o pedido nem sai
    const ja = new AbortController()
    ja.abort(new DOMException('Cancelado antes.', 'AbortError'))
    const outro = servidorTravado()
    const fimDoOutro = acompanhar(comTempoLimite(outro.buscar)(ENDERECO, { signal: ja.signal }))
    await andar()
    assert.equal(erroDe(fimDoOutro())?.message, 'Cancelado antes.')
    assert.equal(outro.pedidos.length, 0)
  })
})

describe('o corpo da resposta', () => {
  it('o arquivo grande que continua descendo não é cortado (um pedaço a cada 15 s, por 2 minutos)', async () => {
    const { buscar, sinais } = servidorAosPedacos(8, 15_000, true)
    const fim = acompanhar(comTempoLimite(buscar)(ENDERECO).then((r) => r.json()))
    for (let s = 0; s < 9; s++) await passar(15_000)
    const depois = fim()
    assert.equal(depois.como, 'respondeu')
    assert.deepEqual(depois.como === 'respondeu' && depois.valor, [0, 0, 0, 0, 0, 0, 0, 0])
    // terminou: o relógio está desligado, e nada mais desiste depois
    await passar(60 * 60_000)
    assert.equal(sinais[0]?.aborted, false)
  })

  it('o corpo que para de chegar por 20 s (o sinal do celular caiu no meio) desiste, marcado como leitura', async () => {
    const { buscar } = servidorAosPedacos(2, 15_000, false)
    const fim = acompanhar(comTempoLimite(buscar)(ENDERECO).then((r) => r.text()))
    // os 2 pedaços chegam (15 s e 30 s); depois, nada. O relógio anda em passos (entre um pedaço e outro, as promessas
    // andam, como no navegador)
    await passar(15_000)
    await passar(15_000)
    await passar(19_999)
    assert.equal(fim().como, 'esperando')
    await passar(1)
    const erro = erroDe(fim())
    assert.equal(erro?.name, 'AbortError')
    assert.equal(tempoEsgotadoEm(erro?.message ?? ''), 'leitura')
  })

  it('o corpo que ninguém está lendo não conta tempo (o relógio só corre enquanto alguém espera o pedaço seguinte)', async () => {
    const { buscar, sinais } = servidorAosPedacos(1, 1_000, false)
    const resposta = await comTempoLimite(buscar)(ENDERECO)
    await passar(60 * 60_000)
    assert.equal(sinais[0]?.aborted, false)
    assert.equal(resposta.status, 200)
  })

  it('o sinal de quem chama vale também no meio do corpo, e deixa de valer quando o corpo termina', async () => {
    const parado = servidorAosPedacos(1, 1_000, false)
    const meu = new AbortController()
    const fim = acompanhar(comTempoLimite(parado.buscar)(ENDERECO, { signal: meu.signal }).then((r) => r.text()))
    await passar(5_000)
    meu.abort(new DOMException('A tela fechou.', 'AbortError'))
    await andar()
    assert.equal(erroDe(fim())?.message, 'A tela fechou.')
    // o corpo terminou: desistir depois não cancela mais nada
    const inteiro = servidorAosPedacos(1, 1_000, true)
    const outro = new AbortController()
    const fimInteiro = acompanhar(comTempoLimite(inteiro.buscar)(ENDERECO, { signal: outro.signal }).then((r) => r.json()))
    await passar(1_000)
    await passar(1_000)
    await passar(0)
    assert.equal(fimInteiro().como, 'respondeu')
    outro.abort(new DOMException('Tarde demais.', 'AbortError'))
    assert.equal(inteiro.sinais[0]?.aborted, false)
  })
})

describe('a resposta vigiada', () => {
  it('guarda o status, os cabeçalhos (o Content-Range da contagem, o tipo do arquivo) e o endereço', async () => {
    const buscar = (() =>
      Promise.resolve(
        new Response('[1,2]', { status: 206, statusText: 'Partial Content', headers: { 'content-range': '0-1/57', 'content-type': 'application/pdf' } }),
      )) as typeof fetch
    const resposta = await comTempoLimite(buscar)(ENDERECO)
    assert.equal(resposta.status, 206)
    assert.equal(resposta.statusText, 'Partial Content')
    assert.equal(resposta.headers.get('content-range'), '0-1/57')
    assert.equal(resposta.headers.get('content-type'), 'application/pdf')
    assert.equal(resposta.ok, true)
    assert.equal(await resposta.text(), '[1,2]')
  })

  // O e2e do PR #134 (08/12/2026): toda gravação respondida com 204 (o `update` sem `select`, como o arquivar) caía em
  // "Não foi possível concluir agora". O Chromium e o WebKit entregam o 204 com um corpo vazio, e não com o corpo nulo
  // do Node; a Response nova com corpo e status 204 é recusada (TypeError). A resposta abaixo imita a do navegador.
  function respostaSemCorpoDoNavegador(status: number): Response {
    const resposta = new Response(null, { status, headers: { 'content-range': '*/*' } })
    Object.defineProperty(resposta, 'body', { value: new ReadableStream<Uint8Array>({ start: (c) => c.close() }) })
    return resposta
  }

  it('a resposta sem corpo (204, 205 e 304) passa como veio, mesmo com o corpo vazio que o navegador entrega, e larga o sinal de quem chama', async () => {
    for (const status of [204, 205, 304]) {
      const sinais: AbortSignal[] = []
      const buscar = ((_e: RequestInfo | URL, init?: RequestInit) => {
        if (init?.signal) sinais.push(init.signal)
        return Promise.resolve(respostaSemCorpoDoNavegador(status))
      }) as typeof fetch
      const meu = new AbortController()
      const resposta = await comTempoLimite(buscar)(ENDERECO, { method: 'PATCH', signal: meu.signal })
      assert.equal(resposta.status, status)
      assert.equal(resposta.headers.get('content-range'), '*/*')
      meu.abort(new DOMException('Tarde demais.', 'AbortError'))
      assert.equal(sinais[0]?.aborted, false, `${status}: o sinal de quem chama foi largado`)
    }
  })

  it('a gravação respondida com 204 pelo PostgREST (o arquivar: update sem select) chega sem erro', async () => {
    const buscar = (() => Promise.resolve(respostaSemCorpoDoNavegador(204))) as typeof fetch
    const banco = new PostgrestClient('https://exemplo.invalido/rest/v1', { fetch: comTempoLimite(buscar) })
    const { error, status } = await banco.from('igrejas').update({ arquivado_em: '2026-12-08T12:00:00Z' }).eq('id', 'id-ficticio')
    assert.equal(error, null)
    assert.equal(status, 204)
  })

  it('o corpo deixado de lado (cancel) cancela o corpo de verdade e larga o sinal de quem chama', async () => {
    let cancelado: unknown = 'não'
    const sinais: AbortSignal[] = []
    const buscar = ((_e: RequestInfo | URL, init?: RequestInit) => {
      if (init?.signal) sinais.push(init.signal)
      const corpo = new ReadableStream<Uint8Array>({ cancel: (motivo) => void (cancelado = motivo) })
      return Promise.resolve(new Response(corpo))
    }) as typeof fetch
    const meu = new AbortController()
    const resposta = await comTempoLimite(buscar)(ENDERECO, { signal: meu.signal })
    await resposta.body?.cancel('a tela não quis')
    assert.equal(cancelado, 'a tela não quis')
    meu.abort(new DOMException('Tarde demais.', 'AbortError'))
    assert.equal(sinais[0]?.aborted, false)
  })
})

describe('a mensagem na tela', () => {
  const doPostgrest = (erro: DOMException) => ({ code: '', message: `${erro.name}: ${erro.message}` })

  it('a gravação que estourou o tempo avisa que pode ter sido gravado, para a pessoa conferir antes de mandar de novo', async () => {
    const { buscar } = servidorTravado()
    const fim = acompanhar(comTempoLimite(buscar)(ENDERECO, { method: 'POST', body: '{}' }))
    await passar(30_000)
    const erro = erroDe(fim())
    assert.ok(erro)
    assert.equal(mensagemDeErro(doPostgrest(erro)), GRAVACAO_SEM_RESPOSTA)
    assert.match(GRAVACAO_SEM_RESPOSTA, /Pode ter sido gravado: confira na lista antes de mandar de novo\./)
  })

  it('a função do banco que só lê (a lista das leituras) é leitura: desiste em 20 s e pede para tentar de novo', async () => {
    // o "ver se já há parecidos" do Novo ministro: nada foi mandado, e não pode dizer "pode ter sido gravado" (R-1)
    const { buscar } = servidorTravado()
    const pedido = comTempoLimite(buscar)('https://exemplo.invalido/rest/v1/rpc/parecidos_no_cadastro', { method: 'POST', body: '{"p_nome":"Fictício"}' })
    const fim = acompanhar(pedido)
    await passar(19_999)
    assert.equal(fim().como, 'esperando')
    await passar(1)
    const erro = erroDe(fim())
    assert.ok(erro)
    assert.equal(tempoEsgotadoEm(erro.message), 'leitura')
    assert.equal(mensagemDeErro(doPostgrest(erro)), NAO_FOI_POSSIVEL)
    // a que grava continua gravação, e o nome parecido não engana (só o nome inteiro conta)
    for (const funcao of ['lancar', 'pegar_pedido', 'parecidos_no_cadastro_x']) {
      const outro = servidorTravado()
      const fimDoOutro = acompanhar(comTempoLimite(outro.buscar)(`https://exemplo.invalido/rest/v1/rpc/${funcao}`, { method: 'POST', body: '{}' }))
      await passar(30_000)
      assert.equal(tempoEsgotadoEm(erroDe(fimDoOutro())?.message ?? ''), 'gravacao', funcao)
    }
  })

  it('a leitura que estourou o tempo pede para tentar de novo', async () => {
    const { buscar } = servidorTravado()
    const fim = acompanhar(comTempoLimite(buscar)(ENDERECO))
    await passar(20_000)
    const erro = erroDe(fim())
    assert.ok(erro)
    assert.equal(mensagemDeErro(doPostgrest(erro)), NAO_FOI_POSSIVEL)
  })

  it('o pedido cancelado sem a marca (o Safari antigo não leva o motivo) fica com o aviso da gravação, que é o seguro', () => {
    assert.equal(mensagemDeErro({ code: '', message: 'AbortError: Fetch is aborted' }), GRAVACAO_SEM_RESPOSTA)
    // as outras mensagens continuam como eram
    assert.equal(mensagemDeErro({ code: '', message: 'TypeError: Failed to fetch' }), SEM_CONEXAO)
    assert.equal(mensagemDeErro({ code: 'P0001', message: 'Escolha a conta.' }), 'Escolha a conta.')
    assert.equal(mensagemDeErro({ code: '', message: 'qualquer outra' }), NAO_FOI_POSSIVEL)
  })

  it('a tela que carrega (a carga é sempre leitura) não mostra o aviso da gravação: a função que só lê também vai por POST', () => {
    assert.deepEqual(proximaCarga({ situacao: 'carregando' }, { dados: null, erro: GRAVACAO_SEM_RESPOSTA }), {
      situacao: 'erro',
      erro: NAO_FOI_POSSIVEL,
    })
    const aberta = { situacao: 'ok', dados: { nome: 'Pb. Natan Fictício' } } as const
    assert.deepEqual(proximaCarga(aberta, { dados: null, erro: GRAVACAO_SEM_RESPOSTA }, { manterNaFalhaDaRecarga: true }), {
      ...aberta,
      erroDaRecarga: NAO_FOI_POSSIVEL,
    })
  })
})

describe('com as bibliotecas do Supabase (as mesmas do aplicativo)', () => {
  it('a lista (PostgREST) desiste em 20 s, não se repete sozinha, e chega à tela como erro comum', async () => {
    const { buscar, pedidos } = servidorTravado()
    const banco = new PostgrestClient('https://exemplo.invalido/rest/v1', { fetch: comTempoLimite(buscar) })
    const fim = acompanhar(Promise.resolve(banco.from('igrejas').select('id')))
    await passar(20_000)
    const depois = fim()
    assert.equal(depois.como, 'respondeu')
    const resposta = depois.como === 'respondeu' ? (depois.valor as { error: { message: string; code: string } | null }) : null
    assert.equal(tempoEsgotadoEm(resposta?.error?.message ?? ''), 'leitura')
    assert.equal(mensagemDeErro(resposta?.error ?? null), NAO_FOI_POSSIVEL)
    // a biblioteca não repete o pedido que estourou o tempo: o total fica nos 20 s
    await passar(60_000)
    assert.equal(pedidos.length, 1)
  })

  it('a função do banco (rpc) que estoura o tempo chega à tela com o aviso da gravação', async () => {
    const { buscar } = servidorTravado()
    const banco = new PostgrestClient('https://exemplo.invalido/rest/v1', { fetch: comTempoLimite(buscar) })
    const fim = acompanhar(Promise.resolve(banco.rpc('lancar', { p_valor: 10 })))
    await passar(30_000)
    const depois = fim()
    const resposta = depois.como === 'respondeu' ? (depois.valor as { error: { message: string; code: string } | null }) : null
    assert.equal(mensagemDeErro(resposta?.error ?? null), GRAVACAO_SEM_RESPOSTA)
  })

  it('a lista cujo corpo para no meio desiste 20 s depois do último pedaço', async () => {
    const { buscar } = servidorAosPedacos(1, 1_000, false)
    const banco = new PostgrestClient('https://exemplo.invalido/rest/v1', { fetch: comTempoLimite(buscar) })
    const fim = acompanhar(Promise.resolve(banco.from('igrejas').select('id')))
    await passar(1_000)
    await passar(19_999)
    assert.equal(fim().como, 'esperando')
    await passar(1)
    const depois = fim()
    const resposta = depois.como === 'respondeu' ? (depois.valor as { error: { message: string } | null }) : null
    assert.equal(tempoEsgotadoEm(resposta?.error?.message ?? ''), 'leitura')
  })

  it('o limite vale por tentativa: o 503 de um instante ainda se repete sozinho, e a nova tentativa tem os seus 20 s', async () => {
    const pedidos: string[] = []
    const travado = servidorTravado()
    const buscar = ((endereco: RequestInfo | URL, init?: RequestInit) => {
      pedidos.push(String(endereco))
      if (pedidos.length === 1) return Promise.resolve(new Response('{}', { status: 503 }))
      return travado.buscar(endereco, init)
    }) as typeof fetch
    const banco = new PostgrestClient('https://exemplo.invalido/rest/v1', { fetch: comTempoLimite(buscar) })
    const fim = acompanhar(Promise.resolve(banco.from('igrejas').select('id')))
    await passar(1_000) // a espera da biblioteca antes de repetir (1 s)
    assert.equal(pedidos.length, 2)
    await passar(19_999)
    assert.equal(fim().como, 'esperando')
    await passar(1)
    assert.equal(fim().como, 'respondeu')
    assert.equal(pedidos.length, 2)
  })

  it('a entrada (Auth) desiste em 30 s e devolve o erro, que a tela de entrar mostra (em vez de girar para sempre)', async () => {
    const { buscar, pedidos } = servidorTravado()
    const entrada = new AuthClient({ url: 'https://exemplo.invalido/auth/v1', fetch: comTempoLimite(buscar), persistSession: false, autoRefreshToken: false })
    const fim = acompanhar(entrada.signInWithPassword({ email: 'secretaria@exemplo.invalido', password: 'senha-ficticia' }))
    await passar(29_999)
    assert.equal(fim().como, 'esperando')
    await passar(1)
    const depois = fim()
    assert.equal(depois.como, 'respondeu')
    // o erro "de rede", que se pode tentar de novo: o src/dados/autenticacao.ts mostra "Não foi possível entrar agora.
    // Verifique a internet e tente de novo."
    const erro = depois.como === 'respondeu' ? (depois.valor as { error: { name: string } | null }).error : null
    assert.equal(erro?.name, 'AuthRetryableFetchError')
    assert.deepEqual(pedidos, [{ metodo: 'POST' }])
  })

  it('o envio pelo Storage (o arquivo vai num FormData): o limite conta o tamanho do arquivo', async () => {
    const { buscar } = servidorTravado()
    const arquivos = new StorageClient('https://exemplo.invalido/storage/v1', {}, comTempoLimite(buscar))
    const documento = new Blob([new Uint8Array(2 * MEGA)], { type: 'application/pdf' })
    const fim = acompanhar(Promise.resolve(arquivos.from('igrejas').upload('igreja-ficticia/estatuto.pdf', documento)))
    await passar(61_999)
    assert.equal(fim().como, 'esperando')
    await passar(1)
    const depois = fim()
    assert.equal(depois.como, 'respondeu')
    assert.notEqual(depois.como === 'respondeu' && (depois.valor as { error: unknown }).error, null)
  })

  it('o download pelo Storage que continua descendo chega inteiro', async () => {
    const { buscar } = servidorAosPedacos(4, 15_000, true)
    const arquivos = new StorageClient('https://exemplo.invalido/storage/v1', {}, comTempoLimite(buscar))
    const fim = acompanhar(Promise.resolve(arquivos.from('correcoes').download('pessoa-ficticia/prova.pdf')))
    for (let s = 0; s < 5; s++) await passar(15_000)
    const depois = fim()
    const baixado = depois.como === 'respondeu' ? (depois.valor as { data: Blob | null; error: unknown }) : null
    assert.equal(baixado?.error, null)
    assert.equal(await baixado?.data?.text(), '[0,0,0,0]')
  })
})

describe('um cliente só', () => {
  it('o createClient aparece uma vez em todo o src/ (outro cliente escaparia do tempo limite)', () => {
    const raiz = new URL('../../src/', import.meta.url)
    let vezes = 0
    for (const arquivo of readdirSync(raiz, { recursive: true, encoding: 'utf8' })) {
      if (!/\.(ts|tsx)$/.test(arquivo)) continue
      vezes += readFileSync(new URL(arquivo.replaceAll('\\', '/'), raiz), 'utf8').match(/createClient\(/g)?.length ?? 0
    }
    assert.equal(vezes, 1)
  })
})
