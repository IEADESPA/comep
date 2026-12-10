// Lançamento de 03/12 (revisão do módulo 6, S6-04, LGPD). Decisão do presidente de 25/11/2026: a tesouraria e o
// Conselho Fiscal veem SÓ o nome e o número do ministro, e só de quem tem cobrança ou lançamento; sem e-mail, sem
// telefone e sem as observações da secretaria. Os nomes do Financeiro vêm de uma visão própria (vw_pessoas_financeiro);
// a lista "em dia / em atraso" continua com a igreja e a categoria (a tela aprovada das Contribuições usa).
// Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { CADASTRADO_HA_TEMPO, como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

const SEM_PERMISSAO = '42501'

describe('S6-04 — a tesouraria e o Conselho Fiscal veem só o nome e o número', () => {
  let db: PGlite
  let exercicio: number
  let secretaria: string
  let presidente: string
  let tesoureiro: string
  let conselheiro: string
  let ministro: string // associado, com cobrança
  let jubilado: string // associado isento: nenhuma cobrança
  let candidato: string // só criou o login (não é associado)
  const pessoa: Record<string, string> = {}

  const chamar = <T>(quem: string | null, sql: string, params: unknown[] = []) =>
    como(db, quem, () => db.query<T & Record<string, unknown>>(sql, params))
  const pessoaDe = async (usuario: string) =>
    (await db.query<{ id: string }>('select id from public.pessoas where usuario_id = $1', [usuario])).rows[0].id

  before(async () => {
    db = await criarBanco()
    const e = await db.query<{ e: number }>('select interno.exercicio_de(current_date) - 1 as e')
    exercicio = e.rows[0].e
    secretaria = await criarUsuario(db, 'secretaria@teste.local', 'Secretária de Teste')
    presidente = await criarUsuario(db, 'presidente@teste.local', 'Presidente de Teste')
    tesoureiro = await criarUsuario(db, 'tesoureiro@teste.local', 'Tesoureiro de Teste')
    conselheiro = await criarUsuario(db, 'conselheiro@teste.local', 'Conselheiro de Teste')
    ministro = await criarUsuario(db, 'ministro@teste.local', 'Ministro com Cobrança')
    jubilado = await criarUsuario(db, 'jubilado@teste.local', 'Ministro Jubilado')
    candidato = await criarUsuario(db, 'candidato@teste.local', 'Candidato sem Associação')
    await darPerfil(db, secretaria, 'secretaria')
    await darPerfil(db, presidente, 'presidencia')
    await darPerfil(db, tesoureiro, 'tesouraria')
    await darPerfil(db, conselheiro, 'conselho_fiscal')
    for (const [nome, usuario] of Object.entries({ secretaria, presidente, tesoureiro, conselheiro, ministro, jubilado, candidato })) {
      pessoa[nome] = await pessoaDe(usuario)
    }
    await db.query("update public.pessoas set telefone = '94900000001' where id = any($1)", [[pessoa.ministro, pessoa.jubilado, pessoa.candidato]])

    const igreja = (await db.query<{ id: string }>("insert into public.igrejas (nome) values ('Igreja de Teste') returning id")).rows[0].id
    const titulo = (await db.query<{ id: string }>("select id from public.titulos_ministeriais where nome = 'Pastor(a)'")).rows[0].id
    await db.query("update public.valores_contribuicao set vigente_desde = '2020-01-01'")
    for (const [quem, isento] of [
      [pessoa.ministro, false],
      [pessoa.jubilado, true],
    ] as const) {
      await db.query(
        "insert into public.associados (pessoa_id, forma_admissao, admitido_em, jubilado, observacoes, criado_em) values ($1, 'cadastro_inicial', '2020-01-01', $2, 'Observação interna da secretaria (fictícia)', $3)",
        [quem, isento, CADASTRADO_HA_TEMPO],
      )
      await db.query('insert into public.titulos_pessoa (pessoa_id, titulo_id) values ($1, $2)', [quem, titulo])
      await db.query("insert into public.vinculos_igreja (pessoa_id, igreja_id, funcao) values ($1, $2, 'Pastor auxiliar')", [quem, igreja])
    }
    // as cobranças do exercício passado (o jubilado é isento: fica sem nenhuma)
    await chamar(tesoureiro, 'select public.gerar_cobrancas($1)', [exercicio])

    // uma despesa lançada pela tesouraria e autorizada pela presidência
    const conta = (await db.query<{ id: string }>("select id from public.contas_financeiras where tipo = 'caixa'")).rows[0].id
    const categoria = (await db.query<{ id: string }>("select id from public.categorias_financeiras where tipo = 'saida' limit 1")).rows[0].id
    const l = await chamar<{ id: string }>(tesoureiro, "select public.lancar($1, 'saida', $2, current_date, 10, 'Papel', null) as id", [conta, categoria])
    await chamar(presidente, 'select public.autorizar_despesa($1, true, null)', [l.rows[0].id])
  })

  for (const [papel, quem] of [
    ['a tesouraria', () => tesoureiro],
    ['o Conselho Fiscal', () => conselheiro],
  ] as const) {
    describe(papel, () => {
      it('não lê o e-mail nem o telefone de ninguém além do próprio', async () => {
        const r = await chamar<{ id: string }>(quem(), 'select id, email, telefone from public.pessoas')
        assert.deepEqual(
          r.rows.map((p) => p.id),
          [pessoa[quem() === tesoureiro ? 'tesoureiro' : 'conselheiro']],
        )
      })

      it('não lê as observações, a igreja nem o título dos ministros pelas tabelas', async () => {
        assert.equal((await chamar(quem(), 'select observacoes from public.associados')).rows.length, 0)
        assert.equal((await chamar(quem(), 'select observacoes, email from public.vw_associados')).rows.length, 0)
        assert.equal((await chamar(quem(), 'select id from public.vinculos_igreja')).rows.length, 0)
        assert.equal((await chamar(quem(), 'select id from public.titulos_pessoa')).rows.length, 0)
      })

      it('a visão própria traz só o nome e o número, e só de quem aparece no financeiro', async () => {
        const r = await chamar<{ id: string; nome: string; numero_registro: number | null }>(
          quem(),
          'select * from public.vw_pessoas_financeiro order by nome',
        )
        assert.deepEqual(
          r.fields.map((f) => f.name),
          ['id', 'nome', 'numero_registro'],
        )
        const doMinistro = r.rows.find((p) => p.id === pessoa.ministro)
        assert.equal(doMinistro?.nome, 'Ministro com Cobrança')
        assert.ok(Number(doMinistro?.numero_registro) > 0)
        // quem lançou e quem autorizou aparecem no financeiro (o "lançado por" e o "autorizado por" das telas)
        assert.ok(r.rows.some((p) => p.id === pessoa.tesoureiro))
        assert.ok(r.rows.some((p) => p.id === pessoa.presidente))
        // o candidato, o jubilado sem cobrança e a secretaria (que não mexeu no financeiro) não aparecem
        for (const fora of ['candidato', 'jubilado', 'secretaria']) {
          assert.ok(!r.rows.some((p) => p.id === pessoa[fora]), fora)
        }
      })

      it('a lista "em dia / em atraso" continua, com a igreja e a categoria, só de quem tem cobrança', async () => {
        const r = await chamar<{ pessoa_id: string; nome: string; igreja: string; em_dia: boolean }>(
          quem(),
          'select pessoa_id, nome, numero_registro, igreja, categoria_contribuicao, em_dia from public.vw_situacao_contribuicao',
        )
        assert.deepEqual(
          r.rows.map((s) => [s.nome, s.igreja, s.em_dia]),
          [['Ministro com Cobrança', 'Igreja de Teste', false]],
        )
      })

      it('o caixa continua com o nome de quem lançou e de quem autorizou', async () => {
        const r = await chamar(quem(), "select lancado_por_nome, autorizado_por_nome from public.vw_lancamentos where descricao = 'Papel'")
        assert.deepEqual(r.rows, [{ lancado_por_nome: 'Tesoureiro de Teste', autorizado_por_nome: 'Presidente de Teste' }])
      })
    })
  }

  it('a secretaria e a presidência continuam lendo o cadastro inteiro', async () => {
    for (const quem of [secretaria, presidente]) {
      const r = await chamar<{ email: string; telefone: string }>(quem, 'select email, telefone from public.pessoas where id = $1', [pessoa.ministro])
      assert.deepEqual(r.rows, [{ email: 'ministro@teste.local', telefone: '94900000001' }])
      const o = await chamar(quem, 'select observacoes from public.vw_associados where pessoa_id = $1', [pessoa.ministro])
      assert.equal(o.rows.length, 1)
      // na lista da contribuição, também o jubilado (isento)
      const s = await chamar<{ pessoa_id: string }>(quem, 'select pessoa_id from public.vw_situacao_contribuicao')
      assert.deepEqual(new Set(s.rows.map((x) => x.pessoa_id)), new Set([pessoa.ministro, pessoa.jubilado]))
    }
  })

  it('o ministro vê só a própria situação, e nenhum nome pela visão do financeiro', async () => {
    const s = await chamar<{ pessoa_id: string }>(ministro, 'select pessoa_id from public.vw_situacao_contribuicao')
    assert.deepEqual(
      s.rows.map((x) => x.pessoa_id),
      [pessoa.ministro],
    )
    assert.equal((await chamar(ministro, 'select id from public.vw_pessoas_financeiro')).rows.length, 0)
    assert.equal((await chamar(candidato, 'select id from public.vw_pessoas_financeiro')).rows.length, 0)
  })

  it('o visitante sem login não lê a visão', async () => {
    await assert.rejects(chamar(null, 'select id from public.vw_pessoas_financeiro'), erroComCodigo(SEM_PERMISSAO))
  })
})
