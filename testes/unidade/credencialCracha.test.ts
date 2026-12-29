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
  faltasDoModelo,
  limitarCaixa,
  MODELO_PADRAO,
  MODELO_READEQUACAO,
  normalizarModelo,
  novoElemento,
  novoNoCartao,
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

/** O desenho com um item mudado pela pessoa. */
const mexer = (m: ModeloCredencial, id: string, fn: (e: Elemento) => Partial<Elemento>): ModeloCredencial => {
  const lado = (l: 'frente' | 'verso') => ({ ...m[l], elementos: m[l].elementos.map((e) => (e.id === id ? ({ ...e, ...fn(e) } as Elemento) : e)) })
  return { ...m, frente: lado('frente'), verso: lado('verso') }
}
const perto = (a: number, b: number, o: string) => assert.ok(Math.abs(a - b) < 0.02, `${o}: ${a}, e não ${b}`)
const UM_POR_CIMA = /está no mesmo lugar de/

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

/** O desenho que a pessoa montou: itens mexidos, o alinhamento trocado e o logotipo próprio. */
const montado = normalizarModelo({
  ...MODELO_PADRAO,
  frente: {
    ...MODELO_PADRAO.frente,
    elementos: [
      ...MODELO_PADRAO.frente.elementos.map((e) =>
        e.id === 'foto' ? { ...e, x: 4.71, w: 21, h: 28 } : e.id === 'nome' ? { ...e, y: 13.3, alinhamento: 'centro' } : e.id === 'cnpj' ? { ...e, x: 56.13 } : e,
      ),
      { id: 'item-logotipo', tipo: 'imagem', arquivo: 'denominacao', ajuste: 'conter', x: 5, y: 41.7, w: 70, h: 7, rotacao: 0, raio: 0, borda: 0, corBorda: '#18181b', opacidade: 1 },
      { id: 'item-circulo', tipo: 'forma', forma: 'elipse', cor: '#fecaca', cor2: null, angulo: 90, x: -5, y: 45, w: 14, h: 14, rotacao: 0, raio: 0, borda: 0, corBorda: '#18181b', opacidade: 0.4 },
    ],
  },
  verso: { ...MODELO_PADRAO.verso, elementos: MODELO_PADRAO.verso.elementos.map((e) => (e.id === 'qr' ? { ...e, x: 5.2 } : e)) },
})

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

  // ---- a pessoa ajustou um item antes de trocar o tamanho ----

  for (const { nome, tipo, modelo } of DESENHOS) {
    it(`${nome}: o item que a pessoa mudou de lugar vai para o lugar novo dele, com o ajuste em cima, na ida e na volta`, () => {
      const cracha = para(modelo, CRACHA)
      for (const [de, ate, t] of [[modelo, cracha, CRACHA], [cracha, modelo, CR80]] as const) {
        for (const l of LADOS) {
          for (const { id, tipo: qual } of de[l].elementos) {
            for (const eixo of ['x', 'y'] as const) {
              const e = item(para(mexer(de, id, (x) => ({ [eixo]: x[eixo] + 1 })), t), id)
              const certo = item(ate, id)
              const [lado2, limite] = eixo === 'x' ? (['w', 'largura'] as const) : (['h', 'altura'] as const)
              // a faixa que vai de borda a borda já saía do cartão com o ajuste: continua saindo
              const saia = item(de, id)[eixo] + 1 + item(de, id)[lado2] > de.cartao[limite] + 0.05
              perto(e[eixo], saia ? certo[eixo] + 1 : Math.min(certo[eixo] + 1, t[limite] - certo[lado2]), `${id} (${qual}), ${eixo}`)
              for (const k of ['x', 'y', 'w', 'h'] as const) if (k !== eixo) perto(e[k], certo[k], `${id}, ${k}`)
            }
          }
        }
      }
      for (const id of ['foto', 'nome']) {
        assert.deepEqual(conferirModelo(para(mexer(modelo, id, (e) => ({ y: e.y + 1 })), CRACHA), tipo), [], `${id} 1 mm para baixo`)
      }
    })
  }

  it('o tamanho que a pessoa mudou continua, sem sair do cartão nem ficar menor do que ela deixou', () => {
    const maior = item(para(mexer(MODELO_PADRAO, 'foto', () => ({ w: 21, h: 28 })), CRACHA), 'foto')
    assert.deepEqual([maior.w, maior.h], [21, 28])
    const estreito = para(mexer(MODELO_PADRAO, 'nome', () => ({ w: 20 })), CRACHA)
    assert.equal(item(estreito, 'nome').w, 20)
    assert.deepEqual(faltasDoModelo(estreito, 'padrao'), [])
    const enorme = item(para(mexer(MODELO_PADRAO, 'foto', () => ({ w: 70, h: 50, y: 0 })), CRACHA), 'foto')
    assert.ok(Math.abs(enorme.w / enorme.h - 1.4) < 0.01 && enorme.x >= 0 && enorme.x + enorme.w <= 53.99, JSON.stringify(enorme))
    const longe = item(para(mexer(MODELO_PADRAO, 'foto', () => ({ x: 62 })), CRACHA), 'foto')
    perto(longe.x + longe.w, 53.98, 'a foto na borda direita')
  })

  it('o item mexido que mesmo assim fica por cima de outro: a tela avisa, com frase simples, e deixa salvar', () => {
    const cracha = para(mexer(MODELO_PADRAO, 'foto', (e) => ({ y: e.y + 5 })), CRACHA)
    assert.deepEqual(conferirModelo(cracha, 'padrao'), ['Frente: Foto do associado está no mesmo lugar de “[Nome]”. Afaste, para um não ficar por cima do outro.'])
    assert.deepEqual(faltasDoModelo(cracha, 'padrao'), [])
    const verso = para(mexer(MODELO_PADRAO, 'qr', (e) => ({ y: e.y + 9 })), CRACHA)
    assert.match(conferirModelo(verso, 'padrao').join(' '), /^Verso: QR Code está no mesmo lugar de “Aponte a câmera/)
  })

  it('o aviso não aparece à toa: nos desenhos do sistema, em nenhum tamanho, nem no fundo e na marca d’água', () => {
    const tamanhos = [...TAMANHOS, { largura: 90, altura: 60 }, { largura: 150, altura: 100 }]
    for (const { nome, modelo } of DESENHOS) for (const t of tamanhos) assert.doesNotMatch(conferirModelo(para(modelo, t)).join(' '), UM_POR_CIMA, `${nome}, ${t.largura}`)
    const base = { tipo: 'imagem', arquivo: 'logo', rotacao: 0, raio: 0, borda: 0, corBorda: '#18181b' } as const
    const atras: Elemento[] = [
      { ...base, id: 'fundo', ajuste: 'cobrir', opacidade: 1, x: 0, y: 0, w: 85.6, h: 53.98 },
      { ...base, id: 'marca', ajuste: 'conter', opacidade: 0.2, x: 30, y: 20, w: 20, h: 20 },
    ]
    const m = { ...MODELO_PADRAO, frente: { ...MODELO_PADRAO.frente, elementos: [...atras, ...MODELO_PADRAO.frente.elementos] } }
    assert.deepEqual(conferirModelo(m, 'padrao'), [])
  })

  it('a faixa "Em readequação" solta do rodapé também vai para o lugar dela, sem tapar o QR Code', () => {
    const cracha = para(mexer(MODELO_READEQUACAO, 'faixa', (e) => ({ y: e.y - 1 })), CRACHA)
    assert.deepEqual([item(cracha, 'faixa').y, item(cracha, 'faixa').h], [77.6, 7])
    assert.deepEqual(conferirModelo(cracha, 'readequacao'), [])
  })

  it('o crachá que não segue o arranjo do sistema (o da conta antiga) volta na proporção', () => {
    const antigo = comoAntes(MODELO_PADRAO, CRACHA)
    for (const id of ['nome', 'cpf', 'validade', 'rodape-texto']) {
      for (const eixo of ['x', 'y'] as const) assert.ok(Math.abs(item(para(antigo, CR80), id)[eixo] - item(MODELO_PADRAO, id)[eixo]) < 0.2, id)
    }
  })

  it('deitado, em pé e deitado de novo devolve o que a pessoa montou; e o mesmo começando pelo crachá', () => {
    for (const [de, t, volta] of [[montado, CRACHA, CR80], [montado, MAIOR, CR80], [para(montado, CRACHA), CR80, CRACHA]] as const) {
      const outro = para(de, t)
      assert.deepEqual(trocarTamanho(outro, com(outro, volta), { de, para: outro }), de)
    }
  })

  it('o que mudou no crachá vai junto na volta: a cor, o item novo, o item tirado e o deslocamento', () => {
    const cracha = para(montado, CRACHA)
    let mudado = mexer(cracha, 'foto', (e) => ({ y: e.y + 2 }))
    mudado = mexer(mudado, 'nome', () => ({ cor: '#1e3a8a' }) as Partial<Elemento>)
    mudado.frente.elementos = [...mudado.frente.elementos.filter((e) => e.id !== 'cnpj'), novoNoCartao(novoElemento('texto', 'item-novo'), cracha.cartao)]
    const volta = trocarTamanho(mudado, com(mudado, CR80), { de: montado, para: cracha })
    const { x, y, w, h: alto } = item(volta, 'foto')
    assert.deepEqual([x, y, w, alto], [4.71, 17.4, 21, 28])
    assert.deepEqual(item(volta, 'nome'), { ...item(montado, 'nome'), cor: '#1e3a8a' })
    assert.deepEqual(item(volta, 'item-logotipo'), item(montado, 'item-logotipo'))
    assert.ok(!volta.frente.elementos.some((e) => e.id === 'cnpj') && item(volta, 'item-novo'))
  })

  it('o nome comprido da mãe e do pai diminui até 3 pt antes de sair cortado, nos dois tamanhos', () => {
    for (const modelo of [MODELO_PADRAO, MODELO_READEQUACAO]) {
      for (const id of ['mae', 'pai']) assert.equal((item(para(modelo, CRACHA), id) as { minimo: number | null }).minimo, 3)
    }
  })

  it('a troca guardada de outro tamanho não vale', () => {
    const cracha = para(montado, CRACHA)
    assert.deepEqual(trocarTamanho(cracha, com(cracha, MAIOR), { de: montado, para: cracha }), para(cracha, MAIOR))
  })

  it('o item novo nasce dentro do cartão, no meio, em qualquer tamanho; no cartão de crédito, onde sempre nasceu', () => {
    for (const tipo of ['texto', 'dado', 'foto', 'qr', 'imagem', 'retangulo', 'circulo', 'linha', 'simbolo'] as const) {
      const e = novoElemento(tipo, 'novo')
      assert.deepEqual(novoNoCartao(e, com(MODELO_PADRAO, CR80)), e)
      for (const t of [CRACHA, MAIOR]) {
        const n = novoNoCartao(e, com(MODELO_PADRAO, t))
        assert.deepEqual([n.w, n.h], [e.w, e.h], tipo)
        assert.ok(n.x >= 0 && n.y >= 0 && n.x + n.w <= t.largura && n.y + n.h <= t.altura, `${tipo}: ${n.x} + ${n.w}`)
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
  async function abrir(tipo: TipoModelo, desenho: ModeloCredencial | null = null) {
    gravado = null
    tela = m.montarTela(h(m.Editor, { m: { id: 'modelo-ficticio', nome: 'Modelo fictício', tipo, desenho, salvo_em: null } as unknown as ModeloGrupo, aoMudar: () => {} }))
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
  it('deitado, em pé e deitado de novo: o salvo é o que a pessoa montou, e a tela diz que nada mudou', async () => {
    await abrir('padrao', montado)
    await tamanho(CRACHA.nome)
    assert.match(aTela().texto(), /mudanças não salvas/)
    await tamanho(CR80.nome)
    assert.doesNotMatch(aTela().texto(), /mudanças não salvas/)
    assert.deepEqual(await salvar(), montado)
  })

  // ---- o tamanho digitado, tecla a tecla, passa por outros ("85" a caminho de "85,6") ----

  /** Digita no campo do cartão, com o texto de antes marcado; "<" apaga a última tecla. O "85," ainda não é número. */
  async function digitar(rotulo: string, teclas: string) {
    // na aba do item também há um campo "Largura (mm)"
    aTela().tocar(aTela().botao('Cartão'))
    await andar()
    ;(aTela().achar((n) => n.tipo === 'input' && n.props.name === 'tamanho').at(-1)!.props.onChange as () => void)()
    await andar()
    let escrito = ''
    const evento = () => {
      const value = escrito.endsWith(',') ? '' : escrito.replace(',', '.')
      return { target: { value, valueAsNumber: value === '' ? Number.NaN : Number(value) } }
    }
    for (const tecla of teclas) {
      escrito = tecla === '<' ? escrito.slice(0, -1) : escrito + tecla
      ;(aTela().campo(rotulo).props.onChange as (e: unknown) => void)(evento())
      await andar()
    }
    ;(aTela().campo(rotulo).props.onBlur as (e: unknown) => void)(evento())
    await andar()
  }
  /** Os mesmos itens do botão (a pessoa digita 54, e o botão usa 53,98). */
  function comoNoBotao(salvo: ModeloCredencial, botao: ModeloCredencial, tipo: TipoModelo) {
    assert.deepEqual([salvo.cartao.largura, salvo.cartao.altura].map(Math.round), [botao.cartao.largura, botao.cartao.altura].map(Math.round))
    for (const l of LADOS) {
      assert.deepEqual(salvo[l].elementos.map((e) => ({ ...e, x: 0, y: 0, w: 0, h: 0 })), botao[l].elementos.map((e) => ({ ...e, x: 0, y: 0, w: 0, h: 0 })))
      for (const [i, e] of salvo[l].elementos.entries()) for (const k of ['x', 'y', 'w', 'h'] as const) assert.ok(Math.abs(e[k] - botao[l].elementos[i][k]) < 0.021, `${e.id}, ${k}: ${e[k]}`)
    }
    assert.deepEqual(conferirModelo(salvo, tipo), conferirModelo(botao, tipo))
  }

  for (const { nome, tipo, modelo } of DESENHOS) {
    it(`${nome}: o crachá digitado (54 e 85,6) sai como o do botão, em qualquer ordem, também apagando e corrigindo`, async () => {
      const LARGURA = 'Largura (mm)'
      const ALTURA = 'Altura (mm)'
      for (const passos of [
        [[LARGURA, '54'], [ALTURA, '85,6']],
        [[ALTURA, '85,6'], [LARGURA, '54']],
        [[LARGURA, '45<<54'], [ALTURA, '95,6<<<<85<<58<<85,9<6']],
        [[LARGURA, '54'], [ALTURA, '85'], [ALTURA, '85,6']],
      ]) {
        await abrir(tipo, modelo)
        for (const [rotulo, teclas] of passos) await digitar(rotulo, teclas)
        comoNoBotao(await salvar(), para(modelo, CRACHA), tipo)
        aTela().desmontar()
      }
      tela = undefined
    })
  }

  it('a volta digitada (85,6 e 54) devolve o que a pessoa montou, com o que mudou no crachá', async () => {
    await abrir('padrao', montado)
    await digitar('Largura (mm)', '54')
    await digitar('Altura (mm)', '85,6')
    await digitar('Largura (mm)', '85,6')
    await digitar('Altura (mm)', '54')
    const { frente, verso } = await salvar()
    assert.deepEqual({ frente, verso }, { frente: montado.frente, verso: montado.verso })

    // pelo botão, com a linha nova no meio: ela vai junto, e o resto volta exato
    await tamanho(CRACHA.nome)
    aTela().tocar(aTela().botao('Formas'))
    await andar()
    aTela().tocar(aTela().botao('+ Linha'))
    await andar()
    await digitar('Largura (mm)', '85,6')
    await digitar('Altura (mm)', '54')
    const volta = await salvar()
    assert.deepEqual(volta.verso, montado.verso)
    assert.deepEqual(volta.frente.elementos.slice(0, -1), montado.frente.elementos)
    assert.equal(volta.frente.elementos.at(-1)!.tipo, 'forma')
  })

  it('outro desenho pronto aberto no crachá esquece a troca de antes: a volta é a dele', async () => {
    await abrir('padrao', montado)
    await tamanho(CRACHA.nome)
    await pronto('Azul institucional')
    await tamanho(CR80.nome)
    assert.deepEqual(await salvar(), PRONTOS[2].modelo)
  })

  it('o texto acrescentado no crachá é salvo dentro do cartão', async () => {
    await abrir('padrao')
    await tamanho(CRACHA.nome)
    aTela().tocar(aTela().botao('Formas'))
    await andar()
    aTela().tocar(aTela().botao('+ Linha'))
    await andar()
    const e = (await salvar()).frente.elementos.at(-1)!
    assert.ok(e.tipo === 'forma' && e.w === 36 && e.x >= 0 && e.x + e.w <= 53.98, JSON.stringify(e))
  })
})
