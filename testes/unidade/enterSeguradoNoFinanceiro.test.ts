// O Enter segurado num campo grava uma vez só no Financeiro (issue #260, 29/12/2026): a tecla se repete sozinha, e cada
// repetição enviava de novo o formulário que continua na tela depois de gravar (a transferência entre contas saía várias
// vezes). O teste monta as telas com um servidor que aceita e um React de mentira (apoio/reactDeMentira.ts). Os formulários
// que se fecham ou se limpam ao gravar ficam na prova do navegador. Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, describe, it } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import { hojeIso } from '../../src/utilitarios/formatos.ts'
import { montar } from './apoio/montar.ts'
import type { montarTela } from './apoio/reactDeMentira.ts'

type Concluir = (r: { erro: string | null }, sucesso: string) => boolean
type Tela = ComponentType<Record<string, unknown>>
type Modulo = Record<
  'CobrancasDoAno' | 'ReajustarCobrancas' | 'Transferencias' | 'ExtratoCaixa' | 'ContasECategorias' | 'Vencimentos' | 'ComprovantesParaConferir' | 'DespesasEsperando' | 'PainelContribuicoes' | 'ModelosExclusivosNoCaixa',
  Tela
> & { montarTela: typeof montarTela }

const conta = (id: string, nome: string, tipo: 'caixa' | 'banco') => ({ id, nome, tipo, saldo_inicial: 0, saldo_inicial_em: '2026-01-01', entradas: 0, saidas: 0, saldo: 0, aguardando_autorizacao: 0 })
const lancamento = { id: 'l1', conta_id: 'c1', tipo: 'saida', data: hojeIso(), valor: 50, descricao: 'Lanche fictício', situacao: 'aguardando_autorizacao', criado_em: `${hojeIso()}T12:00:00Z`, conta_nome: 'Caixa', categoria_nome: 'Lanches', transferencia_id: null, no_saldo: true, origem: 'avulso', origem_link: null }
const cobranca = { id: 'b1', pessoa_id: 'p-outra', exercicio: 2026, tipo: 'mensal', competencia: '2026-12-01', vencimento: '2026-12-10', categoria: 'nao_presidente', valor: 20, situacao: 'aberta', informes: [] }
const modelo = (id: string, pago: boolean) => ({ id, nome: `Modelo ${id}`, tipo: 'exclusivo', igreja_id: 'i1', igreja_nome: 'Igreja Fictícia', valor: 300, pago_em: pago ? hojeIso() : null })

