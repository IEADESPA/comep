// A mensalidade (ou a anuidade) de R$ 0,00 isenta de verdade (issue #172): a categoria com valor zero não gera cobrança, e
// quem é dela continua em dia e vota.
//   * a isenção é de cada valor, pelo plano da pessoa: a mensalidade zero isenta quem paga por mês; a anuidade zero, quem
//     paga por ano;
//   * o valor que deixa de ser zero no meio do exercício: as cobranças voltam a nascer do mês em que ele vale, sem os meses
//     isentos;
//   * o reajuste para R$ 0,00: a cobrança em aberto é cancelada, com o motivo (antes, ficava em aberto, valendo zero). Se o
//     R$ 0,00 foi engano e é arquivado, as canceladas por ele voltam, também as vencidas;
//   * a troca de plano nunca apaga o que já venceu (PROJETO.md: o que a pessoa já devia continua).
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
  /** O dia de hoje da troca de plano (interno.hoje_comep sem o instante). A rotina segue com o dia que recebe. */
  const hojeE = (dia: string) =>
    db.exec(`create or replace function interno.hoje_comep(p_agora timestamptz default now()) returns date language sql stable set search_path = ''
             as $$ select case when p_agora = now() then '${dia}'::date else (p_agora at time zone 'America/Belem')::date end $$`)
  /** A mensalidade de um mês: paga, ou cancelada pela tesouraria. */
  const pagar = (nome: string, mes: string) =>
    db.query(
      `update public.cobrancas set situacao = 'paga', pago_em = vencimento, valor_pago = valor, forma_pagamento = 'PIX'
        where pessoa_id = $1 and tipo = 'mensal' and situacao = 'aberta' and to_char(competencia, 'YYYY-MM') = $2`,
      [pessoa[nome], mes],
    )
  const cancelar = (nome: string, mes: string) =>
    db.query(
      `update public.cobrancas set situacao = 'cancelada', cancelada_como = 'manual'
        where pessoa_id = $1 and tipo = 'mensal' and situacao = 'aberta' and to_char(competencia, 'YYYY-MM') = $2`,
      [pessoa[nome], mes],
    )
  const arquivarOZero = (tipo: 'mensal' | 'anual') =>
    db.query('update public.valores_contribuicao set arquivado_em = now() where valor = 0 and tipo = $1::public.tipo_valor and arquivado_em is null', [tipo])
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
              nasce: { mensalidades: number; primeira_competencia: string | null; vencimento_anual: string | null; anual: { categoria: string; valor: number; vencimento: string }[] }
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
  return { db, pessoa, tesouraria, lancar, associar, liberarEm, rodar, hojeE, pagar, cancelar, arquivarOZero, trocar, reajustar, previa, cobrancas, total, emAbertoDeZero, emDiaEVota }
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
      await m.hojeE('2027-04-05')
      const antes = await m.cobrancas('demais')
      assert.equal(antes.length, 12)
      await m.trocar('demais', 'anual')
      assert.deepEqual(await m.cobrancas('demais'), [])
      assert.equal(await m.rodar('2027-04-06'), 0)
      assert.equal(await m.emDiaEVota('demais'), true)
      await m.trocar('demais', 'mensal')
      assert.deepEqual(await m.cobrancas('demais'), antes)
    })

    it('o que já venceu continua em aberto: só saem as mensalidades que ainda vão vencer, e a volta não repete nada', async () => {
      const m = await montar({ demais: [20, 0], soMensais: true })
      await m.associar('noDia')
      await m.liberarEm('2027-04-05')
      const todas = mensais(MESES, '20.00')
      await m.hojeE('2027-09-15')
      await m.trocar('demais', 'anual')
      assert.deepEqual(await m.cobrancas('demais'), todas.slice(0, 6))
      assert.equal(await m.rodar('2027-09-16'), 0)
      // continua em atraso e sem voto, até pagar
      assert.equal(await m.emDiaEVota('demais'), false)
      await m.trocar('demais', 'mensal')
      assert.deepEqual(await m.cobrancas('demais'), todas)
      for (const mes of MESES.slice(0, 6)) await m.pagar('demais', mes)
      await m.trocar('demais', 'anual')
      assert.equal(await m.emDiaEVota('demais'), true)

      // a que vence hoje ainda não venceu
      await m.hojeE('2027-09-10')
      await m.trocar('noDia', 'anual')
      assert.deepEqual(await m.cobrancas('noDia'), todas.slice(0, 5))
      // só com o que já venceu, não há o que trocar
      await m.hojeE('2028-03-11')
      await m.associar('tudoVencido')
      await m.db.query("select interno.gerar_cobrancas_pessoa($1, 2027, '2027-04-05')", [m.pessoa.tudoVencido])
      assert.equal((await m.cobrancas('tudoVencido')).length, 12)
      await assert.rejects(m.trocar('tudoVencido', 'anual'), /Não há mensalidades em aberto/)
      assert.equal((await m.cobrancas('tudoVencido')).length, 12)
    })

    it('com a anuidade de R$ 0,00 só numa parte do exercício: fica o que já venceu nessa parte; o resto vai para a anuidade', async () => {
      const noComeco = await montar({ demais: [20, 0], soMensais: true })
      await noComeco.lancar('nao_presidente', 'anual', 240, '2027-10-01')
      await noComeco.liberarEm('2027-04-05')
      await noComeco.hojeE('2027-07-15')
      await noComeco.trocar('demais', 'anual')
      assert.deepEqual(await noComeco.cobrancas('demais'), [...mensais(MESES.slice(0, 4), '20.00'), ['anual', '2027-10', '2027-10-10', '120.00']])

      const noFim = await montar({ demais: [20, 240], soMensais: true })
      await noFim.lancar('nao_presidente', 'anual', 0, '2027-10-01')
      await noFim.liberarEm('2027-04-05')
      await noFim.hojeE('2027-12-15')
      await noFim.trocar('demais', 'anual')
      // abril a setembro na anuidade (6/12 de R$ 240,00); outubro a dezembro, isentos nela, já tinham vencido
      assert.deepEqual(await noFim.cobrancas('demais'), [['anual', '2027-04', '2027-04-10', '120.00'], ...mensais(MESES.slice(6, 9), '20.00')])
    })

    it('do anual para a mensalidade de R$ 0,00: a anuidade que já venceu continua devida', async () => {
      const m = await montar({ demais: [0, 240] })
      await m.liberarEm('2027-04-05')
      const anuidade = [['anual', '2027-04', '2027-04-30', '240.00']]
      await m.hojeE('2027-05-01')
      await assert.rejects(m.trocar('demaisAnual', 'mensal'), /a anuidade já venceu e continua devida/i)
      assert.deepEqual(await m.cobrancas('demaisAnual'), anuidade)
      // quem paga por mês a troca como sempre: os meses voltam, com o que já venceu
      await m.trocar('presidenteAnual', 'mensal')
      assert.deepEqual(await m.cobrancas('presidenteAnual'), mensais(MESES, '40.00'))
      // ainda por vencer, a troca isenta
      await m.hojeE('2027-04-30')
      await m.trocar('demaisAnual', 'mensal')
      assert.deepEqual(await m.cobrancas('demaisAnual'), [])

      // com os dois valores em R$ 0,00 nos mesmos meses, a troca não apaga nada: os outros meses voltam a ser devidos
      const osDois = await montar({ demais: [20, 240] })
      await osDois.lancar('nao_presidente', 'mensal', 0, '2027-10-01')
      await osDois.lancar('nao_presidente', 'anual', 0, '2027-10-01')
      await osDois.liberarEm('2027-04-05')
      await osDois.hojeE('2027-11-15')
      assert.deepEqual(await osDois.cobrancas('demaisAnual'), [['anual', '2027-04', '2027-04-30', '120.00']])
      await osDois.trocar('demaisAnual', 'mensal')
      assert.deepEqual(await osDois.cobrancas('demaisAnual'), mensais(MESES.slice(0, 6), '20.00'))
    })

    it('quem deve a anuidade e passa a uma categoria isenta continua devendo: vale o que ela cobra, não a categoria de hoje', async () => {
      const m = await montar({ demais: [0, 0] })
      await m.liberarEm('2027-04-05')
      const anuidade = [['anual', '2027-04', '2027-04-30', '480.00']]
      await m.db.query("update public.vinculos_igreja set pastor_presidente = false, funcao = 'Pastor auxiliar' where pessoa_id = $1", [m.pessoa.presidenteAnual])
      await m.hojeE('2027-08-15')
      assert.equal(await m.rodar('2027-08-15'), 0)
      await assert.rejects(m.trocar('presidenteAnual', 'mensal'), /a anuidade já venceu e continua devida/i)
      assert.deepEqual(await m.cobrancas('presidenteAnual'), anuidade)
      assert.equal(await m.emDiaEVota('presidenteAnual'), false)
      // por vencer, a troca isenta, como na categoria de sempre
      await m.hojeE('2027-04-30')
      await m.trocar('presidenteAnual', 'mensal')
      assert.deepEqual(await m.cobrancas('presidenteAnual'), [])

      // a categoria nova que se paga: a troca refaz a dívida pela mensalidade dela, como sempre
      const paga = await montar({ demais: [20, 240] })
      await paga.liberarEm('2027-04-05')
      await paga.db.query("update public.vinculos_igreja set pastor_presidente = false, funcao = 'Pastor auxiliar' where pessoa_id = $1", [paga.pessoa.presidenteAnual])
      await paga.hojeE('2027-08-15')
      await paga.trocar('presidenteAnual', 'mensal')
      assert.deepEqual(await paga.cobrancas('presidenteAnual'), mensais(MESES, '20.00'))
    })

    it('a anuidade que deixa de ser zero alcança quem trocou por ela depois de pagar algum mês, sem cobrar o mês pago', async () => {
      const m = await montar({ demais: [20, 0] })
      await m.associar('adiantado')
      await m.liberarEm('2027-04-05')
      await m.hojeE('2027-04-12')
      await m.pagar('demais', '2027-04')
      await m.pagar('adiantado', '2027-04')
      await m.pagar('adiantado', '2027-11')
      await m.cancelar('adiantado', '2027-12')
      await m.trocar('demais', 'anual')
      await m.trocar('adiantado', 'anual')
      await m.lancar('nao_presidente', 'anual', 240, '2027-10-01')
      assert.equal(await m.rodar('2027-09-12'), 3)
      const anuidade = ['anual', '2027-10', '2027-10-10', '120.00']
      assert.deepEqual(await m.cobrancas('demaisAnual'), [anuidade])
      assert.deepEqual((await m.cobrancas('demais')).filter((c) => c[0] === 'anual'), [anuidade])
      // novembro, pago, e dezembro, cancelado pela tesouraria, ficam fora: 4/12 de R$ 240,00
      assert.deepEqual((await m.cobrancas('adiantado')).filter((c) => c[0] === 'anual'), [['anual', '2027-10', '2027-10-10', '80.00']])
      assert.equal(await m.rodar('2027-09-13'), 0)
    })

    it('lançada depois do vencimento, ela cobra dele o mesmo que de quem já estava no anual: nada nasce vencido', async () => {
      const m = await montar({ demais: [20, 0] })
      await m.liberarEm('2027-04-05')
      await m.hojeE('2027-04-05')
      await m.trocar('demais', 'anual')
      await m.lancar('nao_presidente', 'anual', 240, '2027-10-01')
      assert.equal(await m.rodar('2027-11-20'), 2)
      const anuidade = [['anual', '2027-12', '2027-12-10', '80.00']]
      assert.deepEqual(await m.cobrancas('demaisAnual'), anuidade)
      assert.deepEqual(await m.cobrancas('demais'), anuidade)
    })

    // o mesmo trecho da geração (só o anual de pé impede o anual): o PROJETO.md diz que ele volta, e o mês pago impedia
    it('a jubilação desfeita devolve o anual também a quem tinha pago um mês antes da troca', async () => {
      const m = await montar({ demais: [20, 240], soMensais: true })
      await m.liberarEm('2027-04-05')
      await m.hojeE('2027-04-12')
      await m.pagar('demais', '2027-04')
      await m.trocar('demais', 'anual')
      const antes = await m.cobrancas('demais')
      assert.deepEqual(antes, [...mensais(['2027-04'], '20.00'), ['anual', '2027-05', '2027-05-10', '220.00']])
      await m.db.query('update public.associados set jubilado = true where pessoa_id = $1', [m.pessoa.demais])
      await m.db.query("update public.cobrancas set situacao = 'cancelada', cancelada_como = 'jubilado' where pessoa_id = $1 and situacao = 'aberta'", [m.pessoa.demais])
      assert.equal(await m.rodar('2027-07-20'), 0)
      await m.db.query('update public.associados set jubilado = false where pessoa_id = $1', [m.pessoa.demais])
      assert.equal(await m.rodar('2027-07-21'), 1)
      assert.deepEqual(await m.cobrancas('demais'), antes)
    })

    it('do mensal para a anuidade que só passa a valer em outubro: ela nasce de outubro em diante, e vence nele', async () => {
      const m = await montar({ demais: [20, 0] })
      await m.lancar('nao_presidente', 'anual', 240, '2027-10-01')
      await m.liberarEm('2027-04-05')
      await m.hojeE('2027-04-05')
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

    it('o R$ 0,00 lançado por engano tem volta: arquivado, as canceladas por ele voltam, também as vencidas', async () => {
      const m = await montar({ demais: [20, 240] })
      await m.associar('outro')
      await m.liberarEm('2027-04-05')
      const todas = await m.cobrancas('demais')
      await m.pagar('outro', '2027-06')
      await m.cancelar('outro', '2027-07')
      await m.lancar('nao_presidente', 'mensal', 0, '2027-06-01')
      await m.lancar('nao_presidente', 'anual', 0, '2027-06-01')
      // 10 do demais, 8 do outro (junho pago e julho cancelado pela tesouraria não mudam) e a anuidade, que cai
      assert.equal((await m.reajustar('2027-06-01', '2027-06-01')).cobrancas, 19)
      assert.deepEqual(await m.cobrancas('demais'), todas.slice(0, 2))
      assert.equal(await m.rodar('2027-06-20'), 0)

      // a tesouraria percebe em agosto e arquiva o valor: junho, julho e agosto já venceram
      await m.arquivarOZero('mensal')
      assert.equal(await m.rodar('2027-08-15'), 18)
      assert.deepEqual(await m.cobrancas('demais'), todas)
      assert.deepEqual(await m.cobrancas('outro'), todas.filter((c) => c[1] !== '2027-07'))
      assert.equal(await m.rodar('2027-08-16'), 0)
      // a anuidade não tinha sido cancelada, só caiu: volta pelo reajuste, como todo valor corrigido
      assert.deepEqual(await m.cobrancas('demaisAnual'), [['anual', '2027-04', '2027-04-30', '40.00']])
      await m.arquivarOZero('anual')
      assert.equal((await m.reajustar('2027-04-01', '2027-06-01')).cobrancas, 1)
      assert.deepEqual(await m.cobrancas('demaisAnual'), [['anual', '2027-04', '2027-04-30', '240.00']])
    })

    it('também com a anuidade inteira, e com outro valor lançado no lugar do engano', async () => {
      // a do presidente é de R$ 0,00 na mesma data, e de verdade: não segura a volta da outra categoria
      const m = await montar({ demais: [20, 240], presidente: [40, 0] })
      await m.liberarEm('2027-04-05')
      await m.hojeE('2027-04-12')
      // quem pagou abril por mês e passou ao anual
      await m.pagar('demais', '2027-04')
      await m.trocar('demais', 'anual')
      const doAno = ['anual', '2027-05', '2027-05-10', '220.00']
      assert.deepEqual((await m.cobrancas('demais')).slice(1), [doAno])
      const corrigir = async (valor: number) => {
        await m.db.query("update public.valores_contribuicao set arquivado_em = now() where arquivado_em is null and categoria = 'nao_presidente' and tipo = 'anual'")
        await m.lancar('nao_presidente', 'anual', valor, '2027-04-01')
      }
      await corrigir(0)
      assert.equal((await m.reajustar('2027-04-01', '2027-04-01')).cobrancas, 2)
      assert.equal((await m.cobrancas('demais')).length, 1)
      await corrigir(360)
      assert.equal(await m.rodar('2027-08-15'), 2)
      // o anual inteiro, com a AGO já passada, vence com a primeira mensalidade por vencer (como na volta de sempre)
      assert.deepEqual(await m.cobrancas('demaisAnual'), [['anual', '2027-04', '2027-09-10', '360.00']])
      assert.deepEqual((await m.cobrancas('demais')).slice(1), [['anual', '2027-05', '2027-05-10', '330.00']])
      assert.equal(await m.rodar('2027-08-16'), 0)
    })

    it('a isenção que valeu de verdade não vira dívida: o valor que volta em janeiro, lançado no dia 20, não cobra janeiro', async () => {
      const m = await montar({ demais: [20, 240], soMensais: true })
      await m.liberarEm('2027-04-05')
      // um reajuste de sempre antes: só o que levou a R$ 0,00 conta
      await m.lancar('nao_presidente', 'mensal', 22, '2027-06-01')
      await m.reajustar('2027-06-01', '2027-06-01')
      await m.lancar('nao_presidente', 'mensal', 0, '2027-10-01')
      await m.reajustar('2027-10-01', '2027-10-01')
      await m.lancar('nao_presidente', 'mensal', 25, '2028-01-01')
      assert.equal(await m.rodar('2028-01-20'), 2)
      assert.deepEqual((await m.cobrancas('demais')).slice(6), mensais(MESES.slice(10), '25.00'))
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

    it('a anuidade de uma categoria já vale e a da outra só em outubro: cada uma com o seu vencimento, o mesmo que nasce', async () => {
      const m = await montar({ demais: [20, 0], presidente: [40, 480] })
      await m.lancar('nao_presidente', 'anual', 240, '2027-10-01')
      const s = await m.previa('2027-04-26')
      assert.deepEqual(s.nasce.anual.map((a) => [a.categoria, Number(a.valor), a.vencimento]), [
        ['presidente_igreja', 440, '2027-05-10'],
        ['nao_presidente', 120, '2027-10-10'],
      ])
      assert.equal(s.nasce.vencimento_anual, '2027-05-10')
      await m.liberarEm('2027-04-26')
      assert.deepEqual(await m.cobrancas('presidenteAnual'), [['anual', '2027-05', '2027-05-10', '440.00']])
      assert.deepEqual(await m.cobrancas('demaisAnual'), [['anual', '2027-10', '2027-10-10', '120.00']])
    })
  })

  describe('quem deixa de pagar no meio do ano (22/12/2026): os meses seguintes saem sozinhos, como isentos', () => {
    /** Liberada em 05/04; quem preside paga R$ 40,00 e os demais são isentos. Os anuais não entram. */
    const comeca = async (demais: Valores = [0, 0]) => {
      const m = await montar({ demais, soMensais: true })
      await m.liberarEm('2027-04-05')
      const preside = (nome: string, sim: boolean) =>
        m.db.query('update public.vinculos_igreja set pastor_presidente = $2, funcao = $3 where pessoa_id = $1', [m.pessoa[nome], sim, sim ? null : 'Pastor auxiliar'])
      /** A rotina das isenções e, em seguida, a que gera, como na madrugada. Devolve [quantas saíram, quantas nasceram]. */
      const madrugada = async (dia: string) => {
        const n = (await m.db.query<{ n: number }>('select interno.isentar_meses_seguintes($1::timestamptz) as n', [`${dia} 05:50:00+00`])).rows[0].n
        return [n, await m.rodar(dia)]
      }
      const canceladas = async (nome: string) =>
        (
          await m.db.query<{ l: string[] }>(
            `select array[to_char(competencia, 'YYYY-MM'), cancelada_como, valor::text, observacao] as l from public.cobrancas
              where pessoa_id = $1 and situacao = 'cancelada' and arquivado_em is null order by competencia, criado_em`,
            [m.pessoa[nome]],
          )
        ).rows.map((r) => r.l)
      const informar = (nome: string, mes: string) =>
        m.db.query(
          `insert into public.informes_pagamento (cobranca_id, pessoa_id, data_pagamento, valor, forma)
           select id, pessoa_id, '2027-08-01', valor, 'PIX' from public.cobrancas where pessoa_id = $1 and to_char(competencia, 'YYYY-MM') = $2`,
          [m.pessoa[nome], mes],
        )
      return { ...m, preside, madrugada, canceladas, informar }
    }
    const TODAS = mensais(MESES, '40.00')
    const isentas = (meses: string[], valor = '40.00') => meses.map((mes) => [mes, 'isenta', valor, 'Isenta: a mensalidade passou a R$ 0,00.'])

    it('as vencidas e a do mês continuam; as dos meses seguintes são canceladas, com o valor que tinham', async () => {
      const m = await comeca()
      assert.deepEqual(await m.madrugada('2027-08-04'), [0, 0])
      await m.preside('presidente', false)
      assert.deepEqual(await m.madrugada('2027-08-05'), [7, 0])
      assert.deepEqual(await m.cobrancas('presidente'), TODAS.slice(0, 5))
      assert.deepEqual(await m.canceladas('presidente'), isentas(MESES.slice(5)))
      assert.equal(await m.emDiaEVota('presidente'), false)
      // de novo no mesmo dia, no mês seguinte e no fim do ano: nada mais muda
      assert.deepEqual(await m.madrugada('2027-08-05'), [0, 0])
      assert.deepEqual(await m.madrugada('2027-09-01'), [0, 0])
      assert.deepEqual(await m.cobrancas('presidente'), TODAS.slice(0, 5))
      for (const mes of MESES.slice(0, 5)) await m.pagar('presidente', mes)
      assert.equal(await m.emDiaEVota('presidente'), true)
    })

    it('a mudança do último dia do mês conta nele: na madrugada do dia 1º, o mês que começa já é isento', async () => {
      const m = await comeca()
      await m.preside('presidente', false)
      assert.deepEqual(await m.madrugada('2027-09-01'), [7, 0])
      assert.deepEqual(await m.cobrancas('presidente'), TODAS.slice(0, 5))
    })

    it('a paga adiantada não muda; estornada depois, volta a aberto e sai na madrugada seguinte', async () => {
      const m = await comeca()
      await m.pagar('presidente', '2027-10')
      await m.preside('presidente', false)
      assert.deepEqual(await m.madrugada('2027-08-05'), [6, 0])
      const paga = async () => (await m.db.query("select situacao, valor_pago::text, forma_pagamento, cancelada_como from public.cobrancas where pessoa_id = $1 and competencia = '2027-10-01'", [m.pessoa.presidente])).rows
      assert.deepEqual(await paga(), [{ situacao: 'paga', valor_pago: '40.00', forma_pagamento: 'PIX', cancelada_como: null }])
      await m.db.query(
        `update public.cobrancas set situacao = 'aberta', pago_em = null, valor_pago = null, forma_pagamento = null
          where pessoa_id = $1 and competencia = '2027-10-01'`,
        [m.pessoa.presidente],
      )
      assert.deepEqual(await m.madrugada('2027-08-20'), [1, 0])
      assert.deepEqual(await m.canceladas('presidente'), isentas(MESES.slice(5)))
    })

    it('a que tem comprovante esperando a tesouraria fica como está; recusado, sai; confirmado, fica paga', async () => {
      const m = await comeca()
      await m.informar('presidente', '2027-10')
      await m.informar('presidente', '2027-11')
      await m.preside('presidente', false)
      assert.deepEqual(await m.madrugada('2027-08-05'), [5, 0])
      assert.deepEqual(await m.cobrancas('presidente'), [...TODAS.slice(0, 5), TODAS[6], TODAS[7]])
      const pendentes = await m.db.query<{ n: number }>("select count(*)::int as n from public.informes_pagamento where situacao = 'pendente'")
      assert.equal(pendentes.rows[0].n, 2)
      await m.db.query("update public.informes_pagamento set situacao = 'recusado', motivo_recusa = 'Outro valor' where cobranca_id = (select id from public.cobrancas where pessoa_id = $1 and competencia = '2027-10-01')", [m.pessoa.presidente])
      await m.db.query("update public.informes_pagamento set situacao = 'confirmado' where situacao = 'pendente'")
      await m.pagar('presidente', '2027-11')
      assert.deepEqual(await m.madrugada('2027-08-06'), [1, 0])
      assert.deepEqual(await m.cobrancas('presidente'), [...TODAS.slice(0, 5), TODAS[7]])
    })

    it('volta a pagar: os meses que ainda não venceram nascem de novo; os isentos que passaram não viram dívida', async () => {
      const m = await comeca()
      await m.preside('presidente', false)
      await m.madrugada('2027-08-05')
      await m.preside('presidente', true)
      // setembro e outubro passaram isentos; novembro vence dia 10
      assert.deepEqual(await m.madrugada('2027-11-05'), [0, 5])
      assert.deepEqual(await m.cobrancas('presidente'), [...TODAS.slice(0, 5), ...TODAS.slice(7)])
      assert.deepEqual(await m.madrugada('2027-11-06'), [0, 0])
    })

    it('a assembleia aprova R$ 0,00 desde outubro: só saem os meses em que ele vale; quem paga por ano não muda', async () => {
      const m = await montar({ demais: [20, 240] })
      await m.liberarEm('2027-04-05')
      await m.lancar('nao_presidente', 'mensal', 0, '2027-10-01')
      const isentar = async (dia: string) => (await m.db.query<{ n: number }>('select interno.isentar_meses_seguintes($1::timestamptz) as n', [`${dia} 05:50:00+00`])).rows[0].n
      assert.equal(await isentar('2027-08-05'), 6)
      assert.deepEqual(await m.cobrancas('demais'), mensais(MESES.slice(0, 6), '20.00'))
      assert.deepEqual(await m.cobrancas('demaisAnual'), [['anual', '2027-04', '2027-04-30', '240.00']])
      assert.deepEqual(await m.cobrancas('presidente'), TODAS)
      assert.equal(await m.rodar('2027-08-05'), 0)
    })

    it('o R$ 0,00 sem a assembleia não isenta ninguém', async () => {
      const m = await comeca([20, 240])
      await m.db.query("insert into public.valores_contribuicao (categoria, tipo, valor, vigente_desde) values ('nao_presidente', 'mensal', 0, '2027-10-01')")
      assert.deepEqual(await m.madrugada('2027-08-05'), [0, 0])
    })

    it('o R$ 0,00 foi engano e é arquivado: as que ele cancelou voltam, também as vencidas, sem repetir', async () => {
      const m = await comeca([20, 240])
      const antes = await m.cobrancas('demais')
      await m.lancar('nao_presidente', 'mensal', 0, '2027-08-01')
      assert.deepEqual(await m.madrugada('2027-08-05'), [7, 0])
      await m.arquivarOZero('mensal')
      assert.deepEqual(await m.madrugada('2027-10-15'), [0, 7])
      assert.deepEqual(await m.cobrancas('demais'), antes)
      assert.deepEqual(await m.madrugada('2027-10-16'), [0, 0])
      // lançado de novo (só a ata corrigida), a isenção vale
      const outro = await comeca([20, 240])
      await outro.lancar('nao_presidente', 'mensal', 0, '2027-08-01')
      await outro.madrugada('2027-08-05')
      await outro.arquivarOZero('mensal')
      await outro.lancar('nao_presidente', 'mensal', 0, '2027-08-01')
      assert.deepEqual(await outro.madrugada('2027-10-15'), [0, 0])
      assert.equal((await outro.cobrancas('demais')).length, 5)
    })

    it('antes da liberação e no desligado, nada muda; a taxa de inscrição também não', async () => {
      const m = await comeca()
      await m.preside('presidente', false)
      const abertas = () => m.db.query('select id, situacao from public.cobrancas order by id')
      const antes = (await abertas()).rows
      await m.db.query("update public.associados set situacao = 'desligado' where pessoa_id = $1", [m.pessoa.presidente])
      assert.deepEqual(await m.madrugada('2027-08-05'), [0, 0])
      await m.db.query("update public.associados set situacao = 'ativo' where pessoa_id = $1", [m.pessoa.presidente])
      await m.db.exec("update public.config_financeiro set cobranca_automatica_desde = '2027-08-06' where id")
      assert.deepEqual(await m.madrugada('2027-08-05'), [0, 0])
      assert.deepEqual((await abertas()).rows, antes)
      await m.db.query(
        `insert into public.cobrancas (pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor)
         values ($1, 2027, 'inscricao', '2027-10-01', '2027-10-30', 'presidente_igreja', 50)`,
        [m.pessoa.presidente],
      )
      assert.deepEqual(await m.madrugada('2027-08-06'), [7, 0])
      assert.deepEqual((await m.cobrancas('presidente')).at(-1), ['inscricao', '2027-10', '2027-10-30', '50.00'])
    })

    it('é só do sistema: ninguém chama pela API', async () => {
      const m = await comeca()
      for (const quem of [m.tesouraria, null]) {
        await assert.rejects(como(m.db, quem, () => m.db.query('select interno.isentar_meses_seguintes()')), erroComCodigo('42501'))
      }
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
