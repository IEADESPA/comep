// A revisão do portão dos ministros (27/11/2026), sobre a carga inicial:
//   - I3 e M5: nenhuma falha gasta número de registro. A pessoa que já tem número e a marca de pastor presidente que
//     ficou velha (a igreja ganhou presidente depois que o pedido foi para a AGO) travam ANTES de escrever, com a
//     mensagem da saída; e o número vem de um contador que volta junto com a falha (sem buraco na numeração).
//   - I2: na aprovação da reunião (o "Aprovar como associado"), o mesmo aviso de repetido do "Cadastrar ministro"
//     (decisão de 25/11/2026): quem já está no cadastro com o mesmo nome, e-mail ou telefone do candidato, fora ele.
//   - M3: a regra de regras_pedido (o aprovado sem a data da AGO só com o associado da carga inicial) tem teste.
// Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

const BLOQUEADO_PELO_BANCO = 'P0001'
const SEM_PERMISSAO = '42501'
const CARGA_FECHADA = /carga inicial terminou/
const ITENS = ['dados_pessoais', 'igreja_titulo', 'foto', 'comprovante']

type Parecido = { pessoa_id: string; nome: string; numero_registro: number | null; situacao: string; mesmo: string[] }

describe('A carga inicial: as correções do portão (27/11/2026)', () => {
  let db: PGlite
  let secretaria: string
  let presidencia: string
  let tesouraria: string
  let evangelista: string
  let igreja: string

  const chamar = (quem: string | null, sql: string, params: unknown[] = []) => como(db, quem, () => db.query(sql, params))
  const pessoaDe = async (usuario: string) =>
    (await db.query<{ id: string }>('select id from public.pessoas where usuario_id = $1', [usuario])).rows[0].id
  const novaIgreja = async (nome: string) =>
    (await db.query<{ id: string }>("insert into public.igrejas (nome, cadastro) values ($1, 'completo') returning id", [nome])).rows[0].id
  const rejeitaCom = (codigo: string, texto: RegExp) => (e: unknown) => erroComCodigo(codigo)(e) && texto.test((e as Error).message)
  const mudarFim = (data: string) => db.query('update public.config_carga_inicial set termina_em = $1::date', [data])

  /** Um candidato novo e o pedido dele (título Evangelista), já enviado. */
  async function pedidoEnviado(
    apelido: string,
    { nome = `Candidato ${apelido}`, telefone = null as string | null, igrejaDoPedido = igreja, presidente = false } = {},
  ) {
    const usuario = await criarUsuario(db, `${apelido}@teste.local`, nome)
    const pessoa = await pessoaDe(usuario)
    if (telefone) await db.query('update public.pessoas set telefone = $2 where id = $1', [pessoa, telefone])
    const r = await chamar(
      usuario,
      `insert into public.pedidos_associacao (pessoa_id, titulo_id, igreja_id, funcao, pastor_presidente,
         foto_caminho, comprovante_caminho, declara_principios_fe, declara_estatuto, consente_lgpd)
       values ($1, $2, $3, 'Pastor', $4, $5, $6, true, true, true) returning id`,
      [pessoa, evangelista, igrejaDoPedido, presidente, `pessoas/${pessoa}/foto-1.jpg`, `pessoas/${pessoa}/comprovante-1.pdf`],
    )
    return { usuario, pessoa, pedido: (r.rows[0] as { id: string }).id }
  }
  /** Os itens conferidos e o pedido mandado para a AGO (o aceite do diretor). */
  async function mandarParaAgo(pedido: string) {
    for (const item of ITENS) await chamar(secretaria, 'select public.conferir_item_pedido($1, $2, true, null)', [pedido, item])
    await chamar(secretaria, "update public.pedidos_associacao set situacao = 'aguardando_assembleia' where id = $1", [pedido])
  }
  const aprovarNaCarga = async (quem: string | null, pedido: string) =>
    (await chamar(quem, 'select public.aprovar_na_carga_inicial($1, null) as numero', [pedido])).rows[0] as { numero: number }
  /** Os números dados até agora: sem buraco, eles são 1, 2, 3... */
  const numeros = async () =>
    (await db.query<{ n: number }>('select numero_registro as n from public.associados order by numero_registro')).rows.map((r) => r.n)
  const semBuraco = async () => {
    const lista = await numeros()
    assert.deepEqual(lista, Array.from({ length: lista.length }, (_, i) => i + 1), 'a numeração não tem buraco')
  }
  const parecidosDoPedido = (quem: string | null, pedido: string) =>
    como(db, quem, () => db.query<Parecido>('select * from public.parecidos_do_pedido($1) order by nome', [pedido])).then((r) => r.rows)

  before(async () => {
    db = await criarBanco()
    secretaria = await criarUsuario(db, 'secretaria@teste.local', 'Secretária de Teste')
    presidencia = await criarUsuario(db, 'presidencia@teste.local', 'Presidência de Teste')
    tesouraria = await criarUsuario(db, 'tesouraria@teste.local', 'Tesouraria de Teste')
    await darPerfil(db, secretaria, 'secretaria')
    await darPerfil(db, presidencia, 'presidencia')
    await darPerfil(db, tesouraria, 'tesouraria')
    evangelista = (await db.query<{ id: string }>("select id from public.titulos_ministeriais where nome = 'Evangelista'")).rows[0].id
    igreja = await novaIgreja('Igreja Fictícia do Portão')
    await mudarFim('2999-12-31')
  })

  it('I3: a pessoa que já tem número trava antes, com a mensagem certa, e o número seguinte sai na ordem', async () => {
    const a = await pedidoEnviado('ja-numero-a')
    assert.equal((await aprovarNaCarga(secretaria, a.pedido)).numero, 1)

    // a pessoa do pedido já entrou no cadastro por outro caminho (aqui, pelo dono do banco)
    const e = await pedidoEnviado('ja-numero-e')
    await db.query("insert into public.associados (pessoa_id, forma_admissao) values ($1, 'cadastro_inicial')", [e.pessoa])
    for (let vez = 0; vez < 2; vez++)
      await assert.rejects(aprovarNaCarga(secretaria, e.pedido), rejeitaCom(BLOQUEADO_PELO_BANCO, /já é associad.*nº 2.*Já é associado/s))
    const itens = await db.query("select 1 from public.pedidos_associacao_itens where pedido_id = $1 and situacao = 'aprovado'", [e.pedido])
    assert.equal(itens.rows.length, 0, 'nada se gravou: os itens continuam como estavam')

    const f = await pedidoEnviado('ja-numero-f')
    assert.equal((await aprovarNaCarga(presidencia, f.pedido)).numero, 3, 'as duas tentativas recusadas não gastaram número')
    await semBuraco()
  })

  it('I3: a marca de pastor presidente que ficou velha na AGO trava antes, com a saída, e não gasta número', async () => {
    const igrejaP = await novaIgreja('Igreja Fictícia do Presidente')
    // B foi para a AGO com a marca, quando a igreja ainda não tinha presidente
    const b = await pedidoEnviado('marca-b', { igrejaDoPedido: igrejaP, presidente: true })
    await mandarParaAgo(b.pedido)
    // depois, C (também com a marca) foi aprovado primeiro: a igreja ganhou presidente
    const c = await pedidoEnviado('marca-c', { igrejaDoPedido: igrejaP, presidente: true })
    const nC = (await aprovarNaCarga(secretaria, c.pedido)).numero

    for (let vez = 0; vez < 2; vez++)
      await assert.rejects(
        aprovarNaCarga(secretaria, b.pedido),
        rejeitaCom(BLOQUEADO_PELO_BANCO, /já tem um presidente no COMEP.*Tirar a marca de presidente da igreja/s),
      )
    const d = await pedidoEnviado('marca-d')
    assert.equal((await aprovarNaCarga(secretaria, d.pedido)).numero, nC + 1)

    // a saída: tirar a marca e aprovar de novo
    await chamar(secretaria, 'update public.pedidos_associacao set pastor_presidente = false where id = $1', [b.pedido])
    assert.equal((await aprovarNaCarga(secretaria, b.pedido)).numero, nC + 2)
    await semBuraco()
  })

  it('M5: depois da data, o cadastro recusado (pelo "Cadastrar ministro" ou pela tabela) também não gasta número', async () => {
    const antes = await numeros()
    const x = await pedidoEnviado('depois-da-data')
    await db.query('update public.config_carga_inicial set termina_em = current_date - 1')
    await assert.rejects(
      chamar(secretaria, 'select public.cadastrar_associado($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)', [
        'Ministro Depois da Data', null, '(94) 98888-3333', evangelista, null, igreja, null, null, null, null, false, false,
      ]),
      rejeitaCom(BLOQUEADO_PELO_BANCO, CARGA_FECHADA),
    )
    await assert.rejects(
      chamar(secretaria, "insert into public.associados (pessoa_id, forma_admissao) values ($1, 'cadastro_inicial')", [x.pessoa]),
      rejeitaCom(BLOQUEADO_PELO_BANCO, CARGA_FECHADA),
    )
    await mudarFim('2999-12-31')
    assert.equal((await aprovarNaCarga(secretaria, x.pedido)).numero, antes.length + 1)
    await semBuraco()
  })

  it('o número é do banco: não se escolhe ao criar e não muda depois (nem pelo dono do banco)', async () => {
    const y = await pedidoEnviado('numero-escolhido')
    await assert.rejects(
      db.query("insert into public.associados (pessoa_id, forma_admissao, numero_registro) values ($1, 'cadastro_inicial', 500)", [y.pessoa]),
    )
    const [primeiro] = await numeros()
    await assert.rejects(db.query('update public.associados set numero_registro = 999 where numero_registro = $1', [primeiro]))
    await assert.rejects(
      chamar(secretaria, 'update public.associados set numero_registro = 999 where numero_registro = $1', [primeiro]),
      erroComCodigo(SEM_PERMISSAO),
    )
    await semBuraco()
  })

  it('I2: o aviso de repetido na aprovação acha os dois logins da mesma pessoa, e não mostra o próprio candidato', async () => {
    const um = await pedidoEnviado('repetido-1', { nome: 'Josué Repetido de Teste', telefone: '(94) 99111-2222' })
    const outro = await pedidoEnviado('repetido-2', { nome: 'JOSUE Repetido de Teste', telefone: '94991112222' })

    const achados = await parecidosDoPedido(secretaria, outro.pedido)
    assert.deepEqual(
      achados.map((p) => [p.pessoa_id, p.situacao, p.numero_registro, p.mesmo]),
      [[um.pessoa, 'sem_associacao', null, ['nome', 'telefone']]],
    )

    // aprovado o primeiro, o aviso do segundo mostra o número dele
    const { numero } = await aprovarNaCarga(secretaria, um.pedido)
    const depois = await parecidosDoPedido(presidencia, outro.pedido)
    assert.deepEqual(
      depois.map((p) => [p.pessoa_id, p.situacao, p.numero_registro]),
      [[um.pessoa, 'ativo', numero]],
    )
    // o aviso não trava: a aprovação segue, se a secretaria confirmar
    assert.equal((await aprovarNaCarga(secretaria, outro.pedido)).numero, numero + 1)
  })

  it('I2: o ministro que a secretaria cadastrou e que depois fez o pedido também aparece', async () => {
    const cadastrado = await chamar(
      secretaria,
      'select public.cadastrar_associado($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) as id',
      ['Abraão Cadastrado Antes', null, null, evangelista, null, igreja, null, null, null, null, false, false],
    )
    const pessoaCadastrada = (cadastrado.rows[0] as { id: string }).id
    const pedido = await pedidoEnviado('cadastrado-antes', { nome: 'Abraao Cadastrado Antes', telefone: '(94) 99333-4444' })

    const achados = await parecidosDoPedido(secretaria, pedido.pedido)
    assert.equal(achados.length, 1)
    assert.equal(achados[0].pessoa_id, pessoaCadastrada)
    assert.equal(achados[0].situacao, 'ativo')
    assert.ok(Number(achados[0].numero_registro) > 0)
    assert.deepEqual(achados[0].mesmo, ['nome'])

    // sem ninguém parecido, a lista vem vazia
    const sozinho = await pedidoEnviado('sem-parecido', { nome: 'Candidato Único de Teste', telefone: '(94) 99555-6666' })
    assert.deepEqual(await parecidosDoPedido(secretaria, sozinho.pedido), [])
  })

  it('I2: só a secretaria e a presidência procuram; o pedido que não existe dá a mensagem de sempre', async () => {
    const p = await pedidoEnviado('quem-procura')
    await assert.rejects(parecidosDoPedido(tesouraria, p.pedido), erroComCodigo(SEM_PERMISSAO))
    await assert.rejects(parecidosDoPedido(p.usuario, p.pedido), erroComCodigo(SEM_PERMISSAO))
    await assert.rejects(parecidosDoPedido(null, p.pedido), erroComCodigo(SEM_PERMISSAO))
    await assert.rejects(
      parecidosDoPedido(secretaria, '00000000-0000-4000-8000-000000000000'),
      rejeitaCom(BLOQUEADO_PELO_BANCO, /não encontrado/),
    )
  })

  it('M3: o pedido não fecha como aprovado sem a data da AGO com um associado que não é da carga inicial', async () => {
    const g = await pedidoEnviado('sem-data-ago')
    await mandarParaAgo(g.pedido)
    // um associado da mesma pessoa, mas pela assembleia (criado pelo dono do banco)
    const a = await db.query<{ id: string }>(
      "insert into public.associados (pessoa_id, forma_admissao, admitido_em, assembleia_data) values ($1, 'assembleia', current_date, current_date) returning id",
      [g.pessoa],
    )
    await assert.rejects(
      chamar(secretaria, "update public.pedidos_associacao set situacao = 'aprovado', associado_id = $2 where id = $1", [
        g.pedido,
        a.rows[0].id,
      ]),
      rejeitaCom(BLOQUEADO_PELO_BANCO, /data da Assembleia Ordinária/),
    )
    const r = await db.query<{ situacao: string }>('select situacao from public.pedidos_associacao where id = $1', [g.pedido])
    assert.equal(r.rows[0].situacao, 'aguardando_assembleia')
  })
})