/** O que o servidor de mentira devolve; a lista não muda depois de gravar (é a janela em que a tela ainda não se refez). */
const LEITURAS: Record<string, unknown> = {
  vw_saldos_contas: [conta('c1', 'Caixa', 'caixa'), conta('c2', 'Banco', 'banco')],
  vw_lancamentos: [lancamento],
  config_financeiro: { dia_vencimento_mensal: 10, dia_vencimento_anual: 30 },
  informes_pagamento: [{ id: 'f1', pessoa_id: 'p-outra', data_pagamento: hojeIso(), valor: 20, forma: 'PIX', comprovante_caminho: null, observacao: null, criado_em: `${hojeIso()}T12:00:00Z`, cobranca: null }],
  vw_situacao_contribuicao: [{ pessoa_id: 'p-outra', nome: 'Pr. Fictício', numero_registro: 1, igreja: 'Igreja Fictícia', categoria_contribuicao: 'nao_presidente', jubilado: false, cobrancas_vencidas: 1, valor_vencido: 20, em_dia: false }],
  cobrancas: [cobranca],
  'rpc/caixa_no_periodo': { inicio: hojeIso(), fim: hojeIso(), saldo_inicio: 0, saldo_fim: 0, aberturas: [] },
  'rpc/situacao_da_liberacao': {
    exercicio: 2026, dia_vencimento: 10, liberada_em: null, ativos: 1, jubilados: 0, exercicio_dos_valores: 2026, hoje: '2026-12-21', pode_liberar: true, valores: [],
    nasce: { exercicio: 2026, primeira_competencia: '2027-01-01', mensalidades: 3, primeiro_vencimento: '2027-01-10', meses_do_anual: 3, vencimento_anual: '2027-01-10', anual: [] },
  },
  'rpc/situacao_dos_reajustes': {
    hoje: '2026-12-21', exercicio: 2026, reajustes: [], reajustadas: [],
    grupos: [{ vigente_desde: '2027-01-01', primeiro_mes: '2027-01-01', a_partir_de: '2027-01-01', aprovado_em_assembleia: '2026-12-18', ata: '05/2026', assembleia: 'AGE', sem_assembleia: false, lancado_por: 'Pr. Fictício', lancado_em: '2026-12-19T13:20:00Z', valor_de_hoje: false, valores: [{ categoria: 'nao_presidente', tipo: 'mensal', valor: 25 }], pendentes: 3, a_conferir: 0, associados: 1, linhas: [{ categoria: 'nao_presidente', tipo: 'mensal', cobrancas: 3 }] }],
  },
  'rpc/previa_do_reajuste': { vigente_desde: '2027-01-01', a_partir_de: '2027-01-01', exercicio: 2026, linhas: [{ categoria: 'nao_presidente', tipo: 'mensal', valor_antes: 20, valor_depois: 25, cobrancas: 3, diferenca: 15 }], anuais: [], cobrancas: 3, associados: 1, diferenca: 15, ficam_de_fora: { anuais_pagos: 0, mensais_pagas: 0, a_conferir: 0 } },
  'rpc/painel_modelos': { modelos: [modelo('a pagar', false), modelo('pago', true)] },
}
const GRAVAM = /^rpc\/(transferir|cancelar_lancamento|alterar_conta|analisar_informe|autorizar_despesa|cancelar_cobranca|registrar_pagamento|liberar_cobranca_automatica|reajustar_cobrancas|receber_pagamento_exclusivo|desfazer_pagamento_exclusivo)$/

