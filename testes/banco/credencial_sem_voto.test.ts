// A credencial sem frases de voto e com o título suspenso (issue #163, 15/12/2026; PROJETO.md, 4.2 e 4.5), no banco:
// a lista da secretaria passa a dizer quem está com o título suspenso pela igreja, como os dados da credencial e a
// consulta pública já diziam; o motivo não sai em nenhuma delas; e nenhuma função da credencial devolve frase de voto.
// Dados fictícios. Rodar: npm test
import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

const SEM_PERMISSAO = '42501'
const MOTIVO = 'Motivo fictício da suspensão, que só o COMEP lê.'
const FALA_DE_VOTO = /(?<![\p{L}_])(vot|elei|eleg|inelej|inelegí|apt[oa]s?(?!\p{L})|inapt)/iu

type Linha = Record<string, unknown> & { nome: string }

describe('a credencial no banco: o título suspenso na lista, sem o motivo e sem frase de voto', () => {
  let db: PGlite
  let secretaria: string
  let presidencia: string
  let tesouraria: string
  let ministro: string
  let suspenso: string
  let readequado: string
  let comum: string

  const chamar = (quem: string | null, sql: string, params: unknown[] = []) => como(db, quem, () => db.query(sql, params))
  const valor = async <T>(quem: string | null, sql: string, params: unknown[] = []) => ((await chamar(quem, sql, params)).rows[0] as { v: T }).v
  const id = async (sql: string, params: unknown[] = []) => (await db.query<{ id: string }>(sql, params)).rows[0].id

  const lista = (quem: string) => valor<{ credenciais: Linha[] }>(quem, 'select public.lista_credenciais() as v')
  const dados = (quem: string, pessoas: string[]) =>
    valor<{ credenciais: Linha[] }>(quem, 'select public.dados_credenciais($1::uuid[]) as v', [pessoas])
  const validar = async (pessoa: string) => {
    const codigo = (await dados(secretaria, [pessoa])).credenciais[0].codigo
    return valor<Record<string, unknown>>(null, 'select public.validar_credencial($1) as v', [codigo])
  }
  const suspensos = async () => (await lista(secretaria)).credenciais.filter((l) => l.titulo_suspenso === true).map((l) => l.nome)

  async function associado(nome: string, igreja: string, usuario?: string) {
    const pessoa = usuario
      ? await id('select id from public.pessoas where usuario_id = $1', [usuario])
      : await id('insert into public.pessoas (nome) values ($1) returning id', [nome])
    await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [pessoa])
    await db.query("insert into public.vinculos_igreja (pessoa_id, igreja_id, funcao) values ($1, $2, 'Dirigente')", [pessoa, igreja])
    await db.query(
      "insert into public.titulos_pessoa (pessoa_id, titulo_id, desde) select $1, id, '2020-01-01' from public.titulos_ministeriais where nome = 'Evangelista'",
      [pessoa],
    )
    return pessoa
  }

  before(async () => {
    db = await criarBanco()
    secretaria = await criarUsuario(db, 'secretaria@teste.local', 'Secretaria de Teste')
    presidencia = await criarUsuario(db, 'presidencia@teste.local', 'Presidência de Teste')
    tesouraria = await criarUsuario(db, 'tesouraria@teste.local', 'Tesouraria de Teste')
    ministro = await criarUsuario(db, 'ministro@teste.local', 'Ministro Suspenso Fictício')
    await darPerfil(db, secretaria, 'secretaria')
    await darPerfil(db, presidencia, 'presidencia')
    await darPerfil(db, tesouraria, 'tesouraria')
    const regular = await id("insert into public.igrejas (nome, sigla) values ('Igreja Fictícia', 'IF') returning id")
    const semRegistro = await id("insert into public.igrejas (nome, sigla, cadastro) values ('Igreja Sem Registro Fictícia', 'ISR', 'sem_registro') returning id")
    await db.query('update public.igrejas set ativada_em = current_date - 10 where id = $1', [semRegistro])
    suspenso = await associado('Ministro Suspenso Fictício', regular, ministro)
    readequado = await associado('Readequado Fictício', semRegistro)
    comum = await associado('Comum Fictício', regular)
    const quemPreside = await id("insert into public.pessoas (nome) values ('Presidente da Igreja Fictício') returning id")
    // a suspensão, como a função da igreja a grava: no título, sem o motivo; o motivo, só na mudança
    const titulo = await id('update public.titulos_pessoa set suspenso_em = now(), suspenso_por = $2 where pessoa_id = $1 returning id', [suspenso, quemPreside])
    await db.query(
      `insert into public.mudancas_igreja (igreja_id, pessoa_id, campo, antes, depois, titulo_pessoa_id, observacao, papel, feito_por)
       values ($1, $2, 'suspensao', 'Evangelista', 'suspenso pela igreja', $3, $4, 'preside', $5)`,
      [regular, suspenso, titulo, MOTIVO, quemPreside],
    )
  })

  it('a lista diz quem está com o título suspenso, e todos têm o campo', async () => {
    for (const quem of [secretaria, presidencia]) {
      const { credenciais } = await lista(quem)
      assert.deepEqual(Object.fromEntries(credenciais.map((l) => [l.nome, l.titulo_suspenso])), {
        'Comum Fictício': false,
        'Ministro Suspenso Fictício': true,
        'Readequado Fictício': false,
      })
    }
  })

  it('o resto da lista é o de antes: os mesmos campos, mais um', async () => {
    const { credenciais } = await lista(secretaria)
    assert.deepEqual(Object.keys(credenciais[0]).sort(), [
      'em_dia', 'igreja', 'igreja_id', 'modelo', 'modelo_id', 'nome', 'numero_registro', 'pendencias', 'pessoa_id', 'prazo_readequacao',
      'readequacao', 'titulo_suspenso', 'valida_ate',
    ])
  })

  it('a lista continua só da secretaria e da presidência', async () => {
    for (const quem of [ministro, tesouraria]) await assert.rejects(lista(quem), erroComCodigo(SEM_PERMISSAO))
    await assert.rejects(chamar(null, 'select public.lista_credenciais()'), erroComCodigo(SEM_PERMISSAO))
  })

  it('a suspensão sai como sim ou não, e o motivo não sai, para ninguém, em nenhuma das três', async () => {
    const respostas = {
      'a lista (secretaria)': (await lista(secretaria)).credenciais.find((l) => l.pessoa_id === suspenso)!,
      'os dados (o próprio)': (await dados(ministro, [suspenso])).credenciais[0],
      'os dados (secretaria)': (await dados(secretaria, [suspenso])).credenciais[0],
      'a consulta pública': await validar(suspenso),
    }
    for (const [nome, resposta] of Object.entries(respostas)) {
      assert.deepEqual(Object.keys(resposta).filter((k) => /suspen|motivo|observa/.test(k)), ['titulo_suspenso'], nome)
      assert.equal(resposta.titulo_suspenso, true, nome)
      assert.equal(resposta.titulo, nome.startsWith('a lista') ? undefined : 'Evangelista', nome)
      assert.ok(!JSON.stringify(resposta).includes(MOTIVO), nome)
    }
    // e o motivo também não se lê direto na tabela, nem pelo próprio, nem pela tesouraria, nem pelo visitante
    for (const quem of [ministro, tesouraria, null]) {
      await assert.rejects(chamar(quem, 'select observacao from public.mudancas_igreja'), erroComCodigo(SEM_PERMISSAO))
      await assert.rejects(chamar(quem, 'select public.suspensao_do_titulo($1)', [suspenso]), erroComCodigo(SEM_PERMISSAO))
    }
  })

  it('devolvido o título, a lista deixa de marcar', async () => {
    assert.deepEqual(await suspensos(), ['Ministro Suspenso Fictício'])
    await db.exec('begin')
    await db.query('update public.titulos_pessoa set suspenso_em = null, suspenso_por = null where pessoa_id = $1', [suspenso])
    assert.deepEqual(await suspensos(), [])
    await db.exec('rollback')
    assert.deepEqual(await suspensos(), ['Ministro Suspenso Fictício'])
  })

  it('nenhuma resposta da credencial fala de voto, em dia, em atraso ou em readequação', async () => {
    await db.query(
      `insert into public.cobrancas (pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor)
       select $1, extract(year from current_date - 60)::int, 'mensal', date_trunc('month', current_date - 60)::date, current_date - 40, 'nao_presidente', 20`,
      [comum],
    )
    assert.equal((await dados(secretaria, [comum])).credenciais[0].em_dia, false, 'o comum está em atraso')
    for (const pessoa of [suspenso, readequado, comum]) {
      assert.doesNotMatch(JSON.stringify(await dados(secretaria, [pessoa])), FALA_DE_VOTO)
      assert.doesNotMatch(JSON.stringify(await validar(pessoa)), FALA_DE_VOTO)
    }
    assert.doesNotMatch(JSON.stringify(await lista(secretaria)), FALA_DE_VOTO)
    assert.doesNotMatch(JSON.stringify(await valor(secretaria, 'select public.painel_modelos() as v')), FALA_DE_VOTO)
  })

  it('nem no texto das funções da credencial e dos modelos (as mensagens de erro)', async () => {
    const funcoes = await db.query<{ nome: string; texto: string }>(`
      select p.proname as nome, p.prosrc as texto
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname in ('public', 'interno') and p.proname ~ '(credencia|modelo|fim_mandato|novo_mandato|foto_publica)'`)
    assert.ok(funcoes.rows.length > 30, `${funcoes.rows.length} funções`)
    const achadas = funcoes.rows.filter((f) => FALA_DE_VOTO.test(f.texto.replace(/--.*$/gm, ''))).map((f) => f.nome)
    assert.deepEqual(achadas, [])
  })
})
