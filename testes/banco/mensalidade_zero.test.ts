// A mensalidade (ou a anuidade) de R$ 0,00 isenta de verdade (issue #172): a categoria com valor zero não gera cobrança, e
// quem é dela continua em dia e vota.
//   * a isenção é de cada valor, pelo plano da pessoa: a mensalidade zero isenta quem paga por mês; a anuidade zero, quem
//     paga por ano;
//   * o valor que deixa de ser zero no meio do exercício: as cobranças voltam a nascer do mês em que ele vale, sem os meses
//     isentos;
//   * o reajuste para R$ 0,00: a cobrança em aberto é cancelada, com o motivo (antes, ficava em aberto, valendo zero).
// Os valores valem desde 01/04/2027, como na produção. O "hoje" vem do parâmetro de cada função. Dados de mentira.
// Rodar: npm test

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

type Categoria = 'presidente_igreja' | 'nao_presidente'
/** [por mês, por ano] */
type Valores = [number, number]

const MESES = ['2027-04', '2027-05', '2027-06', '2027-07', '2027-08', '2027-09', '2027-10', '2027-11', '2027-12', '2028-01', '2028-02', '2028-03']

/**
 * O banco do teste: os valores de cada categoria desde 01/04/2027, com a assembleia; um ministro de cada categoria que paga
 * por mês e, sem o `soMensais`, um que paga por ano; e um jubilado.
 */