describe('o Enter segurado no Financeiro grava uma vez só (#260)', () => {
  let m: Modulo
  let tela: ReturnType<typeof montarTela>
  let gravou: string[]
  let recusa: boolean
  let leituras: typeof LEITURAS
  let retorno: { erro: string | null; sucesso: string } | null
  const fetchDeVerdade = globalThis.fetch
  const concluir: Concluir = (r, sucesso) => {
    retorno = { erro: r.erro, sucesso }
    return r.erro === null
  }

  before(async () => {
    m = await montar<Modulo>(
      'enter-segurado-no-financeiro',
      `export { ExtratoCaixa, Transferencias } from './src/telas/financeiro/Caixa'
       export { ContasECategorias, Vencimentos } from './src/telas/financeiro/ConfigFinanceiro'
       export { ComprovantesParaConferir } from './src/telas/financeiro/Comprovantes'
       export { DespesasEsperando } from './src/telas/financeiro/Despesas'
       export { PainelContribuicoes } from './src/telas/financeiro/Contribuicoes'
       export { ModelosExclusivosNoCaixa } from './src/telas/financeiro/ModelosExclusivos'
       export { CobrancasDoAno } from './src/telas/financeiro/CobrancasDoAno'
       export { ReajustarCobrancas } from './src/telas/financeiro/ReajustarCobrancas'
       export { montarTela } from 'react'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' },
      { react: 'testes/unidade/apoio/reactDeMentira.ts', 'react-router': 'testes/unidade/apoio/semEndereco.ts' },
    )
    Object.assign(globalThis, { window: { location: { origin: 'https://exemplo.invalido', search: '' }, scrollTo() {}, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) } })
    globalThis.fetch = (async (endereco: RequestInfo | URL, init?: RequestInit) => {
      const caminho = new URL(String(endereco)).pathname.replace('/rest/v1/', '')
      const responder = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } })
      if (GRAVAM.test(caminho) || init?.method === 'PATCH' || (init?.method === 'POST' && !caminho.startsWith('rpc/'))) {
        gravou.push(caminho)
        return recusa ? responder({ code: 'P0001', message: 'O banco recusou (de mentira).' }, 400) : responder(null)
      }
      return responder(leituras[caminho] ?? [])
    }) as typeof fetch
  })
  after(() => {
    globalThis.fetch = fetchDeVerdade
    Reflect.deleteProperty(globalThis, 'window')
  })
  beforeEach(() => {
    gravou = []
    recusa = false
    leituras = { ...LEITURAS }
    retorno = null
  })
  afterEach(() => tela.desmontar())

  const andar = async () => {
    for (let i = 0; i < 40; i++) await new Promise<void>((pronto) => setImmediate(pronto))
  }
  async function abrir(qual: Tela, props: Record<string, unknown> = {}) {
    tela = m.montarTela(h(qual, { concluir, ...props }))
    await andar()
  }
  async function escrever(campo: string, valor: string) {
    tela.escrever(tela.campo(campo), valor)
    await andar()
  }
  async function segurarEnter(campo: string) {
    tela.enter(tela.campo(campo))
    await andar()
    for (let i = 0; i < 5; i++) {
      tela.enter(tela.campo(campo), { segurada: true })
      await andar()
    }
  }
  const valorDe = (campo: string) => tela.campo(campo).props.value

  describe('a transferência entre contas', () => {
    beforeEach(async () => {
      await abrir(m.Transferencias, { somenteLeitura: false })
      await escrever('Descrição', 'Depósito fictício')
      await escrever('Valor (R$)', '150,00')
    })

    it('gravada, uma transferência só; o valor e a descrição ficam em branco e a tela diz que gravou', async () => {
      await segurarEnter('Valor (R$)')
      assert.deepEqual(gravou, ['rpc/transferir'])
      assert.deepEqual(retorno, { erro: null, sucesso: 'Transferência registrada.' })
      assert.deepEqual([valorDe('Valor (R$)'), valorDe('Descrição')], ['', ''])
    })

    it('recusada, o que foi digitado continua lá', async () => {
      recusa = true
      tela.enter(tela.campo('Valor (R$)'))
      await andar()
      assert.equal(retorno?.erro, 'O banco recusou (de mentira).')
      assert.deepEqual([valorDe('Valor (R$)'), valorDe('Descrição')], ['150,00', 'Depósito fictício'])
    })
  })

  const formularios: { nome: string; campo: string; grava: string; abre: () => Promise<void> }[] = [
    { nome: 'cancelar um lançamento', campo: 'Motivo *', grava: 'rpc/cancelar_lancamento', abre: () => abrir(m.ExtratoCaixa, { pessoaId: 'p-ficticia', perfis: ['tesouraria'], igrejasEmQueSouParte: [], somenteLeitura: false }) },
    { nome: 'ajustar o saldo inicial', campo: 'Saldo inicial (R$)', grava: 'rpc/alterar_conta', abre: () => abrir(m.ContasECategorias) },
    { nome: 'criar uma categoria', campo: 'Nova categoria', grava: 'categorias_financeiras', abre: () => abrir(m.ContasECategorias) },
    { nome: 'salvar os vencimentos', campo: 'Dia do mês (mensalidade)', grava: 'config_financeiro', abre: () => abrir(m.Vencimentos, { podeEditar: true }) },
    { nome: 'recusar um pagamento informado', campo: 'Motivo *', grava: 'rpc/analisar_informe', abre: async () => {
      await abrir(m.ComprovantesParaConferir, { pessoaId: 'p-ficticia' })
      tela.clicar(tela.botao('Recusar'))
      await andar()
    } },
    { nome: 'recusar uma despesa', campo: 'Motivo *', grava: 'rpc/autorizar_despesa', abre: async () => {
      await abrir(m.DespesasEsperando, { pessoaId: 'p-ficticia', podeAutorizar: true })
      tela.clicar(tela.botao('Recusar'))
      await andar()
    } },
    { nome: 'receber o pagamento de um modelo exclusivo', campo: 'Pago em', grava: 'rpc/receber_pagamento_exclusivo', abre: () => abrir(m.ModelosExclusivosNoCaixa, { igrejasEmQueSouParte: [] }) },
    { nome: 'desfazer o pagamento de um modelo exclusivo', campo: 'Motivo para desfazer', grava: 'rpc/desfazer_pagamento_exclusivo', abre: () => abrir(m.ModelosExclusivosNoCaixa, { igrejasEmQueSouParte: [] }) },
  ]
  for (const { nome, campo, grava, abre } of formularios) {
    it(`${nome}: segurado no campo "${campo}", grava uma vez e a tela diz que gravou`, async () => {
      await abre()
      if (campo.startsWith('Motivo') || campo === 'Nova categoria') await escrever(campo, 'Texto fictício')
      await segurarEnter(campo)
      assert.deepEqual(gravou, [grava])
      assert.ok(retorno === null || retorno.erro === null, String(retorno?.erro))
    })
  }

  describe('o pagamento recebido de um ministro', () => {
    beforeEach(async () => {
      // com um comprovante esperando, a linha leva para os Comprovantes, sem este formulário
      leituras.informes_pagamento = []
      const numeros = { exercicio: 2026, contribuicoes: { previsto: 0, recebido: 0, em_aberto: 0 } }
      await abrir(m.PainelContribuicoes, { pessoaId: 'p-ficticia', opera: true, renovarNumeros() {}, lerNumeros: async () => ({ dados: numeros, erro: null }) })
      tela.clicar(tela.botoes('Registrar pagamento recebido')[0])
      await andar()
      const [escolha] = tela.achar((n) => n.tipo === 'select' && n.props.required === true)
      tela.escrever(escolha, 'b1')
      await andar()
    })

    it('registrar: segurado no campo "Observação", grava uma vez', async () => {
      await segurarEnter('Observação')
      assert.deepEqual(gravou, ['rpc/registrar_pagamento'])
    })

    it('cancelar a contribuição: segurado no campo "Motivo", grava uma vez', async () => {
      await escrever('Motivo *', 'Texto fictício')
      await segurarEnter('Motivo *')
      assert.deepEqual(gravou, ['rpc/cancelar_cobranca'])
    })
  })

  // a confirmação fecha mudando o endereço, e continua na tela um instante depois de gravar: era quando repetia
  const confirmacoes: { nome: string; tela: 'CobrancasDoAno' | 'ReajustarCobrancas'; search: string; grava: string }[] = [
    { nome: 'liberar a cobrança', tela: 'CobrancasDoAno', search: '?liberar=1', grava: 'rpc/liberar_cobranca_automatica' },
    { nome: 'reajustar as cobranças em aberto', tela: 'ReajustarCobrancas', search: '?exercicio=2026&valor=2027-01-01&a-partir-de=2027-01-01&confirmar=1', grava: 'rpc/reajustar_cobrancas' },
  ]
  for (const { nome, tela: qual, search, grava } of confirmacoes) {
    it(`${nome}: segurado no "Conferi", grava uma vez`, async () => {
      window.location.search = search
      await abrir(m[qual], { perfis: ['tesouraria'], somenteLeitura: false })
      const conferi = () => tela.achar((n) => n.tipo === 'input' && n.props.type === 'checkbox')[0]
      ;(conferi().props.onChange as (e: unknown) => void)({ target: { checked: true } })
      await andar()
      tela.enter(conferi())
      await andar()
      for (let i = 0; i < 5; i++) {
        tela.enter(conferi(), { segurada: true })
        await andar()
      }
      assert.deepEqual(gravou, [grava])
    })
  }
})
