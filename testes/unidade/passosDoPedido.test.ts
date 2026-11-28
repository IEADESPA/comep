// Os passos do pedido de associação (o Início de quem pediu, o "Meu pedido", o "Enviado" e o site). Durante a carga
// inicial (até 10/12/2026), o pedido termina na secretaria: o passo 3 é "Você é associado", sem a assembleia (rodada 38,
// `meu-pedido-3`, aprovada em 27/11/2026; achado I4 do portão). Depois da data, o caminho do estatuto em 4 passos, com
// "A Assembleia Ordinária aprova" (a variante 4 do desenho; revisão do delta, M-3). Rodar: npm test

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { aprovadoHaPouco, mandadoEm, passosDoPedido, quandoAFotoVeio } from '../../src/utilitarios/passosDoPedido.ts'

type Extra = Partial<{
  enviado_em: string
  assembleia_data: string | null
  aceite_diretor_em: string | null
  foto_caminho: string | null
  itens: { situacao: string }[]
}>
const pedido = (situacao: string, extra: Extra = {}) => ({
  situacao,
  enviado_em: '2026-12-03T22:48:00Z',
  criado_em: '2026-12-03T22:40:00Z',
  assembleia_data: null,
  aceite_diretor_em: null,
  foto_caminho: 'pessoas/x/foto-1.jpg',
  itens: [{ situacao: 'aprovado' }, { situacao: 'aprovado' }, { situacao: 'aprovado' }, { situacao: 'analise' }],
  ...extra,
})
const resumo = (passos: { titulo: string; detalhe: string; estado: string }[]) => passos.map((p) => `${p.estado}: ${p.titulo} — ${p.detalhe}`)

