// A geração das cobranças de uma vez só (issue #219): a liberação, o "Gerar agora" e a rotina faziam a conta inteira a cada
// associado, e com centenas deles passavam do tempo limite do banco. É dinheiro: o resultado tem de ser o MESMO de antes.
//   1. A igualdade: a função de antes e a de agora sobre a mesma base de mentira, sorteada (sempre os mesmos sorteios), com
//      jubilados, desligados, planos, valores, admissões e cadastros no meio do ano, cobranças que já existem, a rotina duas
//      vezes e a virada do dia. Compara cada coluna de cada cobrança, a auditoria (na ordem), os avisos e o que se devolve.
//      Mais sorteios: SORTEIOS=400 node --test testes/banco/cobranca_rapida.test.ts
//   2. O que não pode voltar: a conta repetida a cada associado, e a leitura de todas as cobranças do exercício.
// Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { aplicarMigracao, criarBanco, criarUsuario, darPerfil } from './ambiente.ts'

const MIGRACAO = '20261222150000'
const SORTEIOS = Number(process.env.SORTEIOS ?? 100)

type Linha = Record<string, unknown>
type Passo = { nome: string; sql: string; valores: unknown[]; dia: string }

/** Um sorteio que se repete igual a cada vez que o teste roda (mulberry32). */
function sorteador(semente: number) {
  let s = semente
  const numero = () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return {
    chance: (p: number) => numero() < p,
    um: <T>(lista: readonly T[]): T => lista[Math.floor(numero() * lista.length)],
  }
}
type Sorteio = ReturnType<typeof sorteador>

const uuid = (grupo: number, n: number) => `00000000-0000-4000-8000-${String(grupo).padStart(4, '0')}${String(n).padStart(8, '0')}`
const mesesDe = (exercicio: number) =>
  Array.from({ length: 12 }, (_, i) => `${exercicio + (i > 8 ? 1 : 0)}-${String(((i + 3) % 12) + 1).padStart(2, '0')}-01`)
const CATEGORIAS = ['presidente_igreja', 'nao_presidente'] as const

