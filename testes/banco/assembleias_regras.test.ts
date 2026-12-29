// Issue #109: as regras das votações e da presença acertadas antes de abrir o módulo (a revisão de 29/12/2026 e as decisões de
// 22/12/2026 em docs/gestao/MUDANCAS.md). Dados de mentira. Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { aplicarMigracao, como, criarBanco, criarUsuario, darPerfil, erroComCodigo, hojeEmBelem } from './ambiente.ts'

const MIGRACAO = '20261229100000'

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
  placar_reservado: boolean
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

  describe('no voto aberto, ninguém vê os votos antes do fim (regra 2 de 22/12/2026)', () => {
    let v: string
    before(async () => {
      v = await c.abrir({ secreta: false, parcial_visivel: true })
      await c.votos(v, 'FC')
    })

    it('nem a parcial, para ninguém, mesmo que a votação tenha sido criada com ela', async () => {
      for (const quem of [c.u.secretaria, c.u.presidencia, c.m[0], c.m[6]]) {
        const r = await c.resultado(quem, v)
        assert.deepEqual([r.fechada, r.votantes, r.mostra_contagem, placar(r), r.aprovada, r.nominal], [false, 2, false, [null, null, null], null, null])
      }
      // cada um continua vendo o próprio voto
      assert.equal((await c.resultado(c.m[0], v)).minhas_opcoes?.length, 1)
    })

    it('nem quem organiza, lendo a tabela: vê quem votou, não em quê', async () => {
      const quem = await c.chamar(c.u.secretaria, 'select pessoa_id, votou_em from public.votacao_votantes where votacao_id = $1', [v])
      assert.equal(quem.rows.length, 2)
      for (const conta of [c.u.secretaria, c.u.presidencia, c.m[0]]) {
        await assert.rejects(c.chamar(conta, 'select opcoes from public.votacao_votantes where votacao_id = $1', [v]), SEM_PERMISSAO)
        await assert.rejects(c.chamar(conta, 'select * from public.votacao_votantes where votacao_id = $1', [v]), SEM_PERMISSAO)
        await assert.rejects(c.chamar(conta, 'select id from public.votacao_votantes where opcoes is not null'), SEM_PERMISSAO)
      }
    })

    it('nem a presidência, pela auditoria', async () => {
      const lidas = () =>
        c.chamar(
          c.u.presidencia,
          "select operacao, dados_antes -> 'opcoes' as antes, dados_depois -> 'opcoes' as depois from public.auditoria where tabela = 'votacao_votantes' and dados_depois ->> 'votacao_id' = $1 order by id",
          [v],
        )
      assert.deepEqual((await lidas()).rows, Array(2).fill({ operacao: 'INSERT', antes: null, depois: '(protegido)' }))
      await c.db.query('update public.votacao_votantes set arquivado_em = now() where votacao_id = $1 and pessoa_id = $2', [v, c.p[1]])
      await c.db.query('update public.votacao_votantes set arquivado_em = null where votacao_id = $1 and pessoa_id = $2', [v, c.p[1]])
      assert.deepEqual((await lidas()).rows.slice(2), Array(2).fill({ operacao: 'UPDATE', antes: '(protegido)', depois: '(protegido)' }))
    })

    it('depois do fim, continua como era: o placar e quem votou em quê, para todos', async () => {
      await c.encerrar(v)
      const r = await c.resultado(c.m[6], v)
      assert.deepEqual([placar(r), r.mostra_contagem, r.placar_reservado], [[1, 1, 0], true, false])
      assert.deepEqual(r.nominal, [
        { nome: 'Associado 1', opcoes: ['A favor'] },
        { nome: 'Associado 2', opcoes: ['Contra'] },
      ])
    })
  })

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

  describe('no voto secreto com menos de 5 votos, só "aprovado" ou "não aprovado" (regra 1 de 22/12/2026)', () => {
    it('com 4 votos, ninguém recebe o placar, nem quem organiza; com 5, todos veem', async () => {
      const quatro = await c.abrir({})
      await c.votos(quatro, 'FFFC')
      const volta = await c.encerrar(quatro)
      for (const r of [volta, await c.resultado(c.u.presidencia, quatro), await c.resultado(c.m[6], quatro)]) {
        assert.deepEqual([r.fechada, r.votantes, r.mostra_contagem, r.placar_reservado, placar(r), r.aprovada, r.nominal], [true, 4, false, true, [null, null, null], true, null])
      }
      const cinco = await c.abrir({})
      await c.votos(cinco, 'FFCCC')
      const r = await c.encerrar(cinco)
      assert.deepEqual([r.mostra_contagem, r.placar_reservado, placar(r), r.aprovada], [true, false, [2, 3, 0], false])
    })

    it('vale também com o prazo vencido sem encerrar, e na enquete', async () => {
      const v = await c.abrir({ fecha_em: new Date(Date.now() + 3_600_000).toISOString() })
      await c.votos(v, 'CC')
      assert.equal((await c.resultado(c.m[6], v)).placar_reservado, false, 'aberta, nada a dizer do placar')
      await c.vencerPrazo(v)
      const r = await c.resultado(c.m[6], v)
      assert.deepEqual([r.fechada, r.placar_reservado, placar(r), r.aprovada], [true, true, [null, null, null], false])

      const enquete = await c.abrir({ tipo: 'enquete', maioria: null, opcoes: ['Sim', 'Não'] })
      await c.votar(c.m[0], enquete, 'Sim')
      const e = await c.encerrar(enquete)
      assert.deepEqual([e.placar_reservado, placar(e), e.aprovada], [true, [null, null], null])
    })

    it('no voto aberto, o placar aparece com qualquer número de votos', async () => {
      const v = await c.abrir({ secreta: false })
      await c.votos(v, 'F')
      const r = await c.encerrar(v)
      assert.deepEqual([r.placar_reservado, placar(r)], [false, [1, 0, 0]])
    })

    it('no item da pauta: a decisão não guarda os votos, e nem a auditoria os tem; a ata lê por uma função só da secretaria e da presidência', async () => {
      const { e, pauta, v } = await c.naAssembleia([0, 1, 2])
      await c.votos(v, 'FFC')
      assert.equal((await c.encerrar(v)).aprovada, true)
      for (const quem of [c.u.secretaria, c.u.conselho_fiscal]) {
        const d = await c.chamar(quem, 'select a_favor, contra, abstencoes, votantes, aprovada from public.deliberacoes where pauta_id = $1', [pauta])
        assert.deepEqual(d.rows, [{ a_favor: null, contra: null, abstencoes: null, votantes: 3, aprovada: true }])
      }
      const auditoria = await c.chamar(
        c.u.presidencia,
        "select dados_depois -> 'a_favor' as f, dados_depois -> 'contra' as c, dados_depois -> 'abstencoes' as a from public.auditoria where tabela = 'deliberacoes' and dados_depois ->> 'pauta_id' = $1",
        [pauta],
      )
      assert.deepEqual(auditoria.rows, [{ f: null, c: null, a: null }])

      const daAta = 'select * from public.placares_para_a_ata($1)'
      for (const quem of [c.u.secretaria, c.u.presidencia]) {
        assert.deepEqual((await c.chamar(quem, daAta, [e])).rows, [{ pauta_id: pauta, a_favor: 2, contra: 1, abstencoes: 0 }])
      }
      for (const quem of [c.u.tesouraria, c.u.conselho_fiscal, c.m[0], null]) await assert.rejects(c.chamar(quem, daAta, [e]), SEM_PERMISSAO)
      // a que não existe responde igual, para quem pode e para quem não pode
      assert.deepEqual((await c.chamar(c.u.secretaria, daAta, ['00000000-0000-0000-0000-000000000000'])).rows, [])
      await assert.rejects(c.chamar(c.m[0], daAta, ['00000000-0000-0000-0000-000000000000']), SEM_PERMISSAO)
    })

    it('com 5 votos ou mais, a decisão do item guarda o placar, como antes', async () => {
      const { e, pauta, v } = await c.naAssembleia([0, 1, 2, 4, 5])
      for (const [i, texto] of [[0, 'A favor'], [1, 'A favor'], [2, 'A favor'], [4, 'Contra'], [5, 'Abstenção']] as const) await c.votar(c.m[i], v, texto)
      await c.encerrar(v)
      const d = await c.um('select a_favor, contra, abstencoes from public.deliberacoes where pauta_id = $1', [pauta])
      assert.deepEqual(d, { a_favor: 3, contra: 1, abstencoes: 1 })
      assert.deepEqual((await c.chamar(c.u.secretaria, 'select * from public.placares_para_a_ata($1)', [e])).rows, [])
    })

    it('a contagem e a função que registra a decisão continuam fechadas para a API', async () => {
      await assert.rejects(c.chamar(c.u.secretaria, 'select * from public.votacao_apuracao'), SEM_PERMISSAO)
      for (const quem of [c.u.secretaria, null]) {
        await assert.rejects(c.chamar(quem, 'select interno.registrar_votacao_do_item($1, 1, 0, 0, null, null, null, $1)', ['00000000-0000-0000-0000-000000000000']), SEM_PERMISSAO)
      }
    })
  })

  describe('o item votado pelo sistema não recebe a contagem à mão (29/12/2026, a confirmar com a coordenação)', () => {
    const FRASE = /Este item tem votação pelo celular: vale o resultado dela, e a contagem à mão não é aceita\./
    const contar = (pauta: string, favor: number, contra: number, quem = c.u.secretaria) =>
      c.chamar(quem, 'select public.registrar_votacao($1, $2, $3, 0, null, null, null)', [pauta, favor, contra])
    const recusada = async (pauta: string, favor: number, contra: number) =>
      assert.rejects(contar(pauta, favor, contra), (e: Error) => BLOQUEADO(e) && FRASE.test(e.message))
    const decisao = (pauta: string) =>
      c.um<{ a_favor: number | null; contra: number | null; aprovada: boolean }>(
        'select a_favor, contra, aprovada from public.deliberacoes where pauta_id = $1 and arquivado_em is null',
        [pauta],
      )
    const deNovo = (pauta: string) => c.abrir({ pauta_id: pauta, titulo: '', secreta: false })

    it('com a votação aberta, recusa; cancelada, aceita', async () => {
      const { pauta, v } = await c.naAssembleia([0, 1, 2])
      await c.votar(c.m[0], v, 'A favor')
      await recusada(pauta, 0, 3)
      assert.equal(await decisao(pauta), undefined)
      await c.chamar(c.u.secretaria, "select public.cancelar_votacao($1, 'A internet caiu')", [v])
      await contar(pauta, 1, 2)
      assert.deepEqual(await decisao(pauta), { a_favor: 1, contra: 2, aprovada: false })
    })

    it('encerrada, recusa, e o resultado do sistema fica; também quando o placar é reservado', async () => {
      const cinco = await c.naAssembleia([0, 1, 2, 4, 5])
      for (const [i, texto] of [[0, 'A favor'], [1, 'A favor'], [2, 'A favor'], [4, 'Contra'], [5, 'Contra']] as const) await c.votar(c.m[i], cinco.v, texto)
      await c.encerrar(cinco.v)
      await recusada(cinco.pauta, 0, 5)
      await recusada(cinco.pauta, 3, 2)
      assert.deepEqual(await decisao(cinco.pauta), { a_favor: 3, contra: 2, aprovada: true })

      const um = await c.naAssembleia([0, 1])
      await c.votar(c.m[0], um.v, 'A favor')
      await c.encerrar(um.v)
      await recusada(um.pauta, 0, 2)
      assert.deepEqual(await decisao(um.pauta), { a_favor: null, contra: null, aprovada: true })
    })

    it('votar de novo pelo celular continua valendo; a votação nova cancelada não abre a contagem à mão', async () => {
      const { pauta, v } = await c.naAssembleia([0, 1, 2], { secreta: false })
      await c.votar(c.m[0], v, 'A favor')
      await c.encerrar(v)
      const segunda = await deNovo(pauta)
      for (const i of [0, 1, 2]) await c.votar(c.m[i], segunda, 'Contra')
      await c.encerrar(segunda)
      assert.deepEqual(await decisao(pauta), { a_favor: 0, contra: 3, aprovada: false })
      await c.chamar(c.u.secretaria, "select public.cancelar_votacao($1, 'Aberta por engano')", [await deNovo(pauta)])
      await recusada(pauta, 3, 0)
      assert.deepEqual(await decisao(pauta), { a_favor: 0, contra: 3, aprovada: false })
    })

    it('encerrada sem nenhum voto, em preparo ou sem votação no sistema: a contagem à mão como antes', async () => {
      const { e, pauta, v } = await c.naAssembleia([0, 1])
      await c.encerrar(v)
      await contar(pauta, 2, 0)
      assert.deepEqual(await decisao(pauta), { a_favor: 2, contra: 0, aprovada: true })
      const outro = await c.item(e, 2)
      await contar(outro, 1, 1)
      await c.valor(c.u.secretaria, 'select public.salvar_votacao(null, $1::jsonb) as r', [JSON.stringify({ tipo: 'votacao', titulo: '', pauta_id: outro })])
      await contar(outro, 0, 2)
      assert.deepEqual(await decisao(outro), { a_favor: 0, contra: 2, aprovada: false })
    })

    it('o desligamento rejeitado no sistema continua rejeitado, e o associado, ativo', async () => {
      const alvo = await c.associado('Associado do item')
      const e = await c.encontro(61, 'age')
      const pauta = (
        await c.um<{ id: string }>(
          `insert into public.encontro_pauta (encontro_id, ordem, titulo, deliberativo, maioria, desligamento_pessoa_id)
           values ($1, 1, 'Desligamento de teste', true, 'dois_tercos', $2) returning id`,
          [e, alvo.pessoa],
        )
      ).id
      for (const i of [0, 1, 2]) await c.presente(e, c.p[i])
      await c.chamar(c.u.secretaria, 'select public.instalar_assembleia($1)', [e])
      const v = await c.abrir({ pauta_id: pauta, titulo: '' })
      for (const i of [0, 1, 2]) await c.votar(c.m[i], v, 'Contra')
      assert.equal((await c.encerrar(v)).aprovada, false)
      await assert.rejects(
        c.chamar(c.u.secretaria, "select public.registrar_votacao($1, 3, 0, 0, $2, 'II', null)", [pauta, alvo.pessoa]),
        (erro: Error) => BLOQUEADO(erro) && FRASE.test(erro.message),
      )
      assert.equal((await c.um<{ situacao: string }>('select situacao from public.associados where pessoa_id = $1', [alvo.pessoa])).situacao, 'ativo')
    })

    it('quem não é da secretaria nem da presidência recebe a mesma recusa, exista ou não a votação', async () => {
      const { pauta } = await c.naAssembleia([0, 1])
      for (const quem of [c.m[0], c.u.tesouraria, c.u.conselho_fiscal]) {
        for (const id of [pauta, '00000000-0000-0000-0000-000000000000']) await assert.rejects(contar(id, 1, 0, quem), SEM_PERMISSAO)
      }
    })
  })

  describe('o resultado que já pode ser visto não se cancela', () => {
    it('com o prazo vencido, só dá para encerrar; antes dele, cancela', async () => {
      const fecha_em = new Date(Date.now() + 3_600_000).toISOString()
      const v = await c.abrir({ fecha_em, secreta: false })
      await c.votos(v, 'CC')
      await c.vencerPrazo(v)
      for (const quem of [c.u.secretaria, c.u.presidencia]) {
        await assert.rejects(c.chamar(quem, "select public.cancelar_votacao($1, 'Não gostei do resultado')", [v]), BLOQUEADO)
      }
      assert.deepEqual(placar(await c.encerrar(v)), [0, 2, 0])
      await assert.rejects(c.chamar(c.u.secretaria, "select public.cancelar_votacao($1, 'Não gostei do resultado')", [v]), BLOQUEADO)

      const noPrazo = await c.abrir({ fecha_em })
      await c.votos(noPrazo, 'F')
      await c.chamar(c.u.secretaria, "select public.cancelar_votacao($1, 'Pergunta mal feita')", [noPrazo])
      assert.equal((await c.resultado(c.m[6], noPrazo)).aprovada, null)
    })
  })

  describe('a credencial vencida marca a presença, com o aviso (regra 3 de 22/12/2026)', () => {
    const marcar = (e: string, codigo: string) =>
      c.valor<Record<string, unknown>>(c.u.secretaria, 'select public.registrar_presenca_por_codigo($1, $2) as r', [e, codigo])

    it('vencida ontem avisa; que vence hoje, não; sem a data dela, vale a do mandato', async () => {
      await c.db.query('update public.config_credencial set fim_mandato = null where id')
      const e = await c.encontro(10, 'reuniao_mensal', 'Reunião de teste')
      const casos = [['current_date - 1', true], ['current_date', false], ['null', false]] as const
      for (const [i, [ate, vencida]] of casos.entries()) {
        const codigo = String(i + 1).repeat(32)
        await c.db.query(`insert into public.credenciais (pessoa_id, codigo, valida_ate) values ($1, $2, ${ate})`, [c.p[i], codigo])
        for (const resultado of ['registrada', 'ja_presente']) {
          assert.deepEqual(await marcar(e, codigo), { resultado, pessoa_id: c.p[i], nome: `Associado ${i + 1}`, em_dia: true, credencial_vencida: vencida })
        }
      }
      const n = await c.um<{ n: number }>('select count(*)::int as n from public.encontro_presencas where encontro_id = $1 and presente_em is not null', [e])
      assert.equal(n.n, 3, 'a presença é marcada do mesmo jeito')
      await c.db.query('update public.config_credencial set fim_mandato = current_date - 1 where id')
      assert.equal((await marcar(e, '3'.repeat(32))).credencial_vencida, true)
      assert.equal((await c.valor<{ situacao: string }>(null, 'select public.validar_credencial($1) as r', ['3'.repeat(32)])).situacao, 'vencida', 'a mesma conta da página do QR Code')
      await c.db.query('update public.config_credencial set fim_mandato = null where id')
    })
  })

  describe('cancelar a assembleia já convocada avisa quem recebeu a convocação', () => {
    const cancelar = (e: string) => c.chamar(c.u.presidencia, "select public.cancelar_encontro($1, 'O salão alagou')", [e])
    const avisos = async (e: string) =>
      (
        await c.db.query<{ pessoa_id: string; titulo: string; texto: string; link: string; tipo: string }>(
          'select pessoa_id, titulo, texto, link, tipo from public.notificacoes where chave = $1',
          [`encontro-cancelado:${e}`],
        )
      ).rows

    it('a AGO, a AGE e a reunião mensal: os mesmos que receberam, uma vez, com o dia; e ninguém mais', async () => {
      for (const [tipo, titulo, comeco] of [
        ['ago', 'AGO cancelada', 'A Assembleia Geral Ordinária'],
        ['age', 'AGE cancelada', 'A Assembleia Geral Extraordinária'],
        ['reuniao_mensal', 'Reunião mensal cancelada', 'A Reunião mensal'],
      ]) {
        const e = await c.encontro(-20 * 24 * 60, tipo)
        const convocados = (await c.db.query<{ pessoa_id: string }>('select pessoa_id from public.notificacoes where chave = $1', [`encontro:${e}`])).rows.map((x) => x.pessoa_id)
        assert.ok(convocados.length >= 7)
        // entrou depois da convocação: não recebeu a convocação
        const novo = await c.associado(`Associado novo ${tipo}`)
        // morreu depois de recebê-la: o aviso não vai para o celular da família
        const falecido = convocados.find((x) => !c.p.includes(x)) ?? c.p[6]
        await c.db.query("update public.associados set situacao = 'falecido' where pessoa_id = $1", [falecido])
        await cancelar(e)
        const r = await avisos(e)
        assert.deepEqual(r.map((x) => x.pessoa_id).sort(), convocados.filter((x) => x !== falecido).sort())
        assert.ok(!r.some((x) => x.pessoa_id === novo.pessoa))
        const quando = await c.um<{ d: string }>("select interno.dia_mes(inicio) || ', às ' || interno.hora_curta(inicio) as d from public.encontros where id = $1", [e])
        assert.deepEqual([r[0].titulo, r[0].texto, r[0].link, r[0].tipo], [titulo, `${comeco} de ${quando.d}, foi cancelada. Motivo: O salão alagou`, `/assembleias/${e}`, 'assembleias'])
        await c.db.query("update public.associados set situacao = 'ativo' where pessoa_id = $1", [falecido])
      }
    })

    it('no dia, depois da hora marcada, ainda avisa; a de um dia que já passou e a que não foi convocada, não', async () => {
      const hoje = await c.encontro(5)
      await c.db.query("insert into public.notificacoes (pessoa_id, tipo, titulo, texto, chave) values ($1, 'assembleias', 'AGO convocada', 'Texto de teste', $2)", [c.p[0], `encontro:${hoje}`])
      await cancelar(hoje)
      assert.deepEqual((await avisos(hoje)).map((x) => x.pessoa_id), [c.p[0]])

      const antiga = await c.encontro(3 * 24 * 60)
      await c.db.query("insert into public.notificacoes (pessoa_id, tipo, titulo, texto, chave) values ($1, 'assembleias', 'AGO convocada', 'Texto de teste', $2)", [c.p[0], `encontro:${antiga}`])
      await cancelar(antiga)
      assert.deepEqual(await avisos(antiga), [])

      const rascunho = (await c.um<{ id: string }>("insert into public.encontros (tipo, titulo, inicio, local) values ('ago', 'Só em preparo', now() + interval '40 days', 'Sede') returning id")).id
      await cancelar(rascunho)
      assert.deepEqual(await avisos(rascunho), [])
    })
  })

  describe('em dia na assembleia: pago antes de ela começar (decisão 19)', () => {
    const emDia = async (pessoa: string, e: string) => (await c.um<{ r: boolean }>('select interno.em_dia_no_encontro($1, $2) as r', [pessoa, e])).r
    const registrar = (cobranca: string, data: string) =>
      c.chamar(c.u.tesouraria, `select public.registrar_pagamento($1, ${data}, 20, 'Dinheiro', null)`, [cobranca])
    const quorum = (e: string) => c.valor<{ aptos: number; presentes_aptos: number }>(c.u.secretaria, 'select public.contagem_quorum($1) as r', [e])

    it('o pagamento de hoje registrado depois do começo não faz votar nem mexe no quórum', async () => {
      const a = await c.associado('Paga depois do começo')
      const cobranca = await c.cobranca(a.pessoa, hojeEmBelem())
      const { e, v } = await c.naAssembleia([0, 1])
      await c.presente(e, a.pessoa)
      const antes = await quorum(e)
      await registrar(cobranca, 'current_date')
      assert.equal(await emDia(a.pessoa, e), false)
      assert.deepEqual(await quorum(e), antes)
      await assert.rejects(c.votar(a.login, v, 'A favor'), SEM_PERMISSAO)
      const lista = await c.valor<{ pessoa_id: string; em_dia: boolean }[]>(c.u.secretaria, 'select public.lista_presenca($1) as r', [e])
      assert.equal(lista.find((l) => l.pessoa_id === a.pessoa)?.em_dia, false)
      // para o resto do sistema, está em dia
      assert.equal((await c.um<{ r: boolean }>('select interno.esta_em_dia($1) as r', [a.pessoa])).r, true)
    })

    it('vale a data do pagamento: o de ontem registrado depois do começo conta', async () => {
      const a = await c.associado('Pagou ontem')
      const cobranca = await c.cobranca(a.pessoa, hojeEmBelem())
      const e = await c.encontro(61)
      assert.equal(await emDia(a.pessoa, e), false)
      await registrar(cobranca, 'current_date - 1')
      assert.equal(await emDia(a.pessoa, e), true)
    })

    it('no dia da assembleia: conta o registrado ou o informado antes do começo, confirmado depois', async () => {
      const e = await c.encontro(61)
      const registrado = await c.associado('Registrado antes')
      const r = await c.cobranca(registrado.pessoa, hojeEmBelem())
      await registrar(r, 'current_date')
      await c.db.query("update public.cobrancas set confirmado_em = now() - interval '90 minutes' where id = $1", [r])
      assert.equal(await emDia(registrado.pessoa, e), true)

      // informado antes do começo; a tesouraria confere, ou registra direto, só depois
      for (const [nome, conferir] of [
        ['Informou e foi conferido', (_: string, informe: string) => c.chamar(c.u.tesouraria, 'select public.analisar_informe($1, true, null)', [informe])],
        ['Informou e foi registrado', (cobranca: string) => registrar(cobranca, 'current_date')],
      ] as const) {
        const a = await c.associado(nome)
        const cobranca = await c.cobranca(a.pessoa, hojeEmBelem())
        await c.chamar(a.login, "select public.informar_pagamento(array[$1]::uuid[], current_date, 'PIX', null, null)", [cobranca])
        const informe = (await c.um<{ id: string }>("update public.informes_pagamento set criado_em = now() - interval '2 hours' where cobranca_id = $1 returning id", [cobranca])).id
        await conferir(cobranca, informe)
        assert.equal(await emDia(a.pessoa, e), true, nome)
      }

      // informado depois do começo: não conta, mesmo conferido
      const tarde = await c.associado('Informou tarde')
      const cobranca = await c.cobranca(tarde.pessoa, hojeEmBelem())
      await c.chamar(tarde.login, "select public.informar_pagamento(array[$1]::uuid[], current_date, 'PIX', null, null)", [cobranca])
      const informe = (await c.um<{ id: string }>('select id from public.informes_pagamento where cobranca_id = $1', [cobranca])).id
      await c.chamar(c.u.tesouraria, 'select public.analisar_informe($1, true, null)', [informe])
      assert.equal(await emDia(tarde.pessoa, e), false)
    })

    it('o informe recusado antes não vale como prova do pagamento feito depois', async () => {
      const a = await c.associado('Recusado e pagou depois')
      const e = await c.encontro(61)
      const cobranca = await c.cobranca(a.pessoa, hojeEmBelem())
      await c.db.query(
        `insert into public.informes_pagamento (cobranca_id, pessoa_id, data_pagamento, valor, forma, situacao, motivo_recusa, criado_em)
         values ($1, $2, current_date, 20, 'PIX', 'recusado', 'Comprovante ilegível', now() - interval '2 hours')`,
        [cobranca, a.pessoa],
      )
      await registrar(cobranca, 'current_date')
      assert.equal(await emDia(a.pessoa, e), false)
    })

    it('o pago num dia depois do da assembleia não conta para ela; o que vence depois dela não importa', async () => {
      const a = await c.associado('Pagou no dia seguinte')
      const ontem = await c.encontro(26 * 60)
      const cobranca = await c.cobranca(a.pessoa, '2025-05-10')
      await registrar(cobranca, 'current_date')
      assert.equal(await emDia(a.pessoa, ontem), false)
      assert.equal(await emDia(a.pessoa, await c.encontro(-24 * 60)), true, 'na próxima, está em dia')
      const b = await c.associado('Vence depois')
      await registrar(await c.cobranca(b.pessoa, hojeEmBelem()), 'current_date')
      assert.equal(await emDia(b.pessoa, ontem), true)
    })
  })

  it('toda função desta migração leva o caminho vazio e o fuso de Parauapebas (a regra da #209)', async () => {
    const nomes = [
      'aptos_da_votacao', 'resultado_votacao', 'placar_reservado', 'registrar_votacao_do_item', 'registrar_votacao', 'encerrar_votacao', 'placares_para_a_ata',
      'cancelar_votacao', 'registrar_presenca_por_codigo', 'notificar_encontro', 'em_dia_no_encontro', 'mascarar_votos_na_auditoria',
    ]
    const { rows } = await c.db.query<{ f: string; certa: boolean }>(
      `select p.oid::regprocedure::text as f, coalesce(p.proconfig @> array['search_path=""', 'TimeZone=America/Belem'], false) as certa from pg_proc p
        where p.proname = any ($1) and (p.pronamespace = 'interno'::regnamespace or p.proname = 'placares_para_a_ata') order by 1`,
      [nomes],
    )
    assert.equal(rows.length, nomes.length + 1)
    assert.deepEqual(rows.filter((r) => !r.certa), [])
  })
})

