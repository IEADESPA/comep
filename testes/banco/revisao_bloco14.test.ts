// Revisão permanente, bloco 14 (27/11/2026): os achados que entram antes do lançamento de 03/12/2026.
//   S9-03 e S9-13: a auditoria guarda mascarados o CPF e a filiação do pedido de correção e as chaves do aviso no
//                  aparelho (migração 20261127113000_auditoria_mascara_correcao_e_push.sql);
//   S9-02:         dar um perfil da diretoria ou do Conselho Fiscal (ou registrar um mandato) arquiva os códigos de
//                  acesso pendentes da pessoa (migração 20261127113100_codigos_arquivados_ao_dar_perfil.sql).
// Todos falham sem as migrações e passam com elas. Dados de mentira. Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

const BLOQUEADO_PELO_BANCO = 'P0001'
// CPFs fictícios (dígitos válidos, de ninguém)
const CPF_HOJE = '52998224725'
const CPF_PEDIDO = '11144477735'
const MAE_HOJE = 'Mãe Fictícia de Teste'
const MAE_PEDIDA = 'Outra Mãe Fictícia'
const PAI_HOJE = 'Pai Fictício de Teste'
const PAI_PEDIDO = 'Outro Pai Fictício'
const PROTEGIDO = '(protegido)'
// O aviso no aparelho: endereço e chaves inventados
const ENDERECO = 'https://fcm.googleapis.com/fcm/send/aparelho-ficticio-bloco14'
const CHAVE_PUBLICA = 'CHAVE-PUBLICA-INVENTADA-PARA-O-TESTE-0001'
const SEGREDO = 'SEGREDO-INVENTADO-01'

