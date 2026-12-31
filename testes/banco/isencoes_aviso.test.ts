// O aviso de falha da rotina das isenções diz o que conferir (issue #249):
//   * o código do erro (o SQLSTATE, sem a mensagem nem nome) fica no aviso do administrador técnico, e só ele o vê;
//   * se alguma mensalidade pode ter vencido enquanto a rotina falhava, o aviso diz os meses que a tesouraria confere;
//   * com todos falhando, o aviso não diz que os outros foram conferidos.
// Nenhuma cobrança muda aqui: a conta de quem fica isento está em mensalidade_zero.test.ts. Dados de mentira.
// Rodar: npm test

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { como, criarBanco, criarUsuario, darPerfil } from './ambiente.ts'

const TITULO = 'A rotina das isenções falhou'
const MESES = ['2027-04', '2027-05', '2027-06', '2027-07', '2027-08', '2027-09', '2027-10', '2027-11', '2027-12', '2028-01', '2028-02', '2028-03']

/** Dois que deixaram de pagar em 04/08/2027 (ana e bia), um que paga (caio) e um jubilado, com o ano de 2027 em aberto. */
async function montar() {
  const db = await criarBanco()
  await db.exec(`update public.config_financeiro set cobranca_automatica_desde = '2027-04-05' where id;
    update public.valores_contribuicao set arquivado_em = now() where arquivado_em is null;
    insert into public.valores_contribuicao (categoria, tipo, valor, vigente_desde, aprovado_em_assembleia, ata, criado_em)
    values ('presidente_igreja', 'mensal', 40, '2027-04-01', '2027-03-20', 'Ata 01/2027 (de mentira)', '2027-03-21 15:00+00'),
           ('nao_presidente', 'mensal', 0, '2027-04-01', '2027-03-20', 'Ata 01/2027 (de mentira)', '2027-03-21 15:00+00')`)
  const pessoa: Record<string, string> = {}
  for (const nome of ['ana', 'bia', 'caio', 'jubilado']) {
    const igreja = (await db.query<{ id: string }>('insert into public.igrejas (nome) values ($1) returning id', [`Igreja Fictícia ${nome}`])).rows[0].id
    pessoa[nome] = (await db.query<{ id: string }>('insert into public.pessoas (nome) values ($1) returning id', [`Ministro ${nome} de Teste`])).rows[0].id
    await db.query(
      `insert into public.associados (pessoa_id, forma_admissao, admitido_em, jubilado, situacao, criado_em)
       values ($1, 'cadastro_inicial', '2015-03-10', $2, 'ativo', '2026-11-01 13:00+00')`,
      [pessoa[nome], nome === 'jubilado'],
    )
    const preside = nome === 'caio'
    await db.query(
      `insert into public.vinculos_igreja (pessoa_id, igreja_id, funcao, pastor_presidente, criado_em, atualizado_em)
       values ($1, $2, $3, $4, '2026-11-01 13:00+00', '2027-08-04 15:00+00')`,
      [pessoa[nome], igreja, preside ? null : 'Pastor auxiliar', preside],
    )
    if (nome === 'jubilado') continue
    await db.query(
      `insert into public.cobrancas (pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor)
       select $1, 2027, 'mensal', d::date, d::date + 9, 'presidente_igreja', 40 from generate_series('2027-04-01'::date, '2028-03-01', interval '1 month') d`,
      [pessoa[nome]],
    )
  }
  const usuario: Record<string, string> = {}
  for (const perfil of ['admin_tecnico', 'tesouraria', 'presidencia']) {
    usuario[perfil] = await criarUsuario(db, `${perfil}.aviso@teste.local`, `Usuário ${perfil} de Teste`)
    await darPerfil(db, usuario[perfil], perfil)
  }
  /** O erro de mentira na conta do valor de quem está na lista. A mensagem leva o nome, como um erro de verdade poderia. */
  await db.exec(`create table interno.falha_de_mentira (pessoa_id uuid, codigo text);
    alter function interno.valor_do_plano(uuid, public.categoria_contribuicao, date) rename to valor_do_plano_certo;
    create function interno.valor_do_plano(p uuid, c public.categoria_contribuicao, d date) returns public.valores_contribuicao
    language plpgsql stable as $$ declare v text; begin
      select f.codigo into v from interno.falha_de_mentira f where f.pessoa_id = p;
      if v is not null then raise exception 'quebra de Ministro ana de Teste' using errcode = v, detail = 'cadastro de mentira'; end if;
      return interno.valor_do_plano_certo(p, c, d); end $$`)
  const falhar = async (codigos: Record<string, string>) => {
    await db.exec('delete from interno.falha_de_mentira')
    for (const [nome, codigo] of Object.entries(codigos)) await db.query('insert into interno.falha_de_mentira values ($1, $2)', [pessoa[nome], codigo])
  }
  /** O registro do servidor (os avisos do PostgreSQL) da última noite. */
  let registro: string[] = []
  const madrugada = async (dia: string) => {
    registro = []
    const r = await db.query<{ n: number }>('select interno.isentar_meses_seguintes($1::timestamptz) as n', [`${dia} 05:50:00+00`], {
      onNotice: (n) => registro.push(`${n.severity}: ${n.message}`),
    })
    return r.rows[0].n
  }
  /** O aviso daquela noite no sino de quem está logado: um por noite, ou nenhum. */
  const aviso = async (perfil: string, dia: string) => {
    const r = await como(db, usuario[perfil], () =>
      db.query<{ texto: string }>('select texto from public.notificacoes where titulo = $1 and chave = $2', [TITULO, `isencoes-falhou:${dia}`]),
    )
    assert.ok(r.rows.length <= 1, `${perfil}: ${r.rows.length} avisos em ${dia}`)
    return r.rows[0]?.texto ?? null
  }
  const abertas = async (nome: string) =>
    (await db.query<{ mes: string }>("select to_char(competencia, 'YYYY-MM') as mes from public.cobrancas where pessoa_id = $1 and situacao = 'aberta' order by 1", [pessoa[nome]])).rows.map((r) => r.mes)
  return { db, pessoa, usuario, falhar, madrugada, aviso, abertas, registro: () => registro }
}

