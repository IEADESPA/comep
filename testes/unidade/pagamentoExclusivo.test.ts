// O pagamento do modelo exclusivo da credencial nas telas (issue #173): quem preside a igreja que paga, ou tem o acesso
// "Recibos" dela, vê no lugar do botão por que não registra nem desfaz (o texto da recusa do banco, o mesmo das
// contribuições). São três telas: Caixa › Modelos exclusivos, o extrato do Caixa e Credenciais › Modelos.
// No extrato, também a contribuição da própria pessoa.
// O teste monta as telas e o cliente de verdade (apoio/montar.ts), faz a busca que a tela pede num servidor de mentira e
// desenha a tela com a resposta. Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter, Route, Routes } from 'react-router'
import type { ContextoSessao, ValorSessao } from '../../src/estado/contexto.ts'
import { proximaCarga } from '../../src/utilitarios/carga.ts'
import { hojeIso } from '../../src/utilitarios/formatos.ts'
import type { buscaPedida, cargaPronta } from './apoio/useCarregarDeMentira.ts'
import { montar } from './apoio/montar.ts'

type Telas = {
  Financeiro: ComponentType
  QuemRecebe: ComponentType
  ContextoSessao: typeof ContextoSessao
  buscaPedida: typeof buscaPedida
  cargaPronta: typeof cargaPronta
}

const PORQUE = 'Ninguém registra o próprio pagamento: outra pessoa da tesouraria ou da presidência precisa fazer isso.'
const PORQUE_AO_DESFAZER = 'Ninguém desfaz o próprio pagamento: outra pessoa da tesouraria ou da presidência precisa fazer isso.'
const vezes = (html: string, texto: string) => html.split(texto).length - 1

const modelo = (id: string, igreja: string, pago: boolean) => ({
  id,
  nome: `Modelo ${id}`,
  descricao: null,
  tipo: 'exclusivo',
  prioridade: 1,
  em_uso: true,
  regra: { modo: 'todas', condicoes: [] },
  versao_id: null,
  desenho: null,
  salvo_em: null,
  igreja_id: igreja,
  igreja_nome: `Igreja Fictícia ${igreja}`,
  valor: 300,
  pedido_por: null,
  pedido_por_nome: null,
  pago_em: pago ? hojeIso() : null,
  lancamento_id: pago ? `lancamento-${id}` : null,
  pessoas: 0,
})
const MODELOS = [modelo('meu-a-pagar', 'minha', false), modelo('outro-a-pagar', 'outra', false), modelo('meu-pago', 'minha', true), modelo('outro-pago', 'outra', true)]

const lancamento = (id: string, origem: string, cobranca: string | null = null) => ({
  id,
  conta_id: 'c-banco',
  tipo: 'entrada',
  data: hojeIso(),
  valor: 300,
  descricao: `Entrada ${id}`,
  comprovante_caminho: null,
  transferencia_id: null,
  situacao: 'efetivado',
  motivo: null,
  criado_em: `${hojeIso()}T10:00:00-03:00`,
  conta_nome: 'Banco',
  categoria_nome: 'Modelos exclusivos',
  no_saldo: true,
  cobranca_id: cobranca,
  origem,
  origem_texto: 'de mentira',
  origem_link: null,
})

const recibo = (id: string, numero: number, situacao: 'valido' | 'cancelado') => ({
  id,
  ano: 2026,
  numero,
  origem: 'modelo_exclusivo',
  nome: `Igreja Fictícia do ${id}`,
  valor: 300,
  forma: 'PIX',
  confirmado_em: '2026-12-10T12:00:00Z',
  situacao,
})

