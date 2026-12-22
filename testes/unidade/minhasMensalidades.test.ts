// Minhas mensalidades, os acertos da issue #182: trocar o plano depois de marcar um mês não trava o "Informar pagamento"; a
// troca pede confirmação e diz antes o que faz; o "Pagamento informado" aparece junto do formulário; "Pagar" leva o foco ao
// formulário; o atalho "Como pagar"; e os textos sem "(ões)" nem data de decisão. O teste monta a tela e o cliente de verdade,
// com um servidor e um React de mentira (apoio/reactDeMentira.ts). Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, describe, it } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import type { ValorSessao } from '../../src/estado/contexto.ts'
import { montar } from './apoio/montar.ts'
import type { montarTela } from './apoio/reactDeMentira.ts'

type Modulo = {
  MinhasMensalidades: ComponentType
  exercicioDe: (dia: string) => number
  hojeIso: () => string
  ContextoSessao: { valor: ValorSessao | null }
  montarTela: typeof montarTela
}
type CobrancaFicticia = Record<string, unknown> & { id: string; informes: unknown[] }

const COBRANCAS = '/rest/v1/cobrancas'
const SITUACAO = '/rest/v1/rpc/situacao_contribuicao_de'

describe('Minhas mensalidades (#182)', () => {
  let m: Modulo
  let tela: ReturnType<typeof montarTela>
  const fetchDeVerdade = globalThis.fetch
  let cobrancas: CobrancaFicticia[]
  let situacao: Record<string, unknown>
  let plano: string
  let chamadas: { nome: string; corpo: Record<string, unknown> }[]
  let leituraFalha: boolean
  const janela = { location: { hash: '' }, matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }) }

  const cobranca = (id: string, tipo: string, competencia: string, vencimento: string): CobrancaFicticia => ({
    id, tipo, competencia, vencimento, pessoa_id: 'p-ficticia', exercicio: m.exercicioDe(m.hojeIso()), categoria: 'nao_presidente', valor: tipo === 'anual' ? 200 : 20,
    situacao: 'aberta', pago_em: null, valor_pago: null, forma_pagamento: null, observacao: null, informes: [],
  })

  before(async () => {
    globalThis.fetch = (async (endereco: RequestInfo | URL, init?: RequestInit) => {
      const { pathname: caminho } = new URL(String(endereco))
      const json = (dados: unknown, status = 200) => new Response(JSON.stringify(dados), { status, headers: { 'content-type': 'application/json' } })
      const corpo = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {}
      if (caminho.endsWith('/rpc/escolher_plano')) {
        chamadas.push({ nome: 'escolher_plano', corpo })
        cobrancas = [cobranca('anual', 'anual', '2099-04-01', '2099-04-30')]
        plano = String(corpo.p_tipo)
        return json(null)
      }
      if (caminho.endsWith('/rpc/informar_pagamento')) {
        chamadas.push({ nome: 'informar_pagamento', corpo })
        const ids = corpo.p_cobrancas as string[]
        cobrancas = cobrancas.map((c) => (ids.includes(c.id) ? { ...c, informes: [{ id: 'i', situacao: 'pendente', data_pagamento: corpo.p_data, forma: corpo.p_forma, motivo_recusa: null, criado_em: '2026-12-17T12:00:00Z' }] } : c))
        return json(ids.length)
      }
      if (caminho === COBRANCAS) return leituraFalha ? json({ code: 'XX000', message: 'falha de mentira' }, 500) : json(cobrancas)
      if (caminho === SITUACAO) return json([situacao])
      if (caminho === '/rest/v1/planos_contribuicao') return json([{ tipo: plano }])
      if (caminho.endsWith('/rpc/meus_reajustes')) return json({ ultimo: null, cobrancas: [] })
      return json([])
    }) as typeof fetch
    Object.defineProperty(globalThis, 'window', { configurable: true, value: janela })
    m = await montar<Modulo>(
      'minhas-mensalidades',
      `export { MinhasMensalidades } from './src/telas/financeiro/MinhasMensalidades'
       export { exercicioDe } from './src/dados/financeiro'
       export { hojeIso } from './src/utilitarios/formatos'
       export { ContextoSessao } from './src/estado/contexto'
       export { montarTela } from 'react'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' },
      { react: 'testes/unidade/apoio/reactDeMentira.ts' },
    )
    m.ContextoSessao.valor = {
      estado: { situacao: 'logado', sessao: { usuarioId: 'u-ficticio', email: 'ministro@exemplo.invalido' } as never, conta: { tipo: 'ok', conta: { pessoaId: 'p-ficticia', nome: 'Irmão Fictício', perfis: ['ministro'] } } },
      sair: async () => {},
      saindo: false,
      recarregarConta: () => {},
    }
  })
  after(() => {
    globalThis.fetch = fetchDeVerdade
    Reflect.deleteProperty(globalThis, 'window')
  })
  beforeEach(() => {
    janela.location.hash = ''
    chamadas = []
    leituraFalha = false
    plano = 'mensal'
    situacao = { pessoa_id: 'p-ficticia', categoria_contribuicao: 'nao_presidente', em_dia: true, jubilado: false, cobrancas_vencidas: 0, valor_vencido: 0 }
    cobrancas = [cobranca('mes-1', 'mensal', '2099-01-01', '2099-01-10'), cobranca('mes-2', 'mensal', '2099-02-01', '2099-02-10')]
  })
  afterEach(() => tela.desmontar())

  const andar = async () => {
    for (let i = 0; i < 40; i++) await new Promise<void>((pronto) => setImmediate(pronto))
  }
  async function abrir() {
    tela = m.montarTela(h(m.MinhasMensalidades))
    await andar()
  }
  async function tocar(botao: string) {
    tela.tocar(tela.botao(botao))
    await andar()
  }
  const formulario = () => JSON.stringify(tela.achar((n) => n.props.id === 'informar')).replaceAll('\u00a0', ' ')
  async function marcar(rotulo: string) {
    ;(tela.campo(rotulo).props.onChange as (e: object) => void)({ target: { checked: true } })
    await andar()
  }
  async function informarEmDinheiro() {
    ;(tela.achar((n) => n.tipo === 'select')[0].props.onChange as (e: object) => void)({ target: { value: 'Dinheiro' } })
    await andar()
    tela.tocar(tela.achar((n) => n.tipo === 'button' && n.props.type === 'submit')[0])
    await andar()
  }
  const PARA_O_ANUAL = 'Prefiro pagar o ano inteiro (anuidade)'
  const CONFIRMAR = 'Confirmar — mudar para o plano anual'

  describe('a troca de plano', () => {
    it('depois de marcar um mês, o mês que saiu não vai junto no "Informar pagamento"', async () => {
      await abrir()
      await tocar('Pagar')
      assert.ok(formulario().includes('R$ 20,00'))
      await tocar(PARA_O_ANUAL)
      await tocar(CONFIRMAR)
      // nada do que está na tela está marcado: a tela pede para marcar, e não manda a mensalidade cancelada
      await informarEmDinheiro()
      assert.ok(tela.texto().includes('Marque o que você pagou.'), tela.texto())
      assert.ok(!formulario().includes('Total: '), formulario())
      await marcar('Anuidade')
      tela.enviar()
      await andar()
      assert.deepEqual(chamadas.filter((c) => c.nome === 'informar_pagamento').map((c) => c.corpo.p_cobrancas), [['anual']])
    })

    it('pergunta antes, com o que a troca faz à vista; o "Não" não troca', async () => {
      await abrir()
      assert.ok(tela.texto().includes('No plano anual, as mensalidades em aberto viram uma anuidade só.'), tela.texto())
      await tocar(PARA_O_ANUAL)
      assert.deepEqual(chamadas, [])
      await tocar('Não')
      assert.deepEqual(chamadas, [])
      assert.equal(tela.botoes(PARA_O_ANUAL).length, 1)
      await tocar(PARA_O_ANUAL)
      await tocar(CONFIRMAR)
      assert.deepEqual(chamadas.map((c) => c.corpo.p_tipo), ['anual'])
      const plano = JSON.stringify(tela.achar((n) => n.props['aria-labelledby'] === 'titulo-plano'))
      assert.ok(plano.includes('Plano anual escolhido'), 'a mensagem fica no cartão do plano')
    })
  })

  describe('o "Pagamento informado"', () => {
    it('aparece no formulário, também quando não sobra nada para informar', async () => {
      await abrir()
      await tocar('Pagar')
      await informarEmDinheiro()
      assert.ok(formulario().includes('Pagamento informado. A tesouraria vai conferir.'), formulario())
      await tocar('Pagar')
      assert.ok(!formulario().includes('Pagamento informado.'), 'ao marcar o próximo, a mensagem do anterior sai')
      tela.enviar()
      await andar()
      assert.equal(chamadas.length, 2)
      assert.ok(formulario().includes('Pagamento informado. A tesouraria vai conferir.'), formulario())
      assert.equal(tela.achar((n) => n.tipo === 'form').length, 0, 'nada em aberto: o formulário sai')
    })

    it('a lista que não se atualizou depois: a mensagem continua, com o aviso', async () => {
      await abrir()
      await tocar('Pagar')
      leituraFalha = true
      await informarEmDinheiro()
      assert.ok(formulario().includes('Pagamento informado. A tesouraria vai conferir.'), tela.texto())
      assert.ok(tela.texto().includes('A tela não se atualizou.'), tela.texto())
    })
  })

  describe('o foco do teclado', () => {
    it('"Pagar" marca o mês e leva ao formulário', async () => {
      await abrir()
      assert.equal(tela.foco, null)
      await tocar('Pagar')
      assert.equal(tela.foco, 'Informar pagamento')
      assert.equal(tela.campo('Janeiro de 2099').props.checked, true)
    })

    it('a pergunta da troca de plano: o foco vai para o "Não", volta para o botão e não se perde ao confirmar', async () => {
      await abrir()
      await tocar(PARA_O_ANUAL)
      assert.equal(tela.foco, 'Não')
      await tocar('Não')
      assert.equal(tela.foco, PARA_O_ANUAL)
      await tocar(PARA_O_ANUAL)
      await tocar(CONFIRMAR)
      assert.equal(tela.foco, 'Prefiro pagar por mês')
    })

    it('depois de informar, com outras em aberto ou com a última: o foco fica no título do formulário', async () => {
      await abrir()
      for (const sobra of [1, 0]) {
        await tocar('Pagar')
        await informarEmDinheiro()
        assert.equal(tela.achar((n) => n.tipo === 'form').length, sobra)
        assert.equal(tela.foco, 'Informar pagamento')
      }
    })

    it('quem vem do "Como pagar" (#informar) já abre no formulário', async () => {
      janela.location.hash = '#informar'
      await abrir()
      assert.equal(tela.foco, 'Informar pagamento')
    })
  })

  it('o atalho "Como pagar"', async () => {
    await abrir()
    const [atalho] = tela.achar((n) => n.props.to === '/minhas-mensalidades/como-pagar')
    assert.ok(JSON.stringify(atalho?.filhos).includes('PIX, depósito ou em dinheiro'))
  })

  describe('os textos', () => {
    it('em atraso: "1 contribuição vencida" e "2 contribuições vencidas"', async () => {
      for (const [n, texto] of [[1, '1 contribuição vencida, R$ 20,00.'], [2, '2 contribuições vencidas, R$ 40,00.']] as const) {
        situacao = { ...situacao, em_dia: false, cobrancas_vencidas: n, valor_vencido: n * 20 }
        await abrir()
        assert.ok(tela.texto().includes(texto), tela.texto())
        assert.doesNotMatch(tela.texto(), /\(ões\)|\(s\)|\(is\)/)
        tela.desmontar()
      }
    })

    it('o jubilado: sem a data da decisão', async () => {
      situacao = { ...situacao, jubilado: true }
      await abrir()
      assert.ok(tela.texto().includes('Associado jubilado é isento da contribuição.'), tela.texto())
      assert.doesNotMatch(tela.texto(), /decisão|\d\d\/\d\d\/\d{4}\)/)
    })
  })
})
