// O site mostra a pauta das assembleias para qualquer pessoa (coordenação, 22/12/2026): onde se escreve a pauta de uma AGO
// ou de uma AGE, a tela avisa para não escrever o nome da pessoa. A da reunião mensal não vai para o site. O teste monta as
// telas de verdade. Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import type { ValorSessao } from '../../src/estado/contexto.ts'
import { montar } from './apoio/montar.ts'
import type { cargaPronta } from './apoio/useCarregarDeMentira.ts'

type Modulo = {
  NovoEncontro: ComponentType
  JuntarPauta: ComponentType<{ e: { id: string; tipo: string }; aoConcluir: () => void }>
  NovoPedidoAge: ComponentType
  ContextoSessao: React.Context<ValorSessao | null>
  cargaPronta: typeof cargaPronta
}

const AVISO = 'O site mostra a pauta: não escreva o nome da pessoa'
const config = { antecedencia_dias: 15, meses_ago: [4], dia_minimo_ago: 1, minutos_segunda_chamada: 30, faltas_aviso: 2, faltas_pauta: 3, anos_mandato: 2, membros_conselho_fiscal: 3, prazo_pedido_age_dias: 30 }

describe('o aviso no campo da pauta', () => {
  let m: Modulo
  before(async () => {
    m = await montar<Modulo>(
      'pauta-no-site',
      `export { NovoEncontro } from './src/telas/assembleias/Assembleias'
       export { JuntarPauta } from './src/telas/assembleias/Conducao'
       export { NovoPedidoAge } from './src/telas/assembleias/PedidosAge'
       export { ContextoSessao } from './src/estado/contexto'
       export { cargaPronta } from './testes/unidade/apoio/useCarregarDeMentira'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' },
      { 'src/estado/useCarregar.ts': 'testes/unidade/apoio/useCarregarDeMentira.ts' },
    )
  })

  const sessao: ValorSessao = {
    estado: { situacao: 'logado', sessao: { usuarioId: 'u', email: 'rute@exemplo.invalido' } as never, conta: { tipo: 'ok', conta: { pessoaId: 'p', nome: 'Rute Fictícia', perfis: ['secretaria'] } } },
    sair: async () => {},
    saindo: false,
    recarregarConta: () => {},
  }
  const desenhar = (tela: ComponentType<never>, props: object = {}) =>
    renderToStaticMarkup(h(MemoryRouter, null, h(m.ContextoSessao.Provider, { value: sessao }, h(tela as ComponentType<object>, props))))
  const preparar = (tipo: string | null) => {
    const encontro = tipo && { id: 'e', tipo, titulo: 'Encontro fictício', inicio: '2099-04-28T22:30:00Z', local: 'Sede', edital: null, fundamento: null, situacao: 'agendado', pauta: [] }
    m.cargaPronta.atual = { situacao: 'ok', dados: { config, encontro, associados: [] } }
    return desenhar(m.NovoEncontro as never)
  }

  it('em Preparar: na AGO (a que a tela abre) e na AGE; na reunião mensal, não', () => {
    assert.ok(preparar(null).includes(AVISO), 'a AGO nova')
    assert.ok(preparar('age').includes(AVISO), 'a AGE')
    const reuniao = preparar('reuniao_mensal')
    assert.ok(reuniao.includes('Reunião mensal não tem votação') && !reuniao.includes(AVISO), 'a reunião mensal')
  })

  it('na pauta que chegou no período: na AGO e na AGE; na reunião mensal, não', () => {
    const juntar = (tipo: string) => desenhar(m.JuntarPauta as never, { e: { id: 'e', tipo }, aoConcluir: () => {} }).includes(AVISO)
    assert.deepEqual(['ago', 'age', 'reuniao_mensal'].map(juntar), [true, true, false])
  })

  it('no pedido de AGE do associado, que vira a pauta da assembleia', () => {
    assert.ok(desenhar(m.NovoPedidoAge as never).includes(AVISO))
  })
})
