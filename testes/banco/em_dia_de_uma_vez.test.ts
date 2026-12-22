// Quem está em dia, calculado de uma vez (issues #220 e #223). A situação das igrejas, a situação da contribuição e os
// números do Financeiro leem as cobranças vencidas uma vez, e não uma vez por ministro ou por cobrança; a situação dos
// avisos ganhou dois índices. O resultado de cada função tem de continuar o MESMO: aqui, a mesma base fictícia responde
// antes e depois da migração, para cada perfil, em três dias seguidos (a virada do dia).
// Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { aplicarMigracao, como, criarBanco, criarUsuario, darPerfil } from './ambiente.ts'

const MIGRACAO = '20261222170000'

const LEITURAS: Record<string, string> = {
  'a situação das igrejas': 'select * from public.situacao_das_igrejas() order by igreja_id',
  'a situação da contribuição': 'select * from public.vw_situacao_contribuicao order by pessoa_id',
  'os números do Financeiro': 'select public.numeros_do_financeiro() as n',
  'a situação dos avisos': 'select public.situacao_dos_avisos() as s',
}
const FUNCOES = ['situacao_das_igrejas', 'situacao_contribuicao', 'numeros_do_financeiro', 'situacao_dos_avisos']

/** O fuso que põe o `current_date` em ontem, hoje ou amanhã de Parauapebas, a qualquer hora em que o teste rode. */
const DIAS = { ontem: '<ONTEM>27', hoje: 'America/Belem', 'amanhã': '<AMANHA>-21' }

/** Cada caso da regra: a cobrança (vence em `v` dias a partir de hoje) e o pagamento informado (criado `c` dias depois do vencimento). */
type Cobranca = { v: number; valor?: number; situacao?: string; arquivada?: boolean; informe?: { c: number; hora?: string; situacao?: string; arquivado?: boolean } }
type Caso = { cobrancas: Cobranca[]; associado?: string; arquivado?: boolean; jubilado?: boolean; igreja?: string | null; vinculo?: 'encerrado' | 'arquivado'; tituloSuspenso?: boolean; plano?: boolean; vencidas: number }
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
  'jubilado sem cobrança': { cobrancas: [], jubilado: true, vencidas: 0 },
  'jubilado com cobrança antiga': { cobrancas: [{ v: -400 }], jubilado: true, vencidas: 1 },
  'com o título suspenso': { cobrancas: [{ v: -10 }], tituloSuspenso: true, vencidas: 1 },
  'desligado que deve': { cobrancas: [{ v: -10 }], associado: 'desligado', vencidas: 1 },
  'falecido que devia': { cobrancas: [{ v: -10 }], associado: 'falecido', vencidas: 1 },
  'com o associado arquivado': { cobrancas: [{ v: -10 }], arquivado: true, vencidas: 1 },
  'sem cobrança nenhuma': { cobrancas: [], vencidas: 0 },
  'sem cobrança, com plano': { cobrancas: [], plano: true, vencidas: 0 },
  'cobrança cancelada': { cobrancas: [{ v: -10, situacao: 'cancelada' }], vencidas: 0 },
  'cobrança arquivada': { cobrancas: [{ v: -10, arquivada: true }], vencidas: 0 },
  'venceu ontem': { cobrancas: [{ v: -1 }], vencidas: 1 },
  'vence hoje': { cobrancas: [{ v: 0 }], vencidas: 0 },
  'vence amanhã': { cobrancas: [{ v: 1 }], vencidas: 0 },
  'venceu ontem, informada no dia': { cobrancas: [{ v: -1, informe: { c: 0 } }], vencidas: 0 },
  'na igreja sem presidente': { cobrancas: [{ v: -10 }], igreja: 'sem presidente', vencidas: 1 },
  'na igreja do modelo exclusivo': { cobrancas: [{ v: -10 }], igreja: 'modelo exclusivo', vencidas: 1 },
  'na igreja suspensa': { cobrancas: [{ v: -10 }], igreja: 'suspensa', vencidas: 1 },
  'na igreja arquivada': { cobrancas: [{ v: -10 }], igreja: 'arquivada', vencidas: 1 },
  'sem igreja': { cobrancas: [{ v: -10 }], igreja: null, vencidas: 1 },
  'com o vínculo encerrado': { cobrancas: [{ v: -10 }], vinculo: 'encerrado', vencidas: 1 },
  'com o vínculo arquivado': { cobrancas: [{ v: -10 }], vinculo: 'arquivado', vencidas: 1 },
}
const IGREJAS = ['comum', 'sem presidente', 'modelo exclusivo', 'suspensa', 'sem ministro', 'arquivada']

