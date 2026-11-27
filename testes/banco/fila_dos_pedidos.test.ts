// A fila ao vivo dos pedidos de associação (rodada 38, `inscricoes-ao-vivo`, aprovada em 27/11/2026): na reunião,
// duas pessoas conferem ao mesmo tempo.
//   - "Pegar o próximo" abre o pedido mais antigo que ninguém está conferindo;
//   - quem está com um pedido aparece na fila, e o outro não consegue abrir nem decidir o mesmo;
//   - largou o pedido sem decidir? Em 10 minutos ele volta para a fila;
//   - o número que a aprovação vai dar aparece antes ("com o próximo número: nº 0016");
//   - o recado ao ministro (ele vê, no Meu pedido e na ficha) e a anotação interna (só a secretaria e a presidência).
// Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

const BLOQUEADO_PELO_BANCO = 'P0001'
const SEM_PERMISSAO = '42501'
const COM_OUTRO = /está com .*10 minutos/s

describe('A fila ao vivo dos pedidos e as notas da secretaria (27/11/2026)', () => {
  let db: PGlite
  let secretaria: string
  let presidencia: string
  let tesouraria: string
  let evangelista: string
  let igreja: string

  const chamar = (quem: string | null, sql: string, params: unknown[] = []) => como(db, quem, () => db.query(sql, params))
  const pessoaDe = async (usuario: string) =>
    (await db.query<{ id: string }>('select id from public.pessoas where usuario_id = $1', [usuario])).rows[0].id
  const rejeitaCom = (codigo: string, texto: RegExp) => (e: unknown) => erroComCodigo(codigo)(e) && texto.test((e as Error).message)

  /** Um candidato novo e o pedido dele, enviado agora (cada um depois do anterior). */
  async function pedidoEnviado(apelido: string) {
    const usuario = await criarUsuario(db, `${apelido}@teste.local`, `Candidato ${apelido}`)
    const pessoa = await pessoaDe(usuario)
    const r = await chamar(
      usuario,
      `insert into public.pedidos_associacao (pessoa_id, titulo_id, igreja_id, funcao, foto_caminho, comprovante_caminho,
         declara_principios_fe, declara_estatuto, consente_lgpd)
       values ($1, $2, $3, 'Pastor', $4, $5, true, true, true) returning id`,
      [pessoa, evangelista, igreja, `pessoas/${pessoa}/foto-1.jpg`, `pessoas/${pessoa}/comprovante-1.pdf`],
    )
    return { usuario, pessoa, pedido: (r.rows[0] as { id: string }).id }
  }
  const pegarProximo = async (quem: string | null) =>
    ((await chamar(quem, 'select public.pegar_proximo_pedido() as id')).rows[0] as { id: string | null }).id
  const pegar = (quem: string | null, pedido: string) => chamar(quem, 'select public.pegar_pedido($1)', [pedido])
  const largar = (quem: string | null, pedido: string) => chamar(quem, 'select public.largar_pedido($1)', [pedido])
  const quemConfere = async (pedido: string) =>
    (await db.query<{ conferindo_por: string | null }>('select conferindo_por from public.pedidos_associacao where id = $1', [pedido])).rows[0]
      .conferindo_por
  /** O tempo passa: quem pegou o pedido, pegou há 11 minutos. */
  const passaramOnzeMinutos = async (pedido: string) => {
    // o dono do banco mexe no relógio do pedido (as regras do pedido barram quem não é da diretoria: desligadas só aqui)
    await db.query('alter table public.pedidos_associacao disable trigger regras_pedido')
    await db.query("update public.pedidos_associacao set conferindo_desde = now() - interval '11 minutes' where id = $1", [pedido])
    await db.query('alter table public.pedidos_associacao enable trigger regras_pedido')
  }

  before(async () => {
    db = await criarBanco()
    secretaria = await criarUsuario(db, 'secretaria@teste.local', 'Rute Secretária de Teste')
    presidencia = await criarUsuario(db, 'presidencia@teste.local', 'Paulo Presidente de Teste')
    tesouraria = await criarUsuario(db, 'tesouraria@teste.local', 'Tesouraria de Teste')
    await darPerfil(db, secretaria, 'secretaria')
    await darPerfil(db, presidencia, 'presidencia')
    await darPerfil(db, tesouraria, 'tesouraria')
    evangelista = (await db.query<{ id: string }>("select id from public.titulos_ministeriais where nome = 'Evangelista'")).rows[0].id
    igreja = (await db.query<{ id: string }>("insert into public.igrejas (nome, cadastro) values ('Igreja Fictícia da Fila', 'completo') returning id")).rows[0].id
    await db.query("update public.config_carga_inicial set termina_em = '2999-12-31'")
  })

  describe('a fila', () => {
    it('"Pegar o próximo": cada um pega o mais antigo que o outro não está conferindo', async () => {
      const p1 = await pedidoEnviado('fila-1')
      const p2 = await pedidoEnviado('fila-2')
      const p3 = await pedidoEnviado('fila-3')
      assert.equal(await pegarProximo(secretaria), p1.pedido)
      assert.equal(await quemConfere(p1.pedido), await pessoaDe(secretaria))
      assert.equal(await pegarProximo(presidencia), p2.pedido, 'o primeiro está com a secretaria')
      // quem ainda está com um pedido, ao pegar de novo, continua com o dele
      assert.equal(await pegarProximo(secretaria), p1.pedido)

      // o outro não abre nem decide o mesmo
      await assert.rejects(pegar(presidencia, p1.pedido), rejeitaCom(BLOQUEADO_PELO_BANCO, COM_OUTRO))
      await assert.rejects(
        chamar(presidencia, 'select public.aprovar_na_carga_inicial($1, null)', [p1.pedido]),
        rejeitaCom(BLOQUEADO_PELO_BANCO, COM_OUTRO),
      )
      await assert.rejects(
        chamar(presidencia, "select public.conferir_item_pedido($1, 'foto', true, null)", [p1.pedido]),
        rejeitaCom(BLOQUEADO_PELO_BANCO, COM_OUTRO),
      )
      await assert.rejects(
        chamar(presidencia, "update public.pedidos_associacao set situacao = 'pendencia', mensagem_pendencia = 'Teste' where id = $1", [p1.pedido]),
        rejeitaCom(BLOQUEADO_PELO_BANCO, COM_OUTRO),
      )

      // a secretaria aprova o dela: o pedido sai da mão dela
      await chamar(secretaria, 'select public.aprovar_na_carga_inicial($1, null)', [p1.pedido])
      assert.equal(await quemConfere(p1.pedido), null)
      assert.equal(await pegarProximo(secretaria), p3.pedido)
    })

    it('largou sem decidir: volta para a fila na hora (largar) ou em 10 minutos', async () => {
      const a = await pedidoEnviado('largar-a')
      const b = await pedidoEnviado('largar-b')
      // a fila agora: o 2º (com a presidência), o 3º (com a secretaria), a, b
      await pegar(secretaria, a.pedido)
      await assert.rejects(pegar(presidencia, a.pedido), rejeitaCom(BLOQUEADO_PELO_BANCO, COM_OUTRO))
      await largar(secretaria, a.pedido)
      await pegar(presidencia, a.pedido)
      assert.equal(await quemConfere(a.pedido), await pessoaDe(presidencia))
      // pegar outro solta o que estava na mão (um por vez)
      await pegar(presidencia, b.pedido)
      assert.equal(await quemConfere(a.pedido), null)

      await passaramOnzeMinutos(b.pedido)
      await pegar(secretaria, b.pedido)
      assert.equal(await quemConfere(b.pedido), await pessoaDe(secretaria), 'depois de 10 minutos, o pedido voltou para a fila')
      // largar o pedido de outro não faz nada
      await largar(presidencia, b.pedido)
      assert.equal(await quemConfere(b.pedido), await pessoaDe(secretaria))
    })

    it('o devolvido na mão da secretaria: o candidato corrige e reenvia, e o pedido volta para a fila', async () => {
      const c = await pedidoEnviado('devolvido')
      await pegar(secretaria, c.pedido)
      // "Voltar este item": recusa só a foto e devolve; o pedido sai da mão dela
      await chamar(secretaria, "select public.conferir_item_pedido($1, 'foto', false, 'A foto ficou tremida.')", [c.pedido])
      await chamar(secretaria, "update public.pedidos_associacao set situacao = 'pendencia', mensagem_pendencia = 'Corrija a foto.' where id = $1", [c.pedido])
      assert.equal(await quemConfere(c.pedido), null)
      // ela abre de novo o devolvido (para olhar) e, enquanto isso, o candidato manda a foto nova
      await pegar(secretaria, c.pedido)
      assert.equal(await quemConfere(c.pedido), await pessoaDe(secretaria))
      await chamar(c.usuario, "update public.pedidos_associacao set foto_caminho = $2, situacao = 'enviado' where id = $1", [
        c.pedido,
        `pessoas/${c.pessoa}/foto-2.jpg`,
      ])
      assert.equal(await quemConfere(c.pedido), null, 'reenviado, o pedido volta para a fila')
      const foto = await db.query<{ situacao: string }>("select situacao from public.pedidos_associacao_itens where pedido_id = $1 and item = 'foto'", [c.pedido])
      assert.equal(foto.rows[0].situacao, 'analise', 'a foto nova volta para a análise')
      // limpa: a fila dos outros testes não muda
      await chamar(secretaria, "update public.pedidos_associacao set situacao = 'recusado', motivo_recusa = 'Teste da fila' where id = $1", [c.pedido])
    })

    it('ninguém pega o próprio pedido; sem pedido esperando, vem vazio', async () => {
      const proprio = await pedidoEnviado('secretaria-candidata')
      await darPerfil(db, proprio.usuario, 'secretaria')
      await assert.rejects(pegar(proprio.usuario, proprio.pedido), rejeitaCom(SEM_PERMISSAO, /próprio/))
      // o próprio pedido não vem
      const peguei = await pegarProximo(proprio.usuario)
      assert.ok(peguei && peguei !== proprio.pedido)
      await largar(proprio.usuario, peguei)

      // a secretaria recusa os que esperam (o que está na mão dela também): a fila fica vazia
      await chamar(secretaria, "update public.pedidos_associacao set situacao = 'recusado', motivo_recusa = 'Teste da fila' where situacao = 'enviado'")
      const sozinha = await criarUsuario(db, 'sozinha@teste.local', 'Secretária Sozinha')
      await darPerfil(db, sozinha, 'secretaria')
      assert.equal(await pegarProximo(sozinha), null)
    })

    it('só a secretaria e a presidência; o candidato não mexe em quem confere', async () => {
      const c = await pedidoEnviado('quem-pega')
      for (const quem of [tesouraria, c.usuario, null]) {
        await assert.rejects(pegarProximo(quem), erroComCodigo(SEM_PERMISSAO))
        await assert.rejects(pegar(quem, c.pedido), erroComCodigo(SEM_PERMISSAO))
        await assert.rejects(largar(quem, c.pedido), erroComCodigo(SEM_PERMISSAO))
      }
      await assert.rejects(
        chamar(c.usuario, 'update public.pedidos_associacao set conferindo_por = $2 where id = $1', [c.pedido, c.pessoa]),
        erroComCodigo(SEM_PERMISSAO),
      )
      await assert.rejects(pegar(secretaria, '00000000-0000-4000-8000-000000000000'), rejeitaCom(BLOQUEADO_PELO_BANCO, /não encontrado/))
    })

    it('o próximo número aparece antes da aprovação, só para a secretaria e a presidência', async () => {
      const maior = (await db.query<{ n: number }>('select coalesce(max(numero_registro), 0)::int as n from public.associados')).rows[0].n
      const r = await chamar(secretaria, 'select public.proximo_numero_registro() as n')
      assert.equal((r.rows[0] as { n: number }).n, maior + 1)
      for (const quem of [tesouraria, null]) await assert.rejects(chamar(quem, 'select public.proximo_numero_registro()'), erroComCodigo(SEM_PERMISSAO))
    })
  })

  describe('as notas da secretaria: o recado ao ministro e a anotação interna', () => {
    it('o ministro vê só o recado; a anotação, só a secretaria e a presidência', async () => {
      const m = await pedidoEnviado('notas')
      await chamar(secretaria, 'select public.aprovar_na_carga_inicial($1, null)', [m.pedido])
      await chamar(secretaria, "insert into public.notas_da_secretaria (pessoa_id, pedido_id, tipo, texto) values ($1, $2, 'recado', 'Seja bem-vindo ao COMEP!')", [
        m.pessoa,
        m.pedido,
      ])
      await chamar(secretaria, "insert into public.notas_da_secretaria (pessoa_id, pedido_id, tipo, texto) values ($1, $2, 'anotacao', 'Conferir a igreja depois.')", [
        m.pessoa,
        m.pedido,
      ])

      const notas = async (quem: string | null) =>
        (await chamar(quem, 'select tipo, texto from public.notas_da_secretaria where pessoa_id = $1 order by tipo', [m.pessoa])).rows as {
          tipo: string
          texto: string
        }[]
      assert.deepEqual((await notas(presidencia)).map((n) => n.tipo), ['anotacao', 'recado'])
      assert.deepEqual(await notas(m.usuario), [{ tipo: 'recado', texto: 'Seja bem-vindo ao COMEP!' }])
      assert.deepEqual(await notas(tesouraria), [])
      const outro = await pedidoEnviado('notas-outro')
      assert.deepEqual(await notas(outro.usuario), [])

      // quem escreveu fica registrado pelo banco
      const por = await db.query<{ por: string }>('select distinct por from public.notas_da_secretaria where pessoa_id = $1', [m.pessoa])
      assert.deepEqual(por.rows, [{ por: await pessoaDe(secretaria) }])
    })

    it('só a secretaria e a presidência escrevem, nunca sobre si; nada se muda nem se apaga', async () => {
      const m = await pedidoEnviado('notas-regras')
      const inserir = (quem: string | null, pessoa: string, tipo = 'recado', texto = 'Recado de teste') =>
        chamar(quem, 'insert into public.notas_da_secretaria (pessoa_id, tipo, texto) values ($1, $2, $3)', [pessoa, tipo, texto])
      for (const quem of [tesouraria, m.usuario, null]) await assert.rejects(inserir(quem, m.pessoa), erroComCodigo(SEM_PERMISSAO))
      await assert.rejects(inserir(secretaria, await pessoaDe(secretaria)), erroComCodigo(SEM_PERMISSAO))
      await assert.rejects(inserir(secretaria, m.pessoa, 'outro'))
      await assert.rejects(inserir(secretaria, m.pessoa, 'recado', '   '))
      await assert.rejects(
        chamar(secretaria, "insert into public.notas_da_secretaria (pessoa_id, tipo, texto, por) values ($1, 'recado', 'x', $2)", [
          m.pessoa,
          await pessoaDe(presidencia),
        ]),
        erroComCodigo(SEM_PERMISSAO),
      )
      await inserir(secretaria, m.pessoa)
      await assert.rejects(chamar(secretaria, "update public.notas_da_secretaria set texto = 'mudado' where pessoa_id = $1", [m.pessoa]), erroComCodigo(SEM_PERMISSAO))
      await assert.rejects(chamar(secretaria, 'delete from public.notas_da_secretaria where pessoa_id = $1', [m.pessoa]))
    })
  })
})
