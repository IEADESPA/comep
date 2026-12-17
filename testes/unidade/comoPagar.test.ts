// "Como pagar" (issue #182, tela 10.9 da rodada 38, aprovada em 27/11/2026): o ministro vê a chave PIX com o QR, a conta e o
// pagamento em dinheiro. Copiar leva a chave como o PIX a guarda; sem chave e sem conta, a página diz que ainda não foram
// informadas e a quem perguntar; e a busca que falhou não vira "não informada". O teste monta a tela e o cliente de verdade,
// com um servidor e um React de mentira (apoio/reactDeMentira.ts). Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, describe, it } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import { encode } from 'uqr'
import type { ValorSessao } from '../../src/estado/contexto.ts'
import { NAO_FOI_POSSIVEL } from '../../src/utilitarios/mensagemDeErro.ts'
import { codigoPix } from '../../src/utilitarios/pix.ts'
import { montar } from './apoio/montar.ts'
import type { montarTela } from './apoio/reactDeMentira.ts'

type Modulo = { ComoPagar: ComponentType; ContextoSessao: { valor: ValorSessao | null }; montarTela: typeof montarTela }

const PAGAMENTO = '/rest/v1/dados_pagamento'
const VALORES = '/rest/v1/vw_valores_vigentes'
const PIX = { pix_tipo: 'cnpj', pix_chave: '11222333000181', pix_nome: 'COMEP fictício' }
const CONTA = { banco: 'Banco Exemplo (000)', agencia: '0000', conta: '00000-0' }
const SEM_PIX = { pix_tipo: null, pix_chave: null, pix_nome: null }
const SEM_CONTA = { banco: null, agencia: null, conta: null }
const associado = { pessoa_id: 'p-ficticia', categoria_contribuicao: 'nao_presidente', em_dia: true, jubilado: false, cobrancas_vencidas: 0, valor_vencido: 0 }
const valor = (tipo: string, quanto: number) => ({ id: `v-${tipo}`, categoria: 'nao_presidente', tipo, valor: quanto, vigente_desde: '2026-12-03' })

