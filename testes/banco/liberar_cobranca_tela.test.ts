// A tela "Liberar a cobrança automática" (issue #135; a 10.12 revista, rodada 42, aprovada pelo presidente em
// 09/12/2026). O banco da liberação já existe (a 20261208180000: a trava R2, a geração na hora, uma vez só). Aqui, o que
// a tela precisa dele:
//   * a situação da liberação: se já foi liberada, quando, por quem e quantas cobranças nasceram na hora; e, antes, os
//     valores que a cobrança vai usar (com a assembleia que os aprovou, ou a falta dela), se a trava abre e o que nasce
//     se liberar hoje (o mês que não nasce, quantas mensalidades, o 1º vencimento, o anual proporcional, R1);
//   * o "só informar" (R2): se a assembleia manteve os valores, a tesouraria informa a data e a ata num valor já
//     lançado, sem arquivar e lançar de novo;
//   * a trava da liberação e a tela olham o MESMO conjunto de valores (interno.valores_da_liberacao): nada duplicado.
// Quem vê: a tesouraria, a presidência e o Conselho Fiscal (só vê). Dados de mentira.
// Rodar: npm test

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

const RECUSADO = 'P0001'

type Valor = {
  id: string
  categoria: string
  tipo: string
  valor: number
  vigente_desde: string
  aprovado_em_assembleia: string | null
  ata: string | null
  assembleia: string | null
  lancado_por: string | null
  lancado_em: string
  depois: boolean
  sem_assembleia: boolean
}

type Situacao = {
  hoje: string
  exercicio: number
  dia_vencimento: number
  liberada_em: string | null
  liberada_primeira_competencia: string | null
  liberada_as: string | null
  liberada_por: string | null
  liberada_por_papel: string | null
  geradas_na_liberacao: number | null
  pode_liberar: boolean
  categorias_sem_mensalidade: { categoria: string; comeca_em: string | null; lancar_desde: string; liberar_em: string | null }[]
  ativos: number
  jubilados: number
  exercicio_dos_valores: number
  valores: Valor[]
  nasce: {
    exercicio: number
    primeira_competencia: string | null
    mensalidades: number
    primeiro_vencimento: string | null
    meses_do_anual: number
    vencimento_anual: string | null
    anual: { categoria: string; inteiro: number; valor: number; mes_a_mes: boolean }[]
  }
}

/**
 * O banco do teste: a cobrança SEM a liberação (como na produção até a AGO), os 9 valores do regime especial valendo
 * desde 01/04/2027 (sem a assembleia, como na produção; ou já com ela), seis associados de mentira e as pessoas de cada
 * papel.
 */
async function montar(opcoes: { comAssembleia?: boolean } = {}) {
  const db = await criarBanco()
  await db.query('update public.config_financeiro set cobranca_automatica_desde = null where id')
  await db.query(
    `with antigos as (
      update public.valores_contribuicao set arquivado_em = now() where arquivado_em is null
      returning categoria, tipo, valor
    )
    insert into public.valores_contribuicao (categoria, tipo, valor, vigente_desde, aprovado_em_assembleia, ata, observacao)
    select categoria, tipo, valor, '2027-04-01', $1::date, $2, 'Regime especial (de mentira).' from antigos`,
    opcoes.comAssembleia ? ['2027-04-24', '02/2027'] : [null, null],
  )
  const igreja = (await db.query<{ id: string }>("insert into public.igrejas (nome) values ('Igreja Fictícia da Liberação') returning id")).rows[0].id
  const pessoa: Record<string, string> = {}
  const associar = async (nome: string, o: { preside?: boolean; jubilado?: boolean; situacao?: string } = {}) => {
    pessoa[nome] = (await db.query<{ id: string }>('insert into public.pessoas (nome) values ($1) returning id', [`Ministro ${nome} de Teste`])).rows[0].id
    await db.query(
      `insert into public.associados (pessoa_id, forma_admissao, admitido_em, jubilado, situacao, criado_em)
       values ($1, 'cadastro_inicial', '2015-03-10', $2, $3::public.situacao_associado, '2026-11-01 10:00:00-03')`,
      [pessoa[nome], o.jubilado ?? false, o.situacao ?? 'ativo'],
    )
    await db.query('insert into public.vinculos_igreja (pessoa_id, igreja_id, funcao, pastor_presidente) values ($1, $2, $3, $4)', [
      pessoa[nome],
      igreja,
      o.preside ? null : 'Pastor auxiliar',
      o.preside ?? false,
    ])
  }
  await associar('um')
  await associar('dois')
  await associar('presidente', { preside: true })
  await associar('jubilado', { jubilado: true })
  await associar('desligado', { situacao: 'desligado' })

  const usuario = async (perfil: string, nome: string) => {
    const id = await criarUsuario(db, `${perfil}.liberar@teste.local`, nome)
    await darPerfil(db, id, perfil)
    return id
  }
  const tesouraria = await usuario('tesouraria', 'Carlos Souza (de mentira)')
  const presidencia = await usuario('presidencia', 'Presidência da Liberação')
  const fiscal = await usuario('conselho_fiscal', 'José Martins (de mentira)')
  const secretaria = await usuario('secretaria', 'Secretaria da Liberação')
  const admin = await usuario('admin_tecnico', 'Administrador da Liberação')
  const ministro = await usuario('ministro', 'Ministro Comum da Liberação')

  /**
   * As funções internas (com o dia simulado) chamadas por alguém: o login de quem chama, sem trocar o papel do banco (a
   * API não as chama; ela chama as públicas, com o dia de hoje).
   */
  const comoQuem = async <T>(quem: string | null, acao: () => Promise<T>): Promise<T> => {
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [quem ?? ''])
    try {
      return await acao()
    } finally {
      await db.query("select set_config('request.jwt.claim.sub', '', false)")
    }
  }
  const situacaoEm = (quem: string | null, dia: string) =>
    comoQuem(quem, async () => (await db.query<{ s: Situacao }>('select interno.situacao_da_liberacao($1::date) as s', [dia])).rows[0].s)
  const liberarEm = (quem: string, dia: string) =>
    comoQuem(
      quem,
      async () =>
        (await db.query<{ d: string }>("select to_char(interno.liberar_cobranca_automatica($1::date), 'YYYY-MM-DD') as d", [dia])).rows[0].d,
    )
  const informarEm = (quem: string | null, ids: string[], data: string | null, ata: string | null, dia: string) =>
    comoQuem(
      quem,
      async () =>
        (await db.query<{ n: number }>('select interno.informar_assembleia_dos_valores($1::uuid[], $2::date, $3, $4::date) as n', [ids, data, ata, dia]))
          .rows[0].n,
    )
  const idsSemAssembleia = async () =>
    (
      await db.query<{ id: string }>(
        "select id from public.valores_contribuicao where arquivado_em is null and aprovado_em_assembleia is null order by categoria, tipo",
      )
    ).rows.map((r) => r.id)
  return { db, pessoa, tesouraria, presidencia, fiscal, secretaria, admin, ministro, comoQuem, situacaoEm, liberarEm, informarEm, idsSemAssembleia }
}

