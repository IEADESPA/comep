// A folha do recibo da igreja (rodada 43, tela 10.14) com o CNPJ das duas partes (issue #149, R3): o CNPJ do COMEP sai
// do próprio recibo, guardado no dia, e não dos Dados do COMEP de hoje (que podem ter mudado, estar vazios ou não ter
// carregado). O recibo da igreja de antes da #149, sem o CNPJ do COMEP guardado, e o do ministro continuam com o dos
// Dados do COMEP. Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Recibo, ReciboDaIgreja, ReciboDoMinistro } from '../../src/dados/recibos.ts'
import type { DadosComep } from '../../src/dados/site.ts'
import type { FolhaDoRecibo } from '../../src/telas/financeiro/FolhaDoRecibo.tsx'
import { montar } from './apoio/montar.ts'

type Modulo = { FolhaDoRecibo: typeof FolhaDoRecibo }

const CNPJ_GUARDADO = '12.345.678/0001-95'
const CNPJ_DE_HOJE = '98.765.432/0001-98'
const comum = {
  id: 'r1',
  ano: 2026,
  numero: 7,
  codigo: 'ABC-DEF',
  valor: 300,
  forma: 'PIX',
  pago_em: '2026-12-21',
  confirmado_em: '2026-12-21T13:00:00-03:00',
  recebido_por_nome: 'Tesoureiro Fictício',
  recebido_por_papel: 'Tesoureiro do COMEP',
  situacao: 'valido',
  motivo_cancelamento: null,
  cancelado_em: null,
  cancelado_por_nome: null,
} as const
const daIgreja = (comepCnpj: string | null): ReciboDaIgreja => ({
  ...comum,
  origem: 'modelo_exclusivo',
  nome: 'Igreja Evangélica Fictícia Vida Nova',
  igreja_id: 'g1',
  igreja_cnpj: '11222333000181',
  comep_cnpj: comepCnpj,
  modelo_id: 'm1',
})
const doMinistro: ReciboDoMinistro = {
  ...comum,
  origem: 'contribuicao',
  nome: 'Pr. André Fictício',
  cobranca_id: 'c1',
  pessoa_id: 'p1',
  numero_registro: 44,
  tipo: 'mensal',
  competencia: '2026-12-01',
  exercicio: 2026,
}
const comepDeHoje = (cnpj: string | null) => ({ nome: 'Conselho Fictício', sigla: 'COMEP', cnpj, endereco_sede: null }) as unknown as DadosComep

describe('a folha do recibo: o CNPJ do COMEP (#149)', () => {
  let m: Modulo
  const folha = (recibo: Recibo, comep: DadosComep | null) => renderToStaticMarkup(h(m.FolhaDoRecibo, { recibo, comep }))

  before(async () => {
    Object.defineProperty(globalThis, 'window', { configurable: true, value: { location: { origin: 'https://exemplo.invalido' } } })
    m = await montar<Modulo>('folha-do-recibo-cnpj', `export { FolhaDoRecibo } from './src/telas/financeiro/FolhaDoRecibo'`, { BASE_URL: '/' })
  })
  after(() => Reflect.deleteProperty(globalThis, 'window'))

  it('o recibo da igreja mostra o CNPJ do COMEP guardado nele, mesmo sem os Dados do COMEP ou com outro CNPJ lá', () => {
    for (const comep of [null, comepDeHoje(null), comepDeHoje('98765432000198')]) {
      const html = folha(daIgreja('12345678000195'), comep)
      assert.ok(html.includes(`CNPJ ${CNPJ_GUARDADO}`), JSON.stringify(comep))
      assert.ok(!html.includes(CNPJ_DE_HOJE), JSON.stringify(comep))
      assert.ok(html.includes('CNPJ 11.222.333/0001-81'), 'e o da igreja')
    }
  })

  it('o recibo da igreja de antes da #149 (sem o CNPJ guardado) e o do ministro mostram o dos Dados do COMEP', () => {
    for (const recibo of [daIgreja(null), doMinistro]) {
      assert.ok(folha(recibo, comepDeHoje('98765432000198')).includes(`CNPJ ${CNPJ_DE_HOJE}`), recibo.origem)
    }
  })
})
