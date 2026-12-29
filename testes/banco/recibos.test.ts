// O recibo do pagamento (rodada 39, tela 10.11, aprovada pelo presidente em 08/12/2026). Rodar: npm test
//   * Todo pagamento que o ministro faz ao COMEP e a tesouraria confirma ganha um recibo (pergunta 4): a mensalidade, a
//     anuidade e a taxa de inscrição, em dinheiro (ao registrar) ou pelo PIX (ao confirmar o comprovante). O modelo
//     exclusivo da credencial é pago pela igreja: não é pagamento do ministro; desde a rodada 43, ganha o recibo em nome
//     da igreja (recibo_da_igreja.test.ts).
//   * O número recomeça a cada ano do calendário, pelo dia da confirmação em Belém (pergunta 3), na ordem, sem buraco e
//     sem repetir: um contador numa linha por ano, na mesma transação (a falha não gasta número), e o índice único
//     (ano, número) como a última guarda, se duas confirmações chegarem juntas. Na tela: 0001/2027.
//   * O estorno no Caixa (cancelar o lançamento) cancela o recibo, com o motivo; o número não volta a ser usado.
//   * Ninguém grava nem muda o recibo direto; nada se apaga. Quem lê: o próprio ministro, a tesouraria e a presidência.
//   * A página pública "Conferir recibo" (o QR) mostra só o número, a data, o valor e se vale (pergunta 6: sem o nome).

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { como, criarBanco, criarUsuario, darPerfil, erroComCodigo, hojeEmBelem } from './ambiente.ts'

const SEM_PERMISSAO = '42501'
const BLOQUEADO_PELO_BANCO = 'P0001'
const REPETIDO = '23505'

type Recibo = {
  id: string
  ano: number
  numero: number
  codigo: string
  cobranca_id: string
  pessoa_id: string
  nome: string
  numero_registro: number | null
  valor: string
  tipo: string
  competencia: string
  exercicio: number
  forma: string
  pago_em: string
  recebido_por_nome: string
  recebido_por_papel: string | null
  situacao: string
  motivo_cancelamento: string | null
}

