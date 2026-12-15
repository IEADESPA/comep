// Sair do sistema também desliga os avisos DESTE aparelho (issue #101): quem sai no computador da sede ou num celular
// emprestado não recebe mais ali os próprios avisos; os outros aparelhos da pessoa continuam. Sair nunca fica preso:
// sem internet, sem resposta do banco ou com o navegador dando erro, a pessoa sai do mesmo jeito. O teste roda o
// ProvedorSessao e o cliente do Supabase de verdade, com um servidor, um relógio e um navegador de mentira.
// Rodar: npm test

import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, describe, it, mock } from 'node:test'
import type { ValorSessao } from '../../src/estado/contexto.ts'
import type { conferirInscricao } from '../../src/estado/avisosNoAparelho.ts'
import type { entrarComEmail } from '../../src/dados/autenticacao.ts'
import { montar } from './apoio/montar.ts'
import type { montarGancho } from './apoio/reactDeMentira.ts'

type Modulo = {
  ProvedorSessao: (props: { children: null }) => { props: { value: ValorSessao } }
  conferirInscricao: typeof conferirInscricao
  entrarComEmail: typeof entrarComEmail
  montarGancho: typeof montarGancho
}
type Pedido = { caminho: string; corpo: Record<string, unknown>; token: string | null }
type Resposta = { status: number; corpo: unknown } | 'sem internet' | 'sem resposta'

const DIA = 86_400
const CANCELAR = '/rest/v1/rpc/cancelar_inscricao_push'
const REGISTRAR = '/rest/v1/rpc/registrar_inscricao_push'
const SAIR = '/auth/v1/logout'
const RENOVAR = '/auth/v1/token?refresh_token'
const ENDERECO = 'https://aparelho.invalid/este'

const base64 = (valor: unknown) => Buffer.from(JSON.stringify(valor)).toString('base64url')

