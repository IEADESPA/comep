// Os nomes do Financeiro e do Conselho Fiscal, só os pedidos (issue #222). Rodar: npm test
//
// A prova da igualdade: a mesma base é lida por cada perfil antes e depois da migração. Uma pessoa para CADA coluna de onde
// vem um nome (e outra para o registro arquivado), uma base misturada e quem não aparece no financeiro. A leitura nova por
// ids tem de dar o que a visão dava, e o id de quem não aparece, a mesma resposta do que não existe. Dados fictícios.

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { aplicarMigracao, como, criarBanco, criarUsuario, darPerfil } from './ambiente.ts'

const MIGRACAO = '20261222190000'
const FUNCOES = ['pessoas_no_financeiro', 'membros_conselho_fiscal', 'origem_do_lancamento', 'saiu_do_comep', 'fim_efetivo']

/** De onde vem um nome no financeiro: `tabela.coluna`. A lista sai da função antiga, no teste "nenhuma coluna de fora". */
const COLUNAS = [
  'cobrancas.pessoa_id',
  'cobrancas.confirmado_por',
  'informes_pagamento.pessoa_id',
  'informes_pagamento.analisado_por',
  'planos_contribuicao.pessoa_id',
  'lancamentos.autorizado_por',
  'lancamentos.criado_por',
  'balancos.fechado_por',
  'balancos.analisado_por',
  'balancos.parecer_por',
  'balancos.assembleia_registrada_por',
  'balanco_eventos.pessoa_id',
  'orcamentos.enviado_por',
  'orcamentos.aprovacao_registrada_por',
  'conselho_meses.decidido_por',
  'conselho_assinaturas.pessoa_id',
  'esclarecimentos.perguntado_por',
  'esclarecimentos.respondido_por',
]

/** Quem lê. "login sem cadastro", o visitante e o próprio banco (sem login) entram à parte. */
const LEITORES: Record<string, { perfis?: string[]; mandato?: string; associado?: string; arquivada?: boolean }> = {
  secretaria: { perfis: ['secretaria'] },
  tesouraria: { perfis: ['tesouraria'] },
  presidencia: { perfis: ['presidencia'] },
  conselho_fiscal: { perfis: ['conselho_fiscal'] },
  admin_tecnico: { perfis: ['admin_tecnico'] },
  ministro: { perfis: ['ministro'], associado: 'ativo' },
  presidente_igreja: { perfis: ['presidente_igreja', 'ministro'], associado: 'ativo' },
  'conselheiro só pelo mandato': { mandato: 'conselheiro_fiscal', associado: 'ativo' },
  'tesouraria desligada': { perfis: ['tesouraria'], associado: 'desligado' },
  'tesouraria com o cadastro arquivado': { perfis: ['tesouraria'], arquivada: true },
  'só o login': {},
}
const VEEM_OS_NOMES = ['secretaria', 'tesouraria', 'presidencia', 'conselho_fiscal', 'conselheiro só pelo mandato']