describe('O recibo do pagamento (10.11)', () => {
  let db: PGlite
  let tesouraria: string
  let presidencia: string
  let secretaria: string
  let conselho: string
  let tecnico: string
  let ministro: string
  let outroMinistro: string
  let pessoaMinistro: string
  let pessoaOutro: string
  const ANO = Number(hojeEmBelem().slice(0, 4))

  const chamar = (quem: string | null, sql: string, params: unknown[] = []) => como(db, quem, () => db.query(sql, params))
  const linhas = async <T>(quem: string | null, sql: string, params: unknown[] = []) => (await chamar(quem, sql, params)).rows as T[]
  const um = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]
  const cobranca = async (pessoa: string, competencia: string, tipo = 'mensal', valor = 20) =>
    (
      await um<{ id: string }>(
        `insert into public.cobrancas (pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor)
         values ($1, 2025, $2, $3::date, $3::date + 9, 'nao_presidente', $4) returning id`,
        [pessoa, tipo, competencia, valor],
      )
    ).id
  const pagarEmDinheiro = (id: string) => chamar(tesouraria, "select public.registrar_pagamento($1, current_date, 20, 'Dinheiro', null)", [id])
  const reciboDa = (cobrancaId: string) =>
    um<Recibo>(
      `select id, ano, numero, codigo, cobranca_id, pessoa_id, nome, numero_registro, valor::text as valor, tipo,
              to_char(competencia, 'YYYY-MM-DD') as competencia, exercicio, forma, to_char(pago_em, 'YYYY-MM-DD') as pago_em,
              recebido_por_nome, recebido_por_papel, situacao, motivo_cancelamento
         from public.recibos where cobranca_id = $1 order by numero desc limit 1`,
      [cobrancaId],
    )
  const lancamentoDa = async (cobrancaId: string) =>
    (await um<{ id: string }>("select id from public.lancamentos where cobranca_id = $1 and situacao <> 'cancelado'", [cobrancaId])).id

  before(async () => {
    db = await criarBanco()
    tesouraria = await criarUsuario(db, 'tesouraria@recibo.local', 'Tesoureiro Fictício do Recibo')
    presidencia = await criarUsuario(db, 'presidencia@recibo.local', 'Presidência Fictícia do Recibo')
    secretaria = await criarUsuario(db, 'secretaria@recibo.local', 'Secretaria Fictícia do Recibo')
    ministro = await criarUsuario(db, 'ministro@recibo.local', 'Ministro Fictício do Recibo')
    outroMinistro = await criarUsuario(db, 'outro@recibo.local', 'Outro Ministro Fictício')
    await darPerfil(db, tesouraria, 'tesouraria')
    await darPerfil(db, presidencia, 'presidencia')
    await darPerfil(db, secretaria, 'secretaria')
    conselho = await criarUsuario(db, 'conselho@recibo.local', 'Conselheiro Fictício do Recibo')
    await darPerfil(db, conselho, 'conselho_fiscal')
    tecnico = await criarUsuario(db, 'tecnico@recibo.local', 'Técnico Fictício do Recibo')
    await darPerfil(db, tecnico, 'admin_tecnico')
    pessoaMinistro = (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [ministro])).id
    pessoaOutro = (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [outroMinistro])).id
    for (const p of [pessoaMinistro, pessoaOutro]) {
      await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [p])
    }
    await db.query("update public.contas_financeiras set saldo_inicial_em = '2025-01-01', saldo_inicial = 0")
  })

  describe('o pagamento confirmado ganha o recibo', () => {
    it('em dinheiro: ao registrar, sai o recibo nº 1 do ano da confirmação, com o nome, o nº do associado e o que pagou', async () => {
      const maio = await cobranca(pessoaMinistro, '2025-05-01')
      await pagarEmDinheiro(maio)
      const r = await reciboDa(maio)
      assert.equal(r.ano, ANO)
      assert.equal(r.numero, 1)
      assert.match(r.codigo, /^[2-9A-HJ-NP-Z]{3}-[2-9A-HJ-NP-Z]{3}$/)
      assert.equal(r.pessoa_id, pessoaMinistro)
      assert.equal(r.nome, 'Ministro Fictício do Recibo')
      const registro = (await um<{ n: number }>('select numero_registro as n from public.associados where pessoa_id = $1', [pessoaMinistro])).n
      assert.equal(r.numero_registro, registro)
      assert.deepEqual([r.valor, r.tipo, r.competencia, r.exercicio, r.forma], ['20.00', 'mensal', '2025-05-01', 2025, 'Dinheiro'])
      assert.equal(r.pago_em, (await um<{ d: string }>('select current_date::text as d')).d)
      assert.equal(r.recebido_por_nome, 'Tesoureiro Fictício do Recibo')
      // sem cargo no Conselho Diretor, o papel vem do perfil
      assert.equal(r.recebido_por_papel, 'Tesouraria do COMEP')
      assert.equal(r.situacao, 'valido')
    })

    it('pelo PIX: o recibo sai quando a tesouraria confirma o comprovante, com o número seguinte', async () => {
      const junho = await cobranca(pessoaMinistro, '2025-06-01')
      await chamar(ministro, "select public.informar_pagamento(array[$1]::uuid[], current_date, 'PIX', null, null)", [junho])
      assert.equal(await reciboDa(junho), undefined, 'o informe sozinho não tem recibo')
      const informe = (await um<{ id: string }>('select id from public.informes_pagamento where cobranca_id = $1', [junho])).id
      await chamar(presidencia, 'select public.analisar_informe($1, true, null)', [informe])
      const r = await reciboDa(junho)
      assert.equal(r.numero, 2)
      assert.equal(r.forma, 'PIX')
      assert.equal(r.recebido_por_nome, 'Presidência Fictícia do Recibo')
      assert.equal(r.recebido_por_papel, 'Presidência do COMEP')
    })

    // o modelo exclusivo, pago pela igreja, ganha o recibo em nome DA IGREJA (rodada 43): recibo_da_igreja.test.ts
    it('a anuidade e a taxa de inscrição também; a entrada à mão no caixa, não', async () => {
      const anual = await cobranca(pessoaOutro, '2025-04-01', 'anual')
      await pagarEmDinheiro(anual)
      assert.equal((await reciboDa(anual)).tipo, 'anual')
      const inscricao = await cobranca(pessoaOutro, '2025-03-01', 'inscricao')
      await pagarEmDinheiro(inscricao)
      assert.equal((await reciboDa(inscricao)).tipo, 'inscricao')
      const antes = (await um<{ n: number }>('select count(*)::int as n from public.recibos')).n
      const ofertas = (await um<{ id: string }>("select id from public.categorias_financeiras where nome = 'Ofertas'")).id
      const conta = (await um<{ id: string }>('select conta_banco_id as id from public.config_financeiro')).id
      await chamar(tesouraria, "select public.lancar($1, 'entrada', $2, current_date, 50, 'Oferta do culto', null)", [conta, ofertas])
      assert.equal((await um<{ n: number }>('select count(*)::int as n from public.recibos')).n, antes)
    })

    it('o ministro recebe o aviso no sino, com o número do recibo', async () => {
      const r = await reciboDa((await um<{ id: string }>("select id from public.cobrancas where pessoa_id = $1 and competencia = '2025-05-01'", [pessoaMinistro])).id)
      const aviso = await um<{ titulo: string; link: string }>('select titulo, link from public.notificacoes where pessoa_id = $1 and chave = $2', [
        pessoaMinistro,
        `recibo:${r.id}`,
      ])
      assert.equal(aviso.titulo, `Recibo nº ${String(r.numero).padStart(4, '0')}/${r.ano}`)
      assert.equal(aviso.link, `/minhas-mensalidades/recibos/${r.id}`)
    })

    it('quem recebeu com o cargo do Conselho Diretor: o recibo diz o cargo ("Tesoureiro do COMEP")', async () => {
      const pessoaTesoureiro = (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [tesouraria])).id
      await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [pessoaTesoureiro])
      await db.query("insert into public.mandatos (pessoa_id, cargo, inicio, fim) values ($1, 'primeiro_tesoureiro', current_date - 30, current_date + 700)", [
        pessoaTesoureiro,
      ])
      const setembro = await cobranca(pessoaOutro, '2025-09-01')
      await pagarEmDinheiro(setembro)
      const r = await reciboDa(setembro)
      assert.equal(r.recebido_por_papel, 'Tesoureiro do COMEP')
    })
  })

  describe('o número: na ordem do ano, sem buraco e sem repetir', () => {
    it('a falha no meio não gasta número: o pagamento desfeito não leva o número, o seguinte pega', async () => {
      const ultimo = (await um<{ n: number }>('select max(numero) as n from public.recibos where ano = $1', [ANO])).n
      const julho = await cobranca(pessoaMinistro, '2025-07-01')
      await assert.rejects(
        como(db, tesouraria, () =>
          db.transaction(async (tx) => {
            await tx.query("select public.registrar_pagamento($1, current_date, 20, 'Dinheiro', null)", [julho])
            throw new Error('a conexão caiu')
          }),
        ),
        /a conexão caiu/,
      )
      assert.equal(await reciboDa(julho), undefined)
      await pagarEmDinheiro(julho)
      assert.equal((await reciboDa(julho)).numero, ultimo + 1)
      const { total, maior } = await um<{ total: number; maior: number }>(
        'select count(*)::int as total, max(numero) as maior from public.recibos where ano = $1',
        [ANO],
      )
      assert.equal(total, maior, 'de 1 até o último, sem buraco')
      // o número sai do contador do ano (a linha travada faz a segunda confirmação esperar a primeira, em vez de falhar)
      const contador = (await um<{ n: number }>('select ultimo as n from interno.numeracao_recibos where ano = $1', [ANO])).n
      assert.equal(contador, maior)
    })

    it('o estorno cancela o recibo, com o motivo; pagar de novo dá o número seguinte (o cancelado não volta)', async () => {
      const agosto = await cobranca(pessoaMinistro, '2025-08-01')
      await pagarEmDinheiro(agosto)
      const primeiro = await reciboDa(agosto)
      await chamar(tesouraria, "select public.cancelar_lancamento($1, 'O mesmo pagamento foi registrado duas vezes')", [await lancamentoDa(agosto)])
      const cancelado = await um<Recibo & { cancelado_em: string | null; cancelado_por: string | null }>(
        'select situacao, motivo_cancelamento, cancelado_em, cancelado_por from public.recibos where id = $1',
        [primeiro.id],
      )
      assert.equal(cancelado.situacao, 'cancelado')
      assert.equal(cancelado.motivo_cancelamento, 'O mesmo pagamento foi registrado duas vezes')
      assert.ok(cancelado.cancelado_em)
      assert.equal(cancelado.cancelado_por, (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [tesouraria])).id)
      await pagarEmDinheiro(agosto)
      const segundo = await reciboDa(agosto)
      assert.notEqual(segundo.id, primeiro.id)
      assert.equal(segundo.numero, primeiro.numero + 1)
      assert.equal(segundo.situacao, 'valido')
    })

    it('pago em dezembro e confirmado em janeiro: o recibo é do ano da confirmação, não do pagamento', async () => {
      const outubro = await cobranca(pessoaMinistro, '2025-10-01')
      await chamar(tesouraria, "select public.registrar_pagamento($1, make_date($2::int - 1, 12, 30), 20, 'Dinheiro', null)", [outubro, ANO])
      const r = await reciboDa(outubro)
      assert.equal(r.pago_em, `${ANO - 1}-12-30`)
      assert.equal(r.ano, ANO)
    })

    it('cada ano tem a sua contagem: janeiro recomeça em 1', async () => {
      const proximo = (ano: number) => um<{ n: number }>('select interno.proximo_numero_recibo($1) as n', [ano])
      assert.equal((await proximo(ANO + 1)).n, 1)
      assert.equal((await proximo(ANO + 1)).n, 2)
      assert.equal((await proximo(ANO + 2)).n, 1)
      assert.equal((await proximo(ANO + 1)).n, 3)
    })

    it('duas confirmações juntas não repetem o número: o índice único (ano, número) barra', async () => {
      const r = await reciboDa((await um<{ id: string }>("select id from public.cobrancas where pessoa_id = $1 and competencia = '2025-05-01'", [pessoaMinistro])).id)
      // as duas passaram pela porta do sistema na mesma hora (a porta aberta à mão, só aqui no teste)
      await assert.rejects(
        db.exec(`begin; select set_config('comep.recibo_pelo_sistema', 'sim', true);
          insert into public.recibos (ano, numero, codigo, lancamento_id, cobranca_id, pessoa_id, nome, valor, tipo, competencia,
                                       exercicio, forma, pago_em, confirmado_em)
           select ano, numero, 'ZZZ-ZZZ', (select id from public.lancamentos where cobranca_id is null limit 1), cobranca_id,
                  pessoa_id, nome, valor, tipo, competencia, exercicio, forma, pago_em, confirmado_em
             from public.recibos where id = '${r.id}'; commit;`),
        erroComCodigo(REPETIDO),
      )
      await db.exec('rollback').catch(() => undefined)
    })
  })

  describe('quem lê e quem mexe', () => {
    it('o ministro lê os dele; a tesouraria, a presidência e o Conselho Fiscal leem todos; outro ministro, a secretaria e o administrador técnico, nenhum', async () => {
      const dele = await linhas<{ pessoa_id: string }>(ministro, 'select pessoa_id from public.recibos')
      assert.ok(dele.length > 0 && dele.every((x) => x.pessoa_id === pessoaMinistro))
      const total = (await um<{ n: number }>('select count(*)::int as n from public.recibos')).n
      assert.equal((await linhas(tesouraria, 'select id from public.recibos')).length, total)
      assert.equal((await linhas(presidencia, 'select id from public.recibos')).length, total)
      assert.equal((await linhas(conselho, 'select id from public.recibos')).length, total)
      for (const quem of [secretaria, tecnico]) assert.equal((await linhas(quem, 'select id from public.recibos')).length, 0)
      const doOutro = await linhas<{ pessoa_id: string }>(outroMinistro, 'select pessoa_id from public.recibos')
      assert.ok(doOutro.every((x) => x.pessoa_id === pessoaOutro))
      await assert.rejects(chamar(null, 'select id from public.recibos'), erroComCodigo(SEM_PERMISSAO))
    })

    it('ninguém grava, muda nem apaga o recibo direto (nem o dono do banco muda o número ou o valor)', async () => {
      const r = (await um<{ id: string }>('select id from public.recibos limit 1')).id
      await assert.rejects(chamar(tesouraria, "update public.recibos set valor = 1 where id = $1", [r]), erroComCodigo(SEM_PERMISSAO))
      await assert.rejects(chamar(tesouraria, 'delete from public.recibos where id = $1', [r]), erroComCodigo(SEM_PERMISSAO))
      // o Conselho Fiscal só vê (22/12/2026)
      await assert.rejects(chamar(conselho, 'update public.recibos set valor = 1 where id = $1', [r]), erroComCodigo(SEM_PERMISSAO))
      await assert.rejects(chamar(conselho, 'delete from public.recibos where id = $1', [r]), erroComCodigo(SEM_PERMISSAO))
      await assert.rejects(chamar(conselho, 'insert into public.recibos (ano, numero) values (2026, 9999)'), erroComCodigo(SEM_PERMISSAO))
      await assert.rejects(db.query('update public.recibos set numero = 999 where id = $1', [r]), erroComCodigo(BLOQUEADO_PELO_BANCO))
      await assert.rejects(db.query('update public.recibos set valor = 1 where id = $1', [r]), erroComCodigo(BLOQUEADO_PELO_BANCO))
      await assert.rejects(db.query("update public.recibos set nome = 'Outro' where id = $1", [r]), erroComCodigo(BLOQUEADO_PELO_BANCO))
      await assert.rejects(db.query('delete from public.recibos where id = $1', [r]), erroComCodigo(BLOQUEADO_PELO_BANCO))
      const cancelado = (await um<{ id: string }>("select id from public.recibos where situacao = 'cancelado' limit 1")).id
      await assert.rejects(db.query("update public.recibos set situacao = 'valido' where id = $1", [cancelado]), erroComCodigo(BLOQUEADO_PELO_BANCO))
      // só o estorno no Caixa cancela: nem o dono do banco cancela direto
      await assert.rejects(
        db.query(
          `update public.recibos set situacao = 'cancelado', cancelado_em = now(), motivo_cancelamento = 'à mão'
            where id = (select id from public.recibos where situacao = 'valido' limit 1)`,
        ),
        erroComCodigo(BLOQUEADO_PELO_BANCO),
      )
      // e nem pela porta do sistema o cancelado volta a valer (a porta aberta à mão, só aqui no teste)
      await assert.rejects(
        db.exec(`begin; select set_config('comep.recibo_pelo_sistema', 'sim', true);
          update public.recibos set situacao = 'valido', cancelado_em = null where id = '${cancelado}'; commit;`),
        erroComCodigo(BLOQUEADO_PELO_BANCO),
      )
      await db.exec('rollback').catch(() => undefined)
      // nem o dono do banco cria recibo fora do pagamento confirmado
      await assert.rejects(
        db.query(
          `insert into public.recibos (ano, numero, codigo, lancamento_id, cobranca_id, pessoa_id, nome, valor, tipo, competencia,
                                       exercicio, forma, pago_em, confirmado_em)
           select ano, 9999, 'YYY-YYY', lancamento_id, cobranca_id, pessoa_id, nome, valor, tipo, competencia, exercicio, forma,
                  pago_em, confirmado_em
             from public.recibos where id = $1`,
          [r],
        ),
        erroComCodigo(SEM_PERMISSAO),
      )
    })

    it('o contador fica fora da API', async () => {
      await assert.rejects(chamar(tesouraria, 'select * from interno.numeracao_recibos'), erroComCodigo(SEM_PERMISSAO))
      await assert.rejects(chamar(tesouraria, 'select interno.proximo_numero_recibo(2030)'), erroComCodigo(SEM_PERMISSAO))
      const executa = await um<{ logado: boolean; visitante: boolean }>(
        `select has_function_privilege('authenticated', 'interno.proximo_numero_recibo(integer)', 'execute') as logado,
                has_function_privilege('anon', 'interno.proximo_numero_recibo(integer)', 'execute') as visitante`,
      )
      assert.deepEqual(executa, { logado: false, visitante: false })
    })
  })

  describe('a página pública "Conferir recibo" (o QR)', () => {
    const conferir = (quem: string | null, codigo: string) =>
      linhas<Record<string, unknown>>(quem, 'select * from public.conferir_recibo($1)', [codigo])

    it('o visitante vê só o número, o ano, a data, o valor e se vale: sem o nome, o nº do associado nem o que pagou', async () => {
      const r = await um<{ codigo: string; numero: number; ano: number }>("select codigo, numero, ano from public.recibos where situacao = 'valido' order by numero limit 1")
      const [achado] = await conferir(null, r.codigo)
      // desde a rodada 43 (R4), a página tem "Em nome de" só no recibo de igreja; no do ministro, vem sempre vazio
      assert.deepEqual(Object.keys(achado).sort(), ['ano', 'data', 'em_nome_de', 'numero', 'situacao', 'valor'])
      assert.equal(achado.em_nome_de, null)
      assert.equal(achado.numero, r.numero)
      assert.equal(achado.ano, r.ano)
      assert.equal(achado.situacao, 'valido')
      // com letra minúscula e sem o traço, acha do mesmo jeito
      assert.equal((await conferir(null, r.codigo.toLowerCase().replace('-', ''))).length, 1)
    })

    it('o cancelado aparece como cancelado; o código que não existe, o lixo e a injeção não acham nada', async () => {
      const c = (await um<{ codigo: string }>("select codigo from public.recibos where situacao = 'cancelado' limit 1")).codigo
      assert.equal((await conferir(null, c))[0].situacao, 'cancelado')
      for (const lixo of ['', 'ZZZ-ZZZ', "x' or '1'='1", 'A'.repeat(500), '%', '___-___']) assert.deepEqual(await conferir(null, lixo), [], lixo)
    })

    // B2 do portão (08/12/2026): a porta pública só acha pelo código inteiro, nunca pelo começo dele
    it('o código errado que começa igual ao de verdade não acha nada (nem com os 3 primeiros, nem com 5 dos 6)', async () => {
      const r = (await um<{ codigo: string }>("select codigo from public.recibos where situacao = 'valido' order by numero limit 1")).codigo
      const outra = (c: string) => (c === '2' ? '3' : '2')
      const errados = [
        `${r.slice(0, 4)}${Array.from(r.slice(4), outra).join('')}`, // os 3 primeiros iguais
        `${r.slice(0, 6)}${outra(r[6])}`, // só o último diferente
        r.slice(0, 3), // só os 3 primeiros
      ]
      for (const errado of errados) {
        const existe = await um<{ n: number }>('select count(*)::int as n from public.recibos where codigo = $1', [errado])
        assert.equal(existe.n, 0, `o código ${errado} não pode existir de verdade`)
        assert.deepEqual(await conferir(null, errado), [], errado)
        assert.deepEqual(await conferir(null, errado.replace('-', '').toLowerCase()), [], errado)
      }
    })
  })

  // A resposta do presidente às perguntas do PR #140 (08/12/2026): pelo PIX confirmado, um aviso só, o do recibo. O
  // "Comprovante conferido" sai só quando a confirmação não dá recibo; nenhum outro aviso some.
  describe('um aviso só por pagamento confirmado (decisão do presidente, 08/12/2026)', () => {
    /** Os títulos dos avisos que a ação mandou à pessoa (os que não existiam antes), em ordem alfabética. */
    const avisosNovos = async (pessoa: string, acao: () => Promise<unknown>) => {
      const antes = (await db.query<{ id: string }>('select id from public.notificacoes where pessoa_id = $1', [pessoa])).rows.map((l) => l.id)
      await acao()
      return (
        await db.query<{ titulo: string }>('select titulo from public.notificacoes where pessoa_id = $1 and not (id = any ($2::uuid[])) order by titulo', [
          pessoa,
          antes,
        ])
      ).rows.map((l) => l.titulo)
    }
    const informar = async (cobrancas: string[]) => {
      await chamar(outroMinistro, "select public.informar_pagamento($1::uuid[], current_date, 'PIX', null, null)", [cobrancas])
      return (
        await db.query<{ id: string }>(
          "select id from public.informes_pagamento where cobranca_id = any ($1::uuid[]) and situacao = 'pendente' order by array_position($1::uuid[], cobranca_id)",
          [cobrancas],
        )
      ).rows.map((l) => l.id)
    }
    const confirmar = (informe: string) => chamar(presidencia, 'select public.analisar_informe($1, true, null)', [informe])
    const tituloDoRecibo = (r: Recibo) => `Recibo nº ${String(r.numero).padStart(4, '0')}/${r.ano}`

    it('pelo PIX: o ministro recebe só o "Recibo nº …"; o "Comprovante conferido" não vai junto', async () => {
      const novembro = await cobranca(pessoaOutro, '2025-11-01')
      const [informe] = await informar([novembro])
      const avisos = await avisosNovos(pessoaOutro, () => confirmar(informe))
      assert.deepEqual(avisos, [tituloDoRecibo(await reciboDa(novembro))])
    })

    it('um PIX de três meses: três recibos e três avisos, um de cada; nenhum "Comprovante conferido"', async () => {
      const meses = [await cobranca(pessoaOutro, '2025-12-01'), await cobranca(pessoaOutro, '2026-01-01'), await cobranca(pessoaOutro, '2026-02-01')]
      const informes = await informar(meses)
      assert.equal(informes.length, 3)
      const avisos = await avisosNovos(pessoaOutro, async () => {
        for (const informe of informes) await confirmar(informe)
      })
      const recibos = await Promise.all(meses.map((m) => reciboDa(m)))
      assert.deepEqual(avisos, recibos.map(tituloDoRecibo).sort())
    })

    it('o comprovante recusado continua avisando ("Comprovante não confirmado"), sem recibo', async () => {
      const marco = await cobranca(pessoaOutro, '2026-03-01')
      const [informe] = await informar([marco])
      const avisos = await avisosNovos(pessoaOutro, () =>
        chamar(presidencia, "select public.analisar_informe($1, false, 'O comprovante está ilegível')", [informe]),
      )
      assert.deepEqual(avisos, ['Comprovante não confirmado'])
      assert.equal(await reciboDa(marco), undefined)
    })

    it('a confirmação que não dá recibo (a contribuição de R$ 0,00) continua avisando "Comprovante conferido"', async () => {
      const abril = await cobranca(pessoaOutro, '2026-04-01', 'mensal', 0)
      const [informe] = await informar([abril])
      const avisos = await avisosNovos(pessoaOutro, () => confirmar(informe))
      assert.equal(await reciboDa(abril), undefined, 'sem valor, não entra no caixa nem dá recibo')
      assert.deepEqual(avisos, ['Comprovante conferido'])
    })

    it('o recibo cancelado pelo estorno não cala o aviso da confirmação seguinte que não dá recibo', async () => {
      const junho = await cobranca(pessoaOutro, '2026-06-01', 'mensal', 0)
      await chamar(tesouraria, "select public.registrar_pagamento($1, current_date, 5, 'Dinheiro', 'Pagou sem dever (teste)')", [junho])
      const cancelado = await reciboDa(junho)
      await chamar(tesouraria, "select public.cancelar_lancamento($1, 'Não devia nada')", [await lancamentoDa(junho)])
      const [informe] = await informar([junho])
      const avisos = await avisosNovos(pessoaOutro, () => confirmar(informe))
      assert.equal((await reciboDa(junho)).id, cancelado.id, 'nenhum recibo novo')
      assert.deepEqual(avisos, ['Comprovante conferido'])
    })

    it('em dinheiro, só o recibo; o estorno avisa "Pagamento estornado"; pago de novo pelo PIX, só o recibo novo', async () => {
      const maio = await cobranca(pessoaOutro, '2026-05-01')
      assert.deepEqual(await avisosNovos(pessoaOutro, () => pagarEmDinheiro(maio)), [tituloDoRecibo(await reciboDa(maio))])
      const lancamento = await lancamentoDa(maio)
      assert.deepEqual(
        await avisosNovos(pessoaOutro, () => chamar(tesouraria, "select public.cancelar_lancamento($1, 'Registrado na pessoa errada')", [lancamento])),
        ['Pagamento estornado'],
      )
      const [informe] = await informar([maio])
      const avisos = await avisosNovos(pessoaOutro, () => confirmar(informe))
      const novo = await reciboDa(maio)
      assert.equal(novo.situacao, 'valido')
      assert.deepEqual(avisos, [tituloDoRecibo(novo)])
    })
  })
})