/** Um banco de mentira sorteado: as linhas de cada tabela, e o que se faz nele, passo a passo. */
function sortear(semente: number) {
  const r: Sorteio = sorteador(semente)
  // o "Gerar agora" e a troca de plano usam o dia de verdade: para eles, o exercício de 2026
  const exercicio = r.chance(0.3) ? 2026 : 2027
  const meses = mesesDe(exercicio)
  const ano = (dia: string) => dia.replace('A', String(exercicio)).replace('B', String(exercicio + 1))
  const DIAS = ['A-04-01', 'A-04-05', 'A-04-10', 'A-04-11', 'A-04-30', 'A-05-10', 'A-05-11', 'A-08-15', 'A-12-31', 'B-01-01', 'B-03-10', 'B-03-11', 'B-03-31'].map(ano)
  // a virada do dia: a geração de 10/05, 23h59, encontra as cobranças que outra, à meia-noite, já gravou
  const virada = r.chance(0.25)
  const liberada = virada ? DIAS[0] : r.um(DIAS.slice(0, 7))

  const valores: Linha[] = []
  for (const categoria of [...CATEGORIAS, 'jubilado']) {
    for (const tipo of ['mensal', 'anual']) {
      const desdes = [ano('A-04-01'), ...[ano('A-07-01'), ano('A-08-15'), ano('B-01-01')].filter(() => r.chance(0.3))]
      if (tipo === 'anual' && r.chance(0.15)) desdes.shift()
      for (const desde of desdes) {
        valores.push({
          categoria, tipo, vigente_desde: desde,
          valor: r.um([0, 0, 20, 37.77, 50.01, 333.33, 1000]),
          ata: r.chance(0.92) ? 'Ata de mentira' : null,
        })
      }
    }
  }

  const associados: Linha[] = []
  const cobrancas: Linha[] = []
  const planos: Linha[] = []
  const reajustadas: Linha[] = []
  const nascimentos = virada
    ? [ano('A-05-11 00:00:01-03')]
    : r.um([[ano('A-04-01 03:00-03')], [ano('A-05-11 03:00-03')], [ano('A-04-01 03:00-03'), ano('A-05-11 03:00-03'), ano('B-03-11 00:00:01-03')]])
  // em parte dos sorteios, tudo o que a pessoa tinha foi cancelado pela troca de plano ou pela jubilação: é o que volta
  const tudoCancelado = r.chance(0.4)
  // poucas pessoas num sorteio deixam ver o que muitas escondem (só um isento, só quem já tem o anual)
  const quantos = r.um([2, 4, 8, 24])
  for (let n = 1; n <= quantos; n++) {
    const pessoa_id = uuid(1, n)
    associados.push({
      pessoa_id, nome: `Ministro Fictício ${n}`,
      numero_registro: 5000 + ((n * 7) % 25),
      preside: r.chance(0.35),
      titulo_suspenso: r.chance(0.1),
      jubilado: r.chance(0.1),
      situacao: r.um(['ativo', 'ativo', 'ativo', 'ativo', 'ativo', 'ativo', 'desligado', 'falecido']),
      arquivado: r.chance(0.04),
      admitido_em: r.um([null, '2015-03-10', '2015-03-10', ano('A-04-01'), ano('A-06-20'), ano('A-12-01'), ano('B-03-15'), ano('B-04-02')]),
      criado_em: r.um(['2015-01-01 10:00-03', '2015-01-01 10:00-03', ano('A-04-05 10:00-03'), ano('A-04-10 23:30-03'), ano('A-06-14 10:00-03'), ano('B-03-10 10:00-03'), ano('B-03-11 00:10-03')]),
    })
    for (const tipo of ['mensal', 'anual']) if (r.chance(0.35)) planos.push({ pessoa_id, exercicio, tipo, arquivado: planos.some((p) => p.pessoa_id === pessoa_id) })
    if (r.chance(0.45)) continue
    // o que a pessoa já tem: a aberta, a paga, a arquivada e a cancelada por cada motivo, por mês ou por ano
    const ter = (tipo: string, competencia: string, categoria: string) => {
      const id = uuid(2, cobrancas.length + 1)
      const situacao = tudoCancelado ? 'cancelada' : r.um(['aberta', 'paga', 'cancelada', 'cancelada', 'cancelada'])
      const motivos = tudoCancelado ? ['plano', 'plano', 'jubilado'] : ['manual', 'plano', 'jubilado', 'isenta', 'isenta', null]
      const cancelada_como = situacao === 'cancelada' ? r.um(motivos) : null
      cobrancas.push({
        id, pessoa_id, exercicio, tipo, competencia, vencimento: `${competencia.slice(0, 8)}10`, categoria, valor: 20, situacao, cancelada_como,
        arquivado: r.chance(0.07),
        meses_do_anual: tipo === 'anual' && r.chance(0.8) ? meses.filter((m) => m >= competencia && r.chance(0.9)) : null,
        criado_em: r.um(nascimentos),
      })
      if (cancelada_como === 'isenta') reajustadas.push({ cobranca_id: id, reajuste: r.um([1, 2]), valor_depois: r.um([0, 0, 30]) })
    }
    const categoria = r.um(CATEGORIAS)
    const soAnual = r.chance(0.25)
    for (const mes of meses) if (!soAnual && r.chance(0.35)) ter('mensal', mes, categoria)
    if (soAnual || r.chance(0.3)) ter('anual', r.um([meses[0], meses[0], meses[3], meses[8]]), categoria)
  }
  const semNada = !virada && r.chance(0.35) // sem cobrança nenhuma antes, como na primeira liberação

  const passos: Passo[] = []
  const rodar = (dia: string, hora: string) =>
    passos.push({ nome: `a rotina em ${dia} ${hora}`, sql: 'select interno.rodar_cobrancas($1::timestamptz) as r', valores: [`${dia} ${hora}-03`], dia })
  const pessoa = () => uuid(1, r.um(associados.map((_, i) => i + 1)))
  if (r.chance(0.75)) passos.push({ nome: `a liberação em ${liberada}`, sql: 'select interno.liberar_cobranca_automatica($1::date) as r', valores: [liberada], dia: liberada })
  else passos.push({ nome: 'sem a trava da liberação', sql: 'update public.config_financeiro set cobranca_automatica_desde = $1 where id returning 1 as r', valores: [liberada], dia: liberada })
  const dias = [virada ? ano('A-05-10') : r.um(DIAS), r.um(DIAS), r.um(DIAS)].sort()
  const dia = virada ? ano('A-05-10') : dias[0]
  rodar(dia, '23:59:59')
  rodar(dia, '23:59:59')
  if (exercicio === 2026) {
    passos.push({ nome: 'o "Gerar agora"', sql: 'select interno.gerar_cobrancas($1) as r', valores: [exercicio], dia: '2026-12-22' })
    for (const tipo of ['anual', 'mensal', 'anual', 'mensal']) {
      const quem = pessoa()
      passos.push({ nome: `a troca para ${tipo}`, sql: 'select interno.escolher_plano($1, $2, $3::public.tipo_valor)::text as r', valores: [quem, exercicio, tipo], dia: '2026-12-22' })
    }
  }
  passos.push({ nome: 'uma pessoa, sem o dia', sql: 'select interno.gerar_cobrancas_pessoa($1, $2, null) as r', valores: [pessoa(), exercicio], dia })
  rodar(dias[1], '00:00:01')
  // também os desligados, os falecidos e os arquivados, que a rotina nem procura
  passos.push({
    nome: 'todos, um a um',
    sql: `select sum(interno.gerar_cobrancas_pessoa(a.pessoa_id, $1, $2::date))::int as r
      from (select pessoa_id from public.associados where numero_registro >= 5000 order by numero_registro offset 0) a`,
    valores: [exercicio, dias[2]],
    dia: dias[2],
  })
  return {
    exercicio, valores, associados, planos, passos,
    cobrancas: semNada ? [] : cobrancas,
    reajustadas: semNada ? [] : reajustadas,
    ago: r.chance(0.5) ? ano(`A-04-${r.um(['03', '20'])} 09:00-03`) : null,
    isentas: !virada && r.chance(0.35) ? r.um(DIAS) : null,
    vencimento: r.um([10, 10, 28]),
  }
}

