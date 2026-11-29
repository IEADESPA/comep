// O tempo limite dos pedidos ao servidor (src/utilitarios/tempoLimite.ts): quando o banco trava, o pedido desiste e a
// tela sai do "Carregando…" com o erro e o "Tentar de novo", em vez de esperar para sempre. Um ponto só: o `fetch` do
// cliente do Supabase (src/dados/cliente.ts), por onde passam as leituras, as gravações, os arquivos e a entrada.
// O servidor de mentira nunca responde: o pedido só termina quando o sinal desiste, como no navegador. O relógio também
// é de mentira (mock.timers): o teste passa 20 s em um instante. Rodar: npm test

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, it, mock } from 'node:test'
import { AuthClient } from '@supabase/auth-js'
import { PostgrestClient } from '@supabase/postgrest-js'
import { StorageClient } from '@supabase/storage-js'
import { comTempoLimite, limiteDoPedido } from '../../src/utilitarios/tempoLimite.ts'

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
  it('a leitura (GET e HEAD; sem método, é GET): 20 s', () => {
    assert.equal(limiteDoPedido('GET', undefined), 20_000)
    assert.equal(limiteDoPedido('HEAD', undefined), 20_000)
    assert.equal(limiteDoPedido(undefined, undefined), 20_000)
  })

  it('a gravação (POST, PATCH, DELETE), e as funções do banco (rpc), que também vão por POST: 30 s', () => {
    assert.equal(limiteDoPedido('POST', '{"p_igreja_id":"0"}'), 30_000)
    assert.equal(limiteDoPedido('PATCH', '{"nome":"Igreja Fictícia"}'), 30_000)
    assert.equal(limiteDoPedido('DELETE', undefined), 30_000)
    assert.equal(limiteDoPedido('post', undefined), 30_000)
  })

  it('o envio de arquivo: 30 s e mais 8 s por MB (o celular com sinal fraco); os 25 MB das igrejas, 230 s', () => {
    assert.equal(limiteDoPedido('POST', new Blob([new Uint8Array(25 * MEGA)])), 230_000)
    // o Storage manda o arquivo dentro de um FormData
    const formulario = new FormData()
    formulario.append('cacheControl', '3600')
    formulario.append('', new Blob([new Uint8Array(MEGA)]), 'ata.pdf')
    assert.equal(limiteDoPedido('POST', formulario), 38_000)
    assert.equal(limiteDoPedido('PUT', new ArrayBuffer(5 * MEGA)), 70_000)
    assert.equal(limiteDoPedido('PUT', new Uint8Array(10 * MEGA)), 110_000)
  })
})

