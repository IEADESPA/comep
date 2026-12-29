// As listas que crescem com o cadastro vêm inteiras (#224). O servidor devolve no máximo mil linhas por pedido
// (max_rows, em supabase/config.toml) e corta o resto sem avisar. O teste roda as leituras de verdade (o cliente do
// Supabase inclusive) contra um servidor de mentira que corta em mil e, no empate da ordem, devolve cada página de um
// jeito: a leitura sem uma ordem que desempate repete uns e pula outros.
// Rodar: npm test

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, beforeEach, describe, it } from 'node:test'
import { montar } from './apoio/montar.ts'

type Resposta = { dados: Linha[]; erro: null } | { dados: null; erro: string }
type Linha = Record<string, unknown>
type Leituras = Record<string, (...args: unknown[]) => Promise<Resposta>>

const MAXIMO = 1000
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
/** nomes, datas e valores que se repetem (os homônimos e o que foi gravado junto): a ordem precisa desempatar */
const nome = (n: number) => `Ministro de Teste ${n % 7}`
const quando = (n: number) => `2026-12-${String((n % 5) + 1).padStart(2, '0')}T12:00:00Z`

/** cada leitura: o endereço, a coluna que não se repete e como é uma linha */
const LEITURAS: { funcao: string; args?: unknown[]; caminho: string; unica: string; linha: (n: number) => Linha }[] = [
  { funcao: 'listarAssociados', caminho: 'vw_associados', unica: 'id', linha: (n) => ({ id: id(n), pessoa_id: id(n), nome: nome(n) }) },
  { funcao: 'situacaoDeTodos', caminho: 'vw_situacao_contribuicao', unica: 'pessoa_id', linha: (n) => ({ pessoa_id: id(n), nome: nome(n) }) },
  { funcao: 'listarPendencias', caminho: 'vw_pendencias_credencial', unica: 'pessoa_id', linha: (n) => ({ pessoa_id: id(n), nome: nome(n) }) },
  { funcao: 'listarMinistrosALigar', caminho: 'vw_ministros_a_ligar', unica: 'pessoa_id', linha: (n) => ({ pessoa_id: id(n), desde: quando(n) }) },
  { funcao: 'listarPedidos', caminho: 'pedidos_associacao', unica: 'id', linha: (n) => ({ id: id(n), enviado_em: quando(n) }) },
  { funcao: 'informesPendentes', caminho: 'informes_pagamento', unica: 'id', linha: (n) => ({ id: id(n), pessoa_id: id(n % 3), criado_em: quando(n) }) },
  { funcao: 'listarIgrejas', caminho: 'rpc/fichas_das_igrejas', unica: 'id', linha: (n) => ({ id: id(n), nome: nome(n) }) },
  { funcao: 'igrejasParaEscolher', caminho: 'rpc/igrejas_para_escolher', unica: 'id', linha: (n) => ({ id: id(n), nome: nome(n) }) },
  { funcao: 'situacaoDasIgrejas', caminho: 'rpc/situacao_das_igrejas', unica: 'igreja_id', linha: (n) => ({ igreja_id: id(n) }) },
  {
    funcao: 'contribuicoesPorIgreja',
    args: [2026],
    caminho: 'rpc/contribuicoes_por_igreja',
    unica: 'igreja',
    linha: (n) => ({ igreja: `Igreja de Teste ${String(n).padStart(4, '0')}`, vencido: n % 5 }),
  },
  { funcao: 'recibosDasIgrejas', caminho: 'recibos', unica: 'id', linha: (n) => ({ id: id(n), ano: 2026 + (n % 3), numero: Math.ceil(n / 3) }) },
  { funcao: 'listarInscricoes', args: [id(1)], caminho: 'evento_inscricoes', unica: 'numero', linha: (n) => ({ id: id(n), numero: n }) },
]

