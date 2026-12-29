// Issue #109: as regras das votações e da presença acertadas antes de abrir o módulo (a revisão de 29/12/2026 e as decisões de
// 22/12/2026 em docs/gestao/MUDANCAS.md). Dados de mentira. Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { como, criarBanco, criarUsuario, darPerfil, erroComCodigo, hojeEmBelem } from './ambiente.ts'

// O banco dos testes lê a hora pelo Date.now(): aqui é sempre meio-dia em Parauapebas, para a assembleia que "começou há uma hora"
// ser de hoje a qualquer hora em que o teste rode.
const relogio = Date.now
const diferenca = Date.parse(`${hojeEmBelem()}T12:00:00-03:00`) - relogio()
Date.now = () => relogio() + diferenca
after(() => {
  Date.now = relogio
})
const SEM_PERMISSAO = erroComCodigo('42501')
const BLOQUEADO = erroComCodigo('P0001')

type Resultado = {
  fechada: boolean
  votantes: number
  aptos: number
  minhas_opcoes: string[] | null
  mostra_contagem: boolean
  opcoes: { texto: string; votos: number | null }[]
  aprovada: boolean | null
  nominal: { nome: string; opcoes: string[] }[] | null
}

/** Um banco com a secretaria, a presidência, a tesouraria e sete associados, e os atalhos das funções. */
async function montar(db: PGlite) {
  const u: Record<string, string> = {}
  for (const perfil of ['secretaria', 'presidencia', 'tesouraria', 'conselho_fiscal']) {
    u[perfil] = await criarUsuario(db, `${perfil}@teste.local`, `Conta ${perfil} de Teste`)
    await darPerfil(db, u[perfil], perfil)
  }
  const um = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]
  const m: string[] = []
  const p: string[] = []
  const associado = async (nome: string) => {
    const login = await criarUsuario(db, `${nome.replace(/\W/g, '').toLowerCase()}@teste.local`, nome)
    const pessoa = (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [login])).id
    await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [pessoa])
    return { login, pessoa }
  }
  for (let i = 1; i <= 7; i++) {
    const a = await associado(`Associado ${i}`)
    m.push(a.login)
    p.push(a.pessoa)
  }
  const chamar = (quem: string | null, sql: string, params: unknown[] = []) => como(db, quem, () => db.query(sql, params))
  const valor = async <T>(quem: string | null, sql: string, params: unknown[] = []) => ((await chamar(quem, sql, params)).rows[0] as { r: T }).r
  const abrir = async (dados: Record<string, unknown>) => {
    const id = await valor<string>(u.secretaria, 'select public.salvar_votacao(null, $1::jsonb) as r', [
      JSON.stringify({ tipo: 'votacao', titulo: 'Votação de teste', quem_vota: 'associados', maioria: 'simples', ...dados }),
    ])
    await chamar(u.secretaria, 'select public.abrir_votacao($1)', [id])
    return id
  }
  const votar = async (quem: string, id: string, texto: string) => {
    const o = await um<{ id: string }>('select id from public.votacao_opcoes where votacao_id = $1 and texto = $2 and arquivado_em is null', [id, texto])
    return chamar(quem, 'select public.votar($1, array[$2]::uuid[])', [id, o.id])
  }
  /** Os votos dos primeiros associados, na ordem: 'F' a favor, 'C' contra, 'A' abstenção. */
  const votos = async (id: string, placar: string) => {
    for (const [i, v] of [...placar].entries()) await votar(m[i], id, { F: 'A favor', C: 'Contra', A: 'Abstenção' }[v]!)
  }
  const encerrar = (id: string) => valor<Resultado>(u.secretaria, 'select public.encerrar_votacao($1) as r', [id])
  const resultado = (quem: string, id: string) => valor<Resultado>(quem, 'select public.resultado_votacao($1) as r', [id])
  const vencerPrazo = (id: string) => db.query("update public.votacoes set fecha_em = now() - interval '1 minute' where id = $1", [id])
  /** A assembleia convocada, que começou há `minutos` (negativo: ainda vai começar). */
  const encontro = async (minutos: number, tipo = 'ago', titulo = 'Assembleia de teste') =>
    (
      await um<{ id: string }>(
        `insert into public.encontros (tipo, titulo, inicio, local, situacao, convocado_em)
         values ($1, $2, now() - make_interval(mins => $3), 'Sede do COMEP', 'convocado', now() - interval '31 days') returning id`,
        [tipo, titulo, minutos],
      )
    ).id
  const item = async (e: string, ordem = 1) =>
    (
      await um<{ id: string }>(
        `insert into public.encontro_pauta (encontro_id, ordem, titulo, deliberativo, maioria) values ($1, $2, 'Compra do som novo', true, 'simples') returning id`,
        [e, ordem],
      )
    ).id
  const presente = (e: string, pessoa: string) => chamar(u.secretaria, "select public.registrar_presenca($1, $2, 'lista')", [e, pessoa])
  /** A assembleia instalada, com os presentes, e a votação do item aberta. */
  const naAssembleia = async (presentes: number[], dados: Record<string, unknown> = {}) => {
    const e = await encontro(61)
    const pauta = await item(e)
    for (const i of presentes) await presente(e, p[i])
    await chamar(u.secretaria, 'select public.instalar_assembleia($1)', [e])
    return { e, pauta, v: await abrir({ pauta_id: pauta, titulo: '', ...dados }) }
  }
  const cobranca = async (pessoa: string, vencimento: string) =>
    (
      await um<{ id: string }>(
        `insert into public.cobrancas (pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor)
         values ($1, extract(year from $2::date)::int, 'mensal', date_trunc('month', $2::date)::date, $2::date, 'nao_presidente', 20) returning id`,
        [pessoa, vencimento],
      )
    ).id
  return { db, u, m, p, um, associado, chamar, valor, abrir, votar, votos, encerrar, resultado, vencerPrazo, encontro, item, presente, naAssembleia, cobranca }
}

