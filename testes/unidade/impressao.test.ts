// A impressão das credenciais (Fase 5.5, parte 8): 4 por folha, sempre do alto, o pedaço já cortado. Rodar: npm test
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  alturaDoPar,
  alturaDoPedaco,
  ESPACO_MM,
  MARGEM_MM,
  montarFolhas,
  papelDoPedaco,
  porFolhaA4,
  resumoDasFolhas,
  SANGRIA_MM,
} from '../../src/utilitarios/impressao.ts'

const CR80 = 53.98
const credenciais = (n: number) => Array.from({ length: n }, (_, i) => ({ i, altura: CR80 }))
const altura = (c: { altura: number }) => c.altura

describe('a impressão das credenciais', () => {
  it('4 por folha A4, com 5 mm de espaço e 2 mm de sangria, e as margens das marcas de corte', () => {
    const usado = 4 * alturaDoPar(CR80) + 3 * ESPACO_MM
    assert.ok(usado + 2 * MARGEM_MM <= 297, `cabe na folha: ${usado} mm`)
    assert.equal(alturaDoPar(CR80), CR80 + 2 * SANGRIA_MM)
    const folhas = montarFolhas(credenciais(9), altura, null)
    assert.deepEqual(
      folhas.map((f) => [f.tipo, f.itens.length]),
      [
        ['folha', 4],
        ['folha', 4],
        ['folha', 1],
      ],
    )
  })

  it('sempre a partir do alto: com 2, a folha leva 2 e o resto fica em branco', () => {
    const folhas = montarFolhas(credenciais(2), altura, null)
    assert.equal(folhas.length, 1)
    assert.equal(folhas[0].itens.length, 2)
    assert.equal(resumoDasFolhas(folhas), '1, com 2 no alto')
  })

  it('o pedaço já cortado: as primeiras vão nele, o resto em folhas inteiras', () => {
    const folhas = montarFolhas(credenciais(5), altura, 2)
    assert.deepEqual(
      folhas.map((f) => [f.tipo, f.itens.map((c) => c.i)]),
      [
        ['pedaco', [0, 1]],
        ['folha', [2, 3, 4]],
      ],
    )
    assert.equal(folhas[0].altura, 148.5)
    assert.equal(resumoDasFolhas(folhas), '1, com 3 no alto')
    // só o pedaço
    assert.deepEqual(
      montarFolhas(credenciais(2), altura, 2).map((f) => f.tipo),
      ['pedaco'],
    )
  })

  it('o papel do pedaço: meia folha é o A5 deitado; os outros, tamanho personalizado', () => {
    assert.equal(papelDoPedaco(2), 'A5, deitado (meia folha A4)')
    assert.equal(alturaDoPedaco(1), 74.25)
    assert.equal(papelDoPedaco(3), 'personalizado: 210 × 222,75 mm')
    // cabem os pares no pedaço
    for (const n of [1, 2, 3]) assert.ok(n * alturaDoPar(CR80) + (n - 1) * ESPACO_MM <= alturaDoPedaco(n), `pedaço de ${n}`)
  })

  it('o crachá em pé (mais alto) cabe menos por folha', () => {
    const crachas = Array.from({ length: 5 }, (_, i) => ({ i, altura: 85.6 }))
    const folhas = montarFolhas(crachas, altura, null)
    assert.deepEqual(
      folhas.map((f) => f.itens.length),
      [3, 2],
    )
    assert.deepEqual([54, 70, 85.6, 120, 150].map(porFolhaA4), [4, 3, 3, 2, 1])
  })

  it('o crachá no pedaço: a folha em terços, cada um inteiro no papel, com lugar para as marcas de corte', () => {
    for (const [alturaCartao, n, papel] of [[85.6, 1, 99], [85.6, 2, 198], [70, 1, 99], [70, 2, 198], [120, 1, 148.5], [CR80, 1, 74.25], [CR80, 2, 148.5], [CR80, 3, 222.75]]) {
      const [pedaco, folha] = montarFolhas(Array.from({ length: 4 }, () => ({ altura: alturaCartao })), altura, n)
      assert.deepEqual([pedaco.tipo, pedaco.altura, pedaco.itens.length, folha.itens.length], ['pedaco', papel, n, Math.min(4 - n, porFolhaA4(alturaCartao))])
      const usado = n * alturaDoPar(alturaCartao) + (n - 1) * ESPACO_MM
      // a marca de corte vai até 2,3 mm fora da sangria
      assert.ok(pedaco.margem >= 2.3 && pedaco.margem * 2 + usado <= papel + 0.01, `${alturaCartao}, ${n}: margem ${pedaco.margem}`)
      if (alturaCartao === CR80) assert.equal(pedaco.margem, MARGEM_MM)
    }
    assert.equal(papelDoPedaco(1, 3), 'personalizado: 210 × 99 mm')
    assert.equal(papelDoPedaco(1, 2), 'A5, deitado (meia folha A4)')
  })

  it('no pedaço não cabem tantos quanto na folha inteira: 3 crachás pedem a folha', () => {
    const folhas = montarFolhas(Array.from({ length: 4 }, () => ({ altura: 85.6 })), altura, 3)
    assert.deepEqual(folhas.map((f) => [f.tipo, f.altura, f.itens.length]), [['pedaco', 198, 2], ['folha', 297, 2]])
    // o cartão tão alto que só cabe um por folha não tem pedaço
    assert.deepEqual(montarFolhas([{ altura: 150 }], altura, 1).map((f) => f.tipo), ['folha'])
  })

  it('cartões de tamanhos diferentes no mesmo pedaço: vale o mais alto', () => {
    const [pedaco] = montarFolhas([{ altura: CR80 }, { altura: 85.6 }, { altura: CR80 }], altura, 2)
    assert.deepEqual([pedaco.altura, pedaco.itens.length], [198, 2])
  })

  it('quantos ainda cabem no que sobra da folha, nos dois tamanhos', () => {
    const sobra = (n: number, alturaCartao: number) => montarFolhas(Array.from({ length: n }, () => ({ altura: alturaCartao })), altura, null).at(-1)!.cabemMais
    assert.deepEqual([1, 2, 3, 4, 5].map((n) => sobra(n, CR80)), [3, 2, 1, 0, 3])
    assert.deepEqual([1, 2, 3, 4].map((n) => sobra(n, 85.6)), [2, 1, 0, 2])
    // cortada na marca, a sobra tem a altura do pedaço que a tela pede
    for (const alturaCartao of [CR80, 70, 85.6]) {
      const cabem = porFolhaA4(alturaCartao)
      for (let n = 1; n < cabem; n++) {
        const corte = MARGEM_MM + n * alturaDoPar(alturaCartao) + (n - 1) * ESPACO_MM - SANGRIA_MM
        assert.ok(297 - corte >= alturaDoPedaco(cabem - n, cabem), `${alturaCartao}: depois de ${n}`)
      }
    }
    const crachas = (n: number) => montarFolhas(Array.from({ length: n }, () => ({ altura: 85.6 })), altura, null)
    assert.equal(resumoDasFolhas(crachas(3)), '1')
    assert.equal(resumoDasFolhas(crachas(5)), '2 (a última com 2 no alto)')
  })
})
