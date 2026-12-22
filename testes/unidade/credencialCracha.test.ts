// O "Crachá em pé" (#243): o cartão de lado que vira crachá muda os itens de lugar, em vez de apertar na largura e esticar na
// altura. A foto, o logo e o QR Code ficam na proporção, nenhuma palavra se parte e o modelo pronto dá para salvar; a volta
// ao cartão deitado devolve cada item ao lugar dele. Os outros tamanhos e os modelos gravados ficam iguais. As telas usam
// o editor de verdade, com um servidor e um React de mentira (apoio/reactDeMentira.ts). Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { after, afterEach, before, describe, it } from 'node:test'
import { createElement as h } from 'react'
import type { ModeloGrupo } from '../../src/dados/credencial.ts'
import type { Editor } from '../../src/telas/credencial/EditorModelo.tsx'
import {
  cartaoDe,
  conferirModelo,
  limitarCaixa,
  MODELO_PADRAO,
  MODELO_READEQUACAO,
  normalizarModelo,
  posicaoDaFaixa,
  posicionarFaixa,
  PRONTOS,
  PT_EM_MM,
  TAMANHOS,
  trocarTamanho,
  type Cartao,
  type Elemento,
  type ModeloCredencial,
  type TipoModelo,
} from '../../src/utilitarios/modeloCredencial.ts'
import { montar } from './apoio/montar.ts'
import type { montarTela } from './apoio/reactDeMentira.ts'

const [CR80, CRACHA, MAIOR] = TAMANHOS
const DESENHOS: { nome: string; tipo: TipoModelo; modelo: ModeloCredencial }[] = [
  ...PRONTOS.map((p) => ({ nome: p.nome, tipo: 'padrao' as const, modelo: p.modelo })),
  { nome: 'Readequação (cinza com a faixa)', tipo: 'readequacao', modelo: MODELO_READEQUACAO },
]
const LADOS = ['frente', 'verso'] as const
const com = (m: ModeloCredencial, t: { largura: number; altura: number }): Cartao => ({ ...cartaoDe(m), largura: t.largura, altura: t.altura })
const para = (m: ModeloCredencial, t: { largura: number; altura: number }) => trocarTamanho(m, com(m, t))
const item = (m: ModeloCredencial, id: string) => LADOS.flatMap((l) => m[l].elementos).find((e) => e.id === id)!

/** A conta de antes da #243, para provar que os outros tamanhos não mudam. */
function comoAntes(m: ModeloCredencial, t: { largura: number; altura: number }): ModeloCredencial {
  const [antes, novo] = [cartaoDe(m), com(m, t)]
  const [fx, fy] = [novo.largura / antes.largura, novo.altura / antes.altura]
  const decimo = (v: number) => Math.round(Math.round(v / 0.1) * 0.1 * 100) / 100
  const ajustar = (e: Elemento): Elemento => {
    const posicao = e.tipo === 'faixa' ? posicaoDaFaixa(e, antes) : null
    if (posicao) return posicionarFaixa(e, posicao, novo, posicao === 'rodape' || posicao === 'topo' ? e.h : e.w)
    return limitarCaixa({ ...e, x: decimo(e.x * fx), y: decimo(e.y * fy), w: decimo(e.w * fx), h: decimo(e.h * fy) }, novo)
  }
  const lado = (l: 'frente' | 'verso') => ({ ...m[l], elementos: m[l].elementos.map(ajustar) })
  return { ...m, cartao: novo, frente: lado('frente'), verso: lado('verso') }
}

/** Confere o desenho do crachá: dá para salvar, nada estica, nada sai do cartão nem fica por cima de outro item. */
function conferirCracha(m: ModeloCredencial, tipo: TipoModelo, deitado: ModeloCredencial) {
  assert.deepEqual(conferirModelo(m, tipo), [])
  for (const l of LADOS) {
    assert.deepEqual(m[l].elementos.map((e) => e.id), deitado[l].elementos.map((e) => e.id))
    const soltos = m[l].elementos.filter((e) => e.tipo !== 'forma')
    for (const [i, a] of soltos.entries()) {
      if (a.tipo === 'foto' || a.tipo === 'qr' || a.tipo === 'imagem') {
        const d = item(deitado, a.id)
        assert.deepEqual([a.w, a.h], [d.w, d.h], a.id)
      }
      if (a.tipo === 'texto' && a.quebrar && !a.texto.includes('{')) {
        // cada palavra cabe na largura: a letra maiúscula em negrito tem até uns 3/4 da altura de largura
        const letra = a.tamanho * PT_EM_MM * ((a.maiusculas ? 0.75 : 0.55) + a.espacamento)
        for (const palavra of a.texto.split(' ')) assert.ok(palavra.length * letra <= a.w, `"${palavra}" não cabe em ${a.w} mm`)
      }
      for (const b of soltos.slice(i + 1)) {
        // no desenho deitado, o rótulo e o dado já se tocam em até 0,2 mm
        const junto = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.25 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.25
        assert.ok(!junto, `${a.id} e ${b.id} no mesmo lugar`)
      }
    }
  }
}