/** Quem é (ou não é) membro do Conselho Fiscal. `d`: dias a partir de hoje. */
type Conselheiro = {
  perfil?: 'ativo' | 'retirado'
  mandatos?: { cargo?: string; d: [number, number]; encerrado?: number; arquivado?: boolean }[]
  associado?: string
  associadoArquivado?: boolean
  pessoaArquivada?: boolean
  nome?: string
  membro: boolean
}
const HOMONIMO = 'Conselheiro Fictício Homônimo'
const CONSELHO: Record<string, Conselheiro> = {
  'pelo perfil': { perfil: 'ativo', membro: true },
  'com o perfil retirado': { perfil: 'retirado', membro: false },
  'pelo perfil, desligado': { perfil: 'ativo', associado: 'desligado', membro: false },
  'pelo perfil, falecido': { perfil: 'ativo', associado: 'falecido', membro: false },
  'pelo perfil, com o associado arquivado': { perfil: 'ativo', associado: 'desligado', associadoArquivado: true, membro: true },
  'pelo perfil, com a pessoa arquivada': { perfil: 'ativo', pessoaArquivada: true, membro: false },
  'pelo mandato': { mandatos: [{ d: [-30, 300] }], associado: 'ativo', membro: true },
  'pelo perfil e pelo mandato': { perfil: 'ativo', mandatos: [{ d: [-30, 300] }], associado: 'ativo', membro: true },
  'com o perfil retirado e o mandato': { perfil: 'retirado', mandatos: [{ d: [-30, 300] }], associado: 'ativo', membro: true },
  'o mandato começa hoje': { mandatos: [{ d: [0, 300] }], associado: 'ativo', membro: true },
  'o mandato começa amanhã': { mandatos: [{ d: [1, 300] }], associado: 'ativo', membro: false },
  'o mandato acaba hoje': { mandatos: [{ d: [-300, 0] }], associado: 'ativo', membro: true },
  'o mandato acabou ontem': { mandatos: [{ d: [-300, -1] }], associado: 'ativo', membro: false },
  'o mandato encerrado hoje': { mandatos: [{ d: [-30, 300], encerrado: 0 }], associado: 'ativo', membro: false },
  'o mandato encerrado amanhã': { mandatos: [{ d: [-30, 300], encerrado: 1 }], associado: 'ativo', membro: true },
  'o mandato arquivado': { mandatos: [{ d: [-30, 300], arquivado: true }], associado: 'ativo', membro: false },
  'o mandato de quem foi desligado': { mandatos: [{ d: [-30, 300] }], associado: 'desligado', membro: false },
  'o mandato com o associado arquivado': { mandatos: [{ d: [-30, 300] }], associado: 'ativo', associadoArquivado: true, membro: false },
  'o mandato sem ser associado': { mandatos: [{ d: [-30, 300] }], membro: false },
  'o mandato com a pessoa arquivada': { mandatos: [{ d: [-30, 300] }], associado: 'ativo', pessoaArquivada: true, membro: false },
  'o mandato de tesoureiro': { mandatos: [{ cargo: 'primeiro_tesoureiro', d: [-30, 300] }], associado: 'ativo', membro: false },
  'dois mandatos, um em vigor': { mandatos: [{ d: [-300, -31] }, { d: [-30, 300] }], associado: 'ativo', membro: true },
  'homônimo 1': { perfil: 'ativo', nome: HOMONIMO, membro: true },
  'homônimo 2': { mandatos: [{ d: [-30, 300] }], associado: 'ativo', nome: HOMONIMO, membro: true },
  'homônimo 3': { perfil: 'ativo', nome: HOMONIMO, membro: true },
}

const VISAO = 'select id, nome from public.vw_pessoas_financeiro order by id'
const CAIXA = 'select * from public.vw_lancamentos order by id'
const MEMBROS = 'select * from public.membros_conselho_fiscal()'
const NOMES = 'select id, nome from public.nomes_no_financeiro($1) order by id'
const LEITURAS = { 'os nomes do financeiro': VISAO, 'o caixa': CAIXA, 'os membros do Conselho Fiscal': MEMBROS }

