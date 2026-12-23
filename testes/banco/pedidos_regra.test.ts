// Issues #204 e #205: os pedidos do titular (a exclusão dos dados e a retirada do consentimento).
//
//   - #204: a lista de pedidos de Administração › Termo de uso de dados fica só com a secretaria e a presidência, que
//     respondem os pedidos. Quem abre a tela por outro perfil vê as versões e os aceites, sem os pedidos.
//   - #205: quem pede não responde o próprio pedido, em todos os tipos (a regra já valia para a retirada).
//   - #215: a tela mostra o porquê no lugar da resposta, com a mesma frase da recusa do banco.
//
// Dados de mentira. Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { montar } from '../unidade/apoio/montar.ts'
import { como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

const SEM_PERMISSAO = '42501'

type Pedido = { id: string; nome: string; tipo: string; texto: string | null; em_aberto: number | null }
type Versoes = { pessoas: number; versoes: { versao: number }[]; pedidos: Pedido[] }

describe('#204 e #205 — os pedidos do titular: quem vê a lista e quem responde', () => {
  let db: PGlite
  let secretaria: string
  let outraSecretaria: string
  let presidente: string
  let tecnico: string
  let ministro: string
  /** a frase que a tela mostra no próprio pedido (#215) */
  let fraseDaTela: Record<'exclusao' | 'retirada', string>

  const chamar = (quem: string, sql: string, params: unknown[] = []) => como(db, quem, () => db.query(sql, params))
  const versoes = async (quem: string) => ((await chamar(quem, 'select public.versoes_do_termo() as v')).rows[0] as { v: Versoes }).v
  const pedirExclusao = async (quem: string, texto: string) =>
    ((await chamar(quem, 'select public.pedir_exclusao($1) as id', [texto])).rows[0] as { id: string }).id
  const responder = (quem: string, id: string, atendido: boolean, resposta: string) =>
    chamar(quem, 'select public.responder_pedido_titular($1, $2, $3)', [id, atendido, resposta])
  const situacao = async (id: string) =>
    (await db.query<{ situacao: string }>('select situacao from public.pedidos_titular where id = $1', [id])).rows[0].situacao
  /** a recusa do banco: sem permissão e com a mesma frase da tela */
  const recusaDoProprio = (tipo: 'exclusao' | 'retirada') => (erro: unknown) => erroComCodigo(SEM_PERMISSAO)(erro) && (erro as Error).message === fraseDaTela[tipo]

  before(async () => {
    const dados = await montar<{ NINGUEM_RESPONDE_O_PROPRIO_PEDIDO: typeof fraseDaTela }>(
      'pedidos-regra',
      "export { NINGUEM_RESPONDE_O_PROPRIO_PEDIDO } from './src/dados/privacidade'",
    )
    fraseDaTela = dados.NINGUEM_RESPONDE_O_PROPRIO_PEDIDO
    db = await criarBanco()
    secretaria = await criarUsuario(db, 'secretaria@teste.local', 'Secretaria Fictícia')
    outraSecretaria = await criarUsuario(db, 'secretaria2@teste.local', 'Outra Secretaria Fictícia')
    presidente = await criarUsuario(db, 'presidente@teste.local', 'Presidência Fictícia')
    tecnico = await criarUsuario(db, 'tecnico@teste.local', 'Técnico Fictício')
    ministro = await criarUsuario(db, 'ministro@teste.local', 'Ministro Fictício')
    await darPerfil(db, secretaria, 'secretaria')
    await darPerfil(db, outraSecretaria, 'secretaria')
    await darPerfil(db, presidente, 'presidencia')
    await darPerfil(db, tecnico, 'admin_tecnico')
  })

  describe('#204 — a lista de pedidos só para a secretaria e a presidência', () => {
    let pedido: string
    const TEXTO = 'Quero que apaguem o meu telefone antigo (fictício).'

    before(async () => {
      pedido = await pedirExclusao(ministro, TEXTO)
    })

    it('a secretaria e a presidência recebem o pedido, com o texto e o valor em aberto', async () => {
      for (const quem of [secretaria, presidente]) {
        const p = (await versoes(quem)).pedidos.find((x) => x.id === pedido)
        assert.ok(p, 'recebe o pedido')
        assert.equal(p.nome, 'Ministro Fictício')
        assert.equal(p.texto, TEXTO)
        assert.equal(Number(p.em_aberto), 0)
      }
    })

    it('o administrador técnico vê as versões e os aceites, mas não recebe os pedidos (nem o nome, nem o texto)', async () => {
      const v = await versoes(tecnico)
      assert.ok(v.versoes.length > 0, 'as versões continuam')
      assert.equal(typeof v.pessoas, 'number')
      assert.deepEqual(v.pedidos, [])
      const tudo = JSON.stringify(v)
      assert.doesNotMatch(tudo, /Ministro Fictício/)
      assert.doesNotMatch(tudo, /telefone antigo/)
    })

    it('como a tabela: o administrador técnico não lê os pedidos de ninguém', async () => {
      const linhas = await chamar(tecnico, 'select id from public.pedidos_titular')
      assert.equal(linhas.rows.length, 0)
    })

    it('quem não cuida dos pedidos não responde: a mesma recusa para o pedido que existe e o que não existe', async () => {
      await assert.rejects(responder(tecnico, pedido, true, 'Feito.'), erroComCodigo(SEM_PERMISSAO))
      await assert.rejects(responder(tecnico, '00000000-0000-0000-0000-000000000000', true, 'Feito.'), erroComCodigo(SEM_PERMISSAO))
      assert.equal(await situacao(pedido), 'pendente')
    })
  })

  describe('#205 — quem pede não responde o próprio pedido, em todos os tipos', () => {
    it('a secretaria não responde o próprio pedido de exclusão (nem atender, nem recusar); outra secretaria responde', async () => {
      const id = await pedirExclusao(secretaria, 'Quero que apaguem a minha foto antiga (fictícia).')
      await assert.rejects(responder(secretaria, id, true, 'Feito por mim.'), recusaDoProprio('exclusao'))
      await assert.rejects(responder(secretaria, id, false, 'A lei manda guardar.'), recusaDoProprio('exclusao'))
      assert.equal(await situacao(id), 'pendente')
      await responder(outraSecretaria, id, true, 'A foto antiga foi tirada do cadastro.')
      assert.equal(await situacao(id), 'atendido')
    })

    it('a presidência também não responde o próprio pedido de exclusão; a secretaria responde', async () => {
      const id = await pedirExclusao(presidente, 'Quero que apaguem o meu e-mail antigo (fictício).')
      await assert.rejects(responder(presidente, id, true, 'Feito por mim.'), recusaDoProprio('exclusao'))
      await assert.rejects(responder(presidente, id, false, 'A lei manda guardar.'), recusaDoProprio('exclusao'))
      assert.equal(await situacao(id), 'pendente')
      await responder(secretaria, id, false, "A lei manda guardar este e-mail'); drop table public.pedidos_titular; --")
      assert.equal(await situacao(id), 'recusado')
      // a resposta fica guardada como foi escrita, sem virar comando
      const r = (await db.query<{ resposta: string }>('select resposta from public.pedidos_titular where id = $1', [id])).rows[0]
      assert.equal(r.resposta, "A lei manda guardar este e-mail'); drop table public.pedidos_titular; --")
    })

    it('a retirada: ninguém responde a própria, e quem é da diretoria pede à presidência (22/12/2026)', async () => {
      assert.match(fraseDaTela.retirada, /peça à presidência\.$/)
      const id = ((await chamar(outraSecretaria, 'select public.pedir_retirada(null, true) as id')).rows[0] as { id: string }).id
      await assert.rejects(responder(outraSecretaria, id, false, 'Desisti.'), recusaDoProprio('retirada'))
      await assert.rejects(responder(outraSecretaria, id, true, 'Feito por mim.'), recusaDoProprio('retirada'))
      assert.equal(await situacao(id), 'pendente')
    })
  })
})
