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
  /** `em`: o dia em que a tesouraria lançou; sem ele, agora (o reajuste compara com a hora em que a cobrança nasceu). */
  const lancar = (categoria: Categoria, tipo: 'mensal' | 'anual', valor: number, desde: string, em: string | null = null) =>
    db.query(
      `insert into public.valores_contribuicao (categoria, tipo, valor, vigente_desde, aprovado_em_assembleia, ata, criado_em)
       values ($1, $2, $3, $4, '2027-03-20', 'Ata 01/2027 (de mentira)', coalesce($5::date + time '15:00', now()))`,
      [categoria, tipo, valor, desde, em],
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
    // o dia do vínculo conta (desde quando a pessoa não paga): fixo, para o teste não depender do dia em que roda
    await db.query("insert into public.vinculos_igreja (pessoa_id, igreja_id, funcao, pastor_presidente, criado_em, atualizado_em) values ($1, $2, $3, $4, '2026-11-01 13:00+00', '2026-11-01 13:00+00')", [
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
  /** Os valores dos demais em vigor, os que valem do dia `desde` em diante: arquivados no dia dito (sem ele, agora). */
  const arquivar = (tipo: 'mensal' | 'anual', desde: string, dia: string | null = null) =>
    db.query(
      `update public.valores_contribuicao set arquivado_em = coalesce($3::date + time '15:00', now())
        where arquivado_em is null and categoria = 'nao_presidente' and tipo = $1::public.tipo_valor and vigente_desde >= $2`,
      [tipo, desde, dia],
    )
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
  return { db, pessoa, tesouraria, lancar, associar, liberarEm, rodar, hojeE, pagar, cancelar, arquivarOZero, arquivar, trocar, reajustar, previa, cobrancas, total, emAbertoDeZero, emDiaEVota }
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
      await m.db.query("update public.valores_contribuicao set criado_em = '2027-03-21 15:00+00' where arquivado_em is null")
      await m.liberarEm('2027-04-05')
      /** Passa a presidir, ou deixa: no dia dito, às 15h (o carimbo do banco seria o de hoje, de verdade). */
      const preside = async (nome: string, sim: boolean, dia: string) => {
        await m.db.exec('alter table public.vinculos_igreja disable trigger tocar_atualizado_em')
        await m.db.query("update public.vinculos_igreja set pastor_presidente = $2, funcao = $3, atualizado_em = $4::date + time '15:00' where pessoa_id = $1", [
          m.pessoa[nome], sim, sim ? null : 'Pastor auxiliar', dia,
        ])
        await m.db.exec('alter table public.vinculos_igreja enable trigger tocar_atualizado_em')
      }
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
      const recusar = (nome: string) =>
        m.db.query("update public.informes_pagamento set situacao = 'recusado', motivo_recusa = 'Outro valor' where pessoa_id = $1 and situacao = 'pendente'", [m.pessoa[nome]])
      const estornar = (nome: string, mes: string) =>
        m.db.query(
          `update public.cobrancas set situacao = 'aberta', pago_em = null, valor_pago = null, forma_pagamento = null
            where pessoa_id = $1 and situacao = 'paga' and to_char(competencia, 'YYYY-MM') = $2`,
          [m.pessoa[nome], mes],
        )
      return { ...m, preside, madrugada, canceladas, informar, recusar, estornar }
    }
    const TODAS = mensais(MESES, '40.00')
    const isentas = (meses: string[], valor = '40.00') =>
      meses.map((mes) => [mes, 'isenta', valor, 'Isenta: para "Os demais ministros", a mensalidade é de R$ 0,00 desde 01/04/2027.'])

    it('as vencidas e a do mês continuam; as dos meses seguintes são canceladas, com o valor que tinham', async () => {
      const m = await comeca()
      assert.deepEqual(await m.madrugada('2027-08-04'), [0, 0])
      await m.preside('presidente', false, '2027-08-04')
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
      await m.preside('presidente', false, '2027-08-31')
      assert.deepEqual(await m.madrugada('2027-09-01'), [7, 0])
      assert.deepEqual(await m.cobrancas('presidente'), TODAS.slice(0, 5))
    })

    it('a paga adiantada não muda; estornada depois, volta a aberto e sai na madrugada seguinte', async () => {
      const m = await comeca()
      await m.pagar('presidente', '2027-10')
      await m.preside('presidente', false, '2027-08-04')
      assert.deepEqual(await m.madrugada('2027-08-05'), [6, 0])
      const paga = async () => (await m.db.query("select situacao, valor_pago::text, forma_pagamento, cancelada_como from public.cobrancas where pessoa_id = $1 and competencia = '2027-10-01'", [m.pessoa.presidente])).rows
      assert.deepEqual(await paga(), [{ situacao: 'paga', valor_pago: '40.00', forma_pagamento: 'PIX', cancelada_como: null }])
      await m.estornar('presidente', '2027-10')
      assert.deepEqual(await m.madrugada('2027-08-20'), [1, 0])
      assert.deepEqual(await m.canceladas('presidente'), isentas(MESES.slice(5)))
    })

    it('a que tem comprovante esperando a tesouraria fica como está; recusado, sai; confirmado, fica paga', async () => {
      const m = await comeca()
      await m.informar('presidente', '2027-10')
      await m.informar('presidente', '2027-11')
      await m.preside('presidente', false, '2027-08-04')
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
      await m.preside('presidente', false, '2027-08-04')
      await m.madrugada('2027-08-05')
      await m.preside('presidente', true, '2027-11-04')
      // setembro e outubro passaram isentos; novembro vence dia 10
      assert.deepEqual(await m.madrugada('2027-11-05'), [0, 5])
      assert.deepEqual(await m.cobrancas('presidente'), [...TODAS.slice(0, 5), ...TODAS.slice(7)])
      assert.deepEqual(await m.madrugada('2027-11-06'), [0, 0])
    })

    it('a assembleia aprova R$ 0,00 desde outubro: só saem os meses em que ele vale; quem paga por ano não muda', async () => {
      const m = await montar({ demais: [20, 240] })
      await m.liberarEm('2027-04-05')
      await m.lancar('nao_presidente', 'mensal', 0, '2027-10-01', '2027-08-04')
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
      await m.lancar('nao_presidente', 'mensal', 0, '2027-08-01', '2027-08-04')
      assert.deepEqual(await m.madrugada('2027-08-05'), [7, 0])
      await m.arquivarOZero('mensal')
      // setembro e outubro, já vencidos, voltam; os outros nascem na geração
      assert.deepEqual(await m.madrugada('2027-10-15'), [0, 5])
      assert.deepEqual(await m.cobrancas('demais'), antes)
      assert.deepEqual(await m.madrugada('2027-10-16'), [0, 0])
      // lançado de novo (só a ata corrigida), a isenção vale
      const outro = await comeca([20, 240])
      await outro.lancar('nao_presidente', 'mensal', 0, '2027-08-01', '2027-08-04')
      await outro.madrugada('2027-08-05')
      await outro.arquivarOZero('mensal')
      await outro.lancar('nao_presidente', 'mensal', 0, '2027-08-01', '2027-08-04')
      assert.deepEqual(await outro.madrugada('2027-10-15'), [0, 0])
      assert.equal((await outro.cobrancas('demais')).length, 5)
    })

    it('antes da liberação e no desligado, nada muda; a taxa de inscrição também não', async () => {
      const m = await comeca()
      await m.preside('presidente', false, '2027-08-04')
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

    it('o mês que volta a aberto no próprio mês ainda sai: o comprovante recusado e o estorno (portão, 22/12/2026)', async () => {
      const m = await comeca()
      await m.informar('presidente', '2027-10')
      await m.pagar('presidente', '2027-11')
      await m.preside('presidente', false, '2027-08-04')
      assert.deepEqual(await m.madrugada('2027-08-05'), [5, 0])
      await m.recusar('presidente')
      assert.deepEqual(await m.madrugada('2027-10-05'), [1, 0])
      // no dia do vencimento, ainda não venceu; no dia seguinte, venceu, e a vencida não muda
      await m.estornar('presidente', '2027-11')
      assert.deepEqual(await m.madrugada('2027-11-10'), [1, 0])
      assert.deepEqual(await m.cobrancas('presidente'), TODAS.slice(0, 5))

      const tarde = await comeca()
      await tarde.pagar('presidente', '2027-11')
      await tarde.preside('presidente', false, '2027-08-04')
      await tarde.madrugada('2027-08-05')
      await tarde.estornar('presidente', '2027-11')
      assert.deepEqual(await tarde.madrugada('2027-11-11'), [0, 0])
      assert.deepEqual(await tarde.cobrancas('presidente'), [...TODAS.slice(0, 5), TODAS[7]])
    })

    it('a noite em que a rotina não rodou: vale o dia em que a pessoa deixou de pagar, e não o da rotina', async () => {
      const m = await comeca()
      await m.preside('presidente', false, '2027-08-31')
      assert.deepEqual(await m.madrugada('2027-09-02'), [7, 0])
      assert.deepEqual(await m.cobrancas('presidente'), TODAS.slice(0, 5))
      // parada na virada do mês, com a mudança já no mês novo: ele é o mês da mudança, e continua
      const n = await comeca()
      await n.madrugada('2027-08-30')
      await n.preside('presidente', false, '2027-09-02')
      assert.deepEqual(await n.madrugada('2027-09-04'), [6, 0])
      assert.deepEqual(await n.cobrancas('presidente'), TODAS.slice(0, 6))
      // mexer depois no cadastro não muda o dia anotado
      await n.informar('presidente', '2027-09')
      await n.preside('presidente', false, '2027-10-02')
      await n.db.query("update public.cobrancas set situacao = 'aberta', cancelada_como = null, isenta_por = null, observacao = null where pessoa_id = $1 and competencia = '2027-10-01'", [n.pessoa.presidente])
      assert.deepEqual(await n.madrugada('2027-10-03'), [1, 0])
    })

    it('corrigir a data do R$ 0,00 não traz como dívida o mês que continua isento', async () => {
      const m = await comeca()
      await m.preside('presidente', false, '2027-08-04')
      await m.madrugada('2027-08-05')
      await m.preside('presidente', true, '2027-11-04')
      await m.madrugada('2027-11-05')
      const antes = await m.cobrancas('presidente')
      await m.arquivarOZero('mensal')
      await m.lancar('nao_presidente', 'mensal', 0, '2027-04-02', '2027-11-19')
      assert.deepEqual(await m.madrugada('2027-11-20'), [0, 0])
      assert.deepEqual(await m.cobrancas('presidente'), antes)
      assert.deepEqual(await m.cobrancas('demais'), [])
      // a data nova deixa setembro de fora: só ele era devido
      await m.arquivarOZero('mensal')
      await m.lancar('nao_presidente', 'mensal', 20, '2027-04-03', '2027-11-20')
      await m.lancar('nao_presidente', 'mensal', 0, '2027-10-01', '2027-11-20')
      await m.madrugada('2027-11-21')
      assert.deepEqual(await m.cobrancas('presidente'), [...antes.slice(0, 5), ['mensal', '2027-09', '2027-09-10', '20.00'], ...antes.slice(5)])
    })

    it('também no R$ 0,00 aplicado pelo reajuste: corrigida a data, só volta o mês que era devido (#246)', async () => {
      const m = await comeca([20, 240])
      await m.lancar('nao_presidente', 'mensal', 0, '2027-08-01')
      await m.reajustar('2027-08-01', '2027-08-01')
      await m.preside('demais', true, '2027-11-04')
      await m.madrugada('2027-11-05')
      const antes = await m.cobrancas('demais')
      assert.deepEqual(antes, [...mensais(MESES.slice(0, 4), '20.00'), ...TODAS.slice(7)])
      await m.arquivarOZero('mensal')
      await m.lancar('nao_presidente', 'mensal', 0, '2027-07-31', '2027-11-19')
      assert.deepEqual(await m.madrugada('2027-11-20'), [0, 0])
      assert.deepEqual(await m.cobrancas('demais'), antes)
      // a data nova deixa agosto e setembro de fora: só eles eram devidos
      await m.arquivarOZero('mensal')
      await m.lancar('nao_presidente', 'mensal', 0, '2027-10-01', '2027-11-20')
      assert.deepEqual(await m.madrugada('2027-11-21'), [0, 2])
      assert.deepEqual((await m.cobrancas('demais')).map((c) => c[1]), [...MESES.slice(0, 6), ...MESES.slice(7)])
    })

    // A data do R$ 0,00 foi corrigida em novembro; o valor de janeiro só foi lançado em janeiro (issue #247)
    it('corrigida a data do R$ 0,00, o valor lançado depois do vencimento não cobra o mês que estava isento (#247)', async () => {
      const m = await comeca()
      await m.preside('presidente', false, '2027-08-04')
      await m.madrugada('2027-08-05')
      await m.arquivarOZero('mensal')
      await m.lancar('nao_presidente', 'mensal', 0, '2027-04-02', '2027-11-19')
      assert.deepEqual(await m.madrugada('2027-11-20'), [0, 0])
      await m.lancar('nao_presidente', 'mensal', 20, '2028-01-01', '2028-01-20')
      // o presidente e o demais, cada um com fevereiro e março
      assert.deepEqual(await m.madrugada('2028-01-21'), [0, 4])
      assert.deepEqual(await m.cobrancas('presidente'), [...TODAS.slice(0, 5), ...mensais(MESES.slice(10), '20.00')])
      assert.deepEqual(await m.madrugada('2028-01-22'), [0, 0])
      // arquivado também o R$ 0,00 da correção, ele era engano: os vencidos voltam
      await m.arquivarOZero('mensal')
      await m.lancar('nao_presidente', 'mensal', 20, '2027-04-03', '2028-01-22')
      await m.madrugada('2028-01-23')
      assert.deepEqual(await m.cobrancas('presidente'), [...TODAS.slice(0, 5), ...mensais(MESES.slice(5), '20.00')])
    })

    it('também no R$ 0,00 aplicado pelo reajuste, na mensalidade e na anuidade (#247)', async () => {
      const m = await montar({ demais: [20, 240] })
      await m.liberarEm('2027-04-05')
      const corrigir = async (valor: number, desde: string, em: string) => {
        await m.lancar('nao_presidente', 'mensal', valor, desde, em)
        await m.lancar('nao_presidente', 'anual', valor * 12, desde, em)
      }
      // o R$ 0,00 no lugar do valor do começo, no exercício inteiro
      await m.db.query("update public.valores_contribuicao set arquivado_em = now() where categoria = 'nao_presidente' and arquivado_em is null")
      await m.lancar('nao_presidente', 'mensal', 0, '2027-04-01')
      await m.lancar('nao_presidente', 'anual', 0, '2027-04-01')
      await m.reajustar('2027-04-01', '2027-04-01')
      assert.deepEqual([await m.cobrancas('demais'), await m.cobrancas('demaisAnual')], [[], []])
      await m.arquivarOZero('mensal')
      await m.arquivarOZero('anual')
      await corrigir(0, '2027-03-31', '2027-11-19')
      assert.equal(await m.rodar('2027-11-20'), 0)
      await corrigir(20, '2028-01-01', '2028-01-20')
      assert.equal(await m.rodar('2028-01-21'), 3)
      assert.deepEqual(await m.cobrancas('demais'), mensais(MESES.slice(10), '20.00'))
      assert.deepEqual(await m.cobrancas('demaisAnual'), [['anual', '2028-02', '2028-02-10', '40.00']])
      assert.equal(await m.rodar('2028-01-22'), 0)
    })

    it('o valor lançado na véspera do vencimento cobra o mês; no dia dele, ou só aprovado depois, não, como na geração (#247)', async () => {
      for (const [em, primeiro, aprovado] of [['2028-01-09', 9], ['2028-01-10', 10], ['2028-01-09', 10, '2028-01-10']] as const) {
        const m = await comeca()
        await m.preside('presidente', false, '2027-08-04')
        await m.madrugada('2027-08-05')
        await m.arquivarOZero('mensal')
        await m.lancar('nao_presidente', 'mensal', 0, '2027-04-02', '2027-11-19')
        await m.lancar('nao_presidente', 'mensal', 20, '2028-01-01', em)
        // a assembleia só foi informada depois, em Valores e planos
        if (aprovado) await m.db.query("update public.valores_contribuicao set assembleia_informada_em = $1::date + time '15:00' where vigente_desde = '2028-01-01'", [aprovado])
        // a noite do dia 10 não rodou
        await m.madrugada('2028-01-11')
        assert.deepEqual(await m.cobrancas('presidente'), [...TODAS.slice(0, 5), ...mensais(MESES.slice(primeiro), '20.00')], `${em} ${aprovado ?? ''}`)
      }
    })

    it('o R$ 0,00 de um exercício antigo não segura o que era devido: arquivado o engano, os vencidos voltam (#247)', async () => {
      const m = await comeca([20, 240])
      const antes = await m.cobrancas('demais')
      await m.lancar('nao_presidente', 'mensal', 0, '2026-04-01', '2026-03-21')
      await m.lancar('nao_presidente', 'mensal', 0, '2027-08-01', '2027-08-04')
      await m.madrugada('2027-08-05')
      assert.equal((await m.cobrancas('demais')).length, 5)
      // na correção, a tesouraria troca também o valor do começo do ano, só pela ata
      await m.db.query("update public.valores_contribuicao set arquivado_em = '2027-10-14 15:00+00' where arquivado_em is null and categoria = 'nao_presidente' and tipo = 'mensal' and vigente_desde >= '2027-04-01'")
      await m.lancar('nao_presidente', 'mensal', 20, '2027-04-01', '2027-10-14')
      assert.deepEqual(await m.madrugada('2027-10-15'), [0, 5])
      assert.deepEqual(await m.cobrancas('demais'), antes)
    })

    // O R$ 0,00 lançado por engano no lugar do valor certo, com um R$ 0,00 de antes ainda em vigor (portão da #247, 28/12/2026)
    describe('o engano com um R$ 0,00 mais antigo em vigor: os vencidos voltam (#172, #247)', () => {
      type Passo = (m: Awaited<ReturnType<typeof comeca>>) => Promise<unknown>
      const zeroDe2026: Passo = (m) => m.lancar('nao_presidente', 'mensal', 0, '2026-04-01', '2026-03-21')
      const casos: { nome: string; demais: Valores; antes: Passo; engano: Passo; correcao: Passo }[] = [
        {
          nome: 'o engano trocou o valor, arquivado no mesmo dia',
          demais: [20, 240],
          antes: zeroDe2026,
          engano: async (m) => {
            await m.arquivar('mensal', '2027-04-01', '2027-08-04')
            await m.lancar('nao_presidente', 'mensal', 0, '2027-04-01', '2027-08-04')
          },
          correcao: async (m) => {
            await m.arquivar('mensal', '2027-04-01', '2027-10-14')
            await m.lancar('nao_presidente', 'mensal', 20, '2027-04-01', '2027-10-14')
          },
        },
        {
          nome: 'o engano entrou por cima, e o valor só foi trocado na correção',
          demais: [20, 240],
          antes: zeroDe2026,
          engano: (m) => m.lancar('nao_presidente', 'mensal', 0, '2027-08-01', '2027-08-04'),
          correcao: async (m) => {
            await m.arquivar('mensal', '2027-04-01', '2027-10-14')
            await m.lancar('nao_presidente', 'mensal', 20, '2027-04-01', '2027-10-14')
          },
        },
        {
          nome: 'o R$ 0,00 de antes é do mesmo exercício, de abril a maio',
          demais: [0, 0],
          antes: (m) => m.lancar('nao_presidente', 'mensal', 20, '2027-06-01', '2027-03-21'),
          engano: async (m) => {
            await m.arquivar('mensal', '2027-06-01', '2027-08-04')
            await m.lancar('nao_presidente', 'mensal', 0, '2027-06-01', '2027-08-04')
          },
          correcao: async (m) => {
            await m.arquivar('mensal', '2027-06-01', '2027-10-14')
            await m.lancar('nao_presidente', 'mensal', 20, '2027-06-01', '2027-10-14')
          },
        },
        {
          nome: 'a correção relança tudo pela ata, também o R$ 0,00 de antes',
          demais: [20, 240],
          antes: zeroDe2026,
          engano: (m) => m.lancar('nao_presidente', 'mensal', 0, '2027-08-01', '2027-08-04'),
          correcao: async (m) => {
            await m.arquivar('mensal', '2026-04-01', '2027-10-14')
            await m.lancar('nao_presidente', 'mensal', 0, '2026-04-01', '2027-10-14')
            await m.lancar('nao_presidente', 'mensal', 20, '2027-04-01', '2027-10-14')
          },
        },
        {
          nome: 'o engano trocou o valor e a correção relança tudo',
          demais: [20, 240],
          antes: zeroDe2026,
          engano: async (m) => {
            await m.arquivar('mensal', '2027-04-01', '2027-08-04')
            await m.lancar('nao_presidente', 'mensal', 0, '2027-04-01', '2027-08-04')
          },
          correcao: async (m) => {
            await m.arquivar('mensal', '2026-04-01', '2027-10-14')
            await m.lancar('nao_presidente', 'mensal', 0, '2026-04-01', '2027-10-14')
            await m.lancar('nao_presidente', 'mensal', 20, '2027-04-01', '2027-10-14')
          },
        },
        {
          nome: 'o próprio engano teve a ata trocada antes do vencimento',
          demais: [20, 240],
          antes: zeroDe2026,
          engano: async (m) => {
            await m.arquivar('mensal', '2027-04-01', '2027-08-04')
            await m.lancar('nao_presidente', 'mensal', 0, '2027-04-01', '2027-08-04')
            await m.madrugada('2027-08-05')
            await m.arquivar('mensal', '2027-04-01', '2027-08-20')
            await m.lancar('nao_presidente', 'mensal', 0, '2027-04-01', '2027-08-20')
          },
          correcao: async (m) => {
            await m.arquivar('mensal', '2027-04-01', '2027-10-14')
            await m.lancar('nao_presidente', 'mensal', 20, '2027-04-01', '2027-10-14')
          },
        },
      ]
      for (const c of casos) {
        it(c.nome, async () => {
          const m = await comeca(c.demais)
          await c.antes(m)
          await m.rodar('2027-04-06')
          const antes = await m.cobrancas('demais')
          await c.engano(m)
          await m.madrugada('2027-08-21')
          assert.deepEqual(await m.cobrancas('demais'), antes.filter((l) => l[1] <= '2027-08'))
          await c.correcao(m)
          await m.madrugada('2027-10-15')
          assert.deepEqual(await m.cobrancas('demais'), antes)
          assert.deepEqual(await m.madrugada('2027-10-16'), [0, 0])
        })
      }

      it('também quando o engano entrou pelo reajuste, na mensalidade e na anuidade', async () => {
        const m = await montar({ demais: [20, 240] })
        await m.db.query("update public.valores_contribuicao set criado_em = '2026-12-01 15:00-03' where arquivado_em is null")
        for (const tipo of ['mensal', 'anual'] as const) await m.lancar('nao_presidente', tipo, 0, '2026-04-01', '2026-03-21')
        await m.liberarEm('2027-04-05')
        const antes = [await m.cobrancas('demais'), await m.cobrancas('demaisAnual')]
        for (const tipo of ['mensal', 'anual'] as const) {
          await m.arquivar(tipo, '2027-04-01')
          await m.lancar('nao_presidente', tipo, 0, '2027-04-01')
        }
        await m.reajustar('2027-04-01', '2027-04-01')
        assert.deepEqual([await m.cobrancas('demais'), await m.cobrancas('demaisAnual')], [[], []])
        for (const [tipo, valor] of [['mensal', 20], ['anual', 240]] as const) {
          await m.arquivar(tipo, '2027-04-01', '2027-10-14')
          await m.lancar('nao_presidente', tipo, valor, '2027-04-01', '2027-10-14')
        }
        assert.equal(await m.rodar('2027-10-15'), 13)
        // a anuidade volta inteira; a AGO já passou, e ela vence com a primeira mensalidade por vencer
        assert.deepEqual([await m.cobrancas('demais'), (await m.cobrancas('demaisAnual')).map((l) => [l[2], l[3]])], [antes[0], [['2027-11-10', '240.00']]])
      })
    })

    // Os dois casos em que não dá para saber se o mês era devido: o que já venceu fica isento (coordenação, 31/12/2026)
    describe('na dúvida, o mês que já venceu fica isento: o valor certo só cobra dali em diante', () => {
      it('o R$ 0,00 errado veio primeiro, com um R$ 0,00 do ano anterior em vigor', async () => {
        const m = await comeca([0, 0])
        await m.lancar('nao_presidente', 'mensal', 0, '2026-04-01', '2026-03-21')
        await m.preside('presidente', false, '2027-08-04')
        assert.deepEqual(await m.madrugada('2027-08-05'), [7, 0])
        await m.arquivar('mensal', '2027-04-01', '2027-10-14')
        await m.lancar('nao_presidente', 'mensal', 20, '2027-04-01', '2027-10-14')
        await m.madrugada('2027-10-15')
        // setembro e outubro, já vencidos, não viram dívida para ninguém
        assert.deepEqual(await m.cobrancas('presidente'), [...TODAS.slice(0, 5), ...mensais(MESES.slice(7), '20.00')])
        assert.deepEqual(await m.cobrancas('demais'), mensais(MESES.slice(7), '20.00'))
        assert.deepEqual(await m.madrugada('2027-10-16'), [0, 0])
      })

      it('o valor valia desde abril, e a correção o lança só desde junho, com o R$ 0,00 do ano anterior de novo', async () => {
        const m = await comeca([20, 240])
        await m.lancar('nao_presidente', 'mensal', 0, '2026-04-01', '2026-03-21')
        await m.arquivar('mensal', '2027-04-01', '2027-08-04')
        await m.lancar('nao_presidente', 'mensal', 0, '2027-04-01', '2027-08-04')
        await m.madrugada('2027-08-05')
        assert.deepEqual(await m.cobrancas('demais'), mensais(MESES.slice(0, 5), '20.00'))
        await m.arquivar('mensal', '2026-04-01', '2027-10-14')
        await m.lancar('nao_presidente', 'mensal', 0, '2026-04-01', '2027-10-14')
        await m.lancar('nao_presidente', 'mensal', 20, '2027-06-01', '2027-10-14')
        await m.madrugada('2027-10-15')
        assert.deepEqual(await m.cobrancas('demais'), mensais([...MESES.slice(0, 5), ...MESES.slice(7)], '20.00'))
      })
    })

    // O outro lado: houve um valor maior que zero lançado em tempo, mas quem valia de verdade no vencimento era o R$ 0,00
    describe('o R$ 0,00 de verdade no vencimento, com um valor maior que zero antes dele: o lançado depois não cobra (#247)', () => {
      /** De 40,00 (quem preside) ao R$ 0,00 dos demais em agosto; em janeiro sobram só fevereiro e março, a R$ 20,00. */
      const soFevereiroEMarco = async (m: Awaited<ReturnType<typeof comeca>>) => {
        await m.madrugada('2028-01-21')
        assert.deepEqual(await m.cobrancas('presidente'), [...TODAS.slice(0, 5), ...mensais(MESES.slice(10), '20.00')])
      }

      it('a assembleia trocou o valor pelo R$ 0,00, e a data dele foi corrigida depois do valor novo', async () => {
        const m = await comeca([20, 240])
        await m.arquivar('mensal', '2027-04-01', '2027-08-03')
        await m.lancar('nao_presidente', 'mensal', 0, '2027-04-01', '2027-08-03')
        await m.preside('presidente', false, '2027-08-04')
        await m.madrugada('2027-08-05')
        // o valor novo vale para trás, desde abril, por cima do R$ 0,00 ainda em vigor
        await m.lancar('nao_presidente', 'mensal', 20, '2027-04-03', '2028-01-15')
        await m.db.query("update public.valores_contribuicao set arquivado_em = '2028-01-20 15:00+00' where arquivado_em is null and categoria = 'nao_presidente' and tipo = 'mensal' and valor = 0")
        await m.lancar('nao_presidente', 'mensal', 0, '2027-03-31', '2028-01-20')
        await soFevereiroEMarco(m)
      })

      it('na correção, o R$ 0,00 passou a cobrir também os meses do valor que estava em vigor', async () => {
        const m = await comeca([20, 240])
        await m.lancar('nao_presidente', 'mensal', 0, '2027-08-01', '2027-08-03')
        await m.preside('presidente', false, '2027-08-04')
        await m.madrugada('2027-08-05')
        await m.arquivar('mensal', '2027-04-01', '2027-11-19')
        await m.lancar('nao_presidente', 'mensal', 0, '2027-03-31', '2027-11-19')
        await m.lancar('nao_presidente', 'mensal', 20, '2027-09-01', '2028-01-20')
        await soFevereiroEMarco(m)
      })

      it('o valor novo, de janeiro em diante, foi lançado no dia da correção, depois do vencimento', async () => {
        const m = await comeca([20, 240])
        await m.arquivar('mensal', '2027-04-01', '2027-08-03')
        await m.lancar('nao_presidente', 'mensal', 0, '2027-04-01', '2027-08-03')
        await m.preside('presidente', false, '2027-08-04')
        await m.madrugada('2027-08-05')
        await m.arquivar('mensal', '2027-04-01', '2028-01-20')
        await m.lancar('nao_presidente', 'mensal', 0, '2027-03-31', '2028-01-20')
        await m.lancar('nao_presidente', 'mensal', 20, '2028-01-01', '2028-01-20')
        await soFevereiroEMarco(m)
      })

      it('o valor maior que zero foi lançado e retirado antes do vencimento, e o R$ 0,00 mais antigo segue em vigor', async () => {
        const m = await comeca()
        await m.lancar('nao_presidente', 'mensal', 0, '2026-04-01', '2026-03-21')
        await m.preside('presidente', false, '2027-08-04')
        await m.madrugada('2027-08-05')
        await m.lancar('nao_presidente', 'mensal', 20, '2027-09-01', '2027-08-20')
        await m.arquivar('mensal', '2027-09-01', '2027-08-25')
        await m.arquivar('mensal', '2027-04-01', '2027-11-19')
        await m.lancar('nao_presidente', 'mensal', 20, '2027-09-01', '2028-01-20')
        await soFevereiroEMarco(m)
      })
    })

    it('o R$ 0,00 era engano e a pessoa já voltou a presidir: os meses vencidos voltam pelo valor da categoria que os isentou', async () => {
      const m = await comeca()
      await m.preside('presidente', false, '2027-08-04')
      await m.madrugada('2027-08-05')
      await m.preside('presidente', true, '2027-11-04')
      await m.madrugada('2027-11-05')
      await m.arquivarOZero('mensal')
      await m.lancar('nao_presidente', 'mensal', 20, '2027-04-02', '2027-11-19')
      await m.madrugada('2027-11-20')
      assert.deepEqual(await m.cobrancas('presidente'), [...TODAS.slice(0, 5), ...mensais(MESES.slice(5, 7), '20.00'), ...TODAS.slice(7)])
      assert.deepEqual((await m.madrugada('2027-11-21')), [0, 0])
    })

    it('a falha de um não para os outros, avisa quem cuida, e a noite seguinte termina', async () => {
      const m = await comeca()
      await m.associar('outro', { preside: true })
      await m.rodar('2027-04-06')
      await m.preside('presidente', false, '2027-08-31')
      await m.preside('outro', false, '2027-08-31')
      await m.db.exec(`create function interno.quebra() returns trigger language plpgsql as $$ begin
          if new.cancelada_como = 'isenta' and new.pessoa_id = '${m.pessoa.presidente}' then raise exception 'quebra de mentira'; end if; return new; end $$;
        create trigger quebra before update on public.cobrancas for each row execute function interno.quebra()`)
      assert.deepEqual(await m.madrugada('2027-09-01'), [7, 0])
      const avisos = await m.db.query<{ titulo: string; texto: string }>("select titulo, texto from public.notificacoes where titulo = 'A rotina das isenções falhou'")
      assert.equal(avisos.rows.length, 1)
      assert.match(avisos.rows[0].texto, /teve um erro com 1 associado hoje/)
      assert.ok(!/quebra|Ministro/.test(avisos.rows[0].texto))
      await m.db.exec('drop trigger quebra on public.cobrancas')
      assert.deepEqual(await m.madrugada('2027-09-02'), [7, 0])
      assert.deepEqual(await m.cobrancas('presidente'), TODAS.slice(0, 5))
    })

    it('o erro ao anotar a isenção de uma pessoa também não para a noite, e avisa', async () => {
      const m = await comeca()
      await m.associar('outro', { preside: true })
      await m.rodar('2027-04-06')
      await m.preside('presidente', false, '2027-08-04')
      await m.preside('outro', false, '2027-08-04')
      await m.db.exec(`create function interno.quebra() returns trigger language plpgsql as $$ begin
          if new.pessoa_id = '${m.pessoa.presidente}' then raise exception 'quebra de mentira'; end if; return new; end $$;
        create trigger quebra before insert on interno.isencoes for each row execute function interno.quebra()`)
      const anotados = async () =>
        (await m.db.query<{ desde: string }>('select desde::text from interno.isencoes where pessoa_id = any ($1) order by desde', [[m.pessoa.presidente, m.pessoa.outro]])).rows.map((r) => r.desde)
      assert.deepEqual(await m.madrugada('2027-08-05'), [14, 0])
      assert.deepEqual(await anotados(), ['2027-08-04'])
      const avisos = await m.db.query<{ texto: string }>("select texto from public.notificacoes where titulo = 'A rotina das isenções falhou'")
      assert.equal(avisos.rows.length, 1)
      assert.match(avisos.rows[0].texto, /teve um erro com 1 associado hoje/)
      await m.db.exec('drop trigger quebra on interno.isencoes')
      assert.deepEqual(await m.madrugada('2027-08-06'), [0, 0])
      assert.deepEqual(await anotados(), ['2027-08-04', '2027-08-04'])
      assert.deepEqual(await m.cobrancas('presidente'), TODAS.slice(0, 5))
    })

    it('o erro na conta do valor de uma pessoa também não para a noite, e avisa', async () => {
      const m = await comeca()
      await m.associar('outro', { preside: true })
      await m.rodar('2027-04-06')
      await m.preside('presidente', false, '2027-08-04')
      await m.preside('outro', false, '2027-08-04')
      await m.db.exec(`alter function interno.valor_do_plano(uuid, public.categoria_contribuicao, date) rename to valor_do_plano_certo;
        create function interno.valor_do_plano(p uuid, c public.categoria_contribuicao, d date) returns public.valores_contribuicao
        language plpgsql stable as $$ begin
          if p = '${m.pessoa.presidente}' then raise exception 'quebra de mentira'; end if; return interno.valor_do_plano_certo(p, c, d); end $$`)
      assert.deepEqual(await m.madrugada('2027-08-05'), [7, 0])
      assert.deepEqual(await m.cobrancas('presidente'), TODAS)
      assert.deepEqual(await m.cobrancas('outro'), TODAS.slice(0, 5))
      const avisos = await m.db.query<{ texto: string }>("select texto from public.notificacoes where titulo = 'A rotina das isenções falhou'")
      assert.equal(avisos.rows.length, 1)
      assert.match(avisos.rows[0].texto, /teve um erro com 1 associado hoje/)
      await m.db.exec(`drop function interno.valor_do_plano(uuid, public.categoria_contribuicao, date);
        alter function interno.valor_do_plano_certo(uuid, public.categoria_contribuicao, date) rename to valor_do_plano`)
      assert.deepEqual(await m.madrugada('2027-08-06'), [7, 0])
      assert.deepEqual(await m.cobrancas('presidente'), TODAS.slice(0, 5))
    })

    // Um ano inteiro, noite por noite, com um sorteio de semente fixa. A conta ao lado não usa a rotina nem o banco: guarda o que
    // aconteceu em cada dia e, para cada mês em aberto, olha se a pessoa já não pagava na véspera dele e não voltou a pagar desde lá.
    it('um ano, dia a dia, com todos os casos misturados: igual a uma conta feita à parte', async () => {
      for (const semente of (process.env.SEMENTES ?? '7').split(',').map(Number)) await umAno(semente)
    })
    const umAno = async (semente: number) => {
      const m = await comeca()
      let x = semente
      const sorteio = (n: number) => {
        x = (x * 1103515245 + 12345) % 2147483648
        return Math.floor((x / 2147483648) * n)
      }
      const soma = (dia: string, n: number) => new Date(Date.parse(dia) + n * 86400000).toISOString().slice(0, 10)
      const vence = (mes: string) => `${mes}-10`

      type Situacao = 'aberta' | 'esperando' | 'paga' | 'isenta'
      type Cobranca = { mes: string; valor: number; situacao: Situacao; porque?: Preco }
      type Preco = { valor: number; desde: string; em: string; ate: string }
      /** preside: o que a pessoa era no fim de cada dia. */
      type Pessoa = { nome: string; anual: boolean; vaiAoAnual?: string; preside: Map<string, boolean>; mudou: string; cobrancas: Cobranca[] }

      // o preço dos demais, com o dia em que foi lançado e o dia em que foi arquivado; quem preside paga R$ 40,00 o ano todo
      const precos: Preco[] = [{ valor: 0, desde: '2027-04-01', em: '2027-03-21', ate: '9999' }]
      const precoDosDemais = (mes: string, noDia: string) =>
        precos.filter((v) => v.em <= noDia && noDia < v.ate && v.desde <= `${mes}-01`).sort((a, b) => (a.desde < b.desde ? 1 : -1))[0]
      // o que a assembleia decidiu, sem os enganos: R$ 0,00 desde abril; R$ 20,00 desde junho, lançado em 21/07; R$ 0,00 desde fevereiro
      const decidido = [{ valor: 0, desde: '2027-04-01', em: '2027-03-21' }, { valor: 20, desde: '2027-06-01', em: '2027-07-21' }, { valor: 0, desde: '2028-02-01', em: '2028-01-12' }]
      const isentoNoVencimento = (mes: string) => decidido.filter((v) => v.em < vence(mes) && v.desde <= `${mes}-01`).at(-1)!.valor === 0
      const preco = (p: Pessoa, mes: string, noDia: string) => (p.preside.get(noDia) ? 40 : precoDosDemais(mes, noDia)?.valor)

      const pessoas: Pessoa[] = []
      for (const [nome, o] of [
        ['presidente', {}], ['a', {}], ['b', {}], ['c', {}], ['d', {}], ['e', {}], ['f', {}],
        ['noAnual', { anual: true }], ['vaiAoAnual', { vaiAoAnual: '2027-07-20' }],
      ] as [string, { anual?: boolean; vaiAoAnual?: string }][]) {
        if (nome !== 'presidente') await m.associar(nome, { preside: true, anual: o.anual })
        pessoas.push({ nome, anual: o.anual ?? false, vaiAoAnual: o.vaiAoAnual, preside: new Map([['2027-04-04', true]]), mudou: '', cobrancas: [] })
      }
      pessoas.push({ nome: 'demais', anual: false, preside: new Map([['2027-04-04', false]]), mudou: '', cobrancas: [] })
      // os que entraram agora nascem já na primeira noite, como o da liberação
      const semRotina = new Set(['2027-05-31', '2027-06-01', '2027-08-31', '2027-09-01', '2027-09-02', '2027-12-01', '2028-02-29', '2028-03-01'])
      const semGeracao = new Set(['2027-09-01', '2028-03-01'])
      const contagem: Record<string, number> = {}
      const conta = (o: string, n = 1) => (contagem[o] = (contagem[o] ?? 0) + n)

      let ultimaRotina = '2027-04-04'
      let doAnual = 0
      for (let dia = '2027-04-05'; dia <= '2028-03-31'; dia = soma(dia, 1)) {
        const ontem = soma(dia, -1)
        // 1. a madrugada, no banco
        if (!semRotina.has(dia)) await m.db.query('select interno.isentar_meses_seguintes($1::timestamptz)', [`${dia} 05:50:00+00`])
        if (!semGeracao.has(dia)) await m.rodar(dia)

        // 2. a madrugada, na conta à parte
        for (const p of pessoas) {
          const viva = (mes: string) => p.cobrancas.some((c) => c.mes === mes && c.situacao !== 'isenta')
          if (!semRotina.has(dia)) {
            for (const c of p.cobrancas) {
              if (c.situacao !== 'aberta' || vence(c.mes) < dia || preco(p, c.mes, ontem) !== 0) continue
              const vespera = soma(`${c.mes}-01`, -1)
              let naoPagava = true
              for (let d = vespera; d <= ontem; d = soma(d, 1)) naoPagava &&= preco(p, soma(d, 1).slice(0, 7), d) === 0
              if (!naoPagava) continue
              c.situacao = 'isenta'
              c.porque = precoDosDemais(c.mes, ontem)
              conta('isentas')
            }
            for (const mes of MESES) {
              const ultima = p.cobrancas.filter((c) => c.mes === mes && c.situacao === 'isenta').at(-1)
              const certo = precoDosDemais(mes, ontem)?.valor ?? 0
              if (!ultima || vence(mes) >= dia || ultima.porque!.ate > ontem || certo === 0 || viva(mes) || p.anual) continue
              // com um R$ 0,00 em vigor por baixo, só é dívida o mês que, sem os enganos, não era isento no vencimento (#247)
              if (precos.some((v) => v.em <= ontem && ontem < v.ate && v.desde <= `${mes}-01` && v.valor === 0) && isentoNoVencimento(mes)) {
                conta('seguem isentos')
                continue
              }
              p.cobrancas.push({ mes, valor: certo, situacao: 'aberta' })
              conta('voltaram vencidas')
            }
          }
          if (!semGeracao.has(dia) && !p.anual) {
            for (const mes of MESES) {
              const valor = preco(p, mes, ontem) ?? 0
              if (vence(mes) < dia || valor === 0 || viva(mes)) continue
              if (p.cobrancas.some((c) => c.mes === mes)) conta('nasceram de novo')
              p.cobrancas.push({ mes, valor, situacao: 'aberta' })
            }
          }
        }

        // 3. as duas têm de dizer o mesmo
        const noBanco = (
          await m.db.query<{ nome: string; l: string }>(
            `select pe.nome, coalesce(string_agg(to_char(c.competencia, 'YYYY-MM') || ' ' || c.valor::float8 || ' ' ||
                      case when c.cancelada_como = 'isenta' then 'isenta' when i.id is not null then 'esperando' else c.situacao::text end, ', '
                      order by to_char(c.competencia, 'YYYY-MM') || ' ' || c.valor::float8 || ' ' ||
                      case when c.cancelada_como = 'isenta' then 'isenta' when i.id is not null then 'esperando' else c.situacao::text end collate "C"), '') as l
               from public.pessoas pe
               left join public.cobrancas c on c.pessoa_id = pe.id and c.tipo = 'mensal' and c.cancelada_como is distinct from 'plano'
               left join public.informes_pagamento i on i.cobranca_id = c.id and i.situacao = 'pendente'
              where pe.id = any ($1::uuid[]) group by pe.id, pe.nome order by pe.nome collate "C"`,
            [pessoas.map((p) => m.pessoa[p.nome])],
          )
        ).rows.map((r) => `${r.nome}: ${r.l}`)
        const naConta = pessoas
          .map((p) => `Ministro ${p.nome} de Teste: ${p.cobrancas.map((c) => `${c.mes} ${c.valor} ${c.situacao}`).sort().join(', ')}`)
          .sort()
        assert.deepEqual(noBanco, naConta, `semente ${semente}, noite de ${dia}`)
        if (!semRotina.has(dia)) ultimaRotina = dia

        // 4. o que acontece no dia
        for (const p of pessoas) p.preside.set(dia, p.preside.get(ontem)!)
        /** Lança um valor; com o `troca`, no lugar dos que valem desde esse dia em diante, arquivados na mesma hora. */
        const lancarODosDemais = async (valor: number, desde: string, troca?: string) => {
          if (troca) {
            await m.arquivar('mensal', troca, dia)
            for (const v of precos) if (v.ate === '9999' && v.desde >= troca) v.ate = dia
          }
          await m.lancar('nao_presidente', 'mensal', valor, desde, dia)
          precos.push({ valor, desde, em: dia, ate: '9999' })
        }
        // a data do R$ 0,00 corrigida
        if (dia === '2027-07-14') await lancarODosDemais(0, '2027-04-02', '2027-04-01')
        // junho e julho, já vencidos, ganham um valor: quem estava isento deles continua. E, por engano, um R$ 0,00 desde agosto
        if (dia === '2027-07-21') {
          await lancarODosDemais(20, '2027-06-01')
          await lancarODosDemais(0, '2027-08-01')
        }
        // o engano aumenta: troca também o valor de junho
        if (dia === '2027-08-25') await lancarODosDemais(0, '2027-06-01', '2027-06-01')
        // desfeito, com o R$ 0,00 de abril ainda em vigor: voltam os meses de agosto em diante
        if (dia === '2027-10-15') await lancarODosDemais(20, '2027-06-01', '2027-06-01')
        // arquivado também o R$ 0,00 de abril: era engano, e voltam todos
        if (dia === '2027-12-15') await lancarODosDemais(20, '2027-04-03', '2027-04-01')
        // o aprovado de verdade, marcado para fevereiro
        if (dia === '2028-01-12') await lancarODosDemais(0, '2028-02-01')

        for (const p of pessoas) {
          if (p.vaiAoAnual === dia) {
            await m.hojeE(dia)
            await m.trocar(p.nome, 'anual')
            p.anual = true
            // os R$ 480,00 do ano, pelos meses que ela ainda não pagou, com os vencidos: a dívida vai para a anuidade
            doAnual = 40 * MESES.filter((mes) => !p.cobrancas.some((c) => c.mes === mes && c.situacao === 'paga')).length
            p.cobrancas = p.cobrancas.filter((c) => c.situacao !== 'aberta')
            conta('foi ao anual')
            continue
          }
          if (p.nome === 'demais' || sorteio(13) > 0) continue
          const umDe = (s: Situacao) => {
            const lista = p.cobrancas.filter((c) => c.situacao === s)
            return lista[sorteio(lista.length)]
          }
          const o = sorteio(8)
          if (o < 2) {
            // uma mudança por pessoa entre duas rotinas: ela só vê a última (o limite está no PROJETO.md)
            if (p.mudou >= ultimaRotina || (p.vaiAoAnual && !p.anual)) continue
            const preside = !p.preside.get(dia)
            await m.preside(p.nome, preside, dia)
            p.preside.set(dia, preside)
            p.mudou = dia
            conta(preside ? 'voltou a presidir' : 'deixou de presidir')
          } else if (o < 4) {
            const c = umDe('aberta')
            if (!c) continue
            await m.pagar(p.nome, c.mes)
            c.situacao = 'paga'
            conta(vence(c.mes) >= dia ? 'pagou adiantado' : 'pagou')
          } else if (o === 4) {
            const c = umDe('paga')
            if (!c) continue
            await m.estornar(p.nome, c.mes)
            c.situacao = 'aberta'
            conta('estorno')
          } else if (o === 5) {
            const c = umDe('aberta')
            if (!c || p.cobrancas.some((y) => y.situacao === 'esperando') || (p.vaiAoAnual && !p.anual)) continue
            await m.db.query(
              `insert into public.informes_pagamento (cobranca_id, pessoa_id, data_pagamento, valor, forma)
               select id, pessoa_id, '2027-04-05', valor, 'PIX' from public.cobrancas
                where pessoa_id = $1 and tipo = 'mensal' and situacao = 'aberta' and to_char(competencia, 'YYYY-MM') = $2`,
              [m.pessoa[p.nome], c.mes],
            )
            c.situacao = 'esperando'
            conta('comprovante')
          } else {
            const c = p.cobrancas.find((y) => y.situacao === 'esperando')
            if (!c) continue
            if (o === 6) {
              await m.recusar(p.nome)
              c.situacao = 'aberta'
              conta('recusado')
            } else {
              await m.db.query("update public.informes_pagamento set situacao = 'confirmado' where pessoa_id = $1 and situacao = 'pendente'", [m.pessoa[p.nome]])
              await m.pagar(p.nome, c.mes)
              c.situacao = 'paga'
              conta('confirmado')
            }
          }
        }
      }
      // a anuidade: a de quem sempre foi do anual, inteira; a de quem passou em 20/07, pelos meses que faltava pagar; e ninguém mais tem
      const anuais = await m.db.query<{ l: string[] }>(
        "select array[pe.nome, c.valor::text, c.situacao::text] as l from public.cobrancas c join public.pessoas pe on pe.id = c.pessoa_id where c.tipo = 'anual' order by 1",
      )
      assert.deepEqual(anuais.rows.map((r) => r.l), [
        ['Ministro noAnual de Teste', '480.00', 'aberta'],
        ['Ministro vaiAoAnual de Teste', `${doAnual}.00`, 'aberta'],
      ])
      // o sorteio passou por tudo
      for (const o of ['isentas', 'voltaram vencidas', 'seguem isentos', 'nasceram de novo', 'deixou de presidir', 'voltou a presidir', 'pagou adiantado', 'estorno', 'comprovante', 'recusado', 'confirmado', 'foi ao anual'])
        assert.ok(contagem[o], `semente ${semente}: nunca aconteceu "${o}"`)
      if (process.env.SEMENTES) console.log(semente, JSON.stringify(contagem))
    }

    it('é só do sistema: ninguém chama pela API', async () => {
      const m = await comeca()
      for (const quem of [m.tesouraria, null]) {
        for (const o of ['select interno.isentar_meses_seguintes()', "select interno.anotar_isencoes('2027-08-05')", 'select * from interno.isencoes',
          "select * from interno.mensalidades_a_isentar('2027-08-05')", "select * from interno.mensalidades_que_voltam('2027-08-05')",
          "select interno.valor_do_plano(null, 'nao_presidente', '2027-08-01')",
          "select interno.segue_isento('nao_presidente', 'mensal', '2027-08-01', '2027-08-10')"]) {
          await assert.rejects(como(m.db, quem, () => m.db.query(o)), erroComCodigo('42501'), o)
        }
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
