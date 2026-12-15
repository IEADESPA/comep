// Quem lê a diretoria, as assembleias e as reuniões (migração 20261215120000; issue #157). Rodar: npm test
//   - A diretoria (com o histórico), os encontros convocados e a pauta são de quem é do COMEP; o site continua com o que
//     sempre mostrou (a diretoria em exercício e as convocações das assembleias), para qualquer pessoa.
//   - O motivo do encerramento de um mandato fica com a secretaria, a presidência e a própria pessoa.
//   - As funções do banco só rodam com quem recebeu a permissão: nenhuma fica aberta a todos.

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { aplicarMigracao, como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

const MIGRACAO = '20261215120000'
const SEM_PERMISSAO = '42501'
const MOTIVO = 'Renúncia a pedido (texto de teste)'

/** Os perfis do sistema, um login para cada; `exTesoureiro` é ministro e tem o mandato encerrado. */
const DO_COMEP = ['ministro', 'exTesoureiro', 'presidente_igreja', 'secretaria', 'tesouraria', 'presidencia', 'conselho_fiscal', 'admin_tecnico'] as const
/** Quem só criou a conta (o candidato) e quem saiu do COMEP: usam o site. */
const DE_FORA = ['candidato', 'saiu'] as const
type Quem = (typeof DO_COMEP)[number] | (typeof DE_FORA)[number]

/** O que as telas leem (src/dados/diretoria.ts, encontros.ts, prestacao.ts e votacoes.ts). */
const MANDATOS = `select nome, cargo, orgao, inicio, fim, encerrado_em, encontro_titulo, vigente from public.vw_mandatos order by inicio, cargo`
const ENCONTROS = `select tipo, titulo, inicio, local, edital, fundamento, situacao, convocado_em, motivo_cancelamento, instalada_em
  from public.encontros where arquivado_em is null order by titulo`
const PAUTA = `select e.titulo as encontro, p.ordem, p.titulo, p.descricao, p.deliberativo, p.maioria, p.desligamento_pessoa_id, p.jubilacao_pessoa_id, p.origem
  from public.encontro_pauta p join public.encontros e on e.id = p.encontro_id where p.arquivado_em is null order by e.titulo, p.ordem`
const SITE = `select public.diretoria_publica() as diretoria, public.convocacoes_publicas() as convocacoes`

async function semear(db: PGlite) {
  const u = {} as Record<Quem, string>
  for (const quem of [...DO_COMEP, ...DE_FORA]) u[quem] = await criarUsuario(db, `${quem}@teste.local`, `Fulano ${quem} de Teste`)
  const pessoa = async (quem: Quem) => (await db.query<{ id: string }>('select id from public.pessoas where usuario_id = $1', [u[quem]])).rows[0].id
  for (const quem of DO_COMEP) if (quem !== 'ministro' && quem !== 'exTesoureiro') await darPerfil(db, u[quem], quem)
  // o associado ganha o perfil de ministro sozinho, e perde quando sai
  for (const quem of ['ministro', 'exTesoureiro', 'saiu'] as const) {
    await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [await pessoa(quem)])
  }

  const encontro = async (tipo: string, titulo: string, situacao: string, dias: number, convocado: boolean) => {
    const r = await db.query<{ id: string }>(
      `insert into public.encontros (tipo, titulo, inicio, local, edital, situacao, convocado_em, instalada_em, motivo_cancelamento)
       values ($1, $2, now() + make_interval(days => $3), 'Sede', 'Edital de teste', $4::public.situacao_encontro,
               case when $5 then now() end, case when $4 = 'realizado' then now() end, case when $4 = 'cancelado' then 'Sem quórum (teste)' end)
       returning id`,
      [tipo, titulo, dias, situacao, convocado],
    )
    await db.query(
      `insert into public.encontro_pauta (encontro_id, ordem, titulo, descricao, deliberativo, maioria)
       values ($1, 1, 'Informes', 'Assunto de teste', false, null), ($1, 2, 'Contas do exercício', null, true, 'simples')`,
      [r.rows[0].id],
    )
    return r.rows[0].id
  }
  const eleicao = await encontro('ago', 'Eleição', 'realizado', -400, true)
  await encontro('ago', 'Assembleia convocada', 'convocado', 40, true)
  await encontro('age', 'Assembleia cancelada', 'cancelado', 50, true)
  await encontro('reuniao_mensal', 'Reunião mensal convocada', 'convocado', 10, true)
  await encontro('reuniao_mensal', 'Reunião em preparo', 'agendado', 45, false)

  const mandato = async (quem: Quem, cargo: string, inicio: number, encerrado: boolean) =>
    db.query(
      `insert into public.mandatos (pessoa_id, cargo, inicio, fim, encontro_id, documento, encerrado_em, motivo_encerramento)
       values ($1, $2::public.cargo, current_date + $3::int, current_date + 1000, $4, 'Ata de teste',
               case when $5 then current_date end, case when $5 then $6 end)`,
      [await pessoa(quem), cargo, inicio, eleicao, encerrado, MOTIVO],
    )
  await mandato('exTesoureiro', 'segundo_tesoureiro', -300, true) // acaba hoje: hoje já não vale
  await mandato('ministro', 'segundo_secretario', 30, false) // a posse ainda não chegou
  await mandato('saiu', 'vice_presidente', -300, false)
  await db.query("update public.associados set situacao = 'desligado' where pessoa_id = $1", [await pessoa('saiu')]) // o mandato acaba junto
  // em exercício: um associado que não entra no sistema
  const titular = await db.query<{ id: string }>("insert into public.pessoas (nome) values ('Beltrano Titular de Teste') returning id")
  await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [titular.rows[0].id])
  await db.query(
    "insert into public.mandatos (pessoa_id, cargo, inicio, fim, encontro_id) values ($1, 'primeiro_tesoureiro', current_date - 300, current_date + 1000, $2)",
    [titular.rows[0].id, eleicao],
  )
  // o registro arquivado não aparece para ninguém
  await db.query("insert into public.mandatos (pessoa_id, cargo, inicio, fim, arquivado_em) values ($1, 'presidente', current_date - 5, current_date + 900, now())", [titular.rows[0].id])
  return u
}

