// A busca da Auditoria (#180) no banco: por pessoa (o que ela fez e o que foi feito com ela), por assunto e por período, com as
// permissões de sempre. Roda o src/dados/auditoria.ts de verdade, com o cliente do Supabase; no lugar do servidor, um tradutor
// pequeno do endereço do PostgREST para SQL, contra o banco dos testes. Dados de mentira. Rodar: npm test
import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import type * as Auditoria from '../../src/dados/auditoria'
import type * as Nomes from '../../src/dados/nomesDaAuditoria'
import type { RegistroLido } from '../../src/dados/auditoria'
import { montar } from '../unidade/apoio/montar.ts'
import { como, criarBanco, criarUsuario, darPerfil } from './ambiente.ts'

let db: PGlite
let m: typeof Auditoria & typeof Nomes
/** quem está com a sessão aberta */
let conta: string
const contas: Record<string, string> = {}
const pessoas: Record<string, string> = {}
const fetchDeVerdade = globalThis.fetch

// ---------- O servidor de mentira ----------

const literal = (v: string) => `'${v.replaceAll("'", "''")}'`
/** "dados_depois->>pessoa_id" → a coluna em SQL */
const coluna = (nome: string) => nome.replace(/->>(\w+)$/, "->>'$1'")
const OPERADOR: Record<string, string> = { eq: '=', gte: '>=', lt: '<', imatch: '~*' }
/** Uma condição: "in.(a,b)", "lt.30", 'imatch."j[oó]"' (dentro do or, o valor vem entre aspas, com a barra dobrada) */
function condicao(nome: string, resto: string): string {
  const [, operador, valor] = /^(\w+)\.([\s\S]*)$/.exec(resto)!
  if (operador === 'in') return `${coluna(nome)}::text in (${valor.slice(1, -1).split(',').map(literal).join(', ')})`
  if (!OPERADOR[operador]) throw new Error(`o servidor de mentira não conhece o operador ${operador}`)
  const limpo = /^".*"$/s.test(valor) ? valor.slice(1, -1).replace(/\\(.)/gs, '$1') : valor
  return `${coluna(nome)} ${OPERADOR[operador]} ${literal(limpo)}`
}
/** "(a.in.(1,2),b.imatch."x,y")" → as condições: a vírgula dentro de parênteses ou de aspas não separa */
const partesDoOr = (texto: string) => texto.slice(1, -1).match(/(?:"(?:\\.|[^"\\])*"|\([^)]*\)|[^,"(])+/g) ?? []

async function servidor(alvo: string | URL | Request): Promise<Response> {
  const url = new URL(typeof alvo === 'string' || alvo instanceof URL ? alvo : alvo.url)
  const tabela = url.pathname.split('/').at(-1)!
  const onde: string[] = []
  let campos = '*'
  let final = ''
  for (const [nome, valor] of url.searchParams) {
    if (nome === 'select') {
      campos = valor
        .split(',')
        .map((c) => (c.includes('(') ? `(select jsonb_build_object('nome', p.nome) from public.pessoas p where p.id = t.pessoa_id) as pessoa` : c.includes(':') ? `${c.split(':')[1]} as ${c.split(':')[0]}` : c))
        .join(', ')
    } else if (nome === 'order') final = ` order by ${valor.replace('.', ' ')}${final}`
    else if (nome === 'limit') final += ` limit ${Number(valor)}`
    else if (nome === 'or') onde.push(`(${partesDoOr(valor).map((p) => condicao(p.slice(0, p.indexOf('.')), p.slice(p.indexOf('.') + 1))).join(' or ')})`)
    else onde.push(condicao(nome, valor))
  }
  const { rows } = await como(db, conta, () => db.query(`select ${campos} from public.${tabela} t where ${onde.join(' and ') || 'true'}${final}`))
  return Response.json(rows)
}