describe('Revisão do bloco 14 — antes do lançamento', () => {
  let db: PGlite
  let presidencia: string
  let secretaria: string
  let admin: string
  let ministro: string
  let ministro2: string
  let ministro3: string
  let candidato: string
  const pessoa: Record<string, string> = {}
  let semLogin: string
  let igreja: string
  let titulo: string

  const chamar = (quem: string | null, sql: string, params: unknown[] = []) => como(db, quem, () => db.query(sql, params))
  const um = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]

  async function associar(pessoaId: string) {
    await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [pessoaId])
    await db.query('insert into public.titulos_pessoa (pessoa_id, titulo_id) values ($1, $2)', [pessoaId, titulo])
    await db.query("insert into public.vinculos_igreja (pessoa_id, igreja_id, funcao) values ($1, $2, 'Pastor auxiliar')", [pessoaId, igreja])
  }
  async function usuario(email: string, nome: string, associado: boolean) {
    const u = await criarUsuario(db, email, nome)
    pessoa[u] = (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [u])).id
    if (associado) await associar(pessoa[u])
    return u
  }

  before(async () => {
    db = await criarBanco()
    igreja = (await um<{ id: string }>("insert into public.igrejas (nome) values ('Igreja Fictícia do Bloco 14') returning id")).id
    titulo = (await um<{ id: string }>("select id from public.titulos_ministeriais where nome = 'Pastor(a)'")).id
    presidencia = await usuario('pres@teste.local', 'Presidência de Teste', true)
    secretaria = await usuario('sec@teste.local', 'Secretária de Teste', true)
    admin = await usuario('adm@teste.local', 'Administrador de Teste', false)
    ministro = await usuario('min@teste.local', 'Ministro de Teste', true)
    ministro2 = await usuario('min2@teste.local', 'Ministro Dois de Teste', true)
    ministro3 = await usuario('min3@teste.local', 'Ministro Três de Teste', true)
    candidato = await usuario('cand@teste.local', 'Candidato de Teste', false)
    await darPerfil(db, presidencia, 'presidencia')
    await darPerfil(db, secretaria, 'secretaria')
    await darPerfil(db, admin, 'admin_tecnico')
    // um associado sem login (cadastrado pela secretaria; ainda não entrou no sistema)
    semLogin = (await um<{ id: string }>("insert into public.pessoas (nome) values ('Ministro Sem Login de Teste') returning id")).id
    await associar(semLogin)
  })

  describe('S9-03 — o pedido de correção do CPF e da filiação, mascarado na auditoria', () => {
    const auditoriaDosPedidos = (quem: string) =>
      chamar(
        quem,
        `select operacao, dados_antes, dados_depois from public.auditoria
          where tabela = 'pedidos_correcao' order by id`,
      ).then((r) => r.rows as { operacao: string; dados_antes: Record<string, unknown> | null; dados_depois: Record<string, unknown> | null }[])
    const campoDe = (l: { dados_antes: Record<string, unknown> | null; dados_depois: Record<string, unknown> | null }) =>
      (l.dados_depois ?? l.dados_antes)?.campo

    before(async () => {
      // a conferência do documento: a secretaria grava o CPF e a filiação
      const r = await chamar(secretaria, 'select public.gravar_identidade($1, $2::jsonb) as r', [
        pessoa[ministro],
        JSON.stringify({ cpf: CPF_HOJE, nome_mae: MAE_HOJE, nome_pai: PAI_HOJE }),
      ])
      assert.equal((r.rows[0] as { r: string }).r, 'ok')
      // o ministro pede, em "Meu perfil › Corrigir um dado", a correção dos três e do telefone (o controle). Desde a
      // rodada 35 (a correção com prova), o CPF e a filiação só saem com o documento anexo: a CNH para o CPF e a
      // certidão de nascimento para a filiação, cada uma num arquivo da pasta dele no balde `correcoes`
      const pedir = async (campo: string, valor: string, documento: string | null) => {
        let anexo: string | null = null
        if (documento) {
          const caminho = `${pessoa[ministro]}/prova-${campo}.pdf`
          await chamar(ministro, "insert into storage.objects (bucket_id, name) values ('correcoes', $1)", [caminho])
          anexo = JSON.stringify({ caminho, documento, nome: 'documento.pdf', tamanho: 180_000 })
        }
        return chamar(ministro, 'select public.pedir_correcao_dado($1, $2, $3, null, $4::jsonb) as id', [pessoa[ministro], campo, valor, anexo])
      }
      await pedir('cpf', CPF_PEDIDO, 'cnh')
      await pedir('nome_mae', MAE_PEDIDA, 'certidao_nascimento')
      await pedir('nome_pai', PAI_PEDIDO, 'certidao_nascimento')
      await pedir('telefone', '(94) 98888-7777', null)
      // a secretaria atende o do CPF e recusa o da mãe (as duas respostas também vão para a auditoria)
      const id = async (campo: string) =>
        (await um<{ id: string }>('select id from public.pedidos_correcao where pessoa_id = $1 and campo = $2', [pessoa[ministro], campo])).id
      await chamar(secretaria, 'select public.responder_correcao($1, true, null)', [await id('cpf')])
      await chamar(secretaria, "select public.responder_correcao($1, false, 'Mande a certidão de nascimento.')", [await id('nome_mae')])
    })

    it('o administrador técnico (e a presidência) não leem pela auditoria o CPF nem a filiação: nem o de hoje, nem o pedido, nem a frase', async () => {
      for (const quem of [admin, presidencia]) {
        const linhas = await auditoriaDosPedidos(quem)
        const sensiveis = linhas.filter((l) => ['cpf', 'nome_mae', 'nome_pai'].includes(String(campoDe(l))))
        // o pedido (INSERT) dos três e a resposta (UPDATE) do CPF e da mãe
        assert.equal(sensiveis.length, 5, JSON.stringify(linhas.map((l) => [l.operacao, campoDe(l)])))
        const texto = JSON.stringify(sensiveis)
        for (const dado of [CPF_HOJE, CPF_PEDIDO, MAE_HOJE, MAE_PEDIDA, PAI_HOJE, PAI_PEDIDO]) {
          assert.ok(!texto.includes(dado), `a auditoria guardou "${dado}" em claro`)
        }
      }
    })

    it('a auditoria mostra que houve o pedido (o campo, a situação e quem pediu), com os três valores "(protegido)"', async () => {
      const linhas = await auditoriaDosPedidos(admin)
      const doCpf = linhas.filter((l) => campoDe(l) === 'cpf')
      assert.deepEqual(doCpf.map((l) => l.operacao), ['INSERT', 'UPDATE'])
      for (const l of doCpf) {
        for (const lado of [l.dados_antes, l.dados_depois]) {
          if (!lado) continue
          assert.equal(lado.valor_atual, PROTEGIDO)
          assert.equal(lado.valor_pedido, PROTEGIDO)
          assert.equal(lado.texto, PROTEGIDO)
          assert.equal(lado.pessoa_id, pessoa[ministro])
        }
      }
      assert.equal(doCpf[1].dados_depois?.situacao, 'atendido')
      const daMae = linhas.filter((l) => campoDe(l) === 'nome_mae')
      assert.equal(daMae[1].dados_depois?.situacao, 'recusado')
      // o motivo da recusa também vai mascarado (portão do bloco 14, I-1: o motivo pode repetir o dado)
      assert.equal(daMae[1].dados_depois?.resposta, '(protegido — alterado)')
    })

    it('o pedido do telefone (que não é dado protegido) continua inteiro na auditoria [controle]', async () => {
      const linhas = await auditoriaDosPedidos(admin)
      const doTelefone = linhas.find((l) => campoDe(l) === 'telefone')
      assert.ok(doTelefone)
      assert.equal(doTelefone.dados_depois?.valor_pedido, '(94) 98888-7777')
      assert.notEqual(doTelefone.dados_depois?.texto, PROTEGIDO)
    })

    it('o pedido em si continua com os valores para quem atende (a secretaria) e para quem pediu', async () => {
      const r = await chamar(
        secretaria,
        "select valor_atual, valor_pedido from public.pedidos_correcao where pessoa_id = $1 and campo = 'nome_pai'",
        [pessoa[ministro]],
      )
      assert.deepEqual(r.rows[0], { valor_atual: PAI_HOJE, valor_pedido: PAI_PEDIDO })
      const proprio = await chamar(ministro, "select valor_pedido from public.pedidos_correcao where campo = 'nome_pai'")
      assert.deepEqual(proprio.rows[0], { valor_pedido: PAI_PEDIDO })
      // e a auditoria de "pessoas" continua mascarada como antes (revisão da Fase 3)
      const deHoje = await um<{ cpf: string }>("select cpf from public.pessoas where id = $1", [pessoa[ministro]])
      assert.equal(deHoje.cpf, CPF_PEDIDO)
    })
  })

  describe('S9-13 — o aviso no aparelho, mascarado na auditoria', () => {
    before(async () => {
      await chamar(ministro2, "select public.registrar_inscricao_push($1, $2, $3, 'Celular de teste')", [ENDERECO, CHAVE_PUBLICA, SEGREDO])
      // o mesmo aparelho de novo, com chaves novas (o navegador renova a inscrição): é um UPDATE
      await chamar(ministro2, "select public.registrar_inscricao_push($1, $2, 'SEGREDO-INVENTADO-02', 'Celular de teste')", [
        ENDERECO,
        `${CHAVE_PUBLICA}-B`,
      ])
    })

    it('o administrador técnico não lê pela auditoria o endereço nem as duas chaves; o aparelho e a pessoa aparecem', async () => {
      const r = await chamar(
        admin,
        "select operacao, dados_antes, dados_depois from public.auditoria where tabela = 'inscricoes_push' order by id",
      )
      const linhas = r.rows as { operacao: string; dados_antes: Record<string, unknown> | null; dados_depois: Record<string, unknown> | null }[]
      assert.deepEqual(linhas.map((l) => l.operacao), ['INSERT', 'UPDATE'])
      const texto = JSON.stringify(linhas)
      for (const dado of [ENDERECO, CHAVE_PUBLICA, SEGREDO, 'SEGREDO-INVENTADO-02', 'aparelho-ficticio-bloco14']) {
        assert.ok(!texto.includes(dado), `a auditoria guardou "${dado}" em claro`)
      }
      assert.equal(linhas[0].dados_depois?.endpoint, PROTEGIDO)
      assert.equal(linhas[0].dados_depois?.p256dh, PROTEGIDO)
      assert.equal(linhas[0].dados_depois?.auth, PROTEGIDO)
      assert.equal(linhas[0].dados_depois?.aparelho, 'Celular de teste')
      assert.equal(linhas[0].dados_depois?.pessoa_id, pessoa[ministro2])
      // a troca das chaves aparece como mudança, sem o valor
      assert.equal(linhas[1].dados_antes?.auth, PROTEGIDO)
      assert.equal(linhas[1].dados_depois?.auth, '(protegido — alterado)')
      assert.equal(linhas[1].dados_depois?.endpoint, PROTEGIDO)
    })

    it('o envio continua achando o aparelho (a tabela guarda o endereço e as chaves de verdade)', async () => {
      const r = await um<{ endpoint: string; auth: string }>('select endpoint, auth from public.inscricoes_push where pessoa_id = $1', [
        pessoa[ministro2],
      ])
      assert.deepEqual(r, { endpoint: ENDERECO, auth: 'SEGREDO-INVENTADO-02' })
    })
  })

  describe('S9-02 — o código de acesso gerado antes do perfil deixa de valer', () => {
    const gerar = async (quem: string, pessoaId: string, finalidade: string) =>
      (
        await chamar(quem, 'select public.gerar_codigo_acesso($1, $2) as codigo', [pessoaId, finalidade])
      ).rows[0] as { codigo: string }
    const vale = async (codigo: string, finalidade: string) =>
      ((await chamar(null, 'select public.conferir_codigo_acesso($1, $2) as vale', [codigo, finalidade])).rows[0] as { vale: boolean }).vale
    const pendentes = async (pessoaId: string) =>
      (
        await um<{ n: number }>(
          'select count(*)::int as n from public.codigos_acesso where pessoa_id = $1 and usado_em is null and arquivado_em is null',
          [pessoaId],
        )
      ).n
    const todos = async (pessoaId: string) =>
      (await um<{ n: number }>('select count(*)::int as n from public.codigos_acesso where pessoa_id = $1', [pessoaId])).n

    it('a secretaria gerou a nova senha de um ministro; a presidência dá a ele a tesouraria: o código antigo não troca mais a senha', async () => {
      const { codigo: antigo } = await gerar(secretaria, pessoa[ministro3], 'nova_senha')
      assert.equal(await vale(antigo, 'nova_senha'), true)
      // pela tela Perfis de acesso, com o motivo (a API não grava direto em perfis_acesso: o portão de 28/11/2026)
      await chamar(presidencia, "select public.dar_perfil($1, 'tesouraria', 'Ajudar a tesouraria (teste)')", [pessoa[ministro3]])
      assert.equal(await vale(antigo, 'nova_senha'), false)
      await assert.rejects(
        chamar(null, "select public.redefinir_senha_com_codigo('min3@teste.local', $1, 'SenhaDeQuemGuardou123')", [antigo]),
        erroComCodigo(BLOQUEADO_PELO_BANCO),
      )
      // nada se apaga: o código fica, arquivado
      assert.equal(await pendentes(pessoa[ministro3]), 0)
      assert.equal(await todos(pessoa[ministro3]), 1)
      // o passo do roteiro continua: depois do perfil, a presidência gera um código novo, que vale
      const { codigo: novo } = await gerar(presidencia, pessoa[ministro3], 'nova_senha')
      assert.equal(await vale(novo, 'nova_senha'), true)
      await chamar(null, "select public.redefinir_senha_com_codigo('min3@teste.local', $1, 'SenhaDoDono456')", [novo])
    })

    it('o primeiro acesso de quem não tem login também: dar o Conselho Fiscal arquiva o código que a secretaria gerou antes', async () => {
      const { codigo: antigo } = await gerar(secretaria, semLogin, 'primeiro_acesso')
      assert.equal(await vale(antigo, 'primeiro_acesso'), true)
      // a quem ainda não tem login, a tela não dá perfil (dar_perfil): só o dono do banco, e o gatilho vale do mesmo jeito
      await db.query("insert into public.perfis_acesso (pessoa_id, perfil) values ($1, 'conselho_fiscal')", [semLogin])
      assert.equal(await vale(antigo, 'primeiro_acesso'), false)
      // quem guardou o código cria um login com ele: a ficha não fica ligada a esse login
      const intruso = await criarUsuario(db, 'quem.guardou@teste.local', 'Quem Guardou o Código', { codigo_acesso: antigo })
      const ficha = await um<{ usuario_id: string | null }>('select usuario_id from public.pessoas where id = $1', [semLogin])
      assert.notEqual(ficha.usuario_id, intruso)
      assert.equal(ficha.usuario_id, null)
    })

    it('registrar um mandato também arquiva o código que o administrador técnico gerou antes', async () => {
      await gerar(secretaria, pessoa[ministro2], 'nova_senha')
      await gerar(admin, pessoa[ministro2], 'nova_senha') // gerar outro arquiva o anterior da mesma finalidade
      assert.equal(await pendentes(pessoa[ministro2]), 1)
      // o mandato (a Diretoria, pela função ou pelo dono do banco) dá poder de direção, como o perfil dado à mão
      await db.query("insert into public.mandatos (pessoa_id, cargo, inicio, fim) values ($1, 'primeiro_secretario', current_date - 1, current_date + 700)", [
        pessoa[ministro2],
      ])
      assert.equal(await pendentes(pessoa[ministro2]), 0)
      assert.equal(await todos(pessoa[ministro2]), 2)
    })

    it('o perfil que não é da diretoria nem do Conselho (o "ministro", que entra sozinho ao associar) não mexe nos códigos [controle]', async () => {
      const { codigo } = await gerar(secretaria, pessoa[candidato], 'nova_senha')
      await associar(pessoa[candidato]) // a sincronização dá o perfil "ministro"
      const perfis = await um<{ perfis: string[] }>(
        'select array_agg(perfil::text) as perfis from public.perfis_acesso where pessoa_id = $1 and arquivado_em is null',
        [pessoa[candidato]],
      )
      assert.deepEqual(perfis.perfis, ['ministro'])
      assert.equal(await vale(codigo, 'nova_senha'), true)
    })

    it('dar o perfil a uma pessoa não toca no código de outra [controle]', async () => {
      const outro = (await um<{ id: string }>("insert into public.pessoas (nome) values ('Outro Sem Login de Teste') returning id")).id
      await associar(outro)
      const { codigo: deOutro } = await gerar(secretaria, outro, 'primeiro_acesso')
      const { codigo: doMinistro } = await gerar(secretaria, pessoa[ministro], 'nova_senha')
      await chamar(presidencia, "select public.dar_perfil($1, 'tesouraria', 'Ajudar a tesouraria (teste)')", [pessoa[ministro]])
      assert.equal(await vale(doMinistro, 'nova_senha'), false)
      assert.equal(await vale(deOutro, 'primeiro_acesso'), true)
    })
  })
})
