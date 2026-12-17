// A busca da Auditoria (#180) no banco: por pessoa (o que ela fez e o que foi feito com ela), por assunto e por período, com as
// permissões de sempre. Roda o src/dados/auditoria.ts de verdade, com o cliente do Supabase; no lugar do servidor, um tradutor
// pequeno do endereço do PostgREST para SQL, contra o banco dos testes. Dados de mentira. Rodar: npm test
import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { after, afterEach, before, test } from 'node:test'
import type * as Auditoria from '../../src/dados/auditoria'
import type * as Nomes from '../../src/dados/nomesDaAuditoria'
import type { RegistroLido } from '../../src/dados/auditoria'
import { montar } from '../unidade/apoio/montar.ts'
import { como, criarBanco, criarUsuario, darPerfil } from './ambiente.ts'

let db: PGlite
let m: typeof Auditoria & typeof Nomes
/** quem está com a sessão aberta */
let conta: string
/** os endereços pedidos ao servidor */
let enderecos: string[] = []
const contas: Record<string, string> = {}
const pessoas: Record<string, string> = {}
const fetchDeVerdade = globalThis.fetch

// ---------- O servidor de mentira ----------

const literal = (v: string) => `'${v.replaceAll("'", "''")}'`
/** "dados_depois->>pessoa_id" → a coluna em SQL */
const coluna = (nome: string) => nome.replace(/->>(\w+)$/, "->>'$1'")
const OPERADOR: Record<string, string> = { eq: '=', gte: '>=', lt: '<', imatch: '~*' }
/** "a,and(b,c),d.imatch."x,y"" → as partes: a vírgula dentro de parênteses ou de aspas não separa */
function partes(texto: string): string[] {
  const lista = ['']
  let fundo = 0
  let aspas = false
  for (let i = 0; i < texto.length; i++) {
    const l = texto[i]
    if (aspas && l === '\\') lista[lista.length - 1] += l + texto[++i]
    else if (l === ',' && fundo === 0 && !aspas) lista.push('')
    else {
      if (l === '"') aspas = !aspas
      if (!aspas && l === '(') fundo++
      if (!aspas && l === ')') fundo--
      lista[lista.length - 1] += l
    }
  }
  return lista
}
/** Uma condição: "in.(a,b)", "lt.30", "not.is.null", 'imatch."j[oó]"' (dentro do or, o valor vem entre aspas, com a barra dobrada) */
function condicao(nome: string, resto: string): string {
  if (resto === 'not.is.null') return `${coluna(nome)} is not null`
  const [, operador, valor] = /^(\w+)\.([\s\S]*)$/.exec(resto)!
  if (operador === 'in') return `${coluna(nome)}::text in (${valor.slice(1, -1).split(',').map(literal).join(', ')})`
  if (!OPERADOR[operador]) throw new Error(`o servidor de mentira não conhece o operador ${operador}`)
  const limpo = /^".*"$/s.test(valor) ? valor.slice(1, -1).replace(/\\(.)/gs, '$1') : valor
  return `${coluna(nome)} ${OPERADOR[operador]} ${literal(limpo)}`
}
/** "(a.in.(1,2),and(b.eq.1,c.lt.2))" → o SQL, com o que estiver dentro */
const juntas = (texto: string, com: 'and' | 'or'): string =>
  `(${partes(texto.slice(1, -1))
    .map((p) => {
      const dentro = /^(and|or)(\(.*\))$/s.exec(p)
      return dentro ? juntas(dentro[2], dentro[1] as 'and' | 'or') : condicao(p.slice(0, p.indexOf('.')), p.slice(p.indexOf('.') + 1))
    })
    .join(` ${com} `)})`
/** Um campo do select: "nome:titulo", "pessoa:pessoas!chave(nome)" (a pessoa do registro) e "associados(id)" (os que são da pessoa) */
function campo(c: string): string {
  const [, apelido, tabela, dentro] = /^(?:(\w+):)?(\w+)(?:!\w+)?(?:\((\w+)\))?$/.exec(c)!
  if (!dentro) return apelido ? `${tabela} as ${apelido}` : tabela
  return apelido
    ? `(select jsonb_build_object('${dentro}', x.${dentro}) from public.${tabela} x where x.id = t.pessoa_id) as ${apelido}`
    : `(select coalesce(jsonb_agg(jsonb_build_object('${dentro}', x.${dentro})), '[]') from public.${tabela} x where x.pessoa_id = t.id) as ${tabela}`
}