before(async () => {
  db = await criarBanco()
  const nomes: [string, string, string | null][] = [
    ['presidencia', 'Paulo Pereira', 'presidencia'],
    ['administrador', 'Técnico de Teste', 'admin_tecnico'],
    ['secretaria', 'Rute Almeida', 'secretaria'],
    ['tesouraria', 'Carlos Souza', 'tesouraria'],
    ['ministro', 'José D’Ávila', null],
  ]
  for (const [papel, nome, perfil] of nomes) {
    contas[papel] = await criarUsuario(db, nome)
    if (perfil) await darPerfil(db, contas[papel], perfil)
    pessoas[papel] = (await db.query<{ id: string }>('select id from public.pessoas where usuario_id = $1', [contas[papel]])).rows[0].id
  }
  // só o que este teste escreve
  await db.exec('alter table public.auditoria disable trigger user; delete from public.auditoria')
  const registrar = (id: number, tabela: string, dados: object, quem: string | null, quando: string, registro: string | null = null) =>
    db.query(
      `insert into public.auditoria (id, tabela, registro_id, operacao, dados_depois, usuario_id, ocorrido_em) overriding system value values ($1, $2, $3, 'INSERT', $4, $5, $6)`,
      [id, tabela, registro, JSON.stringify(dados), quem && contas[quem], quando],
    )
  await registrar(1, 'perfis_acesso', { perfil: 'secretaria', pessoa_id: pessoas.secretaria }, 'presidencia', '2026-11-20T15:00:00Z')
  await registrar(2, 'pessoas', { nome: 'José D’Ávila' }, 'secretaria', '2026-12-01T03:00:00Z', pessoas.ministro)
  await registrar(3, 'cobrancas', { tipo: 'mensal', pessoa_id: pessoas.ministro }, null, '2026-12-13T02:59:59Z')
  await registrar(4, 'eventos', { titulo: 'Retiro, "líderes" (2026)' }, 'secretaria', '2026-12-13T03:00:00Z')
  await registrar(5, 'lancamentos', { descricao: 'Conta de luz', valor: 380 }, 'tesouraria', '2026-12-17T12:00:00Z')
  await registrar(6, 'notificacoes', { titulo: 'Aviso', pessoa_id: pessoas.ministro }, 'ministro', '2026-12-17T13:00:00Z')

  globalThis.fetch = servidor as typeof fetch
  m = await montar('auditoria-busca', `export * from './src/dados/auditoria'; export * from './src/dados/nomesDaAuditoria'`, {
    VITE_SUPABASE_URL: 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co',
    VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_de_mentira',
  })
})
after(async () => {
  globalThis.fetch = fetchDeVerdade
  await db.close()
})

const buscar = async (texto: string, desde: string | null = null, quem = 'presidencia'): Promise<RegistroLido[]> => {
  conta = contas[quem]
  const r = await m.listarAuditoria({ texto, desde })(null)
  assert.equal(r.erro, null)
  return r.dados!.itens
}
const numeros = async (...p: Parameters<typeof buscar>) => (await buscar(...p)).map((r) => r.id)

test('sem busca: tudo, do mais novo ao mais antigo, com o nome de quem fez e de quem é citado', async () => {
  const lista = await buscar('')
  assert.deepEqual(lista.map((r) => r.id), [6, 5, 4, 3, 2, 1])
  assert.deepEqual(lista.map((r) => r.quem), ['José D’Ávila', 'Carlos Souza', 'Rute Almeida', null, 'Rute Almeida', 'Paulo Pereira'])
  assert.equal(lista[0].nomes[pessoas.secretaria], 'Rute Almeida')
})

test('por pessoa: o que ela fez e o que foi feito com ela, sem ligar para acento, maiúscula nem apóstrofo', async () => {
  assert.deepEqual(await numeros('rute'), [4, 2, 1])
  assert.deepEqual(await numeros('JOSE'), [6, 3, 2])
  assert.deepEqual(await numeros('d’avila'), [6, 3, 2])
  assert.deepEqual(await numeros("d'avila"), [6, 3, 2])
  assert.deepEqual(await numeros('Carlos S'), [5])
})

