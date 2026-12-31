// O Enter segurado num campo grava uma vez só no Financeiro (issue #260, 29/12/2026): a tecla se repete sozinha, e cada
// repetição enviava de novo o formulário que continua na tela depois de gravar (a transferência entre contas saía várias
// vezes). O teste monta as telas com um servidor que aceita e um React de mentira (apoio/reactDeMentira.ts). Os formulários
// que se fecham ou se limpam ao gravar ficam na prova do navegador; com a resposta perdida (o banco grava e a tela não fica
// sabendo), eles também repetiam. E o Enter apertado de novo depois de gravar não manda o mesmo outra vez: só depois de mudar um
// campo, ou se o banco recusou. No fim, a conferência de todos os formulários do Financeiro, lidos do código: o que não tem a
// proteção derruba o teste, a não ser as exceções, com o motivo (#265). Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { after, afterEach, before, beforeEach, describe, it } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import { parseAst } from 'rolldown/parseAst'
import type { ValorSessao } from '../../src/estado/contexto.ts'
import { hojeIso } from '../../src/utilitarios/formatos.ts'
import { montar } from './apoio/montar.ts'
import type { montarTela } from './apoio/reactDeMentira.ts'

type Concluir = (r: { erro: string | null }, sucesso: string) => boolean
type Tela = ComponentType<Record<string, unknown>>
type Modulo = Record<
  'CobrancasDoAno' | 'ReajustarCobrancas' | 'Transferencias' | 'ExtratoCaixa' | 'ContasECategorias' | 'Vencimentos' | 'ComprovantesParaConferir' | 'DespesasEsperando' | 'PlanoAnual' | 'DetalheEvento' | 'QuemRecebe' | 'PainelContribuicoes' | 'ModelosExclusivosNoCaixa' | 'OrcamentoPorCategoria' | 'PrestacaoExercicio' | 'MinhasMensalidades' | 'Valores' | 'TaxaInscricao',
  Tela
> & { montarTela: typeof montarTela; ContextoSessao: { valor: ValorSessao | null } }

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
  // o endereço de mentira não traz o id: o evento e o modelo da credencial ficam com o id em branco
  eventos: [{ id: '', tipo: 'evento', titulo: 'Evento fictício', situacao: 'publicado', inicio: '2027-01-10T19:00:00Z', fim: null, inscricao: false, orcamento: 100, orcamento_aprovado_em: '2026-12-01' }],
  'rpc/financas_do_evento': { receitas: 0, despesas: 0, aguardando: 0 },
  'rpc/painel_modelos': { modelos: [modelo('a pagar', false), modelo('pago', true)] },
}
const GRAVAM = /^rpc\/(transferir|lancar|salvar_atividade_plano|lancar_no_evento|cancelar_lancamento|alterar_conta|analisar_informe|autorizar_despesa|cancelar_cobranca|registrar_pagamento|liberar_cobranca_automatica|reajustar_cobrancas|receber_pagamento_exclusivo|desfazer_pagamento_exclusivo|aprovar_orcamento|assembleia_balanco|criar_conta|definir_taxa_inscricao|informar_assembleia_dos_valores|informar_pagamento)$/

