// Quem vê e quem faz: as cinco decisões da coordenação do projeto de 22/12/2026 (os recibos ficam em recibos.test.ts e
// recibo_da_igreja.test.ts; a frase do pedido de retirada, em pedidos_regra.test.ts).
//   * Na Auditoria, o administrador técnico vê que houve uma mudança, onde e quando. A auditoria inteira é da presidência.
//   * O comprovante de pagamento é da própria pessoa, da tesouraria, da presidência e do Conselho Fiscal.
//   * Quem arquiva a ficha de associado de alguém é sempre outra pessoa.
//   * Quem é da diretoria e quer sair pede à presidência.
// Tudo direto no banco, como pela API. Dados fictícios. Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

const SEM_PERMISSAO = '42501'

type Resumo = { id: number; tabela: string; ocorrido_em: string }

describe('quem vê e quem faz (22/12/2026)', () => {
  let db: PGlite
  const conta: Record<string, string> = {}
  const pessoa: Record<string, string> = {}

  const chamar = (quem: string | null, sql: string, params: unknown[] = []) => como(db, quem && conta[quem], () => db.query(sql, params))
  const linhas = async <T>(quem: string | null, sql: string, params: unknown[] = []) => (await chamar(quem, sql, params)).rows as T[]
  const um = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]
  const recusa = (acao: Promise<unknown>) =>
    acao.then(
      () => assert.fail('devia recusar'),
      (e: { code?: string; message?: string }) => `${e.code}: ${e.message}`,
    )
  async function nova(nome: string, perfis: string[], associada = true) {
    conta[nome] = await criarUsuario(db, `${nome}@quemve.local`, `Fulano Segredo ${nome}`)
    pessoa[nome] = (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [conta[nome]])).id
    if (associada) await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [pessoa[nome]])
    for (const p of perfis) await darPerfil(db, conta[nome], p)
  }

  before(async () => {
    db = await criarBanco()
    await nova('presidencia', ['presidencia'])
    await nova('outraPresidencia', ['presidencia'])
    await nova('secretaria', ['secretaria'])
    await nova('outraSecretaria', ['secretaria'])
    await nova('tesouraria', ['tesouraria'])
    await nova('conselho', ['conselho_fiscal'])
    await nova('executivo', ['secretaria', 'tesouraria'])
    await nova('tecnico', ['admin_tecnico'], false)
    await nova('tecnicoSecretaria', ['admin_tecnico', 'secretaria'])
    await nova('tecnicoPresidencia', ['admin_tecnico', 'presidencia'])
    await nova('exTecnico', ['admin_tecnico'], false)
    await nova('ministro', [])
    await db.query("update public.perfis_acesso set arquivado_em = now() where pessoa_id = $1", [pessoa.exTecnico])
  })

  describe('a Auditoria do administrador técnico', () => {
    const resumo = (quem: string | null, desde: string | null = null, antesDe: number | null = null, areas: string[] | null = null, limite: number | null = 100) =>
      linhas<Resumo>(quem, 'select * from public.auditoria_resumida($1, $2, $3, $4)', [desde, antesDe, areas, limite])

    before(async () => {
      // o motivo da saída de um cargo, escrito pela presidência
      const mandato = (
        await um<{ id: string }>(
          "insert into public.mandatos (pessoa_id, cargo, inicio, fim) values ($1, 'primeiro_secretario', current_date - 100, current_date + 100) returning id",
          [pessoa.outraSecretaria],
        )
      ).id
      await db.query("update public.mandatos set encerrado_em = current_date - 1, motivo_encerramento = 'Motivo Segredo da saída' where id = $1", [mandato])
    })

    it('a tabela da auditoria só a presidência lê; nem contando, nem filtrando pelo valor, o técnico acha algo', async () => {
      const total = (await um<{ n: number }>('select count(*)::int as n from public.auditoria')).n
      for (const quem of ['presidencia', 'tecnicoPresidencia']) {
        assert.equal((await linhas<{ n: number }>(quem, 'select count(*)::int as n from public.auditoria'))[0].n, total, quem)
        assert.ok((await linhas(quem, "select id from public.auditoria where dados_depois ->> 'motivo_encerramento' like '%Segredo%'")).length > 0, quem)
      }
      for (const quem of ['tecnico', 'tecnicoSecretaria', 'exTecnico', 'secretaria', 'tesouraria', 'conselho', 'ministro']) {
        assert.equal((await linhas<{ n: number }>(quem, 'select count(*)::int as n from public.auditoria'))[0].n, 0, quem)
        assert.deepEqual(await linhas(quem, "select id from public.auditoria where dados_depois::text like '%Segredo%' or dados_antes is not null"), [], quem)
      }
      await assert.rejects(chamar(null, 'select id from public.auditoria'), erroComCodigo(SEM_PERMISSAO))
    })

    it('o técnico vê que houve a mudança, onde e quando: só estas três colunas, sem nome nem valor', async () => {
      for (const quem of ['tecnico', 'tecnicoSecretaria', 'tecnicoPresidencia']) {
        const lista = await resumo(quem)
        assert.ok(lista.some((r) => r.tabela === 'mandatos'), `${quem}: a mudança do mandato aparece`)
        for (const r of lista) assert.deepEqual(Object.keys(r), ['id', 'tabela', 'ocorrido_em'])
        const texto = JSON.stringify(lista)
        assert.doesNotMatch(texto, /Segredo|quemve\.local/, quem)
        for (const id of [...Object.values(pessoa), ...Object.values(conta)]) assert.ok(!texto.includes(id), `${quem}: nem o código de quem fez ou de quem é citado`)
      }
    })

    it('em partes, do mais novo ao mais antigo, com o período e a área', async () => {
      const tudo = (await db.query<{ id: number; tabela: string }>('select id::int as id, tabela from public.auditoria order by id desc limit 100')).rows
      const primeira = await resumo('tecnico', null, null, null, 5)
      assert.deepEqual(primeira.map((r) => Number(r.id)), tudo.slice(0, 5).map((r) => r.id))
      const segunda = await resumo('tecnico', null, Number(primeira[4].id), null, 5)
      assert.deepEqual(segunda.map((r) => Number(r.id)), tudo.slice(5, 10).map((r) => r.id))
      assert.deepEqual([...new Set((await resumo('tecnico', null, null, ['mandatos'])).map((r) => r.tabela))], ['mandatos'])
      assert.deepEqual(await resumo('tecnico', null, null, []), [], 'o assunto que não é de área nenhuma')
      assert.deepEqual(await resumo('tecnico', null, null, ["mandatos' or '1'='1"]), [], 'a injeção não acha nada')
      assert.deepEqual(await resumo('tecnico', '2999-01-01'), [])
      for (const limite of [null, 1_000_000, -1]) assert.ok((await resumo('tecnico', null, null, null, limite)).length <= 100, String(limite))
    })

    it('ninguém mais chama o resumo; o perfil retirado também não', async () => {
      for (const quem of ['exTecnico', 'secretaria', 'tesouraria', 'conselho', 'ministro', null]) await assert.rejects(resumo(quem), erroComCodigo(SEM_PERMISSAO), String(quem))
    })
  })

  describe('os comprovantes de pagamento, no armazenamento', () => {
    const veem = async (quem: string | null) =>
      (await linhas<{ name: string }>(quem, "select name from storage.objects where bucket_id = 'documentos' order by name")).map((x) => x.name.split('/').slice(1).join('/'))
    let doMinistro: string[]
    let daSecretaria: string[]

    before(async () => {
      const guardar = async (dono: string, nomes: string[]) => {
        for (const n of nomes) await db.query("insert into storage.objects (bucket_id, name) values ('documentos', $1)", [`pessoas/${pessoa[dono]}/${n}`])
        return nomes.map((n) => `${pessoa[dono]}/${n}`)
      }
      doMinistro = await guardar('ministro', ['comprovante-1.pdf', 'foto-1.jpg', 'pagamento-1.jpg', 'pagamento-2.pdf'])
      daSecretaria = await guardar('secretaria', ['pagamento-3.jpg'])
    })
    const pagamentos = (nomes: string[]) => nomes.filter((n) => n.includes('/pagamento-'))
    const outros = (nomes: string[]) => nomes.filter((n) => !n.includes('/pagamento-'))

    it('a secretaria vê a foto e o documento do título, e dos pagamentos só o dela mesma', async () => {
      assert.deepEqual(await veem('secretaria'), [...outros(doMinistro), ...daSecretaria].sort())
      assert.deepEqual(await veem('outraSecretaria'), outros(doMinistro).sort())
    })

    it('a presidência vê tudo; a tesouraria e o Conselho Fiscal, só os pagamentos; o secretário executivo, pelos dois perfis, tudo', async () => {
      const tudo = [...doMinistro, ...daSecretaria].sort()
      assert.deepEqual(await veem('presidencia'), tudo)
      assert.deepEqual(await veem('executivo'), tudo)
      for (const quem of ['tesouraria', 'conselho']) assert.deepEqual(await veem(quem), pagamentos(tudo), quem)
    })

    it('a própria pessoa vê os seus, inclusive o comprovante; o técnico e o visitante, nada', async () => {
      assert.deepEqual(await veem('ministro'), doMinistro)
      assert.deepEqual(await veem('tecnico'), [])
      assert.deepEqual(await veem(null), [])
    })

    it('com outra letra ou numa subpasta, o arquivo de pagamento também não abre para a secretaria', async () => {
      for (const n of ['Pagamento-9.jpg', 'a/pagamento-9.jpg']) await db.query("insert into storage.objects (bucket_id, name) values ('documentos', $1)", [`pessoas/${pessoa.ministro}/${n}`])
      assert.deepEqual(await veem('outraSecretaria'), outros(doMinistro).sort())
      await db.query("delete from storage.objects where name like '%agamento-9.jpg'")
    })
  })

  describe('arquivar a ficha de associado', () => {
    const PROPRIA = '42501: Ninguém arquiva a própria ficha: outra pessoa da secretaria ou da presidência precisa fazer isso.'
    const arquivar = (quem: string, alvo: string) =>
      chamar(quem, 'update public.associados set arquivado_em = now() where pessoa_id = $1 and arquivado_em is null', [pessoa[alvo]])
    const aberta = async (alvo: string) => (await um<{ n: number }>('select count(*)::int as n from public.associados where pessoa_id = $1 and arquivado_em is null', [pessoa[alvo]])).n === 1

    it('a própria, não: nem a secretaria, nem a presidência, nem quem tem os dois perfis', async () => {
      for (const quem of ['secretaria', 'presidencia', 'executivo', 'tecnicoPresidencia']) {
        assert.equal(await recusa(arquivar(quem, quem)), PROPRIA, quem)
        assert.ok(await aberta(quem), quem)
      }
    })

    it('no meio de uma lista com a própria, nada se arquiva', async () => {
      const lista = [pessoa.ministro, pessoa.secretaria]
      assert.equal(await recusa(chamar('secretaria', 'update public.associados set arquivado_em = now() where pessoa_id = any($1::uuid[])', [lista])), PROPRIA)
      assert.ok((await aberta('ministro')) && (await aberta('secretaria')))
    })

    it('mudar outro dado da própria ficha continua como era', async () => {
      assert.equal((await chamar('secretaria', "update public.associados set assembleia_ata = 'Ata fictícia' where pessoa_id = $1", [pessoa.secretaria])).affectedRows, 1)
    })

    it('a de outra pessoa, sim: a secretaria arquiva a do ministro e a de quem é da secretaria; a presidência, a da secretaria', async () => {
      await nova('porEngano', [])
      await nova('secretariaDois', ['secretaria'])
      await nova('secretariaTres', ['secretaria'])
      for (const [quem, alvo] of [['secretaria', 'porEngano'], ['secretaria', 'secretariaDois'], ['presidencia', 'secretariaTres']]) {
        await arquivar(quem, alvo)
        assert.ok(!(await aberta(alvo)), `${quem} arquiva ${alvo}`)
      }
    })

    it('quem não cuida do cadastro continua sem arquivar ninguém, nem a si', async () => {
      for (const quem of ['ministro', 'tesouraria', 'conselho', 'tecnico']) {
        for (const alvo of ['ministro', 'tesouraria', 'conselho']) assert.equal((await arquivar(quem, alvo)).affectedRows, 0, `${quem} · ${alvo}`)
      }
    })

    it('a rotina do banco, sem ninguém logado, continua arquivando', async () => {
      await nova('sobra', [])
      await db.query('update public.associados set arquivado_em = now() where pessoa_id = $1', [pessoa.sobra])
      assert.ok(!(await aberta('sobra')))
    })
  })

  describe('a saída de quem é da diretoria: a frase', () => {
    const desligar = (quem: string, alvo: string) => chamar(quem, "select public.registrar_desligamento($1, 'I', current_date, 'Carta fictícia')", [pessoa[alvo]])

    it('a presidência não registra o próprio desligamento, e a frase manda pedir à presidência', async () => {
      assert.equal(await recusa(desligar('presidencia', 'presidencia')), '42501: Ninguém registra o próprio desligamento: peça à presidência.')
    })

    it('a regra não muda: a secretaria não registra o de quem é da diretoria, nem o próprio; a presidência registra', async () => {
      for (const alvo of ['secretaria', 'tesouraria', 'presidencia']) {
        assert.equal(await recusa(desligar('secretaria', alvo)), '42501: Esta pessoa tem cargo ou perfil da diretoria: o registro é da presidência.', alvo)
      }
      await desligar('outraPresidencia', 'executivo')
      assert.equal((await um<{ situacao: string }>('select situacao from public.associados where pessoa_id = $1', [pessoa.executivo])).situacao, 'desligado')
    })
  })
})
