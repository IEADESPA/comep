// Configurações › Pagamentos (issue #182, tela 10.10 da rodada 38, aprovada em 27/11/2026): a tesouraria cadastra a chave
// PIX, o banco, a agência e a conta. A tela guarda a chave no formato do PIX, não grava pela metade, diz quando não gravou,
// e o início das Configurações mostra o que falta preencher. O teste monta as telas e o cliente de verdade, com um servidor
// e um React de mentira (apoio/reactDeMentira.ts). Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, describe, it } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import type { Perfil } from '../../src/dados/perfis.ts'
import type { ValorSessao } from '../../src/estado/contexto.ts'
import { montar } from './apoio/montar.ts'
import type { montarTela } from './apoio/reactDeMentira.ts'

type Modulo = { ConfigPagamentos: ComponentType; Configuracoes: ComponentType; ContextoSessao: { valor: ValorSessao | null }; montarTela: typeof montarTela }

const PAGAMENTO = '/rest/v1/dados_pagamento'
const VAZIO = { pix_tipo: null, pix_chave: null, pix_nome: null, banco: null, agencia: null, conta: null }
const CHEIO = { pix_tipo: 'cnpj', pix_chave: '11222333000181', pix_nome: 'COMEP fictício', banco: 'Banco Exemplo (000)', agencia: '0000', conta: '00000-0' }
const comepPreenchido = { nome: 'COMEP fictício', sigla: 'COMEP', cnpj: '11222333000181', endereco_sede: 'Rua Fictícia, 1', whatsapp: '(94) 90000-0000', email: 'secretaria@exemplo.invalido', reunioes_mensais: null }

