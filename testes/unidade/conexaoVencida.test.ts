// O prazo de 30 dias conectado, quando o servidor já encerrou a sessão (issue #206): a renovação do login é recusada, e a
// pessoa vai para "Entrar" com a mensagem de sempre, também quando abre o sistema direto nessa tela. O teste roda o
// ProvedorSessao, a tela e o cliente do Supabase de verdade, com um servidor e um navegador de mentira. Rodar: npm test

import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, describe, it, mock } from 'node:test'
import type { ValorSessao } from '../../src/estado/contexto.ts'
import type { cliente } from '../../src/dados/cliente.ts'
import { montar } from './apoio/montar.ts'
import type { montarGancho, montarTela } from './apoio/reactDeMentira.ts'

type Modulo = {
  ProvedorSessao: (props: { children: null }) => { props: { value: ValorSessao } }
  Entrar: () => unknown
  ContextoSessao: { valor: unknown }
  cliente: typeof cliente
  montarGancho: typeof montarGancho
  montarTela: typeof montarTela
}

const DIA = 86_400
const MENSAGEM = 'a conexão neste aparelho vale 30 dias'
/** Onde o cliente do Supabase guarda a sessão no aparelho. */
const GUARDADA = 'sb-exemplo-auth-token'
const base64 = (valor: unknown) => Buffer.from(JSON.stringify(valor)).toString('base64url')