/** Põe o sorteio no banco (sem os gatilhos), roda os passos e devolve tudo o que ficou depois de cada um. Nada fica gravado. */
async function rodarSorteio(db: PGlite, tesouraria: string, semente: number) {
  const s = sortear(semente)
  const resultado: { passo: string; devolveu: unknown; cobrancas: Linha[]; auditoria: Linha[]; resto: Linha }[] = []
  await db.exec('begin')
  try {
    await db.query("select set_config('request.jwt.claim.sub', $1, true)", [tesouraria])
    await db.exec(`set local session_replication_role = replica;
      update public.valores_contribuicao set arquivado_em = '2020-01-01' where arquivado_em is null;
      update public.config_financeiro set cobranca_automatica_desde = null, dia_vencimento_mensal = ${s.vencimento} where id;`)
    const por = (sql: string, linhas: Linha[]) => db.query(sql, [JSON.stringify(linhas)])
    await por(`insert into public.valores_contribuicao (categoria, tipo, valor, vigente_desde, aprovado_em_assembleia, ata)
      select x.categoria, x.tipo, x.valor, x.vigente_desde, case when x.ata is not null then date '2026-03-20' end, x.ata
      from jsonb_to_recordset($1::jsonb) x (categoria public.categoria_contribuicao, tipo public.tipo_valor, valor numeric, vigente_desde date, ata text)`, s.valores)
    await por(`insert into public.pessoas (id, nome) select x.pessoa_id, x.nome from jsonb_to_recordset($1::jsonb) x (pessoa_id uuid, nome text)`, s.associados)
    await por(`insert into public.associados (pessoa_id, numero_registro, forma_admissao, admitido_em, jubilado, situacao, criado_em, arquivado_em)
      select x.pessoa_id, x.numero_registro, 'cadastro_inicial', x.admitido_em, x.jubilado, x.situacao, x.criado_em, case when x.arquivado then now() end
      from jsonb_to_recordset($1::jsonb) x (pessoa_id uuid, numero_registro integer, admitido_em date, jubilado boolean,
        situacao public.situacao_associado, criado_em timestamptz, arquivado boolean)`, s.associados)
    // cada um na sua igreja, a primeira com o modelo exclusivo da credencial; o título suspenso não muda a contribuição
    await por(`with x as (select x.* from jsonb_to_recordset($1::jsonb) x (pessoa_id uuid, preside boolean)),
      i as (insert into public.igrejas (id, nome) select x.pessoa_id, 'Igreja Fictícia' from x)
      insert into public.vinculos_igreja (pessoa_id, igreja_id, pastor_presidente) select x.pessoa_id, x.pessoa_id, x.preside from x`, s.associados)
    await db.query(`insert into public.credencial_modelos (nome, tipo, regra, em_uso, exclusivo_igreja_id, exclusivo_valor)
      values ('Modelo Exclusivo', 'exclusivo', '{"modo":"todas","condicoes":[]}', false, $1, 150)`, [uuid(1, 1)])
    await por(`insert into public.titulos_pessoa (pessoa_id, titulo_id, suspenso_em, suspenso_por)
      select x.pessoa_id, (select t.id from public.titulos_ministeriais t order by t.ordem limit 1), date '2026-12-01', '${uuid(1, 1)}'
      from jsonb_to_recordset($1::jsonb) x (pessoa_id uuid, titulo_suspenso boolean) where x.titulo_suspenso`, s.associados)
    await por(`insert into public.planos_contribuicao (pessoa_id, exercicio, tipo, arquivado_em)
      select x.pessoa_id, x.exercicio, x.tipo, case when x.arquivado then now() end
      from jsonb_to_recordset($1::jsonb) x (pessoa_id uuid, exercicio integer, tipo public.tipo_valor, arquivado boolean)`, s.planos)
    await por(`insert into public.cobrancas (id, pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor, situacao, cancelada_como,
        pago_em, valor_pago, meses_do_anual, criado_em, atualizado_em, arquivado_em)
      select x.id, x.pessoa_id, x.exercicio, x.tipo, x.competencia, x.vencimento, x.categoria, x.valor, x.situacao, x.cancelada_como,
             case when x.situacao = 'paga' then x.vencimento end, case when x.situacao = 'paga' then x.valor end,
             x.meses_do_anual, x.criado_em, x.criado_em, case when x.arquivado then timestamptz '2026-12-01' end
      from jsonb_to_recordset($1::jsonb) x (id uuid, pessoa_id uuid, exercicio integer, tipo public.tipo_valor, competencia date, vencimento date,
        categoria public.categoria_contribuicao, valor numeric, situacao public.situacao_cobranca, cancelada_como text, meses_do_anual date[],
        criado_em timestamptz, arquivado boolean)`, s.cobrancas)
    for (const [n, desde] of [[1, `${s.exercicio}-04-01`], [2, `${s.exercicio}-07-01`]] as const) {
      await db.query(`insert into public.reajustes_cobrancas (id, exercicio, vigente_desde, a_partir_de, aprovado_em_assembleia, ata, cobrancas, associados,
          diferenca, feito_por, papel) values ($1, $2, $3, $3, $3, 'Ata de mentira', 1, 1, 0, $4, 'tesouraria')`, [uuid(3, n), s.exercicio, desde, uuid(1, 1)])
    }
    await por(`insert into public.cobrancas_reajustadas (reajuste_id, cobranca_id, valor_antes, valor_depois)
      select case x.reajuste when 1 then '${uuid(3, 1)}'::uuid else '${uuid(3, 2)}'::uuid end, x.cobranca_id, 20, x.valor_depois
      from jsonb_to_recordset($1::jsonb) x (cobranca_id uuid, reajuste integer, valor_depois numeric)`, s.reajustadas)
    if (s.ago) {
      await db.query("insert into public.encontros (tipo, titulo, local, inicio, situacao) values ('ago', 'AGO de mentira', 'Sede', $1, 'convocado')", [s.ago])
    }
    if (s.isentas) await db.query('insert into interno.geracoes_isentas (exercicio, gerado_em) values ($1, $2)', [s.exercicio, s.isentas])

    for (const passo of s.passos) {
      const ultima = (await db.query<{ id: string }>('select coalesce(max(id), 0)::text as id from public.auditoria')).rows[0].id
      await db.exec('set local session_replication_role = origin; savepoint passo')
      let devolveu: unknown
      try {
        devolveu = (await db.query<{ r: unknown }>(passo.sql, passo.valores)).rows[0].r
        await db.exec('set constraints all immediate; set constraints all deferred')
      } catch (erro) {
        await db.exec('rollback to savepoint passo')
        devolveu = `${(erro as { code?: string }).code}: ${(erro as Error).message}`
      }
      await db.exec('set local session_replication_role = replica')
      // o que nasceu agora tem outro id e outra hora a cada vez; o resto, coluna por coluna
      const semHora = (coluna: string) =>
        `(${coluna} - array['id', 'criado_em', 'atualizado_em', 'arquivado_em', 'quando'] || jsonb_build_object('arquivado', ${coluna} ->> 'arquivado_em' is not null))`
      const linhas = async (sql: string, valores: unknown[] = []) => (await db.query<Linha>(sql, valores)).rows
      resultado.push({
        passo: `${semente}: ${passo.nome}`,
        devolveu: devolveu instanceof Date ? devolveu.toISOString() : devolveu,
        cobrancas: await linhas(`select ${semHora('to_jsonb(c)')} as linha, c.criado_em = now() as nova, c.atualizado_em = now() as mexida,
            case when c.id::text like '00000000-%' then c.id end as id
          from public.cobrancas c order by c.pessoa_id, c.competencia, c.tipo, c.situacao, c.cancelada_como, c.criado_em = now(), 4`),
        auditoria: await linhas(`select a.tabela, a.operacao, ${semHora('a.dados_antes')} as antes, ${semHora('a.dados_depois')} as depois, a.usuario_id,
            a.registro_id = coalesce(a.dados_depois ->> 'id', a.dados_depois ->> 'exercicio') as do_registro, a.ocorrido_em = now() as agora
          from public.auditoria a where a.id > $1
          order by a.tabela, a.operacao, case when a.operacao = 'INSERT' then a.id end, 3, 4`, [ultima]),
        resto: (await linhas(`select
            (select jsonb_agg(${semHora('to_jsonb(n)')} order by n.pessoa_id, n.chave) from public.notificacoes n) as avisos,
            (select jsonb_agg(${semHora('to_jsonb(g)')} order by g.exercicio) from interno.geracoes_isentas g) as isentas,
            (select jsonb_agg(${semHora('to_jsonb(p)')} order by p.pessoa_id, p.tipo, p.arquivado_em) from public.planos_contribuicao p) as planos,
            (select c.cobranca_automatica_desde::text from public.config_financeiro c where c.id) as liberada`))[0],
      })
      // cada passo seria uma transação: o que nasceu nele passa a ter nascido no dia dele
      await db.query("update public.cobrancas set criado_em = ($1 || ' 03:00-03')::timestamptz where criado_em = now()", [passo.dia])
      await db.query("update public.notificacoes set criado_em = ($1 || ' 03:00-03')::timestamptz where criado_em = now()", [passo.dia])
    }
  } finally {
    await db.exec('rollback')
  }
  return resultado
}

