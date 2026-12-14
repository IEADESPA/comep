// As correções do portão do ministro "em regularização" (28/11/2026,
// supabase/migrations/20261128173000_ministros_portao_regularizacao.sql):
//   - I-1: o aviso do sino, quando a secretaria liga a igreja, diz só o que existe (o selo "Em regularização" sai do
//     perfil), sem prometer uma "pendência no perfil" que não havia;
//   - M-1: arquivar o associado fecha a regularização dele (a linha de ministros_a_ligar é arquivada, e a visão só
//     mostra quem ainda é associado); um pedido novo da mesma pessoa, com a igreja escrita, é aprovado sem o erro cru
//     do índice ministros_a_ligar_aberto (23505);
//   - M-2 (LGPD): a anotação interna ("só a secretaria e a presidência veem") vai mascarada para a auditoria, que o
//     administrador técnico lê; o recado, que o ministro vê, fica como está.
// Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { como, criarBanco, criarUsuario, darPerfil } from './ambiente.ts'

const IGREJA_ESCRITA = 'Igreja Missão Rio Verde (fictícia)'
const OUTRA_IGREJA_ESCRITA = 'Igreja Batista Esperança (fictícia)'

describe('O ministro em regularização: as correções do portão (28/11/2026)', () => {
  let db: PGlite
  let secretaria: string
  let presidencia: string
  let evangelista: string
  let igreja: string

  const chamar = (quem: string | null, sql: string, params: unknown[] = []) => como(db, quem, () => db.query(sql, params))
  const pessoaDe = async (usuario: string) =>
    (await db.query<{ id: string }>('select id from public.pessoas where usuario_id = $1', [usuario])).rows[0].id

  /** O pedido de uma pessoa (título Evangelista, com a foto e o documento), com a igreja só escrita. */
  async function pedidoDaPessoa(usuario: string, pessoa: string, igrejaEscrita: string) {
    const r = await chamar(
      usuario,
      `insert into public.pedidos_associacao (pessoa_id, titulo_id, igreja_informada, funcao, foto_caminho, comprovante_caminho,
         declara_principios_fe, declara_estatuto, consente_lgpd)
       values ($1, $2, $3, 'Pastor', $4, $5, true, true, true) returning id`,
      [pessoa, evangelista, igrejaEscrita, `pessoas/${pessoa}/foto-1.jpg`, `pessoas/${pessoa}/comprovante-1.pdf`],
    )
    return (r.rows[0] as { id: string }).id
  }
  async function candidato(apelido: string) {
    const usuario = await criarUsuario(db, `${apelido}@teste.local`, `Candidato ${apelido}`)
    const pessoa = await pessoaDe(usuario)
    return { usuario, pessoa, pedido: await pedidoDaPessoa(usuario, pessoa, IGREJA_ESCRITA) }
  }
  const aprovarNaCarga = (quem: string, pedido: string) => chamar(quem, 'select public.aprovar_na_carga_inicial($1, null)', [pedido])
  const aLigar = async (pessoa: string) =>
    (
      await como(db, secretaria, () =>
        db.query<{ igreja_informada: string }>('select igreja_informada from public.vw_ministros_a_ligar where pessoa_id = $1', [pessoa]),
      )
    ).rows

  before(async () => {
    db = await criarBanco()
    secretaria = await criarUsuario(db, 'secretaria@teste.local', 'Secretária de Teste')
    presidencia = await criarUsuario(db, 'presidencia@teste.local', 'Presidência de Teste')
    await darPerfil(db, secretaria, 'secretaria')
    await darPerfil(db, presidencia, 'presidencia')
    evangelista = (await db.query<{ id: string }>("select id from public.titulos_ministeriais where nome = 'Evangelista'")).rows[0].id
    igreja = (await db.query<{ id: string }>("insert into public.igrejas (nome, cadastro) values ('Igreja Fictícia Cadastrada', 'completo') returning id"))
      .rows[0].id
    await db.query("update public.config_carga_inicial set termina_em = '2999-12-31'")
  })

  it('I-1: ao ligar a igreja, o aviso do sino diz que ele saiu da regularização, sem prometer pendência no perfil', async () => {
    const m = await candidato('aviso')
    await aprovarNaCarga(secretaria, m.pedido)
    await chamar(presidencia, 'select public.ligar_ministro_a_igreja($1, $2, false)', [m.pessoa, igreja])
    // os avisos do pedido: o da aprovação, de antes (aviso_da_aprovacao.test.ts), e um só da ligação
    const avisos = await db.query<{ chave: string; texto: string }>(
      "select chave, texto from public.notificacoes where pessoa_id = $1 and tipo = 'pedido' order by chave",
      [m.pessoa],
    )
    assert.deepEqual(
      avisos.rows.map((a) => a.chave.replace(/^(igreja-ligada|pedido):[^:]+/, '$1:<id>')),
      ['igreja-ligada:<id>', 'pedido:<id>:aprovado'],
    )
    assert.equal(
      avisos.rows[0].texto,
      'A secretaria do COMEP ligou o seu cadastro à igreja Igreja Fictícia Cadastrada. Você não está mais em regularização.',
    )
  })

  it('M-1: arquivar o associado fecha a regularização, e um pedido novo dele com a igreja escrita é aprovado', async () => {
    const m = await candidato('arquivado')
    await aprovarNaCarga(secretaria, m.pedido)
    assert.deepEqual(await aLigar(m.pessoa), [{ igreja_informada: IGREJA_ESCRITA }])

    // o cadastro feito por engano é arquivado (Situação › Arquivar cadastro): sai da lista dos "a ligar"
    await chamar(secretaria, 'update public.associados set arquivado_em = now() where pessoa_id = $1', [m.pessoa])
    assert.deepEqual(await aLigar(m.pessoa), [])
    const linha = await db.query<{ arquivada: boolean; ligada: boolean }>(
      'select arquivado_em is not null as arquivada, ligado_em is not null as ligada from public.ministros_a_ligar where pessoa_id = $1',
      [m.pessoa],
    )
    assert.deepEqual(linha.rows, [{ arquivada: true, ligada: false }], 'a linha fica, arquivada (nada se apaga)')

    // ele pede de novo, com outra igreja escrita: a aprovação passa e ele volta a ficar "a ligar", com a igreja nova
    const novo = await pedidoDaPessoa(m.usuario, m.pessoa, OUTRA_IGREJA_ESCRITA)
    await aprovarNaCarga(presidencia, novo)
    assert.deepEqual(await aLigar(m.pessoa), [{ igreja_informada: OUTRA_IGREJA_ESCRITA }])
  })

  it('M-1: a lista dos "a ligar" só mostra quem ainda é associado', async () => {
    const m = await candidato('sobra')
    await aprovarNaCarga(secretaria, m.pedido)
    // uma sobra de antes desta correção: o associado arquivado sem passar pelo gatilho (direto no banco)
    await db.query("set session_replication_role = 'replica'")
    await db.query('update public.associados set arquivado_em = now() where pessoa_id = $1', [m.pessoa])
    await db.query("set session_replication_role = 'origin'")
    assert.deepEqual(await aLigar(m.pessoa), [])
  })

  it('M-2: a anotação interna vai mascarada para a auditoria; o recado fica como está', async () => {
    const m = await candidato('notas')
    await aprovarNaCarga(secretaria, m.pedido)
    for (const [tipo, texto] of [
      ['recado', 'Seja bem-vindo ao COMEP!'],
      ['anotacao', 'Trouxe a credencial da denominação (teste).'],
    ])
      await chamar(secretaria, 'insert into public.notas_da_secretaria (pessoa_id, pedido_id, tipo, texto) values ($1, $2, $3, $4)', [
        m.pessoa,
        m.pedido,
        tipo,
        texto,
      ])
    const auditoria = await db.query<{ tipo: string; texto: string }>(
      `select dados_depois ->> 'tipo' as tipo, dados_depois ->> 'texto' as texto
       from public.auditoria where tabela = 'notas_da_secretaria' and dados_depois ->> 'pessoa_id' = $1 order by dados_depois ->> 'tipo'`,
      [m.pessoa],
    )
    assert.deepEqual(auditoria.rows, [
      { tipo: 'anotacao', texto: '(protegido)' },
      { tipo: 'recado', texto: 'Seja bem-vindo ao COMEP!' },
    ])
    // na própria tabela, a anotação continua inteira para quem pode ler
    const nota = await chamar(presidencia, "select texto from public.notas_da_secretaria where pessoa_id = $1 and tipo = 'anotacao'", [m.pessoa])
    assert.deepEqual(nota.rows, [{ texto: 'Trouxe a credencial da denominação (teste).' }])
  })
})
