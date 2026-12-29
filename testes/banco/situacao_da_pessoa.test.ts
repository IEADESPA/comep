// A situação da contribuição de uma pessoa (issue #221): public.situacao_contribuicao_de calcula só a da pessoa pedida, e as
// telas de uma pessoa usam a função no lugar da vw_situacao_contribuicao filtrada. O resultado tem de ser o MESMO da visão:
// aqui, as duas respondem sobre a mesma base fictícia, pessoa por pessoa, para cada perfil, em três dias seguidos (a virada
// do dia). Quem mudar a regra numa e não na outra quebra este teste. Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { como, criarBanco, criarUsuario, darPerfil } from './ambiente.ts'

type Linha = { pessoa_id: string; cobrancas_vencidas: number; valor_vencido: string; em_dia: boolean }
type Resposta = Linha[] | { codigo?: string; mensagem: string }

/** O fuso que põe o `current_date` em ontem, hoje ou amanhã de Parauapebas, a qualquer hora em que o teste rode. */
const DIAS = { ontem: '<ONTEM>27', hoje: 'America/Belem', 'amanhã': '<AMANHA>-21' }

/** A cobrança vence em `v` dias a partir de hoje; o pagamento informado foi criado `c` dias depois do vencimento. */
type Cobranca = { v: number; valor?: number; situacao?: string; arquivada?: boolean; informe?: { c: number; hora?: string; situacao?: string; arquivado?: boolean } }
/** `vencidas`: quantas a regra diz que estão vencidas hoje; null: a pessoa não aparece na lista. */
type Caso = { cobrancas?: Cobranca[]; associado?: string; arquivado?: boolean; jubilado?: boolean; semIgreja?: boolean; plano?: boolean; vencidas: number | null }
const CASOS: Record<string, Caso> = {
  'pagou tudo': { cobrancas: [{ v: -40, situacao: 'paga' }], vencidas: 0 },
  'deve duas': { cobrancas: [{ v: -40, valor: 20 }, { v: -10, valor: 35.5 }], vencidas: 2 },
  'informou antes do vencimento': { cobrancas: [{ v: -10, informe: { c: -1 } }], vencidas: 0 },
  'informou no fim do dia do vencimento': { cobrancas: [{ v: -10, informe: { c: 0, hora: '23:59' } }], vencidas: 0 },
  'informou no começo do dia seguinte': { cobrancas: [{ v: -10, informe: { c: 1, hora: '00:00' } }], vencidas: 1 },
  'o informado no prazo foi recusado': { cobrancas: [{ v: -10, informe: { c: -1, situacao: 'recusado' } }], vencidas: 1 },
  'o informado no prazo foi arquivado': { cobrancas: [{ v: -10, informe: { c: -1, arquivado: true } }], vencidas: 1 },
  'uma informada no prazo e outra não': { cobrancas: [{ v: -40, informe: { c: -1 } }, { v: -10, valor: 12.34 }], vencidas: 1 },
  'isento pelo valor zero': { cobrancas: [{ v: -10, valor: 0 }], vencidas: 1 },
  'jubilado sem cobrança': { jubilado: true, vencidas: 0 },
  'jubilado com cobrança antiga': { cobrancas: [{ v: -400 }], jubilado: true, vencidas: 1 },
  'desligado que deve': { cobrancas: [{ v: -10 }], associado: 'desligado', vencidas: null },
  'falecido que devia': { cobrancas: [{ v: -10 }], associado: 'falecido', vencidas: null },
  'com o associado arquivado': { cobrancas: [{ v: -10 }], arquivado: true, vencidas: null },
  'sem movimento nenhum': { vencidas: 0 },
  'sem cobrança, com plano': { plano: true, vencidas: 0 },
  'cobrança cancelada': { cobrancas: [{ v: -10, situacao: 'cancelada' }], vencidas: 0 },
  'cobrança arquivada': { cobrancas: [{ v: -10, arquivada: true }], vencidas: 0 },
  'venceu ontem': { cobrancas: [{ v: -1 }], vencidas: 1 },
  'vence hoje': { cobrancas: [{ v: 0 }], vencidas: 0 },
  'vence amanhã': { cobrancas: [{ v: 1 }], vencidas: 0 },
  'sem igreja': { cobrancas: [{ v: -10 }], semIgreja: true, vencidas: 1 },
}

