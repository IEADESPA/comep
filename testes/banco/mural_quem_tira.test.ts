// Mural (decisão da coordenação de 22/12/2026): a presidência também tira um aviso do ar, e só isso: não publica, não corrige e não traz de volta. A
// secretaria continua como estava, e ninguém mais tira. O sino e o celular acompanham (#225), e a Auditoria guarda quem
// tirou. Dados fictícios. Rodar: node --test testes/banco/mural_quem_tira.test.ts

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

const SEM_PERMISSAO = '42501'
const BLOQUEADO_PELO_BANCO = 'P0001'
const SEM_LIGACAO = '00000000-0000-4000-8000-000000000000'

describe('Mural: quem tira um aviso do ar', () => {
  let db: PGlite
  /** Um login de cada perfil, o de quem só criou a conta, o de quem é presidente só pelo mandato e o visitante. */
  const quem: Record<string, string | null> = { visitante: null }
  const TIRAM = ['secretaria', 'presidencia', 'presidente pelo mandato']

  const chamar = (nome: string, sql: string, params: unknown[] = []) => como(db, quem[nome], () => db.query(sql, params))
  const salvar = async (nome: string, id: string | null, titulo: string) =>
    ((await chamar(nome, 'select public.salvar_aviso($1, $2::jsonb) as id', [id, JSON.stringify({ titulo, texto: 'Texto do aviso.', no_site: true })])).rows[0] as { id: string }).id
  const tirar = (nome: string, id: string) => chamar(nome, 'select public.arquivar_aviso($1)', [id])
  const aviso = async (id: string) =>
    (await db.query<{ titulo: string; no_ar: boolean }>('select titulo, arquivado_em is null as no_ar from public.avisos where id = $1', [id])).rows[0]
  const pessoaDe = async (nome: string) => (await db.query<{ id: string }>('select id from public.pessoas where usuario_id = $1', [quem[nome]])).rows[0].id
  const vivas = async (id: string) =>
    (await db.query<{ id: string }>("select id from public.notificacoes where chave = 'aviso:' || $1 and arquivado_em is null", [id])).rows.length

  before(async () => {
    db = await criarBanco()
    const perfis = (await db.query<{ p: string }>('select unnest(enum_range(null::public.perfil_acesso))::text as p')).rows.map((r) => r.p)
    for (const nome of [...perfis, 'sem perfil', 'presidente pelo mandato']) {
      quem[nome] = await criarUsuario(db, `${nome.replaceAll(' ', '-')}@teste.local`, `Fictício (${nome})`)
      if (perfis.includes(nome)) await darPerfil(db, quem[nome], nome)
    }
    const presidente = await pessoaDe('presidente pelo mandato')
    await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [presidente])
    await db.query("insert into public.mandatos (pessoa_id, cargo, inicio, fim) values ($1, 'presidente', current_date - 5, current_date + 900)", [presidente])
  })

  it('a secretaria e a presidência tiram, pelo perfil ou pelo mandato; os outros, não', async () => {
    assert.ok(Object.keys(quem).length >= 10)
    for (const nome of Object.keys(quem)) {
      const id = await salvar('secretaria', null, `Aviso para ${nome}`)
      if (TIRAM.includes(nome)) {
        await tirar(nome, id)
        assert.equal((await aviso(id)).no_ar, false, nome)
      } else {
        await assert.rejects(tirar(nome, id), erroComCodigo(SEM_PERMISSAO), nome)
        // a permissão vem antes: quem não tira não descobre se o aviso existe
        await assert.rejects(tirar(nome, SEM_LIGACAO), erroComCodigo(SEM_PERMISSAO), nome)
        assert.equal((await aviso(id)).no_ar, true, nome)
      }
    }
  })

  it('a presidência não publica, não corrige, não traz de volta e não grava direto na tabela', async () => {
    const id = await salvar('secretaria', null, 'Só a secretaria escreve')
    for (const nome of ['presidencia', 'presidente pelo mandato']) {
      await assert.rejects(salvar(nome, null, 'Escrito pela presidência'), erroComCodigo(SEM_PERMISSAO))
      await assert.rejects(salvar(nome, id, 'Corrigido pela presidência'), erroComCodigo(SEM_PERMISSAO))
      await assert.rejects(chamar(nome, 'update public.avisos set arquivado_em = null, fixado = true where id = $1', [id]), erroComCodigo(SEM_PERMISSAO))
    }
    assert.deepEqual(await aviso(id), { titulo: 'Só a secretaria escreve', no_ar: true })
    await tirar('presidencia', id)
    await assert.rejects(salvar('presidencia', id, 'De volta'), erroComCodigo(SEM_PERMISSAO))
    // tirado, nem a secretaria o traz de volta, e tirar de novo diz que não há o que tirar
    await assert.rejects(salvar('secretaria', id, 'De volta'), erroComCodigo(BLOQUEADO_PELO_BANCO))
    for (const nome of TIRAM) await assert.rejects(tirar(nome, id), erroComCodigo(BLOQUEADO_PELO_BANCO))
    assert.deepEqual(await aviso(id), { titulo: 'Só a secretaria escreve', no_ar: false })
  })

  it('tirado pela presidência: sai do mural, do site, do sino e da fila do celular, e nada é apagado', async () => {
    await como(db, quem.ministro, async () => {
      await db.query(
        "select public.registrar_inscricao_push('https://fcm.googleapis.com/fcm/send/quem-tira', 'BOr4qKxS0Pj1t9pZ8sLmQwErTyUiOp1234567890abcdefghijk', 'aBcDeFgHiJkLmNoP', 'Celular · Chrome')",
      )
      await db.query(`select public.salvar_preferencias_avisos('{"silencio_noite": false}'::jsonb)`)
      // o envio leva até 3 por pessoa de cada vez: os dos testes de cima saem da fila
      await db.query('select public.marcar_notificacoes_lidas(null)')
    })
    const fica = await salvar('secretaria', null, 'Este fica')
    const sai = await salvar('secretaria', null, 'Este sai')
    const naFila = async () =>
      (await db.query<{ texto: string }>("select texto from interno.push_pendentes(500) where texto in ('Este fica', 'Este sai') order by texto")).rows.map((r) => r.texto)
    const noSite = async () =>
      ((await chamar('visitante', 'select public.avisos_publicos() as a')).rows[0] as { a: { titulo: string }[] }).a.map((a) => a.titulo).filter((t) => t.startsWith('Este'))
    const copias = await vivas(sai)
    assert.ok(copias > 0)
    assert.deepEqual(await naFila(), ['Este fica', 'Este sai'])
    assert.deepEqual((await noSite()).sort(), ['Este fica', 'Este sai'])

    await tirar('presidencia', sai)

    assert.equal(await vivas(sai), 0)
    assert.equal(await vivas(fica), copias)
    assert.deepEqual(await naFila(), ['Este fica'])
    assert.deepEqual(await noSite(), ['Este fica'])
    assert.equal((await chamar('ministro', 'select id from public.avisos where id = $1', [sai])).rows.length, 0)
    const guardadas = await db.query("select 1 from public.notificacoes where chave = 'aviso:' || $1", [sai])
    assert.equal(guardadas.rows.length, copias, 'as notificações ficam, arquivadas')
  })

  it('a Auditoria guarda quem tirou, e quando', async () => {
    for (const nome of TIRAM) {
      const id = await salvar('secretaria', null, `Registro de ${nome}`)
      await tirar(nome, id)
      const r = await db.query<{ usuario_id: string; antes: string | null; depois: string | null; titulo: string }>(
        `select usuario_id, dados_antes ->> 'arquivado_em' as antes, dados_depois ->> 'arquivado_em' as depois, dados_depois ->> 'titulo' as titulo
           from public.auditoria where tabela = 'avisos' and operacao = 'UPDATE' and registro_id = $1`,
        [id],
      )
      assert.equal(r.rows.length, 1, nome)
      assert.equal(r.rows[0].usuario_id, quem[nome], nome)
      assert.equal(r.rows[0].antes, null)
      assert.ok(r.rows[0].depois)
      assert.equal(r.rows[0].titulo, `Registro de ${nome}`)
    }
  })
})
