// O "Marcar todos" do sino marca só o que a pessoa viu (#143, m5; achado no portão do #142, 09/12/2026). Antes, o site
// mandava `null` e o banco marcava TODOS os não lidos, também o aviso que chegou depois da última leitura: a pessoa
// podia nunca ver um aviso novo. Agora a leitura (minhas_notificacoes) diz até onde chegou (`ultima_chegada`: quando
// chegou o aviso mais novo que ela viu, nos da lista e nos que ficam fora dela e entram na contagem), e o "Marcar
// todos" (marcar_todas_notificacoes_lidas) marca só os que chegaram até ali. A chegada é o `criado_em`, e não o
// `quando` (a ordem do sino): o aviso dos documentos nasce com o `quando` no passado. A função de antes
// (marcar_notificacoes_lidas, com a lista ou com null) continua para o site antigo. Dados fictícios. Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { before, describe, it } from 'node:test'
import { aplicarMigracao, como, criarBanco, criarUsuario, erroComCodigo } from './ambiente.ts'

const SEM_PERMISSAO = '42501'
/** A data que não é data: o formato errado (22007) ou o mês, o dia ou a hora fora da faixa (22008). */
const dataInvalida = (erro: unknown) => ['22007', '22008'].includes((erro as { code?: string }).code ?? '')

type Minhas = { itens: { id: string; lida_em: string | null }[]; nao_lidas: number; ultima_chegada?: string | null }

let contador = 0

/** As funções do sino que a pessoa chama, num banco. */
function sinoDe(db: PGlite) {
  const chamar = (quem: string | null, sql: string, params: unknown[] = []) => como(db, quem, () => db.query(sql, params))
  return {
    chamar,
    /** Uma pessoa nova, com login (dados fictícios). */
    async pessoa(): Promise<{ usuario: string; id: string }> {
      contador += 1
      const usuario = await criarUsuario(db, `sino.${contador}@teste.local`, `Ministro Fictício ${contador}`)
      const id = (await db.query<{ id: string }>('select id from public.pessoas where usuario_id = $1', [usuario])).rows[0].id
      return { usuario, id }
    },
    /** Um aviso que chegou há `chegouHa` minutos (o criado_em), com o `quando` (a ordem do sino) há `quandoHa` minutos. */
    async aviso(pessoa: string, chegouHa: number, opcoes: { quandoHa?: number; lidaEm?: string; arquivado?: boolean } = {}): Promise<string> {
      const r = await db.query<{ id: string }>(
        `insert into public.notificacoes (pessoa_id, tipo, titulo, texto, quando, criado_em, lida_em, arquivado_em)
         values ($1, 'recado', 'Aviso fictício', 'Texto fictício do aviso.', now() - make_interval(mins => $2), now() - make_interval(mins => $3),
                 $4::timestamptz, case when $5 then now() end)
         returning id`,
        [pessoa, opcoes.quandoHa ?? chegouHa, chegouHa, opcoes.lidaEm ?? null, opcoes.arquivado ?? false],
      )
      return r.rows[0].id
    },
    /** O aviso que chega agora, depois da leitura (o criado_em de agora), com o `quando` há `quandoHa` minutos. */
    async avisoNovo(pessoa: string, quandoHa = 0): Promise<string> {
      const r = await db.query<{ id: string }>(
        `insert into public.notificacoes (pessoa_id, tipo, titulo, texto, quando)
         values ($1, 'recado', 'Aviso fictício novo', 'Texto fictício do aviso novo.', now() - make_interval(mins => $2))
         returning id`,
        [pessoa, quandoHa],
      )
      return r.rows[0].id
    },
    async ler(usuario: string, limite = 30): Promise<Minhas> {
      return ((await chamar(usuario, 'select public.minhas_notificacoes($1::integer) as r', [limite])).rows[0] as { r: Minhas }).r
    },
    async marcarTodos(usuario: string | null, ate: unknown): Promise<number> {
      return ((await chamar(usuario, 'select public.marcar_todas_notificacoes_lidas($1) as n', [ate])).rows[0] as { n: number }).n
    },
    async lidaEm(id: string): Promise<string | null> {
      return (await db.query<{ l: string | null }>("select to_char(lida_em at time zone 'UTC', 'YYYY-MM-DD HH24:MI:SS.US') as l from public.notificacoes where id = $1", [id])).rows[0].l
    },
  }
}

