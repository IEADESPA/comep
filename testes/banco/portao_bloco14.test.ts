// O portão do ramo da revisão do bloco 14 (27/11/2026): o que o revisor pediu antes da homologação.
//   I-1 (LGPD): a secretaria recusa a correção do CPF ou da filiação e escreve o dado no motivo. A auditoria guarda o
//               motivo mascarado, e o aviso (o sino e o celular) não leva o motivo: diz onde lê-lo. Quem pediu lê o
//               motivo inteiro na tela dos pedidos;
//   I-2:        de janeiro a março de 2027, só o plano mensal (decisão de 27/11/2026). Sem valor anual em vigor no
//               exercício, o banco recusa o anual, e a geração cobra como mensal quem escolheu o anual antes;
//   M-3:        o arquivamento dos códigos de acesso (S9-02) com os perfis secretaria, presidência e administrador
//               técnico, e o mandato que já acabou.
// Migração 20261127170000_recusa_sem_o_dado_e_anual_so_com_valor.sql. Dados de mentira. Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { CADASTRADO_HA_TEMPO, como, criarBanco, criarUsuario, darPerfil, erroComCodigo, gerarDesdeAbril } from './ambiente.ts'
import { blocoDoRoteiro } from './roteiro_lancamento.ts'

const BLOQUEADO_PELO_BANCO = 'P0001'

/** O banco com uma igreja e o título de pastor, e o jeito de cadastrar associados (com ou sem login). */
async function montarBanco() {
  const db = await criarBanco()
  const um = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]
  const igreja = (await um<{ id: string }>("insert into public.igrejas (nome) values ('Igreja Fictícia do Portão') returning id")).id
  const titulo = (await um<{ id: string }>("select id from public.titulos_ministeriais where nome = 'Pastor(a)'")).id
  const associar = async (pessoaId: string) => {
    await db.query(
      "insert into public.associados (pessoa_id, forma_admissao, admitido_em, criado_em) values ($1, 'cadastro_inicial', '2021-06-01', $2)",
      [pessoaId, CADASTRADO_HA_TEMPO],
    )
    await db.query('insert into public.titulos_pessoa (pessoa_id, titulo_id) values ($1, $2)', [pessoaId, titulo])
    await db.query("insert into public.vinculos_igreja (pessoa_id, igreja_id, funcao) values ($1, $2, 'Pastor auxiliar')", [pessoaId, igreja])
  }
  /** Quem tem login: devolve o usuário e a pessoa. */
  const usuario = async (email: string, nome: string, associado: boolean) => {
    const u = await criarUsuario(db, email, nome)
    const p = (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [u])).id
    if (associado) await associar(p)
    return { u, p }
  }
  /** Quem ainda não entrou no sistema (cadastrado pela secretaria). */
  const semLogin = async (nome: string) => {
    const p = (await um<{ id: string }>('insert into public.pessoas (nome) values ($1) returning id', [nome])).id
    await associar(p)
    return p
  }
  return { db, um, igreja, usuario, semLogin }
}