describe('O aviso de falha da rotina das isenções (#249)', () => {
  describe('o código do erro', () => {
    it('vai no aviso do administrador técnico, sem a mensagem nem o nome; a tesouraria recebe o aviso sem ele', async () => {
      const m = await montar()
      await m.falhar({ ana: '40P01' })
      assert.equal(await m.madrugada('2027-08-05'), 7)
      assert.equal(
        await m.aviso('tesouraria', '2027-08-05'),
        'A rotina que isenta quem deixou de pagar teve um erro com 1 associado hoje: pode ter ficado mensalidade sem conferir. ' +
          'As dos outros foram conferidas. Ela tenta de novo na próxima madrugada; o administrador técnico confere o erro.',
      )
      assert.equal(await m.aviso('admin_tecnico', '2027-08-05'), `${await m.aviso('tesouraria', '2027-08-05')} Código do erro: 40P01.`)
      assert.equal(await m.aviso('presidencia', '2027-08-05'), null)
      // no registro do servidor também só o código
      assert.deepEqual(m.registro(), ['WARNING: comep: a rotina das isenções teve erro (SQLSTATE 40P01); 1 associado(s) para trás'])
      // repetir na mesma noite não repete o aviso
      await m.madrugada('2027-08-05')
      assert.match((await m.aviso('admin_tecnico', '2027-08-05'))!, /40P01/)
    })

    it('o aviso abre "Situação dos ministros", onde está quem está em atraso', async () => {
      const m = await montar()
      await m.falhar({ ana: '40P01' })
      await m.madrugada('2027-08-05')
      const r = await m.db.query('select distinct link from public.notificacoes where titulo = $1', [TITULO])
      assert.deepEqual(r.rows, [{ link: '/financeiro/contribuicoes' }])
    })

    it('dois erros diferentes: os dois códigos, cada um uma vez', async () => {
      const m = await montar()
      await m.falhar({ ana: '40P01', bia: '22012' })
      await m.madrugada('2027-08-05')
      assert.match((await m.aviso('admin_tecnico', '2027-08-05'))!, / Código do erro: 22012, 40P01\.$/)
    })

    it('a presidência, que lê a auditoria, não vê o código: nem quando o aviso nasce, nem quando é lido', async () => {
      const m = await montar()
      await m.falhar({ ana: '40P01' })
      await m.madrugada('2027-08-05')
      await como(m.db, m.usuario.admin_tecnico, () => m.db.query('select public.marcar_notificacoes_lidas(null)'))
      const linhas = await como(m.db, m.usuario.presidencia, () =>
        m.db.query<{ operacao: string; t: string }>(
          "select operacao, coalesce(dados_antes::text, '') || coalesce(dados_depois::text, '') as t from public.auditoria where tabela = 'notificacoes' order by id",
        ),
      )
      const daFalha = linhas.rows.filter((l) => l.t.includes('isencoes-falhou:'))
      assert.deepEqual([...new Set(daFalha.map((l) => l.operacao))].sort(), ['INSERT', 'UPDATE'])
      for (const l of daFalha) assert.ok(!l.t.includes('40P01'), l.t)
      // só o texto que leva o código fica protegido: o da tesouraria se lê
      assert.deepEqual(daFalha.map((l) => [l.operacao, l.t.includes('(protegido)'), l.t.includes('As dos outros foram conferidas.')]).sort(), [
        ['INSERT', false, true],
        ['INSERT', true, false],
        ['UPDATE', true, false],
      ])
    })

    it('quem é da tesouraria e administrador técnico recebe um aviso só, com o código', async () => {
      const m = await montar()
      await darPerfil(m.db, m.usuario.tesouraria, 'admin_tecnico')
      await m.falhar({ ana: '40P01' })
      await m.madrugada('2027-08-05')
      assert.match((await m.aviso('tesouraria', '2027-08-05'))!, /40P01/)
    })

    it('o erro que passa na segunda tentativa não deixa ninguém para trás: sem aviso, com o código no registro do servidor', async () => {
      const m = await montar()
      // só a primeira conta da noite falha (a sequência não volta atrás com o erro)
      await m.db.exec(`create sequence interno.vez_de_mentira;
        create or replace function interno.valor_do_plano(p uuid, c public.categoria_contribuicao, d date) returns public.valores_contribuicao
        language plpgsql volatile as $$ begin
          if nextval('interno.vez_de_mentira') = 1 then raise exception 'quebra de mentira' using errcode = '40P01'; end if;
          return interno.valor_do_plano_certo(p, c, d); end $$`)
      assert.equal(await m.madrugada('2027-08-05'), 14)
      assert.equal(await m.aviso('admin_tecnico', '2027-08-05'), null)
      assert.deepEqual(m.registro(), ['WARNING: comep: a rotina das isenções teve erro (SQLSTATE 40P01); 0 associado(s) para trás'])
      // a noite sem erro não escreve nada
      assert.equal(await m.madrugada('2027-08-06'), 0)
      assert.deepEqual(m.registro(), [])
    })

    it('o erro ao mandar o aviso não desfaz as isenções da noite, e o código dele fica no registro do servidor', async () => {
      const m = await montar()
      await m.falhar({ ana: '40P01' })
      await m.db.exec(`create function interno.quebra_do_aviso() returns trigger language plpgsql as $$ begin
          raise exception 'quebra de Ministro ana de Teste' using errcode = '53100'; end $$;
        create trigger quebra_do_aviso before insert on public.notificacoes for each row execute function interno.quebra_do_aviso()`)
      assert.equal(await m.madrugada('2027-08-05'), 7)
      assert.deepEqual(await m.abertas('bia'), MESES.slice(0, 5))
      assert.equal(await m.aviso('tesouraria', '2027-08-05'), null)
      assert.deepEqual(m.registro(), [
        // os avisos de quem deixou de pagar (a bia) também não saíram
        'WARNING: comep: o aviso da isenção a um associado não saiu (SQLSTATE 53100)',
        'WARNING: comep: o aviso à tesouraria, de quem passou a isento, não saiu (SQLSTATE 53100)',
        'WARNING: comep: a rotina das isenções teve erro (SQLSTATE 40P01); 1 associado(s) para trás',
        'WARNING: comep: o aviso da falha das isenções não saiu (SQLSTATE 53100)',
      ])
    })
  })

  describe('a falha que passa do vencimento', () => {
    const conferir = (meses: string) =>
      ` Nestes meses, alguma mensalidade pode ter vencido (ou vencer hoje) sem essa conferência: ${meses}. A tesouraria confere quem já tinha deixado de pagar antes de o mês começar: a rotina não muda o que já venceu.`

    it('o aviso diz os meses atingidos, do dia do vencimento em diante, enquanto a falha durar', async () => {
      const m = await montar()
      // anotada na véspera: agosto é o mês da mudança e continua devido; por isso, não entra
      await m.madrugada('2027-08-05')
      await m.db.exec("update public.cobrancas set situacao = 'aberta', cancelada_como = null, isenta_por = null, observacao = null where situacao = 'cancelada'")
      await m.falhar({ ana: '40P01' })
      for (const dia of ['2027-08-10', '2027-09-09']) {
        await m.madrugada(dia)
        assert.doesNotMatch((await m.aviso('tesouraria', dia))!, /Nestes meses/, dia)
      }
      await m.madrugada('2027-09-10')
      assert.ok((await m.aviso('tesouraria', '2027-09-10'))!.includes(`${'As dos outros foram conferidas.'}${conferir('09/2027')} Ela tenta`))
      await m.madrugada('2027-10-10')
      await m.madrugada('2027-10-15')
      for (const perfil of ['tesouraria', 'admin_tecnico']) assert.ok((await m.aviso(perfil, '2027-10-15'))!.includes(conferir('09/2027, 10/2027')), perfil)
      // o que a tesouraria já resolveu sai da lista
      await m.db.query("update public.cobrancas set situacao = 'cancelada', cancelada_como = 'manual' where pessoa_id = $1 and competencia = '2027-09-01'", [m.pessoa.ana])
      await m.madrugada('2027-10-16')
      assert.ok((await m.aviso('tesouraria', '2027-10-16'))!.includes(conferir('10/2027')))
      // consertada, a regra de sempre: a vencida continua em aberto, e as outras saem
      await m.falhar({})
      assert.equal(await m.madrugada('2027-10-17'), 5)
      assert.equal(await m.aviso('tesouraria', '2027-10-17'), null)
      assert.deepEqual(await m.abertas('ana'), [...MESES.slice(0, 5), '2027-10'])
    })

    it('sem saber desde quando a pessoa não paga, o mês da mudança também entra para conferir', async () => {
      const m = await montar()
      await m.falhar({ ana: '40P01' })
      await m.madrugada('2027-08-10')
      assert.ok((await m.aviso('tesouraria', '2027-08-10'))!.includes(conferir('08/2027')))
      // na virada do ano, na ordem dos meses
      await m.madrugada('2027-12-10')
      await m.madrugada('2028-01-10')
      assert.ok((await m.aviso('tesouraria', '2028-01-10'))!.includes(conferir('08/2027, 12/2027, 01/2028')))
    })

    it('quem falhou na noite do vencimento era outra pessoa: o aviso só diz que pode ter vencido', async () => {
      const m = await montar()
      await m.madrugada('2027-08-05') // ana e bia já isentas de setembro em diante
      await m.falhar({ bia: '40P01' })
      await m.madrugada('2027-09-10')
      assert.doesNotMatch((await m.aviso('tesouraria', '2027-09-10'))!, /Nestes meses/)
      // o caio paga e foi conferido em 10/09: o setembro dele é devido
      await m.falhar({ caio: '40P01' })
      await m.madrugada('2027-10-15')
      const texto = (await m.aviso('tesouraria', '2027-10-15'))!
      assert.ok(texto.includes(conferir('09/2027')), texto)
      assert.doesNotMatch(texto, /mensalidade venceu/)
    })

    it('a dívida de antes da falha não entra: a rotina não falhou no vencimento dela', async () => {
      const m = await montar()
      await m.falhar({ caio: '40P01' })
      await m.madrugada('2027-09-15')
      assert.doesNotMatch((await m.aviso('tesouraria', '2027-09-15'))!, /Nestes meses/)
    })
  })

  describe('com todos falhando', () => {
    it('o aviso não diz que os outros foram conferidos; o jubilado, que a rotina não confere, não conta', async () => {
      const m = await montar()
      await m.falhar({ ana: '40P01', bia: '40P01', caio: '40P01' })
      assert.equal(await m.madrugada('2027-08-05'), 0)
      assert.equal(
        await m.aviso('tesouraria', '2027-08-05'),
        'A rotina que isenta quem deixou de pagar teve um erro hoje com todos os associados que ela confere (3): pode ter ficado ' +
          'mensalidade sem conferir. Ela tenta de novo na próxima madrugada; o administrador técnico confere o erro.',
      )
      // com um a menos, os outros existem
      await m.falhar({ ana: '40P01', bia: '40P01' })
      await m.madrugada('2027-08-06')
      assert.match((await m.aviso('tesouraria', '2027-08-06'))!, /teve um erro com 2 associados hoje: .* As dos outros foram conferidas\./)
    })
  })

  // Quem deixou de pagar recebe um aviso só; a tesouraria, um por dia, só com os números (coordenação, 31/12/2026)
  describe('os avisos de quem deixou de pagar', () => {
    /** O de sempre, mais a anuidade: quem preside paga R$ 480,00; os demais, R$ 0,00. O davi deixou de presidir em 04/08 e deve a anuidade. */
    async function comAnuidade() {
      const m = await montar()
      await m.db.exec(`insert into public.valores_contribuicao (categoria, tipo, valor, vigente_desde, aprovado_em_assembleia, ata, criado_em)
        values ('presidente_igreja', 'anual', 480, '2027-04-01', '2027-03-20', 'Ata 01/2027 (de mentira)', '2027-03-21 15:00+00'),
               ('nao_presidente', 'anual', 0, '2027-04-01', '2027-03-20', 'Ata 01/2027 (de mentira)', '2027-03-21 15:00+00')`)
      const davi = (await m.db.query<{ id: string }>("insert into public.pessoas (nome) values ('Ministro davi de Teste') returning id")).rows[0].id
      m.pessoa.davi = davi
      const igreja = (await m.db.query<{ id: string }>("insert into public.igrejas (nome) values ('Igreja Fictícia davi') returning id")).rows[0].id
      await m.db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em, situacao, criado_em) values ($1, 'cadastro_inicial', '2015-03-10', 'ativo', '2026-11-01 13:00+00')", [davi])
      await m.db.query("insert into public.vinculos_igreja (pessoa_id, igreja_id, funcao, pastor_presidente, criado_em, atualizado_em) values ($1, $2, 'Pastor auxiliar', false, '2026-11-01 13:00+00', '2027-08-04 15:00+00')", [davi, igreja])
      await m.db.query("insert into public.planos_contribuicao (pessoa_id, exercicio, tipo) values ($1, 2027, 'anual')", [davi])
      await m.db.query(
        "insert into public.cobrancas (pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor) values ($1, 2027, 'anual', '2027-04-01', '2027-04-30', 'presidente_igreja', 480)",
        [davi],
      )
      return m
    }
    type Montado = Awaited<ReturnType<typeof montar>>
    /** Os avisos do dia a quem cuida das cobranças (a tesouraria): o texto e onde abre. */
    const daTesouraria = async (m: Montado) =>
      (await m.db.query<{ texto: string; link: string; pessoa: string }>("select n.texto, n.link, p.nome as pessoa from public.notificacoes n join public.pessoas p on p.id = n.pessoa_id where n.chave like 'isentos:%' order by n.criado_em")).rows
    const textos = async (m: Montado) => (await daTesouraria(m)).map((l) => l.texto)
    const daPessoa = async (m: Montado, nome: string) =>
      (await m.db.query<{ texto: string }>("select texto from public.notificacoes where pessoa_id = $1 order by criado_em", [m.pessoa[nome]])).rows.map((l) => l.texto)
    const preside = async (m: Montado, nome: string, sim: boolean, dia: string) => {
      await m.db.exec('alter table public.vinculos_igreja disable trigger tocar_atualizado_em')
      await m.db.query("update public.vinculos_igreja set pastor_presidente = $2, funcao = $3, atualizado_em = $4::date + time '15:00' where pessoa_id = $1", [m.pessoa[nome], sim, sim ? null : 'Pastor auxiliar', dia])
      await m.db.exec('alter table public.vinculos_igreja enable trigger tocar_atualizado_em')
    }
    const gerar = (m: Montado, dia: string) => m.db.query('select interno.rodar_cobrancas($1::timestamptz)', [`${dia} 06:00:00+00`])

    it('a tesouraria: um aviso, com quantos passaram a isentos e quantas anuidades estão em aberto; sem nomes, e só no dia em que houve', async () => {
      const m = await comAnuidade()
      await m.madrugada('2027-08-05')
      assert.deepEqual(await daTesouraria(m), [
        { texto: 'Hoje, 3 associados passaram a isentos. 1 deles tem a anuidade em aberto: confira.', link: '/financeiro/contribuicoes', pessoa: 'Usuário tesouraria de Teste' },
      ])
      // de novo no mesmo dia, e nos seguintes: nada a mais
      for (const dia of ['2027-08-05', '2027-08-06', '2027-09-10']) await m.madrugada(dia)
      assert.equal((await textos(m)).length, 1)
    })

    it('um só, no singular; sem anuidade, a frase para antes; todos com a anuidade, no plural', async () => {
      const m = await comAnuidade()
      await preside(m, 'ana', true, '2027-08-04')
      await preside(m, 'davi', true, '2027-08-04')
      await m.madrugada('2027-08-05') // só a bia
      await preside(m, 'davi', false, '2027-08-05')
      await m.madrugada('2027-08-06') // só o davi
      assert.deepEqual(await textos(m), ['Hoje, 1 associado passou a isento.', 'Hoje, 1 associado passou a isento. Ele tem a anuidade em aberto: confira.'])
    })

    it('duas anuidades em aberto: "2 deles têm"; a paga não conta como em aberto', async () => {
      const m = await comAnuidade()
      await m.db.query("insert into public.planos_contribuicao (pessoa_id, exercicio, tipo) values ($1, 2027, 'anual')", [m.pessoa.ana])
      await m.db.query("update public.cobrancas set situacao = 'cancelada', cancelada_como = 'plano' where pessoa_id = $1", [m.pessoa.ana])
      await m.db.query("insert into public.cobrancas (pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor) values ($1, 2027, 'anual', '2027-04-01', '2027-04-30', 'presidente_igreja', 480)", [m.pessoa.ana])
      await m.madrugada('2027-08-05')
      assert.deepEqual(await textos(m), ['Hoje, 3 associados passaram a isentos. 2 deles têm a anuidade em aberto: confira.'])

      const paga = await comAnuidade()
      await paga.db.query("update public.cobrancas set situacao = 'paga', pago_em = '2027-04-20', valor_pago = valor, forma_pagamento = 'PIX' where pessoa_id = $1", [paga.pessoa.davi])
      await paga.madrugada('2027-08-05')
      assert.deepEqual(await textos(paga), ['Hoje, 3 associados passaram a isentos.'])
    })

    it('quem já era isento, sem nenhuma cobrança no ano, não conta', async () => {
      const m = await montar()
      await m.db.query("update public.cobrancas set arquivado_em = now() where pessoa_id = any ($1)", [[m.pessoa.ana, m.pessoa.bia]])
      await m.madrugada('2027-08-05')
      assert.deepEqual(await textos(m), [])
    })

    it('a pessoa: um aviso só, com o primeiro mês isento; quem paga por ano, quem paga e o jubilado não recebem', async () => {
      const m = await comAnuidade()
      await m.madrugada('2027-08-05')
      assert.deepEqual(await daPessoa(m, 'ana'), ['Suas mensalidades de setembro em diante foram isentas.'])
      const r = await m.db.query("select tipo, titulo, link, urgente from public.notificacoes where pessoa_id = $1", [m.pessoa.ana])
      assert.deepEqual(r.rows, [{ tipo: 'mensalidade', titulo: 'Mensalidades isentas', link: '/minhas-mensalidades', urgente: false }])
      for (const nome of ['caio', 'jubilado', 'davi']) assert.deepEqual(await daPessoa(m, nome), [], nome)
    })

    it('a mensalidade que sai depois (o comprovante recusado) não repete o aviso, nem para a pessoa nem para a tesouraria', async () => {
      const m = await montar()
      await m.db.query(
        `insert into public.informes_pagamento (cobranca_id, pessoa_id, data_pagamento, valor, forma)
         select id, pessoa_id, '2027-08-01', valor, 'PIX' from public.cobrancas where pessoa_id = $1 and competencia = '2027-10-01'`,
        [m.pessoa.ana],
      )
      await m.madrugada('2027-08-05')
      await m.db.query("update public.informes_pagamento set situacao = 'recusado', motivo_recusa = 'Outro valor' where pessoa_id = $1", [m.pessoa.ana])
      const antes = await daPessoa(m, 'ana')
      assert.equal(await m.madrugada('2027-08-20'), 1)
      assert.deepEqual(await daPessoa(m, 'ana'), antes)
      assert.equal((await textos(m)).length, 1)
    })

    it('voltou a pagar e deixou de novo: outro aviso', async () => {
      const m = await montar()
      await m.madrugada('2027-08-05')
      await preside(m, 'ana', true, '2027-10-20')
      await m.madrugada('2027-10-21')
      await gerar(m, '2027-10-21')
      await preside(m, 'ana', false, '2027-12-05')
      await m.madrugada('2027-12-06')
      assert.deepEqual((await daPessoa(m, 'ana')).filter((t) => t.startsWith('Suas')), ['Suas mensalidades de setembro em diante foram isentas.', 'Suas mensalidades de janeiro em diante foram isentas.'])
      assert.deepEqual(await textos(m), ['Hoje, 2 associados passaram a isentos.', 'Hoje, 1 associado passou a isento.'])
    })

    it('o erro ao mandar os avisos não desfaz as isenções; e quem falhou não é avisado', async () => {
      const m = await montar()
      await m.falhar({ bia: '40P01' })
      await m.db.exec(`create function interno.quebra_do_aviso() returns trigger language plpgsql as $$ begin
          raise exception 'quebra de Ministro ana de Teste' using errcode = '53100'; end $$;
        create trigger quebra_do_aviso before insert on public.notificacoes for each row execute function interno.quebra_do_aviso()`)
      assert.equal(await m.madrugada('2027-08-05'), 7)
      assert.deepEqual(await m.abertas('ana'), MESES.slice(0, 5))
      assert.ok(m.registro().every((l) => !l.includes('ana de Teste')), m.registro().join('\n'))
      // consertado o aviso, a noite seguinte não volta atrás: o aviso perdido não é mandado depois
      await m.db.exec('drop trigger quebra_do_aviso on public.notificacoes')
      await m.madrugada('2027-08-06')
      assert.deepEqual(await daPessoa(m, 'bia'), [])
    })
  })
})
