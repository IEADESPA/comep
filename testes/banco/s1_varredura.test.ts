// S1 (#82): uma guarda contra a volta das igrejas abertas. Rodar: npm test
//
// A regra do presidente (25/11/2026) entrou na 20261207120000 (o #73): a conta comum, o ministro de outra igreja e
// quem não é da igreja leem dela só o que o site mostra (o nome, a sigla, o bairro e a denominação); a ficha inteira,
// só a secretaria, a presidência e o ministro daquela igreja (antes_da_reuniao.test.ts testa cada caso).
//
// O que esta varredura cobre: a cada npm test, como cada um que NÃO é da igreja A, ela lê toda tabela e visão de
// `public` (só as colunas que o papel alcança) e chama as funções de `public` que ele executa com argumentos de teste:
// a função sem argumento e a que recebe o id da igreja A ou o de quem a preside (o texto vai como a sigla da igreja;
// o jsonb, com as chaves id, igreja_id e p_id; o número, 1; a data, hoje). Nas respostas, procura os dados que só a
// ficha tem (o CNPJ, o endereço, o CEP, o telefone, o e-mail, o nome de quem preside, o site e a convenção; o CNPJ e o
// CEP também com a pontuação). A tabela ou a visão nova que mostrar a ficha, e a função desse formato, quebram aqui.
//
// O que ela NÃO vê: a função que só responde a outro argumento (uma busca por texto, o id de um vínculo, uma página,
// outra chave no jsonb) ou que devolve o dado noutro formato (o telefone com pontuação, codificado). Função nova que
// devolve dado de igreja continua precisando do teste dela.
//
// O controle: o ministro da igreja A, que pode ver, acha a ficha inteira pela mesma varredura; e cada papel tem de ter
// lido a lista pública e um mínimo de funções tem de responder. Sem isso, o teste passaria por não enxergar nada.
// Vermelho provado em 10/12/2026 contra o banco de antes da 20261207120000.
//
// Cada chamada roda num ponto de salvamento desfeito em seguida: nada do que a função grava fica para a próxima. A
// função com argumento uuid é chamada duas vezes: com a igreja A e com quem preside a igreja A; a que recusa os
// argumentos não conta. Se um dia a ficha tiver de abrir a mais alguém, é decisão do presidente: mude a regra e aqui.

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { criarBanco, criarUsuario, darPerfil, hojeEmBelem } from './ambiente.ts'

// CNPJ fictício com os dígitos certos (gerado pela regra da Receita, sem ligação com ninguém)
function cnpjFicticio(base: string): string {
  const v = base.split('').map((c) => c.charCodeAt(0) - 48)
  const dv = (pesos: number[]) => {
    const soma = pesos.reduce((s, p, i) => s + v[i] * p, 0)
    return soma % 11 < 2 ? 0 : 11 - (soma % 11)
  }
  v.push(dv([5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]))
  v.push(dv([6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]))
  return base + v.slice(12).join('')
}

/** A ficha da igreja A: cada valor só existe nela, para a varredura reconhecer onde ele aparece. */
const FICHA_A = {
  cnpj: cnpjFicticio('113355770001'),
  endereco: 'Rua da Varredura S1, 77',
  cep: '68512377',
  telefone: '94912340077',
  email: 'varredura.s1@igreja.exemplo',
  presidente_nome: 'Presidente da Varredura S1',
  site: 'https://varredura-s1.igreja.exemplo',
  convencao: 'Convenção da Varredura S1',
}
const MARCAS = Object.values(FICHA_A)
/** As mesmas, como um relatório ou um recibo as escreveria (o CNPJ e o CEP com a pontuação). */
const MARCAS_FORMATADAS = [
  FICHA_A.cnpj.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5'),
  FICHA_A.cep.replace(/^(\d{5})(\d{3})$/, '$1-$2'),
]

/** Onde a varredura achou dados da ficha (a tabela, a visão ou a função) e quais. */
type Achado = { onde: string; marcas: string[] }