/** Quem lê: os perfis, o cargo só pelo mandato e os ministros comuns de cada caso. */
const LEITORES: Record<string, { perfis?: string[]; mandato?: string; caso?: string }> = {
  presidencia: { perfis: ['presidencia'] },
  secretaria: { perfis: ['secretaria'] },
  tesouraria: { perfis: ['tesouraria'] },
  conselho_fiscal: { perfis: ['conselho_fiscal'] },
  admin_tecnico: { perfis: ['admin_tecnico'] },
  'presidente só pelo mandato': { mandato: 'presidente', caso: 'pagou tudo' },
  'secretaria que deve': { perfis: ['secretaria', 'ministro'], caso: 'deve duas' },
  'tesouraria sem movimento': { perfis: ['tesouraria', 'ministro'], caso: 'sem cobrança nenhuma' },
  'tesouraria desligada': { perfis: ['tesouraria'], caso: 'desligado que deve' },
  'presidente de igreja que deve': { perfis: ['presidente_igreja', 'ministro'], caso: 'na igreja suspensa' },
  'ministro que deve': { perfis: ['ministro'], caso: 'uma informada no prazo e outra não' },
  'ministro que informou no prazo': { perfis: ['ministro'], caso: 'informou antes do vencimento' },
  'ministro que venceu ontem': { perfis: ['ministro'], caso: 'venceu ontem' },
  'ministro que vence hoje': { perfis: ['ministro'], caso: 'vence hoje' },
  'jubilado comum': { perfis: ['ministro'], caso: 'jubilado sem cobrança' },
  'associado arquivado': { caso: 'com o associado arquivado' },
  'só o login': {},
}

