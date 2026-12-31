// Onda 1, entrega 1 (plano aprovado pelo presidente em 07/12/2026): a cobrança automática. Uma rotina diária no banco,
// às 3 h de Parauapebas, gera sozinha o que faltar no exercício (sem duplicar) e avisa a tesouraria só quando cria
// cobrança nova. O botão continua, como "Gerar agora".
//
// A espera da AGO (decisão do presidente de 07/12/2026, ~17h40): a cobrança automática ESPERA a AGO, porque a
// Assembleia pode mudar o valor das mensalidades. Nada é gerado antes da liberação, nem pela rotina nem pelo "Gerar
// agora" (falha fechada: sem a liberação, nada). A liberação é um ato da tesouraria ou da presidência, uma vez só, e vale
// do dia dela em diante (a rotina compara o dia). As respostas do presidente (rodada 41, 08/12/2026): a AGO não tem data
// fixa (pode ser no começo de abril, ou uma AGE em março), então a liberação não tem piso de data; e NENHUMA mensalidade
// nasce vencida: na liberação, a que já venceu não é gerada (liberada até 10/04, 12; liberada em 29/04/2027, abril, que
// venceu em 10/04, não nasce: 11). O anual cobre os mesmos meses (proporcional, como o de quem entra no meio; a R1 da
// rodada 42). A liberação só abre com a data da assembleia e a ata em cada valor que a cobrança vai usar (a R2 da rodada 42).
// As perguntas 3 e 4 (respostas do presidente de 09/12/2026): o botão Liberar gera as cobranças NA HORA (o mês que vence
// no dia da liberação não espera a rotina da madrugada e não nasce vencido); e o associado cadastrado DEPOIS da
// liberação, mesmo com a admissão antiga, é cobrado só a partir do cadastro, sem nenhuma mensalidade vencida.
//
// O regime especial (decisão do presidente de 07/12/2026): as mensalidades só valem desde 01/04/2027. Os testes montam
// os 9 valores como na produção (valendo desde 01/04/2027). Nada antecipado (o B5 do portão): a rotina só gera o
// exercício de hoje, nunca o seguinte.
//
// O "hoje" de cada rodada vem do parâmetro `p_agora` (um instante), como o pg_cron chamaria às 06h00 UTC (03h00 em
// Parauapebas); o da liberação, do `p_hoje` da função interna (a da API usa o dia de hoje). Dados de mentira.
// Rodar: npm test

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { before, describe, it } from 'node:test'
import type { PGlite } from '@electric-sql/pglite'
import { aplicarMigracao, CADASTRADO_HA_TEMPO, como, criarBanco, criarUsuario, darPerfil, erroComCodigo, gerarDesdeAbril } from './ambiente.ts'

/** 03h00 de Parauapebas (06h00 UTC) do dia dado: a hora da rotina. */
const madrugada = (dia: string) => `${dia} 06:00:00+00`

/** O código de erro das recusas de regra (raise ... using errcode = 'P0001'). */
const RECUSADO = 'P0001'

type Cobranca = { competencia: string; vencimento: string; tipo: string; valor: string; exercicio: number }

/**
 * O banco do teste. Na produção, a cobrança nasce SEM a liberação (nula); o ambiente dos testes a libera "desde sempre"
 * para os testes antigos do botão, e aqui ela volta ao que a produção terá até a liberação depois da AGO (ou à data dada).
 */
async function montar(opcoes: { liberadaDesde?: string; valoresSemAssembleia?: boolean } = {}) {
  const db = await criarBanco()
  await db.query('update public.config_financeiro set cobranca_automatica_desde = $1::date where id', [opcoes.liberadaDesde ?? null])
  // O regime especial, como na produção desde 07/12/2026: os mesmos 9 valores, valendo só desde 01/04/2027. Na produção
  // eles ainda não têm a assembleia; aqui, por padrão, uma assembleia (de mentira) já os aprovou e a tesouraria informou
  // a data e a ata, porque a liberação só abre assim (a R2 da rodada 42). O teste da trava usa `valoresSemAssembleia`.
  await db.query(
    `with antigos as (
      update public.valores_contribuicao set arquivado_em = now() where arquivado_em is null
      returning categoria, tipo, valor
    )
    insert into public.valores_contribuicao (categoria, tipo, valor, vigente_desde, aprovado_em_assembleia, ata, observacao)
    select categoria, tipo, valor, '2027-04-01', $1::date, $2, 'Regime especial: as mensalidades começam em abril de 2027.' from antigos`,
    opcoes.valoresSemAssembleia ? [null, null] : ['2027-03-20', 'Ata 01/2027 (de mentira)'],
  )
  const igreja = (await db.query<{ id: string }>("insert into public.igrejas (nome) values ('Igreja Fictícia da Rotina') returning id")).rows[0].id
  const pessoa: Record<string, string> = {}
  /**
   * Um associado de mentira. `cadastrado` é o instante em que ele entrou no sistema (`associados.criado_em`, que a API não
   * grava): por padrão, na carga inicial de 01/11/2026, antes de qualquer liberação dos testes (e fixo, para o teste não
   * mudar com a passagem do tempo).
   */
  const associar = async (
    nome: string,
    o: { admitido?: string | null; preside?: boolean; jubilado?: boolean; situacao?: string; cadastrado?: string } = {},
  ) => {
    pessoa[nome] = (await db.query<{ id: string }>('insert into public.pessoas (nome) values ($1) returning id', [`Ministro ${nome} de Teste`])).rows[0].id
    await db.query(
      `insert into public.associados (pessoa_id, forma_admissao, admitido_em, jubilado, situacao, criado_em)
       values ($1, 'cadastro_inicial', $2::date, $3, $4::public.situacao_associado, $5::timestamptz)`,
      [pessoa[nome], o.admitido ?? null, o.jubilado ?? false, o.situacao ?? 'ativo', o.cadastrado ?? '2026-11-01 10:00:00-03'],
    )
    await db.query('insert into public.vinculos_igreja (pessoa_id, igreja_id, funcao, pastor_presidente) values ($1, $2, $3, $4)', [
      pessoa[nome],
      igreja,
      o.preside ? null : 'Pastor auxiliar',
      o.preside ?? false,
    ])
  }
  await associar('reuniao', { admitido: '2026-12-03' })
  await associar('antigo', { admitido: '2015-03-10' })
  await associar('semData', { admitido: null })
  await associar('presidente', { admitido: '2021-06-01', preside: true })
  await associar('jubilado', { admitido: '2010-01-01', jubilado: true })
  await associar('desligado', { admitido: '2012-01-01', situacao: 'desligado' })

  const tesouraria = await criarUsuario(db, 'tes.rotina@teste.local', 'Tesouraria da Rotina')
  await darPerfil(db, tesouraria, 'tesouraria')
  const presidencia = await criarUsuario(db, 'pres.rotina@teste.local', 'Presidência da Rotina')
  await darPerfil(db, presidencia, 'presidencia')
  const admin = await criarUsuario(db, 'admin.rotina@teste.local', 'Administrador da Rotina')
  await darPerfil(db, admin, 'admin_tecnico')
  const pessoaDe = async (usuario: string) =>
    (await db.query<{ id: string }>('select id from public.pessoas where usuario_id = $1', [usuario])).rows[0].id

  const rodar = async (instante: string) =>
    (await db.query<{ n: number }>('select interno.rodar_cobrancas($1::timestamptz) as n', [instante])).rows[0].n
  /** A liberação feita por alguém num dia (a função interna, com o dia simulado; a da API usa o dia de hoje). */
  const liberarEm = async (usuario: string, dia: string) => {
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [usuario])
    try {
      return (await db.query<{ d: string }>("select to_char(interno.liberar_cobranca_automatica($1::date), 'YYYY-MM-DD') as d", [dia])).rows[0].d
    } finally {
      await db.query("select set_config('request.jwt.claim.sub', '', false)")
    }
  }
  const liberadaDesde = async () =>
    (await db.query<{ d: string | null }>("select to_char(cobranca_automatica_desde, 'YYYY-MM-DD') as d from public.config_financeiro where id"))
      .rows[0].d
  const total = async () => (await db.query<{ n: number }>('select count(*)::int as n from public.cobrancas')).rows[0].n
  const cobrancas = async (nome: string) =>
    (
      await db.query<Cobranca>(
        `select to_char(competencia, 'YYYY-MM') as competencia, to_char(vencimento, 'YYYY-MM-DD') as vencimento, tipo::text as tipo,
                valor::text as valor, exercicio
           from public.cobrancas where pessoa_id = $1 and situacao <> 'cancelada' and arquivado_em is null order by competencia`,
        [pessoa[nome]],
      )
    ).rows
  const avisos = async (usuario: string) =>
    (
      await db.query<{ titulo: string; texto: string; link: string; chave: string; tipo: string }>(
        `select titulo, texto, link, chave, tipo from public.notificacoes
          where pessoa_id = (select id from public.pessoas where usuario_id = $1) and chave like 'cobrancas-%' order by criado_em, chave`,
        [usuario],
      )
    ).rows
  return { db, pessoa, associar, rodar, liberarEm, liberadaDesde, total, cobrancas, avisos, tesouraria, presidencia, admin, pessoaDe }
}

type Montado = Awaited<ReturnType<typeof montar>>

const MESES_2027 = ['2027-04', '2027-05', '2027-06', '2027-07', '2027-08', '2027-09', '2027-10', '2027-11', '2027-12', '2028-01', '2028-02', '2028-03']

/** O botão "Gerar agora" de alguém, para um exercício. */
const gerarAgora = (m: Montado, usuario: string, exercicio: number) =>
  como(m.db, usuario, async () => (await m.db.query<{ n: number }>('select public.gerar_cobrancas($1) as n', [exercicio])).rows[0].n)

