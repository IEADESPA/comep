// Mural (issue #225): corrigir ou tirar um aviso muda também a cópia no sino de cada pessoa e o que ainda não saiu para o
// celular. Nada se apaga, e ninguém é avisado de novo. Rodar: node --test testes/banco/mural_sino.test.ts

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { before, describe, it } from 'node:test'
import { enviarEmGrupos, type Pendente } from '../../supabase/functions/enviar-avisos/envio.ts'
import { aplicarMigracao, como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

const MIGRACAO = '20261222160000'
const SEM_PERMISSAO = '42501'

type Copia = {
  id: string
  pessoa_id: string
  texto: string
  lida_em: string | null
  push_enviado_em: string | null
  arquivado_em: string | null
  /** o que não pode mudar em caso nenhum: a ordem no sino, a chegada e as tentativas */
  fixo: string
}

/** O cenário: uma secretaria que publica e três ministros com o aparelho ligado e sem o silêncio da noite. */
async function cenario(db: PGlite) {
  const secretaria = await criarUsuario(db, 'secretaria@teste.local', 'Secretaria de Teste')
  await darPerfil(db, secretaria, 'secretaria')
  const ministros: string[] = []
  const pessoas: string[] = []
  for (let i = 1; i <= 3; i++) {
    const u = await criarUsuario(db, `m${i}@teste.local`, `Ministro Fictício ${i}`)
    const p = (await db.query<{ id: string }>('select id from public.pessoas where usuario_id = $1', [u])).rows[0].id
    await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [p])
    await como(db, u, async () => {
      await db.query(
        "select public.registrar_inscricao_push($1, 'BOr4qKxS0Pj1t9pZ8sLmQwErTyUiOp1234567890abcdefghijk', 'aBcDeFgHiJkLmNoP', 'Celular · Chrome')",
        [`https://fcm.googleapis.com/fcm/send/mural-${i}`],
      )
      await db.query(`select public.salvar_preferencias_avisos('{"silencio_noite": false}'::jsonb)`)
    })
    ministros.push(u)
    pessoas.push(p)
  }
  const salvar = (id: string | null, dados: Record<string, unknown>) =>
    como(db, secretaria, () => db.query<{ id: string }>('select public.salvar_aviso($1, $2::jsonb) as id', [id, JSON.stringify(dados)])).then(
      (r) => r.rows[0].id,
    )
  return {
    secretaria,
    ministros,
    pessoas,
    salvar,
    publicar: (titulo: string) => salvar(null, { titulo, texto: 'Texto do aviso.' }),
    corrigir: (id: string, titulo: string) => salvar(id, { titulo, texto: 'Texto do aviso.' }),
    tirar: (id: string) => como(db, secretaria, () => db.query('select public.arquivar_aviso($1)', [id])),
    copias: async (id: string) =>
      (
        await db.query<Copia>(
          `select id, pessoa_id, texto, lida_em, push_enviado_em, arquivado_em,
                  concat_ws('|', tipo, titulo, link, chave, urgente, quando, criado_em, push_tentativas) as fixo
             from public.notificacoes where chave = $1 order by pessoa_id`,
          [`aviso:${id}`],
        )
      ).rows,
    sino: async (u: string) =>
      (await como(db, u, () => db.query<{ r: { itens: { texto: string }[]; nao_lidas: number } }>('select public.minhas_notificacoes(50) as r'))).rows[0].r,
    pendentes: async () => (await db.query<Pendente>('select * from interno.push_pendentes(500)')).rows,
    conferir: async (ids: string[]) =>
      (await db.query<{ notificacao_id: string; titulo: string; texto: string }>('select * from interno.push_conferir($1::uuid[])', [ids])).rows,
    resultado: (linhas: { notificacao_id: string; inscricao_id: string }[], ok = true) =>
      db.query('select interno.push_resultado($1::jsonb)', [
        JSON.stringify(linhas.map((l) => ({ notificacao_id: l.notificacao_id, inscricao_id: l.inscricao_id, ok, status: ok ? 201 : 500 }))),
      ]),
  }
}