describe('o servidor que não responde', () => {
  it('a leitura desiste em 20 s, e não antes, com o erro de pedido cancelado (AbortError)', async () => {
    const { buscar } = servidorTravado()
    const fim = acompanhar(comTempoLimite(buscar)(ENDERECO))
    await passar(19_999)
    assert.equal(fim().como, 'esperando')
    await passar(1)
    const depois = fim()
    assert.equal(depois.como, 'desistiu')
    const erro = depois.como === 'desistiu' ? (depois.erro as DOMException) : null
    assert.equal(erro?.name, 'AbortError')
    assert.equal(erro?.message, 'O servidor não respondeu em 20 s.')
  })

  it('a gravação desiste em 30 s', async () => {
    const { buscar } = servidorTravado()
    const fim = acompanhar(comTempoLimite(buscar)(ENDERECO, { method: 'POST', body: '{"nome":"Igreja Fictícia"}' }))
    await passar(29_999)
    assert.equal(fim().como, 'esperando')
    await passar(1)
    assert.equal(fim().como, 'desistiu')
  })

  it('o envio de 25 MB não é cortado em 30 s: desiste só em 230 s', async () => {
    const { buscar } = servidorTravado()
    const arquivo = new Blob([new Uint8Array(25 * MEGA)], { type: 'application/pdf' })
    const fim = acompanhar(comTempoLimite(buscar)(ENDERECO, { method: 'POST', body: arquivo }))
    await passar(229_999)
    assert.equal(fim().como, 'esperando')
    await passar(1)
    assert.equal(fim().como, 'desistiu')
  })

  it('a resposta que chega a tempo desliga o relógio: o arquivo grande que ainda está descendo não é cortado', async () => {
    let sinal: AbortSignal | undefined
    const buscar = ((_endereco: RequestInfo | URL, init?: RequestInit) => {
      sinal = init?.signal ?? undefined
      return new Promise<Response>((responder) => setTimeout(() => responder(new Response('{}')), 5_000))
    }) as typeof fetch
    const fim = acompanhar(comTempoLimite(buscar)(ENDERECO))
    await passar(5_000)
    assert.equal(fim().como, 'respondeu')
    await passar(60 * 60_000)
    assert.equal(sinal?.aborted, false)
  })

  it('quem chama ainda pode desistir antes (o sinal dele vale, com o motivo dele)', async () => {
    const { buscar } = servidorTravado()
    const meu = new AbortController()
    const fim = acompanhar(comTempoLimite(buscar)(ENDERECO, { signal: meu.signal }))
    await passar(1_000)
    meu.abort(new DOMException('A tela fechou.', 'AbortError'))
    await andar()
    const depois = fim()
    assert.equal(depois.como, 'desistiu')
    assert.equal(depois.como === 'desistiu' && (depois.erro as DOMException).message, 'A tela fechou.')
    // o sinal que já chega cancelado: o pedido nem sai
    const ja = new AbortController()
    ja.abort(new DOMException('Cancelado antes.', 'AbortError'))
    const outro = servidorTravado()
    const fimDoOutro = acompanhar(comTempoLimite(outro.buscar)(ENDERECO, { signal: ja.signal }))
    await andar()
    assert.equal(fimDoOutro().como, 'desistiu')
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
    assert.equal(resposta?.error?.message, 'AbortError: O servidor não respondeu em 20 s.')
    // sem código e sem "fetch"/"network": o mensagemDeErro (src/dados/cliente.ts) mostra "Não foi possível concluir
    // agora. Tente de novo em instantes.", e a tela põe o "Tentar de novo"
    assert.equal(resposta?.error?.code, '')
    assert.doesNotMatch(resposta?.error?.message ?? '', /fetch|network/i)
    // a biblioteca não repete o pedido que estourou o tempo: o total fica nos 20 s
    await passar(60_000)
    assert.equal(pedidos.length, 1)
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
    await passar(45_999)
    assert.equal(fim().como, 'esperando')
    await passar(1)
    const depois = fim()
    assert.equal(depois.como, 'respondeu')
    assert.notEqual(depois.como === 'respondeu' && (depois.valor as { error: unknown }).error, null)
  })
})

describe('o cliente do aplicativo', () => {
  it('o cliente do Supabase usa o fetch com o tempo limite (o ponto único: leitura, gravação, arquivo e entrada)', () => {
    const fonte = readFileSync(new URL('../../src/dados/cliente.ts', import.meta.url), 'utf8')
    assert.match(fonte, /global:\s*\{\s*fetch:\s*comTempoLimite\(/)
    // um cliente só: outro createClient escaparia do tempo limite
    assert.equal(fonte.match(/createClient\(/g)?.length, 1)
  })
})

describe('o cadastro que não chega (o tempo estourou ao buscar a conta)', () => {
  const ler = (caminho: string) => readFileSync(new URL(`../../src/${caminho}`, import.meta.url), 'utf8')
  /** O corpo da função exportada `nome`, até a próxima função exportada. */
  function funcao(fonte: string, nome: string): string {
    const inicio = fonte.indexOf(`export function ${nome}(`)
    assert.notEqual(inicio, -1, `não achei ${nome}`)
    const fim = fonte.indexOf('export function ', inicio + 1)
    return fonte.slice(inicio, fim === -1 ? undefined : fim)
  }

  it('as telas dos módulos mostram o erro com o "Tentar de novo", e não o "Sem acesso" (o perfil não mudou)', () => {
    const rotas = ler('componentes/Rotas.tsx')
    for (const nome of ['ExigePerfil', 'ExigeFuncao']) {
      const corpo = funcao(rotas, nome)
      const erro = corpo.search(/tipo === 'erro'\) return <ErroDaConta mensagem=\{[^}]+\} tentarDeNovo=\{recarregarConta\} \/>/)
      assert.notEqual(erro, -1, `${nome}: falta o erro da conta`)
      assert.ok(erro < corpo.indexOf('<SemAcesso'), `${nome}: o erro vem antes do "Sem acesso"`)
    }
  })

  it('o mesmo aviso do Início ("Algo deu errado", a mensagem e o "Tentar de novo"), num componente só', () => {
    assert.match(funcao(ler('telas/inicio/Inicio.tsx'), 'Inicio'), /<ErroDaConta mensagem=\{resultado\.mensagem\} tentarDeNovo=\{recarregarConta\} \/>/)
    const aviso = funcao(ler('componentes/Basicos.tsx'), 'ErroDaConta')
    assert.match(aviso, /<Aviso titulo="Algo deu errado">/)
    assert.match(aviso, /onClick=\{tentarDeNovo\}>\s*Tentar de novo\s*</)
  })
})
