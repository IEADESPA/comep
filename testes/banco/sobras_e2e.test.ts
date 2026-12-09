// As sobras do ponta a ponta no comep-teste (issue #131, 09/12/2026): as rodadas cortadas no meio deixam abertos os
// associados, as pessoas e as igrejas "E2E …", com as cobranças deles. O banco de teste fica lento (o gerar_cobrancas
// passa por cada associado aberto) e a verificação do PR cai por tempo. O roteiro testes/dados/arquivar-sobras-e2e.sql
// arquiva (só arquivado_em; nada se apaga) o que é claramente do e2e: o nome com a palavra "E2E", criado há mais de
// 3 horas (para não pegar uma rodada em curso). Só roda no banco de TESTE.
// Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { before, describe, it } from 'node:test'
import { criarBanco, criarUsuario } from './ambiente.ts'

const ROTEIRO = readFileSync(new URL('../dados/arquivar-sobras-e2e.sql', import.meta.url), 'utf8')

const TABELAS = ['igrejas', 'pessoas', 'associados', 'cobrancas', 'notificacoes'] as const

describe('Sobras do e2e — o roteiro arquiva só o que é do e2e e antigo, e nada se apaga', () => {
  let db: PGlite
  const id: Record<string, string> = {}
  let antes: Record<string, number>

  const um = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]
  const arquivado = async (tabela: string, chave: string) =>
    (await um<{ a: boolean }>(`select arquivado_em is not null as a from public.${tabela} where id = $1`, [chave])).a
  const contar = async () => {
    const total: Record<string, number> = {}
    for (const t of TABELAS) total[t] = (await um<{ n: number }>(`select count(*)::int as n from public.${t}`)).n
    return total
  }

  /** Uma pessoa com login, associada, com uma cobrança aberta e outra cancelada, e um aviso; "dias" atrás. */
  const associado = async (nome: string, email: string, dias: number) => {
    const usuario = await criarUsuario(db, email, nome)
    const pessoa = (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [usuario])).id
    const assoc = (
      await um<{ id: string }>(
        "insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01') returning id",
        [pessoa],
      )
    ).id
    const aberta = (
      await um<{ id: string }>(
        `insert into public.cobrancas (pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor)
         values ($1, 2026, 'mensal', '2026-05-01', '2026-05-10', 'nao_presidente', 20) returning id`,
        [pessoa],
      )
    ).id
    const cancelada = (
      await um<{ id: string }>(
        `insert into public.cobrancas (pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor, situacao, observacao)
         values ($1, 2026, 'mensal', '2026-04-01', '2026-04-10', 'nao_presidente', 20, 'cancelada', 'Cancelada no teste (fictícia).') returning id`,
        [pessoa],
      )
    ).id
    const aviso = (
      await um<{ id: string }>(
        "insert into public.notificacoes (pessoa_id, tipo, titulo, texto) values ($1, 'recado', 'Aviso fictício', 'Texto fictício') returning id",
        [pessoa],
      )
    ).id
    const quando = `now() - interval '${dias} days'`
    await db.query(`update public.pessoas set criado_em = ${quando} where id = $1`, [pessoa])
    await db.query(`update public.associados set criado_em = ${quando} where id = $1`, [assoc])
    return { pessoa, assoc, aberta, cancelada, aviso }
  }

  before(async () => {
    db = await criarBanco()
    const denominacao = (await um<{ id: string }>("insert into public.denominacoes (nome) values ('Denominação das Sobras (fictícia)') returning id")).id
    const igreja = async (nome: string, dias: number) => {
      const i = (await um<{ id: string }>('insert into public.igrejas (nome, denominacao_id) values ($1, $2) returning id', [nome, denominacao])).id
      await db.query(`update public.igrejas set criado_em = now() - interval '${dias} days' where id = $1`, [i])
      return i
    }
    // a marca do banco de teste (o roteiro só roda onde ela existe, como as sementes)
    id.marca = await igreja('Igreja Fictícia A (teste)', 30)
    id.igrejaVelha = await igreja('Igreja do Pastor E2E mwqiv-computador', 18)
    id.igrejaNova = await igreja('Igreja E2E mxgj-celular', 0) // uma rodada em curso: fica
    id.igrejaDeVerdade = await igreja('Igreja Batista Esperança (fictícia)', 40) // sem "E2E": fica
    id.igrejaPalavra = await igreja('Igreja Nova E2Evangelho (fictícia)', 40) // "E2E" só dentro da palavra: fica

    const velho = await associado('Troca E2E mwzaxnk', 'troca.velho@sobras.local', 12)
    const novo = await associado('Auxiliar E2E mxgibr', 'auxiliar.novo@sobras.local', 0)
    const deVerdade = await associado('Ministro de Teste', 'ministro.fixo@sobras.local', 25)
    Object.assign(id, {
      pessoaVelha: velho.pessoa, assocVelho: velho.assoc, abertaVelha: velho.aberta, canceladaVelha: velho.cancelada, avisoVelho: velho.aviso,
      pessoaNova: novo.pessoa, assocNovo: novo.assoc, abertaNova: novo.aberta,
      pessoaFixa: deVerdade.pessoa, assocFixo: deVerdade.assoc, abertaFixa: deVerdade.aberta, avisoFixo: deVerdade.aviso,
    })
    antes = await contar()
    await db.exec(ROTEIRO)
  })

  it('arquiva a igreja, a pessoa, o associado, a cobrança aberta e os avisos do e2e antigo', async () => {
    assert.equal(await arquivado('igrejas', id.igrejaVelha), true)
    assert.equal(await arquivado('pessoas', id.pessoaVelha), true)
    assert.equal(await arquivado('associados', id.assocVelho), true)
    assert.equal(await arquivado('cobrancas', id.abertaVelha), true)
    assert.equal(await arquivado('notificacoes', id.avisoVelho), true)
  })

  it('só a cobrança ABERTA é arquivada: a cancelada (e a paga, que é histórico do caixa) fica como está', async () => {
    assert.equal(await arquivado('cobrancas', id.canceladaVelha), false)
  })

  it('não toca na rodada em curso (criada há menos de 3 horas)', async () => {
    assert.equal(await arquivado('igrejas', id.igrejaNova), false)
    assert.equal(await arquivado('pessoas', id.pessoaNova), false)
    assert.equal(await arquivado('associados', id.assocNovo), false)
    assert.equal(await arquivado('cobrancas', id.abertaNova), false)
  })

  it('não toca no que não tem a palavra "E2E" (as contas fixas e as sementes)', async () => {
    assert.equal(await arquivado('igrejas', id.marca), false)
    assert.equal(await arquivado('igrejas', id.igrejaDeVerdade), false)
    assert.equal(await arquivado('igrejas', id.igrejaPalavra), false)
    assert.equal(await arquivado('pessoas', id.pessoaFixa), false)
    assert.equal(await arquivado('associados', id.assocFixo), false)
    assert.equal(await arquivado('cobrancas', id.abertaFixa), false)
    assert.equal(await arquivado('notificacoes', id.avisoFixo), false)
  })

  it('nada se apaga, e rodar de novo não muda nada', async () => {
    assert.deepEqual(await contar(), antes)
    const marcas = async () =>
      (await db.query<{ t: string; m: string }>(
        `select 'igrejas' t, max(arquivado_em)::text m from public.igrejas union all
         select 'associados', max(arquivado_em)::text from public.associados union all
         select 'cobrancas', max(arquivado_em)::text from public.cobrancas`,
      )).rows
    const primeira = await marcas()
    await db.exec(ROTEIRO)
    assert.deepEqual(await marcas(), primeira)
    assert.deepEqual(await contar(), antes)
  })

  it('fora do banco de teste (sem a marca), o roteiro para sem mexer em nada', async () => {
    const outro = await criarBanco()
    await outro.query("insert into public.denominacoes (nome) values ('Denominação de Fora (fictícia)')")
    const igreja = (
      await outro.query<{ id: string }>(
        "insert into public.igrejas (nome, denominacao_id, criado_em) select 'Igreja E2E mwabc', id, now() - interval '9 days' from public.denominacoes returning id",
      )
    ).rows[0].id
    await assert.rejects(() => outro.exec(ROTEIRO), /só roda no banco de TESTE/)
    const r = await outro.query<{ a: boolean }>('select arquivado_em is not null as a from public.igrejas where id = $1', [igreja])
    assert.equal(r.rows[0].a, false)
  })
})
