// Desempenho (28/11/2026, com olho na reunião de 03/12, quando os ministros se cadastram ao vivo): as chamadas lentas
// ocupam as conexões do banco, e as outras esperam na fila. O resultado de cada função tem de continuar o MESMO.
//   1. O sino (minhas_notificacoes), em TODA página de quem tem login, chamava interno.gerar_avisos_do_dia(), que pega
//      uma trava do banco inteiro ANTES de ver se os avisos do dia já foram gerados. Agora ele só tenta gerar quando o
//      dia não foi gerado, e sem esperar a trava (pg_try_advisory_xact_lock).
//   2. A situação das igrejas chamava interno.esta_em_dia para cada vínculo atual, antes de saber se o associado estava
//      ativo; agora só para os ministros ativos, com as mesmas linhas e os mesmos números.
// Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { aplicarMigracao, como, criarBanco, criarUsuario, darPerfil } from './ambiente.ts'

type Minhas = { itens: { id: string }[]; nao_lidas: number }

describe('Desempenho — o sino não pega a trava dos avisos do dia quando o dia já foi gerado', () => {
  let db: PGlite
  let ministro: string

  /** O sino numa transação, como o PostgREST faz: devolve o resultado e quantas travas de aviso ficaram com ela. */
  const sino = (quem: string) =>
    como(db, quem, async () => {
      await db.exec('begin')
      try {
        const r = await db.query<{ r: Minhas }>('select public.minhas_notificacoes(30) as r')
        const t = await db.query<{ n: number }>(
          "select count(*)::int as n from pg_locks where locktype = 'advisory' and pid = pg_backend_pid()",
        )
        return { minhas: r.rows[0].r, travas: t.rows[0].n }
      } finally {
        await db.exec('commit')
      }
    })
  const diaGerado = async () =>
    (await db.query<{ d: string | null }>("select to_char(ultimo_dia_gerado, 'YYYY-MM-DD') as d from public.config_notificacoes where id")).rows[0].d
  const hoje = async () => (await db.query<{ d: string }>("select to_char(current_date, 'YYYY-MM-DD') as d")).rows[0].d

  before(async () => {
    db = await criarBanco()
    ministro = await criarUsuario(db, 'ministro.sino@teste.local', 'Ministro do Sino')
  })

  it('a primeira chamada do dia gera os avisos (com a trava) e marca o dia', async () => {
    await db.exec('update public.config_notificacoes set ultimo_dia_gerado = null where id')
    const r = await sino(ministro)
    assert.equal(r.travas, 1)
    assert.equal(await diaGerado(), await hoje())
  })

  it('as chamadas seguintes do mesmo dia não pegam a trava e devolvem o mesmo', async () => {
    const primeira = await sino(ministro)
    const segunda = await sino(ministro)
    assert.equal(primeira.travas, 0)
    assert.equal(segunda.travas, 0)
    assert.deepEqual(segunda.minhas, primeira.minhas)
    assert.equal(await diaGerado(), await hoje())
  })

  it('no dia seguinte (o dia gerado ficou para trás), a primeira chamada gera de novo, com a trava', async () => {
    await db.exec("update public.config_notificacoes set ultimo_dia_gerado = current_date - 1 where id")
    const r = await sino(ministro)
    assert.equal(r.travas, 1)
    assert.equal(await diaGerado(), await hoje())
  })

  it('quem não tem cadastro continua sem avisos e sem trava', async () => {
    const semCadastro = '00000000-0000-4000-8000-00000000abcd'
    const r = await sino(semCadastro)
    assert.deepEqual(r.minhas, { itens: [], nao_lidas: 0 })
    assert.equal(r.travas, 0)
  })

  // O banco de teste local tem uma conexão só (e a mesma conexão pega a própria trava de novo): a espera entre duas
  // conexões não se mede aqui. Esta guarda impede que a espera volte; a prova com duas conexões é no comep-teste.
  it('o sino só TENTA a trava (não espera quem estiver gerando); a geração continua com a trava que espera', async () => {
    const fonte = async (funcao: string) =>
      (await db.query<{ f: string }>(`select pg_get_functiondef('${funcao}'::regprocedure) as f`)).rows[0].f
    const sinoFonte = await fonte('interno.minhas_notificacoes(integer)')
    assert.match(sinoFonte, /pg_try_advisory_xact_lock\(hashtext\('comep: avisos do dia'\)\)/)
    assert.doesNotMatch(sinoFonte, /[^_]pg_advisory_xact_lock\(/)
    assert.match(await fonte('interno.gerar_avisos_do_dia(boolean)'), /[^_]pg_advisory_xact_lock\(hashtext\('comep: avisos do dia'\)\)/)
  })
})

describe('Desempenho — a situação das igrejas conta o "em dia" só dos ministros ativos, com o mesmo resultado', () => {
  let db: PGlite
  let presidencia: string
  let igrejaA: string
  let igrejaB: string

  type Linha = {
    igreja_id: string
    situacao: unknown
    ministros: number
    ministros_em_dia: number
    filiais: number
    documentos_pendentes: number
  }
  const situacao = () =>
    como(db, presidencia, async () =>
      (await db.query<Linha>('select * from public.situacao_das_igrejas() order by igreja_id')).rows,
    )
  /**
   * Quantas vezes a situação chamou interno.esta_em_dia: a diferença da contagem das funções antes e depois, na mesma
   * transação (a contagem guarda também as chamadas ainda não registradas das transações anteriores).
   */
  const chamadasDoEmDia = async () => {
    const contagem = async () =>
      (
        await db.query<{ n: number }>(
          "select coalesce(pg_stat_get_xact_function_calls('interno.esta_em_dia(uuid)'::regprocedure), 0)::int as n",
        )
      ).rows[0].n
    await db.exec("begin; set local track_functions = 'all'")
    try {
      const inicio = await contagem()
      await situacao()
      return (await contagem()) - inicio
    } finally {
      await db.exec('rollback')
    }
  }
  const um = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]

  let antes: Linha[]
  let chamadasAntes: number

  before(async () => {
    db = await criarBanco({ antesDe: '20261128203000' })
    presidencia = await criarUsuario(db, 'presidencia.desempenho@teste.local', 'Presidência de Teste')
    await darPerfil(db, presidencia, 'presidencia')
    igrejaA = (await um<{ id: string }>("insert into public.igrejas (nome) values ('Igreja Fictícia Alfa') returning id")).id
    igrejaB = (await um<{ id: string }>("insert into public.igrejas (nome) values ('Igreja Fictícia Beta') returning id")).id
    await db.query("insert into public.igrejas (nome, arquivado_em) values ('Igreja Fictícia Arquivada', now())")

    // Ministros fictícios. Na Alfa: 1 em dia; 2 com a mensalidade vencida e aberta; 3 vencida, mas informada antes do
    // vencimento (em dia); 4 desligado; 5 com o associado arquivado; 6 com o vínculo encerrado; 7 com o vínculo
    // arquivado. Na Beta: 8, vencida e aberta.
    const ministro: Record<number, string> = {}
    for (let n = 1; n <= 8; n++) {
      ministro[n] = (await um<{ id: string }>('insert into public.pessoas (nome) values ($1) returning id', [`Ministro Fictício ${n}`])).id
      const situacaoDoAssociado = n === 4 ? 'desligado' : 'ativo'
      await db.query(
        `insert into public.associados (pessoa_id, forma_admissao, admitido_em, situacao, arquivado_em)
         values ($1, 'cadastro_inicial', '2021-06-01', $2::public.situacao_associado, $3)`,
        [ministro[n], situacaoDoAssociado, n === 5 ? new Date().toISOString() : null],
      )
      await db.query('insert into public.vinculos_igreja (pessoa_id, igreja_id, fim, arquivado_em) values ($1, $2, $3, $4)', [
        ministro[n],
        n === 8 ? igrejaB : igrejaA,
        n === 6 ? '2025-01-01' : null,
        n === 7 ? new Date().toISOString() : null,
      ])
    }
    const cobranca = async (pessoa: string) =>
      (
        await um<{ id: string }>(
          `insert into public.cobrancas (pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor)
           values ($1, interno.exercicio_de('2026-01-01'), 'mensal', '2026-01-01', '2026-01-10', 'nao_presidente', 20) returning id`,
          [pessoa],
        )
      ).id
    for (const n of [2, 3, 8]) {
      const c = await cobranca(ministro[n])
      if (n === 3) {
        await db.query(
          `insert into public.informes_pagamento (cobranca_id, pessoa_id, data_pagamento, valor, forma, criado_em)
           values ($1, $2, '2026-01-05', 20, 'PIX', '2026-01-05 12:00-03')`,
          [c, ministro[n]],
        )
      }
    }
    await db.query(
      "insert into public.igreja_filiais (igreja_id, tipo, nome) values ($1, 'congregacao', 'Congregação Fictícia'), ($1, 'celula', 'Célula Fictícia')",
      [igrejaA],
    )
    await db.query("update public.igreja_filiais set arquivado_em = now() where nome = 'Célula Fictícia'")
    await db.query(
      "insert into public.igreja_documentos (igreja_id, tipo, arquivo_caminho) values ($1, 'estatuto', 'teste/estatuto.pdf')",
      [igrejaA],
    )

    antes = await situacao()
    chamadasAntes = await chamadasDoEmDia()
  })

  it('antes da migração (a base da comparação): Alfa com 3 ministros ativos, 2 em dia, 1 filial e 1 documento', () => {
    const alfa = antes.find((l) => l.igreja_id === igrejaA)
    const beta = antes.find((l) => l.igreja_id === igrejaB)
    assert.deepEqual(
      { ministros: alfa?.ministros, em_dia: alfa?.ministros_em_dia, filiais: alfa?.filiais, documentos: alfa?.documentos_pendentes },
      { ministros: 3, em_dia: 2, filiais: 1, documentos: 1 },
    )
    assert.deepEqual({ ministros: beta?.ministros, em_dia: beta?.ministros_em_dia }, { ministros: 1, em_dia: 0 })
    assert.equal(antes.length, 2, 'a igreja arquivada não entra')
  })

  it('depois da migração, as mesmas linhas e os mesmos números', async () => {
    await aplicarMigracao(db, '20261128203000')
    assert.deepEqual(await situacao(), antes)
  })

  it('o "em dia" é calculado só para os ministros ativos com vínculo atual (4), não para cada vínculo atual', async () => {
    const depois = await chamadasDoEmDia()
    assert.equal(depois, 4)
    assert.ok(chamadasAntes > depois, `antes: ${chamadasAntes} chamadas; depois: ${depois}`)
  })
})