async function servidor(alvo: string | URL | Request): Promise<Response> {
  const url = new URL(typeof alvo === 'string' || alvo instanceof URL ? alvo : alvo.url)
  enderecos.push(url.href)
  const tabela = url.pathname.split('/').at(-1)!
  const onde: string[] = []
  let campos = '*'
  let final = ''
  for (const [nome, valor] of url.searchParams) {
    if (nome === 'select') campos = partes(valor).map(campo).join(', ')
    else if (nome === 'order') final = ` order by ${valor.replace('.', ' ')}${final}`
    else if (nome === 'limit') final += ` limit ${Number(valor)}`
    else if (nome === 'or') onde.push(juntas(valor, 'or'))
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
  // só o que este teste escreve; os dele vão de 1 a 6, e os de cada teste, depois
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

  await db.exec(`select setval(pg_get_serial_sequence('public.auditoria', 'id'), 1000)`)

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
// o que cada teste registrou sai; as pessoas e as igrejas de mentira ficam
afterEach(() => db.exec('delete from public.auditoria where id > 1000'))

const buscar = async (texto: string, desde: string | null = null, quem = 'presidencia'): Promise<RegistroLido[]> => {
  conta = contas[quem]
  const r = await m.listarAuditoria({ texto, desde, vePessoas: quem !== 'administrador' })(null)
  assert.equal(r.erro, null)
  return r.dados!.itens
}
/** a busca até o fim, como quem toca em "Carregar mais" */
const tudo = async (texto: string, quem = 'presidencia'): Promise<RegistroLido[]> => {
  conta = contas[quem]
  const parte = m.listarAuditoria({ texto, desde: null, vePessoas: quem !== 'administrador' })
  const lista: RegistroLido[] = []
  for (let mais = true; mais; ) {
    const r = await parte(lista.at(-1) ?? null)
    assert.equal(r.erro, null)
    lista.push(...r.dados!.itens)
    mais = r.dados!.temMais
  }
  return lista
}
const todos = async (texto: string) => (await tudo(texto)).map((r) => r.id)
/** mais um registro: criado, ou mudado quando há o antes */
const registro = async (tabela: string, depois: object, antes?: object, id: string | null = null): Promise<number> =>
  (await db.query<{ id: number }>(
    `insert into public.auditoria (tabela, registro_id, operacao, dados_antes, dados_depois, ocorrido_em) values ($1, $2, $3, $4, $5, '2026-12-17T14:00:00Z') returning id::int`,
    [tabela, id, antes ? 'UPDATE' : 'INSERT', antes ? JSON.stringify(antes) : null, JSON.stringify(depois)],
  )).rows[0].id
/** grava direto, sem as regras de cada tabela nem o registro da auditoria: aqui só interessa a busca */
async function semRegras<T>(fazer: () => Promise<T>): Promise<T> {
  await db.exec('set session_replication_role = replica')
  try {
    return await fazer()
  } finally {
    await db.exec('set session_replication_role = origin')
  }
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

test('por pessoa e por igreja: todo registro que mostra o nome é achado por ele, em qualquer ligação, no antes ou no depois', async () => {
  const id = async (sql: string, ...valores: unknown[]) => (await semRegras(() => db.query<{ id: string }>(`${sql} returning id`, valores))).rows[0].id
  const zaqueu = await id(`insert into public.pessoas (nome) values ('Zaqueu Teste Único')`)
  const farol = await id(`insert into public.igrejas (nome) values ('Igreja Farol Único')`)
  const DE: Record<string, [string, string]> = {
    pessoas: ['zaqueu', zaqueu],
    associados: ['zaqueu', await id(`insert into public.associados (pessoa_id, numero_registro, forma_admissao) values ($1, 9001, 'cadastro_inicial')`, zaqueu)],
    pedidos_associacao: ['zaqueu', await id(`insert into public.pedidos_associacao (pessoa_id) values ($1)`, zaqueu)],
    igrejas: ['farol', farol],
  }

  // as ligações e os nomes escritos que a tela mostra, do jeito que o banco os tem
  const { rows } = await db.query<{ tabela: string; coluna: string }>(`
    select c.relname::text as tabela, a.attname::text as coluna
      from pg_trigger g join pg_class c on c.oid = g.tgrelid join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
     where g.tgname = 'registrar_auditoria' order by 1, a.attnum`)
  const espero: Record<string, number[]> = { zaqueu: [], farol: [] }
  const onde: Record<number, string> = {}
  const novo = async (nome: string, tabela: string, coluna: string, valor: unknown) => {
    for (const [lado, dados] of [['depois', [{ [coluna]: valor }]], ['antes', [{ [coluna]: null }, { [coluna]: valor }]]] as const) {
      const r = await registro(tabela, ...(dados as [object, object?]))
      espero[nome].push(r)
      onde[r] = `${tabela}.${coluna}, no ${lado}`
    }
  }
  let ligacoes = 0
  for (const { tabela, coluna } of rows) {
    const alvo = DE[m.ligacaoDe(tabela, coluna) ?? '']
    if (alvo) {
      ligacoes++
      await novo(alvo[0], tabela, coluna, alvo[1])
    }
    if (m.NOMES_ESCRITOS.includes(coluna) && !m.escondido(tabela, coluna)) {
      await novo('zaqueu', tabela, coluna, 'Pr. Zaqueu Teste')
      await novo('farol', tabela, coluna, 'Igreja Farol')
    }
  }
  assert.ok(ligacoes >= 60, `o banco tem ${ligacoes} ligações à vista com pessoa e igreja`)
  espero.zaqueu.push(await registro('pessoas', {}, undefined, zaqueu))
  espero.farol.push(await registro('igrejas', {}, undefined, farol))

  for (const [nome, ids] of Object.entries(espero)) {
    const achados = await todos(nome)
    assert.deepEqual(ids.filter((i) => !achados.includes(i)).map((i) => onde[i] ?? 'a ficha'), [], `a busca “${nome}” não traz`)
    assert.deepEqual(achados, ids.reverse(), `“${nome}”: do mais novo ao mais antigo, sem repetir e sem nada de outra pessoa`)
  }
})

test('o endereço do pedido não passa do limite, com 50 nomes achados e a busca mais comprida; as partes se juntam na ordem', async () => {
  const nome = 'Ãõéíú Çaãoê Ãõéíú Çaãoê Ãõéíú Çaãoê Ãõéíú Çaãoê Ãõéíú Çaãoê X'.slice(0, m.MAIOR_BUSCA)
  const { rows } = await semRegras(async () => {
    await db.query('insert into public.igrejas (nome) select $1 || g from generate_series(1, 50) g', [nome])
    return db.query<{ id: string }>('insert into public.pessoas (nome) select $1 || g from generate_series(1, 50) g returning id', [nome])
  })
  const ligacoes = [['cobrancas', 'pessoa_id'], ['avisos', 'autor_id'], ['eventos', 'responsavel_id'], ['emprestimos', 'solicitante_id'], ['encontro_pauta', 'desligamento_pessoa_id']]
  const ids: number[] = []
  for (const [i, p] of rows.entries()) {
    const [tabela, coluna] = ligacoes[i % 5]
    ids.unshift(await registro(tabela, { [coluna]: p.id, titulo: i % 3 ? 'Outra coisa' : nome }))
  }
  enderecos = []
  assert.deepEqual(await todos(nome), ids)
  assert.ok(enderecos.length > 3, 'a busca se repartiu em mais de um pedido')
  assert.deepEqual(enderecos.map((e) => e.length).filter((t) => t > 8000), [])
})

test('o que o campo sugere cabe na busca', () => {
  assert.deepEqual([...m.MODULOS_DA_AUDITORIA, ...Object.values(m.AREAS).map((a) => a.nome)].filter((n) => n.length > m.MAIOR_BUSCA), [])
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

test('por assunto: o dado e o código que a própria frase mostra também se acham, e só nos registros que os têm', async () => {
  const antes = await numeros('')
  const novos = [
    await registro('pessoas', { nome: 'Alguém', telefone: '94999990000' }),
    await registro('pessoas', { nome: 'Alguém', telefone: null }),
    await registro('pessoas', { nome: 'Alguém', telefone: null }, { nome: 'Alguém', telefone: '94999990000' }),
    await registro('config_assembleias', { prazo_pedido_age_dias: 45 }, { prazo_pedido_age_dias: 30 }),
    await registro('perfis_acesso', { perfil: 'tesouraria', motivo: 'Cobre as férias' }),
    await registro('associados', { jubilado: false }),
    await registro('associados', { jubilado: true }, { jubilado: false }),
    await registro('lancamentos', { tipo: 'saida', descricao: 'Água' }),
    await registro('emprestimos', { evento_id: pessoas.ministro }),
  ]
  const [telefone, semTelefone, tirouTelefone, prazo, perfil, naoJubilado, jubilou, despesa, reserva] = novos
  const so = async (texto: string) => (await numeros(texto)).filter((id) => !antes.includes(id))
  assert.deepEqual(await so('telefone'), [tirouTelefone, telefone], `sem o ${semTelefone}, que não tem telefone`)
  assert.deepEqual(await so('prazo do pedido de assembleia'), [prazo])
  assert.deepEqual(await so('prazo'), [prazo])
  assert.deepEqual(await so('motivo'), [perfil])
  assert.deepEqual(await so('perfil tesouraria'), [perfil])
  assert.deepEqual(await so('perfil secretaria'), [])
  assert.deepEqual(await numeros('perfil secretaria'), [1])
  assert.deepEqual(await so('jubilado'), [jubilou], `sem o ${naoJubilado}, que não é`)
  assert.deepEqual(await so('despesa'), [despesa])
  assert.deepEqual(await so('reserva'), [reserva])
})

test('a área de frase que muda com o tipo se acha por qualquer um dos nomes dela', () => {
  for (const [tabela, a] of Object.entries(m.AREAS)) {
    if (typeof a.coisa === 'string') continue
    for (const tipo of [undefined, 'saida', 'anual', 'inscricao', 'projeto', 'recado']) {
      for (const evento_id of [undefined, 'x']) {
        const palavra = a.coisa({ tipo, evento_id }).split(/[^\p{L}]/u)[1]
        assert.ok(m.areasDoAssunto(palavra).includes(tabela), `“${palavra}” não acha ${tabela}`)
      }
    }
  }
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

test('quem não lê o cadastro das pessoas vê que o dado existe, e não o valor: na criação, no antes e no depois; nem o acha pela busca', async () => {
  const { rows } = await db.query<{ tabela: string; coluna: string; tipo: string }>(`
    select c.relname::text as tabela, a.attname::text as coluna, format_type(a.atttypid, null) as tipo
      from pg_trigger g join pg_class c on c.oid = g.tgrelid join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
     where g.tgname = 'registrar_auditoria' order by 1, a.attnum`)
  const textos = rows.filter((c) => ['text', 'text[]'].includes(c.tipo) && !m.escondido(c.tabela, c.coluna) && !m.codigosDe(c.tabela, c.coluna) && !m.ARQUIVOS.has(c.coluna))
  const livre = (c: { tabela: string; coluna: string }) => m.SEM_DADO_DE_PESSOA.has(c.tabela) || m.SEM_DADO_DE_PESSOA.has(`${c.tabela}.${c.coluna}`)
  assert.ok(textos.filter((c) => !livre(c)).length > 80, 'o texto novo nasce protegido: só fica à vista o que está na lista')
  assert.deepEqual(
    rows.filter((c) => m.SEM_DADO_DE_PESSOA.has(c.tabela) && ['pessoas', 'associados', 'pedidos_associacao'].includes(m.ligacaoDe(c.tabela, c.coluna) ?? '')).map((c) => `${c.tabela}.${c.coluna}`),
    [],
    'a área inteira só fica à vista quando não se liga a pessoa nenhuma',
  )
  const deQuem = new Map<number, { tabela: string; coluna: string }>()
  for (const c of textos) {
    const [um, dois] = ['Segredo Um', 'Segredo Dois'].map((v) => (c.tipo === 'text[]' ? [v] : v))
    deQuem.set(await registro(c.tabela, { [c.coluna]: um }), c)
    deQuem.set(await registro(c.tabela, { [c.coluna]: dois }, { [c.coluna]: um }), c)
  }
  const semMudar = await registro('igrejas', { nomes_conhecidos: ['Segredo'], telefone: '94999990000', membros: 2 }, { nomes_conhecidos: ['Segredo'], telefone: '94999990000', membros: 1 })
  const numero = await registro('associados', { numero_registro: 4321, jubilado: true }, { numero_registro: 4320, jubilado: false })

  const vistos = await tudo('', 'administrador')
  for (const r of vistos) {
    const c = deQuem.get(r.id)
    if (!c) continue
    assert.equal(JSON.stringify([r.dados_antes, r.dados_depois]).includes('Segredo'), livre(c), `${c.tabela}.${c.coluna}`)
    if (livre(c)) continue
    assert.deepEqual([r.dados_antes?.[c.coluna], r.dados_depois?.[c.coluna]], r.operacao === 'INSERT' ? [undefined, '(protegido)'] : ['(protegido)', '(protegido — alterado)'])
  }
  const igual = vistos.find((r) => r.id === semMudar)!
  assert.deepEqual([igual.dados_antes, igual.dados_depois], [1, 2].map((membros) => ({ nomes_conhecidos: '(protegido)', telefone: '(protegido)', membros })), 'o que não mudou não aparece como mudado')
  const doNumero = vistos.find((r) => r.id === numero)!
  assert.deepEqual([doNumero.dados_antes, doNumero.dados_depois], [{ numero_registro: '(protegido)', jubilado: false }, { numero_registro: '(protegido — alterado)', jubilado: true }])

  const achados = (await tudo('segredo', 'administrador')).map((r) => deQuem.get(r.id)!)
  assert.ok(achados.length > 0 && achados.every(livre), 'a busca não confirma o que a tela esconde')
  assert.equal((await tudo('segredo', 'presidencia')).length, textos.filter((c) => m.NOMES_ESCRITOS.includes(c.coluna)).length * 2 + 1, 'quem lê o cadastro acha e vê tudo')
})

test('muitos nomes com o mesmo pedaço: a busca por assunto continua, com o aviso de que falta parte', async () => {
  await semRegras(() => db.exec(`insert into public.pessoas (nome) select 'Financeiro de Mentira ' || g from generate_series(1, 51) g`))
  conta = contas.presidencia
  const r = await m.listarAuditoria({ texto: 'financeiro', desde: null, vePessoas: true })(null)
  assert.equal(r.erro, null)
  assert.match(r.dados!.aviso ?? '', /Muitos nomes têm “financeiro”.*[Ee]screva mais/)
  assert.ok([5, 3].every((id) => r.dados!.itens.some((i) => i.id === id)), 'o assunto continua achando')
  const poucos = await m.listarAuditoria({ texto: 'rute', desde: null, vePessoas: true })(null)
  assert.equal(poucos.dados!.aviso ?? null, null)
})

test('as duas contas leem, sem erro do banco, a tabela de onde vem cada nome', async () => {
  for (const tabela of new Set(Object.values(m.LIGACOES))) {
    const coluna = Object.keys(m.LIGACOES).find((c) => m.LIGACOES[c] === tabela)!
    const [deQuem, so] = coluna.includes('.') ? coluna.split('.') : ['credencial_modelos', coluna]
    await db.query(`insert into public.auditoria (tabela, operacao, dados_depois) values ($1, 'INSERT', $2)`, [deQuem, JSON.stringify({ [so]: pessoas.ministro })])
    for (const papel of ['presidencia', 'administrador']) assert.ok((await buscar('', null, papel)).length > 0, `${papel} · ${tabela}`)
  }
})