/** Quem lê: os perfis, o cargo só pelo mandato e o caso do próprio cadastro. */
const LEITORES: Record<string, { perfis?: string[]; mandato?: string; caso?: string }> = {
  presidencia: { perfis: ['presidencia'] },
  secretaria: { perfis: ['secretaria'] },
  tesouraria: { perfis: ['tesouraria'] },
  conselho_fiscal: { perfis: ['conselho_fiscal'] },
  admin_tecnico: { perfis: ['admin_tecnico'] },
  'presidente só pelo mandato': { mandato: 'presidente', caso: 'pagou tudo' },
  'secretaria que deve': { perfis: ['secretaria', 'ministro'], caso: 'deve duas' },
  'tesouraria sem movimento': { perfis: ['tesouraria', 'ministro'], caso: 'sem movimento nenhum' },
  'tesouraria desligada': { perfis: ['tesouraria'], caso: 'desligado que deve' },
  'presidente de igreja que deve': { perfis: ['presidente_igreja', 'ministro'], caso: 'deve duas' },
  'ministro que deve': { perfis: ['ministro'], caso: 'uma informada no prazo e outra não' },
  'ministro que vence hoje': { perfis: ['ministro'], caso: 'vence hoje' },
  'jubilado comum': { perfis: ['ministro'], caso: 'jubilado sem cobrança' },
  'associado arquivado': { caso: 'com o associado arquivado' },
  'só o login': {},
}

const DE_TODOS = 'select * from public.vw_situacao_contribuicao order by pessoa_id'
const DE_CADA_UM = 'select s.* from unnest($1::uuid[]) p cross join lateral public.situacao_contribuicao_de(p) s order by s.pessoa_id'
const DE_UM = 'select * from public.situacao_contribuicao_de($1)'
const NAO_EXISTE = '00000000-0000-4000-8000-00000000abcd'