const placar = (r: Resultado) => r.opcoes.map((o) => o.votos)

describe('#109: as regras das votações e da presença', () => {
  let c: Awaited<ReturnType<typeof montar>>
  before(async () => {
    c = await montar(await criarBanco())
  })
  // fechar é preciso: com o relógio mexido, o banco deixa uma espera marcada, e o processo não terminaria
  after(() => c.db.close())

  describe('encerrar não trava quando quem já votou deixa de estar entre os presentes em dia', () => {
    it('com a presença desfeita: os votos ficam todos, sem mudar', async () => {
      const { e, pauta, v } = await c.naAssembleia([0, 1, 2], { secreta: false })
      await c.votos(v, 'FCF')
      await c.chamar(c.u.secretaria, 'select public.desfazer_presenca($1, $2)', [e, c.p[2]])
      assert.equal((await c.resultado(c.u.secretaria, v)).aptos, 3)
      const r = await c.encerrar(v)
      assert.deepEqual([placar(r), r.aprovada, r.votantes, r.aptos], [[2, 1, 0], true, 3, 3])
      const d = await c.um('select a_favor, contra, abstencoes, votantes, aprovada from public.deliberacoes where pauta_id = $1 and arquivado_em is null', [pauta])
      assert.deepEqual(d, { a_favor: 2, contra: 1, abstencoes: 0, votantes: 3, aprovada: true })
      // quem deixou a lista não vota outra vez, nem numa votação nova
      const outro = await c.item(e, 2)
      const nova = await c.abrir({ pauta_id: outro, titulo: '' })
      await assert.rejects(c.votar(c.m[2], nova, 'A favor'), SEM_PERMISSAO)
    })

    it('com o pagamento informado recusado no meio, e com o associado desligado no meio', async () => {
      const cobranca = await c.cobranca(c.p[3], hojeEmBelem())
      const informe = (
        await c.um<{ id: string }>(
          `insert into public.informes_pagamento (cobranca_id, pessoa_id, data_pagamento, valor, forma, criado_em)
           values ($1, $2, current_date - 1, 20, 'PIX', now() - interval '1 day') returning id`,
          [cobranca, c.p[3]],
        )
      ).id
      const fora = await c.associado('Associado que sai')
      const { e, v } = await c.naAssembleia([0, 3], { secreta: false })
      await c.presente(e, fora.pessoa)
      await c.votar(c.m[0], v, 'Contra')
      await c.votar(c.m[3], v, 'Contra')
      await c.votar(fora.login, v, 'A favor')
      await c.chamar(c.u.tesouraria, "select public.analisar_informe($1, false, 'Comprovante de outra conta')", [informe])
      await c.db.query("update public.associados set situacao = 'desligado' where pessoa_id = $1", [fora.pessoa])
      const r = await c.encerrar(v)
      assert.deepEqual([placar(r), r.aprovada, r.votantes, r.aptos], [[1, 2, 0], false, 3, 3])
      await c.db.query('update public.cobrancas set arquivado_em = now() where id = $1', [cobranca])
    })

    it('a contagem à mão continua limitada aos presentes em dia', async () => {
      const e = await c.encontro(61)
      const pauta = await c.item(e)
      for (const i of [0, 1]) await c.presente(e, c.p[i])
      await c.chamar(c.u.secretaria, 'select public.instalar_assembleia($1)', [e])
      await assert.rejects(c.chamar(c.u.secretaria, 'select public.registrar_votacao($1, 3, 0, 0, null, null, null)', [pauta]), BLOQUEADO)
      await c.chamar(c.u.secretaria, 'select public.registrar_votacao($1, 1, 1, 0, null, null, null)', [pauta])
      const d = await c.um('select a_favor, contra, abstencoes, votantes from public.deliberacoes where pauta_id = $1 and arquivado_em is null', [pauta])
      assert.deepEqual(d, { a_favor: 1, contra: 1, abstencoes: 0, votantes: 2 })
    })
  })
})