describe('S1 (#82): as tabelas, as visões e as funções varridas não abrem a ficha da igreja a quem não é dela', () => {
  let db: PGlite
  let igrejaA: string
  let pessoaDoPastorA: string
  const quem: Record<string, string | null> = {}

  const um = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]
  const pessoaDe = async (usuario: string) => (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [usuario])).id

  /** Um ministro associado (com login), ligado à igreja; os perfis vêm pelos gatilhos. */
  async function ministro(email: string, nome: string, igreja: string, presidente = false) {
    const usuario = await criarUsuario(db, email, nome)
    const pessoa = await pessoaDe(usuario)
    await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [pessoa])
    await db.query('insert into public.vinculos_igreja (pessoa_id, igreja_id, pastor_presidente) values ($1, $2, $3)', [pessoa, igreja, presidente])
    return usuario
  }

  /** O valor de teste de cada tipo de argumento (o que não está aqui vai nulo). */
  function argumento(tipo: string, uuid: string): unknown {
    switch (tipo) {
      case 'uuid': return uuid
      case 'uuid[]': return [uuid]
      case 'text': return 'IVS'
      case 'text[]': return ['IVS']
      case 'jsonb': case 'json': return JSON.stringify({ id: uuid, igreja_id: uuid, p_id: uuid })
      case 'integer': case 'bigint': case 'smallint': case 'numeric': return 1
      case 'boolean': return true
      case 'date': return hojeEmBelem()
      default: return null
    }
  }

  /**
   * Lê, como `usuario` (null = o visitante), toda tabela e visão de `public` e chama toda função de `public` que ele
   * pode executar; devolve onde apareceu algum dado da ficha da igreja A e o que respondeu (sem erro).
   */
  async function varrer(usuario: string | null): Promise<{ achados: Achado[]; responderam: Set<string> }> {
    const papel = usuario ? 'authenticated' : 'anon'
    const relacoes = (
      await db.query<{ nome: string; colunas: string[] }>(
        `select quote_ident(c.relname) as nome,
                array_agg(quote_ident(a.attname) order by a.attnum) as colunas
         from pg_class c
         join pg_namespace n on n.oid = c.relnamespace
         join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
         where n.nspname = 'public' and c.relkind in ('r', 'v', 'm', 'p')
           and has_column_privilege($1, c.oid, a.attnum, 'select')
         group by c.relname order by c.relname`,
        [papel],
      )
    ).rows
    const funcoes = (
      await db.query<{ nome: string; tipos: string[] }>(
        `select quote_ident(p.proname) as nome, array(select format_type(t, null) from unnest(p.proargtypes) t) as tipos
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public' and p.prokind = 'f'
           and has_function_privilege($1, p.oid, 'execute')
           and p.prorettype <> 'trigger'::regtype
         order by p.proname, p.oid`,
        [papel],
      )
    ).rows

    const consultas: { onde: string; sql: string; params: unknown[] }[] = []
    for (const r of relacoes) consultas.push({ onde: `tabela/visão ${r.nome}`, sql: `select ${r.colunas.join(', ')} from public.${r.nome}`, params: [] })
    for (const f of funcoes) {
      const lugares = f.tipos.map((t, i) => `$${i + 1}::${t}`).join(', ')
      const sql = `select x::text as r from (select public.${f.nome}(${lugares}) as x) s`
      // a igreja A em todos os uuid; depois, quem preside a igreja A (as funções que recebem a pessoa)
      for (const alvo of [igrejaA, pessoaDoPastorA]) {
        consultas.push({ onde: `função ${f.nome}(${f.tipos.join(', ')})`, sql, params: f.tipos.map((t) => argumento(t, alvo)) })
        if (!f.tipos.includes('uuid') && !f.tipos.includes('uuid[]') && !f.tipos.includes('jsonb')) break
      }
    }

    const achados: Achado[] = []
    const responderam = new Set<string>()
    await db.exec('begin')
    try {
      await db.query("select set_config('request.jwt.claim.sub', $1, true)", [usuario ?? ''])
      await db.exec(`set local role ${papel}`)
      for (const c of consultas) {
        await db.exec('savepoint varredura')
        try {
          const texto = JSON.stringify((await db.query(c.sql, c.params)).rows)
          responderam.add(c.onde)
          const marcas = [...MARCAS, ...MARCAS_FORMATADAS].filter((m) => texto.includes(m))
          if (marcas.length && !achados.some((a) => a.onde === c.onde)) achados.push({ onde: c.onde, marcas })
        } catch {
          // a função recusou os argumentos ou a pessoa (sem permissão, não encontrado, fora do formato): não conta
        } finally {
          await db.exec('rollback to savepoint varredura')
        }
      }
    } finally {
      await db.exec('rollback')
    }
    return { achados, responderam }
  }

  before(async () => {
    db = await criarBanco()
    const denominacao = (await um<{ id: string }>("insert into public.denominacoes (nome) values ('Denominação da Varredura (fictícia)') returning id")).id
    const bairro = (await um<{ id: string }>("insert into public.bairros (nome) values ('Bairro da Varredura (fictício)') returning id")).id
    igrejaA = (
      await um<{ id: string }>(
        `insert into public.igrejas (nome, sigla, denominacao_id, bairro_id, natureza_juridica, membros,
                                     cnpj, endereco, cep, telefone, email, presidente_nome, site, convencao)
         values ('Igreja A da Varredura (fictícia)', 'IVS', $1, $2, 'organizacao_religiosa', 80, $3, $4, $5, $6, $7, $8, $9, $10)
         returning id`,
        [denominacao, bairro, FICHA_A.cnpj, FICHA_A.endereco, FICHA_A.cep, FICHA_A.telefone, FICHA_A.email, FICHA_A.presidente_nome, FICHA_A.site, FICHA_A.convencao],
      )
    ).id
    const igrejaB = (
      await um<{ id: string }>(
        `insert into public.igrejas (nome, sigla, denominacao_id, bairro_id, natureza_juridica, cnpj, telefone)
         values ('Igreja B da Varredura (fictícia)', 'IVB', $1, $2, 'organizacao_religiosa', $3, '94900000099') returning id`,
        [denominacao, bairro, cnpjFicticio('113355770002')],
      )
    ).id

    const pastorA = await ministro('pastor.a@varredura.local', 'Presidente da Igreja A Fictício', igrejaA, true)
    pessoaDoPastorA = await pessoaDe(pastorA)
    quem.ministroA = await ministro('ministro.a@varredura.local', 'Ministro da Igreja A Fictício', igrejaA)
    quem.ministroB = await ministro('ministro.b@varredura.local', 'Ministro da Igreja B Fictício', igrejaB)
    quem.presidenteB = await ministro('presidente.b@varredura.local', 'Presidente da Igreja B Fictício', igrejaB, true)
    quem.exMinistroA = await ministro('ex.a@varredura.local', 'Ex-ministro da Igreja A Fictício', igrejaA)
    await db.query("update public.vinculos_igreja set inicio = '2020-01-01', fim = current_date - 1 where pessoa_id = $1", [await pessoaDe(quem.exMinistroA)])
    quem.arquivadoA = await ministro('arquivado.a@varredura.local', 'Vínculo Arquivado na Igreja A Fictício', igrejaA)
    await db.query('update public.vinculos_igreja set arquivado_em = now() where pessoa_id = $1', [await pessoaDe(quem.arquivadoA)])
    quem.comum = await criarUsuario(db, 'comum@varredura.local', 'Conta Comum Fictícia')
    for (const perfil of ['tesouraria', 'conselho_fiscal']) {
      quem[perfil] = await criarUsuario(db, `${perfil}@varredura.local`, `Perfil ${perfil} Fictício`)
      await darPerfil(db, quem[perfil] as string, perfil)
    }
    quem.visitante = null
  })

  it('o controle: o ministro da igreja A, que pode ver, acha a ficha inteira pela mesma varredura', async () => {
    const { achados } = await varrer(quem.ministroA)
    const ficha = achados.find((a) => a.onde.startsWith('função fichas_das_igrejas('))
    assert.ok(ficha, `a varredura não achou a ficha por fichas_das_igrejas: ${JSON.stringify(achados)}`)
    assert.deepEqual(ficha.marcas, MARCAS)
  })

  const naoSaoDaIgrejaA: [string, string][] = [
    ['comum', 'a conta comum (só o login)'],
    ['ministroB', 'o ministro de outra igreja'],
    ['presidenteB', 'quem preside outra igreja'],
    ['exMinistroA', 'quem saiu da igreja A'],
    ['arquivadoA', 'quem tem o vínculo arquivado na igreja A'],
    ['tesouraria', 'a tesouraria'],
    ['conselho_fiscal', 'o Conselho Fiscal'],
    ['visitante', 'o visitante (sem login)'],
  ]
  for (const [nome, descricao] of naoSaoDaIgrejaA) {
    it(`${descricao}: as tabelas, as visões e as funções varridas não entregam a ficha da igreja A`, async () => {
      const { achados, responderam } = await varrer(quem[nome])
      assert.deepEqual(achados, [], `${descricao} lê dados da ficha da igreja A`)
      // a varredura chegou lá: o logado leu as colunas públicas da tabela; o visitante, a lista do site
      const prova = quem[nome] ? 'tabela/visão igrejas' : 'função igrejas_publicas()'
      assert.ok(responderam.has(prova), `${descricao}: a varredura não leu ${prova}`)
      // e as funções responderam: em 10/12/2026, de 35 a 56 para quem tem login e 10 para o visitante. Se cair muito,
      // os argumentos de teste deixaram de servir (todas recusam) e a varredura ficou cega: ajuste o `argumento`.
      const funcoes = [...responderam].filter((o) => o.startsWith('função ')).length
      const piso = quem[nome] ? 25 : 5
      assert.ok(funcoes >= piso, `${descricao}: só ${funcoes} funções responderam (o piso é ${piso})`)
    })
  }
})