/** Uma sessão de quem digitou a senha há `dias`, com o token renovado agora (`iat`) e valendo por mais `validade` segundos. */
function sessao(dias: number, validade: number) {
  const agora = Math.floor(Date.now() / 1000)
  const exp = agora + validade
  return {
    access_token: `${base64({ alg: 'HS256', typ: 'JWT' })}.${base64({ sub: 'u-ficticia', iat: agora, exp, amr: [{ method: 'password', timestamp: agora - dias * DIA }] })}.assinatura`,
    refresh_token: 'renova-ficticio',
    token_type: 'bearer',
    expires_in: validade,
    expires_at: exp,
    user: { id: 'u-ficticia', email: 'ministro@exemplo.invalido', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-11-01T12:00:00Z' },
  }
}

describe('a sessão que o servidor encerrou por passar dos 30 dias (#206)', () => {
  const nomes = ['window', 'document', 'localStorage', 'sessionStorage', 'fetch', 'BroadcastChannel'] as const
  const deVerdade = nomes.map((n) => [n, Object.getOwnPropertyDescriptor(globalThis, n)] as const)
  const por = (nome: string, value: unknown) => Object.defineProperty(globalThis, nome, { configurable: true, writable: true, value })
  const armazem = () => {
    const g = new Map<string, string>()
    return { getItem: (c: string) => g.get(c) ?? null, setItem: (c: string, v: string) => void g.set(c, v), removeItem: (c: string) => void g.delete(c) }
  }
  /** A resposta da Auth quando a sessão não existe mais. */
  const recusada = async () =>
    new Response(JSON.stringify({ code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token: Refresh Token Not Found' }), {
      status: 400,
      headers: { 'content-type': 'application/json' },
    })
  let renovar: () => Promise<Response>
  let m: Modulo | null = null
  const telas: { desmontar: () => void }[] = []

  before(() => {
    por('BroadcastChannel', undefined) // aberto, não deixa o teste terminar
    por('window', { addEventListener() {}, removeEventListener() {}, location: { href: 'https://exemplo.invalido/entrar' } })
    por('document', { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible' })
    por('fetch', (endereco: RequestInfo | URL) => {
      const url = String(endereco)
      if (url.includes('grant_type=refresh_token')) return renovar()
      if (url.includes('/logout')) return Promise.resolve(new Response(null, { status: 204 }))
      return Promise.resolve(new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } }))
    })
  })
  beforeEach(() => {
    por('localStorage', armazem())
    por('sessionStorage', armazem())
    renovar = recusada
  })
  afterEach(async () => {
    for (const t of telas.splice(0)) t.desmontar()
    await m?.cliente().auth.stopAutoRefresh()
    mock.timers.reset()
    m = null
  })
  after(() => {
    for (const [nome, d] of deVerdade) {
      if (d) Object.defineProperty(globalThis, nome, d)
      else Reflect.deleteProperty(globalThis, nome)
    }
  })

  const andar = async () => {
    for (let i = 0; i < 40; i++) await new Promise<void>((pronto) => setImmediate(pronto))
  }

  /** Abre o aplicativo, com o que ficou guardado no aparelho, e devolve a situação de quem abriu. */
  async function abrir() {
    m = await montar<Modulo>(
      'conexao-vencida',
      `export { ProvedorSessao } from './src/estado/ProvedorSessao'
       export { ContextoSessao } from './src/estado/contexto'
       export { Entrar } from './src/telas/Entrar'
       export { cliente } from './src/dados/cliente'
       export { montarGancho, montarTela } from 'react'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' },
      {
        react: 'testes/unidade/apoio/reactDeMentira.ts',
        'react-router': 'testes/unidade/apoio/rotasDeMentira.ts',
        'src/componentes/AvisoVersaoNova.tsx': 'testes/unidade/apoio/semAvisoDaVersao.ts',
      },
    )
    const provedor = m.montarGancho(m.ProvedorSessao, { children: null })
    telas.push(provedor)
    return () => provedor.atual.props.value.estado.situacao
  }
  /** A tela "Entrar", na situação dada. */
  function telaDeEntrar(situacao: 'carregando' | 'deslogado') {
    const modulo = m as Modulo
    modulo.ContextoSessao.valor = { estado: { situacao } }
    const tela = modulo.montarTela({ type: modulo.Entrar, props: {} })
    telas.push(tela)
    return tela
  }
  const guardar = (s: ReturnType<typeof sessao>) => localStorage.setItem(GUARDADA, JSON.stringify(s))

  it('aberto depois dos 30 dias, com o token vencido: vai para "Entrar" com a mensagem, uma vez só', async () => {
    guardar(sessao(31, -60))
    const situacao = await abrir()
    await andar()
    assert.equal(situacao(), 'deslogado')
    assert.equal(localStorage.getItem(GUARDADA), null)
    assert.ok(telaDeEntrar('deslogado').texto().includes(MENSAGEM))
    assert.ok(!telaDeEntrar('deslogado').texto().includes(MENSAGEM), 'na segunda vez, não aparece mais')
  })

  it('aberto direto em "Entrar", a mensagem aparece quando a sessão termina', async () => {
    guardar(sessao(31, -60))
    let responder = () => {}
    renovar = () => new Promise((pronto) => (responder = () => void recusada().then(pronto)))
    const situacao = await abrir()
    const tela = telaDeEntrar('carregando')
    await andar()
    assert.ok(!tela.texto().includes(MENSAGEM))
    responder()
    await andar()
    assert.equal(situacao(), 'deslogado')
    ;(m as Modulo).ContextoSessao.valor = { estado: { situacao: 'deslogado' } }
    tela.redesenhar()
    await andar()
    assert.ok(tela.texto().includes(MENSAGEM))
  })

  it('a sessão encerrada antes dos 30 dias (por exemplo, em outro aparelho) não mostra a mensagem', async () => {
    guardar(sessao(29.5, -60))
    const situacao = await abrir()
    await andar()
    assert.equal(situacao(), 'deslogado')
    assert.ok(!telaDeEntrar('deslogado').texto().includes(MENSAGEM))
  })

  it('com o servidor ainda aceitando, o aplicativo sai sozinho aos 30 dias da entrada, com a mensagem, mesmo com o token novo', async () => {
    guardar(sessao(31, 3600))
    const situacao = await abrir()
    await andar()
    assert.equal(situacao(), 'deslogado')
    assert.ok(telaDeEntrar('deslogado').texto().includes(MENSAGEM))
  })

  it('sem internet, a sessão continua guardada e a mensagem não aparece; ela vem quando a rede volta', async () => {
    mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: Date.now() })
    guardar(sessao(31, -60))
    renovar = () => Promise.reject(new TypeError('Failed to fetch'))
    const situacao = await abrir()
    /** Anda com o relógio, de segundo em segundo. */
    const passar = async (segundos: number) => {
      for (let i = 0; i < segundos; i++) {
        mock.timers.tick(1000)
        await andar()
      }
    }
    await passar(60) // o cliente desiste de tentar, e o aplicativo abre sem login
    assert.equal(situacao(), 'deslogado')
    assert.ok(localStorage.getItem(GUARDADA))
    telaDeEntrar('deslogado').desmontar() // a que a pessoa fechou antes não fica com a mensagem
    const aberta = telaDeEntrar('deslogado')
    assert.ok(!aberta.texto().includes(MENSAGEM))
    renovar = recusada
    await passar(120)
    assert.equal(localStorage.getItem(GUARDADA), null)
    assert.ok(aberta.texto().includes(MENSAGEM), 'na tela que já estava aberta')
    assert.ok(!telaDeEntrar('deslogado').texto().includes(MENSAGEM), 'uma vez só')
  })
  it('quem entra de novo depois dos 30 dias e sai no mesmo dia não vê a mensagem', async () => {
    for (const viuAMensagem of [true, false]) {
      guardar(sessao(31, -60))
      const situacao = await abrir()
      await andar()
      assert.equal(situacao(), 'deslogado')
      if (viuAMensagem) assert.ok(telaDeEntrar('deslogado').texto().includes(MENSAGEM))
      const { auth } = (m as Modulo).cliente()
      const nova = sessao(0, 3600)
      renovar = async () => new Response(JSON.stringify(nova), { status: 200, headers: { 'content-type': 'application/json' } })
      assert.equal((await auth.refreshSession({ refresh_token: 'nova-ficticia' })).error, null)
      await andar()
      assert.equal(situacao(), 'logado')
      await auth.signOut({ scope: 'local' })
      await andar()
      assert.equal(situacao(), 'deslogado')
      assert.ok(!telaDeEntrar('deslogado').texto().includes(MENSAGEM))
      for (const t of telas.splice(0)) t.desmontar()
      await auth.stopAutoRefresh()
      renovar = recusada
    }
  })
})