describe('os passos do pedido', () => {
  it('durante a carga inicial, o pedido termina na secretaria: "Você é associado", sem a assembleia', () => {
    assert.deepEqual(resumo(passosDoPedido(pedido('enviado'), true)), [
      'feito: Pedido enviado — 03/12/2026, às 19h48',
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

  it('a hora do envio é a de Parauapebas, mesmo quando em UTC já é o dia seguinte (F5)', () => {
    // 04/12/2026, 02h30 em UTC = 03/12/2026, 23h30 em Parauapebas
    assert.equal(resumo(passosDoPedido(pedido('enviado', { enviado_em: '2026-12-04T02:30:00Z' }), true))[0], 'feito: Pedido enviado — 03/12/2026, às 23h30')
    assert.equal(resumo(passosDoPedido(pedido('enviado', { enviado_em: '2026-12-04T11:00:00Z' }), true))[0], 'feito: Pedido enviado — 04/12/2026, às 8h')
  })

  it('sem a foto (ela pode vir depois), a secretaria confere 3 itens', () => {
    const semFoto = { foto_caminho: null, itens: [{ situacao: 'aprovado' }, { situacao: 'aprovado' }, { situacao: 'analise' }] }
    assert.equal(resumo(passosDoPedido(pedido('enviado', semFoto), true))[1], 'agora: A secretaria confere — 2 de 3 itens conferidos')
    assert.equal(resumo(passosDoPedido(pedido('aguardando_assembleia', semFoto), true))[1], 'feito: A secretaria conferiu — os 3 itens')
  })

  it('aprovado na carga inicial: os três feitos', () => {
    assert.deepEqual(resumo(passosDoPedido(pedido('aprovado'), false)), [
      'feito: Pedido enviado — 03/12/2026, às 19h48',
      'feito: A secretaria conferiu — os 4 itens',
      'feito: Você é associado — anterior ao sistema (Art. 7º, a)',
    ])
  })

  it('depois da data, o caminho do estatuto em 4 passos: a Assembleia Ordinária aprova', () => {
    const depois = { enviado_em: '2026-12-15T13:00:00Z' }
    assert.deepEqual(resumo(passosDoPedido(pedido('enviado', depois), false)), [
      'feito: Pedido enviado — 15/12/2026',
      'agora: A secretaria confere — 3 de 4 itens conferidos',
      'depois: A Assembleia Ordinária aprova — na próxima Assembleia Ordinária (abril ou outubro)',
      'depois: Você é associado — o número sai na aprovação',
    ])
    assert.equal(resumo(passosDoPedido(pedido('pendencia', depois), false))[1], 'agora: A secretaria confere — um item voltou: corrija só ele')

    // a ficha aceita (17/12) e a próxima AGO marcada: o desenho (variante 4)
    const conferido = { ...depois, aceite_diretor_em: '2026-12-17T14:00:00Z' }
    assert.deepEqual(resumo(passosDoPedido(pedido('aguardando_assembleia', conferido), false, { proximaAgo: '2027-04-28' })), [
      'feito: Pedido enviado — 15/12/2026',
      'feito: A secretaria conferiu — os 4 itens, em 17/12/2026',
      'agora: A Assembleia Ordinária aprova — a próxima é em 28/04/2027',
      'depois: Você é associado — o número sai na aprovação',
    ])
    // sem a AGO marcada
    assert.equal(
      resumo(passosDoPedido(pedido('aguardando_assembleia', conferido), false))[2],
      'agora: A Assembleia Ordinária aprova — na próxima Assembleia Ordinária (abril ou outubro)',
    )
    // aprovado na AGO
    assert.deepEqual(resumo(passosDoPedido(pedido('aprovado', { ...conferido, assembleia_data: '2027-04-28' }), false)).slice(2), [
      'feito: A Assembleia Ordinária aprovou — em 28/04/2027',
      'feito: Você é associado — com o seu número',
    ])
    // sem pedido ainda
    assert.deepEqual(resumo(passosDoPedido(null, false)), [
      'agora: Fazer o pedido — os seus dados e os documentos',
      'depois: A secretaria confere — depois do envio',
      'depois: A Assembleia Ordinária aprova — abril ou outubro',
      'depois: Você é associado — o número sai na aprovação',
    ])
  })

  it('o Início mostra as boas-vindas até 7 dias depois da aprovação (13.10)', () => {
    const aprovado = (decisao_em: string | null) => ({ situacao: 'aprovado', decisao_em })
    assert.equal(aprovadoHaPouco(aprovado('2026-12-03T22:56:00Z'), '2026-12-03'), true)
    assert.equal(aprovadoHaPouco(aprovado('2026-12-03T22:56:00Z'), '2026-12-10'), true)
    assert.equal(aprovadoHaPouco(aprovado('2026-12-03T22:56:00Z'), '2026-12-11'), false)
    assert.equal(aprovadoHaPouco(aprovado(null), '2026-12-03'), false)
    assert.equal(aprovadoHaPouco({ situacao: 'enviado', decisao_em: null }, '2026-12-03'), false)
    assert.equal(aprovadoHaPouco(null, '2026-12-03'), false)
  })

  it('a foto no Meu pedido: "tirada em" pela hora que vai no nome do arquivo, no fuso de Parauapebas (13.10)', () => {
    const noArquivo = (instante: string) => `pessoas/00000000-0000-0000-0000-000000000001/foto-${Date.parse(instante)}.jpg`
    assert.equal(mandadoEm(noArquivo('2026-12-03T22:48:00Z')), '2026-12-03T22:48:00.000Z')
    assert.equal(mandadoEm('pessoas/x/foto.jpg'), null)
    assert.equal(mandadoEm(null), null)
    // a foto tirada de novo depois do envio leva a data dela, não a do pedido
    assert.equal(quandoAFotoVeio(noArquivo('2026-12-05T13:00:00Z'), '2026-12-03T22:48:00Z'), 'tirada em 05/12/2026')
    // 23h30 do dia 3 em Parauapebas ainda é dia 3
    assert.equal(quandoAFotoVeio(noArquivo('2026-12-04T02:30:00Z'), '2026-12-03T22:48:00Z'), 'tirada em 03/12/2026')
    // o arquivo sem a hora no nome (de antes): fica a data do envio do pedido
    assert.equal(quandoAFotoVeio('pessoas/x/foto.jpg', '2026-12-03T22:48:00Z'), 'enviada em 03/12/2026')
  })
})