describe('Configurações › Pagamentos (#182)', () => {
  let m: Modulo
  let tela: ReturnType<typeof montarTela>
  const fetchDeVerdade = globalThis.fetch
  let gravados: unknown[]
  let guardado: Record<string, unknown> | null
  /** A gravação não acha a linha (o perfil saiu depois de abrir a tela). */
  let semPermissao: boolean
  let erroAoGravar: { status: number; code: string } | null
  let leituraFalha: boolean

  before(async () => {
    globalThis.fetch = (async (endereco: RequestInfo | URL, init?: RequestInit) => {
      const { pathname: caminho } = new URL(String(endereco))
      const metodo = init?.method ?? 'GET'
      const json = (dados: unknown, status = 200) => new Response(JSON.stringify(dados), { status, headers: { 'content-type': 'application/json' } })
      if (caminho !== PAGAMENTO) return json(caminho === '/rest/v1/dados_comep' ? comepPreenchido : caminho.includes('/rpc/') ? null : [])
      if (metodo === 'GET') return leituraFalha ? json({ code: 'XX000', message: 'falha de mentira' }, 500) : json(guardado ? [guardado] : [])
      const corpo = JSON.parse(String(init?.body)) as Record<string, unknown>
      gravados.push(corpo)
      if (erroAoGravar) return json({ code: erroAoGravar.code, message: 'falha de mentira' }, erroAoGravar.status)
      if (semPermissao) return json([])
      guardado = corpo
      return json([{ id: true }])
    }) as typeof fetch
    m = await montar<Modulo>(
      'config-pagamentos',
      `export { ConfigPagamentos } from './src/telas/administracao/ConfigPagamentos'
       export { Configuracoes } from './src/telas/administracao/Configuracoes'
       export { ContextoSessao } from './src/estado/contexto'
       export { montarTela } from 'react'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' },
      { react: 'testes/unidade/apoio/reactDeMentira.ts' },
    )
  })
  after(() => {
    globalThis.fetch = fetchDeVerdade
  })
  beforeEach(() => {
    gravados = []
    guardado = { ...VAZIO }
    semPermissao = false
    erroAoGravar = null
    leituraFalha = false
  })
  afterEach(() => tela.desmontar())

  const andar = async () => {
    for (let i = 0; i < 30; i++) await new Promise<void>((pronto) => setImmediate(pronto))
  }
  async function abrir(perfil: Perfil, pagina: ComponentType = m.ConfigPagamentos) {
    m.ContextoSessao.valor = {
      estado: { situacao: 'logado', sessao: { usuarioId: 'u-ficticio', email: 'conta@exemplo.invalido' } as never, conta: { tipo: 'ok', conta: { pessoaId: 'p-ficticia', nome: 'Irmão Fictício', perfis: [perfil] } } },
      sair: async () => {},
      saindo: false,
      recarregarConta: () => {},
    }
    tela = m.montarTela(h(pagina))
    await andar()
  }
  async function escrever(campos: Record<string, string>) {
    for (const [rotulo, valor] of Object.entries(campos)) {
      tela.escrever(tela.campo(rotulo), valor)
      await andar()
    }
  }
  async function salvar() {
    tela.tocar(tela.botao('Salvar'))
    await andar()
  }
  const CONTA = { Banco: 'Banco Exemplo (000)', Agência: '0000', 'Conta corrente': '00000-0' }

  it('a tesouraria cadastra: a chave vai no formato do PIX, e a tela diz que salvou', async () => {
    await abrir('tesouraria')
    await escrever({ 'A chave': '11.222.333/0001-81', 'Em nome de': ' COMEP fictício ', ...CONTA })
    await salvar()
    assert.deepEqual(gravados, [CHEIO])
    assert.ok(tela.texto().includes('Dados para pagar salvos.'), tela.texto())
  })

  it('cada tipo de chave no seu formato', async () => {
    for (const [botao, escrita, tipo, chave] of [
      ['E-mail', 'Tesouraria@Exemplo.invalido', 'email', 'tesouraria@exemplo.invalido'],
      ['Telefone', '(94) 90000-0000', 'telefone', '+5594900000000'],
      ['Aleatória', '00000000-0000-4000-8000-000000000000', 'aleatoria', '00000000-0000-4000-8000-000000000000'],
    ]) {
      gravados = []
      guardado = { ...VAZIO }
      await abrir('presidencia')
      tela.tocar(tela.botao(botao))
      await andar()
      assert.equal(tela.botao(botao).props['aria-pressed'], true)
      await escrever({ 'A chave': escrita, 'Em nome de': 'COMEP fictício' })
      await salvar()
      assert.deepEqual(gravados, [{ ...VAZIO, pix_tipo: tipo, pix_chave: chave, pix_nome: 'COMEP fictício' }])
      tela.desmontar()
    }
  })

  it('a chave que não é do tipo não é gravada, e o erro diz o que conferir', async () => {
    await abrir('tesouraria')
    await escrever({ 'A chave': '11.222.333/0001-82', 'Em nome de': 'COMEP fictício' })
    await salvar()
    assert.deepEqual(gravados, [])
    assert.ok(tela.texto().includes('Esta chave não é um CNPJ válido.'), tela.texto())
    tela.tocar(tela.botao('Telefone'))
    await andar()
    await escrever({ 'A chave': '0000' })
    await salvar()
    assert.deepEqual(gravados, [])
    assert.ok(tela.texto().includes('Esta chave não é um telefone válido.'), tela.texto())
  })

  it('pela metade não grava: a chave sem o nome, e a conta sem o banco ou a agência', async () => {
    await abrir('tesouraria')
    await escrever({ 'A chave': '11.222.333/0001-81' })
    await salvar()
    assert.ok(tela.texto().includes('Preencha a chave e em nome de quem ela está, ou deixe os dois em branco.'), tela.texto())
    await escrever({ 'Em nome de': 'COMEP fictício', 'Conta corrente': '00000-0' })
    await salvar()
    assert.ok(tela.texto().includes('Preencha o banco, a agência e a conta, ou deixe os três em branco.'), tela.texto())
    assert.deepEqual(gravados, [])
  })

  it('tudo em branco grava vazio (a tesouraria tirou a chave e a conta)', async () => {
    guardado = { ...CHEIO }
    await abrir('tesouraria')
    assert.equal(tela.campo('A chave').props.value, '11.222.333/0001-81')
    await escrever({ 'A chave': '', 'Em nome de': '', Banco: '', Agência: '', 'Conta corrente': '' })
    await salvar()
    assert.deepEqual(gravados, [VAZIO])
  })

  it('não diz que salvou quando não salvou: o perfil que saiu, o banco que recusou e a internet que caiu', async () => {
    await abrir('tesouraria')
    await escrever(CONTA)
    semPermissao = true
    await salvar()
    assert.ok(tela.texto().includes('Só a tesouraria e a presidência mudam estes dados. Nada foi salvo.'), tela.texto())
    semPermissao = false
    erroAoGravar = { status: 400, code: '23514' }
    await salvar()
    assert.ok(tela.texto().includes('Confira a agência e a conta'), tela.texto())
    erroAoGravar = { status: 500, code: 'XX000' }
    await salvar()
    assert.equal(tela.achar((n) => n.props.role === 'alert').length, 1)
    assert.ok(!tela.texto().includes('Dados para pagar salvos.'), tela.texto())
    assert.equal(tela.campo('Conta corrente').props.value, '00000-0', 'o que foi escrito fica')
  })

  it('"Como o ministro vê" acompanha o que está escrito', async () => {
    await abrir('tesouraria')
    const previa = () => tela.achar((n) => n.props['aria-label'] === 'Como o ministro vê')
    assert.ok(JSON.stringify(previa()).includes('ainda não foi informada'))
    await escrever({ 'A chave': '11222333000181', ...CONTA })
    for (const parte of ['A chave (CNPJ)', '11.222.333/0001-81', 'Banco Exemplo (000) · ag. 0000 · c/c 00000-0']) {
      assert.ok(tela.texto().includes(parte), tela.texto())
    }
  })

  it('quem não é da tesouraria nem da presidência só vê', async () => {
    guardado = { ...CHEIO }
    await abrir('secretaria')
    assert.equal(tela.botoes('Salvar').length, 0)
    assert.equal(tela.campo('A chave').props.disabled, true)
    assert.equal(tela.botao('E-mail').props.disabled, true)
    assert.ok(tela.texto().includes('Só a tesouraria e a presidência mudam estes dados.'), tela.texto())
  })

  describe('o início das Configurações', () => {
    it('sem a chave e sem a conta: o cartão em laranja e o aviso do alto', async () => {
      await abrir('presidencia', m.Configuracoes)
      assert.ok(tela.texto().includes('Falta 1 coisa: os dados para pagar (a tesouraria cadastra).'), tela.texto())
      assert.ok(tela.texto().includes('A chave PIX, o banco e a contaFalta preencher'), tela.texto())
    })

    it('com uma das duas, o ministro já tem como pagar: sem o aviso', async () => {
      for (const parte of [{ pix_tipo: 'cnpj', pix_chave: '11222333000181', pix_nome: 'COMEP fictício' }, { banco: 'Banco Exemplo (000)', agencia: '0000', conta: '00000-0' }]) {
        guardado = { ...VAZIO, ...parte }
        await abrir('presidencia', m.Configuracoes)
        assert.ok(!tela.texto().includes('Falta'), tela.texto())
        tela.desmontar()
      }
    })

    it('não carregou: avisa, e não diz que falta preencher', async () => {
      leituraFalha = true
      await abrir('presidencia', m.Configuracoes)
      assert.ok(tela.texto().includes('Não carregou: os dados para pagar.'), tela.texto())
      assert.ok(!tela.texto().includes('Falta preencher'), tela.texto())
    })
  })
})
