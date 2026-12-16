// O reajuste das cobranças em aberto quando a assembleia muda o valor no meio do exercício (issue #136; a 10.13 da
// rodada 42, aprovada pelo presidente em 09/12/2026, com a R3, a R4 e a R5 nas recomendadas):
//   * o aviso: quantas cobranças em aberto, da vigência em diante, ainda estão no valor antigo (por categoria e tipo);
//   * a prévia, que não muda nada: de quanto para quanto, a diferença, os associados e quem fica de fora;
//   * o reajuste: só a tesouraria ou a presidência, só com a assembleia (a data e a ata) no valor novo, nunca antes da
//     vigência; o valor antigo fica no histórico de cada cobrança (e na auditoria);
//   * R3: o plano anual em aberto fica proporcional (o valor antigo antes da vigência, o novo depois);
//   * R4: a cobrança com comprovante a conferir fica de fora; se a tesouraria recusar, ela volta para o aviso;
//   * R5: cada associado reajustado recebe um aviso no sino com o valor novo, desde quando e a assembleia.
// O exemplo é o do desenho: o presidente de igreja de R$ 30,00 para R$ 35,00 por mês (o anual de R$ 330,00 para
// R$ 385,00) e os demais de R$ 20,00 para R$ 25,00 (o anual de R$ 220,00 para R$ 275,00), pela AGE de 28/09/2027,
// valendo desde 01/10/2027; a cobrança liberada em 26/04/2027 (abril não nasceu: o anual é 11/12). Dados de mentira.
// Rodar: npm test

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { aplicarMigracao, como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

const RECUSADO = 'P0001'
const recusado = (trecho: RegExp) => (erro: unknown) =>
  (erro as { code?: string }).code === RECUSADO && trecho.test((erro as { message?: string }).message ?? '')

type Linha = { categoria: string | null; tipo: string; valor_antes: number | null; valor_depois: number | null; cobrancas: number; diferenca: number }
type Previa = {
  vigente_desde: string
  a_partir_de: string
  exercicio: number
  linhas: Linha[]
  anuais: { valor_antes: number; valor_depois: number; meses_antigos: number; meses_novos: number }[]
  cobrancas: number
  associados: number
  diferenca: number
  ficam_de_fora: { anuais_pagos: number; mensais_pagas: number; a_conferir: number }
}
type Grupo = {
  vigente_desde: string
  primeiro_mes: string
  a_partir_de: string
  aprovado_em_assembleia: string | null
  ata: string | null
  assembleia: string | null
  sem_assembleia: boolean
  lancado_por: string | null
  valor_de_hoje: boolean
  valores: { categoria: string; tipo: string; valor: number }[]
  pendentes: number
  a_conferir: number
  associados: number
  linhas: { categoria: string; tipo: string; cobrancas: number }[]
}
type Reajuste = {
  id: string
  feito_em: string
  feito_por: string | null
  papel: string | null
  vigente_desde: string
  a_partir_de: string
  aprovado_em_assembleia: string
  ata: string
  assembleia: string | null
  cobrancas: number
  associados: number
  avisados: number
  diferenca: number
}
type Situacao = {
  hoje: string
  exercicio: number
  grupos: Grupo[]
  reajustes: Reajuste[]
  reajustadas: { nome: string; tipo: string; competencia: string; valor_antes: number; valor_depois: number }[]
}

const num = (v: unknown) => Number(v)

/**
 * O banco do teste: os valores do exercício 2027 (a AGO de 24/04/2027), a cobrança liberada em 26/04/2027 e os
 * associados de mentira de cada caso: o mensal de cada categoria, o mensal que pagou outubro adiantado e mandou o
 * comprovante de novembro (a conferir), o anual em aberto de cada categoria, o anual pago e o jubilado. Com `antesDe`,
 * o banco para antes dessa migração (para provar o que acontece com as cobranças que já existiam quando ela chega).
 */
async function montar(opcoes: { antesDe?: string } = {}) {
  const db = await criarBanco(opcoes)
  await db.query('update public.config_financeiro set cobranca_automatica_desde = null where id')
  await db.query('update public.valores_contribuicao set arquivado_em = now() where arquivado_em is null')
  await db.query(
    `insert into public.valores_contribuicao (categoria, tipo, valor, vigente_desde, aprovado_em_assembleia, ata, observacao) values
       ('presidente_igreja', 'mensal',    30.00, '2027-04-01', '2027-04-24', '02/2027', 'De mentira.'),
       ('presidente_igreja', 'anual',    330.00, '2027-04-01', '2027-04-24', '02/2027', 'De mentira.'),
       ('presidente_igreja', 'inscricao',  0.00, '2027-04-01', '2027-04-24', '02/2027', 'De mentira.'),
       ('nao_presidente',    'mensal',    20.00, '2027-04-01', '2027-04-24', '02/2027', 'De mentira.'),
       ('nao_presidente',    'anual',    220.00, '2027-04-01', '2027-04-24', '02/2027', 'De mentira.'),
       ('nao_presidente',    'inscricao',  0.00, '2027-04-01', '2027-04-24', '02/2027', 'De mentira.'),
       ('jubilado',          'mensal',     0.00, '2027-04-01', '2027-04-24', '02/2027', 'De mentira.'),
       ('jubilado',          'anual',      0.00, '2027-04-01', '2027-04-24', '02/2027', 'De mentira.'),
       ('jubilado',          'inscricao',  0.00, '2027-04-01', '2027-04-24', '02/2027', 'De mentira.')`,
  )
  await db.query(
    `insert into public.encontros (tipo, titulo, inicio, local, situacao) values
       ('ago', 'AGO de mentira', '2027-04-24 19:00:00-03', 'Sede (de mentira)', 'realizado'),
       ('age', 'AGE de mentira', '2027-09-28 19:00:00-03', 'Sede (de mentira)', 'realizado')`,
  )

  const pessoa: Record<string, string> = {}
  /** Um associado de mentira; o cadastro (o dia) é o de antes da liberação, se não disser outro. */
  const associar = async (nome: string, o: { preside?: boolean; jubilado?: boolean; anual?: boolean; cadastro?: string } = {}) => {
    const igreja = (await db.query<{ id: string }>('insert into public.igrejas (nome) values ($1) returning id', [`Igreja Fictícia ${nome}`])).rows[0].id
    pessoa[nome] = (await db.query<{ id: string }>('insert into public.pessoas (nome) values ($1) returning id', [`Ministro ${nome} de Teste`])).rows[0].id
    await db.query(
      `insert into public.associados (pessoa_id, forma_admissao, admitido_em, jubilado, situacao, criado_em)
       values ($1, 'cadastro_inicial', coalesce($3::date, date '2015-03-10'), $2, 'ativo',
               coalesce(($3::date + time '10:00') at time zone 'America/Belem', timestamptz '2026-11-01 10:00:00-03'))`,
      [pessoa[nome], o.jubilado ?? false, o.cadastro ?? null],
    )
    await db.query('insert into public.vinculos_igreja (pessoa_id, igreja_id, funcao, pastor_presidente) values ($1, $2, $3, $4)', [
      pessoa[nome],
      igreja,
      o.preside ? null : 'Pastor auxiliar',
      o.preside ?? false,
    ])
    if (o.anual) await db.query("insert into public.planos_contribuicao (pessoa_id, exercicio, tipo) values ($1, 2027, 'anual')", [pessoa[nome]])
  }
  await associar('Um')
  await associar('Presidente', { preside: true })
  await associar('Tres')
  await associar('AnualDemais', { anual: true })
  await associar('AnualPresidente', { preside: true, anual: true })
  await associar('AnualPago', { anual: true })
  await associar('Jubilado', { jubilado: true })

  const usuario = async (perfil: string, nome: string) => {
    const id = await criarUsuario(db, `${perfil}.reajuste@teste.local`, nome)
    await darPerfil(db, id, perfil)
    return id
  }
  const tesouraria = await usuario('tesouraria', 'Carlos Souza (de mentira)')
  const presidencia = await usuario('presidencia', 'Presidência do Reajuste')
  const fiscal = await usuario('conselho_fiscal', 'José Martins (de mentira)')
  const secretaria = await usuario('secretaria', 'Secretaria do Reajuste')
  const ministro = await usuario('ministro', 'Ministro Comum do Reajuste')

  const comoQuem = async <T>(quem: string | null, acao: () => Promise<T>): Promise<T> => {
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [quem ?? ''])
    try {
      return await acao()
    } finally {
      await db.query("select set_config('request.jwt.claim.sub', '', false)")
    }
  }
  // a liberação em 26/04/2027 (depois da AGO): as cobranças de maio a março nascem na hora
  await comoQuem(tesouraria, () => db.query("select interno.liberar_cobranca_automatica('2027-04-26')"))

  const cobranca = async (nome: string, tipo: string, competencia?: string) =>
    (
      await db.query<{ id: string; valor: string; situacao: string }>(
        `select id, valor, situacao from public.cobrancas
         where pessoa_id = $1 and tipo = $2::public.tipo_valor and ($3::date is null or competencia = $3::date) and arquivado_em is null`,
        [pessoa[nome], tipo, competencia ?? null],
      )
    ).rows[0]
  const pagar = async (id: string, valor: number) =>
    db.query("update public.cobrancas set situacao = 'paga', pago_em = '2027-09-20', valor_pago = $2, forma_pagamento = 'pix' where id = $1", [id, valor])

  // o Tres pagou outubro adiantado e mandou o comprovante de novembro (a conferir); o AnualPago pagou o anual
  await pagar((await cobranca('Tres', 'mensal', '2027-10-01')).id, 20)
  const novembroDoTres = (await cobranca('Tres', 'mensal', '2027-11-01')).id
  const informe = (
    await db.query<{ id: string }>(
      `insert into public.informes_pagamento (cobranca_id, pessoa_id, data_pagamento, valor, forma)
       values ($1, $2, '2027-09-25', 20, 'pix') returning id`,
      [novembroDoTres, pessoa.Tres],
    )
  ).rows[0].id
  await pagar((await cobranca('AnualPago', 'anual')).id, 201.67)

  /** O valor novo da AGE de 28/09/2027, valendo desde 01/10/2027, lançado pela tesouraria (com ou sem a assembleia). */
  const lancarValorNovo = async (o: { semAssembleia?: boolean; desde?: string; valores?: [string, string, number][] } = {}) => {
    const valores = o.valores ?? [
      ['presidente_igreja', 'mensal', 35],
      ['presidente_igreja', 'anual', 385],
      ['nao_presidente', 'mensal', 25],
      ['nao_presidente', 'anual', 275],
    ]
    for (const [categoria, tipo, valor] of valores) {
      await db.query(
        `insert into public.valores_contribuicao (categoria, tipo, valor, vigente_desde, aprovado_em_assembleia, ata, observacao, criado_por)
         values ($1, $2, $3, $4, $5, $6, 'De mentira.', $7)`,
        [categoria, tipo, valor, o.desde ?? '2027-10-01', o.semAssembleia ? null : '2027-09-28', o.semAssembleia ? null : '05/2027', tesouraria],
      )
    }
  }

  const situacaoEm = (quem: string | null, exercicio: number, dia: string) =>
    comoQuem(quem, async () => (await db.query<{ s: Situacao }>('select interno.situacao_dos_reajustes($1, $2::date) as s', [exercicio, dia])).rows[0].s)
  const previa = (quem: string | null, desde: string, aPartirDe: string) =>
    comoQuem(quem, async () => (await db.query<{ p: Previa }>('select interno.previa_do_reajuste($1::date, $2::date) as p', [desde, aPartirDe])).rows[0].p)
  const reajustar = (quem: string | null, desde: string, aPartirDe: string) =>
    comoQuem(
      quem,
      async () =>
        (await db.query<{ r: { id: string; cobrancas: number; associados: number; diferenca: number; avisados: number } }>(
          'select interno.reajustar_cobrancas($1::date, $2::date) as r',
          [desde, aPartirDe],
        )).rows[0].r,
    )
  const valoresDe = async (nome: string, tipo = 'mensal') =>
    Object.fromEntries(
      (
        await db.query<{ c: string; v: string }>(
          `select to_char(competencia, 'YYYY-MM') as c, valor as v from public.cobrancas
           where pessoa_id = $1 and tipo = $2::public.tipo_valor and arquivado_em is null order by competencia`,
          [pessoa[nome], tipo],
        )
      ).rows.map((r) => [r.c, num(r.v)]),
    )

  return {
    db,
    pessoa,
    associar,
    tesouraria,
    presidencia,
    fiscal,
    secretaria,
    ministro,
    informe,
    novembroDoTres,
    comoQuem,
    cobranca,
    lancarValorNovo,
    situacaoEm,
    previa,
    reajustar,
    valoresDe,
  }
}

