// A secretaria e a presidência também enviam a foto do ministro, pela ficha dele (decisão de 16/12/2026, issue #170), e
// ninguém mais envia a foto de outra pessoa. A regra vale nos dois lugares em que a foto mora: o arquivo, no balde
// "documentos" do armazenamento, e o caminho dele, em pessoas.foto_caminho, que só aceita o arquivo da foto da própria
// pessoa, venha de quem vier. Dados fictícios. Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import type { ItemDoHistorico } from '../../src/dados/igrejaEdita.ts'
import { fraseDoHistorico } from '../../src/utilitarios/historicoDosDados.ts'
import { aplicarMigracao, como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

const SEM_PERMISSAO = '42501'
const BLOQUEADO_PELO_BANCO = 'P0001'
const MIGRACAO = '20261216120000'

/** O pedido de associação como a tela o envia (a foto é opcional), pela própria pessoa. Devolve o id. */
async function pedir(db: PGlite, usuario: string, pessoa: string, igreja: string, foto: string | null): Promise<string> {
  const r = await como(db, usuario, () =>
    db.query<{ id: string }>(
      `insert into public.pedidos_associacao (pessoa_id, titulo_id, igreja_id, funcao, foto_caminho, comprovante_caminho,
         declara_principios_fe, declara_estatuto, consente_lgpd)
       values ($1, (select id from public.titulos_ministeriais where nome = 'Evangelista'), $2, 'Pastor auxiliar', $3, $4, true, true, true) returning id`,
      [pessoa, igreja, foto === null ? null : `pessoas/${pessoa}/${foto}`, `pessoas/${pessoa}/comprovante-1.jpg`],
    ),
  )
  return r.rows[0].id
}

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

  it('só de associado ativo: nem do desligado, nem do falecido, nem do cadastro arquivado, nem de quem não é associado', async () => {
    const foraDoCadastro: [string, string][] = [['não associado', naoAssociado], ['arquivado', arquivado]]
    for (const situacao of ['desligado', 'falecido']) {
      const pessoa = await semLogin(`Pr. Fictício ${situacao}`)
      await associar(pessoa)
      // a foto de quando era ativo continua no cadastro
      await gravar(quem.secretaria, pessoa, `pessoas/${pessoa}/foto-1.jpg`)
      await db.query('update public.associados set situacao = $2::public.situacao_associado where pessoa_id = $1', [pessoa, situacao])
      foraDoCadastro.push([situacao, pessoa])
    }
    for (const [caso, pessoa] of foraDoCadastro) {
      const [antes, caminho] = [await fotoDe(pessoa), `pessoas/${pessoa}/foto-2.jpg`]
      for (const perfil of ['secretaria', 'presidencia']) {
        await assert.rejects(enviar(quem[perfil], caminho), erroComCodigo(SEM_PERMISSAO), `${caso}, ${perfil}: o arquivo`)
        await assert.rejects(gravar(quem[perfil], pessoa, caminho), erroComCodigo(BLOQUEADO_PELO_BANCO), `${caso}, ${perfil}: o cadastro`)
      }
      assert.equal(await fotoDe(pessoa), antes, caso)
      assert.equal(await arquivos(caminho), 0, caso)
    }
    // tirar a foto não é enviar: continua podendo
    const [, desligado] = foraDoCadastro[2]
    await gravar(quem.secretaria, desligado, null)
    assert.equal(await fotoDe(desligado), null)
  })

  it('o jubilado e o ministro em readequação contam como ativos', async () => {
    const jubilado = await semLogin('Pr. Fictício Jubilado')
    await associar(jubilado)
    await db.query('update public.associados set jubilado = true where pessoa_id = $1', [jubilado])
    const emReadequacao = await semLogin('Pr. Fictício em Readequação')
    await associar(emReadequacao)
    const igreja = (await um<{ id: string }>("insert into public.igrejas (nome, cadastro) values ('Igreja Sem Registro Fictícia', 'sem_registro') returning id")).id
    await db.query("insert into public.vinculos_igreja (pessoa_id, igreja_id, funcao) values ($1, $2, 'Pastor auxiliar')", [emReadequacao, igreja])
    for (const pessoa of [jubilado, emReadequacao]) {
      const caminho = `pessoas/${pessoa}/foto-1.jpg`
      await enviar(quem.secretaria, caminho)
      await gravar(quem.secretaria, pessoa, caminho)
      assert.equal(await fotoDe(pessoa), caminho)
    }
  })

  it('a própria pessoa envia a dela como antes, também desligada ou ainda sem associação', async () => {
    const desligado = await criarUsuario(db, 'desligado.foto@teste.local', 'Pr. Fictício Desligado')
    await associar(await pessoaDe(desligado))
    await db.query("update public.associados set situacao = 'desligado' where pessoa_id = $1", [await pessoaDe(desligado)])
    const candidato = await criarUsuario(db, 'candidato.foto@teste.local', 'Candidato Fictício com Login')
    for (const usuario of [desligado, candidato]) {
      const id = await pessoaDe(usuario)
      const caminho = `pessoas/${id}/foto-1.jpg`
      await enviar(usuario, caminho)
      await gravar(usuario, id, caminho)
      assert.equal(await fotoDe(id), caminho)
    }
  })

  it('o cadastro só aceita o arquivo da foto: nem outro arquivo da pasta, nem da pasta de outra pessoa, venha de quem vier', async () => {
    const pasta = `pessoas/${pessoaMinistro}`
    const antes = await fotoDe(pessoaMinistro)
    for (const nome of [
      `${pasta}/pagamento-1.jpg`,
      `${pasta}/comprovante-1.jpg`,
      `${pasta}/comprovante-1.pdf`,
      `${pasta}/foto-1.pdf`,
      `${pasta}/foto-1.jpeg`,
      `${pasta}/foto-1.JPG`,
      `${pasta}/foto-1.PNG`,
      `${pasta}/foto-1.webp`,
      `${pasta}/Foto-1.jpg`,
      `${pasta}/foto-.jpg`,
      `${pasta}/foto-1.jpg.html`,
      `${pasta}/foto-1.jpg\n`,
      `${pasta}/minha-foto-1.jpg`,
      `${pasta}/a/foto-1.jpg`,
      `${pasta}//foto-1.jpg`,
      `${pasta}/../${semConta}/foto-1.jpg`,
      `/${pasta}/foto-1.jpg`,
      `pessoas/${semConta}/foto-1.jpg`,
      'foto-1.jpg',
      '',
    ]) {
      for (const usuario of [ministro, quem.secretaria, quem.presidencia]) {
        await assert.rejects(gravar(usuario, pessoaMinistro, nome), erroComCodigo(BLOQUEADO_PELO_BANCO), nome)
      }
      // o dono do banco, no SQL Editor, também passa pela regra
      await assert.rejects(db.query('update public.pessoas set foto_caminho = $1 where id = $2', [nome, pessoaMinistro]), erroComCodigo(BLOQUEADO_PELO_BANCO), nome)
    }
    await assert.rejects(
      db.query("insert into public.pessoas (id, nome, foto_caminho) values ('00000000-0000-4000-8000-0000000000aa', 'Pessoa Fictícia Nova', 'pessoas/00000000-0000-4000-8000-0000000000aa/pagamento-1.jpg')"),
      erroComCodigo(BLOQUEADO_PELO_BANCO),
    )
    assert.equal(await fotoDe(pessoaMinistro), antes)
  })

  it('sem login (o dono do banco: os dados de teste e uma restauração), a foto entra também para quem não é associado ativo', async () => {
    for (const pessoa of [naoAssociado, arquivado]) {
      await db.query('update public.pessoas set foto_caminho = $1 where id = $2', [`pessoas/${pessoa}/foto-semente.png`, pessoa])
      assert.equal(await fotoDe(pessoa), `pessoas/${pessoa}/foto-semente.png`)
      await db.query('update public.pessoas set foto_caminho = null where id = $1', [pessoa])
    }
  })

  it('o pedido de associação segue a mesma regra já no envio, e a aprovação leva a foto para o cadastro', async () => {
    const usuario = await criarUsuario(db, 'candidato.pedido@teste.local', 'Candidato Fictício do Pedido')
    const id = await pessoaDe(usuario)
    const igreja = (await um<{ id: string }>("insert into public.igrejas (nome) values ('Igreja Fictícia do Pedido') returning id")).id
    for (const arquivo of ['comprovante-1.jpg', 'pagamento-1.jpg', 'retrato.jpg', 'foto-1.jpeg', 'foto-1.pdf', 'a/foto-1.jpg']) {
      await assert.rejects(pedir(db, usuario, id, igreja, arquivo), erroComCodigo(BLOQUEADO_PELO_BANCO), arquivo)
    }
    const pedido = await pedir(db, usuario, id, igreja, 'foto-1700000000001.jpg')
    // devolvido, ele corrige: a foto trocada também passa pela regra
    await chamar(quem.secretaria, "update public.pedidos_associacao set situacao = 'pendencia', mensagem_pendencia = 'A foto ficou escura (teste).' where id = $1", [pedido])
    const trocar = (arquivo: string) =>
      chamar(usuario, "update public.pedidos_associacao set foto_caminho = $2, situacao = 'enviado' where id = $1", [pedido, `pessoas/${id}/${arquivo}`])
    await assert.rejects(trocar('comprovante-1.jpg'), erroComCodigo(BLOQUEADO_PELO_BANCO))
    await trocar('foto-1700000000002.jpg')
    await chamar(quem.secretaria, 'select public.aprovar_na_carga_inicial($1, null)', [pedido])
    assert.equal(await fotoDe(id), `pessoas/${id}/foto-1700000000002.jpg`)
  })

  it('o pedido sem foto continua a ser aceito (ela vem depois, por Meu perfil)', async () => {
    const usuario = await criarUsuario(db, 'candidato.semfoto@teste.local', 'Candidato Fictício Sem Foto')
    const id = await pessoaDe(usuario)
    const igreja = (await um<{ id: string }>("insert into public.igrejas (nome) values ('Igreja Fictícia Sem Foto') returning id")).id
    await chamar(quem.secretaria, 'select public.aprovar_na_carga_inicial($1, null)', [await pedir(db, usuario, id, igreja, null)])
    assert.equal(await fotoDe(id), null)
  })

  it('a política tem um nome que cabe nos 63 bytes do banco (o painel mostra inteiro)', async () => {
    // um nome maior seria cortado pelo banco, e não seria igual a este
    const r = await db.query<{ policyname: string }>("select policyname from pg_policies where schemaname = 'storage' and policyname like 'documentos:%enviam a foto%'")
    assert.deepEqual(r.rows.map((p) => p.policyname), ['documentos: a secretaria e a presidência enviam a foto'])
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

describe('a foto que já estava no cadastro quando a regra chegou', () => {
  it('a migração entra, não mexe em linha nenhuma, e o cadastro antigo continua a ser editado', async () => {
    const db = await criarBanco({ antesDe: MIGRACAO })
    const secretaria = await criarUsuario(db, 'secretaria.antes@teste.local', 'Ir. Fictícia de Antes')
    await darPerfil(db, secretaria, 'secretaria')
    const linhas: [string, string][] = []
    // a que o site grava desde o começo (foto-<hora>.jpg), a dos dados de teste e um nome qualquer
    for (const arquivo of ['foto-1763000000000.jpg', 'foto-semente.png', 'retrato.jpg']) {
      const { id } = (await db.query<{ id: string }>("insert into public.pessoas (nome) values ('Pr. Fictício Antigo') returning id")).rows[0]
      await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [id])
      await db.query('update public.pessoas set foto_caminho = $2 where id = $1', [id, `pessoas/${id}/${arquivo}`])
      linhas.push([id, `pessoas/${id}/${arquivo}`])
    }
    await aplicarMigracao(db, MIGRACAO)
    const gravar = (id: string, sql: string, params: unknown[]) => como(db, secretaria, () => db.query(`update public.pessoas set ${sql} where id = $1`, [id, ...params]))
    for (const [id, caminho] of linhas) {
      // outra mudança no cadastro, com ou sem a foto de sempre junto
      assert.equal((await gravar(id, 'telefone = $2', ['94990000000'])).affectedRows, 1, caminho)
      assert.equal((await gravar(id, 'telefone = $2, foto_caminho = $3', ['94990000001', caminho])).affectedRows, 1, caminho)
      assert.equal((await db.query<{ f: string }>('select foto_caminho as f from public.pessoas where id = $1', [id])).rows[0].f, caminho)
      // e a troca por uma foto de verdade
      assert.equal((await gravar(id, 'foto_caminho = $2', [`pessoas/${id}/foto-1.jpg`])).affectedRows, 1, caminho)
    }
    // os nomes que já existem também servem para gravar de novo
    const [id] = linhas[0]
    for (const arquivo of ['foto-1763000000000.jpg', 'foto-semente.png']) assert.equal((await gravar(id, 'foto_caminho = $2', [`pessoas/${id}/${arquivo}`])).affectedRows, 1)
  })

  it('o pedido em aberto, com qualquer nome, não trava: anda como antes, e a foto vai para o cadastro quando segue a regra', async () => {
    const db = await criarBanco({ antesDe: MIGRACAO })
    const secretaria = await criarUsuario(db, 'secretaria.pedidos@teste.local', 'Ir. Fictícia dos Pedidos')
    await darPerfil(db, secretaria, 'secretaria')
    const igreja = (await db.query<{ id: string }>("insert into public.igrejas (nome) values ('Igreja Fictícia de Antes') returning id")).rows[0].id
    const abertos: { usuario: string; pessoa: string; pedido: string; foto: string }[] = []
    for (const foto of ['foto-1763000000000.jpg', 'retrato.jpg']) {
      const usuario = await criarUsuario(db, `${foto}@antes.local`, 'Candidato Fictício de Antes')
      const pessoa = (await db.query<{ id: string }>('select id from public.pessoas where usuario_id = $1', [usuario])).rows[0].id
      abertos.push({ usuario, pessoa, pedido: await pedir(db, usuario, pessoa, igreja, foto), foto: `pessoas/${pessoa}/${foto}` })
    }
    await aplicarMigracao(db, MIGRACAO)
    const chamar = (quem: string, sql: string, params: unknown[]) => como(db, quem, () => db.query(sql, params))
    const devolver = (pedido: string) =>
      chamar(secretaria, "update public.pedidos_associacao set situacao = 'pendencia', mensagem_pendencia = 'Confira a função e a foto (teste).' where id = $1", [pedido])
    const reenviar = (a: (typeof abertos)[number], foto: string) =>
      chamar(a.usuario, "update public.pedidos_associacao set funcao = 'Pastor titular', foto_caminho = $2, situacao = 'enviado' where id = $1", [a.pedido, foto])
    const aprovar = (pedido: string) => chamar(secretaria, 'select public.aprovar_na_carga_inicial($1, null)', [pedido])
    const noCadastro = async (pessoa: string) => (await db.query<{ f: string | null }>('select foto_caminho as f from public.pessoas where id = $1', [pessoa])).rows[0].f
    // a secretaria devolve, e a pessoa corrige a função e manda de novo com a foto de sempre junto
    for (const a of abertos) {
      assert.equal((await devolver(a.pedido)).affectedRows, 1)
      assert.equal((await reenviar(a, a.foto)).affectedRows, 1, a.foto)
    }
    await aprovar(abertos[0].pedido)
    assert.equal(await noCadastro(abertos[0].pessoa), abertos[0].foto)
    // a que não é o arquivo da foto não vai para o cadastro; devolvido, com a foto nova, é aprovado
    await assert.rejects(aprovar(abertos[1].pedido), erroComCodigo(BLOQUEADO_PELO_BANCO))
    assert.equal(await noCadastro(abertos[1].pessoa), null)
    await devolver(abertos[1].pedido)
    const nova = `pessoas/${abertos[1].pessoa}/foto-1764000000000.jpg`
    await reenviar(abertos[1], nova)
    await aprovar(abertos[1].pedido)
    assert.equal(await noCadastro(abertos[1].pessoa), nova)
  })
})