test('por assunto: o módulo, a área, o registro no singular e o título dele', async () => {
  assert.deepEqual(await numeros('financeiro'), [5, 3])
  assert.deepEqual(await numeros('mensalidades'), [3])
  assert.deepEqual(await numeros('perfil'), [1])
  assert.deepEqual(await numeros('luz'), [5])
  assert.deepEqual(await numeros('retiro, "lideres" (2'), [4], 'a vírgula, as aspas e o parêntese não quebram a busca')
  assert.deepEqual(await numeros('.*'), [], 'o que a pessoa escreve não é comando')
  assert.deepEqual(await numeros('nada disso'), [])
})

test('o assunto vale do começo da palavra: um nome curto não acha área por acaso', () => {
  assert.deepEqual(m.areasDoAssunto('ari'), [])
  assert.ok(m.areasDoAssunto('secretaria').includes('notas_da_secretaria'))
  assert.deepEqual(m.areasDoAssunto('Configurações').sort(), Object.entries(m.AREAS).flatMap(([t, a]) => (a.onde === 'Configurações' ? [t] : [])).sort())
})

test('o período começa à meia-noite de Parauapebas, e soma com a busca', async () => {
  assert.deepEqual(await numeros('', '2026-12-13'), [6, 5, 4])
  assert.deepEqual(await numeros('', '2026-12-01'), [6, 5, 4, 3, 2])
  assert.deepEqual(await numeros('rute', '2026-12-13'), [4])
})

test('hoje, esta semana (do domingo) e este mês (do dia 1º), também na virada do mês e do ano', () => {
  assert.equal(m.comecoDoPeriodo('hoje', '2026-12-17'), '2026-12-17')
  assert.equal(m.comecoDoPeriodo('semana', '2026-12-17'), '2026-12-13')
  assert.equal(m.comecoDoPeriodo('semana', '2026-12-13'), '2026-12-13')
  assert.equal(m.comecoDoPeriodo('semana', '2027-01-01'), '2026-12-27')
  assert.equal(m.comecoDoPeriodo('mes', '2026-12-17'), '2026-12-01')
})

test('quem vê o quê não muda: a presidência e o administrador técnico; ninguém mais', async () => {
  for (const papel of ['secretaria', 'tesouraria', 'ministro']) {
    assert.deepEqual(await numeros('', null, papel), [], papel)
    assert.deepEqual(await numeros('rute', null, papel), [], papel)
  }
  const tecnico = await buscar('', null, 'administrador')
  assert.equal(tecnico.length, 6)
  assert.deepEqual(tecnico.map((r) => r.quem), Array(6).fill(null), 'o administrador técnico continua sem ver os nomes (A7)')
  assert.deepEqual(Object.keys(tecnico[0].nomes), [])
})

test('muita gente com o mesmo pedaço de nome: a tela pede mais do nome, em vez de mostrar só uma parte', async () => {
  await db.exec(`insert into public.pessoas (nome) select 'Fulano de Mentira ' || g from generate_series(1, 51) g`)
  conta = contas.presidencia
  const r = await m.listarAuditoria({ texto: 'fulano', desde: null })(null)
  assert.match(r.erro ?? '', /Escreva mais um pouco/)
})

test('as duas contas leem, sem erro do banco, a tabela de onde vem cada nome', async () => {
  for (const tabela of new Set(Object.values(m.LIGACOES))) {
    const coluna = Object.keys(m.LIGACOES).find((c) => m.LIGACOES[c] === tabela)!
    const [deQuem, so] = coluna.includes('.') ? coluna.split('.') : ['credencial_modelos', coluna]
    await db.query(`insert into public.auditoria (tabela, operacao, dados_depois) values ($1, 'INSERT', $2)`, [deQuem, JSON.stringify({ [so]: pessoas.ministro })])
    for (const papel of ['presidencia', 'administrador']) assert.ok((await buscar('', null, papel)).length > 0, `${papel} · ${tabela}`)
  }
})