describe('Como pagar (#182)', () => {
  let m: Modulo
  let tela: ReturnType<typeof montarTela>
  const fetchDeVerdade = globalThis.fetch
  let respostas: Record<string, unknown>
  let comErro: string[]
  let copiado: string[]
  let copiaFalha: boolean

  before(async () => {
    globalThis.fetch = (async (endereco: RequestInfo | URL) => {
      const { pathname: caminho } = new URL(String(endereco))
      const json = (dados: unknown, status = 200) => new Response(JSON.stringify(dados), { status, headers: { 'content-type': 'application/json' } })
      return comErro.includes(caminho) ? json({ code: 'XX000', message: 'falha de mentira' }, 500) : json(respostas[caminho] ?? [])
    }) as typeof fetch
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (texto: string) => {
          if (copiaFalha) throw new Error('sem permissão')
          copiado.push(texto)
        },
      },
    })
    m = await montar<Modulo>(
      'como-pagar',
      `export { ComoPagar } from './src/telas/financeiro/ComoPagar'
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
    Reflect.deleteProperty(navigator, 'clipboard')
  })
  beforeEach(() => {
    comErro = []
    copiado = []
    copiaFalha = false
    respostas = {
      [PAGAMENTO]: [{ ...PIX, ...CONTA }],
      '/rest/v1/vw_situacao_contribuicao': [associado],
      [VALORES]: [valor('mensal', 20), valor('anual', 200)],
      '/rest/v1/config_financeiro': { dia_vencimento_mensal: 10, dia_vencimento_anual: 30 },
    }
  })
  afterEach(() => tela.desmontar())

  const andar = async () => {
    for (let i = 0; i < 30; i++) await new Promise<void>((pronto) => setImmediate(pronto))
  }
  async function abrir() {
    tela = m.montarTela(h(m.ComoPagar))
    await andar()
  }
  const copias = () => tela.achar((n) => n.tipo === 'button' && JSON.stringify(n.filhos).includes('Copiar'))
  const qr = () => tela.achar((n) => n.tipo === 'svg' && String(n.props['aria-label']).startsWith('QR'))
  const NAO_INFORMADA = 'A chave PIX e a conta do COMEP ainda não foram informadas.'

  it('a chave com o nome do tipo, o QR, a conta e o dinheiro', async () => {
    await abrir()
    for (const parte of ['Mensalidade de R$ 20,00 · vence no dia 10', 'A chave (CNPJ)11.222.333/0001-81', 'Em nome de COMEP fictício.', 'Banco Exemplo (000)', '0000', '00000-0', 'Com a tesouraria, nas reuniões mensais.']) {
      assert.ok(tela.texto().includes(parte), `${parte} — ${tela.texto()}`)
    }
    assert.ok(!tela.texto().includes(NAO_INFORMADA))
    assert.doesNotMatch(tela.texto(), /tela 10/)
  })

  it('o QR é o código do PIX desta chave', async () => {
    await abrir()
    const { data } = encode(codigoPix(PIX.pix_chave, PIX.pix_nome), { ecc: 'M', border: 2 })
    const desenho = data.flatMap((linha, y) => linha.flatMap((escuro, x) => (escuro ? [`M${x} ${y}h1v1h-1z`] : []))).join('')
    assert.equal(qr().length, 1)
    assert.ok(JSON.stringify(qr()[0].filhos).includes(desenho))
  })

  it('"Copiar" leva a chave como o PIX a guarda, e cada parte da conta; diz o que copiou', async () => {
    respostas[PAGAMENTO] = [{ pix_tipo: 'telefone', pix_chave: '+5594900000000', pix_nome: 'COMEP fictício', ...CONTA }]
    await abrir()
    assert.ok(tela.texto().includes('A chave (Telefone)(94) 90000-0000'), tela.texto())
    const linhas = () => tela.achar((n) => n.tipo === 'button' && /Copia(r|do)/.test(JSON.stringify(n.filhos)))
    assert.equal(linhas().length, 4)
    for (const i of [0, 1, 2, 3]) {
      tela.tocar(linhas()[i])
      await andar()
      assert.deepEqual(linhas().map((n) => JSON.stringify(n.filhos).includes('Copiado')), [0, 1, 2, 3].map((n) => n === i), 'só o último diz "Copiado"')
    }
    assert.deepEqual(copiado, ['+5594900000000', 'Banco Exemplo (000)', '0000', '00000-0'])
  })

  it('não deu para copiar: diz como fazer, e não "Copiado"', async () => {
    copiaFalha = true
    await abrir()
    tela.tocar(copias()[0])
    await andar()
    assert.ok(tela.texto().includes('11.222.333/0001-81Não deu para copiar.'), 'o erro fica na linha: ' + tela.texto())
    assert.ok(!tela.texto().includes('Copiado'), tela.texto())
  })

  it('sem chave e sem conta: diz que ainda não foram informadas e a quem perguntar; o dinheiro continua', async () => {
    respostas[PAGAMENTO] = [{ ...SEM_PIX, ...SEM_CONTA }]
    await abrir()
    assert.ok(tela.texto().includes(`${NAO_INFORMADA} Pergunte à tesouraria como pagar`), tela.texto())
    assert.ok(tela.texto().includes('Com a tesouraria, nas reuniões mensais.'), tela.texto())
    assert.equal(copias().length + qr().length, 0)
  })

  it('só o PIX ou só a conta: mostra o que há', async () => {
    respostas[PAGAMENTO] = [{ ...PIX, ...SEM_CONTA }]
    await abrir()
    assert.equal(copias().length, 1)
    assert.ok(!tela.texto().includes('Depósito ou transferência') && !tela.texto().includes(NAO_INFORMADA), tela.texto())
    tela.desmontar()
    respostas[PAGAMENTO] = [{ ...SEM_PIX, ...CONTA }]
    await abrir()
    assert.equal(copias().length, 3)
    assert.equal(qr().length, 0)
    assert.ok(!tela.texto().includes('Em nome de') && !tela.texto().includes(NAO_INFORMADA), tela.texto())
  })

  it('a busca falhou: o erro com o "Tentar de novo", e não "ainda não foram informadas"', async () => {
    comErro = [PAGAMENTO]
    await abrir()
    assert.ok(tela.texto().includes(NAO_FOI_POSSIVEL) && !tela.texto().includes(NAO_INFORMADA), tela.texto())
    comErro = []
    tela.tocar(tela.botao('Tentar de novo'))
    await andar()
    assert.ok(tela.texto().includes('11.222.333/0001-81'), tela.texto())
  })

  it('quem ainda não é associado: o mesmo aviso de Minhas mensalidades', async () => {
    respostas['/rest/v1/vw_situacao_contribuicao'] = []
    respostas[PAGAMENTO] = [] // o banco não mostra a linha
    await abrir()
    assert.ok(tela.texto().includes('Você ainda não é associado'), tela.texto())
  })

  describe('quanto a pessoa paga, embaixo do título', () => {
    const sub = () => tela.achar((n) => String(n.props.className).includes('sub-tela')).map((n) => JSON.stringify(n.filhos)).join('').replaceAll('\u00a0', ' ')

    it('no plano anual, a anuidade', async () => {
      respostas['/rest/v1/planos_contribuicao'] = [{ tipo: 'anual' }]
      await abrir()
      assert.ok(sub().includes('Anuidade de R$ 200,00'), sub())
    })

    it('o isento (R$ 0,00, jubilado) e a categoria sem valor: nada', async () => {
      for (const muda of [{ [VALORES]: [valor('mensal', 0)] }, { [VALORES]: [] }, { '/rest/v1/vw_situacao_contribuicao': [{ ...associado, jubilado: true }] }]) {
        Object.assign(respostas, muda)
        await abrir()
        assert.equal(sub(), '')
        assert.ok(tela.texto().includes('11.222.333/0001-81'), tela.texto())
        tela.desmontar()
      }
    })

    it('o valor não carregou: avisa, e a chave continua na tela', async () => {
      comErro = [VALORES]
      await abrir()
      assert.ok(tela.texto().includes('Não carregou: o valor da mensalidade.'), tela.texto())
      assert.ok(tela.texto().includes('11.222.333/0001-81'), tela.texto())
    })
  })
})
