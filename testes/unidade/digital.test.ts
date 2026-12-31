// A digital de quem tem perfil de acesso (#99, tela 23.10): os textos, quando o portão aparece e o que a conta vale com o
// prazo terminado. A trava de verdade está no banco (testes/banco/digital.test.ts). Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import type { MinhaDigital } from '../../src/dados/digital.ts'
import type { buscarMinhaConta } from '../../src/dados/perfis.ts'
import type { cliente } from '../../src/dados/cliente.ts'
import { chipDosPerfis, erroDaDigital, faixaDaDigital, faltamDias, oQueVolta, portaoDaDigital, quemLibera, semOQue, usadaEm } from '../../src/utilitarios/digital.ts'
import { montar } from './apoio/montar.ts'

const base: MinhaDigital = { ligada: true, prazo_ate: '2027-02-14', dias: 30, venceu: false, obrigatoria: true, confirmada: false, perfis: ['secretaria'], aparelhos: [] }
const aparelho = { id: 'd1', aparelho: 'Celular · Chrome', cadastrada_em: '2027-01-15T12:00:00Z', usada_em: null }

describe('quando o portão da digital aparece', () => {
  it('desligada, nunca; ligada, só para quem precisa e ainda não confirmou', () => {
    assert.equal(portaoDaDigital({ ligada: false }), null)
    assert.equal(portaoDaDigital(undefined), null)
    assert.equal(portaoDaDigital({ ...base, obrigatoria: false }), null)
    assert.equal(portaoDaDigital({ ...base, venceu: true, confirmada: true }), null)
  })
  it('no prazo: o convite para quem não cadastrou; quem já cadastrou não é parado', () => {
    assert.equal(portaoDaDigital(base), 'convite')
    assert.equal(portaoDaDigital({ ...base, aparelhos: [aparelho] }), null)
  })
  it('passou o prazo: cadastrar, ou confirmar com a que já tem', () => {
    assert.equal(portaoDaDigital({ ...base, venceu: true }), 'prazo')
    assert.equal(portaoDaDigital({ ...base, venceu: true, aparelhos: [aparelho] }), 'confirmar')
  })
})

describe('os textos da digital', () => {
  it('um perfil, dois perfis e quem preside a igreja', () => {
    assert.equal(chipDosPerfis(['secretaria']), 'Perfil: Secretaria')
    assert.equal(chipDosPerfis(['secretaria', 'conselho_fiscal']), 'Perfis: Secretaria e Conselho Fiscal')
    assert.equal(chipDosPerfis([]), 'Perfil: Presidente de igreja')
    assert.equal(semOQue(['secretaria']), 'a Secretaria')
    assert.equal(semOQue(['tesouraria', 'conselho_fiscal', 'presidente_igreja']), 'a Tesouraria, o Conselho Fiscal e a Minha igreja')
    assert.equal(oQueVolta(['secretaria']), 'a Secretaria volta na hora')
    assert.equal(oQueVolta(['secretaria', 'tesouraria']), 'a Secretaria e a Tesouraria voltam na hora')
    assert.equal(oQueVolta([]), 'a Minha igreja volta na hora')
  })
  it('com quem falar quando perde o celular: a tesouraria, o Conselho Fiscal e o administrador técnico, só com a presidência', () => {
    for (const p of ['tesouraria', 'conselho_fiscal', 'admin_tecnico'] as const) assert.equal(quemLibera(['secretaria', p]), 'a presidência', p)
    assert.equal(quemLibera(['tesouraria', 'presidencia']), 'outra pessoa da presidência')
    for (const perfis of [['secretaria'], ['presidente_igreja'], []] as const) assert.equal(quemLibera(perfis), 'a secretaria')
  })
  it('os dias que faltam', () => {
    assert.equal(faltamDias(30), 'Faltam 30 dias.')
    assert.equal(faltamDias(1), 'Falta 1 dia.')
    assert.equal(faltamDias(0), 'Hoje é o último dia.')
  })
  it('quando a digital foi usada, no dia de Parauapebas', () => {
    const agora = new Date('2027-01-16T01:00:00Z') // 22h de 15/01 em Parauapebas
    assert.equal(usadaEm('2027-01-15T12:00:00Z', agora), 'usada hoje')
    assert.equal(usadaEm('2027-01-10T12:00:00Z', agora), 'usada em 10/01/2027')
    assert.equal(usadaEm(null, agora), null)
  })
  it('a faixa conta pessoas, e não perfis; com todos cadastrados, ela sai', () => {
    const s = (pessoa_id: string, cadastrada: boolean) => ({ pessoa_id, cadastrada, obrigatoria: true, posso_liberar: false })
    assert.deepEqual(faixaDaDigital([s('a', true), s('b', false), s('c', false)], base), {
      forte: '2 de 3 ainda sem a digital.',
      texto: 'O prazo vai até 14/02/2027. Depois, quem não cadastrou entra só como ministro.',
    })
    assert.equal(faixaDaDigital([s('a', false)], { ...base, venceu: true })?.texto, 'O prazo terminou em 14/02/2027: quem não cadastrou entra só como ministro.')
    assert.equal(faixaDaDigital([s('a', true)], base), null)
    assert.equal(faixaDaDigital([s('a', false)], { ligada: false }), null)
  })
  it('os erros do aparelho viram português, sem nada técnico', () => {
    const erro = (code: string, causa?: string) => Object.assign(new Error('The operation failed'), { code, cause: causa ? Object.assign(new Error('x'), { name: causa }) : undefined })
    assert.match(erroDaDigital(erro('ERROR_PASSTHROUGH_SEE_CAUSE_PROPERTY', 'NotAllowedError')), /não confirmou a digital/)
    assert.match(erroDaDigital(erro('ERROR_CEREMONY_ABORTED')), /não confirmou a digital/)
    assert.match(erroDaDigital(erro('ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED')), /já tem a sua digital/)
    assert.match(erroDaDigital(new Error('Browser does not support WebAuthn')), /não aceita a digital/)
    assert.match(erroDaDigital(erro('webauthn_credential_not_found')), /não está cadastrada/)
    assert.match(erroDaDigital(erro('unexpected_failure')), /Tente de novo/)
  })
})