async function montar(o: { demais: Valores; presidente?: Valores; soMensais?: boolean }) {
  const db = await criarBanco()
  await db.query('update public.config_financeiro set cobranca_automatica_desde = null where id')
  await db.query('update public.valores_contribuicao set arquivado_em = now() where arquivado_em is null')
  const lancar = (categoria: Categoria, tipo: 'mensal' | 'anual', valor: number, desde: string) =>
    db.query(
      `insert into public.valores_contribuicao (categoria, tipo, valor, vigente_desde, aprovado_em_assembleia, ata)
       values ($1, $2, $3, $4, '2027-03-20', 'Ata 01/2027 (de mentira)')`,
      [categoria, tipo, valor, desde],
    )
  for (const [categoria, valores] of [
    ['nao_presidente', o.demais],
    ['presidente_igreja', o.presidente ?? [40, 480]],
  ] as const) {
    await lancar(categoria, 'mensal', valores[0], '2027-04-01')
    await lancar(categoria, 'anual', valores[1], '2027-04-01')
  }

  const pessoa: Record<string, string> = {}
  const associar = async (nome: string, p: { preside?: boolean; anual?: boolean; jubilado?: boolean; cadastrado?: string } = {}) => {
    const igreja = (await db.query<{ id: string }>('insert into public.igrejas (nome) values ($1) returning id', [`Igreja Fictícia ${nome}`])).rows[0].id
    pessoa[nome] = (await db.query<{ id: string }>('insert into public.pessoas (nome) values ($1) returning id', [`Ministro ${nome} de Teste`])).rows[0].id
    await db.query(
      `insert into public.associados (pessoa_id, forma_admissao, admitido_em, jubilado, situacao, criado_em)
       values ($1, 'cadastro_inicial', '2015-03-10', $2, 'ativo', $3::timestamptz)`,
      [pessoa[nome], p.jubilado ?? false, p.cadastrado ?? '2026-11-01 10:00:00-03'],
    )
    await db.query('insert into public.vinculos_igreja (pessoa_id, igreja_id, funcao, pastor_presidente) values ($1, $2, $3, $4)', [
      pessoa[nome],
      igreja,
      p.preside ? null : 'Pastor auxiliar',
      p.preside ?? false,
    ])
    if (p.anual) await db.query("insert into public.planos_contribuicao (pessoa_id, exercicio, tipo) values ($1, 2027, 'anual')", [pessoa[nome]])
  }
  await associar('demais')
  await associar('presidente', { preside: true })
  if (!o.soMensais) {
    await associar('demaisAnual', { anual: true })
    await associar('presidenteAnual', { preside: true, anual: true })
  }
  await associar('jubilado', { jubilado: true })

  const tesouraria = await criarUsuario(db, 'tes.zero@teste.local', 'Tesouraria do Zero')
  await darPerfil(db, tesouraria, 'tesouraria')
  const daTesouraria = async <T>(acao: () => Promise<T>): Promise<T> => {
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [tesouraria])
    try {
      return await acao()
    } finally {
      await db.query("select set_config('request.jwt.claim.sub', '', false)")
    }
  }
  const liberarEm = (dia: string) => daTesouraria(() => db.query('select interno.liberar_cobranca_automatica($1::date)', [dia]))
  /** A rotina das 3 h de Parauapebas do dia. Devolve quantas nasceram. */
  const rodar = async (dia: string) => (await db.query<{ n: number }>('select interno.rodar_cobrancas($1::timestamptz) as n', [`${dia} 06:00:00+00`])).rows[0].n
  const trocar = (nome: string, plano: 'mensal' | 'anual') =>
    daTesouraria(() => db.query('select interno.escolher_plano($1, 2027, $2::public.tipo_valor)', [pessoa[nome], plano]))
  const reajustar = (desde: string, aPartirDe: string) =>
    daTesouraria(async () => (await db.query<{ r: { cobrancas: number; associados: number } }>('select interno.reajustar_cobrancas($1::date, $2::date) as r', [desde, aPartirDe])).rows[0].r)
  const previa = (dia: string) =>
    daTesouraria(
      async () =>
        (
          await db.query<{
            s: {
              pode_liberar: boolean
              isentos: number
              nasce: { mensalidades: number; primeira_competencia: string | null; vencimento_anual: string | null; anual: { categoria: string; valor: number }[] }
            }
          }>('select interno.situacao_da_liberacao($1::date) as s', [dia])
        ).rows[0].s,
    )
  /** As cobranças de pé: [tipo, mês, vencimento, valor]. */
  const cobrancas = async (nome: string) =>
    (
      await db.query<{ l: string[] }>(
        `select array[tipo::text, to_char(competencia, 'YYYY-MM'), to_char(vencimento, 'YYYY-MM-DD'), valor::text] as l
           from public.cobrancas where pessoa_id = $1 and situacao <> 'cancelada' and arquivado_em is null order by competencia`,
        [pessoa[nome]],
      )
    ).rows.map((r) => r.l)
  const total = async () => (await db.query<{ n: number }>("select count(*)::int as n from public.cobrancas where situacao <> 'cancelada'")).rows[0].n
  /** Em aberto valendo R$ 0,00: nunca. */
  const emAbertoDeZero = async () => (await db.query<{ n: number }>("select count(*)::int as n from public.cobrancas where valor = 0 and situacao = 'aberta'")).rows[0].n
  /** Em dia muito depois do fim do exercício, e com direito a voto numa AGE em novembro de 2027? */
  const emDiaEVota = async (nome: string) => {
    const r = await db.query<{ em_dia: boolean; vota: boolean }>(
      `with age as (
         insert into public.encontros (tipo, titulo, inicio, local, situacao)
         values ('age', 'AGE de mentira', '2027-11-20 19:00:00-03', 'Sede (de mentira)', 'realizado') returning id
       )
       select interno.em_dia_ate($1, '2028-12-31') as em_dia, true as vota from age`,
      [pessoa[nome]],
    )
    const vota = await db.query<{ v: boolean }>(
      "select bool_and(interno.em_dia_no_encontro($1, e.id)) as v from public.encontros e where e.titulo = 'AGE de mentira'",
      [pessoa[nome]],
    )
    return r.rows[0].em_dia && vota.rows[0].v
  }
  return { db, pessoa, tesouraria, lancar, associar, liberarEm, rodar, trocar, reajustar, previa, cobrancas, total, emAbertoDeZero, emDiaEVota }
}

