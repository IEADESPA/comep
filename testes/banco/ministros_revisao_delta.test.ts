// A revisão do delta dos ministros (27/11/2026, PORTAO-ministros-delta.md):
//   - I-1: quem ainda não tem perfil (o candidato, com o pedido aberto) e o visitante do site leem a data do fim da
//     carga inicial, para as telas dele mostrarem o caminho da reunião (a secretaria confere, e ele vira associado) e
//     não o da assembleia. Só a data: a configuração continua fechada a eles;
//   - M-2: o aviso de repetido põe na frente quem já tem número, tira o próprio candidato ANTES de cortar em 10 e diz
//     quantos são ao todo (o "e mais N");
//   - M-4: as lacunas de teste: a falha DEPOIS do insert no cadastro não gasta número (o contador volta junto), o
//     contador começa do maior número que já existe, a tabela do contador é fechada a quem tem login, e o aviso de
//     repetido do pedido responde igual a quem não pode (o pedido que existe e o que não existe) e não lê o arquivado.
// Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { aplicarMigracao, como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

const BLOQUEADO_PELO_BANCO = 'P0001'
const SEM_PERMISSAO = '42501'
const TELEFONE = '(94) 97777-1234'

type Parecido = { pessoa_id: string; nome: string; numero_registro: number | null; situacao: string; mesmo: string[]; total: number }

