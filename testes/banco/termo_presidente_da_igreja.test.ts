// "Presidente da igreja", não "pastor presidente" (decisão do presidente do COMEP, 04/12/2026): o COMEP é o Conselho de
// MINISTROS Evangélicos de Parauapebas. Nenhum texto que vem do banco fala "pastor" (ficam o título "Pastor(a)" e os
// nomes internos, como a coluna pastor_presidente), e a função que o sistema gravava nos vínculos ("Pastor presidente")
// passa a "Presidente da igreja". Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { aplicarMigracao, como, criarBanco, criarUsuario } from './ambiente.ts'

const MIGRACAO = '20261204220000'

/**
 * Os textos entre aspas das funções do banco (public e interno) que falam "pastor" ou "pastores", tirados os
 * comentários. Não contam os nomes internos (pastor_presidente, pastores_da_igreja) nem o título "Pastor(a)".
 */
async function textosComPastor(db: PGlite): Promise<{ funcao: string; texto: string }[]> {
  const r = await db.query<{ funcao: string; texto: string }>(String.raw`
    select n.nspname || '.' || p.proname as funcao, m[1] as texto
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    cross join lateral regexp_matches(
      regexp_replace(p.prosrc, '--[^\n]*', '', 'g'),
      '(''[^''\n]*\mpastor(?:es)?\M(?!\(a\))[^''\n]*'')', 'gi') m
    where n.nspname in ('public', 'interno')
    order by 1, 2`)
  return r.rows
}

const um = async <T>(db: PGlite, sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]

describe('a migração da terminologia, sobre um banco que já tinha dados', () => {
  let db: PGlite
  const vinculo: Record<string, string> = {}

  before(async () => {
    db = await criarBanco({ antesDe: MIGRACAO })
    const igreja = (await um<{ id: string }>(db, "insert into public.igrejas (nome) values ('Igreja Fictícia do Termo') returning id")).id
    const outra = (await um<{ id: string }>(db, "insert into public.igrejas (nome) values ('Igreja Fictícia Anterior') returning id")).id
    const pessoa = async (nome: string) => (await um<{ id: string }>(db, 'insert into public.pessoas (nome) values ($1) returning id', [nome])).id
    const ligar = async (chave: string, nome: string, igrejaId: string, funcao: string, extra: { presidente?: boolean; fim?: string; arquivado?: boolean } = {}) => {
      vinculo[chave] = (await um<{ id: string }>(
        db,
        `insert into public.vinculos_igreja (pessoa_id, igreja_id, funcao, inicio, fim, pastor_presidente, arquivado_em)
         values ($1, $2, $3, '2020-01-01', $4, $5, case when $6 then now() end) returning id`,
        [await pessoa(nome), igrejaId, funcao, extra.fim ?? null, extra.presidente ?? false, extra.arquivado ?? false],
      )).id
    }
    await ligar('atual', 'Presidente Fictício Atual', igreja, 'Pastor presidente', { presidente: true })
    await ligar('historico', 'Presidente Fictício Antigo', outra, 'Pastor presidente', { fim: '2024-12-31' })
    await ligar('arquivado', 'Vínculo Fictício Arquivado', outra, 'Pastor presidente', { arquivado: true })
    await ligar('auxiliar', 'Auxiliar Fictício', igreja, 'Pastor auxiliar')
    await ligar('escrito', 'Função Fictícia Escrita', igreja, 'Pastor presidente da sede')
  })

  it('antes dela, o banco falava "pastor presidente" (a conferência acha); depois, nenhum texto fala "pastor"', async () => {
    const antes = await textosComPastor(db)
    assert.ok(antes.length >= 20, `esperava os textos antigos antes da migração, achou ${antes.length}`)
    assert.ok(antes.some((t) => t.funcao === 'interno.tornar_pastor_presidente' && t.texto.includes('pastor presidente')))
    await aplicarMigracao(db, MIGRACAO)
    assert.deepEqual(await textosComPastor(db), [])
  })

  it('a função "Pastor presidente" gravada pelo sistema vira "Presidente da igreja"; o arquivado e o escrito à mão ficam', async () => {
    const funcao = async (chave: string) => (await um<{ funcao: string }>(db, 'select funcao from public.vinculos_igreja where id = $1', [vinculo[chave]])).funcao
    assert.equal(await funcao('atual'), 'Presidente da igreja')
    assert.equal(await funcao('historico'), 'Presidente da igreja')
    assert.equal(await funcao('arquivado'), 'Pastor presidente')
    assert.equal(await funcao('auxiliar'), 'Pastor auxiliar')
    assert.equal(await funcao('escrito'), 'Pastor presidente da sede')
    // a marca de quem preside não muda (só a coluna funcao foi tocada)
    const atual = await um<{ pastor_presidente: boolean; fim: string | null }>(
      db,
      'select pastor_presidente, fim from public.vinculos_igreja where id = $1',
      [vinculo.atual],
    )
    assert.deepEqual(atual, { pastor_presidente: true, fim: null })
    // a troca fica na auditoria (nada se apaga)
    const auditoria = await um<{ n: number }>(
      db,
      "select count(*)::int as n from public.auditoria where tabela = 'vinculos_igreja' and registro_id = $1 and operacao = 'UPDATE'",
      [vinculo.atual],
    )
    assert.equal(auditoria.n, 1)
  })
})

