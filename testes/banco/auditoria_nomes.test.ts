// A Auditoria sem nada técnico (#180): toda tabela que o banco registra tem nome em português, com os campos e os códigos dela.
// Tabela auditada, coluna, ligação ou código novo sem nome em src/dados/nomesDaAuditoria.ts faz este teste falhar.
import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import type * as Nomes from '../../src/dados/nomesDaAuditoria'
import type * as Frase from '../../src/telas/administracao/fraseDaAuditoria'
import { montar } from '../unidade/apoio/montar.ts'
import { criarBanco } from './ambiente.ts'

let m: typeof Nomes & typeof Frase
let tabelas: string[]
/** ligacao: a tabela a que a coluna aponta; codigos: os valores que ela aceita, quando é de código */
let colunas: { tabela: string; coluna: string; tipo: string; ligacao: string | null; codigos: string[] | null }[]

before(async () => {
  m = await montar(
    'nomesDaAuditoria',
    `export * from './src/dados/nomesDaAuditoria'; export * from './src/telas/administracao/fraseDaAuditoria'`,
    { VITE_SUPABASE_URL: 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_de_mentira' },
  )
  const db = await criarBanco()
  const auditadas = `select c.oid, c.relname::text as tabela from pg_trigger g join pg_class c on c.oid = g.tgrelid where g.tgname = 'registrar_auditoria' and not g.tgisinternal`
  tabelas = (await db.query<{ tabela: string }>(`${auditadas} order by 2`)).rows.map((t) => t.tabela)
  const linhas = await db.query<{ tabela: string; coluna: string; tipo: string; ligacao: string | null; do_tipo: string[] | null; regras: string[] }>(`
    select t.tabela, a.attname::text as coluna, format_type(a.atttypid, null) as tipo,
           (select f.relname::text from pg_constraint k join pg_class f on f.oid = k.confrelid where k.contype = 'f' and k.conrelid = t.oid and k.conkey = array[a.attnum]) as ligacao,
           (select array_agg(e.enumlabel::text) from pg_enum e where e.enumtypid = a.atttypid) as do_tipo,
           array(select pg_get_constraintdef(k.oid) from pg_constraint k where k.contype = 'c' and k.conrelid = t.oid and a.attnum = any (k.conkey)) as regras
      from (${auditadas}) t join pg_attribute a on a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped
     order by 1, a.attnum`)
  await db.close()
  colunas = linhas.rows.map(({ do_tipo, regras, ...c }) => {
    // o check de texto: "(coluna = ANY (ARRAY['a'::text, 'b'::text]))"
    const aceitos = regras.flatMap((r) => [...r.matchAll(new RegExp(`\\(${c.coluna} = ANY \\(ARRAY\\[([^\\]]*)\\]`, 'g'))].flatMap((l) => [...l[1].matchAll(/'([^']*)'/g)].map((v) => v[1])))
    const codigos = do_tipo ?? (aceitos.length > 0 ? [...new Set(aceitos)] : null)
    return { ...c, codigos }
  })
})

test('toda tabela auditada tem área, e não sobra área de tabela que não existe', () => {
  assert.ok(tabelas.length >= 92, `o banco registra ${tabelas.length} tabelas`)
  assert.deepEqual(Object.keys(m.AREAS).sort(), [...tabelas].sort())
  const nomes = Object.values(m.AREAS).map((a) => a.nome)
  assert.equal(new Set(nomes).size, nomes.length, 'duas áreas com o mesmo nome')
})

test('toda coluna tem nome, ou está entre as que não aparecem', () => {
  assert.deepEqual(Object.values(m.CAMPOS).filter((n) => !/^(o|a|os|as) /.test(n)), [], 'o nome do campo vem com o artigo')
  assert.deepEqual(colunas.filter((c) => !m.escondido(c.tabela, c.coluna) && !m.nomeDoCampo(c.tabela, c.coluna)).map((c) => `${c.tabela}.${c.coluna}`), [])
})

test('toda ligação que aparece tem de onde tirar o nome, e da tabela certa', () => {
  const erradas = colunas.filter((c) => !m.escondido(c.tabela, c.coluna) && (c.tipo === 'uuid' || c.ligacao) && m.ligacaoDe(c.tabela, c.coluna) !== c.ligacao)
  assert.deepEqual(erradas.map((c) => `${c.tabela}.${c.coluna} → ${c.ligacao}`), [])
})

test('todo código tem nome', () => {
  const semNome = colunas
    .filter((c) => c.codigos && !m.escondido(c.tabela, c.coluna))
    .flatMap((c) => c.codigos!.filter((v) => !m.codigosDe(c.tabela, c.coluna)?.[v]).map((v) => `${c.tabela}.${c.coluna} = ${v}`))
  assert.deepEqual(semNome, [])
})

test('criar, mudar e arquivar em cada tabela, com cada código: nada técnico na frase nem no painel', () => {
  const ID = '11111111-1111-4111-8111-111111111111'
  const valor = (c: (typeof colunas)[number], segunda: boolean): unknown => {
    if (c.codigos) return c.tipo.endsWith('[]') ? [c.codigos[0]] : c.codigos[segunda ? c.codigos.length - 1 : 0]
    if (c.tipo === 'uuid') return segunda ? ID.replaceAll('1', '2') : ID
    if (c.tipo === 'uuid[]') return [ID]
    if (c.tipo === 'boolean') return segunda
    if (c.tipo === 'date') return segunda ? '2027-05-01' : '2027-04-01'
    if (c.tipo === 'date[]') return [segunda ? '2027-05-01' : '2027-04-01']
    if (c.tipo.startsWith('timestamp')) return segunda ? '2026-12-02T12:00:00+00:00' : '2026-12-01T12:00:00+00:00'
    if (c.tipo === 'jsonb') return { chave_tecnica: segunda }
    if (c.tipo === 'integer[]') return segunda ? [5] : [4]
    if (c.tipo === 'text[]') return [segunda ? 'outro' : 'um']
    if (/int|numeric/.test(c.tipo)) return segunda ? 3 : 2
    return segunda ? 'outro texto' : 'um texto'
  }
  // um nome técnico, um id, um JSON, um inglês do sistema, ou um pedaço de modelo que sobrou
  const tecnico = /\w_\w|[0-9a-f]{8}-|[{}[\]]|\b(true|false|null|undefined|NaN|object)\b| {2}|^\s|\s$/
  const problemas: string[] = []
  for (const tabela of tabelas) {
    const daTabela = colunas.filter((c) => c.tabela === tabela)
    const linha = (segunda: boolean, so?: string) => Object.fromEntries(daTabela.map((c) => [c.coluna, valor(c, so ? segunda && c.coluna === so : segunda)]))
    const vivo = { ...linha(false), arquivado_em: null }
    const registros: [string, Parameters<typeof m.fraseDoRegistro>[0]][] = [
      ['criar', { tabela, operacao: 'INSERT', dados_antes: null, dados_depois: vivo }],
      ['criar só com o que é obrigatório', { tabela, operacao: 'INSERT', dados_antes: null, dados_depois: { id: ID } }],
      ['mudar tudo', { tabela, operacao: 'UPDATE', dados_antes: linha(false), dados_depois: linha(true) }],
      ['arquivar', { tabela, operacao: 'UPDATE', dados_antes: vivo, dados_depois: { ...vivo, arquivado_em: '2026-12-01T12:00:00Z' } }],
      ['desarquivar', { tabela, operacao: 'UPDATE', dados_antes: { ...vivo, arquivado_em: '2026-12-01T12:00:00Z' }, dados_depois: vivo }],
    ]
    for (const c of daTabela) {
      registros.push([`mudar ${c.coluna}`, { tabela, operacao: 'UPDATE', dados_antes: linha(false), dados_depois: linha(true, c.coluna) }])
      registros.push([`preencher ${c.coluna}`, { tabela, operacao: 'UPDATE', dados_antes: { ...vivo, [c.coluna]: null }, dados_depois: vivo }])
      registros.push([`esvaziar ${c.coluna}`, { tabela, operacao: 'UPDATE', dados_antes: vivo, dados_depois: { ...vivo, [c.coluna]: null } }])
      for (const v of c.codigos ?? []) registros.push([`${c.coluna} = ${v}`, { tabela, operacao: 'UPDATE', dados_antes: { ...vivo, [c.coluna]: null }, dados_depois: { ...vivo, [c.coluna]: v } }])
    }
    for (const nomes of [{}, { [ID]: 'Igreja Vida Nova' }]) {
      for (const [oQue, r] of registros) {
        const frase = m.fraseDoRegistro(r, nomes)
        const { pares, motivos } = m.antesEDepois(r, nomes)
        const textos = [m.ondeFoi(tabela), frase, ...[...pares.flatMap((p) => [p.campo ?? 'Registro', p.antes, p.depois]), motivos].flatMap((p) => (typeof p === 'string' ? [p] : p.flatMap((c) => [c.campo, c.valor])))]
        problemas.push(...textos.filter((t) => tecnico.test(t) || t === '').map((t) => `${tabela} · ${oQue}: “${t}”`))
      }
    }
  }
  assert.deepEqual(problemas.slice(0, 40), [], `${problemas.length} textos com problema`)
})