describe('a conta de quem entra, com a digital ligada', () => {
  type Dados = { buscarMinhaConta: typeof buscarMinhaConta; cliente: typeof cliente }
  let dados: Dados
  let pedidos: string[]
  let respostas: Record<string, unknown>
  let metodo: 'password' | 'passkey'
  const fetchDeVerdade = globalThis.fetch

  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url')
  const sessao = () => {
    const agora = Math.floor(Date.now() / 1000)
    const token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u-ficticio', exp: agora + 3600, iat: agora, amr: [{ method: metodo, timestamp: agora }] })}.YQ`
    return { access_token: token, token_type: 'bearer', expires_in: 3600, refresh_token: 'renova-ficticio', user: { id: 'u-ficticio', email: 'a@exemplo.invalido' } }
  }

  before(async () => {
    dados = await montar<Dados>(
      'digital-conta',
      `export { buscarMinhaConta } from './src/dados/perfis'
       export { cliente } from './src/dados/cliente'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' },
    )
    globalThis.fetch = (async (endereco: RequestInfo | URL) => {
      const caminho = new URL(String(endereco)).pathname.split('/').at(-1)!
      pedidos.push(caminho)
      const corpo = caminho === 'token' ? sessao() : respostas[caminho]
      const r = typeof corpo === 'function' ? (corpo as () => unknown)() : corpo
      const falhou = r instanceof Error
      return new Response(JSON.stringify(falhou ? { code: r.message, message: 'de mentira' } : r), { status: falhou ? 404 : 200, headers: { 'content-type': 'application/json' } })
    }) as typeof fetch
  })
  after(() => {
    globalThis.fetch = fetchDeVerdade
  })
  beforeEach(() => {
    pedidos = []
    respostas = {
      pessoas: [{ id: 'p-ficticia', nome: 'Irmã Fictícia', perfis_acesso: [{ perfil: 'ministro' }, { perfil: 'secretaria' }] }],
      meus_perfis: ['ministro', 'secretaria'],
      minhas_igrejas_para_editar: [],
      minhas_igrejas_dos_recibos: [],
      igrejas_em_que_sou_parte: [],
      minha_digital: { ligada: false },
    }
  })
  async function conta(como: typeof metodo) {
    metodo = como
    await dados.cliente().auth.signInWithPassword({ email: 'a@exemplo.invalido', password: 'ficticia' })
    pedidos = []
    const r = await dados.buscarMinhaConta('u-ficticio')
    assert.equal(r.tipo, 'ok')
    return r.tipo === 'ok' ? r.conta : assert.fail()
  }

  it('desligada, ou o banco ainda sem a função: tudo como antes', async () => {
    assert.deepEqual((await conta('password')).perfis, ['ministro', 'secretaria'])
    respostas.minha_digital = new Error('PGRST202')
    const c = await conta('password')
    assert.deepEqual(c.perfis, ['ministro', 'secretaria'])
    assert.equal(c.digital?.ligada, false)
    assert.ok(!pedidos.includes('confirmar_digital'))
  })

  it('a leitura da digital falhou: a conta fica em erro, com o "Tentar de novo"', async () => {
    respostas.minha_digital = new Error('XX000')
    assert.equal((await dados.buscarMinhaConta('u-ficticio')).tipo, 'erro')
  })

  it('no prazo, o perfil vale; terminado o prazo, sem a digital, só o que o banco devolve', async () => {
    respostas.minha_digital = base
    assert.deepEqual((await conta('password')).perfis, ['ministro', 'secretaria'])
    respostas.minha_digital = { ...base, venceu: true, dias: 0 }
    respostas.meus_perfis = ['ministro']
    const c = await conta('password')
    assert.deepEqual(c.perfis, ['ministro'])
    assert.deepEqual(c.digital?.ligada && c.digital.perfis, ['secretaria'])
    assert.ok(!pedidos.includes('confirmar_digital'), 'a sessão da senha não pede a confirmação')
  })

  it('entrou com a digital: confirma a sessão uma vez e lê os perfis de novo', async () => {
    let confirmada = false
    respostas.minha_digital = () => ({ ...base, venceu: true, confirmada, aparelhos: [aparelho] })
    respostas.meus_perfis = () => (confirmada ? ['ministro', 'secretaria'] : ['ministro'])
    respostas.confirmar_digital = () => (confirmada = true)
    assert.deepEqual((await conta('passkey')).perfis, ['ministro', 'secretaria'])
    assert.equal(pedidos.filter((p) => p === 'confirmar_digital').length, 1)
    assert.ok(!(await conta('passkey')) || !pedidos.includes('confirmar_digital'), 'já confirmada: não pede de novo')
  })

  it('entrou com uma chave que o banco não aceita: fica só ministro, sem repetir sem fim', async () => {
    respostas.minha_digital = { ...base, venceu: true }
    respostas.meus_perfis = ['ministro']
    respostas.confirmar_digital = false
    assert.deepEqual((await conta('passkey')).perfis, ['ministro'])
    assert.equal(pedidos.filter((p) => p === 'confirmar_digital').length, 1)
  })
})