describe('Mural: o sino e o celular acompanham o aviso (#225)', () => {
  let db: PGlite
  let c: Awaited<ReturnType<typeof cenario>>
  const doAviso = async (textos: string[]) => (await c.pendentes()).filter((p) => textos.includes(p.texto))

  before(async () => {
    db = await criarBanco()
    c = await cenario(db)
  })

  it('título corrigido: o sino e o que ainda vai ao celular levam o novo; quem já leu ou já recebeu não é avisado de novo', async () => {
    const id = await c.publicar('Titulo com engano')
    assert.equal((await doAviso(['Titulo com engano'])).length, 3)
    // o 1º já leu no sino; ao 2º, o celular já mostrou; o 3º ainda espera
    await como(db, c.ministros[0], () => db.query('select public.marcar_notificacoes_lidas(null)'))
    const antes = await c.copias(id)
    const de = (lista: Copia[], i: number) => lista.find((n) => n.pessoa_id === c.pessoas[i])!
    await c.resultado((await c.pendentes()).filter((p) => p.notificacao_id === de(antes, 1).id))
    const meio = await c.copias(id)
    assert.ok(de(meio, 0).lida_em && de(meio, 1).push_enviado_em && !de(meio, 2).push_enviado_em)

    await c.corrigir(id, 'Título certo')

    const depois = await c.copias(id)
    assert.deepEqual(depois, meio.map((n) => ({ ...n, texto: 'Título certo' })), 'só o texto muda')
    for (const u of c.ministros) assert.equal((await c.sino(u)).itens.filter((n) => n.texto === 'Título certo').length, 1)
    assert.equal((await c.sino(c.ministros[0])).nao_lidas, 0, 'o lido continua lido')
    const fila = await doAviso(['Titulo com engano', 'Título certo'])
    assert.deepEqual(fila.map((p) => [p.notificacao_id, p.texto]), [[de(depois, 2).id, 'Título certo']])
    await c.tirar(id)
  })

  it('mudar o resto do aviso não mexe nas cópias', async () => {
    const id = await c.publicar('Só o texto muda')
    const antes = (await db.query("select id, atualizado_em from public.notificacoes where chave = $1 order by id", [`aviso:${id}`])).rows
    await c.salvar(id, { titulo: ' Só o texto muda ', texto: 'Outro texto.', no_site: true, fixado: true })
    assert.deepEqual((await db.query("select id, atualizado_em from public.notificacoes where chave = $1 order by id", [`aviso:${id}`])).rows, antes)
    await c.tirar(id)
  })

  it('a cópia já arquivada não volta com a correção do título, e outra notificação com a mesma chave não muda', async () => {
    const id = await c.publicar('Antes da correção')
    await db.query('update public.notificacoes set arquivado_em = now() where chave = $1 and pessoa_id = $2', [`aviso:${id}`, c.pessoas[0]])
    // quem publicou não recebe a cópia: a dela, com a mesma chave, é de outro assunto
    await db.query(
      "select interno.notificar(array(select id from public.pessoas where usuario_id = $1), 'recado', 'Recado', 'Um recado.', null, $2)",
      [c.secretaria, `aviso:${id}`],
    )
    const antes = await c.copias(id)
    assert.equal(antes.length, 4)
    await c.corrigir(id, 'Depois da correção')
    assert.deepEqual(
      await c.copias(id),
      antes.map((n) => (n.arquivado_em === null && n.texto !== 'Um recado.' ? { ...n, texto: 'Depois da correção' } : n)),
    )
    await c.tirar(id)
    assert.deepEqual((await c.copias(id)).filter((n) => n.arquivado_em === null).map((n) => n.texto), ['Um recado.'])
  })

  it('aviso tirado: sai do sino e da fila do celular, e nada é apagado; os outros avisos ficam', async () => {
    const fica = await c.publicar('Mesmo título')
    const sai = await c.publicar('Mesmo título')
    // uma cópia sem a ligação com o aviso, só com o mesmo título, e um recado: não são tocados
    await db.query("select interno.notificar($1::uuid[], 'mural', 'Aviso no mural', 'Mesmo título', '/avisos', null)", [[c.pessoas[0]]])
    await db.query("select interno.notificar($1::uuid[], 'recado', 'Recado', 'Mesmo título', null, 'recado:teste')", [[c.pessoas[0]]])
    const antes = await c.copias(sai)
    const naoLidas = (await c.sino(c.ministros[1])).nao_lidas

    await c.tirar(sai)

    const depois = await c.copias(sai)
    assert.equal(depois.length, 3)
    assert.ok(depois.every((n) => n.arquivado_em !== null))
    assert.deepEqual(depois.map((n) => ({ ...n, arquivado_em: null })), antes, 'só o arquivado_em muda')
    assert.equal((await c.sino(c.ministros[1])).nao_lidas, naoLidas - 1)
    assert.equal((await c.sino(c.ministros[0])).itens.filter((n) => n.texto === 'Mesmo título').length, 3, 'o que fica, o sem ligação e o recado')
    const naFila = new Set((await c.pendentes()).map((p) => p.notificacao_id))
    assert.ok(depois.every((n) => !naFila.has(n.id)))
    assert.ok((await c.copias(fica)).every((n) => n.arquivado_em === null && naFila.has(n.id)))
    await c.tirar(fica)
  })

  it('quem não é da secretaria continua sem corrigir nem tirar, e as cópias não mudam', async () => {
    const id = await c.publicar('Aviso de prova')
    const antes = await c.copias(id)
    for (const u of [c.ministros[0], null]) {
      await assert.rejects(como(db, u, () => db.query('select public.arquivar_aviso($1)', [id])), erroComCodigo(SEM_PERMISSAO))
      await assert.rejects(
        como(db, u, () => db.query(`select public.salvar_aviso($1, '{"titulo": "Outro", "texto": "Outro"}'::jsonb)`, [id])),
        erroComCodigo(SEM_PERMISSAO),
      )
    }
    assert.deepEqual(await c.copias(id), antes)
    await c.tirar(id)
  })

  describe('o aviso muda com o envio em curso (a rotina já pegou a lista)', () => {
    /** Uma rodada do envio, uma pessoa por grupo; `noMeio` roda depois do primeiro grupo. Devolve o que saiu. */
    async function rodada(textos: string[], noMeio: () => Promise<unknown>) {
      const lote = await doAviso(textos)
      const saiu: string[] = []
      let grupos = 0
      const r = await enviarEmGrupos(
        lote,
        async (p) => {
          saiu.push(p.texto)
          return 201
        },
        async (resultados) => {
          await db.query('select interno.push_resultado($1::jsonb)', [JSON.stringify(resultados)])
          if (++grupos === 1) await noMeio()
          return null
        },
        { porGrupo: 1, conferir: async (ids) => ({ valem: await c.conferir(ids), erro: null }) },
      )
      return { saiu, r, lote }
    }

    it('tirado: os grupos seguintes não saem, e o que já saiu fica anotado', async () => {
      const id = await c.publicar('Tirado no meio')
      const { saiu, lote } = await rodada(['Tirado no meio'], () => c.tirar(id))
      assert.equal(lote.length, 3)
      assert.deepEqual(saiu, ['Tirado no meio'])
      const copias = await c.copias(id)
      assert.ok(copias.every((n) => n.arquivado_em !== null))
      assert.equal(copias.filter((n) => n.push_enviado_em !== null).length, 1)
    })

    it('corrigido: os grupos seguintes saem com o título novo, e ninguém recebe duas vezes', async () => {
      const id = await c.publicar('Corrigido no meio')
      const { saiu } = await rodada(['Corrigido no meio'], () => c.corrigir(id, 'Já corrigido'))
      assert.deepEqual(saiu, ['Corrigido no meio', 'Já corrigido', 'Já corrigido'])
      assert.equal((await doAviso(['Corrigido no meio', 'Já corrigido'])).length, 0)
      await c.tirar(id)
    })

    it('o resultado que chega depois de tirado anota o envio e não traz a cópia de volta', async () => {
      const id = await c.publicar('Resultado atrasado')
      const lote = await doAviso(['Resultado atrasado'])
      await c.tirar(id)
      await c.resultado(lote.slice(0, 1))
      await c.resultado(lote.slice(1), false)
      const copias = await c.copias(id)
      assert.ok(copias.every((n) => n.arquivado_em !== null))
      assert.equal(copias.filter((n) => n.push_enviado_em !== null).length, 1)
      assert.equal((await doAviso(['Resultado atrasado'])).length, 0)
    })

    it('a conferência devolve o mesmo título e texto da lista, também no recado (com quem mandou)', async () => {
      const id = await c.publicar('Aviso igual')
      await como(db, c.secretaria, () =>
        db.query("select public.mandar_recado($1, 'recado', 'Recado da secretaria', 'Um recado de teste.')", [c.pessoas[2]]),
      )
      const lista = await c.pendentes()
      assert.ok(lista.some((p) => p.texto.startsWith('Mandado por Secretaria de Teste\n')))
      const chave = (p: { notificacao_id: string; titulo: string; texto: string }) => `${p.notificacao_id}|${p.titulo}|${p.texto}`
      assert.deepEqual((await c.conferir(lista.map((p) => p.notificacao_id))).map(chave).sort(), [...new Set(lista.map(chave))].sort())
      // o lido e o já enviado não valem mais
      const [a, b] = await c.copias(id)
      await db.query('update public.notificacoes set lida_em = now() where id = $1', [a.id])
      await db.query('update public.notificacoes set push_enviado_em = now() where id = $1', [b.id])
      assert.deepEqual(await c.conferir([a.id, b.id]), [])
      await c.tirar(id)
    })

    it('só o envio (service_role) confere', async () => {
      for (const u of [c.secretaria, null]) {
        await assert.rejects(como(db, u, () => db.query("select * from public.push_conferir('{}')")), erroComCodigo(SEM_PERMISSAO))
        await assert.rejects(como(db, u, () => db.query("select * from interno.push_conferir('{}')")), erroComCodigo(SEM_PERMISSAO))
      }
      await db.exec('set role service_role')
      try {
        assert.deepEqual((await db.query("select * from public.push_conferir('{}')")).rows, [])
      } finally {
        await db.exec('reset role')
      }
    })
  })

  describe('as colunas do aviso que a API entrega', () => {
    it('a tela lê as dela, e só elas saem pela API, para qualquer perfil', async () => {
      const id = await c.publicar('As colunas')
      const fonte = readFileSync(join(import.meta.dirname, '..', '..', 'src', 'dados', 'avisos.ts'), 'utf8')
      const daTela = /from\('avisos'\)\s*\.select\('([^']+)'\)/.exec(fonte)![1]
      for (const u of [c.secretaria, c.ministros[0]]) {
        const lidos = await como(db, u, () => db.query(`select ${daTela} from public.avisos where id = $1 order by fixado desc, criado_em desc`, [id]))
        assert.equal(lidos.rows.length, 1)
        for (const coluna of ['autor_id', 'criado_por', '*']) {
          await assert.rejects(como(db, u, () => db.query(`select ${coluna} from public.avisos`)), erroComCodigo(SEM_PERMISSAO))
        }
      }
      await assert.rejects(como(db, null, () => db.query('select id from public.avisos')), erroComCodigo(SEM_PERMISSAO))
      await c.tirar(id)
    })
  })
})