describe('A cobrança automática — a rotina diária (Onda 1, entrega 1)', () => {
  // A decisão do presidente de 07/12/2026: a cobrança espera a AGO (sem data fixa; rodada 41). Falha fechada (o B1 da reconferência).
  describe('a espera da AGO: sem a liberação, nada é gerado', () => {
    it('na produção, a cobrança nasce sem a liberação (nula); no banco de teste, já liberada para o ponta a ponta', async () => {
      const producao = await criarBanco({ antesDe: '20261208090000' })
      await aplicarMigracao(producao, '20261208090000')
      const linha = async (db: PGlite) =>
        (await db.query<{ d: string | null }>("select to_char(cobranca_automatica_desde, 'YYYY-MM-DD') as d from public.config_financeiro where id")).rows[0].d
      assert.equal(await linha(producao), null)

      const deTeste = await criarBanco({ antesDe: '20261208090000' })
      await deTeste.exec('update interno.ambiente set de_teste = true')
      await aplicarMigracao(deTeste, '20261208090000')
      assert.equal(await linha(deTeste), '2000-01-01')
    })

    it('sem a linha do ambiente, a cobrança nasce sem a liberação (nula): na dúvida, o banco é tratado como a produção', async () => {
      const semAmbiente = await criarBanco({ antesDe: '20261208090000' })
      // A linha não se apaga pela regra (o gatilho que proíbe a exclusão): aqui o dono do banco tira os gatilhos da sessão
      // só para simular o banco em que ela faltasse.
      await semAmbiente.exec(`
        set session_replication_role = replica;
        delete from interno.ambiente;
        set session_replication_role = origin;
      `)
      assert.equal((await semAmbiente.query<{ n: number }>('select count(*)::int as n from interno.ambiente')).rows[0].n, 0)
      await aplicarMigracao(semAmbiente, '20261208090000')
      const desde = await semAmbiente.query<{ d: string | null }>(
        "select to_char(cobranca_automatica_desde, 'YYYY-MM-DD') as d from public.config_financeiro where id")
      assert.equal(desde.rows[0].d, null)
    })

    it('sem a liberação, a rotina não gera nada em dia nenhum: nem em 01/04/2027, nem no dia da AGO, nem depois', async () => {
      const m = await montar()
      for (const dia of ['2026-12-08', '2027-04-01', '2027-04-28', '2027-04-29', '2027-05-15', '2028-04-01']) {
        assert.equal(await m.rodar(madrugada(dia)), 0, dia)
      }
      assert.equal(await m.total(), 0)
      assert.deepEqual(await m.avisos(m.tesouraria), [])
    })

    it('sem a liberação, o "Gerar agora" também não gera, para exercício nenhum (a mesma guarda)', async () => {
      const m = await montar()
      for (const quem of [m.tesouraria, m.presidencia]) {
        for (const exercicio of [2026, 2027, 2028]) {
          await assert.rejects(gerarAgora(m, quem, exercicio), (erro: unknown) => {
            assert.equal((erro as { code?: string }).code, RECUSADO)
            assert.match((erro as Error).message, /esperam a liberação depois da AGO/)
            assert.doesNotMatch((erro as Error).message, /\d{2}\/\d{2}\/\d{4}/, 'sem data fixa da AGO')
            return true
          })
        }
      }
      assert.equal(await m.total(), 0)
    })

    it('liberada só a partir de amanhã, o "Gerar agora" ainda não gera hoje: ele compara o dia de hoje', async () => {
      const m = await montar()
      await m.db.exec('update public.config_financeiro set cobranca_automatica_desde = interno.hoje_comep() + 1 where id')
      await assert.rejects(gerarAgora(m, m.tesouraria, 2028), erroComCodigo(RECUSADO))
      assert.equal(await m.total(), 0)
      await m.db.exec('update public.config_financeiro set cobranca_automatica_desde = interno.hoje_comep() where id')
      // o exercício 2028/2029: todos os vencimentos depois de hoje (o botão usa o dia de verdade)
      assert.equal(await gerarAgora(m, m.tesouraria, 2028), 4 * 12)
    })

    it('um valor lançado por engano valendo desde janeiro de 2027 não vira cobrança, e liberada, só do exercício de hoje', async () => {
      const m = await montar()
      await m.db.exec(
        "insert into public.valores_contribuicao (categoria, tipo, valor, vigente_desde) values ('nao_presidente', 'mensal', 20, '2027-01-01')",
      )
      for (const dia of ['2027-01-05', '2027-02-10', '2027-03-31']) assert.equal(await m.rodar(madrugada(dia)), 0, dia)
      assert.equal(await m.total(), 0)
      assert.equal(await m.liberarEm(m.tesouraria, '2027-04-29'), '2027-04-29')
      await m.rodar(madrugada('2027-04-30'))
      const antesDeAbril = await m.db.query<{ n: number }>("select count(*)::int as n from public.cobrancas where competencia < '2027-04-01'")
      assert.equal(antesDeAbril.rows[0].n, 0)
      assert.deepEqual((await m.cobrancas('antigo')).map((c) => c.competencia), MESES_2027.slice(1))
    })
  })

  describe('a liberação (uma vez só; a AGO não tem data fixa)', () => {
    it('a tesouraria ou a presidência liberam em qualquer dia; a primeira liberação vale, e fica na auditoria', async () => {
      const m = await montar()
      // valores aprovados em assembleia que já valem hoje (o dia de verdade do teste), com a data e a ata
      await m.db.exec(`
        insert into public.valores_contribuicao (categoria, tipo, valor, vigente_desde, aprovado_em_assembleia, ata)
        select c, t, 10, '2020-04-01', '2020-03-20', 'Ata de mentira de 2020'
        from unnest(array['presidente_igreja', 'nao_presidente']::public.categoria_contribuicao[]) c,
             unnest(array['mensal', 'anual']::public.tipo_valor[]) t;
      `)
      // hoje, pela API: libera com o dia de hoje em Parauapebas (não há piso de data: a AGO pode ser em qualquer dia)
      const hoje = (await m.db.query<{ d: string }>("select to_char(interno.hoje_comep(), 'YYYY-MM-DD') as d")).rows[0].d
      const liberou = await como(m.db, m.tesouraria, async () =>
        (await m.db.query<{ d: string }>("select to_char(public.liberar_cobranca_automatica(), 'YYYY-MM-DD') as d")).rows[0].d)
      assert.equal(liberou, hoje)
      assert.equal(await m.liberadaDesde(), hoje)
      // liberar de novo, pela presidência ou pela tesouraria, em outro dia, não muda a data: a primeira vale
      assert.equal(await m.liberarEm(m.presidencia, '2027-04-29'), hoje)
      assert.equal(
        await como(m.db, m.presidencia, async () =>
          (await m.db.query<{ d: string }>("select to_char(public.liberar_cobranca_automatica(), 'YYYY-MM-DD') as d")).rows[0].d),
        hoje,
      )
      assert.equal(await m.liberadaDesde(), hoje)
      const auditoria = await m.db.query<{ usuario_id: string }>(
        `select usuario_id from public.auditoria
          where tabela = 'config_financeiro' and operacao = 'UPDATE'
            and dados_depois ->> 'cobranca_automatica_desde' is distinct from dados_antes ->> 'cobranca_automatica_desde'
            and dados_depois ->> 'cobranca_automatica_desde' = $1`,
        [hoje],
      )
      assert.deepEqual(auditoria.rows, [{ usuario_id: m.tesouraria }])
    })

    it('a AGO pode ser no começo de abril, ou uma AGE em março: a liberação aceita o dia que for', async () => {
      for (const dia of ['2027-03-20', '2027-04-05', '2027-04-28']) {
        const m = await montar()
        assert.equal(await m.liberarEm(m.presidencia, dia), dia)
        assert.equal(await m.liberadaDesde(), dia)
      }
    })

    it('a trava (R2 da rodada 42): só abre quando cada valor que a cobrança vai usar tem a data da assembleia e a ata', async () => {
      const m = await montar({ valoresSemAssembleia: true })
      const recusa = (erro: unknown) => {
        assert.equal((erro as { code?: string }).code, RECUSADO)
        assert.match((erro as Error).message, /aprovados pela assembleia/)
        return true
      }
      // os valores do regime especial, sem a assembleia (como na produção): não abre, e nada é gerado
      await assert.rejects(m.liberarEm(m.tesouraria, '2027-04-26'), recusa)
      assert.equal(await m.liberadaDesde(), null)
      assert.equal(await m.total(), 0)
      // a tesouraria informa a assembleia (24/04/2027, ata 02/2027) só das mensalidades: ainda não (falta o anual)
      const informar = (tipo: string, ata: string) =>
        m.db.query(
          `with velhos as (
             update public.valores_contribuicao set arquivado_em = now()
              where arquivado_em is null and tipo = $1::public.tipo_valor and vigente_desde = '2027-04-01'
                and categoria <> 'jubilado'
             returning categoria, tipo, valor
           )
           insert into public.valores_contribuicao (categoria, tipo, valor, vigente_desde, aprovado_em_assembleia, ata)
           select categoria, tipo, valor, '2027-04-01', '2027-04-24', $2 from velhos`,
          [tipo, ata],
        )
      await informar('mensal', 'Ata 02/2027')
      await assert.rejects(m.liberarEm(m.tesouraria, '2027-04-26'), recusa)
      // a ata em branco não conta
      await informar('anual', '   ')
      await assert.rejects(m.liberarEm(m.tesouraria, '2027-04-26'), recusa)
      // a ata sem a data da assembleia também não
      await m.db.query(
        `with velhos as (
           update public.valores_contribuicao set arquivado_em = now()
            where arquivado_em is null and tipo = 'anual' and vigente_desde = '2027-04-01' and categoria <> 'jubilado'
           returning categoria, tipo, valor
         )
         insert into public.valores_contribuicao (categoria, tipo, valor, vigente_desde, ata)
         select categoria, tipo, valor, '2027-04-01', 'Ata 02/2027' from velhos`,
      )
      await assert.rejects(m.liberarEm(m.tesouraria, '2027-04-26'), recusa)
      assert.equal(await m.total(), 0)
      await informar('anual', 'Ata 02/2027')
      assert.equal(await m.liberarEm(m.tesouraria, '2027-04-26'), '2027-04-26')
      // a taxa de inscrição e o valor do jubilado (isento) não contam: ficaram sem a assembleia, e a liberação abriu
      const semAssembleia = await m.db.query<{ categoria: string; tipo: string }>(
        "select categoria::text as categoria, tipo::text as tipo from public.valores_contribuicao where arquivado_em is null and aprovado_em_assembleia is null",
      )
      assert.equal(semAssembleia.rows.length, 5, JSON.stringify(semAssembleia.rows))
      assert.ok(semAssembleia.rows.every((r) => r.tipo === 'inscricao' || r.categoria === 'jubilado'), JSON.stringify(semAssembleia.rows))
    })

    it('a trava olha os valores que a cobrança vai usar: uma AGE no começo de março abre, mesmo sem valor em março', async () => {
      // uma AGE em 01/03/2027 aprovou os valores que valem desde 01/04/2027, e a tesouraria libera em 05/03: o vencimento
      // de março (10/03) ainda não passou, mas março não tem valor (o regime especial começa em abril); os que a cobrança
      // vai usar, os de abril, têm a assembleia: abre
      for (const dia of ['2027-03-05', '2027-03-20']) {
        const m = await montar()
        assert.equal(await m.liberarEm(m.tesouraria, dia), dia)
      }
    })

    it('a trava: sem nenhum valor que a cobrança vá usar, não abre', async () => {
      const m = await montar()
      await m.db.query("update public.valores_contribuicao set arquivado_em = now() where arquivado_em is null and tipo in ('mensal', 'anual')")
      for (const dia of ['2026-12-08', '2027-03-05', '2027-04-26']) {
        await assert.rejects(m.liberarEm(m.tesouraria, dia), erroComCodigo(RECUSADO), dia)
      }
      assert.equal(await m.liberadaDesde(), null)
    })

    it('a trava: um valor que entra em vigor depois do primeiro mês, sem a assembleia, também segura', async () => {
      const m = await montar()
      // um reajuste lançado para outubro de 2027 sem a data e a ata: a cobrança vai usá-lo, então não abre
      await m.db.query(
        "insert into public.valores_contribuicao (categoria, tipo, valor, vigente_desde) values ('nao_presidente', 'mensal', 30, '2027-10-01')",
      )
      // o do jubilado (isento) e a taxa de inscrição para depois, sem a assembleia, não seguram
      await m.db.query(
        `insert into public.valores_contribuicao (categoria, tipo, valor, vigente_desde)
         values ('jubilado', 'mensal', 0, '2027-10-01'), ('nao_presidente', 'inscricao', 60, '2027-10-01')`,
      )
      await assert.rejects(m.liberarEm(m.tesouraria, '2027-04-26'), erroComCodigo(RECUSADO))
      // a tesouraria informa a assembleia que o aprovou: abre
      await m.db.query(
        `with velho as (
           update public.valores_contribuicao set arquivado_em = now()
            where arquivado_em is null and vigente_desde = '2027-10-01' and categoria = 'nao_presidente' and tipo = 'mensal'
           returning categoria, tipo, valor
         )
         insert into public.valores_contribuicao (categoria, tipo, valor, vigente_desde, aprovado_em_assembleia, ata)
         select categoria, tipo, valor, '2027-10-01', '2027-04-24', 'Ata 02/2027 (de mentira)' from velho`,
      )
      assert.equal(await m.liberarEm(m.tesouraria, '2027-04-26'), '2027-04-26')
    })

    it('a trava: o anual vale pelo valor do início do exercício, então é esse que precisa da assembleia', async () => {
      const m = await montar()
      // liberada em 29/04, o primeiro mês é maio; um anual novo desde 15/04 tem a assembleia, mas o anual do exercício
      // é o que vale em 01/04 (interno.valor_vigente no início do exercício): sem a assembleia nele, não abre
      await m.db.query(
        `with velho as (
           update public.valores_contribuicao set arquivado_em = now()
            where arquivado_em is null and categoria = 'nao_presidente' and tipo = 'anual' returning categoria, tipo, valor
         )
         insert into public.valores_contribuicao (categoria, tipo, valor, vigente_desde)
         select categoria, tipo, valor, '2027-04-01' from velho`,
      )
      await m.db.query(
        `insert into public.valores_contribuicao (categoria, tipo, valor, vigente_desde, aprovado_em_assembleia, ata)
         values ('nao_presidente', 'anual', 240, '2027-04-15', '2027-04-10', 'Ata 02/2027 (de mentira)')`,
      )
      await assert.rejects(m.liberarEm(m.tesouraria, '2027-04-29'), erroComCodigo(RECUSADO))
    })

    it('quem não tem o papel recebe a recusa de permissão, e a API não muda a data direto', async () => {
      const m = await montar()
      const secretaria = await criarUsuario(m.db, 'sec.rotina@teste.local', 'Secretaria da Rotina')
      await darPerfil(m.db, secretaria, 'secretaria')
      const fiscal = await criarUsuario(m.db, 'cf.rotina@teste.local', 'Conselho Fiscal da Rotina')
      await darPerfil(m.db, fiscal, 'conselho_fiscal')
      const ministro = await criarUsuario(m.db, 'min.rotina@teste.local', 'Ministro Comum da Rotina')
      await darPerfil(m.db, ministro, 'ministro')
      for (const quem of [secretaria, fiscal, m.admin, ministro, null]) {
        await assert.rejects(
          como(m.db, quem, () => m.db.query('select public.liberar_cobranca_automatica()')),
          erroComCodigo('42501'),
          String(quem),
        )
        await assert.rejects(
          como(m.db, quem, () => m.db.query("select interno.liberar_cobranca_automatica('2027-04-29')")),
          erroComCodigo('42501'),
          String(quem),
        )
      }
      // mesmo depois da AGO, quem não tem o papel não libera
      for (const quem of [secretaria, fiscal, m.admin, ministro]) {
        await assert.rejects(m.liberarEm(quem, '2027-04-29'), erroComCodigo('42501'), quem)
      }
      // nem a tesouraria nem a presidência mudam a data direto, nem fingem o dia pela função interna
      for (const quem of [m.tesouraria, m.presidencia]) {
        await assert.rejects(
          como(m.db, quem, () => m.db.query("update public.config_financeiro set cobranca_automatica_desde = '2026-12-01' where id")),
          erroComCodigo('42501'),
        )
        await assert.rejects(
          como(m.db, quem, () => m.db.query("select interno.liberar_cobranca_automatica('2027-04-29')")),
          erroComCodigo('42501'),
        )
      }
      assert.equal(await m.liberadaDesde(), null)
    })

    it('as permissões: só quem tem login chama a liberação da API; a função interna e a regra não são da API', async () => {
      const m = await montar()
      const pode = async (papel: string, funcao: string) =>
        (await m.db.query<{ p: boolean }>("select has_function_privilege($1, $2, 'execute') as p", [papel, funcao])).rows[0].p
      assert.equal(await pode('authenticated', 'public.liberar_cobranca_automatica()'), true)
      for (const papel of ['anon', 'public']) {
        assert.equal(await pode(papel, 'public.liberar_cobranca_automatica()'), false, papel)
      }
      for (const papel of ['anon', 'authenticated', 'public']) {
        for (const funcao of [
          'interno.liberar_cobranca_automatica(date)',
          'interno.cobranca_liberada(date)',
          'interno.primeiro_mes_que_nasce(date)',
          'interno.rodar_cobrancas(timestamptz)',
        ]) {
          assert.equal(await pode(papel, funcao), false, `${papel} ${funcao}`)
        }
      }
      // a regra antiga do vencimento (abril vencendo em maio) saiu: nada mais a usa
      assert.equal(
        (await m.db.query<{ r: string | null }>("select to_regprocedure('interno.vencimento_depois_da_liberacao(date)')::text as r")).rows[0].r,
        null,
      )
    })
  })

  describe('liberada em 29/04/2027 (no dia seguinte a uma AGO em 28/04)', () => {
    let m: Montado
    let criadasNaLiberacao: number

    before(async () => {
      m = await montar()
      // a liberação gera na hora (a pergunta 3, 09/12/2026): ninguém espera a rotina da madrugada
      await m.liberarEm(m.tesouraria, '2027-04-29')
      criadasNaLiberacao = await m.total()
    })

    it('gera na hora maio/2027 a março/2028 de cada associado ativo (11), pelo valor da categoria', async () => {
      for (const nome of ['reuniao', 'antigo', 'semData', 'presidente']) {
        const lista = await m.cobrancas(nome)
        assert.deepEqual(
          lista.map((c) => c.competencia),
          MESES_2027.slice(1),
          `${nome}: ${JSON.stringify(lista)}`,
        )
        assert.ok(lista.every((c) => c.tipo === 'mensal' && c.exercicio === 2027))
        assert.ok(lista.every((c) => c.valor === (nome === 'presidente' ? '40.00' : '20.00')), `${nome}: ${JSON.stringify(lista)}`)
      }
      assert.equal(criadasNaLiberacao, 4 * 11)
    })

    it('nenhuma mensalidade nasce vencida: abril, que venceu em 10/04, não é gerada; as outras vencem no dia 10 de cada mês', async () => {
      const lista = await m.cobrancas('antigo')
      assert.deepEqual(
        lista.map((c) => c.vencimento),
        ['2027-05-10', '2027-06-10', '2027-07-10', '2027-08-10', '2027-09-10', '2027-10-10', '2027-11-10', '2027-12-10', '2028-01-10', '2028-02-10', '2028-03-10'],
      )
      const vencidas = await m.db.query<{ n: number }>("select count(*)::int as n from public.cobrancas where vencimento < '2027-04-29'")
      assert.equal(vencidas.rows[0].n, 0)
      // a rotina da madrugada seguinte não tem o que criar, e abril não volta nas rodadas seguintes (não é "o que
      // falta": venceu antes da liberação)
      assert.equal(await m.rodar(madrugada('2027-04-30')), 0)
      assert.equal(await m.rodar(madrugada('2027-05-02')), 0)
      assert.ok(!(await m.cobrancas('antigo')).some((c) => c.competencia === '2027-04'))
    })

    it('o jubilado (isento) e o desligado não recebem cobrança', async () => {
      assert.deepEqual(await m.cobrancas('jubilado'), [])
      assert.deepEqual(await m.cobrancas('desligado'), [])
    })

    it('a liberação não manda o aviso da rotina ("o sistema gerou sozinho"): quem liberou vê na hora', async () => {
      assert.deepEqual(await m.avisos(m.tesouraria), [])
      assert.deepEqual(await m.avisos(m.presidencia), [])
    })

    it('rodar de novo no mesmo dia e no dia seguinte não cria nada nem avisa', async () => {
      assert.equal(await m.rodar(madrugada('2027-04-30')), 0)
      assert.equal(await m.rodar(madrugada('2027-05-01')), 0)
      assert.deepEqual(await m.avisos(m.tesouraria), [])
    })

    it('o associado aprovado depois entra na rodada seguinte, e a tesouraria recebe o aviso no sino com o número e o link', async () => {
      await m.associar('novo', { admitido: '2027-05-03', cadastrado: '2027-05-03 15:00:00-03' })
      assert.equal(await m.rodar(madrugada('2027-05-04')), 11)
      assert.deepEqual(
        (await m.cobrancas('novo')).map((c) => c.competencia),
        MESES_2027.slice(1),
      )
      const lista = await m.avisos(m.tesouraria)
      assert.equal(lista.length, 1, JSON.stringify(lista))
      assert.equal(lista[0].tipo, 'mensalidade')
      assert.equal(lista[0].link, '/financeiro/contribuicoes/cobrancas')
      assert.match(lista[0].texto, /11 cobranças novas/)
      assert.match(lista[0].texto, /2027\/2028/)
      assert.equal(lista[0].chave, 'cobrancas-geradas:2027-05-04')
      // o aviso é só da tesouraria: a presidência não recebe quando há tesouraria
      assert.deepEqual(await m.avisos(m.presidencia), [])
    })

    it('a cobrança cancelada à mão pela tesouraria não volta pela rotina', async () => {
      const alvo = (
        await m.db.query<{ id: string }>(
          "select id from public.cobrancas where pessoa_id = $1 and competencia = '2027-06-01' and situacao = 'aberta'",
          [m.pessoa.antigo],
        )
      ).rows[0].id
      await como(m.db, m.tesouraria, () => m.db.query("select public.cancelar_cobranca($1, 'Cancelada à mão no teste')", [alvo]))
      assert.equal(await m.rodar(madrugada('2027-05-05')), 0)
      assert.ok(!(await m.cobrancas('antigo')).some((c) => c.competencia === '2027-06'))
    })
  })

  describe('o dia da liberação, o vencimento e os valores da AGO', () => {
    it('a rotina compara o dia: às 23h59 de 28/04 em Parauapebas nada; às 00h00 de 29/04 (o dia da liberação), o exercício', async () => {
      // o dia gravado direto (como o dono do banco gravaria), sem a geração na hora da liberação: aqui quem gera é a rotina
      const m = await montar({ liberadaDesde: '2027-04-29' })
      // a sessão do agendamento pode estar em UTC: a rodada não pode depender do fuso da sessão
      await m.db.exec("set timezone to 'UTC'")
      assert.equal(await m.rodar('2027-04-29 02:59:59+00'), 0)
      assert.equal(await m.total(), 0)
      assert.equal(await m.rodar('2027-04-29 03:00:00+00'), 4 * 11)
      assert.deepEqual((await m.cobrancas('antigo')).map((c) => c.competencia), MESES_2027.slice(1))
    })

    it('liberada no próprio dia do vencimento (10/05): maio nasce NA HORA, vencendo nesse dia (ainda não passou); abril, não', async () => {
      const m = await montar()
      await m.liberarEm(m.tesouraria, '2027-05-10')
      // a pergunta 3 (09/12/2026): a liberação gera na hora; esperar a rotina da madrugada de 11/05 faria maio nascer vencido
      assert.equal(await m.total(), 4 * 11)
      assert.deepEqual((await m.cobrancas('antigo')).map((c) => c.competencia), MESES_2027.slice(1))
      assert.equal((await m.cobrancas('antigo'))[0].vencimento, '2027-05-10')
      assert.equal(await m.rodar(madrugada('2027-05-11')), 0)
    })

    it('liberada até 10/04 (uma AGO no começo de abril), as 12 nascem na hora, abril com o vencimento de sempre; em 11/04, 11', async () => {
      const m = await montar()
      await m.liberarEm(m.tesouraria, '2027-04-10')
      assert.equal(await m.total(), 4 * 12)
      const lista = await m.cobrancas('antigo')
      assert.deepEqual(lista.map((c) => c.competencia), MESES_2027)
      assert.equal(lista[0].vencimento, '2027-04-10')
      // nenhuma nasce vencida no dia da liberação
      const vencidas = await m.db.query<{ n: number }>("select count(*)::int as n from public.cobrancas where vencimento < '2027-04-10'")
      assert.equal(vencidas.rows[0].n, 0)
      const depois = await montar()
      await depois.liberarEm(depois.tesouraria, '2027-04-11')
      assert.equal(await depois.total(), 4 * 11)
    })

    it('liberar de novo não gera nada nem muda a data: quem chega depois espera a rotina', async () => {
      const m = await montar()
      await m.liberarEm(m.tesouraria, '2027-04-29')
      await m.associar('depois', { admitido: '2027-05-03', cadastrado: '2027-05-03 15:00:00-03' })
      assert.equal(await m.liberarEm(m.presidencia, '2027-05-04'), '2027-04-29')
      assert.deepEqual(await m.cobrancas('depois'), [])
      assert.equal(await m.total(), 4 * 11)
    })

    it('a liberação é um ato só: se a geração falhar para alguém, nada é liberado nem gerado', async () => {
      const m = await montar()
      // um defeito de mentira só para o "antigo"
      await m.db.exec(`
        create function public.falha_de_teste() returns trigger language plpgsql as $$
        begin
          if new.pessoa_id = '${m.pessoa.antigo}' then raise exception 'falha de teste'; end if;
          return new;
        end $$;
        create trigger falha_de_teste before insert on public.cobrancas for each row execute function public.falha_de_teste();
      `)
      await assert.rejects(m.liberarEm(m.tesouraria, '2027-04-29'), /falha de teste/)
      assert.equal(await m.liberadaDesde(), null)
      assert.equal(await m.total(), 0)
    })

    it('o anual cobre os mesmos meses: liberada em 29/04, o anual é proporcional de maio a março (11 meses) e vence em 10/05', async () => {
      const m = await montar()
      const ago = (
        await m.db.query<{ id: string }>(
          "insert into public.encontros (tipo, titulo, inicio, local) values ('ago', 'AGO de teste', '2027-04-28 19:00:00-03', 'Sede') returning id",
        )
      ).rows[0].id
      await m.db.query("update public.encontros set situacao = 'convocado', convocado_em = now() where id = $1", [ago])
      await como(m.db, m.tesouraria, () => m.db.query("select public.escolher_plano($1, 2027, 'anual')", [m.pessoa.antigo]))
      // na hora da liberação, sem esperar a rotina (a pergunta 3)
      await m.liberarEm(m.tesouraria, '2027-04-29')
      const anual = async () =>
        (await m.cobrancas('antigo')).map((c) => ({ tipo: c.tipo, competencia: c.competencia, vencimento: c.vencimento, valor: c.valor }))
      // abril venceu antes da liberação: o anual não o cobra (11/12 de R$ 200,00) e vence com a primeira mensalidade
      const esperado = [{ tipo: 'anual', competencia: '2027-05', vencimento: '2027-05-10', valor: '183.33' }]
      assert.deepEqual(await anual(), esperado)
      // mexer na AGO depois não o puxa para trás
      await m.db.query("update public.encontros set inicio = '2027-04-28 20:00:00-03' where id = $1", [ago])
      assert.deepEqual(await anual(), esperado)
    })

    it('o anual inteiro com uma AGO no começo de abril (03/04) e a liberação em 05/04: vence em 10/04, não no dia da AGO', async () => {
      const m = await montar()
      const ago = (
        await m.db.query<{ id: string }>(
          "insert into public.encontros (tipo, titulo, inicio, local) values ('ago', 'AGO de teste', '2027-04-03 19:00:00-03', 'Sede') returning id",
        )
      ).rows[0].id
      await m.db.query("update public.encontros set situacao = 'convocado', convocado_em = now() where id = $1", [ago])
      await como(m.db, m.tesouraria, () => m.db.query("select public.escolher_plano($1, 2027, 'anual')", [m.pessoa.antigo]))
      await m.liberarEm(m.tesouraria, '2027-04-05')
      const anual = async () =>
        (await m.cobrancas('antigo')).map((c) => ({ tipo: c.tipo, competencia: c.competencia, vencimento: c.vencimento, valor: c.valor }))
      const esperado = [{ tipo: 'anual', competencia: '2027-04', vencimento: '2027-04-10', valor: '200.00' }]
      assert.deepEqual(await anual(), esperado)
      // a AGO puxada um dia para trás não o faz vencer antes da liberação
      await m.db.query("update public.encontros set inicio = '2027-04-02 19:00:00-03' where id = $1", [ago])
      assert.deepEqual(await anual(), esperado)
      // o anual de um exercício que já passou não muda por causa da liberação (o vencimento de sempre)
      assert.equal(
        (await m.db.query<{ d: string }>("select to_char(interno.vencimento_anual(2026), 'YYYY-MM-DD') as d")).rows[0].d,
        '2026-04-30',
      )
      // a AGO no próprio dia da liberação: o anual vence nesse dia (ainda não passou), como a mensalidade do dia
      await m.db.query("update public.encontros set inicio = '2027-04-05 19:00:00-03' where id = $1", [ago])
      assert.deepEqual(await anual(), [{ tipo: 'anual', competencia: '2027-04', vencimento: '2027-04-05', valor: '200.00' }])
    })

    it('liberada mais tarde (15/05/2027): abril e maio não nascem; o anual proporcional de quem entrou em maio começa em junho', async () => {
      const m = await montar()
      await m.associar('maio', { admitido: '2027-05-03', cadastrado: '2027-05-03 10:00:00-03' })
      await como(m.db, m.tesouraria, () => m.db.query("select public.escolher_plano($1, 2027, 'anual')", [m.pessoa.maio]))
      await m.liberarEm(m.presidencia, '2027-05-15')
      assert.deepEqual(
        (await m.cobrancas('antigo')).slice(0, 2).map((c) => [c.competencia, c.vencimento]),
        [
          ['2027-06', '2027-06-10'],
          ['2027-07', '2027-07-10'],
        ],
      )
      assert.equal((await m.cobrancas('antigo')).length, 10)
      assert.deepEqual(
        (await m.cobrancas('maio')).map((c) => ({ tipo: c.tipo, competencia: c.competencia, vencimento: c.vencimento, valor: c.valor })),
        [{ tipo: 'anual', competencia: '2027-06', vencimento: '2027-06-10', valor: '166.67' }],
      )
    })

    it('liberada cedo (05/04), quem entra em julho com o anual paga 9/12, vencendo em 10/07, não na AGO (a pergunta 18)', async () => {
      const m = await montar()
      await m.liberarEm(m.tesouraria, '2027-04-05')
      await m.associar('julho', { admitido: '2027-07-05', cadastrado: '2027-07-05 10:00:00-03' })
      await como(m.db, m.tesouraria, () => m.db.query("select public.escolher_plano($1, 2027, 'anual')", [m.pessoa.julho]))
      await m.rodar(madrugada('2027-07-06'))
      assert.deepEqual(
        (await m.cobrancas('julho')).map((c) => ({ tipo: c.tipo, competencia: c.competencia, vencimento: c.vencimento, valor: c.valor })),
        [{ tipo: 'anual', competencia: '2027-07', vencimento: '2027-07-10', valor: '150.00' }],
      )
    })

    it('o valor que a AGO aprovar, gravado depois dela valendo desde 01/04/2027, é o que a rotina usa', async () => {
      const m = await montar()
      // uma AGO (de mentira, em 28/04/2027) aprova R$ 25,00 para quem não preside, desde abril; depois dela, a tesouraria
      // arquiva o valor do regime especial e lança o aprovado, com a data da assembleia e a ata (um valor por categoria,
      // tipo e vigência)
      await m.db.exec(`
        update public.valores_contribuicao set arquivado_em = now()
         where categoria = 'nao_presidente' and tipo = 'mensal' and vigente_desde = '2027-04-01' and arquivado_em is null;
        insert into public.valores_contribuicao (categoria, tipo, valor, vigente_desde, aprovado_em_assembleia, ata, observacao)
        values ('nao_presidente', 'mensal', 25, '2027-04-01', '2027-04-28', 'Ata 02/2027 (de mentira)', 'Aprovado na AGO.');
      `)
      await m.liberarEm(m.tesouraria, '2027-04-29')
      assert.ok((await m.cobrancas('antigo')).every((c) => c.valor === '25.00'))
      assert.ok((await m.cobrancas('presidente')).every((c) => c.valor === '40.00'))
    })
  })

  // A pergunta 4 (resposta do presidente de 09/12/2026): o associado cadastrado DEPOIS da liberação, mesmo com a admissão
  // antiga (a carga dos ministros de antes, por exemplo), é cobrado só a partir do cadastro, sem nenhuma mensalidade
  // vencida. O cadastro é o dia em que ele entrou no sistema (associados.criado_em, que a API não grava), em Parauapebas.
  // A rotina só gera na madrugada seguinte: o mês cujo vencimento cai no próprio dia do cadastro nasceria vencido, então
  // a primeira mensalidade é a que vence DEPOIS do dia do cadastro.
  describe('quem é cadastrado depois da liberação (a pergunta 4)', () => {
    it('com a admissão antiga, paga só a partir do cadastro: nenhuma mensalidade nasce vencida', async () => {
      const m = await montar()
      await m.liberarEm(m.tesouraria, '2027-04-29')
      await m.associar('tardio', { admitido: '2015-03-10', cadastrado: '2027-08-20 15:00:00-03' })
      assert.equal(await m.rodar(madrugada('2027-08-21')), 7)
      const lista = await m.cobrancas('tardio')
      // de setembro/2027 a março/2028: maio a agosto venceram antes do cadastro e não nascem
      assert.deepEqual(lista.map((c) => c.competencia), MESES_2027.slice(5))
      assert.equal(lista[0].vencimento, '2027-09-10')
      assert.ok(lista.every((c) => c.vencimento >= '2027-08-21'), JSON.stringify(lista))
      // e não voltam nas rodadas seguintes
      assert.equal(await m.rodar(madrugada('2027-08-22')), 0)
      // quem foi cadastrado antes da liberação continua com as 11, desde maio
      assert.deepEqual((await m.cobrancas('antigo')).map((c) => c.competencia), MESES_2027.slice(1))
    })

    it('cadastrado no dia do vencimento (10/08), agosto não nasce (a rotina o faria vencido); na véspera, nasce', async () => {
      const m = await montar()
      await m.liberarEm(m.tesouraria, '2027-04-29')
      // a sessão do agendamento pode estar em UTC: às 22h30 de 09/08 em Parauapebas, o UTC já é 10/08
      await m.db.exec("set timezone to 'UTC'")
      await m.associar('vespera', { admitido: '2015-03-10', cadastrado: '2027-08-09 22:30:00-03' })
      await m.rodar(madrugada('2027-08-10'))
      assert.deepEqual((await m.cobrancas('vespera'))[0], {
        competencia: '2027-08', vencimento: '2027-08-10', tipo: 'mensal', valor: '20.00', exercicio: 2027,
      })
      await m.associar('noDia', { admitido: '2015-03-10', cadastrado: '2027-08-10 09:00:00-03' })
      await m.rodar(madrugada('2027-08-11'))
      const noDia = await m.cobrancas('noDia')
      assert.deepEqual(noDia.map((c) => c.competencia), MESES_2027.slice(5))
      assert.equal(noDia[0].vencimento, '2027-09-10')
    })

    it('o anual de quem é cadastrado depois cobre os mesmos meses (7/12), vencendo com a primeira mensalidade', async () => {
      const m = await montar()
      await m.liberarEm(m.tesouraria, '2027-04-29')
      await m.associar('tardioAnual', { admitido: '2015-03-10', cadastrado: '2027-08-20 15:00:00-03' })
      await como(m.db, m.tesouraria, () => m.db.query("select public.escolher_plano($1, 2027, 'anual')", [m.pessoa.tardioAnual]))
      await m.rodar(madrugada('2027-08-21'))
      assert.deepEqual(
        (await m.cobrancas('tardioAnual')).map((c) => ({ tipo: c.tipo, competencia: c.competencia, vencimento: c.vencimento, valor: c.valor })),
        [{ tipo: 'anual', competencia: '2027-09', vencimento: '2027-09-10', valor: '116.67' }],
      )
    })

    it('o "Gerar agora" segue a mesma regra; cadastrado depois do fim do exercício, não recebe nada dele', async () => {
      const m = await montar({ liberadaDesde: '2026-11-20' })
      // o botão usa o dia de verdade: o exercício que vem, inteiro por vencer
      const exercicio = (await m.db.query<{ e: number }>('select interno.exercicio_de(current_date) + 1 as e')).rows[0].e
      await m.associar('agosto', { admitido: '2010-01-01', cadastrado: `${exercicio}-08-20 15:00:00-03` })
      await m.associar('abrilSeguinte', { admitido: '2010-01-01', cadastrado: `${exercicio + 1}-04-02 09:00:00-03` })
      await gerarAgora(m, m.tesouraria, exercicio)
      assert.equal((await m.cobrancas('agosto'))[0].competencia, `${exercicio}-09`)
      assert.equal((await m.cobrancas('agosto')).length, 7)
      assert.deepEqual(await m.cobrancas('abrilSeguinte'), [])
      assert.equal((await m.cobrancas('antigo')).length, 12)
    })
  })

  describe('o plano anual e a falha de um associado', () => {
    it('quem escolheu o anual antes de ter cobrança ganha a anuidade na rodada (defeito de 28/11: ficava sem nenhuma)', async () => {
      const m = await montar()
      const usuario = await criarUsuario(m.db, 'anual.rotina@teste.local', 'Ministro Anual de Teste')
      const eu = await m.pessoaDe(usuario)
      // cadastrado antes da liberação (como os outros deste arquivo): com o cadastro "agora", o anual começaria no mês
      // seguinte ao dia em que o teste roda, e o teste falharia a partir de 10/05/2027 (a pergunta 4)
      await m.db.query(
        "insert into public.associados (pessoa_id, forma_admissao, admitido_em, criado_em) values ($1, 'cadastro_inicial', '2020-01-01', '2026-11-01 10:00:00-03')",
        [eu],
      )
      await como(m.db, usuario, () => m.db.query("select public.escolher_plano($1, 2027, 'anual')", [eu]))
      assert.equal((await m.db.query<{ n: number }>('select count(*)::int as n from public.cobrancas where pessoa_id = $1', [eu])).rows[0].n, 0)
      await m.liberarEm(m.tesouraria, '2027-04-29')
      await m.rodar(madrugada('2027-04-30'))
      const lista = (
        await m.db.query<Cobranca>(
          "select tipo::text as tipo, exercicio, valor::text as valor, to_char(competencia, 'YYYY-MM') as competencia from public.cobrancas where pessoa_id = $1 and situacao <> 'cancelada'",
          [eu],
        )
      ).rows
      // liberada em 29/04: o anual cobre de maio a março (abril venceu antes da liberação)
      assert.deepEqual(
        lista.map((c) => ({ tipo: c.tipo, exercicio: c.exercicio, competencia: c.competencia })),
        [{ tipo: 'anual', exercicio: 2027, competencia: '2027-05' }],
      )
    })

    it('a falha de um associado não para os outros, e o administrador técnico e a tesouraria são avisados', async () => {
      const m = await montar()
      // um defeito de mentira só para o "antigo"
      await m.db.exec(`
        create function public.falha_de_teste() returns trigger language plpgsql as $$
        begin
          if new.pessoa_id = '${m.pessoa.antigo}' then raise exception 'falha de teste'; end if;
          return new;
        end $$;
        create trigger falha_de_teste before insert on public.cobrancas for each row execute function public.falha_de_teste();
      `)
      // o dia gravado direto: aqui quem gera é a rotina (a liberação é um ato só e falharia inteira)
      await m.db.exec("update public.config_financeiro set cobranca_automatica_desde = '2027-04-29' where id")
      assert.equal(await m.rodar(madrugada('2027-04-30')), 3 * 11)
      assert.deepEqual(await m.cobrancas('antigo'), [])
      assert.equal((await m.cobrancas('reuniao')).length, 11)
      for (const quem of [m.admin, m.tesouraria]) {
        const falhou = (await m.avisos(quem)).filter((a) => a.chave.startsWith('cobrancas-falhou:'))
        assert.equal(falhou.length, 1, JSON.stringify(falhou))
        assert.match(falhou[0].texto, /1 associado/)
        // só o número: nenhum nome nem a mensagem do erro
        assert.doesNotMatch(falhou[0].texto, /antigo|falha de teste/)
      }
    })
  })

  describe('nada antecipado (o B5 do portão) e o próximo exercício', () => {
    it('liberada, a rotina não gera o exercício seguinte antes do 1º dia dele', async () => {
      const m = await montar()
      await m.liberarEm(m.tesouraria, '2027-04-29')
      for (const dia of ['2027-05-15', '2027-12-01', '2028-03-31']) await m.rodar(madrugada(dia))
      assert.deepEqual((await m.cobrancas('antigo')).map((c) => c.competencia), MESES_2027.slice(1))
    })

    it('o valor que começa no exercício seguinte não antecipa nada: o 2028/2029 nasce em 01/04/2028, com o valor novo', async () => {
      const m = await montar()
      // um reajuste para 2028/2029 já aprovado pela assembleia (a trava olha também os valores de depois)
      await m.db.exec(
        `insert into public.valores_contribuicao (categoria, tipo, valor, vigente_desde, aprovado_em_assembleia, ata)
         values ('nao_presidente', 'mensal', 25, '2028-04-01', '2027-04-24', 'Ata 02/2027 (de mentira)')`,
      )
      await m.liberarEm(m.tesouraria, '2027-04-29')
      await m.rodar(madrugada('2027-10-20'))
      await m.rodar(madrugada('2028-03-31'))
      assert.deepEqual((await m.cobrancas('antigo')).map((c) => c.competencia), MESES_2027.slice(1))
      await m.rodar(madrugada('2028-04-01'))
      const lista = await m.cobrancas('antigo')
      // 11 do 2027/2028 (abril venceu antes da liberação) e as 12 do 2028/2029: nos anos seguintes, abril nasce
      assert.equal(lista.length, 23)
      assert.ok(lista.filter((c) => c.exercicio === 2028).every((c) => c.valor === '25.00'))
      assert.ok(lista.filter((c) => c.exercicio === 2027).every((c) => c.valor === '20.00'))
      // nos anos seguintes, o vencimento é o de sempre (o dia 10 do próprio mês)
      assert.equal(lista.find((c) => c.competencia === '2028-04')?.vencimento, '2028-04-10')
    })

    it('o dia de Parauapebas vem do instante, não do fuso da sessão', async () => {
      const m = await montar()
      await m.db.exec("set timezone to 'UTC'")
      assert.equal(
        (await m.db.query<{ d: string }>("select to_char(interno.hoje_comep('2027-04-01 02:30:00+00'), 'YYYY-MM-DD') as d")).rows[0].d,
        '2027-03-31',
      )
    })
  })

  describe('quem recebe o aviso e quem pode rodar', () => {
    it('sem ninguém na tesouraria, o aviso vai para a presidência', async () => {
      // o dia gravado direto: aqui quem gera (e avisa) é a rotina
      const m = await montar({ liberadaDesde: '2027-04-29' })
      await m.db.query("update public.perfis_acesso set arquivado_em = now() where perfil = 'tesouraria'")
      await m.rodar(madrugada('2027-04-30'))
      assert.equal((await m.avisos(m.presidencia)).length, 1)
    })

    it('ninguém com login roda a rotina (nem a tesouraria, nem a presidência, nem o visitante)', async () => {
      const m = await montar()
      for (const quem of [m.tesouraria, m.presidencia, null]) {
        await assert.rejects(
          como(m.db, quem, () => m.db.query('select interno.rodar_cobrancas()')),
          erroComCodigo('42501'),
        )
        await assert.rejects(
          como(m.db, quem, () => m.db.query("select interno.agendar_rotina('x', '* * * * *', 'select 1')")),
          erroComCodigo('42501'),
        )
      }
    })
  })

  // O portão de 07/12/2026: a rotina pegava as travas por pessoa na ordem do número de registro, e o botão sem ordem.
  // Os dois ao mesmo tempo podiam se travar em cruz (o banco derruba um e a rotina avisa uma falha falsa). Agora os dois
  // pegam primeiro a mesma trava do banco e percorrem os associados na mesma ordem: um espera o outro terminar. A
  // liberação, que gera na hora (a pergunta 3, 09/12/2026), também: a trava vem antes até da linha da configuração.
  describe('a trava entre o botão, a rotina e a liberação (o portão)', () => {
    const TRAVA = "pg_advisory_xact_lock(hashtext('comep: gerar cobranças'))"

    it('os três pegam a mesma trava antes de ler os associados, e geram na mesma ordem', async () => {
      const m = await montar()
      for (const funcao of [
        'interno.gerar_cobrancas(integer)',
        'interno.rodar_cobrancas(timestamp with time zone)',
        'interno.liberar_cobranca_automatica(date)',
      ]) {
        const fonte = (await m.db.query<{ f: string }>(`select pg_get_functiondef('${funcao}'::regprocedure) as f`)).rows[0].f
        const trava = fonte.indexOf(TRAVA)
        // todos de uma vez, desde a #219: a lista sai em ordem para a geração, que pega a trava de cada um nessa ordem
        const lista = fonte.indexOf('from public.associados a')
        assert.ok(trava > 0 && lista > trava, `${funcao}: a trava antes da lista`)
        assert.match(fonte, /interno[.]gerar_cobrancas_das_pessoas\(/, funcao)
        assert.match(fonte, /array_agg\(a[.]pessoa_id order by a[.]numero_registro\)/, funcao)
      }
      // na liberação, a trava das cobranças vem antes da linha da configuração (a mesma ordem da rotina, que lê a linha
      // depois da trava)
      const liberacao = (await m.db.query<{ f: string }>(
        "select pg_get_functiondef('interno.liberar_cobranca_automatica(date)'::regprocedure) as f")).rows[0].f
      assert.ok(liberacao.indexOf(TRAVA) < liberacao.indexOf('for update'), 'a trava antes do for update')
    })

    it('a trava fica com a transação até o fim, no botão, na rotina e na liberação', async () => {
      const m = await montar({ liberadaDesde: '2000-01-01' })
      const minhaTrava = async () =>
        (
          await m.db.query<{ n: number }>(
            `select count(*)::int as n from pg_locks
              where locktype = 'advisory' and pid = pg_backend_pid() and objsubid = 1
                and objid::bigint = (hashtext('comep: gerar cobranças')::bigint & 4294967295)`,
          )
        ).rows[0].n
      const naTransacao = async (acao: () => Promise<unknown>) => {
        await m.db.exec('begin')
        try {
          await acao()
          return await minhaTrava()
        } finally {
          await m.db.exec('commit')
        }
      }
      assert.equal(await como(m.db, m.tesouraria, () => naTransacao(() => m.db.query('select public.gerar_cobrancas(2027)'))), 1)
      assert.equal(await naTransacao(() => m.rodar(madrugada('2027-04-01'))), 1)
      assert.equal(await minhaTrava(), 0)
      await m.db.exec('update public.config_financeiro set cobranca_automatica_desde = null where id')
      assert.equal(await naTransacao(() => m.liberarEm(m.tesouraria, '2027-04-29')), 1)
      assert.equal(await m.liberadaDesde(), '2027-04-29')
      assert.equal(await minhaTrava(), 0)
    })
  })

  // Os menores do portão da cobrança (issue #144, 15/12/2026; a migração 20261215140000). Duas regras do presidente, agora
  // também depois da liberação: nada é cobrado sem o valor aprovado em assembleia, com a data e a ata (M1); e nenhuma
  // mensalidade nasce vencida, seja qual for o dia em que se gera (M3, M4 e M5).
  describe('os menores do portão (#144)', () => {
    type Valor = { categoria?: string; tipo?: string; valor: number; desde: string; assembleia?: boolean }
    /** Um valor lançado pela tesouraria, com ou sem a data da assembleia e a ata. Devolve o id. */
    const lancar = async (m: Montado, v: Valor) =>
      (
        await m.db.query<{ id: string }>(
          `insert into public.valores_contribuicao (categoria, tipo, valor, vigente_desde, aprovado_em_assembleia, ata)
           values ($1, $2, $3, $4, $5, $6) returning id`,
          [v.categoria ?? 'nao_presidente', v.tipo ?? 'mensal', v.valor, v.desde, v.assembleia ? '2027-03-20' : null, v.assembleia ? 'Ata 01/2027 (de mentira)' : null],
        )
      ).rows[0].id
    /** A tesouraria informa a assembleia num valor já lançado (o "só informar" da tela Valores e planos). */
    const informar = async (m: Montado, id: string) => {
      await m.db.query("select set_config('request.jwt.claim.sub', $1, false)", [m.tesouraria])
      await m.db.query("select interno.informar_assembleia_dos_valores(array[$1::uuid], '2028-03-25', 'Ata 01/2028 (de mentira)', '2028-03-26')", [id])
      await m.db.query("select set_config('request.jwt.claim.sub', '', false)")
    }
    const agoEm = async (m: Montado, inicio: string) =>
      (
        await m.db.query<{ id: string }>(
          "insert into public.encontros (tipo, titulo, inicio, local, situacao, convocado_em) values ('ago', 'AGO de teste', $1, 'Sede', 'convocado', now()) returning id",
          [inicio],
        )
      ).rows[0].id
    const escolherAnual = (m: Montado, nome: string, exercicio: number) =>
      como(m.db, m.tesouraria, () => m.db.query("select public.escolher_plano($1, $2, 'anual')", [m.pessoa[nome], exercicio]))
    const anualDe = async (m: Montado, nome: string) =>
      (await m.cobrancas(nome)).map((c) => ({ tipo: c.tipo, competencia: c.competencia, vencimento: c.vencimento, valor: c.valor }))

    describe('M1: depois da liberação, só o valor com a assembleia é cobrado', () => {
      it('o valor lançado sem a assembleia não é cobrado: vale o último aprovado, na mensalidade e no anual', async () => {
        const m = await montar()
        await m.liberarEm(m.tesouraria, '2027-04-05')
        const mensal = await lancar(m, { valor: 99, desde: '2028-04-01' })
        await lancar(m, { tipo: 'anual', valor: 990, desde: '2028-04-01' })
        await escolherAnual(m, 'reuniao', 2028)
        await m.rodar(madrugada('2028-04-01'))
        const de2028 = (await m.cobrancas('antigo')).filter((c) => c.exercicio === 2028)
        assert.equal(de2028.length, 12)
        assert.deepEqual([...new Set(de2028.map((c) => c.valor))], ['20.00'])
        assert.deepEqual((await m.cobrancas('reuniao')).filter((c) => c.exercicio === 2028).map((c) => [c.tipo, c.valor]), [['anual', '200.00']])
        // informada a assembleia, quem entra depois já nasce no valor novo (os de antes, pelo reajuste: a tela 10.13)
        await informar(m, mensal)
        await m.associar('maio', { admitido: '2028-05-02', cadastrado: '2028-05-02 10:00:00-03' })
        await m.rodar(madrugada('2028-05-03'))
        assert.deepEqual([...new Set((await m.cobrancas('maio')).map((c) => c.valor))], ['99.00'])
      })

      // antes da liberação, a categoria sem valor segura a liberação (liberar_cobranca_tela.test.ts); aqui, ela o perde depois
      it('a categoria que ficou sem valor depois da liberação: sem a assembleia, nada; com ela, só os meses que ainda vão vencer', async () => {
        const m = await montar()
        await m.liberarEm(m.tesouraria, '2027-04-05')
        await m.db.exec("update public.valores_contribuicao set arquivado_em = now() where categoria = 'nao_presidente' and arquivado_em is null")
        await m.associar('chegou', { admitido: '2015-03-10', cadastrado: '2027-04-06 10:00:00-03' })
        // sem nenhum valor da categoria, a rotina não gera nem falha
        assert.equal(await m.rodar(madrugada('2027-04-07')), 0)
        assert.deepEqual((await m.avisos(m.admin)).filter((a) => a.chave.startsWith('cobrancas-falhou')), [])
        const id = await lancar(m, { valor: 40, desde: '2027-04-01' })
        await m.rodar(madrugada('2027-06-13'))
        assert.deepEqual(await m.cobrancas('chegou'), [])
        await informar(m, id)
        await m.rodar(madrugada('2027-06-14'))
        // de abril a junho venceram antes do valor aprovado: não nascem
        assert.deepEqual((await m.cobrancas('chegou')).map((c) => c.competencia), MESES_2027.slice(3))
      })

      it('as telas mostram como "em vigor" o mesmo valor que a cobrança usa', async () => {
        const m = await montar()
        await m.db.exec("update public.valores_contribuicao set vigente_desde = '2026-04-01' where arquivado_em is null")
        const emVigor = () =>
          como(m.db, m.tesouraria, async () =>
            (await m.db.query<{ v: string }>("select valor::text as v from public.vw_valores_vigentes where categoria = 'nao_presidente' and tipo = 'mensal'")).rows.map((r) => r.v),
          )
        const id = await lancar(m, { valor: 99, desde: '2026-12-01' })
        // antes da liberação, nada é cobrado: a tela mostra o que está lançado, como sempre
        assert.deepEqual(await emVigor(), ['99.00'])
        await m.db.exec("update public.config_financeiro set cobranca_automatica_desde = '2026-12-01' where id")
        assert.deepEqual(await emVigor(), ['20.00'])
        await informar(m, id)
        assert.deepEqual(await emVigor(), ['99.00'])
      })
    })

    describe('M3 e M5: nenhuma mensalidade nasce vencida, seja qual for o dia em que se gera', () => {
      it('M3: mudar o dia de vencimento depois da liberação não faz nascer o mês que já venceu', async () => {
        const m = await montar()
        await m.liberarEm(m.tesouraria, '2027-04-12')
        assert.equal((await m.cobrancas('antigo')).length, 11)
        await m.db.exec('update public.config_financeiro set dia_vencimento_mensal = 20 where id')
        assert.equal(await m.rodar(madrugada('2027-04-25')), 0)
        assert.deepEqual((await m.cobrancas('antigo')).map((c) => c.competencia), MESES_2027.slice(1))
      })

      it('M5: a rotina que falhou no dia do vencimento não faz nascer vencida a mensalidade de quem chegou na véspera', async () => {
        const m = await montar()
        await m.liberarEm(m.tesouraria, '2027-04-05')
        await m.associar('vespera', { admitido: '2027-09-09', cadastrado: '2027-09-09 10:00:00-03' })
        await m.associar('vesperaAnual', { admitido: '2027-09-09', cadastrado: '2027-09-09 10:00:00-03' })
        await escolherAnual(m, 'vesperaAnual', 2027)
        // a de 10/09 não rodou
        await m.rodar(madrugada('2027-09-11'))
        assert.deepEqual((await m.cobrancas('vespera')).map((c) => c.competencia), MESES_2027.slice(6))
        assert.equal((await m.cobrancas('vespera'))[0].vencimento, '2027-10-10')
        // o anual cobre os mesmos meses: 6/12
        assert.deepEqual(await anualDe(m, 'vesperaAnual'), [{ tipo: 'anual', competencia: '2027-10', vencimento: '2027-10-10', valor: '100.00' }])
      })

      it('no próprio dia do vencimento, a mensalidade ainda nasce (não está vencida)', async () => {
        const m = await montar()
        await m.liberarEm(m.tesouraria, '2027-04-05')
        await m.associar('vespera', { admitido: '2027-09-09', cadastrado: '2027-09-09 10:00:00-03' })
        await m.rodar(madrugada('2027-09-10'))
        assert.equal((await m.cobrancas('vespera'))[0].vencimento, '2027-09-10')
      })

      it('o "Gerar agora" também: do exercício de hoje, só o que ainda não venceu', async () => {
        const m = await montar({ liberadaDesde: '2000-01-01' })
        await m.db.exec("update public.valores_contribuicao set vigente_desde = '2000-01-01' where arquivado_em is null")
        const exercicio = (await m.db.query<{ e: number; hoje: string }>("select interno.exercicio_de(current_date) as e, current_date::text as hoje")).rows[0]
        // o exercício já tinha sido gerado em 1º de abril; o "faltou" ficou sem nenhuma
        await gerarDesdeAbril(m.db, exercicio.e)
        await m.associar('faltou', { admitido: '2015-03-10', cadastrado: CADASTRADO_HA_TEMPO })
        await gerarAgora(m, m.tesouraria, exercicio.e)
        const vencimentos = Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(exercicio.e, 3 + i, 10)).toISOString().slice(0, 10))
        assert.deepEqual((await m.cobrancas('faltou')).map((c) => c.vencimento), vencimentos.filter((v) => v >= exercicio.hoje))
        // um exercício que já passou venceu inteiro
        assert.equal(await gerarAgora(m, m.tesouraria, exercicio.e - 1), 0)
      })

      it('o "Gerar agora" num exercício nunca gerado é a primeira geração dele: o mês que já venceu nasce com o vencimento seguinte, uma vez só', async () => {
        const m = await montar({ liberadaDesde: '2000-01-01' })
        await m.db.exec("update public.valores_contribuicao set vigente_desde = '2000-01-01' where arquivado_em is null")
        const { e, hoje } = (await m.db.query<{ e: number; hoje: string }>("select interno.exercicio_de(interno.hoje_comep()) as e, interno.hoje_comep()::text as hoje")).rows[0]
        await m.associar('faltou', { admitido: '2015-03-10', cadastrado: CADASTRADO_HA_TEMPO })
        await gerarAgora(m, m.tesouraria, e)
        const vencimentos = Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(e, 3 + i, 10)).toISOString().slice(0, 10))
        // de 11 a 31/03 já não há vencimento seguinte no exercício: nada nasce
        const seguinte = vencimentos.find((v) => v >= hoje)
        const esperados = seguinte ? vencimentos.map((v) => (v >= hoje ? v : seguinte)) : []
        assert.deepEqual((await m.cobrancas('faltou')).map((c) => c.vencimento), esperados)
        // de novo: nada a mais
        assert.equal(await gerarAgora(m, m.tesouraria, e), 0)
      })

      // o que já era devido não "nasce": volta
      describe('o que já era devido volta, mesmo vencido', () => {
        let m: Montado
        let exercicio: number
        before(async () => {
          m = await montar({ liberadaDesde: '2000-01-01' })
          await m.db.exec("update public.valores_contribuicao set vigente_desde = '2000-01-01' where arquivado_em is null")
          exercicio = (await m.db.query<{ e: number }>('select interno.exercicio_de(current_date) as e')).rows[0].e
          for (const nome of ['mensal', 'troca', 'anual', 'nasceuAnual']) await m.associar(nome, { admitido: '2000-01-01', cadastrado: CADASTRADO_HA_TEMPO })
          await escolherAnual(m, 'anual', exercicio)
          await escolherAnual(m, 'nasceuAnual', exercicio)
          await gerarDesdeAbril(m.db, exercicio)
        })

        it('quem escolhe o anual e volta ao mensal continua devendo os 12 meses', async () => {
          await escolherAnual(m, 'troca', exercicio)
          assert.equal((await m.cobrancas('troca')).length, 1)
          await como(m.db, m.tesouraria, () => m.db.query("select public.escolher_plano($1, $2, 'mensal')", [m.pessoa.troca, exercicio]))
          assert.equal((await m.cobrancas('troca')).length, 12)
        })

        it('a jubilação desfeita refaz o que ela cancelou: as mensalidades e o anual inteiro', async () => {
          await m.db.query(
            "update public.cobrancas set situacao = 'cancelada', cancelada_como = 'jubilado' where pessoa_id = any($1::uuid[]) and competencia <= make_date($2, 8, 1)",
            [[m.pessoa.mensal, m.pessoa.anual], exercicio],
          )
          assert.equal((await m.cobrancas('mensal')).length, 7)
          await m.rodar(madrugada(`${exercicio + 1}-03-25`))
          assert.equal((await m.cobrancas('mensal')).length, 12)
          assert.deepEqual((await anualDe(m, 'anual')).map((c) => [c.competencia, c.valor]), [[`${exercicio}-04`, '200.00']])
        })

        it('quem já nasceu no anual e passa ao mensal deve os 12 meses que o anual cobria', async () => {
          await como(m.db, m.tesouraria, () => m.db.query("select public.escolher_plano($1, $2, 'mensal')", [m.pessoa.nasceuAnual, exercicio]))
          assert.equal((await m.cobrancas('nasceuAnual')).length, 12)
        })
      })

      // o I1 do portão de 15/12/2026: o que volta é só o que a pessoa tinha
      describe('o mês que a pessoa nunca teve não nasce na volta', () => {
        const escolherMensal = (m: Montado, nome: string) =>
          como(m.db, m.tesouraria, () => m.db.query("select public.escolher_plano($1, 2027, 'mensal')", [m.pessoa[nome]]))

        it('quem chegou na véspera, com a rotina parada no dia 10: a ida e volta do anual, e a jubilação desfeita, não cobram setembro', async () => {
          const m = await montar()
          await m.liberarEm(m.tesouraria, '2027-04-05')
          for (const nome of ['vespera', 'soMensal', 'vesperaAnual']) {
            await m.associar(nome, { admitido: '2027-09-09', cadastrado: '2027-09-09 10:00:00-03' })
          }
          await escolherAnual(m, 'vesperaAnual', 2027)
          await m.rodar(madrugada('2027-09-11'))
          const antes = await m.cobrancas('vespera')
          assert.deepEqual(antes.map((c) => c.competencia), MESES_2027.slice(6))
          await escolherAnual(m, 'vespera', 2027)
          await escolherMensal(m, 'vespera')
          assert.deepEqual(await m.cobrancas('vespera'), antes)
          // escolher o mensal sem ter passado pelo anual também não
          await escolherMensal(m, 'soMensal')
          assert.deepEqual((await m.cobrancas('soMensal')).map((c) => c.competencia), MESES_2027.slice(6))
          // o anual que a jubilação cancelou volta pelos mesmos 6 meses
          const anual = await anualDe(m, 'vesperaAnual')
          await m.db.query("update public.cobrancas set situacao = 'cancelada', cancelada_como = 'jubilado' where pessoa_id = $1", [m.pessoa.vesperaAnual])
          await m.rodar(madrugada('2027-09-20'))
          assert.deepEqual(await anualDe(m, 'vesperaAnual'), anual)
        })

        it('a categoria aprovada em junho: a ida e volta do anual não cobra abril, maio e junho', async () => {
          const m = await montar()
          // a mensalidade sai depois da liberação (antes, ela seguraria a liberação); quem chega não tem cobrança até junho
          await m.liberarEm(m.tesouraria, '2027-04-05')
          await m.db.exec("update public.valores_contribuicao set arquivado_em = now() where categoria = 'nao_presidente' and tipo = 'mensal' and arquivado_em is null")
          await m.associar('chegou', { admitido: '2015-03-10', cadastrado: '2027-04-06 10:00:00-03' })
          await lancar(m, { valor: 40, desde: '2027-04-01', assembleia: true })
          await m.rodar(madrugada('2027-06-14'))
          const antes = await m.cobrancas('chegou')
          assert.deepEqual(antes.map((c) => c.competencia), MESES_2027.slice(3))
          await escolherAnual(m, 'chegou', 2027)
          await escolherMensal(m, 'chegou')
          assert.deepEqual(await m.cobrancas('chegou'), antes)
        })
      })
    })

    it('as funções novas: só a regra do valor (interno.valor_conta) é de quem tem login, por causa da view', async () => {
      const m = await montar()
      const pode = async (papel: string, funcao: string) =>
        (await m.db.query<{ p: boolean }>("select has_function_privilege($1, $2, 'execute') as p", [papel, funcao])).rows[0].p
      const regra = 'interno.valor_conta(public.categoria_contribuicao, public.tipo_valor, date, text)'
      assert.deepEqual([await pode('authenticated', regra), await pode('anon', regra)], [true, false])
      for (const funcao of [
        'interno.gerar_cobrancas_pessoa(uuid, integer, date)',
        'interno.valor_cobrado_no_instante(public.categoria_contribuicao, public.tipo_valor, date, timestamptz)',
        'interno.valor_aprovado_linha(public.categoria_contribuicao, public.tipo_valor, date, date)',
        'interno.ja_tinha_o_mes(uuid, date, boolean)',
        'interno.vencimento_da_mensalidade(date, date)',
        'interno.categorias_sem_mensalidade(date)',
      ]) {
        for (const papel of ['anon', 'authenticated', 'public']) assert.equal(await pode(papel, funcao), false, `${papel} ${funcao}`)
      }
      // a data em que a assembleia foi informada, só a função grava
      await assert.rejects(
        como(m.db, m.tesouraria, () => m.db.query('update public.valores_contribuicao set assembleia_informada_em = now()')),
        erroComCodigo('42501'),
      )
    })

    // a decisão do usuário de 16/12/2026 (o I2 do portão): na virada do exercício, o mês que a rotina perdeu não se perde
    describe('a rotina parada na virada do exercício: o mês que venceu antes da primeira geração nasce com o vencimento seguinte', () => {
      const de2028 = async (m: Montado, nome: string) =>
        (await m.cobrancas(nome)).filter((c) => c.exercicio === 2028).map((c) => [c.tipo, c.competencia, c.vencimento, c.valor])
      const mensais = (meses: string[], vencimentos: Record<string, string> = {}, valor = '20.00') =>
        meses.map((mes) => ['mensal', mes, vencimentos[mes] ?? `${mes}-10`, valor])
      const MESES_2028 = MESES_2027.map((mes) => `${Number(mes.slice(0, 4)) + 1}${mes.slice(4)}`)
      /** O que nasceu numa rotina do teste passa a ter nascido no dia dela (o banco grava o relógio de verdade). */
      const nasceramEm = (m: Montado, dia: string) =>
        m.db.query('update public.cobrancas set criado_em = $1::timestamptz where exercicio = 2028', [madrugada(dia)])
      /** A troca de plano em 12/05/2028: o que ela cria também passa a ter nascido nesse dia. */
      const trocar = async (m: Montado, nome: string, plano: string) => {
        await como(m.db, m.tesouraria, () => m.db.query('select public.escolher_plano($1, 2028, $2::public.tipo_valor)', [m.pessoa[nome], plano]))
        await m.db.query("update public.cobrancas set criado_em = '2028-05-12 10:00:00-03' where exercicio = 2028 and criado_em < '2028-04-01'")
      }

      it('parada de 01 a 10/04: abril nasce vencendo em 10/05, uma vez só; quem entrou depois não ganha abril', async () => {
        const m = await montar()
        await m.liberarEm(m.tesouraria, '2027-04-05')
        await agoEm(m, '2028-04-03 19:00:00-03')
        await escolherAnual(m, 'presidente', 2028)
        await m.associar('entrouNoDia10', { admitido: '2015-01-01', cadastrado: '2028-04-10 10:00:00-03' })
        await m.rodar(madrugada('2028-04-11'))
        const esperado = mensais(MESES_2028, { '2028-04': '2028-05-10' })
        for (const nome of ['antigo', 'semData', 'reuniao']) assert.deepEqual(await de2028(m, nome), esperado, nome)
        // o anual inteiro cobre abril também e não nasce vencido: a AGO já passou, vence com a primeira mensalidade
        assert.deepEqual(await de2028(m, 'presidente'), [['anual', '2028-04', '2028-05-10', '400.00']])
        assert.deepEqual(await de2028(m, 'entrouNoDia10'), mensais(MESES_2028.slice(1)))
        assert.deepEqual(await de2028(m, 'jubilado'), [])

        // uma vez só; e quem entra depois também não ganha abril
        await nasceramEm(m, '2028-04-11')
        await m.associar('entrouDepois', { admitido: '2015-01-01', cadastrado: '2028-04-20 10:00:00-03' })
        assert.equal(await m.rodar(madrugada('2028-04-21')), 11)
        assert.deepEqual(await de2028(m, 'entrouDepois'), mensais(MESES_2028.slice(1)))
        assert.equal(await m.rodar(madrugada('2028-05-11')), 0)

        // a ida e volta do anual devolve abril com o mesmo vencimento; e quem nasceu no anual não recebe abril já vencido
        await trocar(m, 'antigo', 'anual')
        await trocar(m, 'antigo', 'mensal')
        assert.deepEqual(await de2028(m, 'antigo'), esperado)
        await trocar(m, 'presidente', 'mensal')
        assert.deepEqual(await de2028(m, 'presidente'), mensais(MESES_2028, { '2028-04': '2028-05-10' }, '40.00'))
      })

      it('parada até 15/06: os três meses perdidos nascem vencendo em 10/07, também no anual de quem entrou em maio', async () => {
        const m = await montar()
        await m.liberarEm(m.tesouraria, '2027-04-05')
        await m.associar('maio', { admitido: '2028-05-02', cadastrado: '2028-05-02 10:00:00-03' })
        await escolherAnual(m, 'maio', 2028)
        await m.rodar(madrugada('2028-06-15'))
        assert.deepEqual(
          await de2028(m, 'antigo'),
          mensais(MESES_2028, { '2028-04': '2028-07-10', '2028-05': '2028-07-10', '2028-06': '2028-07-10' }),
        )
        // 11/12 de 200,00
        assert.deepEqual(await de2028(m, 'maio'), [['anual', '2028-05', '2028-07-10', '183.33']])
      })

      it('com a rotina em dia, nada muda: abril vence em 10/04 e não nasce de novo', async () => {
        const m = await montar()
        await m.liberarEm(m.tesouraria, '2027-04-05')
        await m.rodar(madrugada('2028-04-01'))
        await nasceramEm(m, '2028-04-01')
        assert.deepEqual(await de2028(m, 'antigo'), mensais(MESES_2028))
        // a jubilação desfeita em maio: quem era jubilado em abril nunca teve abril
        await m.db.query('update public.associados set jubilado = false where pessoa_id = $1', [m.pessoa.jubilado])
        await m.rodar(madrugada('2028-05-05'))
        assert.deepEqual(await de2028(m, 'jubilado'), mensais(MESES_2028.slice(1)))
        assert.deepEqual(await de2028(m, 'antigo'), mensais(MESES_2028))
      })
    })

    describe('M4: o anual inteiro de quem chega depois da AGO', () => {
      it('vence com a primeira mensalidade, não na AGO que já passou; e mexer na AGO não o puxa para trás', async () => {
        const m = await montar()
        await m.liberarEm(m.tesouraria, '2027-04-05')
        const ago = await agoEm(m, '2028-04-03 19:00:00-03')
        await m.associar('depois', { admitido: '2028-04-05', cadastrado: '2028-04-05 10:00:00-03' })
        await escolherAnual(m, 'depois', 2028)
        await m.rodar(madrugada('2028-04-06'))
        const esperado = [{ tipo: 'anual', competencia: '2028-04', vencimento: '2028-04-10', valor: '200.00' }]
        assert.deepEqual(await anualDe(m, 'depois'), esperado)
        // a cobrança nasceu em 06/04/2028 (o relógio do banco de teste é o de verdade)
        await m.db.query("update public.cobrancas set criado_em = '2028-04-06 03:00:00-03' where pessoa_id = $1", [m.pessoa.depois])
        await m.db.query("update public.encontros set situacao = 'realizado' where id = $1", [ago])
        assert.deepEqual(await anualDe(m, 'depois'), esperado)
        // remarcada para depois, o anual volta a vencer na AGO (a pergunta 18)
        await m.db.query("update public.encontros set situacao = 'convocado', inicio = '2028-04-28 19:00:00-03' where id = $1", [ago])
        assert.equal((await anualDe(m, 'depois'))[0].vencimento, '2028-04-28')
      })

      it('quem já estava no exercício continua vencendo na AGO', async () => {
        const m = await montar()
        await m.liberarEm(m.tesouraria, '2027-04-05')
        await agoEm(m, '2028-04-03 19:00:00-03')
        await escolherAnual(m, 'antigo', 2028)
        await m.rodar(madrugada('2028-04-01'))
        assert.equal((await anualDe(m, 'antigo')).at(-1)?.vencimento, '2028-04-03')
      })

      it('quem já tem as 12 mensalidades e escolhe o anual: até a AGO, vence nela; depois dela, com a mensalidade de abril', async () => {
        const m = await montar()
        await m.liberarEm(m.tesouraria, '2027-04-05')
        const ago = await agoEm(m, '2028-04-03 19:00:00-03')
        await m.rodar(madrugada('2028-04-01'))
        // a troca usa o relógio do banco: o dia de hoje passa a ser o do teste
        const hojeE = (dia: string) =>
          m.db.exec(`create or replace function interno.hoje_comep(p_agora timestamptz default now()) returns date language sql stable set search_path = '' as $$ select '${dia}'::date $$`)
        for (const [dia, nome, vencimento] of [
          ['2028-04-03', 'antigo', '2028-04-03'],
          ['2028-04-04', 'reuniao', '2028-04-10'],
        ] as const) {
          await hojeE(dia)
          await escolherAnual(m, nome, 2028)
          assert.deepEqual((await anualDe(m, nome)).at(-1), { tipo: 'anual', competencia: '2028-04', vencimento, valor: '200.00' }, dia)
        }
        // mexer na AGO não o puxa para trás
        await m.db.query("update public.cobrancas set criado_em = '2028-04-04 10:00:00-03' where pessoa_id = $1 and tipo = 'anual'", [m.pessoa.reuniao])
        await m.db.query("update public.encontros set situacao = 'realizado' where id = $1", [ago])
        assert.equal((await anualDe(m, 'reuniao')).at(-1)?.vencimento, '2028-04-10')
      })
    })

    describe('M6: os limites de dinheiro que estavam sem teste', () => {
      it('o primeiro mês segue o dia de vencimento da configuração, não o dia 10 fixo', async () => {
        for (const [dia, meses] of [
          ['2027-04-20', 12],
          ['2027-04-21', 11],
        ] as const) {
          const m = await montar()
          await m.db.exec('update public.config_financeiro set dia_vencimento_mensal = 20 where id')
          await m.liberarEm(m.tesouraria, dia)
          const lista = await m.cobrancas('antigo')
          assert.equal(lista.length, meses, dia)
          assert.equal(lista[0].vencimento, meses === 12 ? '2027-04-20' : '2027-05-20')
        }
      })

      it('março, o último mês do exercício, nasce: na liberação de 10/03/2028 e para quem é cadastrado em 09/03', async () => {
        const m = await montar()
        await escolherAnual(m, 'presidente', 2027)
        await m.liberarEm(m.tesouraria, '2028-03-10')
        assert.deepEqual((await m.cobrancas('antigo')).map((c) => [c.competencia, c.vencimento]), [['2028-03', '2028-03-10']])
        // o anual de um mês só: 1/12 de R$ 400,00
        assert.deepEqual(await anualDe(m, 'presidente'), [{ tipo: 'anual', competencia: '2028-03', vencimento: '2028-03-10', valor: '33.33' }])

        const outro = await montar()
        await outro.liberarEm(outro.tesouraria, '2027-04-05')
        await outro.associar('marco', { admitido: '2028-03-09', cadastrado: '2028-03-09 10:00:00-03' })
        await outro.rodar(madrugada('2028-03-10'))
        assert.deepEqual((await outro.cobrancas('marco')).map((c) => c.competencia), ['2028-03'])
      })

      it('liberada de 11 a 31/03, nada nasce: o exercício seguinte não é antecipado', async () => {
        const m = await montar()
        await m.liberarEm(m.tesouraria, '2028-03-11')
        assert.equal(await m.total(), 0)
        assert.equal(await m.rodar(madrugada('2028-03-31')), 0)
        assert.equal(await m.rodar(madrugada('2028-04-01')), 4 * 12)
      })

      it('liberada de 11 a 31/03, a trava olha os valores do exercício seguinte; até 10/03, também os de agora', async () => {
        const m = await montar({ valoresSemAssembleia: true })
        for (const categoria of ['nao_presidente', 'presidente_igreja']) {
          for (const tipo of ['mensal', 'anual']) await lancar(m, { categoria, tipo, valor: 50, desde: '2028-04-01', assembleia: true })
        }
        await assert.rejects(m.liberarEm(m.tesouraria, '2028-03-10'), erroComCodigo(RECUSADO))
        assert.equal(await m.liberarEm(m.tesouraria, '2028-03-11'), '2028-03-11')
      })
    })
  })

  describe('o agendamento (pg_cron)', () => {
    async function comCronDeMentira(db: PGlite) {
      await db.exec(`
        create schema cron;
        create table cron.agendados (nome text, agenda text, comando text);
        create function cron.schedule(p_nome text, p_agenda text, p_comando text) returns bigint language sql as $$
          insert into cron.agendados values (p_nome, p_agenda, p_comando) returning 1::bigint
        $$;
      `)
    }

    it('a migração agenda a rotina às 06h00 UTC (03h00 em Parauapebas), pelo agendar_rotina', () => {
      const migracao = readFileSync(
        join(import.meta.dirname, '..', '..', 'supabase', 'migrations', '20261208090000_cobranca_automatica.sql'),
        'utf8',
      )
      assert.match(migracao, /interno\.agendar_rotina\('gerar-cobrancas', '0 6 \* \* \*', 'select interno\.rodar_cobrancas\(\)'\)/)
    })

    it('com o pg_cron, fora do banco de teste, agenda; no banco de teste, não', async () => {
      const m = await montar()
      await comCronDeMentira(m.db)
      await m.db.exec("select interno.agendar_rotina('gerar-cobrancas', '0 6 * * *', 'select interno.rodar_cobrancas()')")
      assert.deepEqual((await m.db.query('select * from cron.agendados')).rows, [
        { nome: 'gerar-cobrancas', agenda: '0 6 * * *', comando: 'select interno.rodar_cobrancas()' },
      ])
      await m.db.exec('update interno.ambiente set de_teste = true')
      await m.db.exec("select interno.agendar_rotina('outra', '0 7 * * *', 'select 1')")
      assert.equal((await m.db.query('select * from cron.agendados')).rows.length, 1)
    })

    it('sem o pg_cron (o PGlite dos testes), não agenda e não dá erro', async () => {
      const m = await montar()
      const r = await m.db.query<{ agendou: boolean }>("select interno.agendar_rotina('x', '0 6 * * *', 'select 1') as agendou")
      assert.equal(r.rows[0].agendou, false)
    })
  })
})