describe('o "Marcar todos" do sino marca só o que a leitura viu (#143)', () => {
  let db: PGlite
  let sino: ReturnType<typeof sinoDe>

  before(async () => {
    db = await criarBanco()
    sino = sinoDe(db)
    // os avisos do dia já gerados: a leitura não cria avisos no meio dos testes
    await db.exec('update public.config_notificacoes set ultimo_dia_gerado = current_date where id')
  })

  it('a leitura diz até onde chegou: o criado_em do aviso que chegou por último, também fora da lista, sem contar o arquivado', async () => {
    const p = await sino.pessoa()
    await sino.aviso(p.id, 30)
    await sino.aviso(p.id, 20)
    // o dos documentos: chegou por último, com o quando no passado (fica fora da lista de 2)
    const documentos = await sino.aviso(p.id, 5, { quandoHa: 600 })
    await sino.aviso(p.id, 1, { arquivado: true })
    const r = await sino.ler(p.usuario, 2)
    assert.equal(r.itens.length, 2)
    assert.ok(!r.itens.some((i) => i.id === documentos), 'o dos documentos fica fora da lista')
    assert.equal(r.nao_lidas, 3)
    assert.equal(typeof r.ultima_chegada, 'string', `ultima_chegada: ${JSON.stringify(r.ultima_chegada)}`)
    // a ida e a volta sem perder os microssegundos: o texto da leitura é o criado_em exato
    const igual = await db.query<{ igual: boolean }>('select $1::timestamptz = criado_em as igual from public.notificacoes where id = $2', [r.ultima_chegada, documentos])
    assert.equal(igual.rows[0].igual, true)
  })

  it('quem ainda não tem aviso: a leitura diz que não chegou nenhum (nulo)', async () => {
    const p = await sino.pessoa()
    const r = await sino.ler(p.usuario)
    assert.deepEqual(r, { itens: [], nao_lidas: 0, ultima_chegada: null })
  })

  it('"Marcar todos" até a ultima_chegada marca os da lista e os de fora dela, e não os que chegaram depois da leitura', async () => {
    const p = await sino.pessoa()
    const vistos = [await sino.aviso(p.id, 30), await sino.aviso(p.id, 20), await sino.aviso(p.id, 5, { quandoHa: 600 })]
    const r = await sino.ler(p.usuario, 2)
    // depois da leitura: um aviso comum e um dos documentos (o quando no passado, que fica "antes" dos vistos)
    const novo = await sino.avisoNovo(p.id)
    const novoDosDocumentos = await sino.avisoNovo(p.id, 1000)
    assert.equal(await sino.marcarTodos(p.usuario, r.ultima_chegada), 3)
    for (const id of vistos) assert.notEqual(await sino.lidaEm(id), null, `o ${id} (visto) fica lido`)
    assert.equal(await sino.lidaEm(novo), null, 'o que chegou depois continua não lido')
    assert.equal(await sino.lidaEm(novoDosDocumentos), null, 'o dos documentos que chegou depois continua não lido')
    const depois = await sino.ler(p.usuario)
    assert.equal(depois.nao_lidas, 2)
    // marcar de novo até a mesma chegada não marca mais nada; até a nova, marca os dois
    assert.equal(await sino.marcarTodos(p.usuario, r.ultima_chegada), 0)
    assert.equal(await sino.marcarTodos(p.usuario, depois.ultima_chegada), 2)
    assert.equal((await sino.ler(p.usuario)).nao_lidas, 0)
  })

  it('só os meus: o aviso de outra pessoa, o arquivado e o já lido (com a hora de antes) ficam como estavam', async () => {
    const eu = await sino.pessoa()
    const outro = await sino.pessoa()
    const meu = await sino.aviso(eu.id, 30)
    const jaLido = await sino.aviso(eu.id, 25, { lidaEm: '2026-01-02 10:00:00-03' })
    const arquivado = await sino.aviso(eu.id, 20, { arquivado: true })
    const doOutro = await sino.aviso(outro.id, 40)
    const r = await sino.ler(eu.usuario)
    assert.equal(await sino.marcarTodos(eu.usuario, r.ultima_chegada), 1)
    assert.notEqual(await sino.lidaEm(meu), null)
    assert.equal(await sino.lidaEm(jaLido), '2026-01-02 13:00:00.000000', 'o lido de antes não muda de hora')
    assert.equal(await sino.lidaEm(arquivado), null)
    assert.equal(await sino.lidaEm(doOutro), null)
    // nem com uma data lá na frente: os avisos dos outros nunca
    assert.equal(await sino.marcarTodos(eu.usuario, '2999-12-31 00:00:00-03'), 0)
    assert.equal(await sino.lidaEm(doOutro), null)
    assert.equal((await sino.ler(outro.usuario)).nao_lidas, 1)
  })

  it('sem a data (nula), não marca nada; a data que não é data (ou o texto com SQL) é recusada', async () => {
    const p = await sino.pessoa()
    const aviso = await sino.aviso(p.id, 10)
    assert.equal(await sino.marcarTodos(p.usuario, null), 0)
    for (const lixo of ['ontem', '', "2026-12-14'; update public.notificacoes set lida_em = now(); --", '2026-13-45 99:99']) {
      await assert.rejects(sino.marcarTodos(p.usuario, lixo), dataInvalida, JSON.stringify(lixo))
    }
    assert.equal(await sino.lidaEm(aviso), null)
  })

  it('quem não entrou não marca: o visitante e o login sem cadastro', async () => {
    const p = await sino.pessoa()
    const aviso = await sino.aviso(p.id, 10)
    const r = await sino.ler(p.usuario)
    await assert.rejects(sino.marcarTodos(null, r.ultima_chegada), erroComCodigo(SEM_PERMISSAO))
    await assert.rejects(sino.marcarTodos(randomUUID(), r.ultima_chegada), erroComCodigo(SEM_PERMISSAO))
    assert.equal(await sino.lidaEm(aviso), null)
  })

  it('as permissões: a função de dentro roda como o dono, com o search_path vazio; só quem tem login executa', async () => {
    const r = await db.query<{ funcao: string; definer: boolean; config: string[] | null; anon: boolean; logado: boolean; todos: boolean }>(`
      select f as funcao, p.prosecdef as definer, p.proconfig as config,
             has_function_privilege('anon', p.oid, 'execute') as anon,
             has_function_privilege('authenticated', p.oid, 'execute') as logado,
             has_function_privilege('public', p.oid, 'execute') as todos
        from unnest(array['public.marcar_todas_notificacoes_lidas(timestamptz)', 'interno.marcar_todas_notificacoes_lidas(timestamptz)']) f
        join pg_proc p on p.oid = f::regprocedure`)
    assert.equal(r.rows.length, 2)
    for (const l of r.rows) {
      assert.ok(l.config?.includes('search_path=""'), `${l.funcao}: ${JSON.stringify(l.config)}`)
      assert.equal(l.anon, false, `${l.funcao}: o visitante não executa`)
      assert.equal(l.logado, true, `${l.funcao}: quem tem login executa`)
      assert.equal(l.todos, false, `${l.funcao}: sem o execute para todos (PUBLIC)`)
    }
    assert.deepEqual(
      r.rows.map((l) => [l.funcao, l.definer]),
      [
        ['public.marcar_todas_notificacoes_lidas(timestamptz)', false],
        ['interno.marcar_todas_notificacoes_lidas(timestamptz)', true],
      ],
    )
  })
})