describe('o pagamento do modelo exclusivo de uma igreja minha, nas telas (#173)', () => {
  let telas: Telas
  const fetchDeVerdade = globalThis.fetch
  let pedidos: string[]
  let lancamentos: unknown[]
  let recibos: unknown[]
  let buscaDasMinhas: URLSearchParams | null
  /** O caminho que responde com erro. */
  let comErro: string | null

  before(async () => {
    telas = await montar<Telas>(
      'pagamento-exclusivo',
      `export { Financeiro } from './src/telas/financeiro/Financeiro'
       export { QuemRecebe } from './src/telas/credencial/Modelos'
       export { ContextoSessao } from './src/estado/contexto'
       export { buscaPedida, cargaPronta } from './testes/unidade/apoio/useCarregarDeMentira'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' },
      { 'src/estado/useCarregar.ts': 'testes/unidade/apoio/useCarregarDeMentira.ts' },
    )
    globalThis.fetch = ((endereco: RequestInfo | URL) => {
      const caminho = new URL(String(endereco)).pathname.replace('/rest/v1/', '')
      pedidos.push(caminho)
      if (caminho === 'cobrancas') buscaDasMinhas = new URL(String(endereco)).searchParams
      const respostas: Record<string, unknown> = {
        'rpc/painel_modelos': { fim_mandato: null, dias_readequacao: null, associados: 0, modelos: MODELOS },
        recibos,
        cobrancas: [{ id: 'cobranca-minha' }],
        vw_saldos_contas: [],
        categorias_financeiras: [],
        vw_lancamentos: lancamentos,
        'rpc/caixa_no_periodo': { inicio: hojeIso(), fim: hojeIso(), saldo_inicio: 0, saldo_fim: 0, aberturas: [] },
      }
      const corpo = respostas[caminho] ?? { code: 'PGRST000', message: `não previsto no teste: ${caminho}` }
      const status = caminho === comErro ? 500 : caminho in respostas ? 200 : 404
      return Promise.resolve(new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } }))
    }) as typeof fetch
  })
  after(() => {
    globalThis.fetch = fetchDeVerdade
  })
  beforeEach(() => {
    pedidos = []
    lancamentos = []
    recibos = []
    buscaDasMinhas = null
    comErro = null
  })

  /** Abre o endereço como a tesouraria: a tela pede a busca, o servidor de mentira responde e a tela se desenha de novo. */
  async function abrir(endereco: string, igrejasEmQueSouParte: string[], perfis: ('tesouraria' | 'conselho_fiscal' | 'secretaria')[] = ['tesouraria']): Promise<string> {
    const sessao: ValorSessao = {
      estado: {
        situacao: 'logado',
        sessao: { usuarioId: 'u-ficticio', email: 'tesouraria@exemplo.invalido' } as never,
        conta: { tipo: 'ok', conta: { pessoaId: 'p-ficticia', nome: 'Pr. Tesoureiro Fictício', perfis, igrejasEmQueSouParte } },
      },
      sair: async () => {},
      saindo: false,
      recarregarConta: () => {},
    }
    const desenhar = () =>
      renderToStaticMarkup(
        h(
          MemoryRouter,
          { initialEntries: [endereco] },
          h(
            telas.ContextoSessao.Provider,
            { value: sessao },
            h(
              Routes,
              null,
              h(Route, { path: '/financeiro/:parte/:sub?', element: h(telas.Financeiro) }),
              h(Route, { path: '/credenciais/modelos/:id/quem-recebe', element: h(telas.QuemRecebe) }),
            ),
          ),
        ),
      )
    telas.cargaPronta.atual = { situacao: 'carregando' }
    desenhar()
    const carga = proximaCarga({ situacao: 'carregando' }, await telas.buscaPedida.atual())
    assert.equal(carga.situacao, 'ok')
    // a mesma carga vai para todas as buscas da tela: aqui ela serve também aos números do alto do Financeiro e às
    // listas (vazias) de ministros e de entradas do bloco do modelo exclusivo
    const numeros = { saldo: 0, exercicio: 2026, contribuicoes: { recebido: 0, em_aberto: 0 } }
    telas.cargaPronta.atual = { situacao: 'ok', dados: Object.assign([], numeros, carga.situacao === 'ok' ? carga.dados : {}) }
    return desenhar()
  }

  describe('Caixa › Modelos exclusivos', () => {
    it('o da minha igreja mostra o porquê, sem o "Receber" e sem o "Desfazer"; o das outras continua igual', async () => {
      const html = await abrir('/financeiro/caixa/modelos', ['minha'])
      assert.deepEqual([vezes(html, PORQUE), vezes(html, PORQUE_AO_DESFAZER)], [1, 1], 'um no que espera o pagamento, outro no pago')
      assert.ok(html.includes('Modelo meu-a-pagar') && html.includes('Modelo meu-pago'), 'os modelos continuam na lista')
      assert.ok(!html.includes('aria-label="Receber o pagamento de Modelo meu-a-pagar"'))
      assert.ok(!html.includes('aria-label="Desfazer o pagamento de Modelo meu-pago"'))
      assert.ok(html.includes('aria-label="Receber o pagamento de Modelo outro-a-pagar"'))
      assert.ok(html.includes('aria-label="Desfazer o pagamento de Modelo outro-pago"'))
    })

    it('quem não tem igreja: tudo como antes', async () => {
      const html = await abrir('/financeiro/caixa/modelos', [])
      assert.deepEqual([vezes(html, PORQUE), vezes(html, PORQUE_AO_DESFAZER)], [0, 0])
      assert.equal(vezes(html, 'aria-label="Receber o pagamento de'), 2)
      assert.equal(vezes(html, 'aria-label="Desfazer o pagamento de'), 2)
    })
  })

  describe('Caixa › Modelos exclusivos, para o Conselho Fiscal', () => {
    it('vê os recibos das igrejas, o que vale e o cancelado, sem receber, sem desfazer e sem ler os modelos', async () => {
      recibos = [recibo('r-2', 2, 'valido'), recibo('r-1', 1, 'cancelado')]
      const html = await abrir('/financeiro/caixa/modelos', [], ['conselho_fiscal'])
      assert.ok(html.includes('Igreja Fictícia do r-2') && html.includes('aria-label="Imprimir o recibo nº 0002/2026"'))
      assert.ok(html.includes('href="/financeiro/caixa/modelos/recibos/r-2"'))
      assert.ok(html.includes('aria-label="Recibo nº 0001/2026, cancelado"'))
      assert.equal(vezes(html, '<form') + vezes(html, 'Desfazer o pagamento') + vezes(html, 'Receber o pagamento'), 0)
      assert.ok(!pedidos.includes('rpc/painel_modelos'), 'o painel dos modelos é de quem recebe')
      assert.ok(html.includes('Você vê o financeiro como Conselho Fiscal: só leitura.'))
    })

    it('sem recibo ainda, diz isso', async () => {
      assert.ok((await abrir('/financeiro/caixa/modelos', [], ['conselho_fiscal'])).includes('Nenhum pagamento confirmado com recibo ainda.'))
    })
  })

  describe('o extrato do Caixa', () => {
    beforeEach(() => {
      lancamentos = [lancamento('lancamento-meu-pago', 'modelo_exclusivo'), lancamento('lancamento-outro-pago', 'modelo_exclusivo'), lancamento('avulso', 'avulso')]
    })

    it('a entrada do modelo da minha igreja mostra o porquê no lugar do "Cancelar lançamento"', async () => {
      const html = await abrir('/financeiro/caixa', ['minha'])
      assert.deepEqual([vezes(html, PORQUE), vezes(html, PORQUE_AO_DESFAZER)], [0, 1])
      assert.equal(vezes(html, '<summary>Cancelar lançamento</summary>'), 2)
      const meu = html.slice(html.indexOf('aria-label="Entrada lancamento-meu-pago"')).split('</li>')[0]
      assert.ok(meu.includes(PORQUE_AO_DESFAZER) && !meu.includes('Cancelar lançamento'))
    })

    it('sem conseguir ler os modelos, o extrato abre assim mesmo (o banco recusa com o mesmo texto)', async () => {
      comErro = 'rpc/painel_modelos'
      assert.equal(vezes(await abrir('/financeiro/caixa', ['minha']), '<summary>Cancelar lançamento</summary>'), 3)
      assert.ok(pedidos.includes('rpc/painel_modelos'))
    })

    it('quem não tem igreja, o mês sem modelo exclusivo e o Conselho Fiscal: os modelos nem são lidos', async () => {
      assert.equal(vezes(await abrir('/financeiro/caixa', []), '<summary>Cancelar lançamento</summary>'), 3)
      assert.equal(vezes(await abrir('/financeiro/caixa', ['minha'], ['conselho_fiscal']), PORQUE_AO_DESFAZER), 0)
      lancamentos = [lancamento('avulso', 'avulso')]
      assert.equal(vezes(await abrir('/financeiro/caixa', ['minha']), '<summary>Cancelar lançamento</summary>'), 1)
      assert.ok(!pedidos.includes('rpc/painel_modelos'))
    })

    describe('a minha contribuição, que outra pessoa estorna', () => {
      beforeEach(() => {
        lancamentos = [
          lancamento('minha', 'contribuicao', 'cobranca-minha'),
          lancamento('de-outro', 'contribuicao', 'cobranca-de-outro'),
          lancamento('avulso', 'avulso'),
        ]
      })

      it('mostra o porquê no lugar do "Cancelar lançamento"; a dos outros e a avulsa continuam iguais', async () => {
        const html = await abrir('/financeiro/caixa', [])
        assert.equal(vezes(html, PORQUE_AO_DESFAZER), 1)
        assert.equal(vezes(html, '<summary>Cancelar lançamento</summary>'), 2)
        const minha = html.slice(html.indexOf('aria-label="Entrada minha"')).split('</li>')[0]
        assert.ok(minha.includes(PORQUE_AO_DESFAZER) && !minha.includes('Cancelar lançamento'))
        assert.deepEqual([buscaDasMinhas?.get('pessoa_id'), buscaDasMinhas?.get('situacao')], ['eq.p-ficticia', 'eq.paga'])
      })

      it('sem conseguir ler as minhas, o extrato abre assim mesmo (o banco recusa com o mesmo texto)', async () => {
        comErro = 'cobrancas'
        assert.equal(vezes(await abrir('/financeiro/caixa', []), '<summary>Cancelar lançamento</summary>'), 3)
        assert.ok(pedidos.includes('cobrancas'))
      })

      it('o Conselho Fiscal, que só lê, e o mês sem contribuição: nada a mais é lido', async () => {
        assert.equal(vezes(await abrir('/financeiro/caixa', [], ['conselho_fiscal']), PORQUE_AO_DESFAZER), 0)
        lancamentos = [lancamento('avulso', 'avulso')]
        await abrir('/financeiro/caixa', [])
        assert.ok(!pedidos.includes('cobrancas'))
      })
    })
  })

  describe('Credenciais › Modelos, o bloco do modelo exclusivo', () => {
    // a prévia do cartão monta o endereço do QR com o window.location
    before(() => Object.assign(globalThis, { window: { location: { origin: 'https://exemplo.invalido' } } }))
    after(() => Reflect.deleteProperty(globalThis, 'window'))
    const bloco = async (id: string, igrejas: string[], perfis?: ('tesouraria' | 'secretaria')[]) => {
      const html = await abrir(`/credenciais/modelos/${id}/quem-recebe`, igrejas, perfis)
      return html.slice(html.indexOf('aria-label="Modelo exclusivo pago pela igreja"'))
    }

    it('o da minha igreja mostra o porquê, sem os formulários do pagamento', async () => {
      for (const id of ['meu-a-pagar', 'meu-pago']) {
        const html = await bloco(id, ['minha'])
        assert.deepEqual([vezes(html, PORQUE), vezes(html, PORQUE_AO_DESFAZER)], id === 'meu-pago' ? [0, 1] : [1, 0], id)
        assert.equal(vezes(html, '<form'), 0, id)
      }
    })

    it('o de outra igreja continua com os formulários; a secretaria, com o aviso de antes', async () => {
      assert.ok((await bloco('outro-a-pagar', ['minha'])).includes('aria-label="Pagamento do modelo exclusivo"'))
      assert.ok((await bloco('outro-pago', ['minha'])).includes('aria-label="Desfazer o pagamento do modelo exclusivo"'))
      const daSecretaria = await bloco('meu-a-pagar', ['minha'], ['secretaria'])
      assert.ok(daSecretaria.includes('O pagamento é registrado pela tesouraria'))
      assert.equal(vezes(daSecretaria, PORQUE), 0)
    })
  })
})