describe('Ministros: a revisão do delta (I-1, M-2 e M-4)', () => {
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

  /** Um candidato novo (sem perfil) e o pedido dele, já enviado. */
  async function pedidoEnviado(apelido: string, nome: string, telefone: string | null = null) {
    const usuario = await criarUsuario(db, `${apelido}@teste.local`, nome)
    const pessoa = await pessoaDe(usuario)
    if (telefone) await db.query('update public.pessoas set telefone = $2 where id = $1', [pessoa, telefone])
    const r = await chamar(
      usuario,
      `insert into public.pedidos_associacao (pessoa_id, titulo_id, igreja_id, funcao, pastor_presidente,
         foto_caminho, comprovante_caminho, declara_principios_fe, declara_estatuto, consente_lgpd)
       values ($1, $2, $3, 'Pastor', false, $4, $5, true, true, true) returning id`,
      [pessoa, evangelista, igreja, `pessoas/${pessoa}/foto-1.jpg`, `pessoas/${pessoa}/comprovante-1.pdf`],
    )
    return { usuario, pessoa, pedido: (r.rows[0] as { id: string }).id }
  }
  /** Uma pessoa no cadastro, sem login e sem associação (como um cadastro de igreja ou de evento). */
  const pessoaSolta = async (nome: string, telefone: string) =>
    (await db.query<{ id: string }>('insert into public.pessoas (nome, telefone) values ($1, $2) returning id', [nome, telefone])).rows[0].id
  const cadastrarMinistro = (quem: string, nome: string, telefone: string, titulo = evangelista) =>
    chamar(quem, 'select public.cadastrar_associado($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) as id', [
      nome, null, telefone, titulo, null, igreja, null, null, null, null, false, false,
    ])
  const numeros = async () =>
    (await db.query<{ n: number }>('select numero_registro as n from public.associados order by numero_registro')).rows.map((r) => r.n)
  const parecidosDoPedido = (quem: string | null, pedido: string) =>
    como(db, quem, () => db.query<Parecido>('select * from public.parecidos_do_pedido($1)', [pedido])).then((r) => r.rows)

  before(async () => {
    db = await criarBanco()
    secretaria = await criarUsuario(db, 'secretaria@teste.local', 'Secretária de Teste')
    presidencia = await criarUsuario(db, 'presidencia@teste.local', 'Presidência de Teste')
    tesouraria = await criarUsuario(db, 'tesouraria@teste.local', 'Tesouraria de Teste')
    await darPerfil(db, secretaria, 'secretaria')
    await darPerfil(db, presidencia, 'presidencia')
    await darPerfil(db, tesouraria, 'tesouraria')
    evangelista = (await db.query<{ id: string }>("select id from public.titulos_ministeriais where nome = 'Evangelista'")).rows[0].id
    igreja = (await db.query<{ id: string }>("insert into public.igrejas (nome, cadastro) values ('Igreja Fictícia do Delta', 'completo') returning id"))
      .rows[0].id
    await db.query("update public.config_carga_inicial set termina_em = '2026-12-10'")
  })

  // ---------- I-1 ----------

  it('I-1: o candidato sem perfil, com o pedido aberto, lê a data do fim da carga inicial', async () => {
    const c = await pedidoEnviado('candidato-data', 'Candidato da Data')
    const perfis = await chamar(c.usuario, 'select perfil from public.perfis_acesso')
    assert.equal(perfis.rows.length, 0, 'o candidato não tem perfil nenhum')
    const r = await chamar(c.usuario, 'select public.fim_da_carga_inicial()::text as fim')
    assert.equal((r.rows[0] as { fim: string }).fim, '2026-12-10')
  })

  it('I-1: o visitante do site (sem login) também lê a data, e ela acompanha a mudança da presidência', async () => {
    const r = await chamar(null, 'select public.fim_da_carga_inicial()::text as fim')
    assert.equal((r.rows[0] as { fim: string }).fim, '2026-12-10')
    await chamar(presidencia, "update public.config_carga_inicial set termina_em = '2026-12-15'")
    const depois = await chamar(null, 'select public.fim_da_carga_inicial()::text as fim')
    assert.equal((depois.rows[0] as { fim: string }).fim, '2026-12-15')
    await db.query("update public.config_carga_inicial set termina_em = '2026-12-10'")
  })

  it('I-1: só a data: a configuração continua fechada a quem não é do COMEP, e ninguém de fora muda a data', async () => {
    const c = await pedidoEnviado('candidato-config', 'Candidato da Configuração')
    assert.equal((await chamar(c.usuario, 'select * from public.config_carga_inicial')).rows.length, 0)
    await assert.rejects(chamar(null, 'select * from public.config_carga_inicial'), erroComCodigo(SEM_PERMISSAO))
    const mudou = await chamar(c.usuario, "update public.config_carga_inicial set termina_em = '2999-01-01' returning 1")
    assert.equal(mudou.rows.length, 0, 'o candidato não muda a data')
    const fim = await db.query<{ fim: string }>('select termina_em::text as fim from public.config_carga_inicial')
    assert.equal(fim.rows[0].fim, '2026-12-10')
  })

  // ---------- M-2 ----------

  it('M-2: quem já tem número vem na frente, o candidato sai antes do corte em 10 e o total diz quantos são', async () => {
    // 11 pessoas soltas, "Aaa", com o mesmo telefone, e um ministro "Zzz" que já tem número
    for (let i = 1; i <= 11; i++) await pessoaSolta(`Aaa Repetido ${String(i).padStart(2, '0')}`, TELEFONE)
    await cadastrarMinistro(secretaria, 'Zzz Com Número', TELEFONE)
    // o candidato também se chama "Zzz" e usa o mesmo telefone
    const c = await pedidoEnviado('zzz-candidato', 'Zzz Candidato', TELEFONE)

    const lista = await parecidosDoPedido(secretaria, c.pedido)
    assert.equal(lista.length, 10, 'o aviso mostra até 10')
    assert.equal(lista[0].nome, 'Zzz Com Número', 'quem já tem número vem primeiro')
    assert.notEqual(lista[0].numero_registro, null)
    assert.ok(!lista.some((p) => p.pessoa_id === c.pessoa), 'o próprio candidato não aparece')
    assert.ok(lista.every((p) => p.total === 12), 'o total conta os 12 que batem (fora o candidato)')
  })

  it('M-2: o candidato que vem primeiro pelo nome não ocupa um dos 10 lugares', async () => {
    const telefone = '(94) 96666-4321'
    for (let i = 1; i <= 10; i++) await pessoaSolta(`Bbb Outro ${String(i).padStart(2, '0')}`, telefone)
    const c = await pedidoEnviado('aaa-candidato', 'Aaa Primeiro Candidato', telefone)
    const lista = await parecidosDoPedido(presidencia, c.pedido)
    assert.equal(lista.length, 10)
    assert.ok(!lista.some((p) => p.pessoa_id === c.pessoa))
    assert.ok(lista.every((p) => p.total === 10))
  })

  it('M-2: o "Cadastrar ministro" também recebe o total e a ordem (quem tem número primeiro)', async () => {
    const r = await chamar(secretaria, 'select * from public.parecidos_no_cadastro($1, $2, $3)', ['Nome Novo', null, TELEFONE])
    const lista = r.rows as Parecido[]
    assert.equal(lista.length, 10)
    assert.equal(lista[0].nome, 'Zzz Com Número')
    // os 11 "Aaa", o "Zzz" com número e o candidato "Zzz" (no "Cadastrar ministro" não há candidato a tirar)
    assert.ok(lista.every((p) => p.total === 13))
  })

  // ---------- M-4 ----------

  it('M-4 (D2): a falha DEPOIS do insert no cadastro (o título que não existe) não gasta número', async () => {
    const antes = await numeros()
    await assert.rejects(cadastrarMinistro(secretaria, 'Ministro do Título Errado', '(94) 95555-0001', '00000000-0000-0000-0000-00000000dead'))
    assert.deepEqual(await numeros(), antes, 'nenhum associado ficou')
    // o cadastrar_associado devolve a pessoa
    const r = await cadastrarMinistro(secretaria, 'Ministro do Título Certo', '(94) 95555-0002')
    const novo = await db.query<{ n: number }>('select numero_registro as n from public.associados where pessoa_id = $1', [(r.rows[0] as { id: string }).id])
    assert.equal(novo.rows[0].n, Math.max(0, ...antes) + 1, 'o número seguinte sai sem buraco')
  })

  it('M-4 (D14): a tabela do contador é fechada a quem tem login, até à presidência', async () => {
    for (const quem of [secretaria, presidencia]) {
      await assert.rejects(chamar(quem, 'select * from interno.numeracao_associados'), erroComCodigo(SEM_PERMISSAO))
      await assert.rejects(chamar(quem, 'update interno.numeracao_associados set ultimo = ultimo + 1'), erroComCodigo(SEM_PERMISSAO))
    }
  })

  it('M-4 (D9): o aviso do pedido responde igual a quem não pode, com o pedido que existe e o que não existe', async () => {
    const c = await pedidoEnviado('d9-candidato', 'Candidato D9')
    const naoExiste = '00000000-0000-0000-0000-000000000000'
    for (const quem of [tesouraria, c.usuario]) {
      for (const pedido of [c.pedido, naoExiste]) {
        await assert.rejects(parecidosDoPedido(quem, pedido), rejeitaCom(SEM_PERMISSAO, /^Só a secretaria ou a presidência procuram no cadastro\.$/))
      }
    }
    await assert.rejects(parecidosDoPedido(secretaria, naoExiste), rejeitaCom(BLOQUEADO_PELO_BANCO, /^Pedido não encontrado\.$/))
  })

  it('M-4 (D11): o aviso não lê o pedido arquivado', async () => {
    const c = await pedidoEnviado('d11-candidato', 'Candidato D11', TELEFONE)
    // o dono do banco arquiva (as regras do pedido barram mexer no pedido enviado: desligadas só aqui)
    await db.query('alter table public.pedidos_associacao disable trigger regras_pedido')
    await db.query('update public.pedidos_associacao set arquivado_em = now() where id = $1', [c.pedido])
    await db.query('alter table public.pedidos_associacao enable trigger regras_pedido')
    await assert.rejects(parecidosDoPedido(secretaria, c.pedido), rejeitaCom(BLOQUEADO_PELO_BANCO, /^Pedido não encontrado\.$/))
  })
})

