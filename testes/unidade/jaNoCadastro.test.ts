// "Mandar para a assembleia" avisa antes quando o nome já existe no cadastro (issue #255): o aviso mostra quem é, leva à
// ficha e diz o que fazer (POP 01), e a secretaria segue com "Mandar mesmo assim" (há nomes iguais de pessoas
// diferentes). Antes, só a aprovação da carga inicial avisava. Quem bate, e quem pode perguntar, é com o banco
// (parecidos_do_pedido, testes/banco/ministros_revisao_delta.test.ts).
// A tela é a de verdade, no React de mentira, com o servidor de mentira. Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import type { Parecido } from '../../src/dados/associados.ts'
import type { Pedido } from '../../src/dados/pedidos.ts'
import type { ValorSessao } from '../../src/estado/contexto.ts'
import { montar } from './apoio/montar.ts'
import type { endereco } from './apoio/origemDeMentira.ts'
import type { montarTela } from './apoio/reactDeMentira.ts'
import type { cargaPronta } from './apoio/useCarregarDeMentira.ts'

type Modulo = {
  DetalheInscricao: ComponentType
  ContextoSessao: { valor: ValorSessao | null }
  montarTela: typeof montarTela
  endereco: typeof endereco
  cargaPronta: typeof cargaPronta
}

const MANDAR = 'Mandar para a assembleia'
const MESMO_ASSIM = 'Mandar mesmo assim'

const PEDIDO = {
  id: 'pedido-ficticio', pessoa_id: 'pessoa-ficticia', situacao: 'enviado', enviado_em: '2027-05-03T13:00:00Z', criado_em: '2027-05-03T13:00:00Z',
  pessoa: { nome: 'José Fictício da Silva', email: 'jose@exemplo.invalido', telefone: null }, titulo: { nome: 'Pastor' }, titulo_desde: '2016-01-01',
  igreja_id: 'igreja-ficticia', igreja: { nome: 'Igreja Fictícia' }, igreja_informada: null, pastor_presidente: false, foto_caminho: null,
  comprovante_caminho: 'pessoa-ficticia/titulo.pdf', conferindo_por: null, conferindo_desde: null,
  itens: ['dados_pessoais', 'comprovante', 'igreja_titulo'].map((item) => ({ item, situacao: 'aprovado', motivo: null, conferido_em: null })),
} as unknown as Pedido

const parecido = (campos: Partial<Parecido> = {}): Parecido => ({
  pessoa_id: 'ficha-ficticia', nome: 'Jose Ficticio da Silva', numero_registro: 12, situacao: 'ativo', mesmo: ['nome'], total: 1, ...campos,
})

