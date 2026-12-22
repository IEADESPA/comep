// Os totais e as contagens saem da lista inteira, e não só das últimas (#228): "Autorizadas neste mês", no Financeiro, e
// as justificativas, os empréstimos e as correções que esperam alguém, no menu e no Início. As telas e o cliente do
// Supabase são os de verdade; o servidor de mentira entende os filtros, a ordem, o limite e a contagem, corta em mil e
// devolve os instantes em UTC. Rodar: npm test

import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, describe, it, mock } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import type { ITENS_MENU, Modulo as ModuloDoMenu } from '../../src/componentes/menu.ts'
import type { MinhaConta } from '../../src/dados/perfis.ts'
import type { Pendencias, usePendencias } from '../../src/estado/pendencias.ts'
import type { paraVoce } from '../../src/estado/resumos.ts'
import { proximaCarga } from '../../src/utilitarios/carga.ts'
import { montar } from './apoio/montar.ts'
import type { montarGancho } from './apoio/reactDeMentira.ts'
import type { buscaPedida, cargaPronta } from './apoio/useCarregarDeMentira.ts'

type Linha = Record<string, unknown>
type Telas = {
  DespesasEsperando: ComponentType<{ podeAutorizar: boolean; pessoaId: string; concluir: () => boolean }>
  paraVoce: typeof paraVoce
  ITENS_MENU: typeof ITENS_MENU
  buscaPedida: typeof buscaPedida
  cargaPronta: typeof cargaPronta
}
type Menu = { usePendencias: typeof usePendencias; montarGancho: typeof montarGancho }

