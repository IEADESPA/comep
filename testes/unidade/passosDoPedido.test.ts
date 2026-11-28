// Os passos do pedido de associação (o Início de quem pediu, o "Meu pedido" e a análise da secretaria). Durante a carga
// inicial (até 10/12/2026), o pedido termina na secretaria: o passo 3 é "Você é associado", sem a assembleia (rodada 38,
// `meu-pedido-3`, aprovada em 27/11/2026; achado I4 do portão). Depois da data, o caminho do estatuto, com a AGO.
// Rodar: npm test

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { passosDoPedido } from '../../src/utilitarios/passosDoPedido.ts'

const pedido = (situacao: string, extra: Partial<{ assembleia_data: string | null; itens: { situacao: string }[] }> = {}) => ({
  situacao,
  enviado_em: '2026-12-03T22:48:00Z',
  criado_em: '2026-12-03T22:40:00Z',
  assembleia_data: null,
  itens: [{ situacao: 'aprovado' }, { situacao: 'aprovado' }, { situacao: 'aprovado' }, { situacao: 'analise' }],
  ...extra,
})
const resumo = (passos: { titulo: string; detalhe: string; estado: string }[]) => passos.map((p) => `${p.estado}: ${p.titulo} — ${p.detalhe}`)

describe('os passos do pedido', () => {
  it('durante a carga inicial, o pedido termina na secretaria: "Você é associado", sem a assembleia', () => {
    assert.deepEqual(resumo(passosDoPedido(pedido('enviado'), true)), [
      'feito: Pedido enviado — 03/12/2026',
      'agora: A secretaria confere — 3 de 4 itens conferidos',
      'depois: Você é associado — anterior ao sistema, com o seu número',
    ])
    assert.deepEqual(resumo(passosDoPedido(pedido('pendencia'), true)).slice(1), [
      'agora: A secretaria confere — um item voltou: corrija só ele',
      'depois: Você é associado — anterior ao sistema, com o seu número',
    ])
    // já conferido (a ficha aceita), esperando só a aprovação, ainda dentro da carga
    assert.deepEqual(resumo(passosDoPedido(pedido('aguardando_assembleia'), true)).slice(1), [
      'feito: A secretaria conferiu — os 4 itens',
      'agora: Você é associado — anterior ao sistema, com o seu número',
    ])
    // sem pedido ainda
    assert.deepEqual(resumo(passosDoPedido(null, true)), [
      'agora: Fazer o pedido — os seus dados e os documentos',
      'depois: A secretaria confere — depois do envio',
      'depois: Você é associado — anterior ao sistema, com o seu número',
    ])
    for (const p of [pedido('enviado'), pedido('aguardando_assembleia'), null])
      assert.ok(!resumo(passosDoPedido(p, true)).join(' ').includes('ssembleia'), 'nada de assembleia durante a carga')
  })

  it('aprovado na carga inicial: os três feitos', () => {
    assert.deepEqual(resumo(passosDoPedido(pedido('aprovado'), false)), [
      'feito: Pedido enviado — 03/12/2026',
      'feito: A secretaria conferiu — os 4 itens',
      'feito: Você é associado — anterior ao sistema (Art. 7º, a)',
    ])
  })

  it('depois da data, o caminho do estatuto: a Assembleia Ordinária aprova', () => {
    assert.deepEqual(resumo(passosDoPedido(pedido('enviado'), false)), [
      'feito: Pedido enviado — 03/12/2026',
      'agora: Análise da secretaria — 3 de 4 itens aprovados',
      'depois: Aprovação na assembleia — na próxima Assembleia Ordinária',
    ])
    assert.deepEqual(resumo(passosDoPedido(pedido('aprovado', { assembleia_data: '2027-04-28' }), false)).at(-1), 'feito: Aprovação na assembleia — aprovado')
    assert.deepEqual(resumo(passosDoPedido(pedido('aguardando_assembleia', { assembleia_data: null }), false)).at(-1), 'agora: Aprovação na assembleia — na próxima Assembleia Ordinária')
  })
})