describe('a leitura do sino, antes e depois da 20261214130000: o mesmo de antes, mais a ultima_chegada; o site antigo continua', () => {
  let db: PGlite
  let sino: ReturnType<typeof sinoDe>
  let eu: { usuario: string; id: string }
  const LIMITES = [null, 0, 1, 7, 30, 100, 5000]
  const todos = async () => {
    const r: Minhas[] = []
    for (const limite of LIMITES) r.push(((await sino.chamar(eu.usuario, 'select public.minhas_notificacoes($1::integer) as r', [limite])).rows[0] as { r: Minhas }).r)
    return r
  }
  const atributos = async (funcao: string) =>
    (
      await db.query(
        `select p.prosecdef as definer, p.provolatile as volatil, p.proconfig as config, p.proacl::text as acesso,
                pg_get_userbyid(p.proowner) as dono, pg_get_function_result(p.oid) as devolve
         from pg_proc p where p.oid = $1::regprocedure`,
        [funcao],
      )
    ).rows[0]

  /** Quantas vezes uma leitura do sino passa pela tabela dos avisos (inteira ou por um índice). */
  const passadas = async () => {
    const ateAqui = async () =>
      (
        await db.query<{ n: number }>(
          "select (coalesce(seq_scan, 0) + coalesce(idx_scan, 0))::int as n from pg_stat_xact_all_tables where relid = 'public.notificacoes'::regclass",
        )
      ).rows[0].n
    // numa transação só: as contagens do banco não são descarregadas no meio
    await db.exec('begin')
    try {
      const inicio = await ateAqui()
      await sino.ler(eu.usuario)
      return (await ateAqui()) - inicio
    } finally {
      await db.exec('rollback')
    }
  }

  let antes: Minhas[]
  let atributosAntes: unknown[]
  let passadasAntes: number

  before(async () => {
    db = await criarBanco({ antesDe: '20261214130000' })
    sino = sinoDe(db)
    await db.exec('update public.config_notificacoes set ultimo_dia_gerado = current_date where id')
    eu = await sino.pessoa()
    // 40 avisos fictícios, um por minuto: os múltiplos de 5 arquivados, os de 3 lidos
    await db.query(
      `insert into public.notificacoes (pessoa_id, tipo, titulo, texto, quando, criado_em, lida_em, arquivado_em)
       select $1, 'recado', 'Aviso fictício ' || n, 'Texto fictício do aviso ' || n, now() - make_interval(mins => n),
              now() - make_interval(mins => n), case when n % 3 = 0 then now() end, case when n % 5 = 0 then now() end
       from generate_series(0, 39) n`,
      [eu.id],
    )
    antes = await todos()
    atributosAntes = [await atributos('interno.minhas_notificacoes(integer)'), await atributos('public.minhas_notificacoes(integer)')]
    passadasAntes = await passadas()
    await aplicarMigracao(db, '20261214130000')
  })

  it('para cada limite, os mesmos itens e a mesma contagem; só a ultima_chegada a mais', async () => {
    const depois = await todos()
    const mais = (await db.query<{ ate: string }>('select max(criado_em) as ate from public.notificacoes where pessoa_id = $1 and arquivado_em is null', [eu.id])).rows[0].ate
    LIMITES.forEach((limite, i) => {
      const { ultima_chegada, ...resto } = depois[i]
      assert.deepEqual(resto, antes[i], `limite ${limite}`)
      assert.equal(antes[i].ultima_chegada, undefined, 'antes não havia')
      assert.equal(new Date(ultima_chegada as string).getTime(), new Date(mais).getTime(), `limite ${limite}: a chegada do mais novo`)
    })
  })

  // toda página pede a leitura do sino: a chegada sai da mesma passada da contagem (o portão do #143, m3)
  it('a leitura não passa mais vezes pela tabela dos avisos do que antes', async () => {
    assert.equal(passadasAntes, 2, 'antes: a lista e a contagem')
    assert.equal(await passadas(), passadasAntes)
  })

  it('a leitura continua com os mesmos atributos (quem executa, o search_path vazio, o dono e as permissões)', async () => {
    assert.deepEqual([await atributos('interno.minhas_notificacoes(integer)'), await atributos('public.minhas_notificacoes(integer)')], atributosAntes)
  })

  it('o site antigo continua: marcar_notificacoes_lidas com a lista marca só aquele, e com null marca todos (como antes)', async () => {
    const r = await sino.ler(eu.usuario, 100)
    const umNaoLido = r.itens.find((i) => i.lida_em === null)!
    assert.equal(((await sino.chamar(eu.usuario, 'select public.marcar_notificacoes_lidas($1) as n', [[umNaoLido.id]])).rows[0] as { n: number }).n, 1)
    assert.equal((await sino.ler(eu.usuario)).nao_lidas, r.nao_lidas - 1)
    assert.equal(((await sino.chamar(eu.usuario, 'select public.marcar_notificacoes_lidas(null) as n')).rows[0] as { n: number }).n, r.nao_lidas - 1)
    assert.equal((await sino.ler(eu.usuario)).nao_lidas, 0)
  })
})