describe('Mural: os avisos corrigidos ou tirados antes da migração (#225)', () => {
  it('as cópias ligadas ao aviso são acertadas; a que não tem a ligação fica como está', async () => {
    const db = await criarBanco({ antesDe: MIGRACAO })
    const c = await cenario(db)
    const tirado = await c.publicar('Tirado antes')
    const corrigido = await c.publicar('Corrigido antes')
    const igual = await c.publicar('Sem mudança')
    await db.query("select interno.notificar($1::uuid[], 'mural', 'Aviso no mural', 'Tirado antes', '/avisos', null)", [[c.pessoas[0]]])
    // outro assunto com a mesma chave, em quem publicou (que não recebe a cópia): também fica como está
    await db.query(
      "select interno.notificar(array(select id from public.pessoas where usuario_id = $1), 'recado', 'Recado', 'Um recado.', null, $2)",
      [c.secretaria, `aviso:${tirado}`],
    )
    const recado = async () => (await db.query("select * from public.notificacoes where tipo = 'recado'")).rows
    const recadoAntes = await recado()
    await como(db, c.ministros[0], () => db.query('select public.marcar_notificacoes_lidas(null)'))
    await c.tirar(tirado)
    await c.corrigir(corrigido, 'Corrigido')
    const antes = { tirado: await c.copias(tirado), corrigido: await c.copias(corrigido), igual: await c.copias(igual) }
    assert.ok(antes.tirado.every((n) => n.arquivado_em === null) && antes.corrigido.every((n) => n.texto === 'Corrigido antes'), 'como era')

    await aplicarMigracao(db, MIGRACAO)

    const doMural = (lista: Copia[]) => lista.filter((n) => n.texto !== 'Um recado.')
    const tiradas = doMural(await c.copias(tirado))
    assert.ok(tiradas.length === 3 && tiradas.every((n) => n.arquivado_em !== null))
    assert.deepEqual(tiradas.map((n) => ({ ...n, arquivado_em: null })), doMural(antes.tirado))
    assert.deepEqual(await recado(), recadoAntes)
    assert.deepEqual(await c.copias(corrigido), antes.corrigido.map((n) => ({ ...n, texto: 'Corrigido' })))
    assert.deepEqual(await c.copias(igual), antes.igual)
    const solta = await db.query<{ arquivado_em: string | null }>("select arquivado_em from public.notificacoes where tipo = 'mural' and chave is null")
    assert.deepEqual(solta.rows, [{ arquivado_em: null }])
  })
})
