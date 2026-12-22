// Os totais e as contagens saem da lista inteira, e não só das últimas (#228): "Autorizadas neste mês", no Financeiro, e
// as justificativas, os empréstimos e as correções que esperam alguém, no menu e no Início. E as telas de decidir trazem
// todos os pendentes, para o número bater com a lista: só os já decididos têm limite (#230), também nas perguntas do
// Conselho Fiscal e nas trocas de igreja (#232). As telas e o cliente do
// Supabase são os de verdade; o servidor de mentira entende os filtros, a ordem, o limite e a contagem, corta em mil e
// devolve os instantes em UTC. Rodar: npm test

import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, describe, it, mock } from 'node:test'
import { createElement as h, type ComponentType, type Context, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import type { ITENS_MENU, Modulo as ModuloDoMenu } from '../../src/componentes/menu.ts'
import type { MinhaConta } from '../../src/dados/perfis.ts'
import type { Pendencias, usePendencias } from '../../src/estado/pendencias.ts'
import type { listarEsclarecimentos } from '../../src/dados/conselhoFiscal.ts'
import type { ValorSessao } from '../../src/estado/contexto.ts'
import type { paraVoce } from '../../src/estado/resumos.ts'
import { proximaCarga } from '../../src/utilitarios/carga.ts'
import { montar } from './apoio/montar.ts'
import type { montarGancho } from './apoio/reactDeMentira.ts'
import type { buscaPedida, cargaPronta } from './apoio/useCarregarDeMentira.ts'

type Linha = Record<string, unknown>
type Lista = { dados: Linha[]; erro: null } | { dados: null; erro: string }
type Telas = {
  DespesasEsperando: ComponentType<{ podeAutorizar: boolean; pessoaId: string; concluir: () => boolean }>
  FaltasEJustificativas: ComponentType
  CorrecoesPendentes: ComponentType
  CorrecoesDaIgreja: ComponentType
  listarJustificativas: () => Promise<Lista>
  listarEmprestimos: () => Promise<Lista>
  listarPedidosCorrecao: () => Promise<Lista>
  listarEsclarecimentos: typeof listarEsclarecimentos
  Esclarecimentos: ComponentType
  TrocasPendentes: ComponentType
  ContextoSessao: Context<ValorSessao | null>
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
  const lista = /^in\.\((.*)\)$/.exec(filtro)?.[1].split(',')
  if (lista) return lista.includes(String(linha[coluna]))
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
  /** o pedido que falha, pelos filtros (uma das contas da mesma tabela) */
  let falhaSe: (url: URL) => boolean
  /** o pedido (o 1º é 1) que falha */
  let falhaNo: number | null
  /** a contagem chega sem o número (o cabeçalho content-range) */
  let semNumero: boolean
  const fetchDeVerdade = globalThis.fetch

  before(async () => {
    telas = await montar<Telas>(
      'totais-inteiros-telas',
      `export { DespesasEsperando } from './src/telas/financeiro/Despesas'
       export { FaltasEJustificativas } from './src/telas/assembleias/Presenca'
       export { CorrecoesPendentes } from './src/telas/portal/PedidosCorrecao'
       export { CorrecoesDaIgreja } from './src/telas/igrejas/CorrecoesDaIgreja'
       export { listarJustificativas } from './src/dados/encontros'
       export { listarEmprestimos } from './src/dados/patrimonio'
       export { listarPedidosCorrecao } from './src/dados/igrejas'
       export { listarEsclarecimentos } from './src/dados/conselhoFiscal'
       export { Esclarecimentos } from './src/telas/conselho/ConselhoFiscal'
       export { TrocasPendentes } from './src/telas/ministros/TrocasPendentes'
       export { ContextoSessao } from './src/estado/contexto'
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
      if (comErro.includes(tabela) || pedidos.length === falhaNo || falhaSe(url)) return Response.json({ code: 'P0001', message: 'falha de mentira' }, { status: 400 })
      if (tabela === 'rpc/prazos_dos_perfis') return Response.json({ hoje: '2026-12-22', perfis: [] })
      const achadas = (banco[tabela] ?? []).filter((l) => [...url.searchParams].every(([coluna, filtro]) => atende(l, coluna, filtro)))
        // o encontro que a pessoa não vê (arquivado): com !inner, a linha não vem
        .filter((l) => !url.searchParams.get('select')?.includes('encontros!inner') || l.encontro !== null)
      if (metodo === 'HEAD') return new Response(null, { headers: semNumero ? {} : { 'content-range': `*/${achadas.length}` } })
      const ordem = (url.searchParams.get('order') ?? '').split(',').filter(Boolean).map((c) => c.split('.'))
      const pular = Number(url.searchParams.get('offset') ?? 0)
      // no empate, cada página vem de um jeito: sem uma ordem que desempate, uns se repetem e outros faltam
      if ((pular / 1000) % 2) achadas.reverse()
      achadas.sort((a, b) => {
        for (const [coluna, sentido] of ordem) {
          const c = comparar(a[coluna], String(b[coluna]))
          if (c !== 0) return sentido === 'desc' ? -c : c
        }
        return 0
      })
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
    falhaNo = null
    falhaSe = () => false
    semNumero = false
    telas.cargaPronta.atual = { situacao: 'carregando' }
    mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-22T10:00:00-03:00') })
  })
  afterEach(() => mock.timers.reset())

  /** Abre a tela: ela pede a busca, o servidor responde e a tela se desenha de novo. */
  async function abrirTela(tela: ReactNode): Promise<string> {
    const desenhar = () => renderToStaticMarkup(h(MemoryRouter, null, tela)).replaceAll('\u00a0', ' ')
    telas.cargaPronta.atual = { situacao: 'carregando' }
    desenhar()
    telas.cargaPronta.atual = proximaCarga({ situacao: 'carregando' }, await telas.buscaPedida.atual())
    return desenhar()
  }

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
    const abrir = () => abrirTela(h(telas.DespesasEsperando, { podeAutorizar: true, pessoaId: id(1), concluir: () => true }))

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
    const quando = (n: number) => new Date(Date.parse('2026-01-01T12:00:00Z') + n * 3_600_000).toISOString()
    const doEncontro = (n: number) => ({ texto: 'Viagem', motivo_decisao: null, encontro: { id: id(1), titulo: 'AGO fictícia', inicio: quando(1) }, pessoa: { nome: `Ministro ${n}.` } })
    const oPedido = (n: number) => ({ campo: n <= 30 ? 'nome' : 'igreja_nome', valor_atual: 'Antes', valor_pedido: 'Depois', texto: '', pessoa: { nome: `Ministro ${n}.` }, autor: { nome: 'Quem pediu' }, igreja: { nome: `Igreja ${n}.` } })
    const encher = () => {
      const situacao = (n: number) => (n <= 5 ? 'solicitado' : n <= 8 ? 'retirado' : 'devolvido')
      // retirados: o 6 e o 7 passaram do dia; o 8 devolve hoje e ainda não atrasou
      const devolucao = (n: number) => (n === 8 ? '2026-12-22' : '2026-12-21')
      banco.emprestimos = linhas(400, (n) => ({ id: id(n), situacao: situacao(n), retirada: quando(n).slice(0, 10), devolucao: devolucao(n), solicitante: { nome: 'Fulano' } }))
      banco.justificativas_falta = [
        ...linhas(300, (n) => ({ id: id(n), situacao: n <= 4 ? 'pendente' : 'aceita', enviada_em: quando(n), arquivado_em: null, ...doEncontro(n) })),
        { id: id(998), situacao: 'pendente', enviada_em: quando(1), arquivado_em: null, encontro: null }, // de um encontro arquivado: a tela não mostra
        { id: id(999), situacao: 'pendente', enviada_em: quando(1), arquivado_em: quando(2) },
      ]
      // 30 dos ministros (os mais antigos) e 210 das igrejas
      banco.pedidos_correcao = [
        ...linhas(240, (n) => ({ id: id(n), pessoa_id: n <= 30 ? id(n) : null, situacao: 'pendente', criado_em: quando(n), arquivado_em: null, ...oPedido(n) })),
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
      assert.deepEqual(numeros, { emprestimos: '5', devolucoes: '2', correcoes: '30', 'correcoes-igreja': '210', justificativas: '4' })
    })

    it('no Início, cada número das correções abre a tela que mostra aquela lista', async () => {
      encher()
      const r = await telas.paraVoce(conta)
      const linha = (chave: string) => r.dados?.itens.filter((i) => i.chave === chave).map((i) => `${i.forte} ${i.texto} → ${i.para}`)
      assert.deepEqual(linha('correcoes'), ['30 pedidos de correção no cadastro → /ministros/correcoes'])
      assert.deepEqual(linha('correcoes-igreja'), ['210 correções da igreja para conferir → /igrejas/conferir/correcoes'])
    })

    it('uma das duas contas das correções que falha: o Início diz qual, e o número da outra continua', async () => {
      encher()
      const daIgreja = (url: URL) => url.pathname.endsWith('/pedidos_correcao') && url.searchParams.get('pessoa_id') === 'is.null'
      const dosMinistros = (url: URL) => url.pathname.endsWith('/pedidos_correcao') && url.searchParams.get('pessoa_id') === 'not.is.null'
      const correcoes = async (qual: (url: URL) => boolean) => {
        falhaSe = qual
        const { faltou, numeros } = await noInicio()
        return { faltou, ministros: numeros.correcoes, igrejas: numeros['correcoes-igreja'] }
      }
      assert.deepEqual(await correcoes(daIgreja), { faltou: ['as correções da igreja para conferir'], ministros: '30', igrejas: undefined })
      assert.deepEqual(await correcoes(dosMinistros), { faltou: ['os pedidos de correção no cadastro'], ministros: undefined, igrejas: '210' })
    })

    it('no menu, a soma com uma parte que falhou fica sem número, e não com o número menor', async () => {
      encher()
      banco.pedidos_troca_igreja = linhas(3, (n) => ({ id: id(n), situacao: 'pendente', criado_em: quando(n), arquivado_em: null }))
      assert.deepEqual(await noMenu('correcoes', 'comprovantes'), { correcoes: 33, comprovantes: 0 })
      comErro = ['pedidos_correcao']
      assert.deepEqual(await noMenu('correcoes', 'igrejasConferir', 'igrejasNovas', 'comprovantes'), { igrejasNovas: 0, comprovantes: 0 })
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
      const faltam = ['os pedidos de correção no cadastro', 'as correções da igreja para conferir', 'as justificativas de falta', 'os empréstimos do patrimônio']
      comErro = ['emprestimos', 'justificativas_falta', 'pedidos_correcao']
      assert.deepEqual((await noInicio()).faltou, faltam)
      comErro = []
      semNumero = true
      assert.deepEqual((await noInicio()).faltou, ['os pedidos de associação', ...faltam])
      assert.deepEqual(await noMenu('emprestimos', 'comprovantes'), { comprovantes: 0 })
    })

    describe('a tela de decidir traz todos os pendentes (#230)', () => {
      const gets = (tabela: string) => pedidos.filter((p) => p.metodo === 'GET' && p.url.pathname.endsWith(`/${tabela}`))
      /** Os nomes de mentira ("Ministro 4."), na ordem em que aparecem no trecho. */
      const nomes = (html: string, qual: string) => [...html.matchAll(new RegExp(`${qual} (\\d+)\\.`, 'g'))].map((m) => Number(m[1]))

      it('justificativas: as 4 mais antigas aparecem, da mais nova para a mais velha, e as decididas seguem limitadas', async () => {
        encher()
        const html = await abrirTela(h(telas.FaltasEJustificativas))
        assert.ok(html.includes('Justificativas para decidir (4)'), html)
        const [pendentes, decididas] = html.split('Já decididas (últimas 30)')
        assert.deepEqual([...new Set(nomes(pendentes, 'Ministro'))], [4, 3, 2, 1])
        assert.deepEqual(nomes(decididas, 'Ministro'), Array.from({ length: 30 }, (_, i) => 300 - i))
        const r = await telas.listarJustificativas()
        assert.equal(r.dados?.length, 205) // com a de encontro arquivado, que a tela não mostra
        assert.equal(new Set(r.dados?.map((j) => j.id)).size, 205, 'nenhuma repetida')
      })

      it('justificativas: com 250 esperando, as últimas decididas continuam na tela', async () => {
        banco.justificativas_falta = linhas(300, (n) => ({ id: id(n), situacao: n <= 50 ? 'aceita' : 'pendente', enviada_em: quando(n), arquivado_em: null, ...doEncontro(n) }))
        const html = await abrirTela(h(telas.FaltasEJustificativas))
        assert.ok(html.includes('Justificativas para decidir (250)') && html.includes('Já decididas (últimas 30)'), html.slice(0, 900))
      })

      it('empréstimos: todos os que estão em andamento, e os 300 últimos já encerrados', async () => {
        encher()
        banco.emprestimos[8] = { ...banco.emprestimos[8], situacao: 'aprovado' }
        const r = await telas.listarEmprestimos()
        const de = (...s: string[]) => r.dados?.filter((e) => s.includes(String(e.situacao))).map((e) => e.id)
        assert.deepEqual(de('solicitado', 'aprovado', 'retirado')?.sort(), linhas(9, (n) => ({ id: id(n) })).map((l) => l.id))
        const encerrados = new Set(de('devolvido'))
        assert.equal(encerrados.size, 300)
        assert.ok(encerrados.has(id(400)) && !encerrados.has(id(20)))
      })

      it('justificativas e empréstimos: com 1.200 esperando, todos empatados na ordem, vêm todos, uma vez cada', async () => {
        const mesmoInstante = (n: number) => (n <= 1200 ? quando(1) : quando(n))
        banco.justificativas_falta = linhas(1250, (n) => ({ id: id(n), situacao: n <= 1200 ? 'pendente' : 'aceita', enviada_em: mesmoInstante(n), arquivado_em: null, ...doEncontro(n) }))
        banco.emprestimos = linhas(1250, (n) => ({ id: id(n), situacao: n <= 1200 ? 'solicitado' : 'devolvido', retirada: mesmoInstante(n).slice(0, 10), devolucao: '2026-12-30', solicitante: { nome: 'Fulano' } }))
        for (const lista of [telas.listarJustificativas, telas.listarEmprestimos]) {
          const r = await lista()
          assert.equal(r.dados?.length, 1250)
          assert.equal(new Set(r.dados?.map((l) => l.id)).size, 1250, 'nenhum repetido')
        }
      })

      it('empréstimos: o recusado e o cancelado contam como encerrados', async () => {
        const situacoes = ['devolvido', 'recusado', 'cancelado']
        banco.emprestimos = linhas(330, (n) => ({ id: id(n), situacao: situacoes[n % 3], retirada: quando(n).slice(0, 10), devolucao: '2026-12-01', solicitante: { nome: 'Fulano' } }))
        const r = await telas.listarEmprestimos()
        assert.equal(r.dados?.length, 300)
        assert.deepEqual([...new Set(r.dados?.map((e) => e.situacao))].sort(), ['cancelado', 'devolvido', 'recusado'])
      })

      it('correções dos ministros e das igrejas: todas, da mais nova para a mais velha, e os números batem com o menu', async () => {
        encher()
        const dosMinistros = await abrirTela(h(telas.CorrecoesPendentes))
        assert.ok(dosMinistros.includes('Correções no cadastro (30)'), dosMinistros.slice(0, 900))
        assert.deepEqual([...new Set(nomes(dosMinistros, 'Ministro'))], Array.from({ length: 30 }, (_, i) => 30 - i))
        const dasIgrejas = await abrirTela(h(telas.CorrecoesDaIgreja))
        assert.deepEqual([...new Set(nomes(dasIgrejas, 'Igreja'))], Array.from({ length: 210 }, (_, i) => 240 - i))
      })

      it('correções: sem pedir só as pendentes, continuam as últimas 200', async () => {
        encher()
        const r = await telas.listarPedidosCorrecao()
        assert.deepEqual(r.dados?.map((p) => p.id), Array.from({ length: 200 }, (_, i) => id(240 - i)))
      })

      it('correções: com 1.200 gravadas juntas, vêm todas uma vez, e os anexos são buscados de 100 em 100', async () => {
        banco.pedidos_correcao = linhas(1200, (n) => ({ id: id(n), pessoa_id: id(n), situacao: 'pendente', criado_em: quando(1), arquivado_em: null, ...oPedido(1), pessoa: { nome: `Ministro ${n}.` } }))
        banco.pedidos_correcao_anexos = linhas(1200, (n) => ({ id: id(n), pedido_id: id(n), papel: 'prova', criado_em: quando(1), arquivado_em: null }))
        const html = await abrirTela(h(telas.CorrecoesPendentes))
        assert.equal(new Set(nomes(html, 'Ministro')).size, 1200)
        assert.equal(new Set(html.match(/\/ministros\/correcoes\/[0-9a-f-]{36}/g)).size, 1200, 'todos têm o documento para conferir')
        assert.ok(gets('pedidos_correcao_anexos').every((p) => (p.url.searchParams.get('pedido_id') ?? '').split(',').length <= 100))
      })

      describe('as perguntas do Conselho Fiscal e as trocas de igreja (#232)', () => {
        const pergunta = (n: number, respondida: boolean, mais: Linha = {}): Linha => ({
          id: id(n), competencia: n % 2 ? '2026-04-01' : '2026-05-01', lancamento_id: null, lancamento: null, pergunta: `Pergunta ${n}.`, perguntado_em: quando(n), perguntado_por: id(9),
          resposta: respondida ? 'Segue' : null, resposta_arquivo: null, respondido_em: respondida ? quando(n + 1) : null, respondido_por: respondida ? id(8) : null, arquivado_em: null, ...mais,
        })
        const sessao: ValorSessao = {
          estado: { situacao: 'logado', sessao: { usuarioId: 'u-ficticio', email: 'tesouraria@exemplo.invalido' } as never, conta: { tipo: 'ok', conta } },
          sair: async () => {},
          saindo: false,
          recarregarConta: () => {},
        }

        it('as sem resposta mais antigas aparecem na tela, no menu e no Início, e as respondidas seguem limitadas às últimas 300', async () => {
          banco.esclarecimentos = linhas(400, (n) => pergunta(n, n > 4))
          const html = await abrirTela(h(telas.ContextoSessao.Provider, { value: sessao }, h(telas.Esclarecimentos)))
          assert.ok(html.includes('Esperando a tesouraria (4)') && html.includes('Respondidas (300)'), html.slice(0, 900))
          assert.deepEqual([...new Set(nomes(html, 'Pergunta'))], [4, 3, 2, 1, ...Array.from({ length: 300 }, (_, i) => 400 - i)])
          assert.deepEqual(await noMenu('esclarecimentos'), { esclarecimentos: 4 })
          assert.equal((await noInicio()).numeros['conselho-perguntas'], '4')
        })

        it('com 1.200 sem resposta, empatadas na ordem, vêm todas, uma vez cada', async () => {
          banco.esclarecimentos = linhas(1250, (n) => pergunta(n, n > 1200, { perguntado_em: quando(1) }))
          const r = await telas.listarEsclarecimentos()
          assert.equal(r.dados?.length, 1250)
          assert.equal(new Set(r.dados?.map((e) => e.id)).size, 1250, 'nenhuma repetida')
        })

        it('na tela do mês, só as perguntas dele, e as arquivadas ficam de fora', async () => {
          banco.esclarecimentos = [...linhas(700, (n) => pergunta(n, n > 4)), pergunta(701, false, { arquivado_em: quando(702) })]
          const r = await telas.listarEsclarecimentos('2026-04-01')
          assert.deepEqual([...new Set(r.dados?.map((e) => e.competencia))], ['2026-04-01'])
          assert.deepEqual(r.dados?.filter((e) => !e.respondido_em).map((e) => e.id), [id(3), id(1)])
          assert.equal(r.dados?.length, 302)
          assert.ok(!(await telas.listarEsclarecimentos()).dados?.some((e) => e.id === id(701)))
        })

        it('com poucas perguntas, um pedido só; e qualquer pedido que falha é erro', async () => {
          banco.esclarecimentos = linhas(20, (n) => pergunta(n, n > 4))
          await telas.listarEsclarecimentos()
          assert.equal(gets('esclarecimentos').length, 1)
          banco.esclarecimentos = linhas(400, (n) => pergunta(n, n > 4))
          for (const n of [1, 2, 3, 4]) {
            pedidos = []
            falhaNo = n
            const r = await telas.listarEsclarecimentos()
            assert.ok(r.dados === null && r.erro, `pedido ${n}`)
          }
        })

        it('as trocas de igreja: com 1.200 esperando, empatadas na ordem, vêm todas, uma vez cada, da mais antiga para a mais nova', async () => {
          const troca = (n: number, criado_em: string, situacao = 'pendente') => ({ id: id(n), pessoa_id: id(n), pessoa: { nome: `Ministro ${n}.` }, situacao, igreja_id: null, igreja: null, igreja_informada: 'Igreja', funcao: null, criado_em, arquivado_em: null })
          banco.pedidos_troca_igreja = [...linhas(1200, (n) => troca(n, quando(2))), troca(1201, quando(1)), troca(1202, quando(1), 'aprovado')]
          const html = await abrirTela(h(telas.TrocasPendentes))
          assert.ok(html.includes('Trocas de igreja (1201)'), html.slice(0, 600))
          const vieram = [...new Set(nomes(html, 'Ministro'))]
          assert.equal(vieram.length, 1201)
          assert.equal(vieram[0], 1201)
          assert.deepEqual(await noMenu('correcoes'), { correcoes: 1201 })
        })
      })

      it('com poucos registros, nenhum pedido a mais', async () => {
        encher()
        for (const t of ['emprestimos', 'justificativas_falta', 'pedidos_correcao']) banco[t] = banco[t].slice(0, 20)
        await telas.listarEmprestimos()
        await telas.listarJustificativas()
        await abrirTela(h(telas.CorrecoesPendentes))
        assert.deepEqual(['emprestimos', 'justificativas_falta', 'pedidos_correcao', 'pedidos_correcao_anexos'].map((t) => gets(t).length), [1, 1, 1, 1])
      })

      it('qualquer pedido que falha é erro na tela, e não a lista pela metade', async () => {
        encher()
        for (const lista of [telas.listarJustificativas, telas.listarEmprestimos]) {
          for (const n of [1, 2, 3]) {
            pedidos = []
            falhaNo = n
            const r = await lista()
            assert.equal(r.dados, null, `pedido ${n}`)
            assert.ok(r.erro)
          }
        }
      })
    })
  })
})
