// A secretaria e a presidência também enviam a foto do ministro, pela ficha dele (decisão de 16/12/2026, issue #170), e
// ninguém mais envia a foto de outra pessoa. A regra vale nos dois lugares em que a foto mora: o arquivo, no balde
// "documentos" do armazenamento, e o caminho dele, em pessoas.foto_caminho. Dados fictícios. Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import type { ItemDoHistorico } from '../../src/dados/igrejaEdita.ts'
import { fraseDoHistorico } from '../../src/utilitarios/historicoDosDados.ts'
import { como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

const SEM_PERMISSAO = '42501'

describe('a foto do ministro enviada pela secretaria', () => {
  let db: PGlite
  let ministro: string
  let pessoaMinistro: string
  /** associado sem conta no sistema: o caso principal (a credencial impressa para quem não usa o sistema) */
  let semConta: string
  let naoAssociado: string
  let arquivado: string
  const quem: Record<string, string> = {}

  const chamar = (usuario: string | null, sql: string, params: unknown[] = []) => como(db, usuario, () => db.query(sql, params))
  const um = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]
  const pessoaDe = async (usuario: string) => (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [usuario])).id
  const semLogin = async (nome: string) => (await um<{ id: string }>('insert into public.pessoas (nome) values ($1) returning id', [nome])).id
  const associar = (pessoa: string) =>
    db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [pessoa])

  const enviar = (usuario: string | null, caminho: string) =>
    chamar(usuario, "insert into storage.objects (bucket_id, name) values ('documentos', $1)", [caminho])
  const gravar = (usuario: string | null, pessoa: string, caminho: string | null) =>
    chamar(usuario, 'update public.pessoas set foto_caminho = $1 where id = $2', [caminho, pessoa])
  const fotoDe = async (pessoa: string) => (await um<{ foto_caminho: string | null }>('select foto_caminho from public.pessoas where id = $1', [pessoa])).foto_caminho
  const arquivos = async (caminho: string) =>
    (await um<{ n: number }>("select count(*)::int as n from storage.objects where bucket_id = 'documentos' and name = $1", [caminho])).n

  before(async () => {
    db = await criarBanco()
    for (const perfil of ['secretaria', 'presidencia', 'tesouraria', 'conselho_fiscal', 'admin_tecnico', 'presidente_igreja']) {
      quem[perfil] = await criarUsuario(db, `${perfil}.foto@teste.local`, `Ir. Fictícia de ${perfil}`)
    }
    quem.outro_ministro = await criarUsuario(db, 'outro.foto@teste.local', 'Pr. Outro Fictício da Foto')
    ministro = await criarUsuario(db, 'ministro.foto@teste.local', 'Pr. Fictício da Foto')
    pessoaMinistro = await pessoaDe(ministro)
    semConta = await semLogin('Pr. Fictício Sem Conta')
    naoAssociado = await semLogin('Candidato Fictício')
    arquivado = await semLogin('Cadastro Fictício Arquivado')
    for (const p of [pessoaMinistro, semConta, arquivado, await pessoaDe(quem.outro_ministro), await pessoaDe(quem.presidente_igreja)]) await associar(p)
    await db.query('update public.associados set arquivado_em = now() where pessoa_id = $1', [arquivado])
    // o presidente de igreja preside a igreja dos dois: nem assim troca a foto deles
    const igreja = (await um<{ id: string }>("insert into public.igrejas (nome) values ('Igreja Fictícia da Foto') returning id")).id
    for (const [p, preside] of [[pessoaMinistro, false], [semConta, false], [await pessoaDe(quem.presidente_igreja), true]] as const) {
      await db.query('insert into public.vinculos_igreja (pessoa_id, igreja_id, funcao, pastor_presidente) values ($1, $2, $3, $4)', [p, igreja, 'Pastor auxiliar', preside])
    }
    for (const perfil of ['secretaria', 'presidencia', 'tesouraria', 'conselho_fiscal', 'admin_tecnico']) await darPerfil(db, quem[perfil], perfil)
  })

  for (const perfil of ['secretaria', 'presidencia']) {
    it(`${perfil}: envia e troca a foto de quem tem e de quem não tem conta no sistema`, async () => {
      for (const pessoa of [semConta, pessoaMinistro]) {
        for (const vez of [1, 2]) {
          const caminho = `pessoas/${pessoa}/foto-${perfil === 'secretaria' ? 17000000000 : 18000000000}${vez}.jpg`
          await enviar(quem[perfil], caminho)
          await gravar(quem[perfil], pessoa, caminho)
          assert.equal(await arquivos(caminho), 1)
          assert.equal(await fotoDe(pessoa), caminho)
        }
      }
    })
  }

  /**
   * Hoje, quem não é da secretaria nem da presidência também não lê o cadastro dos outros associados, e isso sozinho já
   * barraria o envio. Com a leitura aberta, sobra só a regra da foto: ela tem de recusar do mesmo jeito.
   */
  async function comALeituraDosAssociadosAberta(acao: () => Promise<void>) {
    await db.exec('create policy "teste: todos leem" on public.associados for select to authenticated using (true)')
    try {
      await acao()
    } finally {
      await db.exec('drop policy "teste: todos leem" on public.associados')
    }
  }

  for (const perfil of ['tesouraria', 'conselho_fiscal', 'admin_tecnico', 'presidente_igreja', 'outro_ministro']) {
    it(`${perfil}: não envia nem troca a foto de outra pessoa`, async () => {
      for (const pessoa of [semConta, pessoaMinistro]) {
        const [antes, caminho] = [await fotoDe(pessoa), `pessoas/${pessoa}/foto-1900000000001.jpg`]
        await assert.rejects(enviar(quem[perfil], caminho), erroComCodigo(SEM_PERMISSAO))
        // na tabela, a linha de outra pessoa nem é encontrada: nada muda (nem para tirar a foto)
        for (const novo of [caminho, null]) assert.equal((await gravar(quem[perfil], pessoa, novo)).affectedRows, 0)
        await comALeituraDosAssociadosAberta(() => assert.rejects(enviar(quem[perfil], caminho), erroComCodigo(SEM_PERMISSAO)))
        assert.equal(await fotoDe(pessoa), antes)
        assert.equal(await arquivos(caminho), 0)
      }
    })
  }

  it('sem login, nada', async () => {
    const caminho = `pessoas/${semConta}/foto-1900000000002.jpg`
    await assert.rejects(enviar(null, caminho), erroComCodigo(SEM_PERMISSAO))
    await assert.rejects(gravar(null, semConta, caminho), erroComCodigo(SEM_PERMISSAO))
  })

  it('quem deixou de ser da secretaria não envia mais', async () => {
    const antiga = await criarUsuario(db, 'antiga.foto@teste.local', 'Ir. Antiga Secretária Fictícia')
    await darPerfil(db, antiga, 'secretaria')
    await enviar(antiga, `pessoas/${semConta}/foto-2000000000001.jpg`)
    await db.query('update public.perfis_acesso set arquivado_em = now() where pessoa_id = $1', [await pessoaDe(antiga)])
    await assert.rejects(enviar(antiga, `pessoas/${semConta}/foto-2000000000002.jpg`), erroComCodigo(SEM_PERMISSAO))
  })

  it('na pasta de outra pessoa, a secretaria só põe a foto: nem comprovante, nem documento, nem outro lugar', async () => {
    const pasta = `pessoas/${semConta}`
    for (const nome of [
      `${pasta}/pagamento-1.jpg`,
      `${pasta}/comprovante-1.jpg`,
      `${pasta}/foto-1.pdf`,
      `${pasta}/foto-.jpg`,
      `${pasta}/foto-1.jpg.html`,
      `${pasta}/foto-1.jpg\n`,
      `${pasta}/a/foto-1.jpg`,
      `${pasta}/../${pessoaMinistro}/foto-1.jpg`,
      `${pasta}//foto-1.jpg`,
      `/${pasta}/foto-1.jpg`,
      `outra/${semConta}/${pasta}/foto-1.jpg`,
      `igrejas/${semConta}/foto-1.jpg`,
      'pessoas/nao-e-uma-pessoa/foto-1.jpg',
      'pessoas/00000000-0000-4000-8000-000000000000/foto-1.jpg',
    ]) {
      await assert.rejects(enviar(quem.secretaria, nome), erroComCodigo(SEM_PERMISSAO), nome)
    }
  })

  it('só de ministro: nem de quem não é associado, nem do cadastro arquivado', async () => {
    for (const pessoa of [naoAssociado, arquivado]) {
      await assert.rejects(enviar(quem.secretaria, `pessoas/${pessoa}/foto-1.jpg`), erroComCodigo(SEM_PERMISSAO))
    }
  })

  it('nada se sobrescreve nem se apaga, e a permissão não vale para os outros baldes', async () => {
    const caminho = `pessoas/${semConta}/foto-2100000000001.jpg`
    await enviar(quem.secretaria, caminho)
    for (const sql of ["update storage.objects set name = name || 'x' where name = $1", 'delete from storage.objects where name = $1']) {
      assert.equal((await chamar(quem.secretaria, sql, [caminho])).affectedRows, 0, sql)
    }
    for (const balde of ['credenciais', 'correcoes', 'igrejas', 'atas']) {
      await assert.rejects(
        chamar(quem.secretaria, 'insert into storage.objects (bucket_id, name) values ($1, $2)', [balde, `pessoas/${semConta}/foto-3.jpg`]),
        erroComCodigo(SEM_PERMISSAO),
        balde,
      )
    }
  })

  it('o próprio ministro continua a enviar a dele', async () => {
    const caminho = `pessoas/${pessoaMinistro}/foto-2200000000001.jpg`
    await enviar(ministro, caminho)
    await gravar(ministro, pessoaMinistro, caminho)
    assert.equal(await fotoDe(pessoaMinistro), caminho)
  })

  it('"Quem mexeu nos meus dados": o ministro vê que a foto foi trocada, e por quem', async () => {
    const pessoa = await criarUsuario(db, 'historico.foto@teste.local', 'Pr. Fictício do Histórico')
    const id = await pessoaDe(pessoa)
    await associar(id)
    const caminho = `pessoas/${id}/foto-2300000000001.jpg`
    await enviar(quem.secretaria, caminho)
    await gravar(quem.secretaria, id, caminho)
    const r = await chamar(pessoa, 'select public.historico_dos_meus_dados() as h')
    const itens = (r.rows[0] as { h: ItemDoHistorico[] }).h
    const daFoto = itens.filter((i) => i.tipo === 'cadastro' && i.campos.includes('foto_caminho'))
    assert.deepEqual(
      daFoto.map((i) => fraseDoHistorico(i)).map(({ quem: nome, acao }) => `${nome} ${acao}`),
      ['Ir. Fictícia de secretaria mudou a sua foto'],
    )
    // o nome do dado, nunca o caminho do arquivo
    assert.ok(!JSON.stringify(itens).includes('foto-2300000000001'))
  })

  it('a credencial passa a ter a foto, sai da lista do que falta, e o QR Code mostra a foto nova', async () => {
    const pessoa = await semLogin('Pr. Fictício da Credencial')
    await associar(pessoa)
    const credencial = async () => {
      const r = await chamar(quem.secretaria, 'select public.dados_credenciais($1::uuid[]) as d', [[pessoa]])
      return (r.rows[0] as { d: { credenciais: { codigo: string; foto_caminho: string | null; pendencias: string[] }[] } }).d.credenciais[0]
    }
    assert.ok((await credencial()).pendencias.includes('Sem foto'))
    const caminho = `pessoas/${pessoa}/foto-2400000000001.jpg`
    await enviar(quem.secretaria, caminho)
    await gravar(quem.secretaria, pessoa, caminho)
    const c = await credencial()
    assert.equal(c.foto_caminho, caminho)
    assert.ok(!c.pendencias.includes('Sem foto'))
    // a tela lê a credencial atual (sem criar outra) e publica a cópia (src/dados/credencial.ts, atualizarFotoPublica)
    const atual = await chamar(
      quem.secretaria,
      'select codigo, foto_publica from public.credenciais where pessoa_id = $1 and substituida_em is null and renovada_em is null and arquivado_em is null',
      [pessoa],
    )
    assert.deepEqual(atual.rows, [{ codigo: c.codigo, foto_publica: null }])
    const copia = `${c.codigo}/foto-2400000000001.jpg`
    await chamar(quem.secretaria, "insert into storage.objects (bucket_id, name) values ('credenciais', $1)", [copia])
    await chamar(quem.secretaria, 'select public.registrar_foto_publica($1, $2)', [c.codigo, copia])
    const v = await chamar(null, 'select public.validar_credencial($1) as v', [c.codigo])
    assert.equal((v.rows[0] as { v: { foto_publica: string } }).v.foto_publica, copia)
  })
})