describe('o banco completo fala "presidente da igreja"', () => {
  let db: PGlite
  let usuario: string
  let pessoa: string
  let igreja: string

  before(async () => {
    db = await criarBanco()
    usuario = await criarUsuario(db, 'presidente.termo@teste.local', 'Presidente Fictício do Termo')
    pessoa = (await um<{ id: string }>(db, 'select id from public.pessoas where usuario_id = $1', [usuario])).id
    await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [pessoa])
    igreja = (await um<{ id: string }>(db, "insert into public.igrejas (nome) values ('Igreja Fictícia Presidida') returning id")).id
  })

  it('nenhuma função do banco tem "pastor" num texto', async () => {
    assert.deepEqual(await textosComPastor(db), [])
  })

  it('o título ministerial "Pastor(a)" continua na lista', async () => {
    const t = await um<{ n: number }>(db, "select count(*)::int as n from public.titulos_ministeriais where nome = 'Pastor(a)' and arquivado_em is null")
    assert.equal(t.n, 1)
  })

  it('quem passa a presidir ganha a função "Presidente da igreja", e a credencial mostra o mesmo sem função escrita', async () => {
    await db.query('select interno.tornar_pastor_presidente($1, $2)', [pessoa, igreja])
    const v = await um<{ funcao: string; pastor_presidente: boolean }>(
      db,
      'select funcao, pastor_presidente from public.vinculos_igreja where pessoa_id = $1 and fim is null and arquivado_em is null',
      [pessoa],
    )
    assert.deepEqual(v, { funcao: 'Presidente da igreja', pastor_presidente: true })
    // sem a função escrita, a credencial usa "Presidente da igreja"
    await db.query('update public.vinculos_igreja set funcao = null where pessoa_id = $1 and fim is null', [pessoa])
    const r = await como(db, usuario, () => db.query<{ d: { credenciais: { funcao: string | null }[] } }>('select public.dados_credenciais($1::uuid[]) as d', [[pessoa]]))
    assert.equal(r.rows[0].d.credenciais[0].funcao, 'Presidente da igreja')
  })

  it('as mensagens dizem "presidente": quem já preside não cadastra outra igreja; a igreja só tem um presidente marcado', async () => {
    await assert.rejects(
      como(db, usuario, () => db.query("select public.pedir_cadastro_igreja('{}'::jsonb)")),
      (e: Error) => e.message === 'Você já é presidente de uma igreja no COMEP.',
    )
    const outro = (await um<{ id: string }>(db, "insert into public.pessoas (nome) values ('Outro Ministro Fictício') returning id")).id
    await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [outro])
    await assert.rejects(db.query('select interno.tornar_pastor_presidente($1, $2)', [outro, igreja]), (e: Error) => e.message === 'A igreja já tem um presidente marcado.')
  })
})