/** O que cada função tem de manter: quem executa, o search_path, o dono, as permissões e o que devolve. */
const atributos = async (db: PGlite) =>
  (
    await db.query<Linha>(
      `select p.oid::regprocedure::text as funcao, p.prosecdef, p.provolatile, p.proconfig, p.proacl::text, p.proowner::regrole::text, pg_get_function_result(p.oid) as devolve
       from pg_proc p where p.oid in ('interno.gerar_cobrancas_pessoa(uuid, integer, date)'::regprocedure, 'interno.rodar_cobrancas(timestamptz)'::regprocedure,
         'interno.liberar_cobranca_automatica(date)'::regprocedure, 'interno.gerar_cobrancas(integer)'::regprocedure) order by 1`,
    )
  ).rows

describe('A geração das cobranças de uma vez só (#219)', () => {
  let db: PGlite
  let tesouraria: string
  let antes: Awaited<ReturnType<typeof rodarSorteio>>[]
  let atributosAntes: Linha[]
  const sementes = Array.from({ length: SORTEIOS }, (_, i) => i + 1)

  /** `n` associados ativos, com a cobrança já liberada, numa transação que se desfaz. */
  const comAssociados = async <T>(n: number, acao: () => Promise<T>): Promise<T> => {
    await db.exec('begin')
    try {
      await db.exec(`set local session_replication_role = replica;
        insert into public.pessoas (id, nome) select ('00000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid, 'Ministro Fictício ' || i from generate_series(1, ${n}) i;
        insert into public.associados (pessoa_id, numero_registro, forma_admissao, criado_em)
          select ('00000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid, 5000 + i, 'cadastro_inicial', '2015-01-01' from generate_series(1, ${n}) i;
        set local session_replication_role = origin`)
      return await acao()
    } finally {
      await db.exec('rollback')
    }
  }
  const rodar = async (quando: string) => (await db.query<{ n: number }>('select interno.rodar_cobrancas($1::timestamptz) as n', [quando])).rows[0].n

  before(async () => {
    db = await criarBanco({ antesDe: MIGRACAO })
    tesouraria = await criarUsuario(db, 'tesouraria.rapida@teste.local', 'Tesouraria de Teste')
    await darPerfil(db, tesouraria, 'tesouraria')
    atributosAntes = await atributos(db)
    antes = []
    for (const semente of sementes) antes.push(await rodarSorteio(db, tesouraria, semente))
    await aplicarMigracao(db, MIGRACAO)
  })

  it('os sorteios têm o que precisam ter', () => {
    const passos = antes.flat()
    const criadas = passos.flatMap((p) => p.auditoria).filter((a) => a.tabela === 'cobrancas' && a.operacao === 'INSERT').map((a) => a.depois as Linha)
    assert.ok(criadas.filter((c) => c.tipo === 'mensal').length > 100, 'mensalidades criadas')
    assert.ok(criadas.some((c) => c.tipo === 'anual' && c.observacao === null), 'anual cheio')
    assert.ok(criadas.some((c) => c.tipo === 'anual' && c.observacao !== null), 'anual proporcional')
    assert.ok(passos.some((p) => p.resto.isentas !== null), 'isentos pelo valor de R$ 0,00')
    assert.ok(passos.some((p) => p.passo.includes('a liberação') && !String(p.devolveu).startsWith('P0001')), 'liberação aceita')
  })

  for (const [i, semente] of sementes.entries()) {
    it(`o sorteio ${semente}: as mesmas cobranças, a mesma auditoria e os mesmos avisos, linha por linha`, async () => {
      const agora = await rodarSorteio(db, tesouraria, semente)
      for (const [passo, esperado] of antes[i].entries()) assert.deepEqual(agora[passo], esperado, esperado.passo)
      assert.equal(agora.length, antes[i].length)
    })
  }

  it('a falha de um não desfaz nem para os outros, e o aviso diz quantos falharam', async () => {
    await comAssociados(4, async () => {
      await db.exec(`create function pg_temp.falhar() returns trigger language plpgsql as $$ begin raise exception 'falha de mentira'; end $$;
        create trigger falhar before insert on public.cobrancas for each row when (new.pessoa_id = '00000000-0000-4000-8000-000000000002')
        execute function pg_temp.falhar()`)
      assert.equal(await rodar('2027-01-05 03:00-03'), 36)
      const r = await db.query<{ quem: string; n: number }>(
        'select right(pessoa_id::text, 1) as quem, count(*)::int as n from public.cobrancas where criado_em = now() group by 1 order by 1')
      assert.deepEqual(r.rows, [1, 3, 4].map((q) => ({ quem: String(q), n: 12 })))
      const aviso = await db.query<{ texto: string }>("select distinct texto from public.notificacoes where chave = 'cobrancas-falhou:2027-01-05'")
      assert.match(aviso.rows[0].texto, /gerar as de 1 associado hoje/)
    })
  })

  it('duas gerações juntas: a trava da geração e a de cada associado ficam até o fim', async () => {
    await comAssociados(3, async () => {
      await rodar('2027-01-05 03:00-03')
      const r = await db.query<{ falta: string }>(`
        select t.nome as falta
        from (select 'comep: gerar cobranças' as nome
              union all select 'comep: plano ' || a.pessoa_id from public.associados a where a.situacao = 'ativo') t
        where not exists (select 1 from pg_locks l where l.locktype = 'advisory' and l.granted and l.pid = pg_backend_pid()
          and (l.classid::bigint << 32 | l.objid::bigint) = hashtext(t.nome)::bigint)`)
      assert.deepEqual(r.rows, [])
      // a trava vem antes da leitura
      const corpo = (await db.query<{ c: string }>("select prosrc as c from pg_proc where proname = 'gerar_cobrancas_das_pessoas'")).rows[0].c
      assert.ok(corpo.indexOf('pg_advisory_xact_lock') < corpo.indexOf('from public.'))
    })
  })

  it('a conta que é igual para todos não se repete a cada associado', async () => {
    const chamadas = (n: number) =>
      comAssociados(n, async () => {
        await db.exec("set local track_functions = 'all'")
        // o contador é da sessão: vale a diferença
        const ate = async () =>
          (
            await db.query<{ n: number }>(`select coalesce(sum(calls), 0)::int as n from pg_stat_xact_user_functions
              where funcname in ('valor_vigente', 'vencimento_da_mensalidade', 'ja_tinha_o_mes', 'gerar_cobrancas_das_pessoas',
                'gerar_cobrancas_pessoa', 'registrar_auditoria', 'registrar_auditoria_das_novas')`)
          ).rows[0].n
        const comeco = await ate()
        assert.equal(await rodar('2027-01-05 03:00-03'), n * 12)
        return (await ate()) - comeco
      })
    const comQuatro = await chamadas(4)
    assert.ok(comQuatro > 0)
    assert.equal(await chamadas(40), comQuatro)
  })

  it('a primeira cobrança do exercício vem do índice, sem ler as outras', async () => {
    await comAssociados(300, async () => {
      await db.exec(`set local session_replication_role = replica;
        insert into public.cobrancas (pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor, criado_em)
          select a.pessoa_id, 2027, 'mensal', m::date, m::date, 'nao_presidente', 20, '2027-04-01'
          from public.associados a, generate_series(timestamp '2027-04-01', timestamp '2028-03-01', interval '1 month') m;
        analyze public.cobrancas`)
      const plano = (await db.query<{ 'QUERY PLAN': string }>(`explain select min(c.criado_em) from public.cobrancas c
        where c.exercicio = 2027 and c.tipo in ('mensal', 'anual') and c.criado_em <> now()`)).rows.map((l) => l['QUERY PLAN']).join('\n')
      assert.match(plano, /Index (Only )?Scan using cobrancas_primeira_geracao/)
    })
  })

  it('as funções de antes mantêm o dono, as permissões e o que devolvem; as novas são internas', async () => {
    assert.deepEqual(await atributos(db), atributosAntes)
    for (const funcao of ['interno.gerar_cobrancas_das_pessoas(uuid[], integer, date)', 'interno.registrar_auditoria_das_novas()']) {
      for (const papel of ['anon', 'authenticated', 'public']) {
        const pode = (await db.query<{ p: boolean }>("select has_function_privilege($1, $2, 'execute') as p", [papel, funcao])).rows[0].p
        assert.equal(pode, false, `${papel} ${funcao}`)
      }
    }
  })
})