describe('Quem está em dia, de uma vez: o mesmo resultado de antes, com menos leitura', () => {
  let db: PGlite
  const usuario: Record<string, string | null> = { visitante: null, 'login sem cadastro': '00000000-0000-4000-8000-00000000abcd' }
  const pessoa: Record<string, string> = {}
  let antes: Record<string, unknown>
  let depois: Record<string, unknown>
  let funcoesAntes: unknown[]
  let usoAntes: Record<string, number>

  const um = async <T = { id: string }>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]
  const lerComo = async (quem: string | null, sql: string) => {
    try {
      return (await como(db, quem, () => db.query(sql))).rows
    } catch (erro) {
      const e = erro as { code?: string; message: string }
      return { codigo: e.code, mensagem: e.message }
    }
  }
  /** Tudo o que cada um lê, em cada dia. "o banco": sem login (a rotina e o SQL Editor), que também vê todos. */
  const lerTudo = async () => {
    const r: Record<string, unknown> = {}
    for (const [dia, fuso] of Object.entries(DIAS)) {
      await db.exec(`set timezone to '${fuso}'`)
      for (const [leitura, sql] of Object.entries(LEITURAS)) {
        for (const [quem, id] of Object.entries(usuario)) r[`${dia} | ${leitura} | ${quem}`] = await lerComo(id, sql)
      }
      r[`${dia} | a situação da contribuição | o banco`] = (await db.query(LEITURAS['a situação da contribuição'])).rows
    }
    await db.exec("set timezone to 'America/Belem'")
    return r
  }
  /** O que o "create or replace" tem de manter: quem executa, o search_path, o dono, as permissões, o comentário e o que devolve. */
  const atributos = async () =>
    (
      await db.query(
        `select p.oid::regprocedure::text as funcao, p.prosecdef, p.provolatile, p.proparallel, p.proisstrict, p.proretset, l.lanname,
                p.proconfig, p.proacl::text, pg_get_userbyid(p.proowner) as dono, obj_description(p.oid, 'pg_proc') as comentario,
                pg_get_function_result(p.oid) as devolve
         from pg_proc p join pg_language l on l.oid = p.prolang
         where p.pronamespace in ('public'::regnamespace, 'interno'::regnamespace) and p.proname = any ($1) order by 1`,
        [FUNCOES],
      )
    ).rows
  /** Quantas vezes, numa leitura, o banco chamou uma função ou usou uma tabela ou um índice. */
  const uso = async (quem: string, leitura: string, medida: string) => {
    const contar = async () => (await um<{ n: number }>(`select coalesce(${medida}, 0)::int as n`)).n
    await db.exec("begin; set local track_functions = 'all'")
    try {
      const inicio = await contar()
      await como(db, usuario[quem], () => db.query(LEITURAS[leitura]))
      return (await contar()) - inicio
    } finally {
      await db.exec('rollback')
    }
  }
  const chamadas = (funcao: string) => `pg_stat_get_xact_function_calls('interno.${funcao}'::regprocedure)`
  const LIDAS = "(select seq_tup_read + idx_tup_fetch from pg_stat_xact_user_tables where relid = 'public.cobrancas'::regclass)"
  const medirUso = async () => ({
    'em dia por ministro': await uso('presidencia', 'a situação das igrejas', chamadas('esta_em_dia(uuid)')),
    'informe por cobrança, na contribuição': await uso('presidencia', 'a situação da contribuição', chamadas('coberta_por_informe(uuid,date)')),
    'informe por cobrança, nos números': await uso('presidencia', 'os números do Financeiro', chamadas('coberta_por_informe(uuid,date)')),
    'cobranças lidas pelo ministro': await uso('ministro que deve', 'a situação da contribuição', LIDAS),
  })

  before(async () => {
    db = await criarBanco({ antesDe: MIGRACAO })
    for (const [quem, { perfis }] of Object.entries(LEITORES)) {
      usuario[quem] = await criarUsuario(db, `leitor${Object.keys(usuario).length}@teste.local`, `Leitor Fictício ${quem}`)
      for (const perfil of perfis ?? []) await darPerfil(db, usuario[quem], perfil)
    }
    // o cenário entra direto nas tabelas, sem os gatilhos: aqui importa só o que as leituras devolvem
    await db.exec('set session_replication_role = replica')
    const igreja: Record<string, string> = {}
    for (const nome of IGREJAS) {
      igreja[nome] = (
        await um('insert into public.igrejas (nome, ativada_em, arquivado_em) values ($1, $2, $3) returning id', [
          `Igreja Fictícia ${nome}`,
          nome === 'suspensa' ? '2026-01-01' : '2999-12-31',
          nome === 'arquivada' ? '2026-01-01' : null,
        ])
      ).id
    }
    await db.query(
      `insert into public.credencial_modelos (nome, tipo, em_uso, exclusivo_igreja_id, exclusivo_valor)
       values ('Modelo Fictício', 'exclusivo', false, $1, 100)`,
      [igreja['modelo exclusivo']],
    )
    const titulo = (await um('select id from public.titulos_ministeriais order by ordem limit 1')).id

    const criar = async (nome: string, caso: Caso, usuarioId?: string | null) => {
      const id = usuarioId
        ? (await um('select id from public.pessoas where usuario_id = $1', [usuarioId])).id
        : (await um('insert into public.pessoas (nome) values ($1) returning id', [nome])).id
      await db.query(
        `insert into public.associados (numero_registro, pessoa_id, forma_admissao, admitido_em, situacao, jubilado, arquivado_em)
         values ((select 1 + count(*) from public.associados), $1, 'cadastro_inicial', '2020-01-01', $2::public.situacao_associado, $3, $4)`,
        [id, caso.associado ?? 'ativo', caso.jubilado ?? false, caso.arquivado ? '2026-01-01' : null],
      )
      await db.query('insert into public.titulos_pessoa (pessoa_id, titulo_id, suspenso_em, suspenso_por) values ($1, $2, $3, $4)', [
        id,
        titulo,
        caso.tituloSuspenso ? '2026-01-01' : null,
        caso.tituloSuspenso ? id : null,
      ])
      const ondeServe = caso.igreja === undefined ? 'comum' : caso.igreja
      if (ondeServe) {
        await db.query(
          `insert into public.vinculos_igreja (pessoa_id, igreja_id, pastor_presidente, fim, arquivado_em)
           select $1, $2::uuid, $3 and not exists (select 1 from public.vinculos_igreja where igreja_id = $2::uuid and pastor_presidente), $4, $5`,
          [id, igreja[ondeServe], ondeServe !== 'sem presidente', caso.vinculo === 'encerrado' ? '2026-01-01' : null, caso.vinculo === 'arquivado' ? '2026-01-01' : null],
        )
      }
      if (caso.plano) await db.query("insert into public.planos_contribuicao (pessoa_id, exercicio, tipo) values ($1, 2026, 'mensal')", [id])
      for (const [n, c] of caso.cobrancas.entries()) {
        const situacao = c.situacao ?? 'aberta'
        const cobranca = await um(
          `insert into public.cobrancas (pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor, situacao, pago_em, valor_pago, arquivado_em)
           values ($1, interno.exercicio_de(current_date), 'mensal', make_date(2026, 1 + $2::int, 1), current_date + $3::int, 'nao_presidente', $4,
                   $5::public.situacao_cobranca, $6, $7, $8) returning id`,
          [id, n, c.v, c.valor ?? 20, situacao, situacao === 'paga' ? '2026-01-05' : null, situacao === 'paga' ? 20 : null, c.arquivada ? '2026-01-01' : null],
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
        await db.query(
          'insert into public.mandatos (pessoa_id, cargo, inicio, fim) values ($1, $2::public.cargo, current_date - 30, current_date + 300)',
          [pessoa[quem], mandato],
        )
      }
    }

    // E uma base grande e misturada, para as combinações que ninguém listou: 500 pessoas em 7 igrejas, com as cobranças
    // e os pagamentos informados em volta do dia de hoje e do dia do vencimento. O "sorteio" é sempre o mesmo.
    await db.exec(`
      create function pg_temp.sorteio(p text, n int) returns int language sql immutable as $$ select abs(hashtext(p)) % n $$;
      insert into public.igrejas (id, nome) select md5('g' || i)::uuid, 'Igreja Sorteada ' || i from generate_series(0, 6) i;
      insert into public.pessoas (id, nome) select md5('p' || i)::uuid, 'Pessoa Sorteada ' || i from generate_series(1, 500) i;
      insert into public.associados (numero_registro, pessoa_id, forma_admissao, admitido_em, situacao, jubilado, arquivado_em)
      select 1000 + i, md5('p' || i)::uuid, 'cadastro_inicial', '2020-01-01',
             (array['ativo', 'ativo', 'ativo', 'ativo', 'desligado', 'falecido'])[1 + pg_temp.sorteio('s' || i, 6)]::public.situacao_associado,
             pg_temp.sorteio('j' || i, 9) = 0, case when pg_temp.sorteio('a' || i, 12) = 0 then now() end
      from generate_series(1, 500) i where pg_temp.sorteio('sem' || i, 15) > 0;
      insert into public.vinculos_igreja (pessoa_id, igreja_id, fim, arquivado_em)
      select md5('p' || i)::uuid, md5('g' || pg_temp.sorteio('v' || i || k, 7))::uuid,
             case when k = 2 then '2026-01-01'::date end, case when k = 3 then now() end
      from generate_series(1, 500) i, generate_series(1, 3) k where pg_temp.sorteio('vk' || i || k, 5) > 0;
      insert into public.cobrancas (id, pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor, situacao, pago_em, valor_pago, arquivado_em)
      select md5('c' || i || k)::uuid, md5('p' || i)::uuid, interno.exercicio_de(current_date) - pg_temp.sorteio('e' || i || k, 2),
             (array['mensal', 'anual'])[1 + pg_temp.sorteio('t' || i || k, 2)]::public.tipo_valor, make_date(2025, k, 1),
             current_date + pg_temp.sorteio('d' || i || k, 9) - 4, 'nao_presidente', pg_temp.sorteio('r' || i || k, 5000) / 100.0, s, case when s = 'paga' then current_date end,
             case when s = 'paga' then 10 end, case when pg_temp.sorteio('q' || i || k, 10) = 0 then now() end
      from generate_series(1, 500) i, generate_series(1, 6) k,
           lateral (select (array['aberta', 'aberta', 'aberta', 'paga', 'paga', 'cancelada'])[1 + pg_temp.sorteio('x' || i || k, 6)]::public.situacao_cobranca as s) x
      where pg_temp.sorteio('ck' || i || k, 3) > 0 and pg_temp.sorteio('nenhuma' || i, 6) > 0;
      insert into public.informes_pagamento (cobranca_id, pessoa_id, data_pagamento, valor, forma, situacao, arquivado_em, criado_em)
      select c.id, c.pessoa_id, c.vencimento, c.valor, 'PIX',
             (array['pendente', 'pendente', 'pendente', 'confirmado', 'recusado', 'cancelado'])[1 + pg_temp.sorteio('i' || c.id || k, 6)]::public.situacao_informe,
             case when k = 2 then now() end,
             (c.vencimento + pg_temp.sorteio('ic' || c.id || k, 4) - 2 + make_time(pg_temp.sorteio('h' || c.id || k, 24), 30, 0)) at time zone 'America/Belem'
      from public.cobrancas c, generate_series(1, 2) k
      where c.pessoa_id in (select md5('p' || i)::uuid from generate_series(1, 500) i) and pg_temp.sorteio('ik' || c.id || k, 2) = 0;
      insert into public.planos_contribuicao (pessoa_id, exercicio, tipo)
      select md5('p' || i)::uuid, 2026, 'mensal' from generate_series(1, 500) i where pg_temp.sorteio('pl' || i, 8) = 0;
      -- 6 mil avisos em 60 dias, um em cada cinco enviado ao celular (nenhum na beira dos 7 dias, para a contagem não mudar
      -- enquanto o teste roda)
      insert into public.notificacoes (pessoa_id, tipo, titulo, texto, quando, criado_em, push_enviado_em, lida_em, arquivado_em)
      select md5('p' || (1 + i % 500))::uuid, 'recado', 'Aviso fictício', 'Texto fictício do aviso.', t, t,
             case when i % 5 = 0 then t + interval '1 minute' end, case when i % 3 = 0 then t end, case when i % 7 = 0 then t end
      from generate_series(1, 6000) i, lateral (select now() - make_interval(hours => 12 + 24 * (i % 60)) as t) x;
      insert into public.inscricoes_push (pessoa_id, endpoint, p256dh, auth) select md5('p' || i)::uuid, 'https://fcm.googleapis.com/fcm/send/ficticio' || i, repeat('x', 40), repeat('y', 20) from generate_series(1, 40) i;
      insert into public.notificacao_preferencias (pessoa_id, ativou_em, recusou_em)
      select md5('p' || i)::uuid, case when i % 2 = 0 then now() end, case when i % 2 = 1 then now() end from generate_series(1, 60) i;
    `)
    await db.exec('set session_replication_role = origin; analyze')

    antes = await lerTudo()
    funcoesAntes = await atributos()
    usoAntes = await medirUso()
    await aplicarMigracao(db, MIGRACAO)
    depois = await lerTudo()
  })

  it('a base da comparação: cada caso dá o que a regra diz, e a virada do dia muda a resposta', async () => {
    type Linha = { pessoa_id: string; cobrancas_vencidas: number; valor_vencido: string; em_dia: boolean }
    const doBanco = (r: Record<string, unknown>, dia: string) => r[`${dia} | a situação da contribuição | o banco`] as Linha[]
    const vencidasDe = (nome: string, dia = 'hoje') => doBanco(antes, dia).find((l) => l.pessoa_id === pessoa[nome])?.cobrancas_vencidas
    for (const [nome, caso] of Object.entries(CASOS)) {
      const foraDaLista = caso.arquivado || (caso.associado ?? 'ativo') !== 'ativo'
      assert.equal(vencidasDe(nome), foraDaLista ? undefined : caso.vencidas, nome)
    }
    assert.deepEqual([vencidasDe('venceu ontem', 'ontem'), vencidasDe('venceu ontem', 'hoje')], [0, 1])
    assert.deepEqual([vencidasDe('vence hoje', 'hoje'), vencidasDe('vence hoje', 'amanhã')], [0, 1])
    const deve = doBanco(antes, 'hoje').find((l) => l.pessoa_id === pessoa['deve duas'])
    assert.equal(Number(deve?.valor_vencido), 55.5)
    // a base misturada tem os dois lados, em quantidade
    const emDia = doBanco(antes, 'hoje').filter((l) => l.em_dia).length
    assert.ok(emDia > 80 && doBanco(antes, 'hoje').length - emDia > 80, `${emDia} em dia de ${doBanco(antes, 'hoje').length}`)
  })

  it('a base da comparação: cada perfil lê o que pode, e os outros são recusados', () => {
    const quantos = (quem: string, leitura: string) => {
      const r = antes[`hoje | ${leitura} | ${quem}`]
      return Array.isArray(r) ? r.length : (r as { codigo: string }).codigo
    }
    const contribuicao = (quem: string) => quantos(quem, 'a situação da contribuição')
    assert.equal(contribuicao('presidencia'), contribuicao('secretaria'))
    assert.ok((contribuicao('tesouraria') as number) < (contribuicao('secretaria') as number))
    assert.equal(contribuicao('tesouraria'), contribuicao('conselho_fiscal'))
    assert.equal(contribuicao('tesouraria sem movimento'), (contribuicao('tesouraria') as number) + 1)
    for (const quem of ['ministro que deve', 'jubilado comum', 'presidente de igreja que deve']) assert.equal(contribuicao(quem), 1, quem)
    for (const quem of ['só o login', 'associado arquivado', 'tesouraria desligada', 'login sem cadastro', 'admin_tecnico']) assert.equal(contribuicao(quem), 0, quem)
    assert.equal(contribuicao('visitante'), '42501')
    assert.equal(quantos('presidente só pelo mandato', 'a situação das igrejas'), 12)
    assert.equal(quantos('tesouraria', 'a situação das igrejas'), '42501')
    assert.equal(quantos('secretaria', 'os números do Financeiro'), '42501')
    assert.equal(quantos('admin_tecnico', 'a situação dos avisos'), 1)
  })

  for (const leitura of Object.keys(LEITURAS)) {
    it(`${leitura}: linha por linha, o mesmo para cada perfil, em cada dia`, () => {
      const chaves = Object.keys(antes).filter((k) => k.includes(`| ${leitura} |`))
      assert.ok(chaves.length >= 3 * (Object.keys(LEITORES).length + 2))
      for (const chave of chaves) assert.deepEqual(depois[chave], antes[chave], chave)
    })
  }

  it('o "em atraso" dos números é o mesmo de quem não está em dia na situação da contribuição', () => {
    for (const dia of Object.keys(DIAS)) {
      for (const quem of ['presidencia', 'tesouraria', 'conselho_fiscal']) {
        const [{ n }] = depois[`${dia} | os números do Financeiro | ${quem}`] as { n: { em_atraso: number } }[]
        const lista = depois[`${dia} | a situação da contribuição | ${quem}`] as { em_dia: boolean }[]
        assert.equal(n.em_atraso, lista.filter((l) => !l.em_dia).length, `${dia}, ${quem}`)
      }
    }
  })

  it('a regra de uma cobrança (coberta_por_informe) e a de todas (cobrancas_descobertas) são a mesma', async () => {
    const r = await um<{ abertas: number; diferentes: number }>(`
      select count(*)::int as abertas,
             (count(*) filter (where (d.id is null) is distinct from interno.coberta_por_informe(c.id, c.vencimento)))::int as diferentes
      from public.cobrancas c left join interno.cobrancas_descobertas d on d.id = c.id
      where c.situacao = 'aberta' and c.arquivado_em is null`)
    assert.ok(r.abertas > 500, `${r.abertas} em aberto`)
    assert.equal(r.diferentes, 0)
  })

  it('as funções continuam com os mesmos atributos (quem executa, o search_path vazio, o dono, as permissões)', async () => {
    assert.equal(funcoesAntes.length, 7)
    assert.deepEqual(await atributos(), funcoesAntes)
  })

  it('a visão nova fica fora da API: ninguém que entra pelo site lê', async () => {
    for (const quem of ['presidencia', 'ministro que deve', 'visitante']) {
      const r = (await lerComo(usuario[quem], 'select * from interno.cobrancas_descobertas')) as { codigo?: string }
      assert.equal(r.codigo, '42501', quem)
    }
  })

  it('nada mais é perguntado ministro por ministro nem cobrança por cobrança', async () => {
    const agora = await medirUso()
    for (const medida of ['em dia por ministro', 'informe por cobrança, na contribuição', 'informe por cobrança, nos números'] as const) {
      assert.ok(usoAntes[medida] > 100, `${medida}, antes: ${usoAntes[medida]}`)
      assert.equal(agora[medida], 0, medida)
    }
  })

  it('o ministro comum continua lendo só as próprias cobranças, e não as de todos', async () => {
    const agora = await medirUso()
    assert.ok(agora['cobranças lidas pelo ministro'] <= usoAntes['cobranças lidas pelo ministro'], JSON.stringify({ usoAntes, agora }))
  })

  it('a situação dos avisos usa os dois índices novos', async () => {
    for (const indice of ['notificacoes_criado_em', 'notificacoes_ultimo_envio']) {
      assert.ok((await uso('secretaria', 'a situação dos avisos', `pg_stat_get_xact_numscans('public.${indice}'::regclass)`)) > 0, indice)
    }
  })
})