describe('o tamanho "Crachá em pé" (#243)', () => {
  for (const { nome, tipo, modelo } of DESENHOS) {
    it(`${nome}: dá para salvar, com a foto, o logo e o QR Code na proporção e as palavras inteiras`, () => {
      const cracha = para(modelo, CRACHA)
      assert.deepEqual([cracha.cartao.largura, cracha.cartao.altura], [53.98, 85.6])
      conferirCracha(cracha, tipo, modelo)
      assert.deepEqual(normalizarModelo(cracha), cracha, 'o que o banco guarda é o que se vê')
    })

    it(`${nome}: a volta ao cartão deitado devolve cada item, e a carteirinha maior sai a mesma por qualquer caminho`, () => {
      const cracha = para(modelo, CRACHA)
      assert.deepEqual(para(cracha, CR80), modelo)
      assert.deepEqual(para(cracha, MAIOR), comoAntes(modelo, MAIOR))
      assert.deepEqual(para(para(modelo, MAIOR), CRACHA), cracha)
    })

    it(`${nome}: os outros tamanhos ficam como eram`, () => {
      for (const t of [MAIOR, { largura: 90, altura: 60 }, { largura: 60, altura: 90 }]) assert.deepEqual(para(modelo, t), comoAntes(modelo, t))
      assert.deepEqual(para(para(modelo, MAIOR), CR80), comoAntes(comoAntes(modelo, MAIOR), CR80))
      // do crachá para outro cartão em pé, a mesma proporção
      const cracha = para(modelo, CRACHA)
      assert.deepEqual(para(cracha, { largura: 60, altura: 90 }), comoAntes(cracha, { largura: 60, altura: 90 }))
    })
  }

  it('o modelo gravado não muda sozinho: mexer nos cantos ou na sangria não tira item do lugar', () => {
    const antigo = comoAntes(MODELO_PADRAO, CRACHA)
    const cartao = { ...antigo.cartao, cantos: 3, sangria: 1 }
    assert.deepEqual(trocarTamanho(antigo, cartao), { ...antigo, cartao })
    assert.deepEqual(normalizarModelo(antigo), antigo)
  })

  it('o que a secretaria mudou fica: as cores, a letra e o item tirado', () => {
    const mudado = structuredClone(MODELO_PADRAO)
    mudado.frente.elementos = mudado.frente.elementos.flatMap((e) =>
      e.id === 'igreja' ? [] : e.id === 'nome' && e.tipo === 'texto' ? [{ ...e, cor: '#1e3a8a', tamanho: 9, fonte: 'serif' as const }] : [e],
    )
    const cracha = para(mudado, CRACHA)
    const nome = item(cracha, 'nome')
    assert.ok(nome.tipo === 'texto' && nome.cor === '#1e3a8a' && nome.tamanho === 9 && nome.fonte === 'serif')
    assert.equal(nome.y, item(para(MODELO_PADRAO, CRACHA), 'nome').y)
    assert.ok(!cracha.frente.elementos.some((e) => e.id === 'igreja'))
    assert.deepEqual(para(cracha, CR80), mudado)
  })

  it('a imagem, o símbolo, o círculo e a foto postos à mão ficam na proporção, dentro do cartão', () => {
    const base = { rotacao: 0, raio: 0, borda: 0, corBorda: '#18181b', opacidade: 1 }
    const postos: Elemento[] = [
      { ...base, id: 'item-logotipo', tipo: 'imagem', arquivo: 'denominacao', ajuste: 'conter', x: 5, y: 44, w: 70, h: 7 },
      { id: 'item-cruz', tipo: 'simbolo', simbolo: 'cruz', cor: '#b91c1c', traco: 1.8, opacidade: 1, rotacao: 0, x: 70, y: 2, w: 12, h: 12 },
      { ...base, id: 'item-circulo', tipo: 'forma', forma: 'elipse', cor: '#b91c1c', cor2: null, angulo: 90, x: 0, y: 0, w: 14, h: 14 },
      { id: 'item-foto', tipo: 'foto', raio: 1, borda: 0.3, corBorda: '#b91c1c', rotacao: 0, x: 60, y: 12, w: 24, h: 32 },
    ]
    const m = { ...MODELO_PADRAO, frente: { ...MODELO_PADRAO.frente, elementos: postos } }
    for (const [de, t] of [[m, CRACHA], [para(m, CRACHA), CR80]] as const) {
      const novo = para(de, t)
      for (const p of postos) {
        const e = item(novo, p.id)
        assert.ok(Math.abs(e.w / e.h - p.w / p.h) / (p.w / p.h) < 0.02, `${p.id}: ${e.w} × ${e.h}`)
        assert.ok(e.x >= 0 && e.y >= 0 && e.x + e.w <= t.largura + 0.01 && e.y + e.h <= t.altura + 0.01, `${p.id} fora do cartão`)
      }
    }
  })
})

