// O prazo de 30 dias conectado, quando o servidor já encerrou a sessão (issue #206): a renovação do login é recusada, e a
// pessoa vai para "Entrar" com a mensagem de sempre, também quando abre o sistema direto nessa tela. O teste roda o
// ProvedorSessao, a tela e o cliente do Supabase de verdade, com um servidor e um navegador de mentira. Rodar: npm test

import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, describe, it } from 'node:test'
import type { ValorSessao } from '../../src/estado/contexto.ts'
import type { cliente } from '../../src/dados/cliente.ts'
import type { sair } from '../../src/dados/autenticacao.ts'
import { montar } from './apoio/montar.ts'
import type { montarGancho } from './apoio/reactDeMentira.ts'

type Elemento = { type: unknown; props: { value?: ValorSessao; children?: unknown } }
type Modulo = {
  ProvedorSessao: (props: { children: null }) => Elemento
  Entrar: () => Elemento
  ContextoSessao: { valor: unknown }
  sair: typeof sair
  cliente: typeof cliente
  montarGancho: typeof montarGancho
}

const DIA = 86_400
const MENSAGEM = 'a conexão neste aparelho vale 30 dias'
const base64 = (valor: unknown) => Buffer.from(JSON.stringify(valor)).toString('base64url')

/** Uma sessão de quem digitou a senha há `dias`, com o token valendo por mais `validade` segundos. */
function sessao(dias: number, validade: number) {
  const agora = Math.floor(Date.now() / 1000)
  const exp = agora + validade
  return {
    access_token: `${base64({ alg: 'HS256', typ: 'JWT' })}.${base64({ sub: 'u-ficticia', exp, amr: [{ method: 'password', timestamp: agora - dias * DIA }] })}.assinatura`,
    refresh_token: 'renova-ficticio',
    token_type: 'bearer',
    expires_in: validade,
    expires_at: exp,
    user: { id: 'u-ficticia', email: 'ministro@exemplo.invalido', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-11-01T12:00:00Z' },
  }
}

/** Todo o texto de uma tela, sem desenhar os componentes de dentro. */
const texto = (no: unknown): string =>
  Array.isArray(no) ? no.map(texto).join('') : no && typeof no === 'object' ? texto((no as Elemento).props?.children) : typeof no === 'string' ? no : ''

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
       export { sair } from './src/dados/autenticacao'
       export { cliente } from './src/dados/cliente'
       export { montarGancho } from 'react'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' },
      { react: 'testes/unidade/apoio/reactDeMentira.ts', 'react-router': 'testes/unidade/apoio/rotasDeMentira.ts' },
    )
    const provedor = m.montarGancho(m.ProvedorSessao, { children: null })
    telas.push(provedor)
    return () => (provedor.atual.props.value as ValorSessao).estado.situacao
  }
  /** O texto da tela "Entrar", para quem está sem login. */
  async function entrar(): Promise<string> {
    const modulo = m as Modulo
    modulo.ContextoSessao.valor = { estado: { situacao: 'deslogado' } }
    const tela = modulo.montarGancho(modulo.Entrar)
    telas.push(tela)
    await andar()
    return texto(tela.atual)
  }
  const guardar = (s: ReturnType<typeof sessao>) => localStorage.setItem('sb-exemplo-auth-token', JSON.stringify(s))

  /** A pessoa usou o sistema no 29º dia; volta depois, com o token já vencido. */
  async function usouEVoltou(diasNaVolta: number) {
    guardar(sessao(29, 3600))
    const antes = await abrir()
    await andar()
    assert.equal(antes(), 'logado')
    for (const t of telas.splice(0)) t.desmontar()
    await (m as Modulo).cliente().auth.stopAutoRefresh()
    // o tempo passa: a entrada fica mais longe
    const guardada = Number(localStorage.getItem('comep:entrou-em'))
    if (guardada) localStorage.setItem('comep:entrou-em', String(guardada - (diasNaVolta - 29) * DIA * 1000))
    guardar(sessao(diasNaVolta, -60))
  }

  it('passados os 30 dias, vai para "Entrar" com a mensagem, uma vez só', async () => {
    await usouEVoltou(31)
    const situacao = await abrir()
    await andar()
    assert.equal(situacao(), 'deslogado')
    assert.ok((await entrar()).includes(MENSAGEM))
    assert.ok(!(await entrar()).includes(MENSAGEM), 'na segunda vez, não aparece mais')
  })

  it('aberto direto em "Entrar", a mensagem aparece quando a sessão termina', async () => {
    await usouEVoltou(31)
    let responder = () => {}
    renovar = () => new Promise((pronto) => (responder = () => void recusada().then(pronto)))
    const situacao = await abrir()
    const modulo = m as Modulo
    modulo.ContextoSessao.valor = { estado: { situacao: 'carregando' } }
    const tela = modulo.montarGancho(modulo.Entrar)
    telas.push(tela)
    await andar()
    assert.ok(!texto(tela.atual).includes(MENSAGEM))
    responder()
    await andar()
    assert.equal(situacao(), 'deslogado')
    modulo.ContextoSessao.valor = { estado: { situacao: 'deslogado' } }
    tela.redesenhar()
    await andar()
    assert.ok(texto(tela.atual).includes(MENSAGEM))
  })

  it('a sessão encerrada antes dos 30 dias (por exemplo, em outro aparelho) não mostra a mensagem', async () => {
    await usouEVoltou(29.5)
    const situacao = await abrir()
    await andar()
    assert.equal(situacao(), 'deslogado')
    assert.ok(!(await entrar()).includes(MENSAGEM))
  })

  it('com o servidor ainda aceitando, o aplicativo sai sozinho aos 30 dias, com a mensagem', async () => {
    guardar(sessao(31, 3600))
    const situacao = await abrir()
    await andar()
    assert.equal(situacao(), 'deslogado')
    assert.ok((await entrar()).includes(MENSAGEM))
  })

  it('sem internet, ninguém sai nem vê a mensagem; ela vem quando a rede volta', { timeout: 20_000 }, async () => {
    await usouEVoltou(31)
    renovar = () => Promise.reject(new TypeError('Failed to fetch'))
    await abrir()
    await andar()
    assert.ok(localStorage.getItem('sb-exemplo-auth-token'), 'a sessão continua guardada')
    assert.equal(sessionStorage.getItem('comep:sessao-venceu'), null)
    // a rede volta: a próxima tentativa recebe a recusa, e aí a sessão termina, com a mensagem
    renovar = recusada
    while (localStorage.getItem('sb-exemplo-auth-token')) await andar()
    assert.ok((await entrar()).includes(MENSAGEM))
  })
})