const DOS_QUE_PAGAM = ['nao_presidente/anual', 'nao_presidente/mensal', 'presidente_igreja/anual', 'presidente_igreja/mensal']
const chaves = (valores: Valor[]) => valores.map((v) => `${v.categoria}/${v.tipo}`).sort()

describe('A tela "Liberar a cobrança automática" (#135, a 10.12 revista da rodada 42)', () => {
  describe('quem vê a situação da liberação', () => {
    it('a tesouraria, a presidência e o Conselho Fiscal; a secretaria, o administrador técnico e o ministro, não', async () => {
      const m = await montar()
      for (const quem of [m.tesouraria, m.presidencia, m.fiscal]) {
        const s = await m.situacaoEm(quem, '2027-04-05')
        assert.equal(s.liberada_em, null, quem)
      }
      for (const quem of [m.secretaria, m.admin, m.ministro]) {
        await assert.rejects(m.situacaoEm(quem, '2027-04-05'), erroComCodigo('42501'), quem)
      }
    })

    it('as permissões: a função da API só para quem tem login (ela confere o papel); as internas, de ninguém', async () => {
      const m = await montar()
      const pode = async (papel: string, funcao: string) =>
        (await m.db.query<{ p: boolean }>("select has_function_privilege($1, $2, 'execute') as p", [papel, funcao])).rows[0].p
      for (const funcao of ['public.situacao_da_liberacao()', 'public.informar_assembleia_dos_valores(uuid[], date, text)']) {
        assert.equal(await pode('authenticated', funcao), true, funcao)
        for (const papel of ['anon', 'public']) assert.equal(await pode(papel, funcao), false, `${papel} ${funcao}`)
      }
      for (const funcao of [
        'interno.situacao_da_liberacao(date)',
        'interno.informar_assembleia_dos_valores(uuid[], date, text, date)',
        'interno.valores_da_liberacao(date)',
        'interno.assembleia_do_dia(date)',
      ]) {
        for (const papel of ['anon', 'authenticated', 'public']) assert.equal(await pode(papel, funcao), false, `${papel} ${funcao}`)
      }
      // o visitante nem chama a da API
      await assert.rejects(como(m.db, null, () => m.db.query('select public.situacao_da_liberacao()')), erroComCodigo('42501'))
      // pela API, com o dia de hoje: a tesouraria vê e informa; a secretaria, não
      const hoje = (await m.db.query<{ d: string }>("select to_char(interno.hoje_comep(), 'YYYY-MM-DD') as d")).rows[0].d
      const pelaApi = await como(m.db, m.tesouraria, () => m.db.query<{ s: Situacao }>('select public.situacao_da_liberacao() as s'))
      assert.equal(pelaApi.rows[0].s.hoje, hoje)
      await assert.rejects(como(m.db, m.secretaria, () => m.db.query('select public.situacao_da_liberacao()')), erroComCodigo('42501'))
      const [id] = await m.idsSemAssembleia()
      const informados = await como(m.db, m.tesouraria, () =>
        m.db.query<{ n: number }>("select public.informar_assembleia_dos_valores($1::uuid[], '2020-01-01', '01/2020') as n", [[id]]),
      )
      assert.equal(informados.rows[0].n, 1)
      await assert.rejects(
        como(m.db, m.secretaria, () => m.db.query("select public.informar_assembleia_dos_valores($1::uuid[], '2020-01-01', '01/2020')", [[id]])),
        erroComCodigo('42501'),
      )
    })
  })

  describe('antes da liberação: os valores que a cobrança vai usar e a trava (R2)', () => {
    it('sem a assembleia (como na produção hoje), a tela lista os 4 valores de quem paga, todos sem a assembleia, e não abre', async () => {
      const m = await montar()
      const s = await m.situacaoEm(m.tesouraria, '2027-04-05')
      assert.equal(s.pode_liberar, false)
      assert.deepEqual(chaves(s.valores), DOS_QUE_PAGAM)
      assert.ok(s.valores.every((v) => v.sem_assembleia && !v.depois && v.vigente_desde === '2027-04-01'), JSON.stringify(s.valores))
      // a trava da liberação concorda: recusa
      await assert.rejects(m.liberarEm(m.tesouraria, '2027-04-05'), erroComCodigo(RECUSADO))
    })

    it('com a data e a ata em cada um, abre; e mostra a assembleia (a AGO pela data), quem lançou e quando', async () => {
      const m = await montar({ comAssembleia: true })
      await m.db.query(
        `insert into public.encontros (tipo, titulo, inicio, local, situacao)
         values ('ago', 'AGO de mentira', '2027-04-24 19:00:00-03', 'Sede (de mentira)', 'realizado')`,
      )
      const s = await m.situacaoEm(m.presidencia, '2027-04-26')
      assert.equal(s.pode_liberar, true)
      assert.ok(s.valores.every((v) => !v.sem_assembleia && v.aprovado_em_assembleia === '2027-04-24' && v.ata === '02/2027'))
      assert.ok(s.valores.every((v) => v.assembleia === 'AGO'), JSON.stringify(s.valores.map((v) => v.assembleia)))
      const presidente = s.valores.find((v) => v.categoria === 'presidente_igreja' && v.tipo === 'anual')
      assert.equal(Number(presidente?.valor), 400)
      assert.equal(await m.liberarEm(m.tesouraria, '2027-04-26'), '2027-04-26')
    })

    it('sem o encontro daquele dia, a assembleia fica sem o tipo (a tela diz "a assembleia de …")', async () => {
      const m = await montar({ comAssembleia: true })
      const s = await m.situacaoEm(m.tesouraria, '2027-04-26')
      assert.ok(s.valores.every((v) => v.assembleia === null))
    })

    it('a tela e a trava olham o mesmo conjunto: um reajuste já lançado para outubro, sem a assembleia, segura as duas', async () => {
      const m = await montar({ comAssembleia: true })
      await m.db.query(
        "insert into public.valores_contribuicao (categoria, tipo, valor, vigente_desde) values ('nao_presidente', 'mensal', 25, '2027-10-01')",
      )
      const s = await m.situacaoEm(m.tesouraria, '2027-04-26')
      assert.equal(s.pode_liberar, false)
      const depois = s.valores.filter((v) => v.depois)
      assert.deepEqual(
        depois.map((v) => [v.categoria, v.tipo, Number(v.valor), v.vigente_desde, v.sem_assembleia]),
        [['nao_presidente', 'mensal', 25, '2027-10-01', true]],
      )
      await assert.rejects(m.liberarEm(m.tesouraria, '2027-04-26'), erroComCodigo(RECUSADO))
      // o conjunto da trava é o da tela, linha por linha
      const daTrava = await m.db.query<{ id: string }>("select id from interno.valores_da_liberacao('2027-04-26') order by id")
      assert.deepEqual(
        daTrava.rows.map((r) => r.id),
        s.valores.map((v) => v.id).sort(),
      )
    })

    it('sem nenhum valor de mensalidade e de anuidade, não abre (e a lista vem vazia)', async () => {
      const m = await montar({ comAssembleia: true })
      await m.db.query("update public.valores_contribuicao set arquivado_em = now() where arquivado_em is null and tipo in ('mensal', 'anual')")
      const s = await m.situacaoEm(m.tesouraria, '2027-04-26')
      assert.equal(s.pode_liberar, false)
      assert.deepEqual(s.valores, [])
      assert.deepEqual(s.categorias_sem_mensalidade, [
        { categoria: 'presidente_igreja', comeca_em: null, lancar_desde: '2027-05-01', liberar_em: null },
        { categoria: 'nao_presidente', comeca_em: null, lancar_desde: '2027-05-01', liberar_em: null },
      ])
      await assert.rejects(m.liberarEm(m.tesouraria, '2027-04-26'), erroComCodigo(RECUSADO))
    })

    // a coordenação do projeto, em 16/12/2026 (issue #144): toda categoria que paga precisa da mensalidade já em vigor quando a
    // cobrança começa; só a anuidade, ou só um valor futuro, não basta
    const arquivar = (m: Awaited<ReturnType<typeof montar>>, categoria: string, tipo: string) =>
      m.db.query(
        'update public.valores_contribuicao set arquivado_em = now() where arquivado_em is null and categoria = $1::public.categoria_contribuicao and tipo = $2::public.tipo_valor',
        [categoria, tipo],
      )
    const lancar = (m: Awaited<ReturnType<typeof montar>>, categoria: string, tipo: string, valor: number, desde: string) =>
      m.db.query(
        `insert into public.valores_contribuicao (categoria, tipo, valor, vigente_desde, aprovado_em_assembleia, ata)
         values ($1, $2, $3, $4, '2027-04-24', '02/2027')`,
        [categoria, tipo, valor, desde],
      )
    const lancarMensalidade = (m: Awaited<ReturnType<typeof montar>>, categoria: string, valor: number, desde: string) =>
      lancar(m, categoria, 'mensal', valor, desde)
    /** A liberação recusa dizendo o que falta, desde quando lançar e, se houver, o dia de esperar; não libera nem gera nada. */
    const recusa = async (m: Awaited<ReturnType<typeof montar>>, dia: string, falta: string, lancarDesde: string, esperar?: string) => {
      await assert.rejects(m.liberarEm(m.tesouraria, dia), (erro: unknown) => {
        assert.equal((erro as { code?: string }).code, RECUSADO)
        assert.equal(
          (erro as Error).message,
          'A cobrança só é liberada com a mensalidade de cada categoria que paga já em vigor. ' +
            `Falta: ${falta}. Lance a que vale desde ${lancarDesde} em Financeiro › Contribuições › Valores e planos, com a data da assembleia e a ata` +
            `${esperar ? `, ou espere para liberar a partir de ${esperar}` : ''}.`,
        )
        return true
      })
      assert.equal((await m.situacaoEm(m.tesouraria, dia)).liberada_em, null)
      assert.equal((await m.db.query<{ n: number }>('select count(*)::int as n from public.cobrancas')).rows[0].n, 0)
    }

    for (const [categoria, nome] of [
      ['presidente_igreja', 'Presidente da igreja'],
      ['nao_presidente', 'Os demais ministros'],
    ]) {
      it(`a categoria que paga e está sem a mensalidade segura as duas, com o nome dela (${nome}); lançada, abre, mesmo sem a anuidade`, async () => {
        const m = await montar({ comAssembleia: true })
        // só com a anuidade, não basta
        await arquivar(m, categoria, 'mensal')
        const s = await m.situacaoEm(m.tesouraria, '2027-04-26')
        assert.equal(s.pode_liberar, false)
        assert.deepEqual(s.categorias_sem_mensalidade, [{ categoria, comeca_em: null, lancar_desde: '2027-05-01', liberar_em: null }])
        await recusa(m, '2027-04-26', `${nome} (sem a mensalidade)`, '01/05/2027')
        // sem valor nenhum, também não
        await arquivar(m, categoria, 'anual')
        assert.deepEqual((await m.situacaoEm(m.tesouraria, '2027-04-26')).categorias_sem_mensalidade.map((c) => [c.categoria, c.comeca_em]), [[categoria, null]])
        // basta a mensalidade: sem a anuidade, quem escolheu o anual é cobrado por mês
        await lancarMensalidade(m, categoria, 21, '2027-04-01')
        const pronta = await m.situacaoEm(m.tesouraria, '2027-04-26')
        assert.equal(pronta.pode_liberar, true)
        assert.deepEqual(pronta.categorias_sem_mensalidade, [])
        assert.equal(await m.liberarEm(m.tesouraria, '2027-04-26'), '2027-04-26')
      })
    }

    it('a mensalidade que só começa depois não basta: diz desde quando (o valor mais próximo) e as duas saídas (issue #175)', async () => {
      const m = await montar({ comAssembleia: true })
      await arquivar(m, 'nao_presidente', 'mensal')
      await lancarMensalidade(m, 'nao_presidente', 30, '2028-01-01')
      await lancarMensalidade(m, 'nao_presidente', 25, '2027-10-01')
      const s = await m.situacaoEm(m.tesouraria, '2027-04-26')
      assert.equal(s.pode_liberar, false)
      assert.deepEqual(s.categorias_sem_mensalidade, [
        { categoria: 'nao_presidente', comeca_em: '2027-10-01', lancar_desde: '2027-05-01', liberar_em: '2027-09-11' },
      ])
      await recusa(m, '2027-04-26', 'Os demais ministros (a mensalidade só começa em 01/10/2027)', '01/05/2027', '11/09/2027')
      // com a outra categoria sem mensalidade nenhuma, esperar não resolve: só se fala em lançar
      await arquivar(m, 'presidente_igreja', 'mensal')
      await recusa(m, '2027-04-26', 'Presidente da igreja (sem a mensalidade); Os demais ministros (a mensalidade só começa em 01/10/2027)', '01/05/2027')
    })

    it('com duas datas diferentes, o dia de esperar é um só, o da categoria que demora mais (issue #175)', async () => {
      const m = await montar({ comAssembleia: true })
      await arquivar(m, 'nao_presidente', 'mensal')
      await lancarMensalidade(m, 'nao_presidente', 25, '2027-05-01')
      const duas = 'Presidente da igreja (a mensalidade só começa em 01/04/2027); Os demais ministros (a mensalidade só começa em 01/05/2027)'
      await recusa(m, '2027-02-05', duas, '01/02/2027', '11/04/2027')
      // é mesmo o primeiro dia em que a liberação passa: na véspera ainda falta uma
      await recusa(m, '2027-04-10', 'Os demais ministros (a mensalidade só começa em 01/05/2027)', '01/04/2027', '11/04/2027')
      assert.equal(await m.liberarEm(m.tesouraria, '2027-04-11'), '2027-04-11')
    })

    it('a cobrança começa no primeiro mês que ainda não venceu: a mensalidade de maio basta depois de 10/04, e não antes', async () => {
      const m = await montar({ comAssembleia: true })
      await arquivar(m, 'nao_presidente', 'mensal')
      await lancarMensalidade(m, 'nao_presidente', 25, '2027-05-01')
      assert.deepEqual((await m.situacaoEm(m.tesouraria, '2027-04-10')).categorias_sem_mensalidade, [
        { categoria: 'nao_presidente', comeca_em: '2027-05-01', lancar_desde: '2027-04-01', liberar_em: '2027-04-11' },
      ])
      assert.equal((await m.situacaoEm(m.tesouraria, '2027-04-11')).pode_liberar, true)
      assert.equal(await m.liberarEm(m.tesouraria, '2027-04-11'), '2027-04-11')
    })

    it('em março, com uma categoria já em vigor, a outra só desde abril segura até março vencer', async () => {
      const m = await montar({ comAssembleia: true })
      await lancarMensalidade(m, 'presidente_igreja', 30, '2026-04-01')
      assert.deepEqual((await m.situacaoEm(m.tesouraria, '2027-03-05')).categorias_sem_mensalidade, [
        { categoria: 'nao_presidente', comeca_em: '2027-04-01', lancar_desde: '2027-03-01', liberar_em: '2027-03-11' },
      ])
      await recusa(m, '2027-03-05', 'Os demais ministros (a mensalidade só começa em 01/04/2027)', '01/03/2027', '11/03/2027')
      assert.equal((await m.situacaoEm(m.tesouraria, '2027-03-11')).pode_liberar, true)
    })

    it('em março, só com a anuidade em vigor, também segura: março nasceria só para quem paga por ano (issue #175)', async () => {
      const m = await montar({ comAssembleia: true })
      await lancar(m, 'nao_presidente', 'anual', 200, '2026-04-01')
      await m.db.query("insert into public.planos_contribuicao (pessoa_id, exercicio, tipo) values ($1, 2026, 'anual')", [m.pessoa.um])
      // de 11/02 a 10/03, o primeiro mês por vencer é março
      for (const dia of ['2027-02-11', '2027-02-15', '2027-03-05', '2027-03-10']) {
        const s = await m.situacaoEm(m.tesouraria, dia)
        assert.equal(s.pode_liberar, false, dia)
        assert.deepEqual(
          s.categorias_sem_mensalidade.map((c) => [c.categoria, c.comeca_em, c.lancar_desde, c.liberar_em]),
          ['presidente_igreja', 'nao_presidente'].map((c) => [c, '2027-04-01', '2027-03-01', '2027-03-11']),
          dia,
        )
        const comeca = '(a mensalidade só começa em 01/04/2027)'
        await recusa(m, dia, `Presidente da igreja ${comeca}; Os demais ministros ${comeca}`, '01/03/2027', '11/03/2027')
      }
      // passado o vencimento de março, libera: nada nasce no exercício que acaba, e a rotina gera os 12 meses de cada um
      assert.equal(await m.liberarEm(m.tesouraria, '2027-03-11'), '2027-03-11')
      assert.equal((await m.db.query<{ n: number }>('select count(*)::int as n from public.cobrancas')).rows[0].n, 0)
      assert.equal((await m.db.query<{ n: number }>("select interno.rodar_cobrancas('2027-04-01 06:00:00+00') as n")).rows[0].n, 3 * 12)
    })

    it('o dia que a tela diz para esperar é o primeiro em que a categoria deixa de faltar, conferido dia a dia (issue #175)', async () => {
      const m = await montar({ comAssembleia: true })
      const P = 'presidente_igreja'
      const D = 'nao_presidente'
      const casos: { nome: string; dia?: number; hoje: string; valores: [string, string, string][]; esperado: [string, string][] }[] = [
        // só desde abril: a passagem de março para abril vale assim que fevereiro vence
        { nome: 'as duas só desde abril', hoje: '2027-01-05', valores: [[P, 'mensal', '2027-04-01'], [D, 'mensal', '2027-04-01']], esperado: [[P, '2027-02-11'], [D, '2027-02-11']] },
        // com algum valor já em vigor em março, é março que precisa vencer
        { nome: 'a anuidade em vigor', hoje: '2027-02-05', valores: [[D, 'anual', '2026-04-01'], [P, 'mensal', '2027-04-01'], [D, 'mensal', '2027-04-01']], esperado: [[P, '2027-03-11'], [D, '2027-03-11']] },
        { nome: 'a outra mensalidade em vigor', hoje: '2027-03-05', valores: [[P, 'mensal', '2026-04-01'], [D, 'mensal', '2027-04-01']], esperado: [[D, '2027-03-11']] },
        { nome: 'a outra só desde março', hoje: '2027-02-05', valores: [[P, 'mensal', '2027-03-01'], [D, 'mensal', '2027-04-01']], esperado: [[P, '2027-02-11'], [D, '2027-03-11']] },
        { nome: 'uma desde abril e a outra desde maio', hoje: '2027-02-05', valores: [[P, 'mensal', '2027-04-01'], [D, 'mensal', '2027-05-01']], esperado: [[P, '2027-02-11'], [D, '2027-04-11']] },
        // lançada com a data de um dia no meio do mês: o primeiro mês inteiro dela é o seguinte
        { nome: 'no meio do mês', hoje: '2027-06-05', valores: [[P, 'mensal', '2027-06-01'], [D, 'mensal', '2027-06-05']], esperado: [[D, '2027-06-11']] },
        { nome: 'no fim do mês', hoje: '2027-12-05', valores: [[P, 'mensal', '2027-04-01'], [D, 'mensal', '2028-01-31']], esperado: [[D, '2028-01-11']] },
        // com outro dia de vencimento
        { nome: 'vencimento no dia 28', dia: 28, hoje: '2027-02-05', valores: [[P, 'mensal', '2027-04-01'], [D, 'mensal', '2027-05-01']], esperado: [[P, '2027-03-01'], [D, '2027-04-29']] },
      ]
      for (const caso of casos) {
        await m.db.query('update public.config_financeiro set dia_vencimento_mensal = $1 where id', [caso.dia ?? 10])
        await m.db.query("update public.valores_contribuicao set arquivado_em = now() where arquivado_em is null and tipo in ('mensal', 'anual')")
        for (const [categoria, tipo, desde] of caso.valores) await lancar(m, categoria, tipo, 30, desde)
        const r = await m.db.query<{ categoria: string; diz: string; abre: string }>(
          `select c.categoria::text, to_char(c.liberar_em, 'YYYY-MM-DD') as diz,
                  (select to_char(min(d), 'YYYY-MM-DD') from generate_series($1::date, $1::date + 400, '1 day') d
                   where not exists (select 1 from interno.categorias_sem_mensalidade(d::date) x where x.categoria = c.categoria)) as abre
           from interno.categorias_sem_mensalidade($1::date) c order by c.categoria`,
          [caso.hoje],
        )
        assert.deepEqual(r.rows.map((l) => [l.categoria, l.diz]), caso.esperado, caso.nome)
        for (const l of r.rows) assert.equal(l.abre, l.diz, caso.nome)
      }
    })

    it('em fevereiro, com os valores só desde abril, ainda não: fevereiro e março ficariam sem cobrança', async () => {
      const m = await montar({ comAssembleia: true })
      const s = await m.situacaoEm(m.tesouraria, '2027-02-05')
      assert.equal(s.pode_liberar, false)
      assert.deepEqual(s.categorias_sem_mensalidade.map((c) => c.comeca_em), ['2027-04-01', '2027-04-01'])
    })

    it('a passagem para o mês seguinte é só a de março para abril: com as duas mensalidades só desde maio, em 05/04 não abre', async () => {
      const m = await montar({ comAssembleia: true })
      for (const categoria of ['presidente_igreja', 'nao_presidente']) {
        await arquivar(m, categoria, 'mensal')
        await lancarMensalidade(m, categoria, 30, '2027-05-01')
      }
      const s = await m.situacaoEm(m.tesouraria, '2027-04-05')
      assert.equal(s.pode_liberar, false)
      assert.deepEqual(s.categorias_sem_mensalidade.map((c) => c.comeca_em), ['2027-05-01', '2027-05-01'])
    })

    it('a mensalidade de R$ 0,00, lançada com a ata, é um valor: a liberação abre (a categoria isenta)', async () => {
      const m = await montar({ comAssembleia: true })
      await arquivar(m, 'nao_presidente', 'mensal')
      await arquivar(m, 'nao_presidente', 'anual')
      await lancarMensalidade(m, 'nao_presidente', 0, '2027-04-01')
      const s = await m.situacaoEm(m.tesouraria, '2027-04-26')
      assert.deepEqual(s.categorias_sem_mensalidade, [])
      assert.equal(s.pode_liberar, true)
      assert.equal(await m.liberarEm(m.tesouraria, '2027-04-26'), '2027-04-26')
    })

    it('o jubilado não paga: sem valor nenhum dele, a liberação abre', async () => {
      const m = await montar({ comAssembleia: true })
      await m.db.query("update public.valores_contribuicao set arquivado_em = now() where arquivado_em is null and categoria = 'jubilado'")
      const s = await m.situacaoEm(m.tesouraria, '2027-04-26')
      assert.deepEqual(s.categorias_sem_mensalidade, [])
      assert.equal(s.pode_liberar, true)
      assert.equal(await m.liberarEm(m.tesouraria, '2027-04-26'), '2027-04-26')
    })

    it('já liberada, nada muda: a categoria que ficou sem valor depois não desfaz nem recusa a liberação', async () => {
      const m = await montar({ comAssembleia: true })
      await m.liberarEm(m.tesouraria, '2027-04-26')
      await m.db.query("update public.valores_contribuicao set arquivado_em = now() where arquivado_em is null and categoria = 'nao_presidente'")
      assert.equal(await m.liberarEm(m.tesouraria, '2027-04-27'), '2027-04-26')
      assert.equal((await m.situacaoEm(m.tesouraria, '2027-04-27')).liberada_em, '2027-04-26')
    })

    it('os associados: os ativos e, entre eles, os jubilados (que não recebem); o desligado não conta', async () => {
      const m = await montar()
      const s = await m.situacaoEm(m.tesouraria, '2027-04-05')
      assert.equal(s.ativos, 4)
      assert.equal(s.jubilados, 1)
    })
  })

  describe('o que nasce se liberar hoje (a tela mostra antes; R1 e "nenhuma nasce vencida")', () => {
    // Para cada dia: a prévia de antes e o que a liberação gerou de fato, no mesmo dia, têm de ser iguais.
    const casos: [string, string, number, string, number][] = [
      // dia, a 1ª competência, as mensalidades, o 1º vencimento, os meses do anual
      ['2027-04-05', '2027-04-01', 12, '2027-04-10', 12],
      ['2027-04-10', '2027-04-01', 12, '2027-04-10', 12],
      ['2027-04-11', '2027-05-01', 11, '2027-05-10', 11],
      ['2027-04-26', '2027-05-01', 11, '2027-05-10', 11],
      ['2027-05-15', '2027-06-01', 10, '2027-06-10', 10],
    ]
    for (const [dia, primeira, mensalidades, vencimento, mesesDoAnual] of casos) {
      it(`liberada em ${dia}: a prévia é igual ao que a liberação gera`, async () => {
        const m = await montar({ comAssembleia: true })
        // quem escolheu o plano anual (o "dois")
        await m.db.query("insert into public.planos_contribuicao (pessoa_id, exercicio, tipo) values ($1, 2027, 'anual')", [m.pessoa.dois])
        const s = await m.situacaoEm(m.tesouraria, dia)
        assert.equal(s.nasce.exercicio, 2027)
        assert.equal(s.nasce.primeira_competencia, primeira)
        assert.equal(s.nasce.mensalidades, mensalidades)
        assert.equal(s.nasce.primeiro_vencimento, vencimento)
        assert.equal(s.nasce.meses_do_anual, mesesDoAnual)
        const anualDosDemais = s.nasce.anual.find((a) => a.categoria === 'nao_presidente')
        const anualDoPresidente = s.nasce.anual.find((a) => a.categoria === 'presidente_igreja')
        assert.equal(Number(anualDosDemais?.inteiro), 200)
        assert.equal(Number(anualDoPresidente?.inteiro), 400)

        await m.liberarEm(m.tesouraria, dia)
        const mensais = await m.db.query<{ c: string; v: string }>(
          "select to_char(competencia, 'YYYY-MM-DD') as c, to_char(vencimento, 'YYYY-MM-DD') as v from public.cobrancas where pessoa_id = $1 order by competencia",
          [m.pessoa.um],
        )
        assert.equal(mensais.rows.length, s.nasce.mensalidades)
        assert.equal(mensais.rows[0].c, s.nasce.primeira_competencia)
        assert.equal(mensais.rows[0].v, s.nasce.primeiro_vencimento)
        const anual = await m.db.query<{ valor: string; v: string }>(
          "select valor::text as valor, to_char(vencimento, 'YYYY-MM-DD') as v from public.cobrancas where pessoa_id = $1 and tipo = 'anual'",
          [m.pessoa.dois],
        )
        assert.equal(anual.rows.length, 1)
        assert.equal(Number(anual.rows[0].valor), Number(anualDosDemais?.valor))
        assert.equal(anual.rows[0].v, s.nasce.vencimento_anual)
      })
    }

    it('o anual proporcional pelos meses que nascem (R1): liberada em 26/04, 11/12 (R$ 366,67 e R$ 183,33)', async () => {
      const m = await montar({ comAssembleia: true })
      const s = await m.situacaoEm(m.tesouraria, '2027-04-26')
      assert.deepEqual(
        s.nasce.anual.map((a) => [a.categoria, Number(a.inteiro), Number(a.valor), a.mes_a_mes]).sort(),
        [
          ['nao_presidente', 200, 183.33, false],
          ['presidente_igreja', 400, 366.67, false],
        ],
      )
    })

    it('com um valor de outubro já lançado (o N2 da reconferência): a prévia é a conta da geração, mês a mês (330,00 e 229,17)', async () => {
      const m = await montar({ comAssembleia: true })
      // os anuais do exemplo do reajuste: 330 e 220 desde abril; 385 e 275 desde outubro, aprovados na mesma AGO
      await m.db.query("update public.valores_contribuicao set arquivado_em = now() where arquivado_em is null and tipo = 'anual'")
      await m.db.query(
        `insert into public.valores_contribuicao (categoria, tipo, valor, vigente_desde, aprovado_em_assembleia, ata, observacao) values
           ('presidente_igreja', 'anual', 330, '2027-04-01', '2027-04-24', '02/2027', 'De mentira.'),
           ('nao_presidente',    'anual', 220, '2027-04-01', '2027-04-24', '02/2027', 'De mentira.'),
           ('presidente_igreja', 'anual', 385, '2027-10-01', '2027-04-24', '02/2027', 'De mentira.'),
           ('nao_presidente',    'anual', 275, '2027-10-01', '2027-04-24', '02/2027', 'De mentira.')`,
      )
      await m.db.query("insert into public.planos_contribuicao (pessoa_id, exercicio, tipo) values ($1, 2027, 'anual'), ($2, 2027, 'anual')", [
        m.pessoa.dois,
        m.pessoa.presidente,
      ])
      const s = await m.situacaoEm(m.tesouraria, '2027-04-26')
      // maio a setembro no de abril e outubro a março no de outubro: (5 x 330 + 6 x 385)/12 e (5 x 220 + 6 x 275)/12
      assert.deepEqual(
        s.nasce.anual.map((a) => [a.categoria, Number(a.inteiro), Number(a.valor), a.mes_a_mes]).sort(),
        [
          ['nao_presidente', 220, 229.17, true],
          ['presidente_igreja', 330, 330, true],
        ],
      )
      assert.equal(s.nasce.meses_do_anual, 11)
      await m.liberarEm(m.tesouraria, '2027-04-26')
      const nasceram = await m.db.query<{ pessoa_id: string; valor: string }>(
        "select pessoa_id, valor::text as valor from public.cobrancas where tipo = 'anual' and arquivado_em is null",
      )
      const doAnual = (pessoa: string) => Number(nasceram.rows.find((c) => c.pessoa_id === pessoa)?.valor)
      assert.equal(nasceram.rows.length, 2)
      assert.equal(doAnual(m.pessoa.dois), 229.17)
      assert.equal(doAnual(m.pessoa.presidente), 330)
    })

    it('o anual inteiro vence na AGO, mas nunca antes do dia da liberação (a AGO em 03/04, liberada em 05/04: 10/04)', async () => {
      const m = await montar({ comAssembleia: true })
      await m.db.query(
        "insert into public.encontros (tipo, titulo, inicio, local, situacao) values ('ago', 'AGO de mentira', '2027-04-03 19:00:00-03', 'Sede (de mentira)', 'realizado')",
      )
      await m.db.query("insert into public.planos_contribuicao (pessoa_id, exercicio, tipo) values ($1, 2027, 'anual')", [m.pessoa.dois])
      const s = await m.situacaoEm(m.tesouraria, '2027-04-05')
      assert.equal(s.nasce.vencimento_anual, '2027-04-10')
      await m.liberarEm(m.tesouraria, '2027-04-05')
      const anual = await m.db.query<{ v: string }>(
        "select to_char(vencimento, 'YYYY-MM-DD') as v from public.cobrancas where pessoa_id = $1 and tipo = 'anual'",
        [m.pessoa.dois],
      )
      assert.equal(anual.rows[0].v, '2027-04-10')
      // a AGO depois do dia da liberação: vence na AGO
      const outro = await montar({ comAssembleia: true })
      await outro.db.query(
        "insert into public.encontros (tipo, titulo, inicio, local, situacao) values ('ago', 'AGO de mentira', '2027-04-24 19:00:00-03', 'Sede (de mentira)', 'convocado')",
      )
      assert.equal((await outro.situacaoEm(outro.tesouraria, '2027-04-05')).nasce.vencimento_anual, '2027-04-24')
    })

    it('liberada numa AGE de março, com os valores só desde abril: nada nasce no exercício que acaba (a rotina gera em 01/04)', async () => {
      const m = await montar({ comAssembleia: true })
      const s = await m.situacaoEm(m.tesouraria, '2027-03-05')
      assert.equal(s.nasce.exercicio, 2026)
      assert.equal(s.exercicio_dos_valores, 2026, 'liberada em 05/03, março ainda nasce: a trava olha os valores de 2026')
      assert.equal(s.nasce.mensalidades, 0)
      assert.equal(s.nasce.primeira_competencia, null)
      assert.deepEqual(s.categorias_sem_mensalidade, [], 'em março, sem mensalidade nenhuma em vigor, a cobrança começa em abril')
      assert.equal(s.pode_liberar, true)
      await m.liberarEm(m.tesouraria, '2027-03-05')
      assert.equal((await m.db.query<{ n: number }>('select count(*)::int as n from public.cobrancas')).rows[0].n, 0)
      assert.equal((await m.db.query<{ n: number }>("select interno.rodar_cobrancas('2027-04-01 06:00:00+00') as n")).rows[0].n, 3 * 12)
    })
  })

  describe('depois da liberação: quando, por quem e quantas nasceram na hora', () => {
    it('a tesouraria liberou em 26/04/2027: a data, o nome, o papel e as cobranças geradas na hora', async () => {
      const m = await montar({ comAssembleia: true })
      await m.liberarEm(m.tesouraria, '2027-04-26')
      const geradas = (await m.db.query<{ n: number }>('select count(*)::int as n from public.cobrancas')).rows[0].n
      assert.equal(geradas, 3 * 11)
      for (const quem of [m.tesouraria, m.presidencia, m.fiscal]) {
        const s = await m.situacaoEm(quem, '2027-04-27')
        assert.equal(s.liberada_em, '2027-04-26')
        assert.equal(s.liberada_primeira_competencia, '2027-05-01')
        assert.equal(s.liberada_por, 'Carlos Souza (de mentira)')
        assert.equal(s.liberada_por_papel, 'tesouraria')
        assert.equal(s.geradas_na_liberacao, geradas)
        assert.ok(s.liberada_as, 'o instante da liberação (da auditoria)')
        assert.equal(s.pode_liberar, false)
      }
      // a rotina de depois (que gera para o associado novo) não entra na conta das geradas na hora
      const novo = (await m.db.query<{ id: string }>("insert into public.pessoas (nome) values ('Ministro Novo de Teste') returning id")).rows[0].id
      await m.db.query(
        "insert into public.associados (pessoa_id, forma_admissao, admitido_em, situacao) values ($1, 'cadastro_inicial', '2015-03-10', 'ativo')",
        [novo],
      )
      await m.db.query("select interno.rodar_cobrancas('2027-04-28 06:00:00+00')")
      const depois = (await m.db.query<{ n: number }>('select count(*)::int as n from public.cobrancas')).rows[0].n
      assert.ok(depois > geradas, `a rotina gerou para o novo (${depois})`)
      assert.equal((await m.situacaoEm(m.tesouraria, '2027-04-28')).geradas_na_liberacao, geradas)
    })

    it('liberada pela presidência: o papel é a presidência', async () => {
      const m = await montar({ comAssembleia: true })
      await m.liberarEm(m.presidencia, '2027-04-26')
      const s = await m.situacaoEm(m.fiscal, '2027-04-26')
      assert.equal(s.liberada_por, 'Presidência da Liberação')
      assert.equal(s.liberada_por_papel, 'presidência')
    })

    it('liberada pelo dono do banco (o comep-teste, pela migração): a data, sem o nome', async () => {
      const m = await montar({ comAssembleia: true })
      await m.db.query("update public.config_financeiro set cobranca_automatica_desde = '2000-01-01' where id")
      const s = await m.situacaoEm(m.tesouraria, '2027-04-26')
      assert.equal(s.liberada_em, '2000-01-01')
      assert.equal(s.liberada_por, null)
      assert.equal(s.liberada_por_papel, null)
      // sem a hora e sem "as que nasceram na hora": não foi pela tela
      assert.equal(s.liberada_as, null)
      assert.equal(s.geradas_na_liberacao, null)
      assert.equal(s.pode_liberar, false)
    })
  })

  describe('o "só informar" a assembleia num valor já lançado (R2: a assembleia manteve os valores)', () => {
    it('a tesouraria informa a data e a ata dos valores sem a assembleia, e a liberação abre; fica na auditoria', async () => {
      const m = await montar()
      const ids = await m.idsSemAssembleia()
      assert.equal(ids.length, 9)
      assert.equal(await m.informarEm(m.tesouraria, ids, '2027-04-24', '  02/2027 \n', '2027-04-26'), 9)
      const linhas = await m.db.query<{ d: string; ata: string; n: number }>(
        `select to_char(aprovado_em_assembleia, 'YYYY-MM-DD') as d, ata, count(*)::int as n from public.valores_contribuicao
          where arquivado_em is null group by 1, 2`,
      )
      assert.deepEqual(linhas.rows, [{ d: '2027-04-24', ata: '02/2027', n: 9 }])
      // nada se apaga nem se arquiva: o mesmo valor, agora com a assembleia
      assert.equal((await m.db.query<{ n: number }>('select count(*)::int as n from public.valores_contribuicao where arquivado_em is null')).rows[0].n, 9)
      const auditoria = await m.db.query<{ n: number }>(
        `select count(*)::int as n from public.auditoria
          where tabela = 'valores_contribuicao' and operacao = 'UPDATE' and usuario_id = $1
            and dados_antes ->> 'aprovado_em_assembleia' is null and dados_depois ->> 'aprovado_em_assembleia' = '2027-04-24'`,
        [m.tesouraria],
      )
      assert.equal(auditoria.rows[0].n, 9)
      assert.equal((await m.situacaoEm(m.tesouraria, '2027-04-26')).pode_liberar, true)
      assert.equal(await m.liberarEm(m.tesouraria, '2027-04-26'), '2027-04-26')
    })

    it('a presidência também informa; o Conselho Fiscal, a secretaria, o administrador técnico e o ministro, não', async () => {
      const m = await montar()
      const ids = await m.idsSemAssembleia()
      for (const quem of [m.fiscal, m.secretaria, m.admin, m.ministro, null]) {
        await assert.rejects(m.informarEm(quem, ids, '2027-04-24', '02/2027', '2027-04-26'), erroComCodigo('42501'), String(quem))
      }
      assert.equal(await m.informarEm(m.presidencia, ids.slice(0, 2), '2027-04-24', '02/2027', '2027-04-26'), 2)
    })

    it('recusa: sem a data, a data depois de hoje ou antiga demais, a ata em branco (espaço, quebra de linha, tabulação ou espaço invisível) ou com mais de 200 letras, nenhum valor', async () => {
      const m = await montar()
      const ids = await m.idsSemAssembleia()
      const recusa = (texto: RegExp) => (erro: unknown) => {
        assert.equal((erro as { code?: string }).code, RECUSADO)
        assert.match((erro as Error).message, texto)
        return true
      }
      await assert.rejects(m.informarEm(m.tesouraria, ids, null, '02/2027', '2027-04-26'), recusa(/data da assembleia/))
      await assert.rejects(m.informarEm(m.tesouraria, ids, '2027-04-27', '02/2027', '2027-04-26'), recusa(/depois de hoje/))
      // o piso das datas do sistema (o mesmo da data da igreja): o portão de 10/12/2026 informou 01/01/0001
      for (const data of ['0001-01-01', '1899-12-31']) {
        await assert.rejects(m.informarEm(m.tesouraria, ids, data, '02/2027', '2027-04-26'), recusa(/antiga demais/), data)
      }
      // o espaço invisível (U+200B, U+FEFF) e o espaço que não quebra (U+00A0) também contam como ata em branco
      for (const ata of [null, '', '   ', '\n\t', ' \r\n ', '​', ' ​ ﻿ ', '-/-']) {
        await assert.rejects(m.informarEm(m.tesouraria, ids, '2027-04-24', ata, '2027-04-26'), recusa(/Informe a ata/), JSON.stringify(ata))
      }
      await assert.rejects(m.informarEm(m.tesouraria, ids, '2027-04-24', `Ata ${'1'.repeat(197)}`, '2027-04-26'), recusa(/200 caracteres/))
      await assert.rejects(m.informarEm(m.tesouraria, [], '2027-04-24', '02/2027', '2027-04-26'), recusa(/Escolha/))
      // nada mudou
      assert.equal((await m.idsSemAssembleia()).length, 9)
    })

    it('só informa: o valor que já tem a assembleia não muda (para mudar, arquivar e lançar de novo)', async () => {
      const m = await montar({ comAssembleia: true })
      const todos = (await m.db.query<{ id: string }>('select id from public.valores_contribuicao where arquivado_em is null')).rows.map((r) => r.id)
      await assert.rejects(
        m.informarEm(m.tesouraria, todos.slice(0, 1), '2027-04-25', '03/2027', '2027-04-26'),
        (erro: unknown) => (erro as { code?: string }).code === RECUSADO && /já tem a assembleia/.test((erro as Error).message),
      )
      const datas = await m.db.query<{ d: string }>(
        "select distinct to_char(aprovado_em_assembleia, 'YYYY-MM-DD') as d from public.valores_contribuicao where arquivado_em is null",
      )
      assert.deepEqual(datas.rows, [{ d: '2027-04-24' }])
    })

    it('a ata que só tinha espaço, quebra de linha ou espaço invisível conta como faltando: a trava segura e pode ser informada', async () => {
      const m = await montar()
      const todos = (await m.db.query<{ id: string }>('select id from public.valores_contribuicao where arquivado_em is null')).rows.map((r) => r.id)
      for (const ata of ['\n', '​', ' ﻿']) {
        await m.db.query("update public.valores_contribuicao set aprovado_em_assembleia = '2027-04-20', ata = $1 where arquivado_em is null", [ata])
        const s = await m.situacaoEm(m.tesouraria, '2027-04-26')
        assert.equal(s.pode_liberar, false, JSON.stringify(ata))
        assert.ok(s.valores.every((v) => v.sem_assembleia), JSON.stringify(ata))
        assert.equal(await m.informarEm(m.tesouraria, todos, '2027-04-24', `${'0'.repeat(193)}02/2027`, '2027-04-26'), 9, JSON.stringify(ata))
        assert.equal((await m.situacaoEm(m.tesouraria, '2027-04-26')).pode_liberar, true, JSON.stringify(ata))
      }
    })

    it('o valor arquivado e o que não existe: recusa tudo (um ato só, nada informado)', async () => {
      const m = await montar()
      const ids = await m.idsSemAssembleia()
      const arquivado = (
        await m.db.query<{ id: string }>(
          "insert into public.valores_contribuicao (categoria, tipo, valor, vigente_desde, arquivado_em) values ('nao_presidente', 'mensal', 1, '2030-04-01', now()) returning id",
        )
      ).rows[0].id
      for (const extra of [arquivado, '00000000-0000-4000-8000-000000000999']) {
        await assert.rejects(m.informarEm(m.tesouraria, [...ids, extra], '2027-04-24', '02/2027', '2027-04-26'), erroComCodigo(RECUSADO))
      }
      assert.equal((await m.idsSemAssembleia()).length, 9)
    })

    it('a API continua sem mudar a data e a ata direto (só o arquivar)', async () => {
      const m = await montar()
      const [id] = await m.idsSemAssembleia()
      await assert.rejects(
        como(m.db, m.tesouraria, () =>
          m.db.query("update public.valores_contribuicao set aprovado_em_assembleia = '2027-04-24', ata = 'x' where id = $1", [id]),
        ),
        erroComCodigo('42501'),
      )
    })
  })
})
