// Cada leitura uma vez por tela (issue #221): no Início, a situação da contribuição serve ao "Para você" e à credencial, e
// as assembleias e os eventos, ao "Precisa de você" e à agenda; no painel de Contribuições, os números do Financeiro
// servem ao alto e aos medidores. Uma ação ou o "Tentar de novo" leem de novo, também uma vez. O teste monta as telas e o
// cliente de verdade, com um servidor e um React de mentira. Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, describe, it } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import type { ITENS_MENU } from '../../src/componentes/menu.ts'
import type { Perfil } from '../../src/dados/perfis.ts'
import type { ValorSessao } from '../../src/estado/contexto.ts'
import type { endereco } from './apoio/abaDeMentira.ts'
import { montar } from './apoio/montar.ts'
import type { montarTela } from './apoio/reactDeMentira.ts'

type Modulo = {
  Inicio: ComponentType
  Financeiro: ComponentType
  ContextoSessao: { valor: ValorSessao | null }
  ITENS_MENU: typeof ITENS_MENU
  endereco: typeof endereco
  montarTela: typeof montarTela
}

const SITUACAO = '/rest/v1/rpc/situacao_contribuicao_de'
const NUMEROS = '/rest/v1/rpc/numeros_do_financeiro'
const TODOS = '/rest/v1/vw_situacao_contribuicao'
const ENCONTROS = '/rest/v1/encontros'
const EVENTOS = '/rest/v1/eventos'
const VINCULOS = '/rest/v1/vinculos_igreja'
const COBRANCAS = '/rest/v1/cobrancas'
const CONFIG = '/rest/v1/config_credencial'
const AVISOS = '/rest/v1/rpc/minhas_preferencias_avisos'

const deve = { pessoa_id: 'p-outra', nome: 'Irmão Fictício', numero_registro: 7, igreja: null, categoria_contribuicao: 'nao_presidente', jubilado: false, cobrancas_vencidas: 1, valor_vencido: 20, em_dia: false }
const numeros = (saldo: number) => ({
  exercicio: 2026, saldo, contribuicoes: { previsto: 100, recebido: 40, em_aberto: 20 }, em_atraso: 1,
  para_conferir: { quantidade: 0, valor: 0 }, despesas_esperando: { quantidade: 0, valor: 0 },
})

