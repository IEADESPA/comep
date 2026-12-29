// As telas da digital (#99, tela 23.10): desligada no banco, nenhuma muda; ligada, o portão, a Segurança e os Perfis de
// acesso dizem o que foi aprovado. O teste monta as telas e o cliente de verdade, com um servidor e um React de mentira.
// Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, describe, it } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import type { cadastrarDigital, MinhaDigital } from '../../src/dados/digital.ts'
import type { cliente } from '../../src/dados/cliente.ts'
import type { ValorSessao } from '../../src/estado/contexto.ts'
import { montar } from './apoio/montar.ts'
import type { montarTela } from './apoio/reactDeMentira.ts'

type Modulo = {
  PortaoDaDigitalRota: ComponentType
  TelaDaDigital: ComponentType<{ digital: MinhaDigital; portao: string; aoAdiar: () => void }>
  MinhaSeguranca: ComponentType<{ trocarSenha: null }>
  Acessos: ComponentType
  Entrar: ComponentType
  cadastrarDigital: typeof cadastrarDigital
  cliente: typeof cliente
  ContextoSessao: { valor: ValorSessao | null }
  montarTela: typeof montarTela
}

const ligada = { ligada: true, prazo_ate: '2027-02-14', dias: 30, venceu: false, obrigatoria: true, confirmada: false, perfis: ['secretaria'], aparelhos: [] } satisfies MinhaDigital
const aparelho = { id: 'd1', aparelho: 'Celular · Chrome', cadastrada_em: '2027-01-15T12:00:00Z', usada_em: null }