describe('o "Crachá em pé" no editor, pelo clique (#243)', () => {
  type Modulo = { Editor: typeof Editor; montarTela: typeof montarTela }
  let m: Modulo
  let tela: ReturnType<typeof montarTela> | undefined
  let gravado: ModeloCredencial | null = null
  const globais = globalThis as unknown as Record<string, unknown>
  const deAntes = { fetch: globalThis.fetch, window: globais.window, ResizeObserver: globais.ResizeObserver }
  const andar = async (ate: () => boolean = () => false) => {
    for (let i = 0; i < 500 && !ate(); i++) await new Promise<void>((pronto) => setImmediate(pronto))
    for (let i = 0; i < 20; i++) await new Promise<void>((pronto) => setImmediate(pronto))
  }

  before(async () => {
    // sem `window`, o cliente do Supabase não se acha num navegador
    delete globais.window
    globalThis.fetch = async (entrada, opcoes) => {
      const pedido = new Request(entrada as string, opcoes as RequestInit)
      if (!pedido.url.endsWith('/rpc/salvar_versao_modelo')) return Response.json([])
      gravado = ((await pedido.json()) as { p_desenho: ModeloCredencial }).p_desenho
      return Response.json('versao-ficticia')
    }
    m = await montar<Modulo>(
      'credencial-cracha',
      `export { Editor } from './src/telas/credencial/EditorModelo'
       export { montarTela } from 'react'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia', BASE_URL: '/' },
      {
        react: 'testes/unidade/apoio/reactDeMentira.ts',
        'react-router': 'testes/unidade/apoio/abaDeMentira.ts',
        'src/componentes/CartaoCredencial.tsx': 'testes/unidade/apoio/semCartaoCredencial.ts',
      },
    )
    // o editor escuta as teclas e a saída da página, e o palco mede o espaço dele
    globais.window = { addEventListener() {}, removeEventListener() {}, confirm: () => true, location: { origin: 'https://exemplo.invalido' } }
    globais.ResizeObserver = class {
      observe() {}
      disconnect() {}
    }
  })
  afterEach(() => {
    tela?.desmontar()
    tela = undefined
  })
  after(() => {
    for (const [nome, valor] of Object.entries(deAntes)) {
      if (valor === undefined) delete globais[nome]
      else globais[nome] = valor
    }
  })

  const aTela = () => tela as ReturnType<typeof montarTela>
  async function abrir(tipo: TipoModelo) {
    gravado = null
    tela = m.montarTela(h(m.Editor, { m: { id: 'modelo-ficticio', nome: 'Modelo fictício', tipo, desenho: null, salvo_em: null } as unknown as ModeloGrupo, aoMudar: () => {} }))
    await andar()
  }
  async function pronto(nome: string) {
    aTela().tocar(aTela().botao('Prontos'))
    await andar()
    aTela().tocar(aTela().achar((n) => n.props['aria-label'] === `Usar o desenho ${nome}`)[0])
    await andar()
  }
  async function tamanho(nome: string) {
    aTela().tocar(aTela().botao('Cartão'))
    await andar()
    const i = TAMANHOS.findIndex((t) => t.nome === nome)
    ;(aTela().achar((n) => n.tipo === 'input' && n.props.name === 'tamanho')[i].props.onChange as () => void)()
    await andar()
  }
  async function salvar() {
    aTela().tocar(aTela().botao('Salvar e usar'))
    await andar()
    const botoes = aTela().achar((n) => n.tipo === 'button' && n.props.type === 'submit')
    const formulario = aTela().achar((n) => n.tipo === 'form')[0]
    assert.ok(formulario && botoes.length > 0, `sem o que enviar: ${aTela().texto()}`)
    ;(formulario.props.onSubmit as (e: unknown) => void)({ preventDefault() {} })
    await andar(() => gravado !== null)
    assert.ok(gravado, 'não salvou')
    return gravado
  }

  for (const { nome, tipo, modelo } of DESENHOS) {
    it(`${nome}: o tamanho antes ou depois do desenho, o crachá salvo é o mesmo`, async () => {
      for (const antes of [false, true]) {
        await abrir(tipo)
        if (antes) await tamanho(CRACHA.nome)
        await pronto(nome)
        if (!antes) await tamanho(CRACHA.nome)
        assert.deepEqual(await salvar(), para(modelo, CRACHA), antes ? 'o tamanho antes' : 'o tamanho depois')
        aTela().desmontar()
      }
      tela = undefined
    })
  }

  it('a carteirinha maior continua como era, nas duas ordens', async () => {
    await abrir('padrao')
    await pronto('Azul institucional')
    await tamanho(MAIOR.nome)
    assert.deepEqual(await salvar(), comoAntes(PRONTOS[2].modelo, MAIOR))
    aTela().desmontar()
    await abrir('padrao')
    await tamanho(MAIOR.nome)
    await pronto('Azul institucional')
    assert.deepEqual(await salvar(), { ...PRONTOS[2].modelo, cartao: com(PRONTOS[2].modelo, MAIOR) })
  })
})