describe('cada leitura uma vez por tela (#221)', () => {
  let m: Modulo
  let tela: ReturnType<typeof montarTela>
  const fetchDeVerdade = globalThis.fetch
  let pedidos: string[]
  /** O pedido inteiro (o método, o endereço com os filtros e o corpo): duas consultas à mesma tabela não são a mesma leitura. */
  let leituras: string[]
  let respostas: Record<string, unknown>
  /** Os caminhos que respondem com erro ('tudo': nenhum responde certo). */
  let comErro: string[] | 'tudo'
  /** O pedido que o teste segura (a resposta já é a do momento em que ele chegou). */
  let segurar: (caminho: string) => Promise<void> | undefined
  const janela = { location: { hash: '' }, matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }), addEventListener() {}, removeEventListener() {}, setTimeout, clearTimeout }

  before(async () => {
    Object.defineProperty(globalThis, 'window', { configurable: true, value: janela })
    globalThis.fetch = (async (endereco: RequestInfo | URL, init?: RequestInit) => {
      const { pathname: caminho } = new URL(String(endereco))
      pedidos.push(caminho)
      leituras.push([init?.method, String(endereco), init?.body].join(' '))
      const json = (dados: unknown, status = 200) => new Response(init?.method === 'HEAD' ? null : JSON.stringify(dados), { status, headers: { 'content-type': 'application/json', 'content-range': '*/0' } })
      const resposta = comErro === 'tudo' || comErro.includes(caminho) ? json({ code: 'XX000', message: 'falha de mentira' }, 500) : json(respostas[caminho] ?? (caminho.includes('/rpc/') ? null : []))
      await segurar(caminho)
      return resposta
    }) as typeof fetch
    m = await montar<Modulo>(
      'uma-leitura-por-tela',
      `export { Inicio } from './src/telas/inicio/Inicio'
       export { Financeiro } from './src/telas/financeiro/Financeiro'
       export { ContextoSessao } from './src/estado/contexto'
       export { ITENS_MENU } from './src/componentes/menu'
       export { endereco } from './testes/unidade/apoio/abaDeMentira'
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
    leituras = []
    comErro = []
    segurar = () => undefined
    respostas = { [AVISOS]: { ativou_em: null, recusou_em: '2026-12-01T12:00:00Z', aparelhos: [] }, [SITUACAO]: [{ ...deve, pessoa_id: 'p-ficticia' }], [TODOS]: [deve], [VINCULOS]: [{ id: 'v-ficticio' }], [NUMEROS]: numeros(1000), [CONFIG]: { fim_mandato: '2027-04-30', texto_verso: '' } }
  })
  afterEach(() => tela.desmontar())

  const andar = async () => {
    for (let i = 0; i < 40; i++) await new Promise<void>((pronto) => setImmediate(pronto))
  }
  const repetidas = () => leituras.filter((l, i) => leituras.indexOf(l) !== i)
  const vezes = (caminho: string) => pedidos.filter((p) => p === caminho).length
  /** Com todos os módulos abertos, como no dia em que o "Em breve" acabar. */
  async function comTudoAberto(acao: () => Promise<void>) {
    const fechados = m.ITENS_MENU.filter((i) => !i.pronto)
    fechados.forEach((i) => (i.pronto = true))
    try {
      await acao()
    } finally {
      fechados.forEach((i) => (i.pronto = false))
    }
  }
  async function abrir(qual: ComponentType, ...perfis: Perfil[]) {
    m.ContextoSessao.valor = {
      estado: { situacao: 'logado', sessao: { usuarioId: 'u-ficticio', email: 'ministro@exemplo.invalido' } as never, conta: { tipo: 'ok', conta: { pessoaId: 'p-ficticia', nome: 'Irmão Fictício', perfis } } },
      sair: async () => {},
      saindo: false,
      recarregarConta: () => {},
    }
    tela = m.montarTela(h(qual))
    await andar()
  }

  it('o Início do ministro: a situação dele, uma vez, para o "Para você" e para a credencial', async () => {
    await abrir(m.Inicio, 'ministro')
    assert.ok(tela.texto().includes('Contribuição em atraso:') && tela.texto().includes('Nº 0007'), tela.texto())
    assert.equal(vezes(SITUACAO), 1)
  })

  it('o "Tentar de novo" do Início lê a situação de novo, uma vez, e a credencial também a recebe (#231)', async () => {
    comErro = [SITUACAO]
    await abrir(m.Inicio, 'ministro')
    assert.equal(vezes(SITUACAO), 1)
    assert.ok(!tela.texto().includes('Nº 0007'), tela.texto())
    comErro = []
    tela.tocar(tela.botao('Tentar de novo'))
    await andar()
    assert.ok(tela.texto().includes('Contribuição em atraso:') && tela.texto().includes('Nº 0007'), tela.texto())
    assert.equal(vezes(SITUACAO), 2)
  })

  for (const qual of [0, 1]) {
    it(`as assembleias que falharam nos dois blocos: o "Tentar de novo" do ${qual + 1}º conserta os dois, com uma leitura (#231)`, async () => {
      await comTudoAberto(async () => {
        comErro = [ENCONTROS]
        await abrir(m.Inicio, 'presidencia', 'ministro')
        assert.equal(tela.botoes('Tentar de novo').length, 2, tela.texto())
        comErro = []
        pedidos = []
        tela.tocar(tela.botoes('Tentar de novo')[qual])
        // enquanto a resposta não chega, os dois blocos ficam na tela
        await Promise.resolve()
        assert.ok(!tela.texto().includes('Carregando'), tela.texto())
        await andar()
        assert.equal(tela.botoes('Tentar de novo').length, 0, tela.texto())
        assert.equal(vezes(ENCONTROS), 1)
      })
    })
  }

  it('o "Tentar de novo" de um bloco, quando nada responde, não tira da tela o que o outro já mostrava (#231)', async () => {
    await comTudoAberto(async () => {
      comErro = [ENCONTROS]
      await abrir(m.Inicio, 'presidencia', 'ministro')
      comErro = 'tudo'
      tela.tocar(tela.botoes('Tentar de novo')[1])
      await andar()
      assert.ok(tela.texto().includes('Contribuição em atraso: 1 cobrança vencida'), tela.texto())
      assert.ok(tela.texto().includes('A tela não se atualizou.'), tela.texto())
    })
  })

  for (const [nome, falha] of [['nada responde', 'tudo'], ['só a situação falha', [SITUACAO]], ['só a validade falha', [CONFIG]]] as const) {
    it(`a credencial do Início não perde o número nem a validade quando a releitura falha: ${nome} (#231)`, async () => {
      comErro = [COBRANCAS]
      await abrir(m.Inicio, 'ministro')
      assert.ok(tela.texto().includes('Nº 0007 · válida até 30/04/2027'), tela.texto())
      comErro = falha === 'tudo' ? falha : [...falha]
      tela.tocar(tela.botao('Tentar de novo'))
      await andar()
      assert.ok(tela.texto().includes('Nº 0007 · válida até 30/04/2027'), tela.texto())
      assert.ok(!tela.texto().includes('a validade da credencial'), tela.texto())
    })
  }

  it('a validade da credencial que não carrega é avisada no Início, e o "Tentar de novo" a traz (#231)', async () => {
    comErro = [CONFIG]
    await abrir(m.Inicio, 'ministro')
    assert.ok(tela.texto().includes('Nº 0007') && tela.texto().includes('Não carregou: a validade da credencial.'), tela.texto())
    comErro = []
    tela.tocar(tela.botao('Tentar de novo'))
    await andar()
    assert.ok(tela.texto().includes('Nº 0007 · válida até 30/04/2027') && !tela.texto().includes('Não carregou'), tela.texto())
  })

  it('o Início de quem é da diretoria e ministro, com todos os módulos abertos: nenhuma leitura repetida', async () => {
    await comTudoAberto(() => abrir(m.Inicio, 'presidencia', 'ministro'))
    assert.deepEqual([vezes(SITUACAO), vezes(ENCONTROS), vezes(EVENTOS)], [1, 1, 1])
    assert.deepEqual(repetidas(), [])
  })

  describe('o painel de Contribuições', () => {
    beforeEach(() => {
      m.endereco.parte = 'contribuicoes'
    })
    afterEach(() => {
      m.endereco.parte = undefined
    })

    it('ao abrir: os números uma vez, para o alto e para os medidores', async () => {
      await abrir(m.Financeiro, 'tesouraria')
      assert.ok(tela.texto().includes('1.000,00') && tela.texto().includes('de R$ 100,00 previstos'), tela.texto())
      assert.deepEqual(repetidas(), [])
      assert.equal(vezes(NUMEROS), 1)
    })

    it('depois de uma ação, os números novos aparecem no alto e nos medidores, com uma leitura', async () => {
      respostas['/rest/v1/cobrancas'] = [{ id: 'c-1', pessoa_id: 'p-outra', tipo: 'mensal', competencia: '2026-11-01', exercicio: 2026, vencimento: '2026-11-10', valor: 20, situacao: 'aberta', informes: [] }]
      await abrir(m.Financeiro, 'tesouraria')
      tela.tocar(tela.botoes('Registrar pagamento recebido')[0])
      await andar()
      tela.escrever(tela.achar((n) => n.tipo === 'select')[0], 'c-1')
      await andar()
      respostas[NUMEROS] = numeros(980)
      pedidos = []
      tela.enviar(tela.botao('Cancelar a contribuição escolhida'))
      await andar()
      assert.ok(tela.texto().includes('Contribuição cancelada') && tela.texto().includes('980,00'), tela.texto())
      assert.equal(vezes(NUMEROS), 1)
    })

    it('a ação que termina com a recarga da anterior ainda no caminho não aproveita os números dela', async () => {
      respostas['/rest/v1/cobrancas'] = [{ id: 'c-1', pessoa_id: 'p-outra', tipo: 'mensal', competencia: '2026-11-01', exercicio: 2026, vencimento: '2026-11-10', valor: 20, situacao: 'aberta', informes: [] }]
      await abrir(m.Financeiro, 'tesouraria')
      tela.tocar(tela.botoes('Registrar pagamento recebido')[0])
      await andar()
      tela.escrever(tela.achar((n) => n.tipo === 'select')[0], 'c-1')
      await andar()
      const parados: (() => void)[] = []
      segurar = (caminho) => (caminho === NUMEROS ? new Promise<void>((solta) => parados.push(solta)) : undefined)
      pedidos = []
      for (const saldo of [980, 960]) {
        respostas[NUMEROS] = numeros(saldo)
        // um motivo a cada vez: gravado, o mesmo envio não sai de novo (#260)
        tela.escrever(tela.campo('Motivo *'), `Motivo fictício ${saldo}`)
        tela.enviar(tela.botao('Cancelar a contribuição escolhida'))
        await andar()
      }
      assert.equal(vezes(NUMEROS), 2)
      parados.reverse().forEach((solta) => solta())
      await andar()
      assert.ok(tela.texto().includes('960,00') && !tela.texto().includes('980,00'), tela.texto())
    })

    it('o "Tentar de novo" do painel lê os números de novo, uma vez, e o alto também os recebe (#231)', async () => {
      comErro = [NUMEROS]
      await abrir(m.Financeiro, 'tesouraria')
      assert.ok(!tela.texto().includes('Saldo de hoje'), tela.texto())
      comErro = []
      pedidos = []
      tela.tocar(tela.botao('Tentar de novo'))
      await andar()
      assert.ok(tela.texto().includes('de R$ 100,00 previstos') && tela.texto().includes('Saldo de hoje'), tela.texto())
      assert.equal(vezes(NUMEROS), 1)
    })
  })
})