describe('Quem lê a diretoria, as assembleias e as reuniões (issue #157)', () => {
  let db: PGlite
  let u: Record<Quem, string>
  const linhas = async <T = Record<string, unknown>>(quem: string | null, sql: string, params: unknown[] = []) =>
    como(db, quem, async () => (await db.query<T>(sql, params)).rows)

  before(async () => {
    db = await criarBanco()
    u = await semear(db)
  })

  it('os perfis da semente são os esperados (quem é de fora não tem nenhum)', async () => {
    for (const quem of DO_COMEP) {
      const [r] = await linhas<{ p: string[] }>(u[quem], 'select public.meus_perfis() as p')
      assert.deepEqual(r.p, [quem === 'exTesoureiro' ? 'ministro' : quem], quem)
    }
    for (const quem of DE_FORA) assert.deepEqual(await linhas(u[quem], 'select public.meus_perfis() as p'), [{ p: [] }], quem)
  })

  describe('a diretoria', () => {
    it('quem é do COMEP vê quem está em exercício, os próximos e o histórico, com o nome e a assembleia que elegeu', async () => {
      for (const quem of DO_COMEP) {
        const r = await linhas<{ nome: string; cargo: string; vigente: boolean; encontro_titulo: string; encerrado: boolean }>(
          u[quem],
          'select nome, cargo, vigente, encontro_titulo, encerrado_em is not null as encerrado from public.vw_mandatos order by cargo',
        )
        const comum = { encontro_titulo: 'Eleição' }
        assert.deepEqual(
          r,
          [
            { nome: 'Fulano saiu de Teste', cargo: 'vice_presidente', vigente: false, ...comum, encerrado: true },
            { nome: 'Fulano ministro de Teste', cargo: 'segundo_secretario', vigente: false, ...comum, encerrado: false },
            { nome: 'Beltrano Titular de Teste', cargo: 'primeiro_tesoureiro', vigente: true, ...comum, encerrado: false },
            { nome: 'Fulano exTesoureiro de Teste', cargo: 'segundo_tesoureiro', vigente: false, ...comum, encerrado: true },
          ],
          quem,
        )
        assert.equal((await linhas(u[quem], 'select id from public.mandatos')).length, r.length, `${quem}: a tabela dá as mesmas linhas`)
      }
    })

    it('a conta sem perfil fica com o que o site mostra: a diretoria em exercício', async () => {
      for (const quem of DE_FORA) {
        assert.deepEqual(await linhas(u[quem], 'select cargo from public.vw_mandatos'), [], `${quem}, a lista`)
        assert.deepEqual(await linhas(u[quem], 'select id from public.mandatos'), [], `${quem}, a tabela`)
      }
      for (const quem of [null, u.candidato, u.saiu]) {
        const [{ d }] = await linhas<{ d: { cargo: string; nome: string }[] }>(quem, 'select public.diretoria_publica() as d')
        assert.deepEqual(d.map((m) => [m.cargo, m.nome]), [['primeiro_tesoureiro', 'Beltrano Titular de Teste']])
      }
      for (const alvo of ['vw_mandatos', 'mandatos']) await assert.rejects(linhas(null, `select id from public.${alvo}`), erroComCodigo(SEM_PERMISSAO))
    })

    it('o motivo do encerramento: a secretaria e a presidência veem todos; a própria pessoa, o dela; os outros, nenhum', async () => {
      const motivos = async (quem: Quem) =>
        Object.fromEntries(
          (await linhas<{ cargo: string; m: string | null }>(u[quem], 'select cargo, motivo_encerramento as m from public.vw_mandatos where encerrado_em is not null')).map((r) => [r.cargo, r.m]),
        )
      for (const quem of ['secretaria', 'presidencia'] as const) {
        assert.deepEqual(await motivos(quem), { segundo_tesoureiro: MOTIVO, vice_presidente: 'Desligado do COMEP (Art. 8º)' }, quem)
      }
      assert.deepEqual(await motivos('exTesoureiro'), { segundo_tesoureiro: MOTIVO, vice_presidente: null })
      for (const quem of ['ministro', 'presidente_igreja', 'tesouraria', 'conselho_fiscal', 'admin_tecnico'] as const) {
        assert.deepEqual(await motivos(quem), { segundo_tesoureiro: null, vice_presidente: null }, quem)
      }
    })

    it('em exercício é quem está no período do mandato e continua no COMEP, com a mesma conta das funções do banco', async () => {
      await db.exec('begin')
      try {
        // o mandato de quem saiu, se um dia ficar aberto: não conta
        await db.exec('alter table public.mandatos disable trigger user')
        const aberto = 'update public.mandatos set encerrado_em = null, motivo_encerramento = null where encerrado_em is not null returning cargo'
        const reabertos = (await db.query<{ cargo: string }>(aberto)).rows.map((r) => r.cargo).sort()
        assert.deepEqual(reabertos, ['segundo_tesoureiro', 'vice_presidente'])
        const r = await db.query<{ cargo: string }>('select cargo from public.vw_mandatos where vigente order by cargo')
        assert.deepEqual(r.rows.map((l) => l.cargo), ['primeiro_tesoureiro', 'segundo_tesoureiro'])
      } finally {
        await db.exec('rollback')
      }
      // a visão faz a conta do último dia com as duas datas: a mesma de interno.fim_efetivo
      const r = await db.query(
        `select v.cargo from public.vw_mandatos v join public.mandatos m using (id)
         where v.vigente <> (current_date between m.inicio and interno.fim_efetivo(m) and not interno.saiu_do_comep(m.pessoa_id))`,
      )
      assert.deepEqual(r.rows, [])
    })

    it('na tabela, o motivo, o documento e quem registrou não saem na leitura direta, nem para a presidência', async () => {
      for (const quem of ['ministro', 'presidencia'] as const) {
        for (const coluna of ['motivo_encerramento', 'documento', 'criado_por', '*']) {
          await assert.rejects(linhas(u[quem], `select ${coluna} from public.mandatos`), erroComCodigo(SEM_PERMISSAO), `${quem}: ${coluna}`)
        }
      }
      // a coluna nova nasce fechada: as que se leem são estas
      const r = await db.query<{ c: string }>(
        `select a.attname as c from pg_attribute a where a.attrelid = 'public.mandatos'::regclass and a.attnum > 0 and not a.attisdropped
           and has_column_privilege('authenticated', a.attrelid, a.attnum, 'select') order by a.attname`,
      )
      assert.deepEqual(r.rows.map((l) => l.c), ['arquivado_em', 'cargo', 'encerrado_em', 'encontro_id', 'fim', 'id', 'inicio', 'pessoa_id'])
    })
  })

  describe('as assembleias e as reuniões', () => {
    const CONVOCADOS = ['Assembleia cancelada', 'Assembleia convocada', 'Eleição', 'Reunião mensal convocada']

    it('quem é do COMEP vê os encontros convocados, com a pauta; o rascunho, só a secretaria e a presidência', async () => {
      for (const quem of DO_COMEP) {
        const esperados = quem === 'secretaria' || quem === 'presidencia' ? [...CONVOCADOS, 'Reunião em preparo'].sort() : CONVOCADOS
        assert.deepEqual((await linhas<{ titulo: string }>(u[quem], ENCONTROS)).map((e) => e.titulo).sort(), esperados, `${quem}, os encontros`)
        const pauta = await linhas<{ encontro: string; titulo: string }>(u[quem], PAUTA)
        assert.deepEqual([...new Set(pauta.map((p) => p.encontro))].sort(), esperados, `${quem}, a pauta`)
        assert.equal(pauta.length, esperados.length * 2, quem)
      }
    })

    it('a conta sem perfil fica com o que o site mostra: as convocações das assembleias, com a pauta', async () => {
      for (const quem of DE_FORA) {
        assert.deepEqual(await linhas(u[quem], 'select titulo from public.encontros'), [], `${quem}, os encontros`)
        assert.deepEqual(await linhas(u[quem], 'select titulo from public.encontro_pauta'), [], `${quem}, a pauta`)
      }
      for (const quem of [null, u.candidato, u.saiu]) {
        const [{ c }] = await linhas<{ c: { titulo: string; pauta: unknown[] }[] }>(quem, 'select public.convocacoes_publicas() as c')
        assert.deepEqual(
          c.map((e) => [e.titulo, e.pauta.length]).sort(),
          [['Assembleia cancelada', 2], ['Assembleia convocada', 2], ['Eleição', 2]], // as dos últimos 2 anos; a reunião mensal não vai ao site
        )
      }
      for (const alvo of ['encontros', 'encontro_pauta']) await assert.rejects(linhas(null, `select id from public.${alvo}`), erroComCodigo(SEM_PERMISSAO))
    })
  })

  describe('as funções do banco', () => {
    it('nenhuma função do sistema fica aberta a todos: cada uma diz quem a executa', async () => {
      const r = await db.query<{ f: string }>(
        `select p.oid::regprocedure::text as f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname in ('public', 'interno')
           and exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0)
         order by 1`,
      )
      assert.deepEqual(r.rows.map((l) => l.f), [])
      await assert.rejects(linhas(null, "select interno.cpf_valido('529.982.247-25')"), erroComCodigo(SEM_PERMISSAO))
    })

    it('cada função roda só com quem precisa dela: o visitante, com nenhuma', async () => {
      const r = await db.query<{ f: string; quem: string[] }>(
        `select f, array(select p from unnest(array['anon', 'authenticated', 'service_role']) p where has_function_privilege(p, f, 'execute') order by p) as quem
         from unnest(array['interno.cpf_valido(text)', 'interno.fim_efetivo(public.mandatos)', 'interno.motivos_do_encerramento()', 'interno.proteger_versao_modelo()']) f`,
      )
      assert.deepEqual(Object.fromEntries(r.rows.map((l) => [l.f, l.quem])), {
        'interno.cpf_valido(text)': ['authenticated', 'service_role'], // a restrição da coluna roda com quem grava
        'interno.fim_efetivo(public.mandatos)': [], // só por dentro das funções do banco
        'interno.motivos_do_encerramento()': ['authenticated'], // a lista da diretoria
        'interno.proteger_versao_modelo()': [], // gatilho
      })
    })

    it('toda função que roda como dona (security definer) tem o caminho de busca vazio', async () => {
      const r = await db.query<{ f: string }>(
        `select p.oid::regprocedure::text as f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname in ('public', 'interno') and p.prosecdef and not ('search_path=""' = any (coalesce(p.proconfig, '{}')))
         order by 1`,
      )
      assert.deepEqual(r.rows.map((l) => l.f), [])
    })

    it('a conferência do CPF continua rodando em quem grava o cadastro: a pessoa e a chave do servidor', async () => {
      const trocar = 'update public.pessoas set telefone = $2 where usuario_id = $1 returning telefone'
      for (const quem of ['candidato', 'ministro'] as const) {
        assert.deepEqual(await linhas(u[quem], trocar, [u[quem], '(94) 9 9999-0001']), [{ telefone: '(94) 9 9999-0001' }], quem)
      }
      // e o CPF errado continua recusado
      await assert.rejects(db.query("update public.pessoas set cpf = '111.111.111-11' where usuario_id = $1", [u.ministro]), erroComCodigo('23514'))
    })
  })
})

describe('A virada: com os dados que já existem, quem é do COMEP lê exatamente o mesmo de antes', () => {
  it('a lista da diretoria (fora o motivo), os encontros e a pauta de cada perfil, e o site de todos, não mudam', async () => {
    const db = await criarBanco({ antesDe: MIGRACAO })
    const u = await semear(db)
    const ler = async (quem: string | null, sql: string) => como(db, quem, async () => (await db.query(sql)).rows)
    const foto = async () => {
      const r: Record<string, unknown> = { 'site, visitante': await ler(null, SITE) }
      for (const quem of [...DO_COMEP, ...DE_FORA]) r[`site, ${quem}`] = await ler(u[quem], SITE)
      for (const quem of DO_COMEP) for (const [nome, sql] of Object.entries({ MANDATOS, ENCONTROS, PAUTA })) r[`${nome}, ${quem}`] = await ler(u[quem], sql)
      return r
    }
    const antes = await foto()
    await aplicarMigracao(db, MIGRACAO)
    assert.deepEqual(await foto(), antes)
    assert.equal((antes['MANDATOS, ministro'] as unknown[]).length, 4)
    assert.equal((antes['PAUTA, ministro'] as unknown[]).length, 8)
  })
})
