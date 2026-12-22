// A tela Perfis de acesso da rodada 38 (perfis-2, 32.1, aprovada em 27/11/2026) e as decisões do presidente:
//   * "Dar um perfil" e "Tirar o perfil" pelas funções dar_perfil e tirar_perfil, sempre com o motivo, que fica na
//     auditoria; quem deu e quando ficam na própria linha; a pessoa recebe o aviso no sino;
//   * só a presidência dá e tira (como antes); só a quem já tem acesso ao sistema; os 4 perfis da tela;
//   * o "Administrador técnico" não se dá nem se tira pela tela nem pela API: só a IEADESPA, pelo banco (Q11, S9-06;
//     o tirar, decisão de 28/11/2026);
//   * o perfil dado à mão entrava sem prazo (Q10); desde a #102, tem data (testes/banco/perfis_com_data.test.ts);
//   * quem sai do COMEP (desligamento ou falecimento) perde as linhas dos perfis dados à mão (S9-10), sem derrubar o
//     último perfil de Presidência;
//   * o portão de 28/11/2026: a API não grava direto em perfis_acesso (dar e tirar só pelas funções, I-1 e T-1), e o
//     motivo passa pela mesma limpeza do nome e do telefone (M-1).
// Dados fictícios. Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { before, describe, it } from 'node:test'
import { como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

const SEM_PERMISSAO = '42501'
const BLOQUEADO_PELO_BANCO = 'P0001'

describe('Perfis de acesso: dados à mão pela tela (rodada 38)', () => {
  let db: PGlite
  let presidencia: string
  let secretaria: string
  let administrador: string
  const ministros: string[] = []
  const pessoas: string[] = []
  let semLogin: string
  let candidato: string
  let pessoaCandidato: string
  let pessoaPresidencia: string

  const chamar = (quem: string | null, sql: string, params: unknown[] = []) => como(db, quem, () => db.query(sql, params))
  const um = async <T>(quem: string | null, sql: string, params: unknown[] = []) =>
    (await chamar(quem, sql, params)).rows[0] as T
  const dar = (quem: string | null, pessoa: string, perfil: string, motivo: string | null = 'Ajudar a conferir os pedidos da reunião') =>
    um<{ id: string }>(quem, 'select public.dar_perfil($1, $2::public.perfil_acesso, $3) as id', [pessoa, perfil, motivo])
  const tirar = (quem: string | null, id: string, motivo: string | null = 'A reunião terminou') =>
    chamar(quem, 'select public.tirar_perfil($1, $2)', [id, motivo])
  const tem = async (quem: string, perfil: string) => (await um<{ t: boolean }>(quem, `select interno.tenho_perfil('${perfil}') as t`)).t
  const pessoaDe = async (usuario: string) =>
    (await db.query<{ id: string }>('select id from public.pessoas where usuario_id = $1', [usuario])).rows[0].id
  const associar = (pessoa: string) =>
    db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [pessoa])

  before(async () => {
    db = await criarBanco()
    presidencia = await criarUsuario(db, 'presidencia@teste.local', 'Pr. Paulo Fictício')
    secretaria = await criarUsuario(db, 'secretaria@teste.local', 'Ir. Rute Fictícia')
    administrador = await criarUsuario(db, 'admin@teste.local', 'Operador Fictício')
    await darPerfil(db, presidencia, 'presidencia')
    await darPerfil(db, secretaria, 'secretaria')
    await darPerfil(db, administrador, 'admin_tecnico')
    pessoaPresidencia = await pessoaDe(presidencia)
    for (let i = 1; i <= 6; i++) {
      const u = await criarUsuario(db, `m${i}@teste.local`, `Ministro Fictício ${i}`)
      ministros.push(u)
      pessoas.push(await pessoaDe(u))
      await associar(pessoas[i - 1])
    }
    // associado ativo que ainda não tem login (cadastrado pela secretaria)
    semLogin = (await db.query<{ id: string }>("insert into public.pessoas (nome) values ('Associado Sem Login Fictício') returning id")).rows[0].id
    await associar(semLogin)
    // login criado pelo site, que não é associado (não conferido)
    candidato = await criarUsuario(db, 'candidato@teste.local', 'Candidato Fictício')
    pessoaCandidato = await pessoaDe(candidato)
  })

  describe('dar um perfil', () => {
    it('a presidência dá a Secretaria com o motivo; a linha guarda quem deu, quando e o motivo, e vale na hora', async () => {
      const { id } = await dar(presidencia, pessoas[0], 'secretaria')
      const linha = (await db.query<{ criado_por: string; motivo: string; arquivado_em: string | null; hoje: boolean }>(
        'select criado_por, motivo, arquivado_em, criado_em::date = current_date as hoje from public.perfis_acesso where id = $1',
        [id],
      )).rows[0]
      assert.equal(linha.criado_por, presidencia)
      assert.equal(linha.motivo, 'Ajudar a conferir os pedidos da reunião')
      assert.equal(linha.arquivado_em, null)
      assert.equal(linha.hoje, true)
      assert.equal(await tem(ministros[0], 'secretaria'), true)
    })

    it('o motivo fica na auditoria', async () => {
      const r = await db.query<{ motivo: string }>(
        `select dados_depois->>'motivo' as motivo from public.auditoria
         where tabela = 'perfis_acesso' and operacao = 'INSERT' and dados_depois->>'pessoa_id' = $1 and dados_depois->>'perfil' = 'secretaria'`,
        [pessoas[0]],
      )
      assert.deepEqual(r.rows.map((l) => l.motivo), ['Ajudar a conferir os pedidos da reunião'])
    })

    it('a API lê quem deu e quando (a lista da tela), mas o motivo só aparece na auditoria', async () => {
      const r = await chamar(
        presidencia,
        "select pessoa_id, perfil, criado_por, criado_em from public.perfis_acesso where pessoa_id = $1 and perfil = 'secretaria'",
        [pessoas[0]],
      )
      assert.equal((r.rows[0] as { criado_por: string }).criado_por, presidencia)
      for (const quem of [presidencia, ministros[0], secretaria, administrador]) {
        await assert.rejects(chamar(quem, 'select motivo from public.perfis_acesso'), erroComCodigo(SEM_PERMISSAO))
        await assert.rejects(chamar(quem, 'select motivo_retirada from public.perfis_acesso'), erroComCodigo(SEM_PERMISSAO))
      }
      // a auditoria (presidência e administrador técnico) mostra
      const a = await chamar(
        presidencia,
        "select dados_depois->>'motivo' as motivo from public.auditoria where tabela = 'perfis_acesso' and dados_depois->>'pessoa_id' = $1 and dados_depois->>'perfil' = 'secretaria'",
        [pessoas[0]],
      )
      assert.equal((a.rows[0] as { motivo: string }).motivo, 'Ajudar a conferir os pedidos da reunião')
    })

    it('a pessoa recebe o aviso no sino, com quem deu', async () => {
      const r = await db.query<{ tipo: string; titulo: string; texto: string; enviada_por: string }>(
        'select tipo, titulo, texto, enviada_por from public.notificacoes where pessoa_id = $1',
        [pessoas[0]],
      )
      assert.equal(r.rows.length, 1)
      assert.equal(r.rows[0].tipo, 'recado')
      assert.match(r.rows[0].titulo, /Secretaria/)
      assert.match(r.rows[0].texto, /Pr\. Paulo Fictício/)
      assert.equal(r.rows[0].enviada_por, pessoaPresidencia)
    })

    it('só a presidência dá: a secretaria, o administrador técnico, o ministro e o candidato levam 42501, a pessoa existindo ou não', async () => {
      for (const quem of [secretaria, administrador, ministros[5], candidato]) {
        await assert.rejects(dar(quem, pessoas[1], 'tesouraria'), erroComCodigo(SEM_PERMISSAO))
        await assert.rejects(dar(quem, randomUUID(), 'tesouraria'), erroComCodigo(SEM_PERMISSAO))
      }
      assert.equal(await tem(ministros[1], 'tesouraria'), false)
    })

    it('o visitante nem chama a função', async () => {
      await assert.rejects(dar(null, pessoas[1], 'tesouraria'), erroComCodigo(SEM_PERMISSAO))
    })

    it('o Administrador técnico não se dá pela tela nem direto na tabela: só pelo dono do banco (Q11)', async () => {
      await assert.rejects(dar(presidencia, pessoas[1], 'admin_tecnico'), erroComCodigo(SEM_PERMISSAO))
      await assert.rejects(
        chamar(presidencia, "insert into public.perfis_acesso (pessoa_id, perfil) values ($1, 'admin_tecnico')", [pessoaCandidato]),
        erroComCodigo(SEM_PERMISSAO),
      )
      // o dono do banco (a IEADESPA, no SQL Editor) continua dando
      await darPerfil(db, candidato, 'admin_tecnico')
      assert.equal(await tem(candidato, 'admin_tecnico'), true)
    })

    it('os perfis automáticos (Ministro e Presidente de igreja) não se dão por aqui', async () => {
      await assert.rejects(dar(presidencia, semLogin, 'ministro'), erroComCodigo(BLOQUEADO_PELO_BANCO))
      await assert.rejects(dar(presidencia, pessoas[1], 'presidente_igreja'), erroComCodigo(BLOQUEADO_PELO_BANCO))
    })

    it('sem o motivo (ou com menos de 3 letras, ou mais de 500), não dá', async () => {
      for (const motivo of [null, '', '   ', 'ok', 'x'.repeat(501)]) {
        await assert.rejects(dar(presidencia, pessoas[1], 'tesouraria', motivo), erroComCodigo(BLOQUEADO_PELO_BANCO))
      }
      assert.equal(await tem(ministros[1], 'tesouraria'), false)
    })

    it('só a quem já tem acesso ao sistema (login) e está no cadastro', async () => {
      await assert.rejects(dar(presidencia, semLogin, 'tesouraria'), erroComCodigo(BLOQUEADO_PELO_BANCO))
      await assert.rejects(dar(presidencia, randomUUID(), 'tesouraria'), erroComCodigo(BLOQUEADO_PELO_BANCO))
    })

    it('as regras de antes continuam: ninguém dá a si mesmo; só a associado ativo; Conselho Fiscal × diretoria', async () => {
      await assert.rejects(dar(presidencia, pessoaPresidencia, 'tesouraria'), erroComCodigo(SEM_PERMISSAO))
      await assert.rejects(dar(presidencia, pessoaCandidato, 'tesouraria'), erroComCodigo(BLOQUEADO_PELO_BANCO))
      // o ministro 1 tem a Secretaria: o Conselho Fiscal não vai para ele
      await assert.rejects(dar(presidencia, pessoas[0], 'conselho_fiscal'), erroComCodigo(BLOQUEADO_PELO_BANCO))
    })

    it('o perfil que a pessoa já tem não se dá de novo, e a mensagem diz', async () => {
      await assert.rejects(dar(presidencia, pessoas[0], 'secretaria'), (erro: unknown) => {
        const e = erro as { code?: string; message?: string }
        return e.code === BLOQUEADO_PELO_BANCO && /já tem o perfil Secretaria/.test(e.message ?? '')
      })
    })
  })

  describe('tirar um perfil', () => {
    let linha: string

    before(async () => {
      linha = (await dar(presidencia, pessoas[1], 'tesouraria', 'Ajudar a tesouraria na reunião')).id
    })

    it('só a presidência tira: os outros levam 42501, a linha existindo ou não', async () => {
      for (const quem of [secretaria, administrador, ministros[5], candidato]) {
        await assert.rejects(tirar(quem, linha), erroComCodigo(SEM_PERMISSAO))
        await assert.rejects(tirar(quem, randomUUID()), erroComCodigo(SEM_PERMISSAO))
      }
      await assert.rejects(tirar(null, linha), erroComCodigo(SEM_PERMISSAO))
      assert.equal(await tem(ministros[1], 'tesouraria'), true)
    })

    it('sem o motivo, não tira', async () => {
      for (const motivo of [null, '', '  ', 'x'.repeat(501)]) {
        await assert.rejects(tirar(presidencia, linha, motivo), erroComCodigo(BLOQUEADO_PELO_BANCO))
      }
      assert.equal(await tem(ministros[1], 'tesouraria'), true)
    })

    it('a presidência tira com o motivo: a pessoa perde o acesso na hora; o motivo e quem tirou ficam na auditoria', async () => {
      await tirar(presidencia, linha)
      assert.equal(await tem(ministros[1], 'tesouraria'), false)
      const r = await db.query<{ motivo: string; usuario_id: string }>(
        `select dados_depois->>'motivo_retirada' as motivo, usuario_id from public.auditoria
         where tabela = 'perfis_acesso' and registro_id = $1 and operacao = 'UPDATE' and dados_depois->>'arquivado_em' is not null`,
        [linha],
      )
      assert.deepEqual(r.rows, [{ motivo: 'A reunião terminou', usuario_id: presidencia }])
    })

    it('o perfil já tirado, o automático e o que não existe: a presidência recebe a mensagem', async () => {
      await assert.rejects(tirar(presidencia, linha), erroComCodigo(BLOQUEADO_PELO_BANCO))
      await assert.rejects(tirar(presidencia, randomUUID()), erroComCodigo(BLOQUEADO_PELO_BANCO))
      const ministro = (await db.query<{ id: string }>(
        "select id from public.perfis_acesso where pessoa_id = $1 and perfil = 'ministro' and arquivado_em is null",
        [pessoas[1]],
      )).rows[0].id
      await assert.rejects(tirar(presidencia, ministro), erroComCodigo(BLOQUEADO_PELO_BANCO))
    })

    it('o Administrador técnico não se tira pela tela nem direto na tabela: só pelo dono do banco (28/11/2026)', async () => {
      const admin = (await db.query<{ id: string }>(
        "select id from public.perfis_acesso where pessoa_id = $1 and perfil = 'admin_tecnico' and arquivado_em is null",
        [pessoaCandidato],
      )).rows[0].id
      await assert.rejects(tirar(presidencia, admin, 'Não é o operador da IEADESPA'), erroComCodigo(SEM_PERMISSAO))
      const arquivarDireto = 'update public.perfis_acesso set arquivado_em = now() where id = $1'
      await assert.rejects(chamar(presidencia, arquivarDireto, [admin]), erroComCodigo(SEM_PERMISSAO))
      // nem o próprio administrador técnico: a API só lê a tabela (portão de 28/11/2026)
      await assert.rejects(chamar(administrador, arquivarDireto, [admin]), erroComCodigo(SEM_PERMISSAO))
      assert.equal(await tem(candidato, 'admin_tecnico'), true)
      // o dono do banco (a IEADESPA, no SQL Editor) continua tirando
      await db.query('update public.perfis_acesso set arquivado_em = now() where id = $1', [admin])
      assert.equal(await tem(candidato, 'admin_tecnico'), false)
    })

    it('o último perfil de Presidência continua protegido', async () => {
      const propria = (await db.query<{ id: string }>(
        "select id from public.perfis_acesso where pessoa_id = $1 and perfil = 'presidencia' and arquivado_em is null",
        [pessoaPresidencia],
      )).rows[0].id
      await assert.rejects(tirar(presidencia, propria, 'Saindo da presidência'), erroComCodigo(BLOQUEADO_PELO_BANCO))
      assert.equal(await tem(presidencia, 'presidencia'), true)
    })
  })

  describe('quem sai do COMEP perde as linhas dos perfis dados à mão (S9-10)', () => {
    const ativas = async (pessoa: string) =>
      (await db.query<{ perfil: string }>(
        'select perfil::text from public.perfis_acesso where pessoa_id = $1 and arquivado_em is null order by perfil',
        [pessoa],
      )).rows.map((l) => l.perfil)

    it('o desligamento arquiva a Tesouraria dada à mão, com o motivo', async () => {
      await dar(presidencia, pessoas[2], 'tesouraria')
      await chamar(presidencia, "select public.registrar_desligamento($1, 'I', current_date, 'Carta fictícia do associado')", [pessoas[2]])
      assert.deepEqual(await ativas(pessoas[2]), [])
      const r = await db.query<{ motivo_retirada: string }>(
        "select motivo_retirada from public.perfis_acesso where pessoa_id = $1 and perfil = 'tesouraria'",
        [pessoas[2]],
      )
      assert.match(r.rows[0].motivo_retirada, /saiu do COMEP/i)
    })

    it('o falecimento arquiva o Conselho Fiscal dado à mão', async () => {
      await dar(presidencia, pessoas[3], 'conselho_fiscal')
      await chamar(presidencia, 'select public.registrar_falecimento($1, current_date, null)', [pessoas[3]])
      assert.deepEqual(await ativas(pessoas[3]), [])
    })

    it('o desligamento arquiva a Secretaria e a Presidência dadas à mão, quando não é a última Presidência (M-3)', async () => {
      const usuario = await criarUsuario(db, 'm7@teste.local', 'Ministro Fictício 7')
      const pessoa = await pessoaDe(usuario)
      await associar(pessoa)
      await dar(presidencia, pessoa, 'secretaria')
      await dar(presidencia, pessoa, 'presidencia', 'Vice-presidente na reunião (fictício)')
      await chamar(presidencia, "select public.registrar_desligamento($1, 'I', current_date, 'Carta fictícia do associado')", [pessoa])
      assert.deepEqual(await ativas(pessoa), [])
      const r = await db.query<{ perfil: string; motivo_retirada: string }>(
        "select perfil::text, motivo_retirada from public.perfis_acesso where pessoa_id = $1 and perfil in ('secretaria', 'presidencia') order by perfil",
        [pessoa],
      )
      assert.deepEqual(r.rows.map((l) => l.perfil), ['presidencia', 'secretaria'])
      for (const l of r.rows) assert.match(l.motivo_retirada, /saiu do COMEP/i)
      assert.equal(await tem(presidencia, 'presidencia'), true)
    })

    it('o último perfil de Presidência não derruba o desligamento (e já não vale, porque a pessoa saiu)', async () => {
      // o ministro 5 recebe a Presidência e tira a de quem deu: fica sendo a única
      const deleNovo = (await dar(presidencia, pessoas[4], 'presidencia', 'Presidente eleito (fictício)')).id
      const daAntiga = (await db.query<{ id: string }>(
        "select id from public.perfis_acesso where pessoa_id = $1 and perfil = 'presidencia' and arquivado_em is null",
        [pessoaPresidencia],
      )).rows[0].id
      await tirar(ministros[4], daAntiga, 'Fim da gestão (fictício)')
      // o dono do banco registra a saída dele (ninguém mais tem a Presidência)
      await db.query("update public.associados set situacao = 'desligado' where pessoa_id = $1", [pessoas[4]])
      const linha = (await db.query<{ arquivado_em: string | null }>('select arquivado_em from public.perfis_acesso where id = $1', [deleNovo])).rows[0]
      assert.equal(linha.arquivado_em, null)
      assert.equal(await tem(ministros[4], 'presidencia'), false)
    })
  })

  describe('as correções do portão (28/11/2026)', () => {
    // quem tinha a Presidência saiu do COMEP na parte de cima: o dono do banco a dá a outra pessoa
    let presidente2: string
    const linhaAtiva = async (pessoa: string, perfil: string) =>
      (await db.query<{ id: string }>(
        'select id from public.perfis_acesso where pessoa_id = $1 and perfil = $2::public.perfil_acesso and arquivado_em is null',
        [pessoa, perfil],
      )).rows[0]?.id

    before(async () => {
      presidente2 = await criarUsuario(db, 'presidencia2@teste.local', 'Pr. Tiago Fictício')
      await darPerfil(db, presidente2, 'presidencia')
    })

    describe('o motivo sem os caracteres que não aparecem (M-1)', () => {
      // a mesma limpeza do nome e do telefone (interno.sem_invisiveis): o invisível sai, o espaço diferente vira espaço
      const soInvisiveis = ['​​​​', '﻿‍‌‎‏⁠', '​ o​k ­⁠']

      it('só com caracteres invisíveis (ou com menos de 3 letras à vista), não dá nem tira', async () => {
        for (const motivo of soInvisiveis) {
          await assert.rejects(dar(presidente2, pessoas[1], 'tesouraria', motivo), erroComCodigo(BLOQUEADO_PELO_BANCO))
        }
        assert.equal(await tem(ministros[1], 'tesouraria'), false)
        const { id } = await dar(presidente2, pessoas[1], 'tesouraria', 'Ajudar na conferência da reunião')
        for (const motivo of soInvisiveis) {
          await assert.rejects(tirar(presidente2, id, motivo), erroComCodigo(BLOQUEADO_PELO_BANCO))
        }
        assert.equal(await tem(ministros[1], 'tesouraria'), true)
      })

      it('o motivo fica guardado sem o que não aparece', async () => {
        const antiga = await linhaAtiva(pessoas[1], 'tesouraria')
        assert.ok(antiga)
        await tirar(presidente2, antiga, 'Fim​ da ajuda⁠ ')
        const { id: nova } = await dar(presidente2, pessoas[1], 'tesouraria', ' Voltou​ a ajudar\t na\nreunião ')
        const linha = async (id: string) =>
          (await db.query<{ motivo: string | null; motivo_retirada: string | null }>(
            'select motivo, motivo_retirada from public.perfis_acesso where id = $1',
            [id],
          )).rows[0]
        assert.equal((await linha(antiga)).motivo_retirada, 'Fim da ajuda')
        assert.equal((await linha(nova)).motivo, 'Voltou a ajudar na reunião')
      })
    })

    describe('a API não grava direto na tabela: dar e tirar só pelas funções (I-1 e T-1)', () => {
      const inserir = 'insert into public.perfis_acesso (pessoa_id, perfil) values ($1, $2::public.perfil_acesso)'
      const arquivar = 'update public.perfis_acesso set arquivado_em = now() where id = $1'

      it('a presidência não insere direto: nem sem o motivo, nem a quem não tem login, nem o perfil automático', async () => {
        const tentativas: [string, string][] = [
          [pessoas[5], 'tesouraria'],
          [semLogin, 'secretaria'],
          [pessoas[5], 'presidente_igreja'],
        ]
        for (const [pessoa, perfil] of tentativas) {
          await assert.rejects(chamar(presidente2, inserir, [pessoa, perfil]), erroComCodigo(SEM_PERMISSAO))
          assert.equal(await linhaAtiva(pessoa, perfil), undefined)
        }
      })

      it('a presidência não arquiva direto: nem o perfil dado à mão, nem o Ministro; pela função, com o motivo, tira', async () => {
        const dada = (await dar(presidente2, pessoas[5], 'secretaria')).id
        const ministro = await linhaAtiva(pessoas[5], 'ministro')
        for (const id of [dada, ministro]) {
          await assert.rejects(chamar(presidente2, arquivar, [id]), erroComCodigo(SEM_PERMISSAO))
        }
        assert.equal(await tem(ministros[5], 'secretaria'), true)
        assert.equal(await tem(ministros[5], 'ministro'), true)
        await tirar(presidente2, dada)
        assert.equal(await tem(ministros[5], 'secretaria'), false)
      })

      it('ninguém mais insere nem arquiva direto para outra pessoa: a secretaria, o administrador técnico, o ministro e o candidato levam 42501', async () => {
        const daSecretaria = await linhaAtiva(pessoas[0], 'secretaria')
        for (const quem of [secretaria, administrador, ministros[5], candidato]) {
          await assert.rejects(chamar(quem, inserir, [pessoas[0], 'tesouraria']), erroComCodigo(SEM_PERMISSAO))
          await assert.rejects(chamar(quem, arquivar, [daSecretaria]), erroComCodigo(SEM_PERMISSAO))
        }
        await assert.rejects(chamar(null, inserir, [pessoas[0], 'tesouraria']), erroComCodigo(SEM_PERMISSAO))
        assert.equal(await tem(ministros[0], 'tesouraria'), false)
        assert.equal(await tem(ministros[0], 'secretaria'), true)
      })
    })

    // o último desta parte: o presidente 2 deixa a Presidência
    describe('a própria Presidência (a reconferência, R-6)', () => {
      it('o presidente tira a própria Presidência quando há outra; a última, não (só a tela esconde o "Tirar" no próprio perfil)', async () => {
        const outro = await criarUsuario(db, 'presidencia3@teste.local', 'Pr. Marcos Fictício')
        const pessoaOutro = await pessoaDe(outro)
        await associar(pessoaOutro)
        await dar(presidente2, pessoaOutro, 'presidencia', 'Vice-presidente na reunião (fictício)')
        const daPropria = await linhaAtiva(await pessoaDe(presidente2), 'presidencia')
        assert.ok(daPropria)
        await tirar(presidente2, daPropria, 'Fim da gestão (fictício)')
        assert.equal(await tem(presidente2, 'presidencia'), false)
        // quem ficou tem a última: não tira a própria
        const daUltima = await linhaAtiva(pessoaOutro, 'presidencia')
        assert.ok(daUltima)
        await assert.rejects(tirar(outro, daUltima, 'Saindo também (fictício)'), erroComCodigo(BLOQUEADO_PELO_BANCO))
        assert.equal(await tem(outro, 'presidencia'), true)
      })
    })
  })
})