const mensais = (meses: string[], valor: string) => meses.map((mes) => ['mensal', mes, `${mes}-10`, valor])

describe('A mensalidade de R$ 0,00 isenta de verdade (#172)', () => {
  describe('nenhuma cobrança nasce, e a pessoa continua em dia', () => {
    it('na liberação, na rotina e no "Gerar agora": só quem tem valor é cobrado', async () => {
      const m = await montar({ demais: [0, 0] })
      await m.liberarEm('2027-04-05')
      for (const nome of ['demais', 'demaisAnual', 'jubilado']) assert.deepEqual(await m.cobrancas(nome), [], nome)
      assert.deepEqual(await m.cobrancas('presidente'), mensais(MESES, '40.00'))
      assert.deepEqual(await m.cobrancas('presidenteAnual'), [['anual', '2027-04', '2027-04-30', '480.00']])
      assert.equal(await m.rodar('2027-05-15'), 0)
      // o exercício seguinte: de novo só os dois presidentes, agora por mês
      assert.equal(await m.rodar('2028-04-01'), 24)
      await m.db.exec("update public.config_financeiro set cobranca_automatica_desde = '2026-12-01' where id")
      const geradas = await como(m.db, m.tesouraria, async () => (await m.db.query<{ n: number }>('select public.gerar_cobrancas(2029) as n')).rows[0].n)
      assert.equal(geradas, 24)
      assert.equal(await m.emAbertoDeZero(), 0)
      assert.equal(await m.emDiaEVota('demais'), true)
      assert.equal(await m.emDiaEVota('demaisAnual'), true)
      // o controle: quem paga e não pagou
      assert.equal(await m.emDiaEVota('presidente'), false)
    })

    it('quem entra depois da liberação, e quem muda de categoria: cobrado só enquanto a categoria paga', async () => {
      const m = await montar({ demais: [0, 0] })
      await m.liberarEm('2027-04-05')
      await m.associar('novo', { cadastrado: '2027-08-20 10:00:00-03' })
      assert.equal(await m.rodar('2027-08-21'), 0)
      const preside = (sim: boolean) =>
        m.db.query('update public.vinculos_igreja set pastor_presidente = $2, funcao = $3 where pessoa_id = $1', [m.pessoa.novo, sim, sim ? null : 'Pastor auxiliar'])
      await preside(true)
      assert.equal(await m.rodar('2027-08-22'), 7)
      assert.deepEqual(await m.cobrancas('novo'), mensais(MESES.slice(5), '40.00'))
      // de volta à categoria isenta: nada mais nasce
      await preside(false)
      assert.equal(await m.rodar('2028-04-01'), 24)
      assert.equal((await m.cobrancas('novo')).length, 7)
      assert.equal(await m.emAbertoDeZero(), 0)
    })

    it('a isenção é de cada valor, pelo plano da pessoa', async () => {
      const soOMes = await montar({ demais: [0, 240] })
      await soOMes.liberarEm('2027-04-05')
      assert.deepEqual(await soOMes.cobrancas('demais'), [])
      assert.deepEqual(await soOMes.cobrancas('demaisAnual'), [['anual', '2027-04', '2027-04-30', '240.00']])

      const soOAno = await montar({ demais: [20, 0] })
      await soOAno.liberarEm('2027-04-05')
      assert.deepEqual(await soOAno.cobrancas('demais'), mensais(MESES, '20.00'))
      assert.deepEqual(await soOAno.cobrancas('demaisAnual'), [])
      assert.equal(await soOAno.emDiaEVota('demaisAnual'), true)
    })
  })

  describe('a troca de plano', () => {
    it('do mensal para a anuidade de R$ 0,00: as mensalidades saem e nenhuma anuidade nasce; a volta devolve as mesmas', async () => {
      const m = await montar({ demais: [20, 0] })
      await m.liberarEm('2027-04-05')
      const antes = await m.cobrancas('demais')
      assert.equal(antes.length, 12)
      await m.trocar('demais', 'anual')
      assert.deepEqual(await m.cobrancas('demais'), [])
      assert.equal(await m.rodar('2027-04-06'), 0)
      assert.equal(await m.emDiaEVota('demais'), true)
      await m.trocar('demais', 'mensal')
      assert.deepEqual(await m.cobrancas('demais'), antes)
    })

    it('do mensal para a anuidade que só passa a valer em outubro: ela nasce de outubro em diante, e vence nele', async () => {
      const m = await montar({ demais: [20, 0] })
      await m.lancar('nao_presidente', 'anual', 240, '2027-10-01')
      await m.liberarEm('2027-04-05')
      await m.trocar('demais', 'anual')
      const esperado = [['anual', '2027-10', '2027-10-10', '120.00']]
      assert.deepEqual(await m.cobrancas('demais'), esperado)
      // como a de quem já estava no plano anual
      assert.deepEqual(await m.cobrancas('demaisAnual'), esperado)
    })

    // ninguém tem cobrança no exercício: a rotina rodou todo dia, e não ficou parada
    it('com todos isentos até ali, quem passa ao plano que se paga não paga os meses isentos', async () => {
      const porAno = await montar({ demais: [0, 240], presidente: [0, 480], soMensais: true })
      await porAno.liberarEm('2027-04-05')
      assert.equal(await porAno.rodar('2027-08-19'), 0)
      await porAno.trocar('demais', 'anual')
      assert.equal(await porAno.rodar('2027-08-20'), 1)
      assert.deepEqual(await porAno.cobrancas('demais'), [['anual', '2027-09', '2027-09-10', '140.00']])

      const porMes = await montar({ demais: [20, 0], presidente: [40, 0], soMensais: true })
      await porMes.trocar('demais', 'anual')
      await porMes.trocar('presidente', 'anual')
      await porMes.liberarEm('2027-04-05')
      assert.equal(await porMes.total(), 0)
      await porMes.trocar('demais', 'mensal')
      assert.equal(await porMes.rodar('2027-08-20'), 7)
      assert.deepEqual(await porMes.cobrancas('demais'), mensais(MESES.slice(5), '20.00'))
    })
  })

  describe('o valor que deixa de ser zero no meio do exercício', () => {
    it('as cobranças voltam a nascer do mês em que ele vale, também lançado antes dele', async () => {
      const m = await montar({ demais: [0, 0] })
      await m.liberarEm('2027-04-05')
      await m.lancar('nao_presidente', 'mensal', 20, '2027-10-01')
      await m.lancar('nao_presidente', 'anual', 240, '2027-10-01')
      // setembro ainda não venceu, e é isento
      assert.equal(await m.rodar('2027-09-05'), 7)
      assert.deepEqual(await m.cobrancas('demais'), mensais(MESES.slice(6), '20.00'))
      assert.deepEqual(await m.cobrancas('demaisAnual'), [['anual', '2027-10', '2027-10-10', '120.00']])
      assert.equal(await m.rodar('2027-09-06'), 0)
      assert.equal(await m.emAbertoDeZero(), 0)
    })

    it('lançado depois, com todos isentos até ali: o mês que já venceu não nasce', async () => {
      const m = await montar({ demais: [0, 0], presidente: [0, 0] })
      await m.liberarEm('2027-04-05')
      assert.equal(await m.rodar('2027-12-19'), 0)
      await m.lancar('nao_presidente', 'mensal', 20, '2027-10-01')
      await m.lancar('nao_presidente', 'anual', 240, '2027-10-01')
      assert.equal(await m.rodar('2027-12-20'), 4)
      assert.deepEqual(await m.cobrancas('demais'), mensais(MESES.slice(9), '20.00'))
      assert.deepEqual(await m.cobrancas('demaisAnual'), [['anual', '2028-01', '2028-01-10', '60.00']])
    })

    it('o anual em aberto com meses isentos no fim ganha o valor novo pelo reajuste, como sempre', async () => {
      const m = await montar({ demais: [20, 240] })
      await m.lancar('nao_presidente', 'anual', 0, '2027-10-01')
      await m.liberarEm('2027-04-05')
      assert.deepEqual(await m.cobrancas('demaisAnual'), [['anual', '2027-04', '2027-04-30', '120.00']])
      await m.lancar('nao_presidente', 'anual', 240, '2028-01-01')
      await m.reajustar('2028-01-01', '2028-01-01')
      assert.deepEqual(await m.cobrancas('demaisAnual'), [['anual', '2027-04', '2027-04-30', '180.00']])
    })
  })

  describe('o reajuste para R$ 0,00', () => {
    it('as mensalidades em aberto são canceladas, com o motivo e o valor antigo no histórico; o anual cai para os meses que se pagam', async () => {
      const m = await montar({ demais: [20, 240] })
      await m.liberarEm('2027-04-05')
      await m.lancar('nao_presidente', 'mensal', 0, '2027-10-01')
      await m.lancar('nao_presidente', 'anual', 0, '2027-10-01')
      const r = await m.reajustar('2027-10-01', '2027-10-01')
      assert.deepEqual([r.cobrancas, r.associados], [7, 2])
      assert.deepEqual(await m.cobrancas('demais'), mensais(MESES.slice(0, 6), '20.00'))
      assert.deepEqual(await m.cobrancas('demaisAnual'), [['anual', '2027-04', '2027-04-30', '120.00']])
      const canceladas = await m.db.query<{ como: string; observacao: string; antes: string; depois: string; n: number }>(
        `select c.cancelada_como as como, c.observacao, h.valor_antes::text as antes, h.valor_depois::text as depois, count(*)::int as n
           from public.cobrancas c join public.cobrancas_reajustadas h on h.cobranca_id = c.id
          where c.situacao = 'cancelada' group by 1, 2, 3, 4`,
      )
      assert.deepEqual(canceladas.rows, [
        { como: 'isenta', observacao: 'Isenta: a assembleia aprovou R$ 0,00.', antes: '20.00', depois: '0.00', n: 6 },
      ])
      // pagos os meses de antes, está em dia até o fim; e a rotina não refaz nada
      await m.db.query(
        "update public.cobrancas set situacao = 'paga', pago_em = '2027-09-30', valor_pago = valor, forma_pagamento = 'PIX' where situacao = 'aberta' and pessoa_id = $1",
        [m.pessoa.demais],
      )
      assert.equal(await m.rodar('2027-10-02'), 0)
      assert.equal(await m.emAbertoDeZero(), 0)
      assert.equal(await m.emDiaEVota('demais'), true)

      // se o valor volta em janeiro, as mensalidades nascem de janeiro em diante; outubro a dezembro seguem isentos
      await m.lancar('nao_presidente', 'mensal', 25, '2028-01-01')
      assert.equal(await m.rodar('2027-12-28'), 3)
      assert.deepEqual((await m.cobrancas('demais')).slice(6), mensais(MESES.slice(9), '25.00'))
    })

    it('a anuidade inteira que passa a R$ 0,00 é cancelada', async () => {
      const m = await montar({ demais: [20, 240] })
      await m.liberarEm('2027-04-05')
      // o valor corrigido na mesma vigência: o antigo é arquivado
      await m.db.query("update public.valores_contribuicao set arquivado_em = now() where arquivado_em is null and categoria = 'nao_presidente' and tipo = 'anual'")
      await m.lancar('nao_presidente', 'anual', 0, '2027-04-01')
      assert.equal((await m.reajustar('2027-04-01', '2027-04-01')).cobrancas, 1)
      assert.deepEqual(await m.cobrancas('demaisAnual'), [])
      assert.equal(await m.rodar('2027-04-07'), 0)
      assert.equal(await m.emDiaEVota('demaisAnual'), true)
    })
  })

  describe('a tela da liberação, antes de liberar', () => {
    it('o que vai nascer só conta os valores maiores que zero, e diz quantos são isentos', async () => {
      const m = await montar({ demais: [0, 0] })
      // o jubilado, mesmo com um valor de R$ 0,00 lançado para ele, conta só como jubilado
      await m.db.query(
        `insert into public.valores_contribuicao (categoria, tipo, valor, vigente_desde, aprovado_em_assembleia, ata)
         values ('jubilado', 'mensal', 0, '2027-04-01', '2027-03-20', 'Ata 01/2027 (de mentira)')`,
      )
      const s = await m.previa('2027-04-26')
      assert.equal(s.pode_liberar, true)
      assert.equal(s.isentos, 2)
      assert.deepEqual([s.nasce.primeira_competencia, s.nasce.mensalidades], ['2027-05-01', 11])
      assert.deepEqual(s.nasce.anual.map((a) => a.categoria), ['presidente_igreja'])

      // todos isentos: a liberação abre e nada nasce
      const todos = await montar({ demais: [0, 0], presidente: [0, 0] })
      const t = await todos.previa('2027-04-26')
      assert.deepEqual([t.pode_liberar, t.isentos, t.nasce.primeira_competencia, t.nasce.mensalidades, t.nasce.vencimento_anual, t.nasce.anual], [true, 4, null, 0, null, []])
      await todos.liberarEm('2027-04-26')
      assert.equal(await todos.total(), 0)
    })

    it('a isenção de um plano só: quem está no outro é cobrado, e não conta como isento', async () => {
      const m = await montar({ demais: [0, 240], presidente: [0, 480] })
      const s = await m.previa('2027-04-26')
      assert.equal(s.isentos, 2)
      assert.deepEqual([s.nasce.mensalidades, s.nasce.vencimento_anual, s.nasce.anual.map((a) => Number(a.valor))], [0, '2027-05-10', [440, 220]])
      await m.liberarEm('2027-04-26')
      assert.deepEqual(await m.cobrancas('demaisAnual'), [['anual', '2027-05', '2027-05-10', '220.00']])
      assert.equal(await m.total(), 2)
    })

    it('a anuidade que só deixa de ser zero em outubro: a tela diz o vencimento de outubro, o mesmo que nasce', async () => {
      const m = await montar({ demais: [20, 0], presidente: [40, 0] })
      await m.lancar('nao_presidente', 'anual', 240, '2027-10-01')
      const s = await m.previa('2027-04-26')
      assert.deepEqual([s.nasce.vencimento_anual, s.nasce.anual.map((a) => [a.categoria, Number(a.valor)])], ['2027-10-10', [['nao_presidente', 120]]])
      // isento é só quem não paga em mês nenhum: o presidente que paga por ano
      assert.equal(s.isentos, 1)
      await m.liberarEm('2027-04-26')
      assert.deepEqual(await m.cobrancas('demaisAnual'), [['anual', '2027-10', '2027-10-10', '120.00']])
    })
  })

  it('o que a geração anota e a conta do anual não são da API', async () => {
    const m = await montar({ demais: [0, 0] })
    for (const quem of [m.tesouraria, null]) {
      await assert.rejects(como(m.db, quem, () => m.db.query('select * from interno.geracoes_isentas')), erroComCodigo('42501'))
      await assert.rejects(
        como(m.db, quem, () => m.db.query("select interno.meses_cobrados_do_anual('nao_presidente', array['2027-04-01']::date[])")),
        erroComCodigo('42501'),
      )
      await assert.rejects(como(m.db, quem, () => m.db.query("select interno.anotar_geracao_isenta(2027, '2027-04-01')")), erroComCodigo('42501'))
    }
  })
})