describe('A situação da contribuição de uma pessoa (#221)', () => {
  let db: PGlite
  const usuario: Record<string, string | null> = { visitante: null, 'login sem cadastro': NAO_EXISTE }
  const pessoa: Record<string, string> = {}
  let todas: string[]

  const um = async <T = { id: string }>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]
  /** O que a pessoa recebe; sem dizer quem, é o banco (sem login: a rotina e o SQL Editor), que também vê todos. */
  const ler = async (quem: string | undefined, sql: string, params: unknown[] = []): Promise<Resposta> => {
    const buscar = async () => (await db.query<Linha>(sql, params)).rows
    try {
      return await (quem === undefined ? buscar() : como(db, usuario[quem], buscar))
    } catch (erro) {
      const e = erro as { code?: string; message: string }
      return { codigo: e.code, mensagem: e.message }
    }
  }
  const linhas = (r: Resposta): Linha[] => (Array.isArray(r) ? r : assert.fail(JSON.stringify(r)))

  before(async () => {
    db = await criarBanco()
    for (const [quem, { perfis }] of Object.entries(LEITORES)) {
      usuario[quem] = await criarUsuario(db, `leitor${Object.keys(usuario).length}@teste.local`, `Leitor Fictício ${quem}`)
      for (const perfil of perfis ?? []) await darPerfil(db, usuario[quem], perfil)
    }
    // o cenário entra direto nas tabelas, sem os gatilhos: aqui importa só o que as leituras devolvem
    await db.exec('set session_replication_role = replica')
    const igreja = (await um("insert into public.igrejas (nome) values ('Igreja Fictícia') returning id")).id
    const criar = async (nome: string, caso: Caso, usuarioId?: string | null) => {
      const id = usuarioId
        ? (await um('select id from public.pessoas where usuario_id = $1', [usuarioId])).id
        : (await um('insert into public.pessoas (nome) values ($1) returning id', [nome])).id
      await db.query(
        `insert into public.associados (numero_registro, pessoa_id, forma_admissao, admitido_em, situacao, jubilado, arquivado_em)
         values ((select 1 + count(*) from public.associados), $1, 'cadastro_inicial', '2020-01-01', $2::public.situacao_associado, $3, $4)`,
        [id, caso.associado ?? 'ativo', caso.jubilado ?? false, caso.arquivado ? '2026-01-01' : null],
      )
      if (!caso.semIgreja) {
        await db.query(
          `insert into public.vinculos_igreja (pessoa_id, igreja_id, pastor_presidente)
           select $1, $2::uuid, not exists (select 1 from public.vinculos_igreja where igreja_id = $2::uuid)`,
          [id, igreja],
        )
      }
      if (caso.plano) await db.query("insert into public.planos_contribuicao (pessoa_id, exercicio, tipo) values ($1, 2026, 'mensal')", [id])
      for (const [n, c] of (caso.cobrancas ?? []).entries()) {
        const paga = c.situacao === 'paga'
        const cobranca = await um(
          `insert into public.cobrancas (pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor, situacao, pago_em, valor_pago, arquivado_em)
           values ($1, interno.exercicio_de(current_date), 'mensal', make_date(2026, 1 + $2::int, 1), current_date + $3::int, 'nao_presidente', $4,
                   $5::public.situacao_cobranca, $6, $7, $8) returning id`,
          [id, n, c.v, c.valor ?? 20, c.situacao ?? 'aberta', paga ? '2026-01-05' : null, paga ? 20 : null, c.arquivada ? '2026-01-01' : null],
        )
        if (c.informe) {
          await db.query(
            `insert into public.informes_pagamento (cobranca_id, pessoa_id, data_pagamento, valor, forma, situacao, arquivado_em, criado_em)
             select id, pessoa_id, vencimento, valor, 'PIX', $2::public.situacao_informe, $3, (vencimento + $4::int + $5::time) at time zone 'America/Belem'
             from public.cobrancas where id = $1`,
            [cobranca.id, c.informe.situacao ?? 'pendente', c.informe.arquivado ? '2026-01-01' : null, c.informe.c, c.informe.hora ?? '12:00'],
          )
        }
      }
      return id
    }
    for (const [nome, caso] of Object.entries(CASOS)) pessoa[nome] = await criar(`Ministro Fictício ${nome}`, caso)
    for (const [quem, { caso, mandato }] of Object.entries(LEITORES)) {
      if (caso) pessoa[quem] = await criar(quem, CASOS[caso], usuario[quem])
      if (mandato) {
        await db.query('insert into public.mandatos (pessoa_id, cargo, inicio, fim) values ($1, $2::public.cargo, current_date - 30, current_date + 300)', [pessoa[quem], mandato])
      }
    }
    // quem só tem o pagamento informado (a cobrança passou para outra pessoa): a tesouraria e o Conselho Fiscal também veem
    pessoa['só com informe'] = await criar('Ministro Fictício só com informe', { vencidas: 0 })
    await db.query('update public.informes_pagamento set pessoa_id = $1 where pessoa_id = $2', [pessoa['só com informe'], pessoa['o informado no prazo foi recusado']])

    // e uma base misturada, para as combinações que ninguém listou: 150 pessoas em 4 igrejas (umas sem associado, umas sem
    // movimento), com as cobranças e os informes em volta de hoje e do vencimento. O "sorteio" é sempre o mesmo.
    await db.exec(`
      create function pg_temp.sorteio(p text, n int) returns int language sql immutable as $$ select abs(hashtext(p)) % n $$;
      insert into public.igrejas (id, nome) select md5('g' || i)::uuid, 'Igreja Sorteada ' || i from generate_series(0, 3) i;
      insert into public.pessoas (id, nome) select md5('p' || i)::uuid, 'Pessoa Sorteada ' || i from generate_series(1, 150) i;
      insert into public.associados (numero_registro, pessoa_id, forma_admissao, admitido_em, situacao, jubilado, arquivado_em)
      select 1000 + i, md5('p' || i)::uuid, 'cadastro_inicial', '2020-01-01',
             (array['ativo', 'ativo', 'ativo', 'ativo', 'desligado', 'falecido'])[1 + pg_temp.sorteio('s' || i, 6)]::public.situacao_associado,
             pg_temp.sorteio('j' || i, 9) = 0, case when pg_temp.sorteio('a' || i, 12) = 0 then now() end
      from generate_series(1, 150) i where pg_temp.sorteio('sem' || i, 15) > 0;
      insert into public.vinculos_igreja (pessoa_id, igreja_id, fim, arquivado_em)
      select md5('p' || i)::uuid, md5('g' || pg_temp.sorteio('v' || i || k, 4))::uuid,
             case when k = 2 then '2026-01-01'::date end, case when k = 3 then now() end
      from generate_series(1, 150) i, generate_series(1, 3) k where pg_temp.sorteio('vk' || i || k, 5) > 0;
      insert into public.cobrancas (id, pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor, situacao, pago_em, valor_pago, arquivado_em)
      select md5('c' || i || k)::uuid, md5('p' || i)::uuid, interno.exercicio_de(current_date) - pg_temp.sorteio('e' || i || k, 2), 'mensal', make_date(2025, k, 1),
             current_date + pg_temp.sorteio('d' || i || k, 9) - 4, 'nao_presidente', pg_temp.sorteio('r' || i || k, 5000) / 100.0, s,
             case when s = 'paga' then current_date end, case when s = 'paga' then 10 end, case when pg_temp.sorteio('q' || i || k, 10) = 0 then now() end
      from generate_series(1, 150) i, generate_series(1, 6) k,
           lateral (select (array['aberta', 'aberta', 'aberta', 'paga', 'cancelada'])[1 + pg_temp.sorteio('x' || i || k, 5)]::public.situacao_cobranca as s) x
      where pg_temp.sorteio('ck' || i || k, 3) > 0 and pg_temp.sorteio('nenhuma' || i, 6) > 0;
      insert into public.informes_pagamento (cobranca_id, pessoa_id, data_pagamento, valor, forma, situacao, arquivado_em, criado_em)
      select c.id, c.pessoa_id, c.vencimento, c.valor, 'PIX',
             (array['pendente', 'pendente', 'pendente', 'confirmado', 'recusado', 'cancelado'])[1 + pg_temp.sorteio('i' || c.id || k, 6)]::public.situacao_informe,
             case when k = 2 then now() end,
             (c.vencimento + pg_temp.sorteio('ic' || c.id || k, 4) - 2 + make_time(pg_temp.sorteio('h' || c.id || k, 24), 30, 0)) at time zone 'America/Belem'
      from public.cobrancas c, generate_series(1, 2) k
      where c.pessoa_id in (select md5('p' || i)::uuid from generate_series(1, 150) i) and pg_temp.sorteio('ik' || c.id || k, 2) = 0;
      insert into public.planos_contribuicao (pessoa_id, exercicio, tipo)
      select md5('p' || i)::uuid, 2026, 'mensal' from generate_series(1, 150) i where pg_temp.sorteio('pl' || i, 8) = 0;
    `)
    await db.exec('set session_replication_role = origin; analyze')
    todas = [NAO_EXISTE, ...(await db.query<{ id: string }>('select id from public.pessoas')).rows.map((p) => p.id)]
  })

  it('a base da comparação: cada caso dá o que a regra diz, e a mistura tem os dois lados', async () => {
    const r = linhas(await ler(undefined, DE_CADA_UM, [todas]))
    for (const [nome, caso] of Object.entries(CASOS)) {
      assert.equal(r.find((l) => l.pessoa_id === pessoa[nome])?.cobrancas_vencidas ?? null, caso.vencidas, nome)
    }
    assert.equal(Number(r.find((l) => l.pessoa_id === pessoa['deve duas'])?.valor_vencido), 55.5)
    const emDia = r.filter((l) => l.em_dia).length
    assert.ok(emDia > 40 && r.length - emDia > 30, `${emDia} em dia de ${r.length}`)
  })

  for (const [dia, fuso] of Object.entries(DIAS)) {
    it(`${dia}: a mesma linha da visão, para cada pessoa e cada perfil`, async () => {
      await db.exec(`set timezone to '${fuso}'`)
      try {
        for (const quem of [undefined, ...Object.keys(usuario)]) {
          const daVisao = await ler(quem, DE_TODOS)
          const daFuncao = await ler(quem, DE_CADA_UM, [todas])
          if (quem === 'visitante') {
            assert.deepEqual([(daVisao as { codigo: string }).codigo, (daFuncao as { codigo: string }).codigo], ['42501', '42501'])
          } else assert.deepEqual(daFuncao, linhas(daVisao), quem ?? 'o banco')
        }
      } finally {
        await db.exec("set timezone to 'America/Belem'")
      }
    })
  }

  it('quem vê: a própria pessoa, a secretaria, a presidência e, com movimento, a tesouraria e o Conselho Fiscal', async () => {
    const ve = async (quem: string, de: string) => linhas(await ler(quem, DE_UM, [pessoa[de]])).length === 1
    for (const quem of ['presidencia', 'secretaria', 'presidente só pelo mandato']) {
      for (const de of ['deve duas', 'sem movimento nenhum', 'só com informe']) assert.ok(await ve(quem, de), `${quem}: ${de}`)
    }
    for (const quem of ['tesouraria', 'conselho_fiscal']) {
      for (const de of ['deve duas', 'sem cobrança, com plano', 'só com informe', 'cobrança cancelada']) assert.ok(await ve(quem, de), `${quem}: ${de}`)
      assert.ok(!(await ve(quem, 'sem movimento nenhum')), quem)
    }
    for (const quem of ['ministro que deve', 'jubilado comum', 'presidente de igreja que deve', 'tesouraria sem movimento']) assert.ok(await ve(quem, quem), quem)
    for (const quem of ['ministro que deve', 'presidente de igreja que deve', 'admin_tecnico', 'só o login', 'tesouraria desligada', 'login sem cadastro']) {
      assert.ok(!(await ve(quem, 'deve duas')), quem)
    }
  })

  it('quem não pode ver recebe a mesma resposta para quem existe e para quem não existe', async () => {
    for (const quem of ['ministro que deve', 'admin_tecnico', 'só o login', 'login sem cadastro']) {
      for (const id of [pessoa['deve duas'], NAO_EXISTE, null]) assert.deepEqual(await ler(quem, DE_UM, [id]), [], quem)
    }
    const visitante = await ler('visitante', DE_UM, [pessoa['deve duas']])
    assert.equal((visitante as { codigo: string }).codigo, '42501')
    assert.deepEqual(await ler('visitante', DE_UM, [NAO_EXISTE]), visitante)
  })

  it('a secretaria que pede uma pessoa lê só as cobranças dela, e não as de todos', async () => {
    const lidas = async (sql: string, params: unknown[]) => {
      const contar = async () =>
        (await um<{ n: number }>("select (seq_tup_read + idx_tup_fetch)::int as n from pg_stat_xact_user_tables where relid = 'public.cobrancas'::regclass")).n
      await db.exec('begin; set local enable_seqscan = off') // a tabela pequena seria lida inteira de qualquer jeito
      try {
        const inicio = await contar()
        await ler('secretaria', sql, params)
        return (await contar()) - inicio
      } finally {
        await db.exec('rollback')
      }
    }
    const id = pessoa['deve duas']
    assert.ok((await lidas('select * from public.vw_situacao_contribuicao where pessoa_id = $1', [id])) > 100)
    assert.ok((await lidas(DE_UM, [id])) <= 4)
  })

  it('a função de dentro roda como o dono, com o search_path vazio, e o visitante não executa nenhuma das duas', async () => {
    const { rows } = await db.query(`
      select p.pronamespace::regnamespace::text as esquema, p.prosecdef as como_dono, p.provolatile as tipo, p.proconfig as config,
             has_function_privilege('authenticated', p.oid, 'execute') as login, has_function_privilege('anon', p.oid, 'execute') as visitante
      from pg_proc p where p.proname = 'situacao_contribuicao_de' order by 1`)
    const iguais = { tipo: 's', config: ['search_path=""', 'TimeZone=America/Belem'], login: true, visitante: false }
    assert.deepEqual(rows, [{ esquema: 'interno', como_dono: true, ...iguais }, { esquema: 'public', como_dono: false, ...iguais }])
  })
})
