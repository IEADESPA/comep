// O pedido de AGE só funciona com o módulo Assembleias aberto (migração 20261222200000). Enquanto o módulo está "Em breve"
// ninguém abre pedido novo; o que já existia e o que a secretaria e a presidência usam continuam. No dia da abertura, a
// permissão volta com supabase/ao_abrir/pedido_de_age.sql, e o último teste daqui lembra disso. Rodar: npm test
import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, after, describe, it } from 'node:test'
import { ITENS_MENU } from '../../src/componentes/menu.ts'
import { abrirPedidoDeAge, aplicarMigracao, como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

const MIGRACAO = '20261222200000'
const SEM_PERMISSAO = erroComCodigo('42501')

/** Quem pode executar cada função do pedido de AGE. */
const permissoes = async (db: PGlite) =>
  new Map(
    (
      await db.query<{ funcao: string; quem: string }>(
        `select p.oid::regprocedure::text as funcao, array(select unnest(p.proacl)::text order by 1)::text as quem from pg_proc p
          where p.pronamespace in ('public'::regnamespace, 'interno'::regnamespace) and p.proname ~ '_age(_|$)'`,
      )
    ).rows.map((r) => [r.funcao, r.quem]),
  )
const CRIAR = ['public.criar_pedido_age(jsonb)', 'interno.criar_pedido_age(jsonb)']
const logadoExecuta = async (db: PGlite) =>
  (await db.query<{ pode: boolean }>("select has_function_privilege('authenticated', f, 'execute') as pode from unnest($1::text[]) f", [CRIAR])).rows.map(
    (r) => r.pode,
  )

describe('com o módulo Assembleias fechado', () => {
  let db: PGlite
  let secretaria: string
  let presidencia: string
  let semPerfil: string
  const m: string[] = []
  let assinado: string
  let cancelado: string
  let antes: Map<string, string>

  const chamar = (quem: string | null, sql: string, params: unknown[] = []) => como(db, quem, () => db.query(sql, params))
  const criar = (quem: string | null, titulo = 'Reforma do estatuto') =>
    chamar(quem, 'select public.criar_pedido_age($1::jsonb) as id', [
      JSON.stringify({ titulo, justificativa: 'O estatuto precisa prever a votação on-line.', pauta: [{ titulo: 'Reforma do estatuto' }] }),
    ]).then((r) => (r.rows[0] as { id: string }).id)
  const pedidos = async () =>
    (await db.query('select id, titulo, situacao::text, prazo, arquivado_em from public.pedidos_age order by criado_em, id')).rows
  const situacao = async (id: string) =>
    ((await chamar(m[0], 'select public.detalhe_pedido_age($1) as d', [id])).rows[0] as { d: { situacao: string } }).d.situacao

  before(async () => {
    db = await criarBanco({ antesDe: MIGRACAO })
    secretaria = await criarUsuario(db, 'secretaria@teste.local', 'Secretaria de Teste')
    presidencia = await criarUsuario(db, 'presidencia@teste.local', 'Presidência de Teste')
    semPerfil = await criarUsuario(db, 'site@teste.local', 'Conta do Site')
    await darPerfil(db, secretaria, 'secretaria')
    await darPerfil(db, presidencia, 'presidencia')
    for (const i of [1, 2, 3, 4]) {
      const login = await criarUsuario(db, `m${i}@teste.local`, `Associado Fictício ${i}`)
      await db.query(
        "insert into public.associados (pessoa_id, forma_admissao, admitido_em) select id, 'cadastro_inicial', '2021-06-01' from public.pessoas where usuario_id = $1",
        [login],
      )
      m.push(login)
    }
    // dois pedidos de antes da mudança
    assinado = await criar(m[0], 'Pedido de antes')
    cancelado = await criar(m[1], 'Outro pedido de antes')
    antes = await permissoes(db)
    const guardados = await pedidos()
    await aplicarMigracao(db, MIGRACAO)
    assert.deepEqual(await pedidos(), guardados, 'a migração não mexe nos pedidos que existem')
  })
  after(() => db?.close())

  it('ninguém abre pedido novo: nem o associado em dia, nem a secretaria, nem a presidência, nem quem não é associado', async () => {
    for (const quem of [m[0], m[3], secretaria, presidencia, semPerfil, null]) await assert.rejects(criar(quem), SEM_PERMISSAO)
    await assert.rejects(chamar(m[0], "select interno.criar_pedido_age('{}'::jsonb)"), SEM_PERMISSAO)
    assert.equal((await pedidos()).length, 2)
  })

  it('só a permissão de abrir muda; as outras funções do pedido ficam como estavam', async () => {
    const depois = await permissoes(db)
    assert.deepEqual([...depois.keys()].sort(), [...antes.keys()].sort())
    assert.deepEqual([...antes].filter(([f, quem]) => depois.get(f) !== quem).map(([f]) => f).sort(), ['criar_pedido_age(jsonb)', 'interno.criar_pedido_age(jsonb)'])
    assert.deepEqual(await logadoExecuta(db), [false, false])
  })

  it('o pedido que já existia segue: assinam, retiram, cancelam, e a secretaria marca a assembleia dele', async () => {
    await chamar(m[2], 'select public.assinar_pedido_age($1)', [assinado])
    await chamar(m[2], 'select public.retirar_assinatura_age($1)', [assinado])
    for (const quem of [m[1], m[2]]) await chamar(quem, 'select public.assinar_pedido_age($1)', [assinado])
    assert.equal(await situacao(assinado), 'atingido')
    await chamar(secretaria, "select public.marcar_age_do_pedido($1, jsonb_build_object('inicio', (now() + interval '40 days')::text, 'local', 'Sede'))", [assinado])
    assert.equal(await situacao(assinado), 'atendido')
    await chamar(m[1], "select public.cancelar_pedido_age($1, 'Resolvido na reunião mensal')", [cancelado])
    assert.equal(await situacao(cancelado), 'cancelado')
    assert.equal(((await chamar(presidencia, 'select public.listar_pedidos_age() as l')).rows[0] as { l: unknown[] }).l.length, 2)
  })

  it('o passo da abertura devolve as mesmas permissões de antes, e o associado em dia abre; rodar de novo não muda nada', async () => {
    for (const vez of [1, 2]) {
      await abrirPedidoDeAge(db)
      assert.deepEqual(await permissoes(db), antes, `vez ${vez}`)
    }
    assert.equal(await situacao(await criar(m[3])), 'coletando')
    for (const quem of [secretaria, semPerfil, null]) await assert.rejects(criar(quem), SEM_PERMISSAO)
  })
})

describe('o banco e o menu dizem a mesma coisa', () => {
  let db: PGlite
  before(async () => {
    db = await criarBanco()
  })
  after(() => db?.close())

  it('o pedido de AGE está aberto no banco só se o módulo Assembleias está pronto no menu', async () => {
    const { pronto } = ITENS_MENU.find((i) => i.caminho === '/assembleias')!
    assert.deepEqual(
      await logadoExecuta(db),
      [pronto, pronto],
      pronto
        ? 'O módulo Assembleias abriu, e o pedido de AGE continua fechado no banco: copie supabase/ao_abrir/pedido_de_age.sql para supabase/migrations, com o número do dia, neste mesmo PR.'
        : 'O módulo Assembleias está "Em breve", e o pedido de AGE está aberto no banco: a permissão só volta no PR que abre o módulo.',
    )
  })
})