describe('o Enter segurado no Financeiro grava uma vez só (#260)', () => {
  let m: Modulo
  let tela: ReturnType<typeof montarTela>
  let gravou: string[]
  let recusa: boolean
  /** o banco grava a primeira, e a resposta não chega */
  let cai: boolean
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
       export { ContasECategorias, TaxaInscricao, Valores, Vencimentos } from './src/telas/financeiro/ConfigFinanceiro'
       export { ComprovantesParaConferir } from './src/telas/financeiro/Comprovantes'
       export { DespesasEsperando } from './src/telas/financeiro/Despesas'
       export { PainelContribuicoes } from './src/telas/financeiro/Contribuicoes'
       export { ModelosExclusivosNoCaixa } from './src/telas/financeiro/ModelosExclusivos'
       export { CobrancasDoAno } from './src/telas/financeiro/CobrancasDoAno'
       export { ReajustarCobrancas } from './src/telas/financeiro/ReajustarCobrancas'
       export { MinhasMensalidades } from './src/telas/financeiro/MinhasMensalidades'
       export { OrcamentoPorCategoria, PlanoAnual } from './src/telas/financeiro/Orcamento'
       export { PrestacaoExercicio } from './src/telas/financeiro/PrestacaoContas'
       export { DetalheEvento } from './src/telas/eventos/Eventos'
       export { QuemRecebe } from './src/telas/credencial/Modelos'
       export { ContextoSessao } from './src/estado/contexto'
       export { montarTela } from 'react'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' },
      { react: 'testes/unidade/apoio/reactDeMentira.ts', 'react-router': 'testes/unidade/apoio/semEndereco.ts', 'src/componentes/CartaoCredencial.tsx': 'testes/unidade/apoio/semCartaoCredencial.ts' },
    )
    m.ContextoSessao.valor = {
      estado: { situacao: 'logado', sessao: { usuarioId: 'u-ficticio', email: 'tesouraria@exemplo.invalido' } as never, conta: { tipo: 'ok', conta: { pessoaId: 'p-ficticia', nome: 'Pr. Tesoureiro Fictício', perfis: ['tesouraria'], igrejasEmQueSouParte: [] } } },
      sair: async () => {},
      saindo: false,
      recarregarConta: () => {},
    }
    Object.assign(globalThis, { window: { setTimeout, clearTimeout, location: { origin: 'https://exemplo.invalido', search: '' }, scrollTo() {}, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) } })
    globalThis.fetch = (async (endereco: RequestInfo | URL, init?: RequestInit) => {
      const caminho = new URL(String(endereco)).pathname.replace('/rest/v1/', '')
      const responder = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } })
      if (GRAVAM.test(caminho) || init?.method === 'PATCH' || (init?.method === 'POST' && !caminho.startsWith('rpc/'))) {
        gravou.push(caminho)
        if (cai && gravou.length === 1) throw new TypeError('Failed to fetch')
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
    cai = false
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
  /** Cinco toques de Enter, um depois do outro, com a tecla solta entre eles. */
  async function apertarDeNovo(campo: string) {
    for (let i = 0; i < 5; i++) {
      tela.enter(tela.campo(campo))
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
  const preencher = async (campo: string) => {
    if (campo.startsWith('Motivo') || campo === 'Nova categoria') await escrever(campo, 'Texto fictício')
  }
  for (const { nome, campo, grava, abre } of formularios) {
    it(`${nome}: segurado no campo "${campo}", grava uma vez e a tela diz que gravou`, async () => {
      await abre()
      await preencher(campo)
      await segurarEnter(campo)
      assert.deepEqual(gravou, [grava])
      assert.ok(retorno === null || retorno.erro === null, String(retorno?.erro))
    })
  }

  // a categoria nova fica em branco depois de gravar, e o navegador não envia o campo obrigatório em branco
  for (const { nome, campo, grava, abre } of formularios.filter((f) => f.campo !== 'Nova categoria')) {
    it(`${nome}: gravado, o Enter apertado de novo não manda outra vez; mudou um campo, manda`, async () => {
      await abre()
      await preencher(campo)
      await apertarDeNovo(campo)
      assert.deepEqual(gravou, [grava])
      await escrever(campo, String(valorDe(campo) ?? '20'))
      await apertarDeNovo(campo)
      assert.deepEqual(gravou, [grava, grava])
    })

    it(`${nome}: recusado, a tecla segurada não manda outra vez; apertada de novo, manda`, async () => {
      recusa = true
      await abre()
      await preencher(campo)
      await segurarEnter(campo)
      assert.equal(gravou.length, 1)
      await apertarDeNovo(campo)
      assert.equal(gravou.length, 6)
    })
  }

  it('ajustar o saldo inicial: o campo mudado enquanto grava vale para o próximo envio', async () => {
    await abrir(m.ContasECategorias)
    tela.enter(tela.campo('Saldo inicial (R$)'))
    tela.escrever(tela.campo('Saldo inicial (R$)'), '20,00')
    await andar()
    await apertarDeNovo('Saldo inicial (R$)')
    assert.equal(gravou.length, 2)
  })

  it('receber o pagamento de um modelo exclusivo: o Enter apertado de novo não apaga a faixa do recibo', async () => {
    leituras.recibos = [{ id: 'r1', ano: 2026, numero: 7, origem: 'modelo_exclusivo', nome: 'Igreja Fictícia', valor: 300, forma: 'PIX', situacao: 'valido', modelo_id: 'a pagar' }]
    await abrir(m.ModelosExclusivosNoCaixa, { igrejasEmQueSouParte: [] })
    await apertarDeNovo('Pago em')
    assert.match(tela.texto(), /saiu o recibo nº 0007\/2026/)
  })

  // a resposta que não chega: a tela diz que caiu, o formulário continua na tela, e a tecla ainda segurada mandava de novo
  const semResposta: { nome: string; campo: string; grava: string; abre: () => Promise<void> }[] = [
    ...(['entrada', 'despesa'] as const).map((tipo) => ({ nome: `lançar uma ${tipo}`, campo: 'Valor (R$)', grava: 'rpc/lancar', abre: async () => {
      await abrir(m.ExtratoCaixa, { pessoaId: 'p-ficticia', perfis: ['tesouraria'], igrejasEmQueSouParte: [], somenteLeitura: false })
      tela.clicar(tela.botao(tipo === 'entrada' ? '+ Lançar entrada' : '− Lançar despesa'))
      await andar()
      await escrever('Valor (R$)', '50,00')
    } })),
    { nome: 'pôr uma atividade no plano', campo: 'O que é *', grava: 'rpc/salvar_atividade_plano', abre: async () => {
      await abrir(m.PlanoAnual, { perfis: ['tesouraria'] })
      await escrever('O que é *', 'Atividade fictícia')
    } },
    { nome: 'lançar no evento', campo: 'Valor (R$) *', grava: 'rpc/lancar_no_evento', abre: async () => {
      await abrir(m.DetalheEvento)
      await escrever('Valor (R$) *', '50,00')
    } },
    { nome: 'receber o pagamento, na Credencial', campo: 'Pago em', grava: 'rpc/receber_pagamento_exclusivo', abre: async () => {
      leituras['rpc/painel_modelos'] = { associados: 0, modelos: [{ ...modelo('', false), prioridade: 1, em_uso: true, regra: { modo: 'todas', condicoes: [] } }] }
      await abrir(m.QuemRecebe)
    } },
    { nome: 'desfazer o pagamento, na Credencial', campo: 'Motivo para desfazer', grava: 'rpc/desfazer_pagamento_exclusivo', abre: async () => {
      leituras['rpc/painel_modelos'] = { associados: 0, modelos: [{ ...modelo('', true), prioridade: 1, em_uso: true, regra: { modo: 'todas', condicoes: [] } }] }
      await abrir(m.QuemRecebe)
      await escrever('Motivo para desfazer', 'Texto fictício')
    } },
  ]
  for (const { nome, campo, grava, abre } of semResposta) {
    it(`${nome}: o banco gravou e a resposta não chegou, a tecla segurada não manda outra vez`, async () => {
      cai = true
      await abre()
      await segurarEnter(campo)
      assert.deepEqual(gravou, [grava])
    })
  }

  // os que se fecham ou se limpam ao gravar: recusados ou sem resposta, continuam na tela, e a tecla segurada repetia (#265)
  const dia = '2026-12-20T12:00:00Z'
  const semNumeros = { exercicio: 2026, entradas: [], saidas: [], total_entradas: 0, total_saidas: 0, contas: [], transferencias: 0, despesas_aguardando: { quantidade: 0, total: 0 }, contribuicoes: { previsto: 0, recebido: 0, em_aberto: 0, vencido: 0 }, encerrado: true, calculado_em: dia }
  const seFecham: { nome: string; campo: string; grava: string; abre: () => Promise<void> }[] = [
    { nome: 'registrar a aprovação do orçamento', campo: 'Ata *', grava: 'rpc/aprovar_orcamento', abre: async () => {
      leituras['rpc/resumo_exercicio'] = semNumeros
      leituras.orcamentos = { id: 'o1', exercicio: 2026, plano_trabalho: null, aprovado_em_assembleia: null, ata: null, enviado_em: dia, enviado_por: null, encontro: null, itens: [], atividades: [] }
      await abrir(m.OrcamentoPorCategoria, { perfis: ['presidencia'] })
      tela.tocar(tela.botao('Registrar a aprovação da assembleia'))
      await andar()
    } },
    { nome: 'registrar a decisão da assembleia sobre o balanço', campo: 'Ata *', grava: 'rpc/assembleia_balanco', abre: async () => {
      leituras['rpc/resumo_exercicio'] = semNumeros
      leituras.balancos = [{ id: 'ba1', exercicio: 2026, situacao: 'aguardando_assembleia', resumo: semNumeros, fechado_em: dia, analisado_em: dia, parecer: 'favoravel', parecer_em: dia }]
      await abrir(m.PrestacaoExercicio, { perfis: ['presidencia'], pessoaId: 'p-ficticia' })
    } },
    { nome: 'informar um pagamento, em Minhas mensalidades', campo: 'Observação', grava: 'rpc/informar_pagamento', abre: async () => {
      leituras['rpc/situacao_contribuicao_de'] = { pessoa_id: 'p-ficticia', jubilado: false, cobrancas_vencidas: 1, valor_vencido: 20, em_dia: false, categoria_contribuicao: 'nao_presidente' }
      leituras['rpc/meus_reajustes'] = { reajustes: [], cobrancas: {} }
      await abrir(m.MinhasMensalidades)
      const [marcar] = tela.achar((n) => n.tipo === 'input' && n.props.type === 'checkbox')
      ;(marcar.props.onChange as (e: unknown) => void)({ target: { checked: true } })
      const [forma] = tela.achar((n) => n.tipo === 'select' && n.props.value === 'PIX')
      tela.escrever(forma, 'Dinheiro')
      await andar()
    } },
    { nome: 'informar a assembleia dos valores', campo: 'Ata', grava: 'rpc/informar_assembleia_dos_valores', abre: async () => {
      leituras.valores_contribuicao = [{ id: 'v1', categoria: 'nao_presidente', tipo: 'mensal', valor: 20, vigente_desde: '2026-04-01', aprovado_em_assembleia: null, ata: null, observacao: null }]
      await abrir(m.Valores, { podeEditar: true, aoMudar() {} })
    } },
    { nome: 'lançar um valor da contribuição', campo: 'Valor (R$)', grava: 'valores_contribuicao', abre: () => abrir(m.Valores, { podeEditar: true, aoMudar() {} }) },
    { nome: 'personalizar a taxa de inscrição', campo: 'Valor da taxa (R$)', grava: 'rpc/definir_taxa_inscricao', abre: async () => {
      leituras.config_financeiro = { prazo_taxa_inscricao: 30 }
      await abrir(m.TaxaInscricao, { podeEditar: true, aoMudar() {} })
    } },
    { nome: 'criar uma conta', campo: 'Nova conta', grava: 'rpc/criar_conta', abre: () => abrir(m.ContasECategorias) },
  ]
  for (const { nome, campo, grava, abre } of seFecham) {
    for (const banco of ['aceita', 'recusa', 'não responde'] as const) {
      it(`${nome}: o banco ${banco}, a tecla segurada no campo "${campo}" manda uma vez só`, async () => {
        recusa = banco === 'recusa'
        cai = banco === 'não responde'
        await abre()
        await escrever(campo, campo.startsWith('Valor') ? '20,00' : 'Texto fictício')
        tela.enter(tela.campo(campo))
        await andar()
        const naTela = () => tela.achar((n) => n.tipo === 'label' && n.filhos.some((f) => typeof f === 'string' && f.trim().startsWith(campo))).length > 0
        for (let i = 0; i < 5 && naTela(); i++) {
          // em branco e obrigatório, o navegador não envia
          if (tela.campo(campo).props.required && valorDe(campo) === '') break
          tela.enter(tela.campo(campo), { segurada: true })
          await andar()
        }
        assert.deepEqual(gravou, [grava])
        if (banco === 'aceita') return
        // a tecla solta e apertada de novo tenta outra vez
        tela.enter(tela.campo(campo))
        await andar()
        assert.deepEqual(gravou, [grava, grava])
      })
    }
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

    it('cancelar a contribuição: gravada, o Enter apertado de novo não manda outra vez; escolhida outra contribuição, manda', async () => {
      await escrever('Motivo *', 'Texto fictício')
      await apertarDeNovo('Motivo *')
      assert.deepEqual(gravou, ['rpc/cancelar_cobranca'])
      const [escolha] = tela.achar((n) => n.tipo === 'select' && n.props.required === true)
      tela.escrever(escolha, 'b1')
      await andar()
      await apertarDeNovo('Motivo *')
      assert.deepEqual(gravou, ['rpc/cancelar_cobranca', 'rpc/cancelar_cobranca'])
    })

    it('cancelar a contribuição: recusada, a tecla segurada não manda outra vez; apertada de novo, manda', async () => {
      recusa = true
      await escrever('Motivo *', 'Texto fictício')
      await segurarEnter('Motivo *')
      assert.equal(gravou.length, 1)
      await apertarDeNovo('Motivo *')
      assert.equal(gravou.length, 6)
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

describe('todo formulário do Financeiro que grava para a tecla Enter segurada (#265)', () => {
  // Medido no Edge em 30/12/2026: a tecla segurada envia de novo no campo de uma linha, na data e na caixa de marcar; no texto
  // de várias linhas ela pula linha, na lista de escolha não envia, e o botão se desliga enquanto envia.
  const SEM_CAMPO = 'só tem texto de várias linhas ou lista de escolha: a tecla segurada não envia'
  const EXCECOES: Record<string, string> = {
    'ConferirRecibo.tsx: Conferir': 'não grava: só abre o recibo do código digitado',
    'Orcamento.tsx: Mandar para a assembleia': SEM_CAMPO,
    'Orcamento.tsx: Apresentação do plano': SEM_CAMPO,
    'PrestacaoContas.tsx: Devolver': SEM_CAMPO,
    'PrestacaoContas.tsx: Fechar o exercício': SEM_CAMPO,
    'PrestacaoContas.tsx: Análise da diretoria': SEM_CAMPO,
  }

  type No = { type: string; [chave: string]: unknown }
  const todos = (no: No): No[] => [no, ...Object.values(no).flat().filter((v): v is No => typeof (v as No | null)?.type === 'string').flatMap(todos)]
  const nomeDe = (no: unknown) => (no as { name?: string } | null | undefined)?.name
  const elementos = (no: No) => todos(no).filter((n) => n.type === 'JSXOpeningElement')
  const atributos = (abertura: No) => abertura.attributes as No[]

  /** Os <form> de um arquivo sem a proteção: o nome (o aria-label ou o texto do botão) e o que há dentro que a tecla envia. */
  function semProtecao(arquivo: string, codigo: string) {
    const nos = todos(parseAst(codigo, { lang: 'tsx' }) as unknown as No)
    // const [enviando, formulario] = useFormularioUmaVez()
    const doGancho = nos
      .filter((n) => n.type === 'VariableDeclarator' && nomeDe((n.init as No | null)?.callee) === 'useFormularioUmaVez')
      .map((n) => nomeDe((n.id as { elements: unknown[] }).elements[1]))
    return nos
      .filter((n) => n.type === 'JSXElement' && nomeDe((n.openingElement as No).name) === 'form')
      .filter((form) => !atributos(form.openingElement as No).some((a) =>
        a.type === 'JSXSpreadAttribute'
          ? doGancho.includes(nomeDe((a.argument as No).callee))
          : nomeDe(a.name) === 'onKeyDown' && nomeDe((a.value as No).expression) === 'semEnterSegurado'))
      .map((form) => {
        const rotulo = atributos(form.openingElement as No).find((a) => nomeDe(a.name) === 'aria-label')?.value as No | undefined
        const botao = todos(form).filter((n) => n.type === 'JSXElement' && nomeDe((n.openingElement as No).name) === 'button').at(-1)
        const nome = rotulo?.value ?? (botao && todos(botao).filter((n) => n.type === 'JSXText').map((n) => String(n.value).trim()).join(''))
        // o campo de uma linha, ou uma peça do projeto, que pode ter um dentro
        const campos = elementos(form).map((n) => nomeDe(n.name) ?? 'peça').filter((n) => n === 'input' || /^[A-Z]|^peça$/.test(n))
        return { qual: `${arquivo}: ${nome || `linha ${codigo.slice(0, form.start as number).split('\n').length}`}`, campos }
      })
  }

  const pasta = new URL('../../src/telas/financeiro/', import.meta.url)
  const soltos = readdirSync(pasta, { recursive: true, encoding: 'utf8' })
    .filter((arquivo) => arquivo.endsWith('.tsx'))
    .flatMap((arquivo) => semProtecao(arquivo.replaceAll('\\', '/'), readFileSync(new URL(arquivo.replaceAll('\\', '/'), pasta), 'utf8')))

  it('sem a proteção, só as exceções: um formulário novo leva o useFormularioUmaVez ou o onKeyDown={semEnterSegurado}', () => {
    assert.deepEqual(soltos.map((f) => f.qual).sort(), Object.keys(EXCECOES).sort())
  })

  it('a exceção por não ter campo de uma linha continua sem nenhum', () => {
    assert.deepEqual(soltos.filter((f) => EXCECOES[f.qual] === SEM_CAMPO && f.campos.length > 0), [])
  })

  it('a conferência acusa o formulário novo sem a proteção, e só ele', () => {
    const tela = (protecao: string) => `function Nova() {
      const [enviando, enviar] = useFormularioUmaVez()
      return <form ${protecao}><label>Valor <input required /></label><button type="submit" disabled={enviando}>Gravar</button></form>
    }`
    assert.deepEqual(semProtecao('Nova.tsx', tela('onSubmit={gravar}')), [{ qual: 'Nova.tsx: Gravar', campos: ['input'] }])
    assert.deepEqual(semProtecao('Nova.tsx', tela('{...outraCoisa(gravar)}')).length, 1)
    assert.deepEqual(semProtecao('Nova.tsx', tela('{...enviar(gravar)}')), [])
    assert.deepEqual(semProtecao('Nova.tsx', tela('onKeyDown={semEnterSegurado} onSubmit={gravar}')), [])
  })
})