describe('mandar para a assembleia quem já está no cadastro (#255)', () => {
  let m: Modulo
  let tela: ReturnType<typeof montarTela>
  let chamadas: string[] = []
  let achados: Parecido[] | null = []
  const fetchDeVerdade = globalThis.fetch
  const janelaDeAntes = Object.getOwnPropertyDescriptor(globalThis, 'window')

  before(async () => {
    m = await montar<Modulo>(
      'ja-no-cadastro',
      `export { DetalheInscricao } from './src/telas/inscricoes/Inscricoes'
       export { ContextoSessao } from './src/estado/contexto'
       export { montarTela } from 'react'
       export { endereco } from 'react-router'
       export { cargaPronta } from './testes/unidade/apoio/useCarregarDeMentira'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' },
      {
        react: 'testes/unidade/apoio/reactDeMentira.ts',
        'react-router': 'testes/unidade/apoio/origemDeMentira.ts',
        'src/estado/useCarregar.ts': 'testes/unidade/apoio/useCarregarDeMentira.ts',
      },
    )
    m.ContextoSessao.valor = { estado: { situacao: 'deslogado' }, sair: async () => {}, saindo: false, recarregarConta: () => {} }
    Object.defineProperty(globalThis, 'window', { configurable: true, value: { addEventListener() {}, removeEventListener() {} } })
    globalThis.fetch = (async (endereco: RequestInfo | URL) => {
      const caminho = new URL(String(endereco)).pathname
      if (caminho.startsWith('/storage/')) return Response.json({ signedURL: '/object/sign/ficticio.pdf?token=ficticio' })
      chamadas.push(caminho.replace('/rest/v1/', '').replace('rpc/', ''))
      if (!caminho.endsWith('/parecidos_do_pedido')) return Response.json(null)
      return achados ? Response.json(achados) : Response.json({ code: 'P0001', message: 'Pedido não encontrado.' }, { status: 400 })
    }) as typeof fetch
  })
  after(() => {
    tela.desmontar()
    globalThis.fetch = fetchDeVerdade
    if (janelaDeAntes) Object.defineProperty(globalThis, 'window', janelaDeAntes)
    else Reflect.deleteProperty(globalThis, 'window')
  })
  beforeEach(() => {
    tela?.desmontar()
    chamadas = []
    m.endereco.params = { id: PEDIDO.id }
    // a carga inicial já terminou: o caminho é o da assembleia
    m.cargaPronta.atual = { situacao: 'ok', dados: { pedido: PEDIDO, igrejas: [], fimDaCarga: '2020-01-01', prazo: null, proximo: 30, pedidos: [PEDIDO], notas: [], aLigar: null, cpf: null } }
    tela = m.montarTela(h(m.DetalheInscricao))
  })

  const andar = async () => {
    for (let i = 0; i < 5; i++) await new Promise<void>((pronto) => setTimeout(pronto, 0))
  }
  async function mandar(quem: Parecido[] | null) {
    achados = quem
    tela.tocar(tela.botao(MANDAR))
    await andar()
  }

  it('com o nome no cadastro, avisa antes de gravar: quem é, a ficha para abrir e o que fazer', async () => {
    await mandar([parecido()])
    assert.deepEqual(chamadas, ['parecidos_do_pedido'], 'só procurou: nada foi gravado')
    const [aviso] = tela.achar((n) => String(n.props.className).includes('aviso-parecidos'))
    assert.ok(aviso, 'o aviso não apareceu')
    assert.match(tela.texto(), /Já existe no cadastro.*Jose Ficticio da Silva · nº 12 · associado ativo — mesmo nome · Abrir a ficha/)
    assert.deepEqual(tela.achar((n) => n.tipo === 'a' && n.props.href === '/ministros/ficha-ficticia').length, 1)
    assert.match(tela.texto(), /Ainda sem login.*ligue a conta.*Tem acesso.*recuse este pedido/)
    assert.equal(tela.foco, 'Já existe no cadastro', 'o leitor de tela começa pelo aviso')
  })

  it('o aviso não impede: "Mandar mesmo assim" manda o pedido', async () => {
    await mandar([parecido()])
    tela.tocar(tela.botao(MESMO_ASSIM))
    await andar()
    assert.deepEqual(chamadas, ['parecidos_do_pedido', 'pedidos_associacao'])
  })

  it('"Cancelar" não grava nada, e o foco volta ao botão; a tecla Enter segurada não abre de novo', async () => {
    await mandar([parecido()])
    tela.enter(tela.botao('Cancelar'))
    await andar()
    assert.equal(tela.foco, MANDAR)
    tela.enter(tela.botao(MANDAR), { segurada: true })
    await andar()
    assert.deepEqual(chamadas, ['parecidos_do_pedido'])
    assert.equal(tela.botoes(MESMO_ASSIM).length, 0)
  })

  it('sem ninguém parecido, manda direto, como antes', async () => {
    await mandar([])
    assert.deepEqual(chamadas, ['parecidos_do_pedido', 'pedidos_associacao'])
    assert.doesNotMatch(tela.texto(), /Já existe no cadastro/)
  })

  it('quem foi desligado volta pelo pedido: o aviso não manda recusar nem ligar a conta', async () => {
    await mandar([parecido({ situacao: 'desligado' })])
    assert.match(tela.texto(), /desligado do COMEP.*pode mandar/)
    assert.doesNotMatch(tela.texto(), /recuse este pedido/)
  })

  it('se a procura falha, a tela diz, e nada é mandado', async () => {
    await mandar(null)
    assert.deepEqual(chamadas, ['parecidos_do_pedido'])
    assert.match(tela.texto(), /Pedido não encontrado\./)
  })

  it('o erro fica no cartão do botão, e some quando a nova busca dá certo', async () => {
    await mandar(null)
    const [cartao] = tela.achar((n) => n.props['aria-labelledby'] === 'titulo-mandar')
    const alertas = tela.achar((n) => n.props.role === 'alert')
    assert.equal(alertas.length, 1)
    assert.ok(JSON.stringify(cartao.filhos.map((f) => (typeof f === 'string' ? f : f.filhos))).includes('Pedido não encontrado.'), 'o erro está longe do botão')
    await mandar([parecido()])
    assert.match(tela.texto(), /Já existe no cadastro/)
    assert.equal(tela.achar((n) => n.props.role === 'alert').length, 0, 'o erro da tentativa anterior ficou na tela')
  })

  it('na carga inicial também: o erro da busca que falhou some quando a nova dá certo', async () => {
    tela.desmontar()
    const carga = m.cargaPronta.atual as { situacao: 'ok'; dados: object }
    m.cargaPronta.atual = { ...carga, dados: { ...carga.dados, fimDaCarga: '2099-12-31' } }
    tela = m.montarTela(h(m.DetalheInscricao))
    for (const [quem, alertas] of [[null, 1], [[parecido()], 0]] as const) {
      achados = quem && [...quem]
      tela.tocar(tela.botao('Aprovar como associado'))
      await andar()
      assert.equal(tela.achar((n) => n.props.role === 'alert').length, alertas)
    }
    assert.match(tela.texto(), /Já existe no cadastro/)
  })
})
