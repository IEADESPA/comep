// Onda 1, entrega 1 (plano aprovado pelo presidente em 07/12/2026): a cobrança automática. Uma rotina diária no banco,
// às 3 h de Parauapebas, gera sozinha o que faltar no exercício (sem duplicar) e avisa a tesouraria só quando cria
// cobrança nova. O botão continua, como "Gerar agora".
//
// O regime especial (decisão do presidente de 07/12/2026): as mensalidades só valem desde 01/04/2027. Os testes montam
// os 9 valores como na produção (valendo desde 01/04/2027) e provam que nada é cobrado antes.
//
// Nada antecipado (o B5 do portão, 07/12/2026, o caminho conservador enquanto o presidente não decide): a rotina só gera
// o exercício de hoje, a partir do 1º dia dele (1º de abril). No dia do deploy (07/12/2026) ela não cria nada, e o
// 2027/2028 nasce em 01/04/2027 (antes disso, só pelo botão "Gerar agora", se a tesouraria quiser).
//
// O "hoje" de cada rodada vem do parâmetro `p_agora` (um instante), como o pg_cron chamaria às 06h00 UTC (03h00 em
// Parauapebas). Dados de mentira. Rodar: npm test

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { before, describe, it } from 'node:test'
import type { PGlite } from '@electric-sql/pglite'
import { como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

/** 03h00 de Parauapebas (06h00 UTC) do dia dado: a hora da rotina. */
const madrugada = (dia: string) => `${dia} 06:00:00+00`

type Cobranca = { competencia: string; vencimento: string; tipo: string; valor: string; exercicio: number }

async function montar() {
  const db = await criarBanco()
  // O regime especial, como na produção desde 07/12/2026: os mesmos 9 valores, valendo só desde 01/04/2027
  await db.exec(`
    with antigos as (
      update public.valores_contribuicao set arquivado_em = now() where arquivado_em is null
      returning categoria, tipo, valor
    )
    insert into public.valores_contribuicao (categoria, tipo, valor, vigente_desde, observacao)
    select categoria, tipo, valor, '2027-04-01', 'Regime especial: as mensalidades começam em abril de 2027.' from antigos;
  `)
  const igreja = (await db.query<{ id: string }>("insert into public.igrejas (nome) values ('Igreja Fictícia da Rotina') returning id")).rows[0].id
  const pessoa: Record<string, string> = {}
  const associar = async (
    nome: string,
    o: { admitido?: string | null; preside?: boolean; jubilado?: boolean; situacao?: string } = {},
  ) => {
    pessoa[nome] = (await db.query<{ id: string }>('insert into public.pessoas (nome) values ($1) returning id', [`Ministro ${nome} de Teste`])).rows[0].id
    await db.query(
      "insert into public.associados (pessoa_id, forma_admissao, admitido_em, jubilado, situacao) values ($1, 'cadastro_inicial', $2::date, $3, $4::public.situacao_associado)",
      [pessoa[nome], o.admitido ?? null, o.jubilado ?? false, o.situacao ?? 'ativo'],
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
  return { db, pessoa, associar, rodar, cobrancas, avisos, tesouraria, presidencia, admin, pessoaDe }
}

const MESES_2027 = ['2027-04', '2027-05', '2027-06', '2027-07', '2027-08', '2027-09', '2027-10', '2027-11', '2027-12', '2028-01', '2028-02', '2028-03']

describe('A cobrança automática — a rotina diária (Onda 1, entrega 1)', () => {
  describe('nada antecipado: o exercício só a partir do 1º dia dele (o portão, B5)', () => {
    it('em 07/12/2026 (o dia do deploy) a rotina não cria nada; em 01/04/2027 cria o exercício 2027/2028', async () => {
      const m = await montar()
      const total = async () => (await m.db.query<{ n: number }>('select count(*)::int as n from public.cobrancas')).rows[0].n
      for (const dia of ['2026-12-07', '2026-12-31', '2027-01-15', '2027-03-31']) {
        assert.equal(await m.rodar(madrugada(dia)), 0, dia)
      }
      assert.equal(await total(), 0)
      assert.deepEqual(await m.avisos(m.tesouraria), [])
      assert.equal(await m.rodar(madrugada('2027-04-01')), 4 * 12)
      assert.deepEqual((await m.cobrancas('antigo')).map((c) => c.competencia), MESES_2027)
    })
  })

  describe('a partir de 01/04/2027, com o regime especial', () => {
    let m: Awaited<ReturnType<typeof montar>>
    let criadasNaPrimeira: number

    before(async () => {
      m = await montar()
      criadasNaPrimeira = await m.rodar(madrugada('2027-04-01'))
    })

    it('não cobra nada antes de abril de 2027 e gera abril/2027 a março/2028 de cada associado ativo', async () => {
      for (const nome of ['reuniao', 'antigo', 'semData', 'presidente']) {
        const lista = await m.cobrancas(nome)
        assert.deepEqual(
          lista.map((c) => c.competencia),
          MESES_2027,
          `${nome}: ${JSON.stringify(lista)}`,
        )
        assert.ok(lista.every((c) => c.tipo === 'mensal' && c.exercicio === 2027 && c.vencimento >= '2027-04-10'))
        assert.ok(lista.every((c) => c.valor === (nome === 'presidente' ? '40.00' : '20.00')), `${nome}: ${JSON.stringify(lista)}`)
      }
      assert.equal(criadasNaPrimeira, 4 * 12)
    })

    it('o jubilado (isento) e o desligado não recebem cobrança', async () => {
      assert.deepEqual(await m.cobrancas('jubilado'), [])
      assert.deepEqual(await m.cobrancas('desligado'), [])
    })

    it('a tesouraria recebe um aviso no sino, com o número de cobranças criadas e o link das Cobranças do ano', async () => {
      const lista = await m.avisos(m.tesouraria)
      assert.equal(lista.length, 1, JSON.stringify(lista))
      assert.equal(lista[0].tipo, 'mensalidade')
      assert.equal(lista[0].link, '/financeiro/contribuicoes/cobrancas')
      assert.match(lista[0].texto, /48 cobranças novas/)
      assert.match(lista[0].texto, /2027\/2028/)
      // o aviso é só da tesouraria: a presidência não recebe quando há tesouraria
      assert.deepEqual(await m.avisos(m.presidencia), [])
    })

    it('rodar de novo no mesmo dia e no dia seguinte não cria nada nem avisa de novo', async () => {
      assert.equal(await m.rodar(madrugada('2027-04-01')), 0)
      assert.equal(await m.rodar(madrugada('2027-04-02')), 0)
      assert.equal((await m.avisos(m.tesouraria)).length, 1)
    })

    it('o associado aprovado depois entra na rodada seguinte, e o aviso do dia conta só as dele', async () => {
      await m.associar('novo', { admitido: '2027-04-20' })
      assert.equal(await m.rodar(madrugada('2027-04-21')), 12)
      assert.deepEqual(
        (await m.cobrancas('novo')).map((c) => c.competencia),
        MESES_2027,
      )
      const lista = await m.avisos(m.tesouraria)
      assert.equal(lista.length, 2)
      assert.match(lista[1].texto, /12 cobranças novas/)
      assert.equal(lista[1].chave, 'cobrancas-geradas:2027-04-21')
    })

    it('a cobrança cancelada à mão pela tesouraria não volta pela rotina', async () => {
      const alvo = (
        await m.db.query<{ id: string }>(
          "select id from public.cobrancas where pessoa_id = $1 and competencia = '2027-05-01' and situacao = 'aberta'",
          [m.pessoa.antigo],
        )
      ).rows[0].id
      await como(m.db, m.tesouraria, () => m.db.query("select public.cancelar_cobranca($1, 'Cancelada à mão no teste')", [alvo]))
      assert.equal(await m.rodar(madrugada('2027-04-22')), 0)
      assert.ok(!(await m.cobrancas('antigo')).some((c) => c.competencia === '2027-05'))
    })
  })

  describe('o plano anual e a falha de um associado', () => {
    it('quem escolheu o anual antes de ter cobrança ganha a anuidade na rodada (defeito de 28/11: ficava sem nenhuma)', async () => {
      const m = await montar()
      const usuario = await criarUsuario(m.db, 'anual.rotina@teste.local', 'Ministro Anual de Teste')
      const eu = await m.pessoaDe(usuario)
      await m.db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2020-01-01')", [eu])
      await como(m.db, usuario, () => m.db.query("select public.escolher_plano($1, 2027, 'anual')", [eu]))
      assert.equal((await m.db.query<{ n: number }>('select count(*)::int as n from public.cobrancas where pessoa_id = $1', [eu])).rows[0].n, 0)
      await m.rodar(madrugada('2027-04-01'))
      const lista = (
        await m.db.query<Cobranca>(
          "select tipo::text as tipo, exercicio, valor::text as valor, to_char(competencia, 'YYYY-MM') as competencia from public.cobrancas where pessoa_id = $1 and situacao <> 'cancelada'",
          [eu],
        )
      ).rows
      assert.deepEqual(
        lista.map((c) => ({ tipo: c.tipo, exercicio: c.exercicio, competencia: c.competencia })),
        [{ tipo: 'anual', exercicio: 2027, competencia: '2027-04' }],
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
      assert.equal(await m.rodar(madrugada('2027-04-01')), 3 * 12)
      assert.deepEqual(await m.cobrancas('antigo'), [])
      assert.equal((await m.cobrancas('reuniao')).length, 12)
      for (const quem of [m.admin, m.tesouraria]) {
        const falhou = (await m.avisos(quem)).filter((a) => a.chave.startsWith('cobrancas-falhou:'))
        assert.equal(falhou.length, 1, JSON.stringify(falhou))
        assert.match(falhou[0].texto, /1 associado/)
        // só o número: nenhum nome nem a mensagem do erro
        assert.doesNotMatch(falhou[0].texto, /antigo|falha de teste/)
      }
    })
  })

  describe('o próximo exercício e o fuso', () => {
    it('em tempo normal (de abril de 2027 em diante) não gera o exercício seguinte', async () => {
      const m = await montar()
      await m.rodar(madrugada('2027-04-15'))
      const lista = await m.cobrancas('antigo')
      assert.deepEqual(
        lista.map((c) => c.competencia),
        MESES_2027,
      )
    })

    it('o valor que começa no exercício seguinte não antecipa nada: o 2028/2029 nasce em 01/04/2028, com o valor novo', async () => {
      const m = await montar()
      await m.db.exec(
        "insert into public.valores_contribuicao (categoria, tipo, valor, vigente_desde) values ('nao_presidente', 'mensal', 25, '2028-04-01')",
      )
      await m.rodar(madrugada('2027-10-20'))
      await m.rodar(madrugada('2028-03-31'))
      assert.deepEqual((await m.cobrancas('antigo')).map((c) => c.competencia), MESES_2027)
      await m.rodar(madrugada('2028-04-01'))
      const lista = await m.cobrancas('antigo')
      assert.equal(lista.length, 24)
      assert.ok(lista.filter((c) => c.exercicio === 2028).every((c) => c.valor === '25.00'))
      assert.ok(lista.filter((c) => c.exercicio === 2027).every((c) => c.valor === '20.00'))
    })

    it('às 23h30 de 31/03/2027 em Parauapebas (02h30 de 01/04 em UTC) a rodada ainda é do dia 31/03', async () => {
      const m = await montar()
      // a sessão do agendamento pode estar em UTC: a rodada não pode depender do fuso da sessão
      await m.db.exec("set timezone to 'UTC'")
      assert.equal(
        (await m.db.query<{ d: string }>("select to_char(interno.hoje_comep('2027-04-01 02:30:00+00'), 'YYYY-MM-DD') as d")).rows[0].d,
        '2027-03-31',
      )
      // às 23h30 de 31/03 ainda é o exercício 2026/2027 (nada, pelo regime especial); às 03h de 01/04, o 2027/2028
      assert.equal(await m.rodar('2027-04-01 02:30:00+00'), 0)
      assert.deepEqual(await m.cobrancas('antigo'), [])
      await m.rodar('2027-04-01 06:00:00+00')
      assert.deepEqual((await m.cobrancas('antigo')).map((c) => c.competencia), MESES_2027)
    })
  })

  describe('quem recebe o aviso e quem pode rodar', () => {
    it('sem ninguém na tesouraria, o aviso vai para a presidência', async () => {
      const m = await montar()
      await m.db.query("update public.perfis_acesso set arquivado_em = now() where perfil = 'tesouraria'")
      await m.rodar(madrugada('2027-04-01'))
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

  // O portão de 07/12/2026 (M5): "nada antes de 01/04/2027" não pode depender só do dado. Um valor lançado com a data
  // errada viraria cobrança vencida para todos às 3 h (e quem está em atraso não vota, Art. 11).
  describe('a guarda do regime especial (o portão, M5)', () => {
    const antesDeAbril = async (m: Awaited<ReturnType<typeof montar>>) =>
      (await m.db.query<{ n: number }>("select count(*)::int as n from public.cobrancas where competencia < '2027-04-01'")).rows[0].n
    const valorPorEngano = (m: Awaited<ReturnType<typeof montar>>) =>
      m.db.exec(
        "insert into public.valores_contribuicao (categoria, tipo, valor, vigente_desde) values ('nao_presidente', 'mensal', 20, '2027-01-01')",
      )

    it('a configuração das cobranças começa no início das mensalidades do regime especial: 01/04/2027', async () => {
      const m = await montar()
      const r = await m.db.query<{ d: string | null }>(
        "select to_char(cobranca_automatica_desde, 'YYYY-MM-DD') as d from public.config_financeiro where id",
      )
      assert.equal(r.rows[0].d, '2027-04-01')
    })

    it('um valor lançado por engano valendo desde janeiro de 2027 não vira cobrança de janeiro a março pela rotina', async () => {
      const m = await montar()
      await valorPorEngano(m)
      assert.equal(await m.rodar(madrugada('2027-01-05')), 0)
      await m.rodar(madrugada('2027-02-10'))
      await m.rodar(madrugada('2027-03-31'))
      assert.equal(await antesDeAbril(m), 0)
      // e em 01/04/2027 só o exercício novo
      assert.equal(await m.rodar(madrugada('2027-04-01')), 4 * 12)
      assert.equal(await antesDeAbril(m), 0)
      assert.deepEqual((await m.cobrancas('antigo')).map((c) => c.competencia), MESES_2027)
    })

    it('a data vem da configuração, não do código: sem ela, a rotina segue só os valores', async () => {
      const m = await montar()
      await valorPorEngano(m)
      await m.db.exec('update public.config_financeiro set cobranca_automatica_desde = null where id')
      await m.rodar(madrugada('2027-01-05'))
      assert.deepEqual(
        (await m.cobrancas('antigo')).map((c) => c.competencia),
        ['2027-01', '2027-02', '2027-03'],
      )
    })

    it('a data é sempre um 1º de abril (o início de um exercício), e só o dono do banco a muda (a API, não)', async () => {
      const m = await montar()
      await assert.rejects(
        m.db.exec("update public.config_financeiro set cobranca_automatica_desde = '2027-05-01' where id"),
        erroComCodigo('23514'),
      )
      for (const quem of [m.tesouraria, m.presidencia]) {
        await assert.rejects(
          como(m.db, quem, () => m.db.query('update public.config_financeiro set cobranca_automatica_desde = null where id')),
          erroComCodigo('42501'),
        )
      }
    })

    it('o botão "Gerar agora" continua como era: quem escolhe o exercício é a tesouraria', async () => {
      const m = await montar()
      const criadas = await como(m.db, m.tesouraria, async () => (await m.db.query<{ n: number }>('select public.gerar_cobrancas(2027) as n')).rows[0].n)
      assert.equal(criadas, 4 * 12)
    })
  })

  // O portão de 07/12/2026: a rotina pegava as travas por pessoa na ordem do número de registro, e o botão sem ordem.
  // Os dois ao mesmo tempo podiam se travar em cruz (o banco derruba um e a rotina avisa uma falha falsa). Agora os dois
  // pegam primeiro a mesma trava do banco e percorrem os associados na mesma ordem: um espera o outro terminar.
  describe('a trava entre o botão e a rotina (o portão)', () => {
    const TRAVA = "pg_advisory_xact_lock(hashtext('comep: gerar cobranças'))"

    it('os dois pegam a mesma trava antes de percorrer os associados, e na mesma ordem', async () => {
      const m = await montar()
      for (const funcao of ['interno.gerar_cobrancas(integer)', 'interno.rodar_cobrancas(timestamp with time zone)']) {
        const fonte = (await m.db.query<{ f: string }>(`select pg_get_functiondef('${funcao}'::regprocedure) as f`)).rows[0].f
        const trava = fonte.indexOf(TRAVA)
        const laco = fonte.indexOf('for v_pessoa in')
        assert.ok(trava > 0 && laco > trava, `${funcao}: a trava antes do laço`)
        assert.match(fonte, /order by a[.]numero_registro/, funcao)
      }
    })

    it('a trava fica com a transação até o fim, no botão e na rotina', async () => {
      const m = await montar()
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