describe('Ministros: o contador começa do maior número que já existe (M-4, D13)', () => {
  it('num banco que já tem associados, o primeiro número depois da migração é o maior + 1', async () => {
    const db = await criarBanco({ antesDe: '20261127130000' })
    await db.query("update public.config_carga_inicial set termina_em = '2999-12-31'")
    for (const nome of ['Antigo Um', 'Antigo Dois', 'Antigo Três']) {
      const p = await db.query<{ id: string }>('insert into public.pessoas (nome) values ($1) returning id', [nome])
      await db.query("insert into public.associados (pessoa_id, forma_admissao) values ($1, 'cadastro_inicial')", [p.rows[0].id])
    }
    const maior = (await db.query<{ m: number }>('select max(numero_registro) as m from public.associados')).rows[0].m
    // aplica o contador e o que vem depois dele
    for (const migracao of ['20261127130000', '20261127140000', '20261127140100', '20261128093000']) await aplicarMigracao(db, migracao)
    const p = await db.query<{ id: string }>("insert into public.pessoas (nome) values ('Depois do Contador') returning id")
    const r = await db.query<{ n: number }>(
      "insert into public.associados (pessoa_id, forma_admissao) values ($1, 'cadastro_inicial') returning numero_registro as n",
      [p.rows[0].id],
    )
    assert.equal(r.rows[0].n, maior + 1)
  })
})