describe('#109: a decisão que já existia quando a migração chega', () => {
  it('a do voto secreto com menos de 5 votos perde o placar, e a auditoria da troca não o mostra; as outras ficam', async (t) => {
    const c = await montar(await criarBanco({ antesDe: MIGRACAO }))
    t.after(() => c.db.close())
    const pouca = await c.naAssembleia([0, 1])
    await c.votos(pouca.v, 'FC')
    await c.encerrar(pouca.v)
    const aberta = await c.naAssembleia([0, 1], { secreta: false })
    await c.votos(aberta.v, 'FC')
    await c.encerrar(aberta.v)
    const antes = (await c.um<{ n: number }>('select coalesce(max(id), 0)::int as n from public.auditoria')).n
    await aplicarMigracao(c.db, MIGRACAO)
    const de = (pauta: string) => c.um('select a_favor, contra, abstencoes, aprovada from public.deliberacoes where pauta_id = $1', [pauta])
    assert.deepEqual(await de(pouca.pauta), { a_favor: null, contra: null, abstencoes: null, aprovada: false })
    assert.deepEqual(await de(aberta.pauta), { a_favor: 1, contra: 1, abstencoes: 0, aprovada: false })
    const { rows } = await c.db.query("select dados_antes -> 'a_favor' as antes, dados_depois -> 'a_favor' as depois from public.auditoria where tabela = 'deliberacoes' and id > $1", [antes])
    assert.deepEqual(rows, [{ antes: '(protegido)', depois: null }])
    assert.deepEqual((await c.chamar(c.u.secretaria, 'select a_favor, contra from public.placares_para_a_ata($1)', [pouca.e])).rows, [{ a_favor: 1, contra: 1 }])
  })
})
