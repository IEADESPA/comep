// Desempenho (28/11/2026, com olho na reunião de 03/12, quando os ministros se cadastram ao vivo): o que o banco faz
// em TODA página de quem tem login não pode enfileirar todo mundo.
// O sino (minhas_notificacoes) chamava interno.gerar_avisos_do_dia(), que pega uma trava do banco inteiro (advisory
// lock) ANTES de ver se os avisos do dia já foram gerados: os sinos de todos passavam um de cada vez. Agora o sino só
// chama a geração quando o dia ainda não foi gerado; o resultado é o mesmo. Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { como, criarBanco, criarUsuario } from './ambiente.ts'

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
})