const grupoDe = (s: Situacao, desde: string) => {
  const g = s.grupos.find((x) => x.vigente_desde === desde)
  assert.ok(g, `o grupo de ${desde}`)
  return g
}

type Montado = Awaited<ReturnType<typeof montar>>
/** O valor do plano anual (a cobrança de maio) de um associado. */
const anualDe = async (m: Montado, nome: string) => (await m.valoresDe(nome, 'anual'))['2027-05']
/** Os anuais da prévia: [antes, depois, meses no valor antigo, meses no novo]. */
const anuaisDaPrevia = (p: Previa) => p.anuais.map((a) => [num(a.valor_antes), num(a.valor_depois), a.meses_antigos, a.meses_novos])
/** Os meses guardados no plano anual de um associado (`YYYY-MM`). */
const mesesGuardados = async (m: Montado, nome: string) =>
  (
    await m.db.query<{ m: string }>(
      "select to_char(unnest(meses_do_anual), 'YYYY-MM') as m from public.cobrancas where pessoa_id = $1 and tipo = 'anual' and arquivado_em is null",
      [m.pessoa[nome]],
    )
  ).rows.map((r) => r.m)
/** A troca do mensal pelo anual, pela tesouraria. */
const trocarParaAnual = (m: Montado, nome: string) =>
  m.comoQuem(m.tesouraria, () => m.db.query("select interno.escolher_plano($1, 2027, 'anual')", [m.pessoa[nome]]))
/** O valor de janeiro (outra assembleia), das duas categorias: o presidente 40 e 420, os demais 28 e 300. */
const lancarJaneiro = (m: Montado) =>
  m.lancarValorNovo({
    desde: '2028-01-01',
    valores: [
      ['presidente_igreja', 'mensal', 40],
      ['presidente_igreja', 'anual', 420],
      ['nao_presidente', 'mensal', 28],
      ['nao_presidente', 'anual', 300],
    ],
  })
/** A tesouraria corrige o valor de outubro do presidente (arquiva e lança de novo): 34 e 380. */
const corrigirOutubroDoPresidente = async (m: Montado) => {
  await m.db.query(
    "update public.valores_contribuicao set arquivado_em = now() where categoria = 'presidente_igreja' and vigente_desde = '2027-10-01' and arquivado_em is null",
  )
  await m.lancarValorNovo({ valores: [['presidente_igreja', 'mensal', 34], ['presidente_igreja', 'anual', 380]] })
}