describe('a digital nas telas (#99)', () => {
  let m: Modulo
  let tela: ReturnType<typeof montarTela> | null = null
  let pedidos: string[]
  let respostas: Record<string, unknown>
  let recargas: number
  let larga: boolean
  const fetchDeVerdade = globalThis.fetch
  const janela = { location: { hash: '' }, matchMedia: () => ({ matches: larga, addEventListener() {}, removeEventListener() {} }), addEventListener() {}, removeEventListener() {}, setTimeout, clearTimeout }

  before(async () => {
    Object.defineProperty(globalThis, 'window', { configurable: true, value: janela })
    globalThis.fetch = (async (endereco: RequestInfo | URL) => {
      const caminho = new URL(String(endereco)).pathname.split('/').at(-1)!
      pedidos.push(caminho)
      const r = respostas[caminho] ?? null
      const falhou = r instanceof Error
      return new Response(JSON.stringify(falhou ? { code: 'P0001', message: r.message } : r), { status: falhou ? 400 : 200, headers: { 'content-type': 'application/json' } })
    }) as typeof fetch
    m = await montar<Modulo>(
      'digital-telas',
      `export { PortaoDaDigitalRota, TelaDaDigital } from './src/telas/acesso/Digital'
       export { MinhaSeguranca } from './src/telas/privacidade/Privacidade'
       export { Acessos } from './src/telas/administracao/Acessos'
       export { Entrar } from './src/telas/Entrar'
       export { cadastrarDigital } from './src/dados/digital'
       export { cliente } from './src/dados/cliente'
       export { ContextoSessao } from './src/estado/contexto'
       export { montarTela } from 'react'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' },
      { react: 'testes/unidade/apoio/reactDeMentira.ts', 'react-router': 'testes/unidade/apoio/abaDeMentira.ts' },
    )
  })
  after(() => {
    globalThis.fetch = fetchDeVerdade
    Reflect.deleteProperty(globalThis, 'window')
  })
  beforeEach(() => {
    pedidos = []
    recargas = 0
    larga = true
    respostas = {
      perfis_acesso: [
        { id: 'l1', perfil: 'secretaria', criado_em: '2026-12-01T12:00:00Z', criado_por: null, pessoas: { id: 'p1', nome: 'Rute Fictícia', associados: [{ situacao: 'ativo' }] } },
        { id: 'l2', perfil: 'tesouraria', criado_em: '2026-12-01T12:00:00Z', criado_por: null, pessoas: { id: 'p2', nome: 'Lucas Inventado', associados: [{ situacao: 'ativo' }] } },
      ],
      situacao_das_digitais: [
        { pessoa_id: 'p1', cadastrada: true, obrigatoria: true, posso_liberar: true },
        { pessoa_id: 'p2', cadastrada: false, obrigatoria: true, posso_liberar: false },
      ],
    }
  })
  afterEach(() => {
    tela?.desmontar()
    tela = null
  })

  const andar = async () => {
    for (let i = 0; i < 40; i++) await new Promise<void>((pronto) => setImmediate(pronto))
  }
  async function abrir(digital: MinhaDigital | undefined, desenho: ReturnType<typeof h>) {
    m.ContextoSessao.valor = {
      estado: { situacao: 'logado', sessao: { usuarioId: 'u-ficticio', email: 'a@exemplo.invalido' }, conta: { tipo: 'ok', conta: { pessoaId: 'p-eu', nome: 'Paulo Fictício', perfis: ['presidencia'], igrejasEmQueSouParte: [], digital } } },
      sair: async () => {},
      saindo: false,
      recarregarConta: () => void recargas++,
    }
    tela = m.montarTela(desenho)
    await andar()
    return tela.texto().replace(/\s+/g, ' ')
  }
  const portao = (d: MinhaDigital, qual: string, aoAdiar = () => {}) => abrir(d, h(m.TelaDaDigital, { digital: d, portao: qual, aoAdiar }))

  it('o portão: abre desligado e para quem não precisa; "Entrar só como ministro" abre o sistema', async () => {
    const rota = () => h(m.PortaoDaDigitalRota)
    for (const d of [undefined, { ligada: false } as const, { ...ligada, obrigatoria: false }, { ...ligada, confirmada: true, venceu: true }]) {
      assert.match(await abrir(d, rota()), /o sistema aberto/)
      tela!.desmontar()
    }
    assert.doesNotMatch(await abrir({ ...ligada, venceu: true, dias: 0 }, rota()), /o sistema aberto/)
    tela!.tocar(tela!.botao('Entrar só como ministro'))
    await andar()
    assert.match(tela!.texto(), /o sistema aberto/)
  })

  it('o convite, no prazo: o prazo, os dias e o "Agora não"', async () => {
    let adiou = 0
    const texto = await portao(ligada, 'convite', () => adiou++)
    for (const t of ['Perfil: Secretaria', 'Cadastre a sua digital', 'Até 14/02/2027 , você ainda entra só com a senha. Faltam 30 dias.', 'A sua digital não sai do aparelho'])
      assert.ok(texto.replaceAll(' ,', ',').includes(t.replaceAll(' ,', ',')), `${t} em: ${texto}`)
    tela!.tocar(tela!.botao('Agora não'))
    assert.equal(adiou, 1)
  })

  it('o prazo terminado: entra só como ministro, e o perfil não foi tirado', async () => {
    const texto = await portao({ ...ligada, venceu: true, dias: 0 }, 'prazo')
    for (const t of ['Falta a sua digital', 'O prazo terminou em 14/02/2027', 'sem a Secretaria', 'Entrar só como ministro', 'O seu perfil não foi tirado:', 'a Secretaria volta na hora'])
      assert.ok(texto.includes(t), `${t} em: ${texto}`)
  })

  it('o aparelho não confirmou: o erro aparece, a conta não é lida de novo e o botão volta', async () => {
    await portao(ligada, 'convite')
    m.cliente().auth.registerPasskey = (async () => ({ data: null, error: Object.assign(new Error('x'), { code: 'ERROR_CEREMONY_ABORTED' }) })) as never
    tela!.tocar(tela!.botao('Cadastrar a digital ou o rosto'))
    await andar()
    assert.match(tela!.texto(), /não confirmou a digital/)
    assert.ok(!pedidos.includes('cadastrar_digital'))
    assert.equal(recargas, 0)
    assert.ok(tela!.botao('Cadastrar a digital ou o rosto'))
  })

  it('cadastrou: o banco recebe a chave do aparelho e a conta é lida de novo', async () => {
    await portao(ligada, 'convite')
    m.cliente().auth.registerPasskey = (async () => ({ data: { id: 'k1' }, error: null })) as never
    tela!.tocar(tela!.botao('Cadastrar a digital ou o rosto'))
    await andar()
    assert.deepEqual(pedidos.filter((p) => p.includes('digital')), ['preparar_digital', 'cadastrar_digital'])
    assert.equal(recargas, 1)
  })

  it('o banco recusou antes: o aparelho nem pede a digital', async () => {
    let pediu = 0
    m.cliente().auth.registerPasskey = (async () => (pediu++, { data: null, error: null })) as never
    respostas.preparar_digital = new Error('Você já tem a digital cadastrada: confirme com ela antes de cadastrar em outro aparelho.')
    assert.match((await m.cadastrarDigital('Celular · Chrome')).erro ?? '', /Você já tem a digital cadastrada/)
    assert.equal(pediu, 0)
  })

  it('Segurança: desligada, o "Em breve"; ligada, os aparelhos, e o "Tirar" só na sessão confirmada', async () => {
    assert.match(await abrir({ ligada: false }, h(m.MinhaSeguranca, { trocarSenha: null })), /Em breve/)
    tela!.desmontar()
    assert.match(await abrir(undefined, h(m.MinhaSeguranca, { trocarSenha: null })), /Em breve/)
    tela!.desmontar()
    const soSenha = await abrir({ ...ligada, aparelhos: [aparelho] }, h(m.MinhaSeguranca, { trocarSenha: null }))
    assert.ok(!soSenha.includes('Em breve') && !soSenha.includes('Tirar') && !soSenha.includes('Cadastrar em outro aparelho'), soSenha)
    assert.ok(soSenha.includes('Confirmar com a digital ou o rosto'), soSenha)
    tela!.desmontar()
    const confirmada = await abrir({ ...ligada, confirmada: true, aparelhos: [aparelho] }, h(m.MinhaSeguranca, { trocarSenha: null }))
    for (const t of ['Obrigatória para o seu perfil: Secretaria.', 'cadastrada em 15/01/2027', 'Tirar', 'Cadastrar em outro aparelho', 'Cadastre em dois aparelhos']) assert.ok(confirmada.includes(t), `${t} em: ${confirmada}`)
  })

  it('Segurança: o desenho de "Este computador" só muda com a digital ligada', async () => {
    const icone = async (digital: MinhaDigital) => {
      await abrir(digital, h(m.MinhaSeguranca, { trocarSenha: null }))
      const [linha] = tela!.achar((n) => n.props.className === 'aparelho-linha')
      const desenho = tela!.achar((n) => n.tipo === 'svg').filter((n) => n.lugar.startsWith(linha.lugar)).map((n) => JSON.stringify(n.filhos))
      tela!.desmontar()
      assert.equal(desenho.length, 1)
      return desenho[0]
    }
    const [desligada, comEla] = [await icone({ ligada: false }), await icone(ligada)]
    assert.ok(desligada.includes('M11 18h2'), desligada)
    assert.notEqual(desligada, comEla)
  })

  it('Perfis de acesso, desligada: a tela de hoje, sem perguntar das digitais', async () => {
    const texto = await abrir({ ligada: false }, h(m.Acessos))
    assert.ok(texto.includes('Quem deu') && !texto.includes('A digital') && !texto.includes('Perdeu o celular?'), texto)
    assert.ok(!pedidos.includes('situacao_das_digitais'))
  })

  it('Perfis de acesso, ligada: a faixa, quem falta e o "Perdeu o celular?" só de quem dá para liberar', async () => {
    const texto = await abrir({ ...ligada, confirmada: true }, h(m.Acessos))
    for (const t of ['1 de 2 ainda sem a digital.', 'O prazo vai até 14/02/2027.', 'Cadastrada', 'Falta', 'fica na ficha do ministro']) assert.ok(texto.includes(t), `${t} em: ${texto}`)
    assert.ok(!texto.includes('Quem deu'), texto)
    const liberar = tela!.achar((n) => n.tipo === 'button' && String(n.props['aria-label']).startsWith('Perdeu o celular?'))
    assert.deepEqual(liberar.map((b) => b.props['aria-label']), ['Perdeu o celular? Liberar a digital de Rute Fictícia'])
  })

  it('Entrar: o botão da digital só com ela ligada no banco', async () => {
    const deslogado = () => {
      m.ContextoSessao.valor = { estado: { situacao: 'deslogado' }, sair: async () => {}, saindo: false, recarregarConta: () => {} }
    }
    for (const [resposta, aparece] of [[true, true], [false, false], [new Error('sem a função'), false]] as const) {
      respostas.digital_ligada = resposta
      deslogado()
      tela = m.montarTela(h(m.Entrar))
      await andar()
      assert.equal(tela.texto().includes('Entrar com a digital ou o rosto'), aparece)
      tela.desmontar()
    }
  })
})