describe('as listas que passam de mil linhas (#224)', () => {
  let m: Leituras
  const fetchDeVerdade = globalThis.fetch
  let banco: Record<string, Linha[]>
  let pedidos: URL[]
  /** o pedido (o 1º é 1) que falha */
  let falhaNo: number | null
  /** o que acontece no banco logo depois de cada resposta (alguém paga enquanto a lista carrega) */
  let depois: () => void
  let corpos: string[]

  /** A ordem do endereço (`nome.asc,id.asc`); no empate, a página par vem ao contrário da ímpar. */
  function ordenar(linhas: Linha[], ordem: string | null, pagina: number): Linha[] {
    const colunas = (ordem ?? '').split(',').filter(Boolean).map((c) => c.split('.'))
    return linhas
      .map((linha, i) => ({ linha, i }))
      .sort((a, b) => {
        for (const [coluna, sentido] of colunas) {
          const [x, y] = [a.linha[coluna] as string, b.linha[coluna] as string]
          if (x !== y) return (x < y ? -1 : 1) * (sentido === 'desc' ? -1 : 1)
        }
        return pagina % 2 ? b.i - a.i : a.i - b.i
      })
      .map(({ linha }) => linha)
  }

  before(async () => {
    globalThis.fetch = (async (alvo: string | URL | Request, init?: RequestInit) => {
      const url = new URL(typeof alvo === 'string' || alvo instanceof URL ? alvo : alvo.url)
      pedidos.push(url)
      corpos.push(String(init?.body ?? ''))
      if (pedidos.length === falhaNo) return Response.json({ message: 'fora do ar', code: 'XX000' }, { status: 500 })
      let linhas = banco[url.pathname.replace('/rest/v1/', '')] ?? []
      for (const [coluna, filtro] of url.searchParams) {
        const lista = /^in\.\((.*)\)$/.exec(filtro)?.[1].split(',')
        if (lista) linhas = linhas.filter((l) => lista.includes(String(l[coluna])))
        // o filtro de uma coluna que a linha de mentira não traz é sempre atendido
        const igual = /^eq\.(.*)$/.exec(filtro)?.[1]
        if (igual !== undefined) linhas = linhas.filter((l) => !(coluna in l) || String(l[coluna]) === igual)
      }
      const pular = Number(url.searchParams.get('offset') ?? 0)
      const quantas = Math.min(Number(url.searchParams.get('limit') ?? MAXIMO), MAXIMO)
      const resposta = Response.json(ordenar(linhas, url.searchParams.get('order'), pular / MAXIMO).slice(pular, pular + quantas))
      depois()
      return resposta
    }) as typeof fetch
    m = await montar<Leituras>(
      'listas-inteiras',
      `export { listarAssociados } from './src/dados/associados'
       export { situacaoDeTodos, informesPendentes } from './src/dados/financeiro'
       export { listarPendencias } from './src/dados/credencial'
       export { listarMinistrosALigar } from './src/dados/ministrosALigar'
       export { listarPedidos } from './src/dados/pedidos'
       export { listarIgrejas, igrejasParaEscolher } from './src/dados/cadastros'
       export { situacaoDasIgrejas, documentosParaConferir } from './src/dados/igrejas'
       export { contribuicoesPorIgreja } from './src/dados/prestacao'
       export { recibosDasIgrejas } from './src/dados/recibos'
       export { listarInscricoes } from './src/dados/eventos'`,
      { VITE_SUPABASE_URL: 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co', VITE_SUPABASE_PUBLISHABLE_KEY: 'chave-de-mentira' },
    )
  })
  after(() => {
    globalThis.fetch = fetchDeVerdade
  })
  beforeEach(() => {
    banco = {}
    pedidos = []
    falhaNo = null
    depois = () => {}
    corpos = []
  })

  const linhasDe = (quantas: number, linha: (n: number) => Linha) => Array.from({ length: quantas }, (_, i) => linha(i + 1))
  const pedidosA = (caminho: string) => pedidos.filter((u) => u.pathname === `/rest/v1/${caminho}`)

  it('o corte do servidor é o do config.toml', () => {
    const config = readFileSync(new URL('../../supabase/config.toml', import.meta.url), 'utf8')
    assert.equal(Number(/^max_rows = (\d+)/m.exec(config)?.[1]), MAXIMO)
  })

  for (const { funcao, args = [], caminho, unica, linha } of LEITURAS) {
    it(`${funcao}: 2.345 linhas vêm todas, cada uma uma vez`, async () => {
      banco[caminho] = linhasDe(2345, linha)
      const r = await m[funcao](...args)
      assert.equal(r.erro, null)
      assert.equal(r.dados?.length, 2345)
      assert.equal(new Set(r.dados?.map((l) => l[unica])).size, 2345, 'repetiu uns e pulou outros')
      assert.equal(pedidosA(caminho).length, 3)
    })

    it(`${funcao}: com poucos cadastros, um pedido só`, async () => {
      banco[caminho] = linhasDe(40, linha)
      const r = await m[funcao](...args)
      assert.equal(r.dados?.length, 40)
      assert.equal(pedidosA(caminho).length, 1)
    })
  }

  it('a segunda página que falha é erro na tela, e não a lista pela metade', async () => {
    banco.vw_associados = linhasDe(1500, LEITURAS[0].linha)
    falhaNo = 2
    const r = await m.listarAssociados()
    assert.equal(r.dados, null)
    assert.ok(r.erro)
  })

  it('contribuições por igreja: quem mais deve vem primeiro, e o pagamento feito entre as páginas não tira nem repete igreja', async () => {
    const igreja = LEITURAS.find((l) => l.funcao === 'contribuicoesPorIgreja')
    banco['rpc/contribuicoes_por_igreja'] = linhasDe(1500, (n) => ({ ...igreja?.linha(n), vencido: n }))
    depois = () => {
      // depois da 1ª página, a igreja que mais devia paga tudo
      banco['rpc/contribuicoes_por_igreja'][1499] = { ...banco['rpc/contribuicoes_por_igreja'][1499], vencido: 0 }
    }
    const r = await m.contribuicoesPorIgreja(2026)
    assert.equal(new Set(r.dados?.map((l) => l.igreja)).size, 1500)
    const vencidos = r.dados?.map((l) => Number(l.vencido)) ?? []
    assert.deepEqual(vencidos, [...vencidos].sort((a, b) => b - a))
    assert.deepEqual(corpos.map((c) => JSON.parse(c)), [{ p_exercicio: 2026 }, { p_exercicio: 2026 }])
  })

  describe('os documentos para conferir', () => {
    const encher = (igrejas: number, documentos: number, cargos: number) => {
      banco['rpc/fichas_das_igrejas'] = linhasDe(igrejas, (n) => ({ id: id(n), nome: `Igreja de Teste ${n}`, cadastro: 'ativo', arquivado_em: null }))
      const documento = (n: number) => ({ id: id(n), igreja_id: id((n % igrejas) + 1), tipo: 'estatuto', criado_em: quando(n), situacao: 'pendente' })
      // os cargos acrescentados, 4 por ata já conferida
      const ata = (n: number) => id(100_000 + n)
      const atas = linhasDe(Math.ceil(cargos / 4), (n) => ({ ...documento(n), id: ata(n), situacao: 'conferido' }))
      banco.igreja_documentos = [...linhasDe(documentos, documento), ...atas]
      banco.igreja_diretoria = linhasDe(cargos, (n) => ({ id: id(n), documento_id: ata(Math.ceil(n / 4)), ordem: n % 4, cargo: 'Vice', nome: nome(n) }))
    }

    it('muitos documentos, igrejas e cargos: vêm todos, e o endereço não passa de 100 ids', async () => {
      encher(350, 1500, 1200)
      const r = await m.documentosParaConferir()
      assert.equal(r.erro, null)
      assert.equal(new Set(r.dados?.map((d) => d.id)).size, 1800)
      const acrescentados = r.dados?.flatMap((d) => (d.acrescentados as Linha[] | undefined) ?? []) ?? []
      assert.equal(new Set(acrescentados.map((c) => c.id)).size, 1200)
      for (const u of pedidos) for (const v of u.searchParams.values()) if (v.startsWith('in.')) assert.ok(v.split(',').length <= 100)
    })

    it('um lote das fichas ou das atas que falha é erro na tela, e não a fila pela metade', async () => {
      for (const [cargos, tabela] of [[0, 'rpc/fichas_das_igrejas'], [800, 'igreja_documentos']] as const) {
        encher(150, 200, cargos)
        pedidos = []
        falhaNo = null
        assert.equal((await m.documentosParaConferir()).erro, null)
        // os 2 primeiros pedidos são dos documentos e dos cargos; o 4º é o segundo lote, das fichas ou das atas
        assert.equal(pedidos[3].pathname, `/rest/v1/${tabela}`)
        assert.match(pedidos[3].search, /in\./)
        pedidos = []
        falhaNo = 4
        const r = await m.documentosParaConferir()
        assert.equal(r.dados, null)
        assert.ok(r.erro)
      }
    })

    it('poucos: um pedido a cada tabela, como antes', async () => {
      encher(10, 40, 0)
      const r = await m.documentosParaConferir()
      assert.equal(r.dados?.length, 40)
      assert.deepEqual(
        pedidos.map((u) => u.pathname.replace('/rest/v1/', '')).sort(),
        ['igreja_diretoria', 'igreja_documentos', 'rpc/fichas_das_igrejas'],
      )
    })
  })
})