describe('O reajuste das cobranças em aberto (#136, a 10.13 da rodada 42)', () => {
  describe('quem vê e quem reajusta', () => {
    it('veem a tesouraria, a presidência e o Conselho Fiscal; reajustam só a tesouraria e a presidência', async () => {
      const m = await montar()
      await m.lancarValorNovo()
      for (const quem of [m.tesouraria, m.presidencia, m.fiscal]) {
        assert.equal((await m.situacaoEm(quem, 2027, '2027-09-30')).exercicio, 2027)
      }
      for (const quem of [m.secretaria, m.ministro, null]) {
        await assert.rejects(m.situacaoEm(quem, 2027, '2027-09-30'), erroComCodigo('42501'), String(quem))
        await assert.rejects(m.previa(quem, '2027-10-01', '2027-10-01'), erroComCodigo('42501'), String(quem))
      }
      for (const quem of [m.fiscal, m.secretaria, m.ministro, null]) {
        await assert.rejects(m.reajustar(quem, '2027-10-01', '2027-10-01'), erroComCodigo('42501'), String(quem))
      }
      // nada mudou
      assert.equal((await m.valoresDe('Um'))['2027-10'], 20)
    })

    it('as permissões: as funções da API só para quem tem login (elas conferem o papel); as internas e as tabelas, de ninguém mais', async () => {
      const m = await montar()
      const pode = async (papel: string, funcao: string) =>
        (await m.db.query<{ p: boolean }>("select has_function_privilege($1, $2, 'execute') as p", [papel, funcao])).rows[0].p
      for (const funcao of [
        'public.situacao_dos_reajustes(integer)',
        'public.previa_do_reajuste(date, date)',
        'public.reajustar_cobrancas(date, date)',
        'public.meus_reajustes(integer)',
      ]) {
        assert.equal(await pode('authenticated', funcao), true, funcao)
        for (const papel of ['anon', 'public']) assert.equal(await pode(papel, funcao), false, `${papel} ${funcao}`)
      }
      for (const funcao of [
        'interno.situacao_dos_reajustes(integer, date)',
        'interno.previa_do_reajuste(date, date)',
        'interno.reajustar_cobrancas(date, date)',
        'interno.meus_reajustes(integer)',
        'interno.cobrancas_a_reajustar(date, date)',
        'interno.grupo_do_reajuste(date, date)',
        'interno.valor_vigente_linha(public.categoria_contribuicao, public.tipo_valor, date)',
        'interno.primeiro_mes_da_vigencia(date)',
        'interno.mes_do_exercicio(date, integer)',
        // as do anual mês a mês (as correções do portão e da reconferência)
        'interno.valor_vigente_no_instante(public.categoria_contribuicao, public.tipo_valor, date, timestamptz)',
        'interno.anual_dos_meses(public.categoria_contribuicao, date[])',
        'interno.anual_mes_a_mes(uuid, date, date)',
        'interno.meses_ate_marco(date, integer)',
        'interno.meses_do_anual(public.cobrancas)',
        'interno.meses_do_anual_pela_historia(public.cobrancas)',
      ]) {
        for (const papel of ['anon', 'authenticated', 'public']) assert.equal(await pode(papel, funcao), false, `${papel} ${funcao}`)
      }
      // as tabelas: só a leitura, para quem tem login (a regra de acesso filtra); gravar, só pelas funções
      for (const tabela of ['public.reajustes_cobrancas', 'public.cobrancas_reajustadas']) {
        const privilegio = async (papel: string, p: string) =>
          (await m.db.query<{ p: boolean }>('select has_table_privilege($1, $2, $3) as p', [papel, tabela, p])).rows[0].p
        assert.equal(await privilegio('authenticated', 'select'), true, tabela)
        for (const p of ['insert', 'update', 'delete']) assert.equal(await privilegio('authenticated', p), false, `${tabela} ${p}`)
        assert.equal(await privilegio('anon', 'select'), false, tabela)
      }
      // pela API: a tesouraria reajusta; o ministro não lê o histórico dos outros
      await m.lancarValorNovo()
      const feito = await como(m.db, m.tesouraria, () =>
        m.db.query<{ r: { cobrancas: number } }>("select public.reajustar_cobrancas('2027-10-01', '2027-10-01') as r"),
      )
      assert.equal(feito.rows[0].r.cobrancas, 18)
      for (const [tabela, linhas] of [['public.cobrancas_reajustadas', 18], ['public.reajustes_cobrancas', 1]] as const) {
        const peloMinistro = await como(m.db, m.ministro, () => m.db.query(`select * from ${tabela}`))
        assert.equal(peloMinistro.rows.length, 0, `o ministro não lê ${tabela}`)
        const pelaFiscal = await como(m.db, m.fiscal, () => m.db.query(`select * from ${tabela}`))
        assert.equal(pelaFiscal.rows.length, linhas, `o Conselho Fiscal lê ${tabela}`)
      }
      await assert.rejects(
        como(m.db, m.tesouraria, () => m.db.query("update public.cobrancas_reajustadas set valor_depois = 1")),
        erroComCodigo('42501'),
      )
    })
  })

  describe('o aviso: as cobranças em aberto ainda no valor antigo', () => {
    it('sem valor novo, só o grupo de abril, que é o valor de hoje e já está nas cobranças', async () => {
      const m = await montar()
      const s = await m.situacaoEm(m.tesouraria, 2027, '2027-09-30')
      assert.deepEqual(
        s.grupos.map((g) => [g.vigente_desde, g.pendentes, g.valor_de_hoje, g.assembleia]),
        [['2027-04-01', 0, true, 'AGO']],
      )
      assert.deepEqual(s.reajustes, [])
    })

    it('com o valor novo de 01/10: 18 cobranças (6 do presidente, 10 dos demais e 2 anuais), 5 associados, 1 a conferir', async () => {
      const m = await montar()
      await m.lancarValorNovo()
      const s = await m.situacaoEm(m.tesouraria, 2027, '2027-09-30')
      assert.equal(s.hoje, '2027-09-30')
      const g = grupoDe(s, '2027-10-01')
      assert.equal(g.primeiro_mes, '2027-10-01')
      assert.equal(g.a_partir_de, '2027-10-01')
      assert.equal(g.aprovado_em_assembleia, '2027-09-28')
      assert.equal(g.ata, '05/2027')
      assert.equal(g.assembleia, 'AGE')
      assert.equal(g.sem_assembleia, false)
      assert.equal(g.lancado_por, 'Carlos Souza (de mentira)')
      assert.equal(g.valor_de_hoje, false)
      assert.equal(g.pendentes, 18)
      assert.equal(g.a_conferir, 1)
      assert.equal(g.associados, 5)
      assert.deepEqual(
        g.linhas.map((l) => [l.categoria, l.tipo, l.cobrancas]),
        [
          ['presidente_igreja', 'mensal', 6],
          ['nao_presidente', 'mensal', 10],
          ['presidente_igreja', 'anual', 1],
          ['nao_presidente', 'anual', 1],
        ],
      )
      assert.deepEqual(
        g.valores.map((v) => [v.categoria, v.tipo, num(v.valor)]),
        [
          ['presidente_igreja', 'mensal', 35],
          ['presidente_igreja', 'anual', 385],
          ['nao_presidente', 'mensal', 25],
          ['nao_presidente', 'anual', 275],
        ],
      )
      // o de abril segue como o valor de hoje (o de outubro ainda não começou)
      assert.equal(grupoDe(s, '2027-04-01').valor_de_hoje, true)
      assert.equal(grupoDe(s, '2027-04-01').pendentes, 0)
      // em outubro, o valor de hoje passa a ser o novo
      const emOutubro = await m.situacaoEm(m.tesouraria, 2027, '2027-10-02')
      assert.equal(grupoDe(emOutubro, '2027-10-01').valor_de_hoje, true)
      assert.equal(grupoDe(emOutubro, '2027-04-01').valor_de_hoje, false)
      // o exercício seguinte não tem nada disso
      assert.deepEqual((await m.situacaoEm(m.tesouraria, 2028, '2027-09-30')).grupos, [])
    })

    it('o valor novo sem a assembleia aparece travado (sem_assembleia), e a vigência no meio do mês começa no mês seguinte', async () => {
      const m = await montar()
      await m.lancarValorNovo({ semAssembleia: true, desde: '2027-10-15' })
      const g = grupoDe(await m.situacaoEm(m.tesouraria, 2027, '2027-09-30'), '2027-10-15')
      assert.equal(g.sem_assembleia, true)
      assert.equal(g.assembleia, null)
      assert.equal(g.primeiro_mes, '2027-11-01')
      assert.equal(g.a_partir_de, '2027-11-01')
      // novembro a março: 5 do presidente, 5 do Um e 4 do Tres (novembro a conferir), e os 2 anuais
      assert.equal(g.pendentes, 5 + 5 + 4 + 2)
      await assert.rejects(m.reajustar(m.tesouraria, '2027-10-15', '2027-11-01'), recusado(/assembleia/))
      await assert.rejects(m.previa(m.tesouraria, '2027-10-15', '2027-11-01'), recusado(/assembleia/))
    })
  })

  describe('a prévia (nada muda) e o reajuste', () => {
    it('a prévia diz de quanto para quanto, a diferença e quem fica de fora, sem mudar nada', async () => {
      const m = await montar()
      await m.lancarValorNovo()
      const p = await m.previa(m.tesouraria, '2027-10-01', '2027-10-01')
      assert.equal(p.exercicio, 2027)
      assert.deepEqual(
        p.linhas.map((l) => [l.categoria, l.tipo, l.valor_antes === null ? null : num(l.valor_antes), l.valor_depois === null ? null : num(l.valor_depois), l.cobrancas, num(l.diferenca)]),
        [
          ['presidente_igreja', 'mensal', 30, 35, 6, 30],
          ['nao_presidente', 'mensal', 20, 25, 10, 50],
          [null, 'anual', null, null, 2, 55],
        ],
      )
      // R3: 5 meses no valor antigo (maio a setembro) e 6 no novo (outubro a março)
      assert.deepEqual(
        p.anuais.map((a) => [num(a.valor_antes), num(a.valor_depois), a.meses_antigos, a.meses_novos]),
        [
          [302.5, 330, 5, 6],
          [201.67, 229.17, 5, 6],
        ],
      )
      assert.equal(p.cobrancas, 18)
      assert.equal(p.associados, 5)
      assert.equal(num(p.diferenca), 135)
      assert.deepEqual(p.ficam_de_fora, { anuais_pagos: 1, mensais_pagas: 1, a_conferir: 1 })
      assert.equal((await m.valoresDe('Um'))['2027-10'], 20)
      assert.equal((await m.valoresDe('AnualPresidente', 'anual'))['2027-05'], 302.5)
    })

    it('o reajuste muda exatamente o que a prévia mostrou, guarda o valor antigo e avisa cada associado no sino (R5)', async () => {
      const m = await montar()
      await m.lancarValorNovo()
      const p = await m.previa(m.tesouraria, '2027-10-01', '2027-10-01')
      const r = await m.reajustar(m.tesouraria, '2027-10-01', '2027-10-01')
      assert.equal(r.cobrancas, p.cobrancas)
      assert.equal(r.associados, p.associados)
      assert.equal(num(r.diferenca), num(p.diferenca))
      assert.equal(r.avisados, 5)

      // o mensal: de outubro em diante; setembro não muda
      const um = await m.valoresDe('Um')
      assert.equal(um['2027-09'], 20)
      for (const mes of ['2027-10', '2027-11', '2027-12', '2028-01', '2028-02', '2028-03']) assert.equal(um[mes], 25, mes)
      const presidente = await m.valoresDe('Presidente')
      assert.equal(presidente['2027-09'], 30)
      assert.equal(presidente['2027-10'], 35)
      // o Tres: outubro pago não muda, novembro a conferir fica de fora (R4), dezembro em diante muda
      const tres = await m.valoresDe('Tres')
      assert.deepEqual([tres['2027-10'], tres['2027-11'], tres['2027-12'], tres['2028-03']], [20, 20, 25, 25])
      // R3: o anual proporcional; o anual pago não muda
      assert.equal((await m.valoresDe('AnualPresidente', 'anual'))['2027-05'], 330)
      assert.equal((await m.valoresDe('AnualDemais', 'anual'))['2027-05'], 229.17)
      assert.equal((await m.valoresDe('AnualPago', 'anual'))['2027-05'], 201.67)

      // o histórico de cada cobrança (o valor antigo) e a auditoria
      const historico = await m.db.query<{ antes: string; depois: string; anual: string | null }>(
        `select cr.valor_antes as antes, cr.valor_depois as depois, cr.anual_novo as anual
         from public.cobrancas_reajustadas cr join public.cobrancas c on c.id = cr.cobranca_id
         where cr.reajuste_id = $1 and c.pessoa_id = $2`,
        [r.id, m.pessoa.AnualPresidente],
      )
      assert.deepEqual(historico.rows.map((h) => [num(h.antes), num(h.depois), num(h.anual)]), [[302.5, 330, 385]])
      const auditadas = await m.db.query<{ n: number }>(
        `select count(*)::integer as n from public.auditoria a
         where a.tabela = 'cobrancas' and a.operacao = 'UPDATE' and (a.dados_antes ->> 'valor')::numeric <> (a.dados_depois ->> 'valor')::numeric
           and a.usuario_id = $1`,
        [m.tesouraria],
      )
      assert.equal(auditadas.rows[0].n, 18)
      const reajuste = await m.db.query<{ feito_por: string; papel: string; exercicio: number; criado_por: string }>(
        'select feito_por, papel, exercicio, criado_por from public.reajustes_cobrancas where id = $1',
        [r.id],
      )
      assert.equal(reajuste.rows[0].papel, 'tesouraria')
      assert.equal(reajuste.rows[0].exercicio, 2027)
      assert.equal(reajuste.rows[0].criado_por, m.tesouraria)

      // R5: o aviso no sino, um por associado, com o valor novo, desde quando e a assembleia
      const avisos = await m.db.query<{ pessoa_id: string; titulo: string; texto: string; link: string; tipo: string }>(
        "select pessoa_id, titulo, texto, link, tipo from public.notificacoes where chave = $1 order by texto",
        [`reajuste:${r.id}`],
      )
      assert.equal(avisos.rows.length, 5)
      const doUm = avisos.rows.find((a) => a.pessoa_id === m.pessoa.Um)
      assert.equal(doUm?.titulo, 'Mensalidade reajustada')
      assert.equal(doUm?.tipo, 'mensalidade')
      assert.equal(doUm?.link, '/minhas-mensalidades')
      assert.equal(
        doUm?.texto.replaceAll(' ', ' '),
        'Sua mensalidade passou a R$ 25,00 a partir de outubro de 2027, pela AGE de 28/09/2027. O que já foi pago não muda.',
      )
      const doAnual = avisos.rows.find((a) => a.pessoa_id === m.pessoa.AnualPresidente)
      assert.equal(doAnual?.titulo, 'Plano anual reajustado')
      assert.equal(
        doAnual?.texto.replaceAll(' ', ' '),
        'Seu plano anual em aberto passou a R$ 330,00, com o valor novo a partir de outubro de 2027, pela AGE de 28/09/2027. O que já foi pago não muda.',
      )
      assert.equal(avisos.rows.some((a) => a.pessoa_id === m.pessoa.AnualPago || a.pessoa_id === m.pessoa.Jubilado), false)
    })

    it('se uma cobrança da prévia não muda (outra mudança no meio), o reajuste recusa tudo: nada é reajustado', async () => {
      const m = await montar()
      await m.lancarValorNovo()
      // uma mudança no meio, de mentira: o banco deixa de gravar o valor novo numa cobrança (dezembro do Um)
      await m.db.exec(`
        create function public.teste_segura_uma_cobranca() returns trigger language plpgsql as $$
        begin
          if new.id = current_setting('teste.segura')::uuid and new.valor <> old.valor then return null; end if;
          return new;
        end $$;
        create trigger teste_segura_uma_cobranca before update on public.cobrancas
          for each row execute function public.teste_segura_uma_cobranca();`)
      const dezembro = await m.db.query<{ id: string }>(
        "select id from public.cobrancas where pessoa_id = $1 and tipo = 'mensal' and competencia = '2027-12-01'",
        [m.pessoa.Um],
      )
      await m.db.query("select set_config('teste.segura', $1, false)", [dezembro.rows[0].id])
      await assert.rejects(m.reajustar(m.tesouraria, '2027-10-01', '2027-10-01'), recusado(/não mudou todas as cobranças da prévia \(17 de 18\)/))
      await m.db.exec('drop trigger teste_segura_uma_cobranca on public.cobrancas; drop function public.teste_segura_uma_cobranca();')
      // nada ficou: nem o reajuste, nem o histórico, nem as cobranças mudadas, nem o aviso
      for (const tabela of ['public.reajustes_cobrancas', 'public.cobrancas_reajustadas']) {
        assert.equal((await m.db.query(`select 1 from ${tabela}`)).rows.length, 0, tabela)
      }
      assert.equal((await m.valoresDe('Um'))['2027-10'], 20)
      assert.equal((await m.db.query("select 1 from public.notificacoes where chave like 'reajuste:%'")).rows.length, 0)
      // sem a mudança no meio, o mesmo reajuste vai inteiro
      assert.equal((await m.reajustar(m.tesouraria, '2027-10-01', '2027-10-01')).cobrancas, 18)
    })

    it('depois: o aviso some, fica o reajuste (quem, quando, a assembleia, os avisados) e o que ainda está no valor antigo', async () => {
      const m = await montar()
      await m.lancarValorNovo()
      await m.reajustar(m.tesouraria, '2027-10-01', '2027-10-01')
      const s = await m.situacaoEm(m.fiscal, 2027, '2027-09-30')
      const g = grupoDe(s, '2027-10-01')
      assert.equal(g.pendentes, 0)
      assert.equal(g.a_conferir, 1)
      assert.equal(s.reajustes.length, 1)
      const [r] = s.reajustes
      assert.equal(r.feito_por, 'Carlos Souza (de mentira)')
      assert.equal(r.papel, 'tesouraria')
      assert.deepEqual(
        [r.vigente_desde, r.a_partir_de, r.aprovado_em_assembleia, r.ata, r.assembleia, r.cobrancas, r.associados, r.avisados, num(r.diferenca)],
        ['2027-10-01', '2027-10-01', '2027-09-28', '05/2027', 'AGE', 18, 5, 5, 135],
      )
      assert.equal(s.reajustadas.length, 18)
      // os mensais primeiro (pelo mês e pelo nome), o anual no fim
      assert.equal(s.reajustadas[0].tipo, 'mensal')
      assert.equal(s.reajustadas[0].competencia, '2027-10-01')
      assert.equal(s.reajustadas.at(-1)?.tipo, 'anual')
      // rodar de novo: nada a reajustar (recusado, nada gravado)
      await assert.rejects(m.reajustar(m.tesouraria, '2027-10-01', '2027-10-01'), recusado(/nada a reajustar/i))
      assert.equal((await m.db.query('select 1 from public.reajustes_cobrancas')).rows.length, 1)
    })

    it('R4: recusado o comprovante, a cobrança volta para o aviso, e o reajuste seguinte pega só ela', async () => {
      const m = await montar()
      await m.lancarValorNovo()
      await m.reajustar(m.tesouraria, '2027-10-01', '2027-10-01')
      await m.db.query("update public.informes_pagamento set situacao = 'recusado', motivo_recusa = 'De mentira.' where id = $1", [m.informe])
      const g = grupoDe(await m.situacaoEm(m.tesouraria, 2027, '2027-09-30'), '2027-10-01')
      assert.equal(g.pendentes, 1)
      assert.equal(g.a_conferir, 0)
      const r = await m.reajustar(m.presidencia, '2027-10-01', '2027-10-01')
      assert.equal(r.cobrancas, 1)
      assert.equal((await m.valoresDe('Tres'))['2027-11'], 25)
      const papel = await m.db.query<{ papel: string }>('select papel from public.reajustes_cobrancas where id = $1', [r.id])
      assert.equal(papel.rows[0].papel, 'presidência')
    })

    it('a partir de um mês depois da vigência (a assembleia decidiu assim): os meses de antes ficam e não voltam ao aviso', async () => {
      const m = await montar()
      await m.lancarValorNovo()
      const p = await m.previa(m.tesouraria, '2027-10-01', '2027-12-01')
      // dezembro a março: 4 do presidente, 4 do Um, 4 do Tres, e os 2 anuais com 4 meses novos (8 no antigo)
      assert.equal(p.cobrancas, 4 + 4 + 4 + 2)
      assert.deepEqual(
        p.anuais.map((a) => [num(a.valor_antes), num(a.valor_depois), a.meses_antigos, a.meses_novos]),
        [
          [302.5, 320.83, 7, 4],
          [201.67, 220.0, 7, 4],
        ],
      )
      await m.reajustar(m.tesouraria, '2027-10-01', '2027-12-01')
      const um = await m.valoresDe('Um')
      assert.deepEqual([um['2027-10'], um['2027-11'], um['2027-12']], [20, 20, 25])
      const g = grupoDe(await m.situacaoEm(m.tesouraria, 2027, '2027-12-02'), '2027-10-01')
      assert.equal(g.a_partir_de, '2027-12-01')
      assert.equal(g.pendentes, 0)
    })

    it('as recusas: antes da vigência, fora do primeiro dia do mês, nada a reajustar no exercício, sem valor lançado nessa vigência', async () => {
      const m = await montar()
      await m.lancarValorNovo()
      await assert.rejects(m.reajustar(m.tesouraria, '2027-10-01', '2027-09-01'), recusado(/antes de outubro de 2027/))
      await assert.rejects(m.previa(m.tesouraria, '2027-10-01', '2027-09-01'), recusado(/antes de outubro de 2027/))
      await assert.rejects(m.reajustar(m.tesouraria, '2027-10-01', '2027-10-15'), recusado(/primeiro dia/))
      // o reajuste é do exercício do mês escolhido (o I4 do portão): abril de 2028 é do exercício 2028, que não nasceu
      await assert.rejects(m.reajustar(m.tesouraria, '2027-10-01', '2028-04-01'), recusado(/nada a reajustar/))
      await assert.rejects(m.reajustar(m.tesouraria, '2027-11-01', '2027-11-01'), recusado(/Não há valor lançado/))
      await assert.rejects(m.reajustar(m.tesouraria, null as unknown as string, '2027-11-01'), recusado(/Escolha/))
      assert.equal((await m.db.query('select 1 from public.reajustes_cobrancas')).rows.length, 0)
      assert.equal((await m.valoresDe('Um'))['2027-12'], 20)
    })
  })

  describe('dois valores novos no mesmo exercício', () => {
    it('em ordem: o anual já reajustado usa o anual do reajuste anterior nos meses que faltam', async () => {
      const m = await montar()
      await m.lancarValorNovo()
      await m.lancarValorNovo({
        desde: '2028-01-01',
        valores: [
          ['presidente_igreja', 'mensal', 40],
          ['presidente_igreja', 'anual', 420],
        ],
      })
      const s = await m.situacaoEm(m.tesouraria, 2027, '2027-09-30')
      // outubro a dezembro no de outubro; janeiro a março do presidente no de janeiro
      assert.equal(grupoDe(s, '2027-10-01').pendentes, 3 + 6 + 4 + 2)
      assert.equal(grupoDe(s, '2028-01-01').pendentes, 3 + 1)
      await m.reajustar(m.tesouraria, '2027-10-01', '2027-10-01')
      // o anual do presidente: só outubro a dezembro no de outubro (janeiro em diante é do valor de janeiro)
      // 302,50 - 302,50 x 3/11 + 385 x 3/12 = 316,25
      assert.equal((await m.valoresDe('AnualPresidente', 'anual'))['2027-05'], 316.25)
      const presidente = await m.valoresDe('Presidente')
      assert.deepEqual([presidente['2027-12'], presidente['2028-01']], [35, 30])
      await m.reajustar(m.tesouraria, '2028-01-01', '2028-01-01')
      const depois = await m.valoresDe('Presidente')
      assert.deepEqual([depois['2027-12'], depois['2028-01'], depois['2028-03']], [35, 40, 40])
      // 330,00 - 385 x 3/12 + 420 x 3/12 = 338,75
      assert.equal((await m.valoresDe('AnualPresidente', 'anual'))['2027-05'], 338.75)
      // o anual dos demais não tem valor novo em janeiro: fica
      assert.equal((await m.valoresDe('AnualDemais', 'anual'))['2027-05'], 229.17)
    })

    it('fora de ordem dá o mesmo: cada reajuste só mexe nos meses do seu valor', async () => {
      const m = await montar()
      await m.lancarValorNovo()
      await m.lancarValorNovo({ desde: '2028-01-01', valores: [['presidente_igreja', 'anual', 420]] })
      const deJaneiro = await m.reajustar(m.tesouraria, '2028-01-01', '2028-01-01')
      assert.equal(deJaneiro.cobrancas, 1)
      // 302,50 - 302,50 x 3/11 + 420 x 3/12 = 325,00
      assert.equal((await m.valoresDe('AnualPresidente', 'anual'))['2027-05'], 325)
      const p = await m.previa(m.tesouraria, '2027-10-01', '2027-10-01')
      assert.deepEqual(
        p.anuais.map((a) => [num(a.valor_antes), num(a.valor_depois), a.meses_antigos, a.meses_novos]),
        [
          [325, 338.75, 8, 3],
          [201.67, 229.17, 5, 6],
        ],
      )
      await m.reajustar(m.tesouraria, '2027-10-01', '2027-10-01')
      // 325,00 - 302,50 x 3/11 + 385 x 3/12 = 338,75: o mesmo da ordem certa
      assert.equal((await m.valoresDe('AnualPresidente', 'anual'))['2027-05'], 338.75)
      // o mensal do presidente: outubro a março no de outubro (não há mensal novo em janeiro)
      const presidente = await m.valoresDe('Presidente')
      assert.deepEqual([presidente['2027-10'], presidente['2028-03']], [35, 35])
    })
  })

  // As correções do portão de 10/12/2026: o plano anual é sempre a soma, mês a mês, de 1/12 do anual que cada mês vale
  // (B1, I2 e I3), o reajuste alcança o exercício que já nasceu (I4), o desligado fica de fora (I5, o presidente em
  // 10/12/2026) e o anual que nasce depois do reajuste já nasce no valor novo (I1)
  describe('o anual mês a mês, em qualquer ordem (o portão de 10/12/2026)', () => {
    it('B1: o 2º valor lançado DEPOIS do 1º reajuste: 5 x 330/12 + 3 x 385/12 + 3 x 420/12 = 338,75, como na outra ordem', async () => {
      const m = await montar()
      await m.lancarValorNovo()
      await m.reajustar(m.tesouraria, '2027-10-01', '2027-10-01')
      assert.equal(await anualDe(m, 'AnualPresidente'), 330)
      // só depois, a 2ª assembleia lança o valor de janeiro (só o presidente)
      await m.lancarValorNovo({
        desde: '2028-01-01',
        valores: [
          ['presidente_igreja', 'mensal', 40],
          ['presidente_igreja', 'anual', 420],
        ],
      })
      const s = await m.situacaoEm(m.tesouraria, 2027, '2027-12-15')
      assert.equal(grupoDe(s, '2027-10-01').pendentes, 0)
      assert.equal(grupoDe(s, '2028-01-01').pendentes, 3 + 1)
      assert.deepEqual(anuaisDaPrevia(await m.previa(m.tesouraria, '2028-01-01', '2028-01-01')), [[330, 338.75, 8, 3]])
      await m.reajustar(m.tesouraria, '2028-01-01', '2028-01-01')
      assert.equal(await anualDe(m, 'AnualPresidente'), 338.75)
      assert.equal(await anualDe(m, 'AnualDemais'), 229.17)
      // nada mais a reajustar, em nenhum dos dois
      const depois = await m.situacaoEm(m.tesouraria, 2027, '2027-12-15')
      assert.deepEqual([grupoDe(depois, '2027-10-01').pendentes, grupoDe(depois, '2028-01-01').pendentes], [0, 0])
    })

    it('B1: o valor novo desde o 1º mês do anual e, depois, outro desde outubro: 5 x 385/12 + 6 x 420/12 = 370,42', async () => {
      const m = await montar()
      await m.lancarValorNovo({ desde: '2027-05-01', valores: [['presidente_igreja', 'mensal', 35], ['presidente_igreja', 'anual', 385]] })
      await m.reajustar(m.tesouraria, '2027-05-01', '2027-05-01')
      assert.equal(await anualDe(m, 'AnualPresidente'), 352.92)
      await m.lancarValorNovo({ desde: '2027-10-01', valores: [['presidente_igreja', 'mensal', 40], ['presidente_igreja', 'anual', 420]] })
      assert.deepEqual(anuaisDaPrevia(await m.previa(m.tesouraria, '2027-10-01', '2027-10-01')), [[352.92, 370.42, 5, 6]])
      await m.reajustar(m.tesouraria, '2027-10-01', '2027-10-01')
      assert.equal(await anualDe(m, 'AnualPresidente'), 370.42)
      const presidente = await m.valoresDe('Presidente')
      assert.deepEqual([presidente['2027-09'], presidente['2027-10']], [35, 40])
    })

    it('I2: o valor corrigido na mesma vigência, depois do reajuste, volta ao aviso no mensal e no anual (327,50)', async () => {
      const m = await montar()
      await m.lancarValorNovo()
      await m.reajustar(m.tesouraria, '2027-10-01', '2027-10-01')
      // a tesouraria errou o valor do presidente: arquiva e lança de novo, com a mesma vigência e a mesma assembleia
      await m.db.query(
        "update public.valores_contribuicao set arquivado_em = now() where categoria = 'presidente_igreja' and vigente_desde = '2027-10-01' and arquivado_em is null",
      )
      await m.lancarValorNovo({ valores: [['presidente_igreja', 'mensal', 34], ['presidente_igreja', 'anual', 380]] })
      const g = grupoDe(await m.situacaoEm(m.tesouraria, 2027, '2027-10-02'), '2027-10-01')
      assert.deepEqual(
        g.linhas.map((l) => [l.categoria, l.tipo, l.cobrancas]),
        [
          ['presidente_igreja', 'mensal', 6],
          ['presidente_igreja', 'anual', 1],
        ],
      )
      assert.deepEqual(anuaisDaPrevia(await m.previa(m.tesouraria, '2027-10-01', '2027-10-01')), [[330, 327.5, 5, 6]])
      await m.reajustar(m.tesouraria, '2027-10-01', '2027-10-01')
      assert.equal(await anualDe(m, 'AnualPresidente'), 327.5)
      assert.equal((await m.valoresDe('Presidente'))['2027-10'], 34)
      // o grupo de abril não conta o mesmo anual de novo
      assert.equal(grupoDe(await m.situacaoEm(m.tesouraria, 2027, '2027-10-02'), '2027-04-01').pendentes, 0)
    })

    it('I3: o mesmo valor reajustado de novo a partir de um mês anterior leva o anual junto (330,00)', async () => {
      const m = await montar()
      await m.lancarValorNovo()
      await m.reajustar(m.tesouraria, '2027-10-01', '2027-12-01')
      assert.equal(await anualDe(m, 'AnualPresidente'), 320.83)
      const p = await m.previa(m.tesouraria, '2027-10-01', '2027-10-01')
      assert.deepEqual(anuaisDaPrevia(p), [
        [320.83, 330, 5, 6],
        [220, 229.17, 5, 6],
      ])
      await m.reajustar(m.tesouraria, '2027-10-01', '2027-10-01')
      assert.equal(await anualDe(m, 'AnualPresidente'), 330)
      assert.equal(await anualDe(m, 'AnualDemais'), 229.17)
      const um = await m.valoresDe('Um')
      assert.deepEqual([um['2027-10'], um['2027-11']], [25, 25])
      const g = grupoDe(await m.situacaoEm(m.tesouraria, 2027, '2027-12-02'), '2027-10-01')
      assert.deepEqual([g.a_partir_de, g.pendentes], ['2027-10-01', 0])
    })

    it('I4: o valor com vigência no exercício anterior, lançado depois de o exercício novo nascer, aparece e é reajustado nele', async () => {
      const m = await montar()
      // o relógio do PGlite é o de hoje: a liberação passa a constar de antes, só para a geração de 2028 rodar
      await m.db.query("update public.config_financeiro set cobranca_automatica_desde = '2026-12-01' where id")
      await m.comoQuem(m.tesouraria, () => m.db.query('select interno.gerar_cobrancas(2028)'))
      // a AGE de 20/02/2028 muda o valor desde 01/03/2028; a tesouraria lança depois de 2028 nascer
      await m.lancarValorNovo({ desde: '2028-03-01' })
      const s2028 = await m.situacaoEm(m.tesouraria, 2028, '2028-04-05')
      const g = grupoDe(s2028, '2028-03-01')
      assert.deepEqual([g.primeiro_mes, g.a_partir_de], ['2028-03-01', '2028-04-01'])
      // as mensalidades de 2028 dos 6 que pagam (12 x 4 dos demais e 12 x 2 dos presidentes: o plano anual era de 2027)
      assert.equal(g.pendentes, 12 * 6)
      // no exercício 2027, só março de 2028
      assert.equal(grupoDe(await m.situacaoEm(m.tesouraria, 2027, '2028-04-05'), '2028-03-01').pendentes, 3 + 2)
      const r = await m.reajustar(m.tesouraria, '2028-03-01', '2028-04-01')
      assert.equal(r.cobrancas, 12 * 6)
      const exercicio = await m.db.query<{ exercicio: number }>('select exercicio from public.reajustes_cobrancas where id = $1', [r.id])
      assert.equal(exercicio.rows[0].exercicio, 2028)
      const um = await m.valoresDe('Um')
      assert.deepEqual([um['2028-03'], um['2028-04'], um['2029-03']], [20, 25, 25])
      const depois = await m.situacaoEm(m.tesouraria, 2028, '2028-04-05')
      assert.equal(grupoDe(depois, '2028-03-01').pendentes, 0)
      assert.equal(depois.reajustes.length, 1)
      // o de 2027 continua com o seu (março de 2028)
      assert.equal((await m.reajustar(m.tesouraria, '2028-03-01', '2028-03-01')).cobrancas, 3 + 2)
      assert.equal((await m.valoresDe('Um'))['2028-03'], 25)
    })

    it('I5 (o presidente, 10/12/2026): o desligado e o falecido ficam de fora: as cobranças não mudam e não há aviso', async () => {
      const m = await montar()
      await m.db.query("update public.associados set situacao = 'desligado' where pessoa_id = $1", [m.pessoa.Um])
      await m.db.query("update public.associados set situacao = 'falecido' where pessoa_id = $1", [m.pessoa.Presidente])
      // o desligado continua com as cobranças em aberto (a regra de antes): elas só não são reajustadas
      const abertasDoUm = await m.db.query("select 1 from public.cobrancas where pessoa_id = $1 and situacao = 'aberta' and arquivado_em is null", [m.pessoa.Um])
      assert.equal(abertasDoUm.rows.length, 11)
      await m.lancarValorNovo()
      // o Tres (dezembro a março; novembro a conferir) e os 2 anuais
      const g = grupoDe(await m.situacaoEm(m.tesouraria, 2027, '2027-09-30'), '2027-10-01')
      assert.deepEqual([g.pendentes, g.associados], [4 + 2, 3])
      const p = await m.previa(m.tesouraria, '2027-10-01', '2027-10-01')
      assert.deepEqual([p.cobrancas, p.associados], [4 + 2, 3])
      const r = await m.reajustar(m.tesouraria, '2027-10-01', '2027-10-01')
      assert.deepEqual([r.cobrancas, r.associados, r.avisados], [4 + 2, 3, 3])
      assert.equal((await m.valoresDe('Um'))['2027-12'], 20)
      const avisos = await m.db.query(
        "select 1 from public.notificacoes where pessoa_id = any($1::uuid[]) and chave like 'reajuste:%'",
        [[m.pessoa.Um, m.pessoa.Presidente]],
      )
      assert.equal(avisos.rows.length, 0)
    })

    it('I1: o anual que nasce depois do reajuste (a troca de plano e o associado novo) já nasce no valor novo', async () => {
      const m = await montar()
      await m.lancarValorNovo()
      await m.reajustar(m.tesouraria, '2027-10-01', '2027-10-01')
      // o Um troca o mensal pelo anual: 5 x 220/12 + 6 x 275/12 = 229,17
      await m.comoQuem(m.tesouraria, () => m.db.query("select interno.escolher_plano($1, 2027, 'anual')", [m.pessoa.Um]))
      assert.equal(await anualDe(m, 'Um'), 229.17)
      // o associado novo, cadastrado em 05/11/2027 com o plano anual: novembro a março no valor novo, 5 x 275/12
      await m.associar('Novo', { anual: true, cadastro: '2027-11-05' })
      await m.db.query("select interno.gerar_cobrancas_pessoa($1, 2027, '2027-11-06')", [m.pessoa.Novo])
      const novo = await m.db.query<{ competencia: string; valor: string }>(
        "select to_char(competencia, 'YYYY-MM') as competencia, valor from public.cobrancas where pessoa_id = $1 and tipo = 'anual'",
        [m.pessoa.Novo],
      )
      assert.deepEqual(novo.rows.map((c) => [c.competencia, num(c.valor)]), [['2027-11', 114.58]])
      // e o aviso não volta por eles
      const g = grupoDe(await m.situacaoEm(m.tesouraria, 2027, '2027-11-06'), '2027-10-01')
      assert.equal(g.pendentes, 0)
    })

    it('M1 (#144): com o valor novo ainda sem a assembleia, quem chega nasce no aprovado; informada, o reajuste leva todos', async () => {
      const m = await montar()
      await m.lancarValorNovo({ semAssembleia: true })
      await m.associar('Novo', { cadastro: '2027-11-05' })
      await m.associar('NovoAnual', { anual: true, cadastro: '2027-11-05' })
      await m.db.query("select interno.rodar_cobrancas('2027-11-06 06:00:00+00')")
      const valorDe = async (nome: string, tipo?: string) => (await m.valoresDe(nome, tipo))['2027-11']
      // novembro a março: 20,00 por mês; no anual, 5 x 220/12
      assert.deepEqual([await valorDe('Novo'), await valorDe('NovoAnual', 'anual')], [20, 91.67])
      // o aviso conta os dois com os outros e continua travado
      const antes = grupoDe(await m.situacaoEm(m.tesouraria, 2027, '2027-11-06'), '2027-10-01')
      assert.deepEqual([antes.sem_assembleia, antes.pendentes], [true, 18 + 5 + 1])
      await m.comoQuem(m.tesouraria, () =>
        m.db.query(
          `select interno.informar_assembleia_dos_valores(
             (select array_agg(id) from public.valores_contribuicao where vigente_desde = '2027-10-01' and arquivado_em is null),
             '2027-09-28', '05/2027', '2027-11-07')`,
        ),
      )
      assert.equal((await m.reajustar(m.tesouraria, '2027-10-01', '2027-10-01')).cobrancas, 18 + 5 + 1)
      // 25,00 por mês; no anual, 5 x 275/12
      assert.deepEqual([await valorDe('Novo'), await valorDe('NovoAnual', 'anual')], [25, 114.58])
      assert.equal(grupoDe(await m.situacaoEm(m.tesouraria, 2027, '2027-11-07'), '2027-10-01').pendentes, 0)
    })

    // o M1 do portão da #144 (15/12/2026): o reajuste e o aviso pela mesma regra da geração
    it('com um valor mais novo ainda sem a assembleia, o reajuste aprovado leva todos os meses até março, como quem nasce agora', async () => {
      const m = await montar()
      await m.lancarValorNovo()
      const pago = await m.cobranca('Um', 'mensal', '2028-02-01')
      await m.comoQuem(m.tesouraria, () => m.db.query("select public.registrar_pagamento($1, current_date, 20, 'PIX', null)", [pago.id]))
      const foraSemJaneiro = (await m.previa(m.tesouraria, '2027-10-01', '2027-10-01')).ficam_de_fora
      await m.lancarValorNovo({
        desde: '2028-01-01',
        semAssembleia: true,
        valores: [['presidente_igreja', 'mensal', 40], ['presidente_igreja', 'anual', 420], ['nao_presidente', 'mensal', 28], ['nao_presidente', 'anual', 300]],
      })
      const pendentes = async () => {
        const s = await m.situacaoEm(m.tesouraria, 2027, '2027-11-06')
        return ['2027-10-01', '2028-01-01'].map((desde) => [grupoDe(s, desde).sem_assembleia, grupoDe(s, desde).pendentes])
      }
      // outubro conta todos (menos o fevereiro pago do Um); janeiro espera a assembleia: 3 meses do Presidente, do Dois e
      // do Tres e 2 do Um, e os dois anuais
      const [outubro, janeiro] = await pendentes()
      assert.deepEqual([outubro, janeiro[0]], [[false, 17], true])
      assert.ok((janeiro[1] as number) > 0)
      assert.deepEqual((await m.previa(m.tesouraria, '2027-10-01', '2027-10-01')).ficam_de_fora, foraSemJaneiro)
      await m.reajustar(m.tesouraria, '2027-10-01', '2027-10-01')
      await m.associar('Novo', { cadastro: '2027-11-05' })
      await m.db.query("select interno.rodar_cobrancas('2027-11-06 06:00:00+00')")
      // o mesmo mês, o mesmo valor: quem já estava e quem chegou
      assert.deepEqual([(await m.valoresDe('Um'))['2028-03'], (await m.valoresDe('Novo'))['2028-03'], (await m.valoresDe('Presidente'))['2028-03']], [25, 25, 35])
      assert.deepEqual([await anualDe(m, 'AnualPresidente'), await anualDe(m, 'AnualDemais')], [330, 229.17])
      assert.deepEqual((await pendentes())[0], [false, 0])
      // aprovado janeiro, mas só a partir de fevereiro: janeiro continua no reajuste de outubro
      await m.comoQuem(m.tesouraria, () =>
        m.db.query(
          `select interno.informar_assembleia_dos_valores(
             (select array_agg(id) from public.valores_contribuicao where vigente_desde = '2028-01-01' and arquivado_em is null),
             '2027-12-20', '06/2027', '2027-12-21')`,
        ),
      )
      await m.reajustar(m.tesouraria, '2028-01-01', '2028-02-01')
      const presidente = await m.valoresDe('Presidente')
      assert.deepEqual([presidente['2027-12'], presidente['2028-01'], presidente['2028-02']], [35, 35, 40])
      // 5 x 330/12 + 4 x 385/12 + 2 x 420/12
      assert.equal(await anualDe(m, 'AnualPresidente'), 335.83)
    })

    it('o anual de um exercício sem valor novo no meio continua o de sempre (11/12 de 330,00 = 302,50)', async () => {
      const m = await montar()
      assert.equal(await anualDe(m, 'AnualPresidente'), 302.5)
      assert.equal(await anualDe(m, 'AnualDemais'), 201.67)
    })

    // n1 da reconferência (14/12/2026): a conta pela história nas sequências que nenhum teste tinha
    it('o valor de outubro reajustado, corrigido e reajustado de novo; só depois o de janeiro: vale o ÚLTIMO reajuste de outubro (337,50)', async () => {
      const m = await montar()
      await m.lancarValorNovo()
      await m.reajustar(m.tesouraria, '2027-10-01', '2027-10-01')
      await corrigirOutubroDoPresidente(m)
      await m.reajustar(m.tesouraria, '2027-10-01', '2027-10-01')
      // 5 x 330/12 + 6 x 380/12
      assert.equal(await anualDe(m, 'AnualPresidente'), 327.5)
      await lancarJaneiro(m)
      await m.reajustar(m.tesouraria, '2028-01-01', '2028-01-01')
      // 5 x 330/12 + 3 x 380/12 + 3 x 420/12 (com o primeiro reajuste de outubro, e não o último, daria 338,75)
      assert.equal(await anualDe(m, 'AnualPresidente'), 337.5)
    })

    it('três valores do presidente (outubro, dezembro e fevereiro) reajustados de trás para a frente: cada mês pelo valor da sua época (340,00)', async () => {
      const m = await montar()
      await m.lancarValorNovo()
      await m.lancarValorNovo({ desde: '2027-12-01', valores: [['presidente_igreja', 'mensal', 37], ['presidente_igreja', 'anual', 400]] })
      await m.lancarValorNovo({ desde: '2028-02-01', valores: [['presidente_igreja', 'mensal', 41], ['presidente_igreja', 'anual', 430]] })
      await m.reajustar(m.tesouraria, '2028-02-01', '2028-02-01')
      await m.reajustar(m.tesouraria, '2027-12-01', '2027-12-01')
      await m.reajustar(m.tesouraria, '2027-10-01', '2027-10-01')
      // 5 x 330/12 + 2 x 385/12 + 2 x 400/12 + 2 x 430/12 (sem olhar o valor da época de cada reajuste, daria 335,00)
      assert.equal(await anualDe(m, 'AnualPresidente'), 340)
      const presidente = await m.valoresDe('Presidente')
      assert.deepEqual([presidente['2027-11'], presidente['2028-01'], presidente['2028-03']], [35, 37, 41])
    })

    it('o valor de outubro corrigido e ainda NÃO reajustado quando o de janeiro é reajustado: o que o 1º reajuste deu fica (338,75), e o aviso pede a correção (337,50)', async () => {
      const m = await montar()
      await m.lancarValorNovo()
      await m.reajustar(m.tesouraria, '2027-10-01', '2027-10-01')
      await corrigirOutubroDoPresidente(m)
      await lancarJaneiro(m)
      await m.reajustar(m.tesouraria, '2028-01-01', '2028-01-01')
      // 5 x 330/12 + 3 x 385/12 + 3 x 420/12 (sem o valor arquivado depois do reajuste, daria 325,00)
      assert.equal(await anualDe(m, 'AnualPresidente'), 338.75)
      const g = grupoDe(await m.situacaoEm(m.tesouraria, 2027, '2028-01-05'), '2027-10-01')
      assert.deepEqual(
        g.linhas.map((l) => [l.categoria, l.tipo, l.cobrancas]),
        [
          ['presidente_igreja', 'mensal', 3],
          ['presidente_igreja', 'anual', 1],
        ],
      )
      await m.reajustar(m.tesouraria, '2027-10-01', '2027-10-01')
      // 5 x 330/12 + 3 x 380/12 + 3 x 420/12
      assert.equal(await anualDe(m, 'AnualPresidente'), 337.5)
    })
  })

  // N1 e N3 da reconferência (14/12/2026): o anual da troca com um buraco no meio. O Tres pagou outubro adiantado e
  // mandou o comprovante de novembro: ao trocar pelo anual, outubro e novembro continuam mensalidades, e o anual
  // substitui só maio a setembro e dezembro a março (9 meses). Ele vale por ESSES meses, ao nascer e em todo reajuste.
  describe('o anual da troca com um buraco no meio vale só pelos meses que substitui (a reconferência de 14/12/2026)', () => {
    it('N1: troca e, depois, o valor de outubro: só dezembro a março mudam, (5 x 220 + 4 x 275)/12 = 183,33', async () => {
      const m = await montar()
      await trocarParaAnual(m, 'Tres')
      assert.equal(await anualDe(m, 'Tres'), 165)
      await m.lancarValorNovo()
      // o Tres: 5 meses no valor antigo (maio a setembro) e 4 no novo (dezembro a março)
      assert.deepEqual(anuaisDaPrevia(await m.previa(m.tesouraria, '2027-10-01', '2027-10-01')), [
        [302.5, 330, 5, 6],
        [201.67, 229.17, 5, 6],
        [165, 183.33, 5, 4],
      ])
      await m.reajustar(m.tesouraria, '2027-10-01', '2027-10-01')
      assert.equal(await anualDe(m, 'Tres'), 183.33)
      // outubro (pago) e novembro (a conferir) continuam mensalidades
      const tres = await m.valoresDe('Tres')
      assert.deepEqual([tres['2027-10'], tres['2027-11']], [20, 20])
      assert.equal(grupoDe(await m.situacaoEm(m.tesouraria, 2027, '2027-10-05'), '2027-10-01').pendentes, 0)
    })

    it('N1: troca e, depois, o valor de janeiro: (6 x 220 + 3 x 300)/12 = 185,00, com 6 meses no antigo e 3 no novo', async () => {
      const m = await montar()
      await trocarParaAnual(m, 'Tres')
      await lancarJaneiro(m)
      assert.deepEqual(anuaisDaPrevia(await m.previa(m.tesouraria, '2028-01-01', '2028-01-01')), [
        [302.5, 325, 8, 3],
        [201.67, 221.67, 8, 3],
        [165, 185, 6, 3],
      ])
      await m.reajustar(m.tesouraria, '2028-01-01', '2028-01-01')
      assert.equal(await anualDe(m, 'Tres'), 185)
    })

    it('N3: o valor de janeiro já reajustado e, depois, a troca: nasce em (6 x 220 + 3 x 300)/12 = 185,00, e nada fica a reajustar', async () => {
      const m = await montar()
      await lancarJaneiro(m)
      await m.reajustar(m.tesouraria, '2028-01-01', '2028-01-01')
      await trocarParaAnual(m, 'Tres')
      const anual = await m.db.query<{ valor: string; observacao: string }>(
        "select valor, observacao from public.cobrancas where pessoa_id = $1 and tipo = 'anual' and arquivado_em is null",
        [m.pessoa.Tres],
      )
      assert.deepEqual(
        anual.rows.map((c) => [num(c.valor), c.observacao]),
        [[185, 'Anual proporcional: 9 meses (até março).']],
      )
      // sem buraco (o Um): maio a março seguidos, (8 x 220 + 3 x 300)/12 = 221,67
      await trocarParaAnual(m, 'Um')
      assert.equal(await anualDe(m, 'Um'), 221.67)
      const s = await m.situacaoEm(m.tesouraria, 2027, '2028-01-05')
      assert.deepEqual([grupoDe(s, '2027-04-01').pendentes, grupoDe(s, '2028-01-01').pendentes], [0, 0])
    })

    it('o valor de outubro já reajustado, a troca (nasce em 183,33) e, depois, o de janeiro: (5 x 220 + 1 x 275 + 3 x 300)/12 = 189,58', async () => {
      const m = await montar()
      await m.lancarValorNovo()
      await m.reajustar(m.tesouraria, '2027-10-01', '2027-10-01')
      await trocarParaAnual(m, 'Tres')
      assert.equal(await anualDe(m, 'Tres'), 183.33)
      await lancarJaneiro(m)
      assert.deepEqual(anuaisDaPrevia(await m.previa(m.tesouraria, '2028-01-01', '2028-01-01')), [
        [330, 338.75, 8, 3],
        [229.17, 235.42, 8, 3],
        [183.33, 189.58, 6, 3],
      ])
      await m.reajustar(m.tesouraria, '2028-01-01', '2028-01-01')
      assert.equal(await anualDe(m, 'Tres'), 189.58)
    })

    it('o anual em aberto de antes desta migração recebe os meses que substituiu (com o buraco, ou do 1º mês a março)', async () => {
      const m = await montar({ antesDe: '20261210090000' })
      await trocarParaAnual(m, 'Tres')
      assert.equal(await anualDe(m, 'Tres'), 165)
      // o Um trocou pelo anual e voltou ao mensal (outubro foi trocado uma vez e refeito); depois a tesouraria cancelou
      // outubro (um mês dispensado) e ele trocou de novo: o anual de agora não substituiu outubro
      const anualAbertoDe = async (nome: string) =>
        num(
          (
            await m.db.query<{ v: string }>(
              "select valor as v from public.cobrancas where pessoa_id = $1 and tipo = 'anual' and situacao = 'aberta' and arquivado_em is null",
              [m.pessoa[nome]],
            )
          ).rows[0].v,
        )
      await trocarParaAnual(m, 'Um')
      await m.comoQuem(m.tesouraria, () => m.db.query("select interno.escolher_plano($1, 2027, 'mensal')", [m.pessoa.Um]))
      const outubroDoUm = await m.db.query<{ id: string }>(
        "select id from public.cobrancas where pessoa_id = $1 and tipo = 'mensal' and competencia = '2027-10-01' and situacao = 'aberta'",
        [m.pessoa.Um],
      )
      await m.comoQuem(m.tesouraria, () =>
        m.db.query('select interno.cancelar_cobranca($1, $2)', [outubroDoUm.rows[0].id, 'Mês dispensado (de mentira).']),
      )
      await trocarParaAnual(m, 'Um')
      assert.equal(await anualAbertoDe('Um'), 183.33)
      await aplicarMigracao(m.db, '20261210090000')
      assert.deepEqual(await mesesGuardados(m, 'Tres'), ['2027-05', '2027-06', '2027-07', '2027-08', '2027-09', '2027-12', '2028-01', '2028-02', '2028-03'])
      assert.deepEqual(await mesesGuardados(m, 'Um'), ['2027-05', '2027-06', '2027-07', '2027-08', '2027-09', '2027-11', '2027-12', '2028-01', '2028-02', '2028-03'])
      await m.lancarValorNovo()
      await m.reajustar(m.tesouraria, '2027-10-01', '2027-10-01')
      assert.equal(await anualDe(m, 'Tres'), 183.33)
      // o Um: (5 x 220 + 5 x 275)/12 = 206,25, sem o outubro dispensado
      assert.equal(await anualAbertoDe('Um'), 206.25)
      // o anual da liberação (sem buraco): maio a março, (5 x 220 + 6 x 275)/12
      assert.equal(await anualDe(m, 'AnualDemais'), 229.17)
      // o outubro cancelado sem o motivo gravado (de antes da coluna cancelada_como) conta como o dispensado à mão: fora
      await m.db.query('update public.cobrancas set cancelada_como = null where id = $1', [outubroDoUm.rows[0].id])
      const pelaHistoria = await m.db.query<{ meses: number; outubro: boolean }>(
        `select cardinality(h.meses) as meses, '2027-10-01' = any (h.meses) as outubro
           from public.cobrancas c cross join lateral interno.meses_do_anual_pela_historia(c) h (meses)
          where c.pessoa_id = $1 and c.tipo = 'anual' and c.situacao = 'aberta' and c.arquivado_em is null`,
        [m.pessoa.Um],
      )
      assert.deepEqual(pelaHistoria.rows, [{ meses: 10, outubro: false }])
    })

    it('o mês com uma mensalidade cancelada pela jubilação e outra trocada pelo plano entra no anual de antes da migração (229,17); o que só foi cancelado, não', async () => {
      const m = await montar({ antesDe: '20261210090000' })
      // o Um: outubro cancelado como na jubilação; desfeita a jubilação, a geração refaz outubro, e a troca leva os 11 meses
      await m.db.query(
        "update public.cobrancas set situacao = 'cancelada', cancelada_como = 'jubilado', observacao = 'Jubilado (de mentira).' where pessoa_id = $1 and tipo = 'mensal' and competencia = '2027-10-01'",
        [m.pessoa.Um],
      )
      await m.db.query('select interno.gerar_cobrancas_pessoa($1, 2027)', [m.pessoa.Um])
      await trocarParaAnual(m, 'Um')
      assert.equal(await anualDe(m, 'Um'), 201.67)
      // o Presidente: outubro cancelado pela jubilação e NÃO refeito; a troca leva só os outros 10 meses
      await m.db.query(
        "update public.cobrancas set situacao = 'cancelada', cancelada_como = 'jubilado', observacao = 'Jubilado (de mentira).' where pessoa_id = $1 and tipo = 'mensal' and competencia = '2027-10-01'",
        [m.pessoa.Presidente],
      )
      await trocarParaAnual(m, 'Presidente')
      assert.equal(await anualDe(m, 'Presidente'), 275)
      await aplicarMigracao(m.db, '20261210090000')
      assert.equal((await mesesGuardados(m, 'Um')).length, 11)
      const doPresidente = await mesesGuardados(m, 'Presidente')
      assert.deepEqual([doPresidente.length, doPresidente.includes('2027-10')], [10, false])
      await m.lancarValorNovo()
      await m.reajustar(m.tesouraria, '2027-10-01', '2027-10-01')
      assert.equal(await anualDe(m, 'Um'), 229.17)
      // o Presidente: (5 x 330 + 5 x 385)/12 = 297,92, sem outubro
      assert.equal(await anualDe(m, 'Presidente'), 297.92)
    })

    it('o anual pago antes da migração e estornado depois conta só os meses que substituiu (183,33)', async () => {
      const m = await montar({ antesDe: '20261210090000' })
      await trocarParaAnual(m, 'Tres')
      const anual = await m.cobranca('Tres', 'anual')
      await m.comoQuem(m.tesouraria, () => m.db.query("select public.registrar_pagamento($1, current_date, 165, 'PIX', null)", [anual.id]))
      await aplicarMigracao(m.db, '20261210090000')
      // o estorno (o PIX devolvido) reabre o anual: ele substitui maio a setembro e dezembro a março, não outubro e novembro
      const lancamento = (await m.db.query<{ id: string }>('select id from public.lancamentos where cobranca_id = $1', [anual.id])).rows[0].id
      await m.comoQuem(m.tesouraria, () => m.db.query("select public.cancelar_lancamento($1, 'PIX devolvido (de mentira)')", [lancamento]))
      assert.equal((await m.cobranca('Tres', 'anual')).situacao, 'aberta')
      await m.lancarValorNovo()
      assert.deepEqual(anuaisDaPrevia(await m.previa(m.tesouraria, '2027-10-01', '2027-10-01')), [
        [302.5, 330, 5, 6],
        [201.67, 229.17, 5, 6],
        [165, 183.33, 5, 4],
      ])
      await m.reajustar(m.tesouraria, '2027-10-01', '2027-10-01')
      assert.equal(await anualDe(m, 'Tres'), 183.33)
    })
  })

  describe('o associado (Minhas mensalidades)', () => {
    it('vê o "era" de cada cobrança sua e o aviso do reajuste; nada dos outros', async () => {
      const m = await montar()
      await m.lancarValorNovo()
      await m.reajustar(m.tesouraria, '2027-10-01', '2027-10-01')
      const usuarioDoUm = await criarUsuario(m.db, 'um.reajuste@teste.local', 'Ministro Um de Teste')
      // o login passa a ser o do Ministro Um (a pessoa que o login criou fica sem ele)
      await m.db.query('update public.pessoas set usuario_id = null where usuario_id = $1', [usuarioDoUm])
      await m.db.query('update public.pessoas set usuario_id = $1 where id = $2', [usuarioDoUm, m.pessoa.Um])
      const meus = await como(m.db, usuarioDoUm, () =>
        m.db.query<{
          r: {
            cobrancas: Record<string, number>
            ultimo: { tipo: string; valor: number; a_partir_de: string; aprovado_em_assembleia: string; assembleia: string; aviso: string | null; avisado_em: string | null } | null
          }
        }>('select public.meus_reajustes(2027) as r'),
      )
      const r = meus.rows[0].r
      const outubro = (await m.cobranca('Um', 'mensal', '2027-10-01')).id
      assert.equal(num(r.cobrancas[outubro]), 20)
      assert.equal(Object.keys(r.cobrancas).length, 6)
      assert.equal(r.ultimo?.tipo, 'mensal')
      assert.equal(num(r.ultimo?.valor), 25)
      assert.equal(r.ultimo?.a_partir_de, '2027-10-01')
      assert.equal(r.ultimo?.assembleia, 'AGE')
      assert.match(r.ultimo?.aviso ?? '', /passou a R\$\s25,00 a partir de outubro de 2027/)
      assert.ok(r.ultimo?.avisado_em)
      // o ministro sem reajuste não vê nada
      const semNada = await como(m.db, m.ministro, () => m.db.query<{ r: { cobrancas: object; ultimo: null } }>('select public.meus_reajustes(2027) as r'))
      assert.deepEqual(semNada.rows[0].r, { cobrancas: {}, ultimo: null })
    })
  })
})
