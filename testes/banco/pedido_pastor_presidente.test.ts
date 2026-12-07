// Lançamento de 03/12 (revisão do módulo 6, S6-03): a marca "Sou o pastor presidente desta igreja" do pedido de
// associação é conferida na hora em que é feita, e de novo no reenvio e em "Mandar para a AGO", e não só no registro da
// aprovação da assembleia (quando já não havia saída). A igreja que já tem pastor presidente, ou que é sem registro, não
// aceita a marca: a mensagem diz para tirá-la. A secretaria tira a marca do pedido (enviado, devolvido ou na assembleia),
// e a aprovação da AGO passa.
// Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

const BLOQUEADO_PELO_BANCO = 'P0001'
const JA_TEM_PRESIDENTE = /já tem um presidente no COMEP/
const SEM_REGISTRO = /sem registro/

describe('S6-03 — a marca de pastor presidente do pedido é conferida na hora', () => {
  let db: PGlite
  let secretaria: string
  let presidencia: string
  let evangelista: string
  let igrejaComPresidente: string
  let igrejaSemRegistro: string
  let n = 0

  const chamar = (quem: string | null, sql: string, params: unknown[] = []) => como(db, quem, () => db.query(sql, params))
  const pessoaDe = async (usuario: string) =>
    (await db.query<{ id: string }>('select id from public.pessoas where usuario_id = $1', [usuario])).rows[0].id
  const novaIgreja = async (nome: string, cadastro = 'completo') =>
    (await db.query<{ id: string }>('insert into public.igrejas (nome, cadastro) values ($1, $2) returning id', [nome, cadastro])).rows[0].id
  const rejeitaCom = (texto: RegExp) => (e: unknown) => erroComCodigo(BLOQUEADO_PELO_BANCO)(e) && texto.test((e as Error).message)

  /** Marca, pela secretaria, um ministro já associado como pastor presidente da igreja. */
  async function marcarPresidente(igreja: string) {
    n += 1
    await chamar(secretaria, 'select public.cadastrar_associado($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)', [
      `Presidente Atual ${n}`, null, '(94) 90000-0000', evangelista, '2010-03-15', igreja, 'Pastor presidente', '2015-01-01', null, null, true, false,
    ])
  }

  /** Um candidato novo e o pedido dele (título Evangelista), com ou sem a igreja cadastrada. */
  async function pedir(apelido: string, igreja: string | null, marca = true) {
    const usuario = await criarUsuario(db, `${apelido}@teste.local`, `Candidato ${apelido}`)
    const pessoa = await pessoaDe(usuario)
    const inserir = () =>
      chamar(
        usuario,
        `insert into public.pedidos_associacao (pessoa_id, titulo_id, igreja_id, igreja_informada, funcao, pastor_presidente,
           foto_caminho, comprovante_caminho, declara_principios_fe, declara_estatuto, consente_lgpd)
         values ($1, $2, $3, $4, 'Pastor presidente', $5, $6, $7, true, true, true) returning id`,
        [pessoa, evangelista, igreja, igreja ? null : 'Igreja Informada Fictícia', marca, `pessoas/${pessoa}/foto-1.jpg`, `pessoas/${pessoa}/comprovante-1.pdf`],
      )
    return { usuario, pessoa, inserir }
  }
  async function pedidoEnviado(apelido: string, igreja: string | null, marca = true) {
    const c = await pedir(apelido, igreja, marca)
    const r = await c.inserir()
    return { ...c, pedido: (r.rows[0] as { id: string }).id }
  }
  const aprovarTudo = async (pedido: string) => {
    for (const item of ['dados_pessoais', 'igreja_titulo', 'foto', 'comprovante'])
      await chamar(secretaria, 'select public.conferir_item_pedido($1, $2, true, null)', [pedido, item])
  }
  const mandarParaAgo = (pedido: string, igreja: string | null = null) =>
    chamar(
      secretaria,
      "update public.pedidos_associacao set igreja_id = coalesce($2, igreja_id), situacao = 'aguardando_assembleia' where id = $1",
      [pedido, igreja],
    )
  const tirarMarca = (pedido: string) => chamar(secretaria, 'update public.pedidos_associacao set pastor_presidente = false where id = $1', [pedido])
  const aprovarNaAgo = (pedido: string) =>
    chamar(presidencia, "select public.aprovar_pedido($1, current_date, 'Ata fictícia')", [pedido])
  const marcaDoPedido = async (pedido: string) =>
    (await db.query<{ pastor_presidente: boolean }>('select pastor_presidente from public.pedidos_associacao where id = $1', [pedido])).rows[0]
      .pastor_presidente

  before(async () => {
    db = await criarBanco()
    secretaria = await criarUsuario(db, 'secretaria@teste.local', 'Secretária de Teste')
    presidencia = await criarUsuario(db, 'presidencia@teste.local', 'Presidência de Teste')
    await darPerfil(db, secretaria, 'secretaria')
    await darPerfil(db, presidencia, 'presidencia')
    evangelista = (await db.query<{ id: string }>("select id from public.titulos_ministeriais where nome = 'Evangelista'")).rows[0].id
    igrejaComPresidente = await novaIgreja('Igreja Com Presidente')
    await marcarPresidente(igrejaComPresidente)
    igrejaSemRegistro = await novaIgreja('Igreja Sem Registro', 'sem_registro')
  })

  it('o candidato não marca "sou o pastor presidente" de uma igreja que já tem presidente', async () => {
    const c = await pedir('ja-tem', igrejaComPresidente)
    await assert.rejects(c.inserir(), rejeitaCom(JA_TEM_PRESIDENTE))
  })

  it('o candidato não marca "sou o pastor presidente" de uma igreja sem registro', async () => {
    const c = await pedir('sem-registro', igrejaSemRegistro)
    await assert.rejects(c.inserir(), rejeitaCom(SEM_REGISTRO))
  })

  it('sem a marca, a mesma igreja aceita o pedido; e a igreja sem presidente aceita a marca', async () => {
    await pedidoEnviado('sem-marca', igrejaComPresidente, false)
    const livre = await novaIgreja('Igreja Livre')
    const c = await pedidoEnviado('com-marca-livre', livre)
    assert.equal(await marcaDoPedido(c.pedido), true)
  })

  it('devolvido: o candidato que marca agora, numa igreja que já tem presidente, também é barrado', async () => {
    const c = await pedidoEnviado('marca-depois', igrejaComPresidente, false)
    await chamar(secretaria, "update public.pedidos_associacao set situacao = 'pendencia', mensagem_pendencia = 'Confira a igreja.' where id = $1", [c.pedido])
    await assert.rejects(
      chamar(c.usuario, 'update public.pedidos_associacao set pastor_presidente = true where id = $1', [c.pedido]),
      rejeitaCom(JA_TEM_PRESIDENTE),
    )
  })

  it('a igreja ganhou presidente depois do envio: "Mandar para a AGO" barra até a secretaria tirar a marca', async () => {
    const igreja = await novaIgreja('Igreja Que Ganhou Presidente')
    const c = await pedidoEnviado('ganhou-presidente', igreja)
    await marcarPresidente(igreja)
    await aprovarTudo(c.pedido)
    await assert.rejects(mandarParaAgo(c.pedido), rejeitaCom(JA_TEM_PRESIDENTE))
    await tirarMarca(c.pedido)
    await mandarParaAgo(c.pedido)
    // tirar a marca é da secretaria: a conferência dela continua valendo
    const itens = await db.query<{ situacao: string }>("select situacao from public.pedidos_associacao_itens where pedido_id = $1 and situacao <> 'aprovado'", [c.pedido])
    assert.equal(itens.rows.length, 0)
    await aprovarNaAgo(c.pedido)
    const v = await db.query<{ pastor_presidente: boolean }>('select pastor_presidente from public.vinculos_igreja where pessoa_id = $1', [c.pessoa])
    assert.deepEqual(v.rows, [{ pastor_presidente: false }])
  })

  it('igreja informada: a secretaria escolhe a igreja sem registro ao mandar para a AGO, e a marca barra até sair', async () => {
    const c = await pedidoEnviado('informada', null)
    await aprovarTudo(c.pedido)
    await assert.rejects(mandarParaAgo(c.pedido, igrejaSemRegistro), rejeitaCom(SEM_REGISTRO))
    await tirarMarca(c.pedido)
    await mandarParaAgo(c.pedido, igrejaSemRegistro)
    await aprovarNaAgo(c.pedido)
  })

  it('já na assembleia, a igreja ganhou presidente: a secretaria tira a marca e a aprovação da AGO passa', async () => {
    const igreja = await novaIgreja('Igreja Da Corrida')
    const c = await pedidoEnviado('corrida', igreja)
    await aprovarTudo(c.pedido)
    await mandarParaAgo(c.pedido)
    await marcarPresidente(igreja)
    await assert.rejects(aprovarNaAgo(c.pedido))
    await tirarMarca(c.pedido)
    assert.equal(await marcaDoPedido(c.pedido), false)
    await aprovarNaAgo(c.pedido)
  })

  it('a marca velha não trava o candidato (na correção ele só vê o recusado): devolver e reenviar passam; a AGO barra', async () => {
    const igreja = await novaIgreja('Igreja Do Reenvio')
    const c = await pedidoEnviado('reenvio', igreja)
    await marcarPresidente(igreja)
    await chamar(secretaria, "update public.pedidos_associacao set situacao = 'pendencia', mensagem_pendencia = 'Confira a foto.' where id = $1", [c.pedido])
    await chamar(c.usuario, "update public.pedidos_associacao set observacoes = 'Uma observação', situacao = 'enviado' where id = $1", [c.pedido])
    await aprovarTudo(c.pedido)
    await assert.rejects(mandarParaAgo(c.pedido), rejeitaCom(JA_TEM_PRESIDENTE))
  })
})