/** A sessão que o servidor de mentira dá: o token vale por `validade` segundos, e a pessoa digitou a senha há `dias`. */
function sessao(validade: number, dias = 0) {
  const agora = Math.floor(Date.now() / 1000)
  const exp = agora + validade
  return {
    access_token: `${base64({ alg: 'HS256', typ: 'JWT' })}.${base64({ sub: 'u-ficticio', exp, amr: [{ method: 'password', timestamp: agora - dias * DIA }] })}.assinatura`,
    refresh_token: 'renova-ficticio',
    token_type: 'bearer',
    expires_in: validade,
    expires_at: exp,
    user: { id: 'u-ficticio', email: 'ministro@exemplo.invalido', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-12-01T12:00:00Z' },
  }
}

describe('sair do sistema desliga os avisos deste aparelho (#101)', () => {
  const globais = globalThis as unknown as Record<string, unknown>
  const fetchDeVerdade = globalThis.fetch
  const navegadorDeVerdade = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  let m: Modulo
  let tela: { readonly atual: { props: { value: ValorSessao } }; desmontar: () => void } | null = null
  let pedidos: Pedido[] = []
  let respostas: Record<string, Resposta> = {}
  /** O navegador: a inscrição deste aparelho (null = não recebe), a permissão e o que cada passo faz. */
  let inscrito: string | null = null
  let permissao = 'granted'
  let olhadas = 0
  let cancelarNoNavegador: () => Promise<boolean>

  const inscricao = (endpoint: string) => ({
    endpoint,
    toJSON: () => ({ endpoint, keys: { p256dh: 'chave-ficticia', auth: 'segredo-ficticio' } }),
    unsubscribe: () => cancelarNoNavegador(),
  })
  const registro = {
    pushManager: {
      getSubscription: async () => (inscrito ? inscricao(inscrito) : null),
      subscribe: async () => inscricao((inscrito = `${ENDERECO}-de-novo`)),
    },
  }

  before(() => {
    const notificacao = { get permission() { return permissao } }
    globais.Notification = notificacao
    globais.window = { Notification: notificacao, PushManager: class {} }
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/140.0',
        serviceWorker: {
          getRegistration: async () => {
            olhadas++
            return registro
          },
        },
      },
    })
    globalThis.fetch = ((endereco: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(endereco))
      const tipo = url.searchParams.get('grant_type')
      const caminho = tipo ? `${url.pathname}?${tipo}` : url.pathname
      pedidos.push({
        caminho,
        corpo: typeof init?.body === 'string' ? JSON.parse(init.body) : {},
        token: new Headers(init?.headers).get('authorization'),
      })
      const resposta = respostas[caminho] ?? { status: 404, corpo: { code: 'PGRST000', message: 'não previsto no teste' } }
      if (resposta === 'sem internet') return Promise.reject(new TypeError('Failed to fetch'))
      if (resposta === 'sem resposta') {
        return new Promise<Response>((_r, desistir) => init?.signal?.addEventListener('abort', () => desistir(init.signal?.reason)))
      }
      const semCorpo = resposta.status === 204
      return Promise.resolve(
        new Response(semCorpo ? null : JSON.stringify(resposta.corpo), { status: resposta.status, headers: { 'content-type': 'application/json' } }),
      )
    }) as typeof fetch
  })
  after(() => {
    globalThis.fetch = fetchDeVerdade
    delete globais.Notification
    delete globais.window
    if (navegadorDeVerdade) Object.defineProperty(globalThis, 'navigator', navegadorDeVerdade)
  })

  beforeEach(async () => {
    pedidos = []
    inscrito = ENDERECO
    permissao = 'granted'
    cancelarNoNavegador = async () => {
      inscrito = null
      return true
    }
    respostas = {
      '/auth/v1/token?password': { status: 200, corpo: sessao(3600) },
      '/rest/v1/pessoas': { status: 200, corpo: [] },
      [CANCELAR]: { status: 204, corpo: null },
      [REGISTRAR]: { status: 200, corpo: 'i-ficticia' },
      [SAIR]: { status: 204, corpo: null },
    }
    // cada teste com o seu cliente (a sessão fica na memória dele)
    m = await montar<Modulo>(
      'sair-avisos',
      `export { ProvedorSessao } from './src/estado/ProvedorSessao'
       export { conferirInscricao } from './src/estado/avisosNoAparelho'
       export { entrarComEmail } from './src/dados/autenticacao'
       export { montarGancho } from 'react'`,
      {
        VITE_SUPABASE_URL: 'https://exemplo.invalido',
        VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia',
        VITE_VAPID_PUBLICA: 'QUJD',
      },
      { react: 'testes/unidade/apoio/reactDeMentira.ts' },
    )
  })
  afterEach(() => {
    tela?.desmontar()
    tela = null
    mock.timers.reset()
  })

  const andar = async () => {
    for (let i = 0; i < 20; i++) await new Promise<void>((pronto) => setImmediate(pronto))
  }
  const situacao = () => tela?.atual.props.value.estado.situacao
  const nomes = () => pedidos.map((p) => p.caminho)
  /** Anda com o relógio de mentira, de 100 em 100 ms. */
  async function passar(ms: number) {
    for (let i = 0; i < ms; i += 100) {
      mock.timers.tick(100)
      await andar()
    }
  }

  async function entrar(corpo = sessao(3600)) {
    respostas['/auth/v1/token?password'] = { status: 200, corpo }
    tela = m.montarGancho(m.ProvedorSessao, { children: null })
    await andar()
    assert.equal((await m.entrarComEmail('ministro@exemplo.invalido', 'senha-ficticia')).erro, null)
    await andar()
  }
  async function entrarESair() {
    await entrar()
    assert.equal(situacao(), 'logado')
    pedidos = []
    olhadas = 0
    await tela?.atual.props.value.sair()
    await andar()
  }

  it('o "Sair": o banco tira este aparelho da lista, com o login da pessoa, antes de a sessão terminar, e o navegador cancela a inscrição', async () => {
    await entrarESair()
    assert.equal(situacao(), 'deslogado')
    assert.equal(inscrito, null)
    assert.deepEqual(nomes(), [CANCELAR, SAIR])
    // só este aparelho (pelo endereço dele): os outros da pessoa continuam
    assert.deepEqual(pedidos[0].corpo, { p_endpoint: ENDERECO, p_id: null })
    assert.equal(pedidos[0].token, pedidos[1].token)
    assert.match(pedidos[0].token ?? '', /^Bearer .+\.assinatura$/)
  })

  it('sem internet: a pessoa sai do mesmo jeito, e o navegador cancela a inscrição', async () => {
    await entrar()
    respostas[CANCELAR] = respostas[SAIR] = 'sem internet'
    await tela?.atual.props.value.sair()
    await andar()
    assert.equal(situacao(), 'deslogado')
    assert.equal(inscrito, null)
  })

  it('o banco que não responde: a inscrição já sai do navegador, e a pessoa espera no máximo 3 segundos', async () => {
    await entrar()
    respostas[CANCELAR] = 'sem resposta'
    mock.timers.enable({ apis: ['setTimeout'] })
    void tela?.atual.props.value.sair()
    await andar()
    assert.equal(inscrito, null)
    await passar(3000)
    assert.equal(situacao(), 'deslogado')
  })

  it('o navegador que recusa ou não responde: a pessoa sai do mesmo jeito', async () => {
    await entrar()
    cancelarNoNavegador = () => Promise.reject(new Error('o navegador recusou'))
    await tela?.atual.props.value.sair()
    await andar()
    assert.equal(situacao(), 'deslogado')
    tela?.desmontar()

    await entrar()
    cancelarNoNavegador = () => new Promise(() => {})
    mock.timers.enable({ apis: ['setTimeout'] })
    void tela?.atual.props.value.sair()
    await passar(3000)
    assert.equal(situacao(), 'deslogado')
  })

  it('quem nunca ligou os avisos neste aparelho sai na hora, sem pedido a mais ao banco', async () => {
    permissao = 'default'
    inscrito = null
    await entrarESair()
    assert.equal(situacao(), 'deslogado')
    assert.deepEqual(nomes(), [SAIR])
    assert.equal(olhadas, 0)
  })

  it('os 30 dias neste aparelho acabaram: sai sozinho e desliga os avisos, como no "Sair"', async () => {
    await entrar(sessao(3600, 31))
    await andar()
    assert.equal(situacao(), 'deslogado')
    assert.equal(inscrito, null)
    assert.ok(nomes().indexOf(CANCELAR) >= 0 && nomes().indexOf(CANCELAR) < nomes().indexOf(SAIR), nomes().join(' → '))
  })

  it('a sessão encerrada em outro lugar (o login não se renova mais): o navegador cancela a inscrição, sem chamar o banco', async () => {
    respostas[RENOVAR] = { status: 400, corpo: { code: 'refresh_token_not_found', error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' } }
    await entrar(sessao(-10))
    await andar()
    assert.equal(situacao(), 'deslogado')
    assert.equal(inscrito, null)
    assert.ok(!nomes().includes(CANCELAR))
  })

  it('abrir sem internet com o login por renovar não é sair: os avisos continuam', async () => {
    respostas[RENOVAR] = 'sem internet'
    mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() })
    await entrar(sessao(-10))
    await passar(40_000)
    assert.ok(nomes().includes(RENOVAR))
    assert.equal(inscrito, ENDERECO)
  })

  it('ao entrar de novo, quem tinha os avisos ligados volta a receber neste aparelho ao abrir o Início', async () => {
    await entrarESair()
    assert.equal((await m.entrarComEmail('ministro@exemplo.invalido', 'senha-ficticia')).erro, null)
    await andar()
    pedidos = []
    // o que o Início faz para quem ativou (AtivarAvisos)
    await m.conferirInscricao(true)
    assert.equal(situacao(), 'logado')
    assert.equal(pedidos.find((p) => p.caminho === REGISTRAR)?.corpo.p_endpoint, `${ENDERECO}-de-novo`)
  })
})
