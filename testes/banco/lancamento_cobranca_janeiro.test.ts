// O passo 2 do roteiro do lançamento (docs/lancamento.md): "A cobrança começa em janeiro de 2027" (decisão de 26/11/2026;
// S9-01 da revisão do bloco 14, 27/11/2026). O teste roda o MESMO bloco SQL do roteiro, lido do arquivo, para o roteiro
// e a prova não se desencontrarem. Dados de mentira. Rodar: npm test

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { before, describe, it } from 'node:test'
import { como, criarBanco, criarUsuario, darPerfil } from './ambiente.ts'

const MARCA = '<!-- teste: cobranca-em-janeiro'

/** O bloco ```sql logo depois da marca, no roteiro do lançamento. */
function blocoDoRoteiro(): string {
  const roteiro = readFileSync(join(import.meta.dirname, '..', '..', 'docs', 'lancamento.md'), 'utf8').replace(/\r\n/g, '\n')
  const depoisDaMarca = roteiro.slice(roteiro.indexOf(MARCA))
  const achado = /```sql\n([\s\S]*?)\n```/.exec(depoisDaMarca)
  if (roteiro.indexOf(MARCA) < 0 || !achado) throw new Error('O bloco da cobrança em janeiro não está em docs/lancamento.md.')
  return achado[1]
}

type Cobranca = { competencia: string; vencimento: string; tipo: string; valor: string }

describe('Roteiro do lançamento, passo 2 — a cobrança começa em janeiro de 2027', () => {
  // Quem a reunião e a carga inicial vão trazer: admitido no dia da reunião, com a data antiga e sem data
  const ADMISSOES: Record<string, string | null> = { reuniao: '2026-12-03', antigo: '2015-03-10', semData: null, presidente: '2021-06-01' }

  async function montar() {
    const db = await criarBanco()
    const igreja = (await db.query<{ id: string }>("insert into public.igrejas (nome) values ('Igreja Fictícia da Cobrança') returning id")).rows[0].id
    const titulo = (await db.query<{ id: string }>("select id from public.titulos_ministeriais where nome = 'Pastor(a)'")).rows[0].id
    const pessoa: Record<string, string> = {}
    const associar = async (nome: string, admitido: string | null, preside: boolean) => {
      pessoa[nome] = (await db.query<{ id: string }>('insert into public.pessoas (nome) values ($1) returning id', [`Ministro ${nome} de Teste`])).rows[0].id
      await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', $2::date)", [pessoa[nome], admitido])
      await db.query('insert into public.titulos_pessoa (pessoa_id, titulo_id) values ($1, $2)', [pessoa[nome], titulo])
      await db.query("insert into public.vinculos_igreja (pessoa_id, igreja_id, funcao, pastor_presidente) values ($1, $2, $3, $4)", [
        pessoa[nome],
        igreja,
        preside ? null : 'Pastor auxiliar',
        preside,
      ])
    }
    for (const [nome, admitido] of Object.entries(ADMISSOES)) await associar(nome, admitido, nome === 'presidente')
    const tesouraria = await criarUsuario(db, 'tes@teste.local', 'Tesouraria de Teste')
    await darPerfil(db, tesouraria, 'tesouraria')
    const gerar = async () =>
      (await como(db, tesouraria, () => db.query<{ n: number }>('select public.gerar_cobrancas(2026) as n'))).rows[0].n
    const cobrancas = async (nome: string) =>
      (
        await db.query<Cobranca>(
          `select to_char(competencia, 'YYYY-MM') as competencia, to_char(vencimento, 'YYYY-MM-DD') as vencimento, tipo, valor::text as valor
             from public.cobrancas where pessoa_id = $1 and situacao <> 'cancelada' order by competencia`,
          [pessoa[nome]],
        )
      ).rows
    return { db, gerar, cobrancas }
  }

  describe('sem o passo [controle: por que o passo existe]', () => {
    it('o botão cobra dezembro de 2026 de quem entra na reunião, e desde abril de quem tem data antiga ou não tem data', async () => {
      const { gerar, cobrancas } = await montar()
      await gerar()
      assert.equal((await cobrancas('reuniao'))[0].competencia, '2026-12')
      assert.equal((await cobrancas('antigo'))[0].competencia, '2026-04')
      assert.equal((await cobrancas('semData'))[0].competencia, '2026-04')
    })
  })

  describe('com o passo, como está no roteiro', () => {
    let m: Awaited<ReturnType<typeof montar>>
    let antes: { categoria: string; tipo: string; valor: string }[]

    before(async () => {
      m = await montar()
      antes = (
        await m.db.query<{ categoria: string; tipo: string; valor: string }>(
          'select categoria::text, tipo::text, valor::text from public.valores_contribuicao where arquivado_em is null order by 1, 2',
        )
      ).rows
      await m.db.exec(blocoDoRoteiro())
    })

    it('os 9 valores passam a valer em 01/01/2027, com os mesmos números; os de 01/04/2026 ficam arquivados (nada se apaga)', async () => {
      assert.equal(antes.length, 9)
      const depois = await m.db.query<{ categoria: string; tipo: string; valor: string; vigente_desde: string; observacao: string }>(
        `select categoria::text, tipo::text, valor::text, to_char(vigente_desde, 'YYYY-MM-DD') as vigente_desde, observacao
           from public.valores_contribuicao where arquivado_em is null order by 1, 2`,
      )
      assert.deepEqual(
        depois.rows.map(({ categoria, tipo, valor }) => ({ categoria, tipo, valor })),
        antes,
      )
      assert.ok(depois.rows.every((v) => v.vigente_desde === '2027-01-01'))
      assert.ok(depois.rows.every((v) => v.observacao.includes('a cobrança começa em janeiro de 2027')))
      const arquivados = await m.db.query<{ n: number }>(
        "select count(*)::int as n from public.valores_contribuicao where arquivado_em is not null and vigente_desde = '2026-04-01'",
      )
      assert.equal(arquivados.rows[0].n, 9)
    })

    it('"Gerar cobranças do exercício" 2026/2027 só gera janeiro, fevereiro e março de 2027, para todos', async () => {
      await m.gerar()
      for (const nome of Object.keys(ADMISSOES)) {
        const lista = await m.cobrancas(nome)
        assert.deepEqual(
          lista.map((c) => c.competencia),
          ['2027-01', '2027-02', '2027-03'],
          `${nome}: ${JSON.stringify(lista)}`,
        )
        assert.ok(lista.every((c) => c.tipo === 'mensal' && c.vencimento >= '2027-01-01'))
        assert.ok(lista.every((c) => c.valor === (nome === 'presidente' ? '40.00' : '20.00')), `${nome}: ${JSON.stringify(lista)}`)
      }
    })

    it('apertar de novo (depois da carga) não repete nada', async () => {
      assert.equal(await m.gerar(), 0)
    })

    it('rodar o bloco de novo não muda nada (ele confere que achou os 9)', async () => {
      await assert.rejects(m.db.exec(blocoDoRoteiro()), /Esperava 9 valores/)
      const r = await m.db.query<{ n: number; desde: string }>(
        "select count(*)::int as n, to_char(min(vigente_desde), 'YYYY-MM-DD') as desde from public.valores_contribuicao where arquivado_em is null",
      )
      assert.deepEqual(r.rows[0], { n: 9, desde: '2027-01-01' })
    })
  })
})