const ENV = { VITE_SUPABASE_URL: 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co', VITE_SUPABASE_PUBLISHABLE_KEY: 'chave-de-mentira' }
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const linhas = (quantas: number, linha: (n: number) => Linha) => Array.from({ length: quantas }, (_, i) => linha(i + 1))
const INSTANTE = /^\d{4}-\d\d-\d\dT/

/** Menor, igual ou maior, como o banco: os instantes pelo momento, os números pelo valor. */
function comparar(a: unknown, b: string): number {
  const [x, y] = INSTANTE.test(String(a)) ? [Date.parse(String(a)), Date.parse(b)] : typeof a === 'number' ? [a, Number(b)] : [String(a), b]
  return x < y ? -1 : x > y ? 1 : 0
}

function atende(linha: Linha, coluna: string, filtro: string): boolean {
  const [, nao, op, alvo] = /^(not\.)?(eq|neq|is|gte|gt|lte|lt)\.(.*)$/.exec(filtro) ?? []
  if (op === undefined) return true
  const valor = linha[coluna] ?? null
  const c = valor === null ? NaN : comparar(valor, alvo)
  const certo = { eq: c === 0, neq: c !== 0 && valor !== null, is: alvo === 'null' && valor === null, gte: c >= 0, gt: c > 0, lte: c <= 0, lt: c < 0 }[op as 'eq']
  return nao ? !certo : certo
}

describe('os totais e as contagens da lista inteira (#228)', () => {
  let telas: Telas
  let menu: Menu
  let banco: Record<string, Linha[]>
  let pedidos: { metodo: string; url: URL }[]
  let comErro: string[]
  /** a contagem chega sem o número (o cabeçalho content-range) */
  let semNumero: boolean
  const fetchDeVerdade = globalThis.fetch

  before(async () => {
    telas = await montar<Telas>(
      'totais-inteiros-telas',
      `export { DespesasEsperando } from './src/telas/financeiro/Despesas'
       export { paraVoce } from './src/estado/resumos'
       export { ITENS_MENU } from './src/componentes/menu'
       export { buscaPedida, cargaPronta } from './testes/unidade/apoio/useCarregarDeMentira'`,
      ENV,
      { 'src/estado/useCarregar.ts': 'testes/unidade/apoio/useCarregarDeMentira.ts' },
    )
    menu = await montar<Menu>(
      'totais-inteiros-menu',
      `export { usePendencias } from './src/estado/pendencias'
       export { montarGancho } from 'react'`,
      ENV,
      { react: 'testes/unidade/apoio/reactDeMentira.ts' },
    )
    globalThis.fetch = (async (endereco: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(endereco))
      const metodo = init?.method ?? 'GET'
      pedidos.push({ metodo, url })
      const tabela = url.pathname.replace('/rest/v1/', '')
      if (comErro.includes(tabela)) return Response.json({ code: 'P0001', message: 'falha de mentira' }, { status: 400 })
      const achadas = (banco[tabela] ?? []).filter((l) => [...url.searchParams].every(([coluna, filtro]) => atende(l, coluna, filtro)))
        // o encontro que a pessoa não vê (arquivado): com !inner, a linha não vem
        .filter((l) => !url.searchParams.get('select')?.includes('encontros!inner') || l.encontro !== null)
      if (metodo === 'HEAD') return new Response(null, { headers: semNumero ? {} : { 'content-range': `*/${achadas.length}` } })
      const ordem = (url.searchParams.get('order') ?? '').split(',').filter(Boolean).map((c) => c.split('.'))
      achadas.sort((a, b) => {
        for (const [coluna, sentido] of ordem) {
          const c = comparar(a[coluna], String(b[coluna]))
          if (c !== 0) return sentido === 'desc' ? -c : c
        }
        return 0
      })
      const pular = Number(url.searchParams.get('offset') ?? 0)
      return Response.json(achadas.slice(pular, pular + Math.min(Number(url.searchParams.get('limit') ?? 1000), 1000)))
    }) as typeof fetch
  })
  after(() => {
    globalThis.fetch = fetchDeVerdade
  })
  beforeEach(() => {
    banco = {}
    pedidos = []
    comErro = []
    semNumero = false
    telas.cargaPronta.atual = { situacao: 'carregando' }
    mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-22T10:00:00-03:00') })
  })
  afterEach(() => mock.timers.reset())

  describe('Autorizadas neste mês', () => {
    /** Uma despesa autorizada; a tabela e a visão têm a coluna de quem autorizou com nomes diferentes. */
    const despesa = (n: number, autorizado_em: string, mais: Linha = {}): Linha => ({
      id: id(n), tipo: 'saida', situacao: 'efetivado', valor: 10, data: '2026-12-01', descricao: `Despesa ${n}`, criado_em: autorizado_em,
      autorizado_em: new Date(autorizado_em).toISOString(), autorizado_por: id(9), autorizado_por_id: id(9), arquivado_em: null, ...mais,
    })
    const guardar = (despesas: Linha[]) => {
      banco.lancamentos = despesas
      banco.vw_lancamentos = despesas.filter((d) => d.arquivado_em === null)
    }
    async function abrir(): Promise<string> {
      const desenhar = () =>
        renderToStaticMarkup(h(MemoryRouter, null, h(telas.DespesasEsperando, { podeAutorizar: true, pessoaId: id(1), concluir: () => true }))).replaceAll('\u00a0', ' ')
      desenhar()
      telas.cargaPronta.atual = proximaCarga({ situacao: 'carregando' }, await telas.buscaPedida.atual())
      return desenhar()
    }

    it('com 1.250 despesas no mês, o total é o de todas, e a última é a mais nova', async () => {
      guardar(linhas(1250, (n) => despesa(n, new Date(Date.parse('2026-12-01T08:00:00-03:00') + n * 60_000).toISOString(), { data: n === 1250 ? '2026-12-20' : '2026-12-01' })))
      const html = await abrir()
      assert.ok(html.includes('1250 despesas · R$ 12.500,00 · a última em 20/12/2026 (Despesa 1250)'), html)
    })

    it('a virada do mês é a de Parauapebas: entra das 0h do dia 1º até as 23h59 do último dia', async () => {
      guardar([
        despesa(1, '2026-11-30T23:59:59-03:00', { valor: 1 }),
        despesa(2, '2026-12-01T00:00:00-03:00', { valor: 20 }),
        despesa(3, '2026-12-31T23:59:59-03:00', { valor: 300 }),
        despesa(4, '2027-01-01T00:00:00-03:00', { valor: 4000 }),
      ])
      mock.timers.setTime(Date.parse('2026-12-31T22:30:00-03:00')) // no UTC já é janeiro
      assert.match(await abrir(), /2 despesas · R\$ 320,00/)
      mock.timers.setTime(Date.parse('2027-01-01T00:30:00-03:00'))
      assert.match(await abrir(), /1 despesa · R\$ 4\.000,00/)
    })

    it('só entra a despesa autorizada que vale: nem a entrada, a cancelada, a arquivada ou a que não passou pelo presidente', async () => {
      const dia = '2026-12-10T10:00:00-03:00'
      guardar([
        despesa(1, dia),
        despesa(2, dia, { tipo: 'entrada' }),
        despesa(3, dia, { situacao: 'cancelado' }),
        despesa(4, dia, { arquivado_em: dia }),
        despesa(5, dia, { autorizado_por: null, autorizado_por_id: null }),
      ])
      assert.match(await abrir(), /1 despesa · R\$ 10,00/)
    })

    it('sem nenhuma, a frase de sempre', async () => {
      assert.ok((await abrir()).includes('Nenhuma despesa autorizada neste mês.'))
    })
  })

  describe('o que espera alguém, no menu e no Início', () => {
    /** Os pendentes são os mais antigos: a lista das "últimas" (200 ou 300) não os alcança. */
    const encher = () => {
      const quando = (n: number) => new Date(Date.parse('2026-01-01T12:00:00Z') + n * 3_600_000).toISOString()
      const situacao = (n: number) => (n <= 5 ? 'solicitado' : n <= 8 ? 'retirado' : 'devolvido')
      // retirados: o 6 e o 7 passaram do dia; o 8 devolve hoje e ainda não atrasou
      const devolucao = (n: number) => (n === 8 ? '2026-12-22' : '2026-12-21')
      banco.emprestimos = linhas(400, (n) => ({ id: id(n), situacao: situacao(n), retirada: quando(n).slice(0, 10), devolucao: devolucao(n), solicitante: { nome: 'Fulano' } }))
      banco.justificativas_falta = [
        ...linhas(300, (n) => ({ id: id(n), situacao: n <= 4 ? 'pendente' : 'aceita', enviada_em: quando(n), arquivado_em: null })),
        { id: id(998), situacao: 'pendente', enviada_em: quando(1), arquivado_em: null, encontro: null }, // de um encontro arquivado: a tela não mostra
        { id: id(999), situacao: 'pendente', enviada_em: quando(1), arquivado_em: quando(2) },
      ]
      // 30 dos ministros (os mais antigos) e 210 das igrejas
      banco.pedidos_correcao = [
        ...linhas(240, (n) => ({ id: id(n), pessoa_id: n <= 30 ? id(n) : null, situacao: 'pendente', criado_em: quando(n), arquivado_em: null })),
        { id: id(998), pessoa_id: id(1), situacao: 'atendido', criado_em: quando(1), arquivado_em: null },
        { id: id(999), pessoa_id: id(1), situacao: 'pendente', criado_em: quando(1), arquivado_em: quando(2) },
      ]
    }

    async function noMenu(...chaves: (keyof Pendencias)[]): Promise<Pendencias> {
      const modulo = { chave: 'teste', funcoes: chaves.map((pendencia) => ({ pendencia })) } as unknown as ModuloDoMenu
      const gancho = menu.montarGancho(menu.usePendencias, modulo, ['presidencia'], '/')
      for (let i = 0; i < 200 && Object.keys(gancho.atual).length === 0; i++) await new Promise((r) => setTimeout(r, 5))
      const { atual } = gancho
      gancho.desmontar()
      return atual
    }

    const conta: MinhaConta = { pessoaId: id(1), nome: 'Pb. Fictício', perfis: ['presidencia'] }
    /** O Início com os módulos das assembleias e do patrimônio abertos. */
    async function noInicio() {
      const itens = telas.ITENS_MENU.filter((i) => ['/assembleias', '/patrimonio'].includes(i.caminho))
      const antes = itens.map((i) => i.pronto)
      itens.forEach((i) => (i.pronto = true))
      try {
        const r = await telas.paraVoce(conta)
        assert.equal(r.erro, null)
        return { faltou: r.dados?.faltou, numeros: Object.fromEntries((r.dados?.itens ?? []).filter((i) => i.contagem).map((i) => [i.chave, i.forte])) }
      } finally {
        itens.forEach((i, n) => (i.pronto = antes[n]))
      }
    }

    it('o menu conta também os mais antigos', async () => {
      encher()
      assert.deepEqual(await noMenu('emprestimos', 'justificativas', 'correcoes', 'igrejasCorrecoes'), { emprestimos: 5, justificativas: 4, correcoes: 30, igrejasCorrecoes: 210 })
    })

    it('o Início conta também os mais antigos, com as devoluções atrasadas', async () => {
      encher()
      const { faltou, numeros } = await noInicio()
      assert.deepEqual(faltou, [])
      assert.deepEqual(numeros, { emprestimos: '5', devolucoes: '2', correcoes: '240', justificativas: '4' })
    })

    it('a conta é feita no banco: nenhuma linha dessas tabelas vem para o aparelho', async () => {
      encher()
      await noMenu('emprestimos', 'justificativas', 'correcoes', 'igrejasCorrecoes')
      await noInicio()
      const tabelas = ['emprestimos', 'justificativas_falta', 'pedidos_correcao']
      const delas = pedidos.filter((p) => tabelas.some((t) => p.url.pathname.endsWith(`/${t}`)))
      assert.ok(delas.length > 0)
      assert.deepEqual(delas.filter((p) => p.metodo !== 'HEAD'), [])
    })

    it('a contagem que falha, ou que chega sem o número, não vira zero: o Início diz o que não chegou, uma vez cada', async () => {
      encher()
      const faltam = ['os pedidos de correção no cadastro', 'as justificativas de falta', 'os empréstimos do patrimônio']
      comErro = ['emprestimos', 'justificativas_falta', 'pedidos_correcao']
      assert.deepEqual((await noInicio()).faltou, faltam)
      comErro = []
      semNumero = true
      assert.deepEqual((await noInicio()).faltou, ['os pedidos de associação', ...faltam])
      assert.deepEqual(await noMenu('emprestimos', 'comprovantes'), { comprovantes: 0 })
    })
  })
})