describe('Portão do bloco 14 — antes da homologação', () => {
  describe('I-1 — a recusa da correção do CPF ou da filiação, com o dado no motivo', () => {
    // CPFs e nomes fictícios (os CPFs com os dígitos certos, de ninguém)
    const CPF_HOJE = '52998224725'
    const CPF_PEDIDO = '11144477735'
    const MAE_HOJE = 'Mãe Fictícia do Portão'
    const MAE_PEDIDA = 'Outra Mãe Fictícia do Portão'
    const MOTIVO: Record<string, string> = {
      cpf: `O CPF ${CPF_PEDIDO} não confere com o RG enviado, que traz ${CPF_HOJE}.`,
      nome_mae: `No RG a mãe é ${MAE_HOJE}, e não ${MAE_PEDIDA}. Mande a certidão de nascimento.`,
      telefone: 'Mande o número com o DDD da cidade.',
    }
    const DADOS = [CPF_HOJE, CPF_PEDIDO, MAE_HOJE, MAE_PEDIDA]

    let db: PGlite
    let um: Awaited<ReturnType<typeof montarBanco>>['um']
    let presidencia: string
    let ministro: { u: string; p: string }
    const pedido: Record<string, string> = {}

    before(async () => {
      const m = await montarBanco()
      ;({ db, um } = m)
      const secretaria = await m.usuario('sec@teste.local', 'Secretária de Teste', true)
      await darPerfil(db, secretaria.u, 'secretaria')
      presidencia = (await m.usuario('pres@teste.local', 'Presidência de Teste', false)).u
      await darPerfil(db, presidencia, 'presidencia')
      ministro = await m.usuario('min@teste.local', 'Ministro de Teste', true)
      // a conferência do documento: a secretaria grava o CPF e a filiação de hoje
      const r = await como(db, secretaria.u, () =>
        db.query<{ r: string }>('select public.gravar_identidade($1, $2::jsonb) as r', [
          ministro.p,
          JSON.stringify({ cpf: CPF_HOJE, nome_mae: MAE_HOJE }),
        ]),
      )
      assert.equal(r.rows[0].r, 'ok')
      // os pedidos do ministro ("Meu perfil › Correções"), gravados como a função de pedir grava (a assinatura dela muda
      // no ramo da correção com prova; aqui o que se testa é a resposta)
      const pedir = async (campo: string, nomeDoCampo: string, atual: string | null, novo: string) => {
        pedido[campo] = (
          await um<{ id: string }>(
            `insert into public.pedidos_correcao (pessoa_id, igreja_id, pedido_por, texto, campo, valor_atual, valor_pedido)
             values ($1, $2, $1, $3, $4, $5, $6) returning id`,
            [ministro.p, m.igreja, `${nomeDoCampo}: ${atual ?? '(vazio)'} → ${novo}`, campo, atual, novo],
          )
        ).id
      }
      await pedir('cpf', 'CPF', CPF_HOJE, CPF_PEDIDO)
      await pedir('nome_mae', 'Nome da mãe', MAE_HOJE, MAE_PEDIDA)
      await pedir('telefone', 'Telefone', null, '(94) 98888-7777')
      // a secretaria recusa os três, com o motivo (no CPF e na mãe, o motivo repete o dado)
      for (const campo of Object.keys(pedido)) {
        await como(db, secretaria.u, () => db.query('select public.responder_correcao($1, false, $2)', [pedido[campo], MOTIVO[campo]]))
      }
    })

    const auditoriaDo = async (campo: string) =>
      (
        await como(db, presidencia, () =>
          db.query<{ operacao: string; dados_antes: Record<string, unknown> | null; dados_depois: Record<string, unknown> | null }>(
            "select operacao, dados_antes, dados_depois from public.auditoria where tabela = 'pedidos_correcao' and registro_id = $1 order by id",
            [pedido[campo]],
          ),
        )
      ).rows
    const avisoDo = (campo: string) =>
      um<{ titulo: string; texto: string; link: string }>(
        "select titulo, texto, link from public.notificacoes where pessoa_id = $1 and chave = 'correcao:' || $2",
        [ministro.p, pedido[campo]],
      )

    it('a auditoria guarda a resposta mascarada: quem a lê (a presidência) não vê o CPF nem a mãe pelo motivo', async () => {
      for (const campo of ['cpf', 'nome_mae']) {
        const linhas = await auditoriaDo(campo)
        assert.deepEqual(linhas.map((l) => l.operacao), ['INSERT', 'UPDATE'])
        const texto = JSON.stringify(linhas)
        for (const dado of DADOS) assert.ok(!texto.includes(dado), `${campo}: a auditoria guardou "${dado}" em claro`)
        // a auditoria mostra que houve a recusa e que veio um motivo, não o motivo
        assert.equal(linhas[1].dados_depois?.situacao, 'recusado')
        assert.equal(linhas[1].dados_depois?.resposta, '(protegido — alterado)')
      }
    })

    it('o aviso (o sino e o celular) diz que o pedido foi recusado e onde ler o motivo, sem o motivo', async () => {
      for (const campo of ['cpf', 'nome_mae']) {
        const aviso = await avisoDo(campo)
        assert.ok(aviso, `${campo}: o aviso não chegou`)
        assert.equal(aviso.titulo, 'Pedido de correção recusado')
        for (const dado of DADOS) assert.ok(!aviso.texto.includes(dado), `${campo}: o aviso levou "${dado}": ${aviso.texto}`)
        assert.ok(!aviso.texto.includes('Motivo:'), aviso.texto)
        assert.match(aviso.texto, /o pedido foi recusado\. O motivo está em Meu perfil › Correções\.$/)
        assert.equal(aviso.link, '/meu-perfil/correcoes')
      }
    })

    it('nem a auditoria do aviso guarda o motivo', async () => {
      const r = await db.query<{ linha: string }>("select (dados_antes, dados_depois)::text as linha from public.auditoria where tabela = 'notificacoes'")
      assert.ok(r.rows.length >= 3)
      const texto = r.rows.map((l) => l.linha).join('\n')
      for (const dado of DADOS) assert.ok(!texto.includes(dado), `a auditoria do aviso guardou "${dado}" em claro`)
    })

    it('quem pediu lê o motivo inteiro na tela dos pedidos (Meu perfil › Correções)', async () => {
      const r = await como(db, ministro.u, () =>
        db.query<{ campo: string; resposta: string }>("select campo, resposta from public.pedidos_correcao where campo in ('cpf', 'nome_mae') order by campo"),
      )
      assert.deepEqual(r.rows, [
        { campo: 'cpf', resposta: MOTIVO.cpf },
        { campo: 'nome_mae', resposta: MOTIVO.nome_mae },
      ])
    })

    it('a recusa do telefone (que não é dado protegido) continua com o motivo no aviso e na auditoria [controle]', async () => {
      const aviso = await avisoDo('telefone')
      assert.equal(aviso.texto, `Telefone: o pedido foi recusado. Motivo: ${MOTIVO.telefone}`)
      const linhas = await auditoriaDo('telefone')
      assert.equal(linhas[1].dados_depois?.resposta, MOTIVO.telefone)
    })
  })

  describe('I-2 — de janeiro a março de 2027, só o plano mensal (decisão de 27/11/2026)', () => {
    let db: PGlite
    let um: Awaited<ReturnType<typeof montarBanco>>['um']
    let tesouraria: string
    let ministro: { u: string; p: string }
    let antecipado: { u: string; p: string }

    const escolher = (quem: string, pessoaId: string, exercicio: number, tipo: string) =>
      como(db, quem, () => db.query('select public.escolher_plano($1, $2, $3::public.tipo_valor)', [pessoaId, exercicio, tipo]))
    const cobrancas = async (pessoaId: string, exercicio: number) =>
      (
        await db.query<{ competencia: string; tipo: string; valor: string }>(
          `select to_char(competencia, 'YYYY-MM') as competencia, tipo::text, valor::text from public.cobrancas
            where pessoa_id = $1 and exercicio = $2 and situacao <> 'cancelada' order by competencia`,
          [pessoaId, exercicio],
        )
      ).rows
    const planos = async (pessoaId: string, exercicio: number) =>
      (
        await db.query<{ tipo: string }>(
          'select tipo::text from public.planos_contribuicao where pessoa_id = $1 and exercicio = $2 and arquivado_em is null',
          [pessoaId, exercicio],
        )
      ).rows.map((r) => r.tipo)

    before(async () => {
      const m = await montarBanco()
      ;({ db, um } = m)
      const t = await m.usuario('tes@teste.local', 'Tesouraria de Teste', true)
      tesouraria = t.u
      await darPerfil(db, tesouraria, 'tesouraria')
      ministro = await m.usuario('min@teste.local', 'Ministro de Teste', true)
      antecipado = await m.usuario('ant@teste.local', 'Ministro Apressado de Teste', true)
      // ANTES do passo 2 do roteiro (os valores ainda valem desde 01/04/2026), o anual era aceito
      await escolher(antecipado.u, antecipado.p, 2026, 'anual')
      assert.deepEqual(await planos(antecipado.p, 2026), ['anual'])
      // o passo 2 do roteiro, como está no arquivo: os valores passam a valer em 01/01/2027
      await db.exec(blocoDoRoteiro('cobranca-em-janeiro'))
    })

    it('o associado não escolhe o anual no exercício 2026/2027: o banco recusa, e o plano continua o mensal', async () => {
      await assert.rejects(escolher(ministro.u, ministro.p, 2026, 'anual'), (e: unknown) => {
        assert.ok(erroComCodigo(BLOQUEADO_PELO_BANCO)(e), String(e))
        assert.match((e as Error).message, /só o plano mensal/)
        return true
      })
      assert.deepEqual(await planos(ministro.p, 2026), [])
    })

    it('a tesouraria também não escolhe o anual por ele', async () => {
      await assert.rejects(escolher(tesouraria, ministro.p, 2026, 'anual'), erroComCodigo(BLOQUEADO_PELO_BANCO))
      assert.deepEqual(await planos(ministro.p, 2026), [])
    })

    it('o mensal continua aceito [controle]', async () => {
      await escolher(ministro.u, ministro.p, 2026, 'mensal')
      assert.deepEqual(await planos(ministro.p, 2026), ['mensal'])
    })

    it('quem escolheu o anual antes do passo recebe as mensalidades de janeiro a março de 2027, como todos', async () => {
      await gerarDesdeAbril(db, 2026)
      for (const quem of [antecipado, ministro]) {
        assert.deepEqual(
          await cobrancas(quem.p, 2026),
          ['2027-01', '2027-02', '2027-03'].map((competencia) => ({ competencia, tipo: 'mensal', valor: '20.00' })),
        )
      }
    })

    it('no exercício de abril de 2027, o anual vale: escolher e gerar dão a anuidade [controle]', async () => {
      await escolher(ministro.u, ministro.p, 2027, 'anual')
      assert.deepEqual(await planos(ministro.p, 2027), ['anual'])
      const n = await um<{ n: number }>("select interno.gerar_cobrancas_pessoa($1, 2027, '2027-04-01') as n", [ministro.p])
      assert.equal(n.n, 1)
      const anual = await um<{ valor: string }>(
        "select valor::text from public.valores_contribuicao where arquivado_em is null and tipo = 'anual' and categoria = 'nao_presidente'",
      )
      assert.deepEqual(await cobrancas(ministro.p, 2027), [{ competencia: '2027-04', tipo: 'anual', valor: anual.valor }])
    })
  })

  describe('M-3 — os códigos de acesso arquivados (S9-02): os outros perfis e o mandato que já acabou', () => {
    let db: PGlite
    let um: Awaited<ReturnType<typeof montarBanco>>['um']
    let m: Awaited<ReturnType<typeof montarBanco>>
    let secretaria: string

    const gerar = (pessoaId: string, finalidade: string) =>
      como(db, secretaria, () => db.query('select public.gerar_codigo_acesso($1, $2::public.finalidade_codigo)', [pessoaId, finalidade]))
    const pendentes = async (pessoaId: string) =>
      (
        await um<{ n: number }>(
          'select count(*)::int as n from public.codigos_acesso where pessoa_id = $1 and usado_em is null and arquivado_em is null',
          [pessoaId],
        )
      ).n
    const mandato = (pessoaId: string, cargo: string, inicio: string, fim: string, encerrado = false) =>
      db.query(
        `insert into public.mandatos (pessoa_id, cargo, inicio, fim, encerrado_em, motivo_encerramento)
         values ($1, $2::public.cargo, current_date + $3::integer, current_date + $4::integer,
                 case when $5 then current_date end, case when $5 then 'Renúncia (teste)' end)`,
        [pessoaId, cargo, inicio, fim, encerrado],
      )

    before(async () => {
      m = await montarBanco()
      ;({ db, um } = m)
      secretaria = (await m.usuario('sec@teste.local', 'Secretária de Teste', true)).u
      await darPerfil(db, secretaria, 'secretaria')
    })

    for (const [perfil, associado] of [
      ['secretaria', true],
      ['presidencia', true],
      ['admin_tecnico', false],
    ] as const) {
      it(`dar o perfil "${perfil}" (à mão, pelo dono do banco, como no passo 3 do roteiro) arquiva o código pendente`, async () => {
        const quem = await m.usuario(`${perfil}@teste.local`, `Futuro ${perfil} de Teste`, associado)
        await gerar(quem.p, 'nova_senha')
        assert.equal(await pendentes(quem.p), 1)
        await darPerfil(db, quem.u, perfil)
        assert.equal(await pendentes(quem.p), 0)
      })
    }

    it('o mandato que já acabou (o fim foi ontem) não dá poder de direção e não mexe no código', async () => {
      const p = await m.semLogin('Ex-tesoureiro de Teste')
      await gerar(p, 'primeiro_acesso')
      await mandato(p, 'primeiro_tesoureiro', '-400', '-1')
      assert.equal(await pendentes(p), 1)
    })

    it('o mandato encerrado hoje (renúncia) também não', async () => {
      const p = await m.semLogin('Ex-secretário de Teste')
      await gerar(p, 'primeiro_acesso')
      await mandato(p, 'segundo_secretario', '-400', '300', true)
      assert.equal(await pendentes(p), 1)
    })

    it('o mandato que termina hoje ainda vale hoje: arquiva', async () => {
      const p = await m.semLogin('Tesoureiro Até Hoje de Teste')
      await gerar(p, 'primeiro_acesso')
      await mandato(p, 'segundo_tesoureiro', '-400', '0')
      assert.equal(await pendentes(p), 0)
    })
  })
})