describe('Os nomes do Financeiro e do Conselho Fiscal: o mesmo resultado de antes, só com as pessoas pedidas', () => {
  let db: PGlite
  const usuario: Record<string, string | null> = { visitante: null, 'login sem cadastro': '00000000-0000-4000-8000-00000000abcd' }
  /** A pessoa de cada coluna (`tabela.coluna`) e a do registro arquivado (`tabela.coluna, arquivado`). */
  const daColuna: Record<string, string> = {}
  const conselheiro: Record<string, string> = {}
  let todos: string[] // o id de todas as pessoas
  let foraDoFinanceiro: string[]
  const INEXISTENTES = ['00000000-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-0000000000f2']
  let antes: Record<string, unknown>
  let depois: Record<string, unknown>
  let feitioAntes: unknown[]
  let usoAntes: Record<string, number>

  const um = async <T = { id: string }>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]
  type Recusa = { codigo?: string; mensagem: string }
  const lerComo = async (quem: string, sql: string, params: unknown[] = []): Promise<unknown[] | Recusa> => {
    const ler = () => db.query(sql, params)
    try {
      return (await (quem === 'o banco' ? ler() : como(db, usuario[quem], ler))).rows
    } catch (erro) {
      const e = erro as { code?: string; message: string }
      return { codigo: e.code, mensagem: e.message }
    }
  }
  const quemLe = () => [...Object.keys(usuario), 'o banco']
  const lerTudo = async () => {
    const r: Record<string, unknown> = {}
    for (const [leitura, sql] of Object.entries(LEITURAS)) for (const quem of quemLe()) r[`${leitura} | ${quem}`] = await lerComo(quem, sql)
    return r
  }
  /** O que a troca tem de manter: o dono, quem executa, o search_path, as permissões, o comentário e as colunas. */
  const feitio = async () =>
    (
      await db.query(
        `select p.oid::regprocedure::text as nome, p.prosecdef, p.provolatile, p.proconfig, p.proacl::text as acesso, pg_get_userbyid(p.proowner) as dono,
                obj_description(p.oid, 'pg_proc') as comentario, pg_get_function_result(p.oid) as devolve
         from pg_proc p where p.pronamespace in ('public'::regnamespace, 'interno'::regnamespace) and p.proname = any ($1)
         union all
         select c.oid::regclass::text, null, null, c.reloptions, c.relacl::text, pg_get_userbyid(c.relowner), obj_description(c.oid, 'pg_class'),
                (select string_agg(a.attname || ' ' || format_type(a.atttypid, a.atttypmod), ', ' order by a.attnum) from pg_attribute a where a.attrelid = c.oid and a.attnum > 0)
         from pg_class c where c.oid in ('public.vw_lancamentos'::regclass, 'public.vw_pessoas_financeiro'::regclass) order by 1`,
        [FUNCOES],
      )
    ).rows
  /** Quantas linhas de uma tabela uma leitura percorreu, ou quantas vezes a tabela foi lida. */
  const LINHAS = 'seq_tup_read + coalesce(idx_tup_fetch, 0)'
  const VEZES = 'seq_scan + coalesce(idx_scan, 0)'
  /** Neste banco pequeno, ler a tabela inteira sai mais barato; na de verdade, não: a medida é a de quem usa os índices. */
  const POR_INDICE = 'discard plans; set local enable_seqscan = off'
  const uso = async (medida: string, tabela: string, sql: string, params: unknown[] = [], ajuste = '') => {
    const contar = async () => (await um<{ n: number }>(`select (${medida})::int as n from pg_stat_xact_user_tables where relid = $1::regclass`, [`public.${tabela}`])).n
    await db.exec(`begin; ${ajuste}`)
    try {
      const inicio = await contar()
      await como(db, usuario.tesouraria, () => db.query(sql, params))
      return (await contar()) - inicio
    } finally {
      await db.exec('rollback')
    }
  }
  const medirUso = async () => ({
    'vezes que o caixa lê os planos': await uso(VEZES, 'planos_contribuicao', CAIXA),
    'pessoas lidas pelo Conselho Fiscal': await uso(LINHAS, 'pessoas', MEMBROS, [], POR_INDICE),
  })

  before(async () => {
    db = await criarBanco({ antesDe: MIGRACAO })
    for (const [quem, { perfis }] of Object.entries(LEITORES)) {
      usuario[quem] = await criarUsuario(db, `leitor${Object.keys(usuario).length}@teste.local`, `Leitor Fictício ${quem}`)
      for (const perfil of perfis ?? []) await darPerfil(db, usuario[quem], perfil)
    }
    // o cenário entra direto nas tabelas, sem os gatilhos: aqui importa só o que as leituras devolvem
    await db.exec('set session_replication_role = replica')
    let registro = 0
    const associar = (pessoa: string, situacao: string, arquivado = false) =>
      db.query(
        `insert into public.associados (numero_registro, pessoa_id, forma_admissao, admitido_em, situacao, arquivado_em)
         values ($1, $2, 'cadastro_inicial', '2020-01-01', $3::public.situacao_associado, $4)`,
        [++registro, pessoa, situacao, arquivado ? '2026-01-01' : null],
      )
    const mandato = (pessoa: string, m: NonNullable<Conselheiro['mandatos']>[number]) =>
      db.query(
        `insert into public.mandatos (pessoa_id, cargo, inicio, fim, encerrado_em, motivo_encerramento, arquivado_em)
         values ($1, $2::public.cargo, current_date + $3::int, current_date + $4::int, current_date + $5::int, $6, $7)`,
        [pessoa, m.cargo ?? 'conselheiro_fiscal', ...m.d, m.encerrado ?? null, m.encerrado === undefined ? null : 'Fictício', m.arquivado ? '2026-01-01' : null],
      )
    for (const [quem, l] of Object.entries(LEITORES)) {
      const { id } = await um('select id from public.pessoas where usuario_id = $1', [usuario[quem]])
      if (l.associado) await associar(id, l.associado)
      if (l.mandato) await mandato(id, { cargo: l.mandato, d: [-30, 300] })
      if (l.arquivada) await db.query("update public.pessoas set arquivado_em = '2026-01-01' where id = $1", [id])
    }
    for (const [caso, c] of Object.entries(CONSELHO)) {
      const { id } = await um('insert into public.pessoas (nome, arquivado_em) values ($1, $2) returning id', [
        c.nome ?? `Conselheiro Fictício ${caso}`,
        c.pessoaArquivada ? '2026-01-01' : null,
      ])
      conselheiro[caso] = id
      if (c.associado) await associar(id, c.associado, c.associadoArquivado)
      if (c.perfil) await db.query("insert into public.perfis_acesso (pessoa_id, perfil, arquivado_em) values ($1, 'conselho_fiscal', $2)", [id, c.perfil === 'retirado' ? '2026-01-01' : null])
      for (const m of c.mandatos ?? []) await mandato(id, m)
    }

    // Uma pessoa por coluna, e outra pelo registro arquivado. As outras colunas obrigatórias apontam para quem já tem cobrança.
    const pessoaNova = async (nome: string) => (await um<{ id: string; usuario_id: string }>('insert into public.pessoas (nome, usuario_id) values ($1, gen_random_uuid()) returning id, usuario_id', [nome]))
    const conta = (await um('select id from public.contas_financeiras order by nome limit 1')).id
    const categoria = (await um("select id from public.categorias_financeiras where tipo = 'saida' order by nome limit 1")).id
    let ano = 2000
    let mes = 0
    const cobrar = async (dados: Record<string, unknown>) =>
      inserir('cobrancas', { exercicio: 2026, tipo: 'mensal', competencia: '2026-04-01', vencimento: '2026-04-10', categoria: 'nao_presidente', valor: 20, situacao: 'aberta', ...dados })
    async function inserir(tabela: string, dados: Record<string, unknown>): Promise<string> {
      const colunas = Object.keys(dados)
      return (await um(`insert into public.${tabela} (${colunas.join(', ')}) values (${colunas.map((_, i) => `$${i + 1}`).join(', ')}) returning id`, Object.values(dados))).id
    }
    const comum = (await pessoaNova('Pessoa Fictícia comum')).id
    daColuna['cobrancas.pessoa_id, a comum'] = comum
    const cobrancaComum = await cobrar({ pessoa_id: comum })
    for (const arquivado_em of [null, '2026-01-01']) {
      for (const coluna of COLUNAS) {
        const [tabela, campo] = coluna.split('.')
        const p = await pessoaNova(`Pessoa Fictícia ${coluna}${arquivado_em ? ', arquivado' : ''}`)
        daColuna[`${coluna}${arquivado_em ? ', arquivado' : ''}`] = p.id
        const competencia = `${2001 + Math.floor(mes / 12)}-${String((mes++ % 12) + 1).padStart(2, '0')}-01`
        const linha: Record<string, Record<string, unknown>> = {
          cobrancas: { pessoa_id: comum, exercicio: 2026, tipo: 'mensal', competencia, vencimento: competencia, categoria: 'nao_presidente', valor: 20, situacao: 'aberta' },
          informes_pagamento: { cobranca_id: cobrancaComum, pessoa_id: comum, data_pagamento: competencia, valor: 20, forma: 'PIX', situacao: 'recusado' },
          planos_contribuicao: { pessoa_id: comum, exercicio: 2026, tipo: 'mensal' },
          lancamentos: { conta_id: conta, tipo: 'saida', categoria_id: categoria, data: competencia, valor: 10, descricao: `Despesa de ${coluna}`, situacao: 'efetivado' },
          balancos: { exercicio: ++ano, resumo: '{}' },
          balanco_eventos: { balanco_id: INEXISTENTES[0], acao: 'fechado' },
          orcamentos: { exercicio: ano },
          conselho_meses: { competencia, decisao: 'aprovado', entradas: 0, saidas: 0, lancamentos: 0, saldo_inicio: 0, saldo_fim: 0 },
          conselho_assinaturas: { balanco_id: INEXISTENTES[0] },
          esclarecimentos: { competencia, pergunta: 'Pergunta fictícia', perguntado_por: comum, ...(campo === 'respondido_por' ? { resposta: 'Resposta', respondido_em: competencia } : {}) },
        }
        await inserir(tabela, { ...linha[tabela], [campo]: coluna === 'lancamentos.criado_por' ? p.usuario_id : p.id, arquivado_em })
      }
    }
    // quem não aparece no financeiro: com cadastro completo, com login, arquivado, e sem login (usuario_id vazio, como o
    // criado_por do lançamento da rotina)
    foraDoFinanceiro = []
    for (const nome of ['associado', 'com login', 'arquivado', 'sem login']) {
      const { id } = await um('insert into public.pessoas (nome, usuario_id, arquivado_em) values ($1, $2, $3) returning id', [
        `Fora do Financeiro ${nome}`,
        nome === 'com login' ? '00000000-0000-4000-8000-00000000eeee' : null,
        nome === 'arquivado' ? '2026-01-01' : null,
      ])
      foraDoFinanceiro.push(id)
      if (nome === 'associado') await associar(id, 'ativo')
    }

    // E uma base misturada, para as combinações que ninguém listou: 400 pessoas (a cada 5, uma arquivada; 1 em 3 sem login), com
    // cobranças, pagamentos informados, planos, lançamentos e perguntas de gente sorteada; uma pessoa só confere quase todas
    // as cobranças, como na tesouraria de verdade. O "sorteio" é sempre o mesmo.
    await db.exec(`
      create function pg_temp.sorteio(p text, n int) returns int language sql immutable as $$ select abs(hashtext(p)) % n $$;
      insert into public.pessoas (id, nome, usuario_id, arquivado_em)
      select md5('p' || i)::uuid, 'Pessoa Sorteada ' || i, case when i % 3 > 0 then md5('u' || i)::uuid end, case when i % 5 = 0 then now() end from generate_series(1, 400) i;
      insert into public.cobrancas (id, pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor, situacao, pago_em, valor_pago, confirmado_por, arquivado_em)
      select md5('c' || i || k)::uuid, md5('p' || i)::uuid, 2025, 'mensal', make_date(2025, k, 1), make_date(2025, k, 10), 'nao_presidente', 20, 'paga', '2025-06-01', 20,
             md5('p' || case when k = 2 then 1 + pg_temp.sorteio('cp' || i, 200) else 1 end)::uuid, case when pg_temp.sorteio('ca' || i || k, 6) = 0 then now() end
      from generate_series(1, 400) i, generate_series(1, 6) k where pg_temp.sorteio('c' || i, 2) = 0;
      -- e muitas de uma pessoa só, para as tabelas terem o tamanho em que o Postgres escolhe os índices
      insert into public.cobrancas (pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor, situacao, confirmado_por)
      select '${comum}', 2024, 'mensal', '2024-04-01', '2024-04-10', 'nao_presidente', 20, 'cancelada', md5('p1')::uuid from generate_series(1, 10000);
      insert into public.informes_pagamento (cobranca_id, pessoa_id, data_pagamento, valor, forma, situacao, analisado_por)
      select id, pessoa_id, vencimento, 20, 'PIX', 'confirmado', md5('p' || (1 + pg_temp.sorteio('ia' || id, 200)))::uuid
      from public.cobrancas where exercicio = 2025 and pg_temp.sorteio('i' || id, 9) = 0;
      insert into public.planos_contribuicao (pessoa_id, exercicio, tipo) select md5('p' || i)::uuid, 2025, 'anual' from generate_series(1, 400) i where pg_temp.sorteio('pl' || i, 12) = 0;
      insert into public.lancamentos (id, conta_id, tipo, categoria_id, data, valor, descricao, situacao, autorizado_por, criado_por, arquivado_em)
      select md5('l' || i)::uuid, '${conta}', 'saida', '${categoria}', date '2025-01-01' + i, 10, case when i <= 3 then 'Despesa avulsa' else 'Despesa ' || i end,
             (array['efetivado', 'cancelado', 'aguardando_autorizacao'])[1 + i % 3]::public.situacao_lancamento,
             case when i % 4 > 0 then md5('p' || (1 + pg_temp.sorteio('la' || i, 200)))::uuid end,
             case when i % 7 > 0 then md5('u' || (1 + pg_temp.sorteio('lc' || i, 200)))::uuid end, case when i % 11 = 0 then now() end
      from generate_series(1, 300) i;
      insert into public.esclarecimentos (competencia, pergunta, perguntado_por) select '2025-01-01', 'Pergunta fictícia', md5('p' || (1 + pg_temp.sorteio('e' || i, 200)))::uuid from generate_series(1, 20) i;
    `)
    await db.exec('set session_replication_role = origin; analyze')
    todos = (await db.query<{ id: string }>('select id from public.pessoas order by id')).rows.map((p) => p.id)

    antes = await lerTudo()
    feitioAntes = await feitio()
    usoAntes = await medirUso()
    await aplicarMigracao(db, MIGRACAO)
    depois = await lerTudo()
  })

  const linhas = (r: Record<string, unknown>, leitura: string, quem: string) => r[`${leitura} | ${quem}`] as Record<string, string>[]

  it('a base da comparação: cada coluna traz a sua pessoa, e os dois lados existem em quantidade', () => {
    assert.equal(Object.keys(daColuna).length, 2 * COLUNAS.length + 1)
    for (const quem of [...VEEM_OS_NOMES, 'o banco']) {
      const ids = new Set(linhas(antes, 'os nomes do financeiro', quem).map((p) => p.id))
      for (const [coluna, id] of Object.entries(daColuna)) assert.ok(ids.has(id), `${quem}: ${coluna}`)
      for (const id of foraDoFinanceiro) assert.ok(!ids.has(id), quem)
      assert.ok(ids.size > 200 && todos.length - ids.size > 100, `${quem}: ${ids.size} de ${todos.length}`)
    }
  })

  it('a base da comparação: quem não tem perfil não vê nome nenhum, e o visitante é recusado', () => {
    for (const quem of Object.keys(usuario).filter((q) => q !== 'visitante' && !VEEM_OS_NOMES.includes(q))) {
      assert.deepEqual(antes[`os nomes do financeiro | ${quem}`], [], quem)
    }
    assert.equal((antes['os nomes do financeiro | visitante'] as Recusa).codigo, '42501')
    assert.deepEqual(
      quemLe().filter((quem) => Array.isArray(antes[`o caixa | ${quem}`]) && linhas(antes, 'o caixa', quem).length > 0),
      ['tesouraria', 'presidencia', 'conselho_fiscal', 'conselheiro só pelo mandato', 'o banco'],
    )
  })

  it('a base da comparação: os membros do Conselho Fiscal são os que a regra diz', () => {
    const ids = linhas(antes, 'os membros do Conselho Fiscal', 'tesouraria').map((m) => m.pessoa_id)
    for (const [caso, c] of Object.entries(CONSELHO)) assert.equal(ids.filter((id) => id === conselheiro[caso]).length, c.membro ? 1 : 0, caso)
  })

  for (const leitura of Object.keys(LEITURAS)) {
    it(`${leitura}: linha por linha, na mesma ordem, o mesmo de antes para cada perfil`, () => {
      for (const quem of quemLe()) assert.deepEqual(depois[`${leitura} | ${quem}`], antes[`${leitura} | ${quem}`], quem)
    })
  }

  it('a função por ids, com todos os ids do cadastro: exatamente os nomes da visão, para cada perfil', async () => {
    const pedidos = [...todos, ...INEXISTENTES, null, ...todos.slice(0, 50)]
    for (const quem of quemLe()) {
      const r = await lerComo(quem, NOMES, [pedidos])
      if (quem === 'visitante') assert.equal((r as Recusa).codigo, '42501')
      else assert.deepEqual(r, antes[`os nomes do financeiro | ${quem}`], quem)
    }
  })

  it('pedindo um id de cada vez, a resposta de cada um também é a da visão', async () => {
    const umPorUm = 'select n.id, n.nome from unnest($1::uuid[]) with ordinality as x (id, ordem), lateral public.nomes_no_financeiro(array[x.id]) n order by n.id'
    for (const quem of ['tesouraria', 'conselho_fiscal', 'ministro']) assert.deepEqual(await lerComo(quem, umPorUm, [todos]), antes[`os nomes do financeiro | ${quem}`], quem)
  })

  it('o id de quem não aparece no financeiro e o que não existe têm a mesma resposta: nada', async () => {
    for (const quem of Object.keys(usuario).filter((q) => q !== 'visitante')) {
      const doNinguem = await lerComo(quem, NOMES, [INEXISTENTES.slice(0, 1)])
      assert.deepEqual(doNinguem, [], quem)
      for (const id of foraDoFinanceiro) assert.deepEqual(await lerComo(quem, NOMES, [[id]]), doNinguem, quem)
    }
    // junto de quem aparece, só vem quem aparece
    const daCobranca = daColuna['cobrancas.pessoa_id']
    assert.deepEqual(await lerComo('tesouraria', NOMES, [[...foraDoFinanceiro, daCobranca, ...INEXISTENTES]]), [{ id: daCobranca, nome: 'Pessoa Fictícia cobrancas.pessoa_id' }])
  })

  it('sem ids, nenhum nome (e não todos)', async () => {
    for (const ids of [[], null, [null]]) assert.deepEqual(await lerComo('presidencia', NOMES, [ids]), [])
  })

  it('a função por ids devolve só o id e o nome', async () => {
    const r = await como(db, usuario.tesouraria, () => db.query('select * from public.nomes_no_financeiro($1)', [todos]))
    assert.deepEqual(r.fields.map((f) => f.name), ['id', 'nome'])
  })

  it('nenhuma coluna de fora: a regra da visão lê exatamente as colunas desta prova', async () => {
    const { corpo } = await um<{ corpo: string }>("select prosrc as corpo from pg_proc where oid = 'interno.pessoas_no_financeiro()'::regprocedure")
    const lidas = [...corpo.matchAll(/select (\w+) from public\.(\w+)/g)].map((m) => `${m[2]}.${m[1]}`)
    if (/lancamentos l join public\.pessoas p on p\.usuario_id = l\.criado_por/.test(corpo)) lidas.push('lancamentos.criado_por')
    assert.equal(corpo.split('union').length, COLUNAS.length)
    assert.deepEqual(lidas.sort(), [...COLUNAS].sort())
  })

  it('o que já existia guarda o dono, as permissões, o comentário e as colunas', async () => {
    assert.equal(feitioAntes.length, FUNCOES.length + 3) // a do Conselho Fiscal está em public e em interno, e as duas visões
    assert.deepEqual(await feitio(), feitioAntes)
  })

  it('os nomes do caixa, pedidos direto à função: só para quem os via, e só quem lançou ou autorizou', async () => {
    const doCaixa = new Set(linhas(antes, 'o caixa', 'o banco').flatMap((l) => [l.lancado_por_id, l.autorizado_por_id]).filter(Boolean))
    for (const quem of quemLe().filter((q) => q !== 'visitante')) {
      const r = (await lerComo(quem, 'select id from interno.pessoas_do_caixa()')) as { id: string }[]
      if (VEEM_OS_NOMES.includes(quem) || quem === 'o banco') assert.ok([...doCaixa].every((id) => r.some((p) => p.id === id)), quem)
      else assert.deepEqual(r, [], quem)
    }
  })

  it('as funções novas: só quem tem login executa, com o search_path vazio, e só leem', async () => {
    const r = await db.query(`
      select p.oid::regprocedure::text as nome, p.prosecdef as como_dono, p.provolatile as v, 'search_path=""' = any (p.proconfig) as caminho,
             has_function_privilege('anon', p.oid, 'execute') as visitante, has_function_privilege('authenticated', p.oid, 'execute') as login
      from pg_proc p where p.proname in ('nomes_no_financeiro', 'pessoas_do_caixa') order by 1`)
    const nova = { v: 's', caminho: true, visitante: false, login: true }
    assert.deepEqual(r.rows, [
      { nome: 'interno.nomes_no_financeiro(uuid[])', como_dono: true, ...nova },
      { nome: 'interno.pessoas_do_caixa()', como_dono: true, ...nova },
      { nome: 'nomes_no_financeiro(uuid[])', como_dono: false, ...nova },
    ])
    // com uma pessoa conferindo quase tudo, sem isto o Postgres percorre a tabela inteira para cada id que não está nela
    const { ajustes } = await um<{ ajustes: string[] }>("select proconfig as ajustes from pg_proc where oid = 'interno.nomes_no_financeiro(uuid[])'::regprocedure")
    assert.ok(ajustes.includes('enable_seqscan=off'))
  })

  it('cada pergunta da função por ids tem o seu índice: nenhuma tabela é lida inteira', async () => {
    const { corpo } = await um<{ corpo: string }>("select prosrc as corpo from pg_proc where oid = 'interno.nomes_no_financeiro(uuid[])'::regprocedure")
    await db.exec('begin; set local enable_seqscan = off')
    try {
      const plano = (await db.query<{ 'QUERY PLAN': string }>(`explain ${corpo.replace('p_ids', `'{${INEXISTENTES.join()}}'::uuid[]`)}`)).rows.map((l) => l['QUERY PLAN'])
      assert.ok(plano.some((l) => l.includes('planos_contribuicao_pessoa')), plano.join('\n'))
      assert.deepEqual(plano.filter((l) => l.includes('Seq Scan')), [])
    } finally {
      await db.exec('rollback')
    }
  })

  it('só as pessoas pedidas: a conta não passa mais pela lista de todos', async () => {
    const agora = await medirUso()
    // antes: o caixa lia tudo o que dá nome no financeiro (até os planos), e o Conselho Fiscal, o cadastro inteiro
    assert.equal(usoAntes['vezes que o caixa lê os planos'], 2)
    assert.equal(agora['vezes que o caixa lê os planos'], 0)
    assert.ok(usoAntes['pessoas lidas pelo Conselho Fiscal'] >= todos.length, JSON.stringify(usoAntes))
    assert.ok(agora['pessoas lidas pelo Conselho Fiscal'] < 60, JSON.stringify(agora))
    // três nomes, um deles de quem não aparece: as cobranças não são percorridas, mesmo com uma pessoa só conferindo quase todas
    const pedidos = [daColuna['cobrancas.pessoa_id'], daColuna['esclarecimentos.respondido_por'], foraDoFinanceiro[0]]
    for (const tabela of ['cobrancas', 'pessoas']) {
      const lidas = await uso(LINHAS, tabela, NOMES, [pedidos])
      assert.ok(lidas <= 10, `${tabela}: ${lidas} linhas`)
    }
  })
})
