// O obrigatório não sai da credencial (PROJETO.md, 4.5): o banco recusa salvar e pôr em uso um desenho sem ele, com a
// mesma lista do editor (testes/unidade/apoio/desenhosSemObrigatorio.ts). A versão gravada antes não muda e continua
// funcionando enquanto estiver em uso. Dados fictícios. Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { MODELO_PADRAO, type ChaveObrigatorio } from '../../src/utilitarios/modeloCredencial.ts'
import { ACEITOS, RECUSADOS } from '../unidade/apoio/desenhosSemObrigatorio.ts'
import { como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

const BLOQUEADO_PELO_BANCO = 'P0001'

/** Como o banco diz cada um. */
const NOME: Record<ChaveObrigatorio, string> = {
  nome: 'o nome',
  numero: 'o nº de registro',
  validade: 'a validade',
  qr: 'o QR Code',
  foto: 'a foto',
  comep: 'o nome do COMEP',
  simbolo: 'o símbolo do COMEP',
  faixa: 'a faixa "Em readequação"',
}
const ORDEM = Object.keys(NOME) as ChaveObrigatorio[]
const recado = (faltam: ChaveObrigatorio[]) => ORDEM.filter((c) => faltam.includes(c)).map((c) => NOME[c]).join(', ')

describe('os obrigatórios da credencial, no banco', () => {
  let db: PGlite
  let secretaria: string
  let ministro: string
  let pessoaMinistro: string
  let grupo: string
  const id = { padrao: '', readequacao: '', grupo: '', exclusivo: '' }

  const um = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]
  const pedir = async <T>(sql: string, params: unknown[] = []) => (await como(db, secretaria, () => db.query<T>(sql, params))).rows[0]
  const salvar = (modelo: string, desenho: unknown, usar: boolean) =>
    pedir<{ v: string }>("select public.salvar_versao_modelo($1, $2::jsonb, 'Teste', $3) as v", [modelo, JSON.stringify(desenho), usar]).then((r) => r.v)
  const emUso = async (modelo: string) => (await um<{ v: string | null }>('select versao_id as v from public.credencial_modelos where id = $1', [modelo])).v
  const quantas = async () => (await um<{ n: number }>('select count(*)::int as n from public.modelos_credencial')).n

  /** Uma versão sem obrigatório, gravada antes da regra: direto na tabela. */
  async function deAntes(modelo: string, desenho: unknown) {
    return (await um<{ id: string }>("insert into public.modelos_credencial (modelo, descricao, modelo_id) values ($1::jsonb, 'De antes', $2) returning id", [JSON.stringify(desenho), modelo])).id
  }
  /** E posta em uso antes da regra. */
  async function deAntesEmUso(modelo: string, versao: string) {
    await db.exec('alter table public.credencial_modelos disable trigger proteger_modelo')
    await db.query('update public.credencial_modelos set versao_id = $1, em_uso = true where id = $2', [versao, modelo])
    await db.exec('alter table public.credencial_modelos enable trigger proteger_modelo')
  }

  before(async () => {
    db = await criarBanco()
    secretaria = await criarUsuario(db, 'secretaria@teste.local', 'Secretaria de Teste')
    ministro = await criarUsuario(db, 'ministro@teste.local', 'Ministro de Teste')
    await darPerfil(db, secretaria, 'secretaria')
    pessoaMinistro = (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [ministro])).id
    await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [pessoaMinistro])
    for (const tipo of ['padrao', 'readequacao'] as const) id[tipo] = (await um<{ id: string }>('select id from public.credencial_modelos where tipo = $1', [tipo])).id
    grupo = (await pedir<{ id: string }>("select public.salvar_modelo(null, '{\"nome\": \"Grupo de teste\"}'::jsonb) as id")).id
    id.grupo = grupo
  })

  for (const [nome, { tipo, desenho, faltam }] of Object.entries(RECUSADOS)) {
    it(`recusa: ${nome}`, async () => {
      const antes = [await emUso(id[tipo]), await quantas()]
      for (const usar of [true, false]) {
        await assert.rejects(salvar(id[tipo], desenho, usar), (e: Error) => {
          assert.ok(erroComCodigo(BLOQUEADO_PELO_BANCO)(e))
          assert.ok(e.message.includes(`não dá para ler: ${recado(faltam)}.`), e.message)
          return true
        })
      }
      assert.deepEqual([await emUso(id[tipo]), await quantas()], antes, 'nada se grava')
    })
  }

  for (const [nome, { tipo, desenho }] of Object.entries(ACEITOS)) {
    it(`aceita: ${nome}`, async () => {
      const versao = await salvar(id[tipo], desenho, true)
      assert.equal(await emUso(id[tipo]), versao)
    })
  }

  it('a faixa só é obrigatória no modelo de readequação', async () => {
    assert.ok(await salvar(grupo, RECUSADOS['a readequação sem a faixa'].desenho, true))
  })

  describe('a versão gravada antes da regra, sem um obrigatório', () => {
    const { desenho } = RECUSADOS['sem a foto']

    it('em uso, continua: a credencial sai com ela, e o modelo muda de nome, de ordem e de validade sem travar', async () => {
      const velha = await deAntes(id.padrao, desenho)
      await deAntesEmUso(id.padrao, velha)
      const d = (await como(db, ministro, () => db.query<{ d: { modelos: Record<string, { desenho: unknown }> } }>('select public.dados_credenciais($1::uuid[]) as d', [[pessoaMinistro]]))).rows[0].d
      assert.deepEqual(d.modelos[id.padrao].desenho, desenho)
      await pedir('select public.painel_modelos()')
      await db.query("update public.credencial_modelos set descricao = 'Outra descrição' where id = $1", [id.padrao])
      assert.equal(await emUso(id.padrao), velha)

      await deAntesEmUso(grupo, await deAntes(grupo, desenho))
      await pedir("select public.salvar_modelo($1, '{\"nome\": \"Grupo com outro nome\"}'::jsonb)", [grupo])
      await pedir('select public.ordenar_modelos($1)', [[grupo]])
      // a cópia nasce rascunho: ninguém recebe
      const copia = (await pedir<{ id: string }>("select public.duplicar_modelo($1, 'Cópia de teste') as id", [grupo])).id
      await assert.rejects(pedir('select public.por_modelo_em_uso($1, true)', [copia]), /não dá para ler: a foto\./)
    })

    it('o caminho para sair dela: o desenho do sistema, ou salvar um desenho completo', async () => {
      await pedir('select public.usar_versao_modelo($1, null)', [id.padrao])
      assert.equal(await emUso(id.padrao), null)
      const nova = await salvar(grupo, MODELO_PADRAO, true)
      assert.equal(await emUso(grupo), nova)
    })

    it('fora de uso, não volta: nem por "Usar" na lista de versões, nem por "Pôr em uso", nem pela função antiga', async () => {
      const recusa = /não dá para ler: a foto\. É obrigatório e não sai\. Abra o desenho no editor, acerte e salve\.$/
      const padrao = await deAntes(id.padrao, desenho)
      await assert.rejects(pedir('select public.usar_versao_modelo($1, $2)', [id.padrao, padrao]), recusa)
      await assert.rejects(pedir('select public.usar_modelo_credencial($1)', [padrao]), recusa)
      assert.equal(await emUso(id.padrao), null)

      const semFaixa = await deAntes(id.readequacao, RECUSADOS['a readequação sem a faixa'].desenho)
      await assert.rejects(pedir('select public.usar_versao_modelo($1, $2)', [id.readequacao, semFaixa]), /a faixa "Em readequação"/)

      // no rascunho, escolher a versão não a dá a ninguém; pôr em uso, sim
      await pedir('select public.por_modelo_em_uso($1, false)', [grupo])
      await pedir('select public.usar_versao_modelo($1, $2)', [grupo, await deAntes(grupo, desenho)])
      await assert.rejects(pedir('select public.por_modelo_em_uso($1, true)', [grupo]), recusa)
    })
  })

  it('medida que não é número também é recusada', async () => {
    const desenho = structuredClone(MODELO_PADRAO) as unknown as { frente: { elementos: object[] } }
    desenho.frente.elementos[0] = { ...desenho.frente.elementos[0], x: 'abc' }
    await assert.rejects(salvar(id.padrao, desenho, true))
  })
})
