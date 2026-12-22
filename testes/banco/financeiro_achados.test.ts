// Os achados IMPORTANTES da revisão do Financeiro (S4-01, S4-02 e S4-07, 29/11/2026):
// - S4-01: o saldo inicial não muda depois do primeiro lançamento da conta nem dentro de um mês que o Conselho Fiscal
//   já aprovou, não é negativo, e a aprovação do mês deixa de valer quando o saldo do começo ou do fim mudou;
// - S4-02: o evento só recebe o lançamento que não tem outra origem (nada de contribuição, transferência, modelo
//   exclusivo, patrimônio ou despesa recusada);
// - S4-07: o estorno da contribuição avisa quem pagou, no sino, com o motivo.
// Dados fictícios. Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { como, criarBanco, criarUsuario, darPerfil, erroComCodigo, hojeEmBelem } from './ambiente.ts'

const BLOQUEADO_PELO_BANCO = 'P0001'

/** O erro P0001 com a mensagem esperada (para o teste provar o motivo, não só o código). */
const recusa = (texto: RegExp) => (erro: unknown) =>
  erroComCodigo(BLOQUEADO_PELO_BANCO)(erro) && texto.test((erro as { message?: string }).message ?? '')

describe('Os achados IMPORTANTES do Financeiro (S4-01, S4-02, S4-07)', () => {
  let db: PGlite
  let tesouraria: string
  let presidencia: string
  let secretaria: string
  let conselheiro: string
  let ministro: string
  let pessoaMinistro: string
  let banco: string
  let caixa: string
  let ofertas: string
  let material: string

  const chamar = (quem: string | null, sql: string, params: unknown[] = []) => como(db, quem, () => db.query(sql, params))
  const um = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]
  const id = (r: { rows: unknown[] }) => (r.rows[0] as { id: string }).id
  const daqui = (dias: number) => new Date(Date.now() + dias * 86_400_000).toISOString()
  const alterarConta = (quem: string, conta: string, nome: string, saldo: number | string, desde: string) =>
    chamar(quem, 'select public.alterar_conta($1, $2, $3::numeric, $4::date)', [conta, nome, saldo, desde])
  const criarConta = (quem: string, nome: string, saldo: number | string, desde: string) =>
    chamar(quem, "select public.criar_conta($1, 'banco', $2::numeric, $3::date) as id", [nome, saldo, desde])
  const lancar = async (quem: string, conta: string, tipo: 'entrada' | 'saida', categoria: string, data: string, valor: number, descricao: string) =>
    id(await chamar(quem, 'select public.lancar($1, $2, $3, $4::date, $5, $6, null) as id', [conta, tipo, categoria, data, valor, descricao]))
  const mesDoConselho = async (competencia: string) => {
    const r = await chamar(conselheiro, 'select public.meses_do_conselho(2024) as m')
    const lista = (r.rows[0] as { m: { competencia: string; situacao: string; aprovacao: { vale: boolean } | null }[] }).m
    return lista.find((m) => m.competencia === competencia)!
  }

  before(async () => {
    db = await criarBanco()
    tesouraria = await criarUsuario(db, 'tesouraria@teste.local', 'Tesouraria de Teste')
    presidencia = await criarUsuario(db, 'presidencia@teste.local', 'Presidência de Teste')
    secretaria = await criarUsuario(db, 'secretaria@teste.local', 'Secretaria de Teste')
    conselheiro = await criarUsuario(db, 'conselheiro@teste.local', 'Conselheiro de Teste')
    ministro = await criarUsuario(db, 'ministro@teste.local', 'Ministro de Teste')
    await darPerfil(db, tesouraria, 'tesouraria')
    await darPerfil(db, presidencia, 'presidencia')
    await darPerfil(db, secretaria, 'secretaria')
    await darPerfil(db, conselheiro, 'conselho_fiscal')
    pessoaMinistro = (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [ministro])).id
    await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [pessoaMinistro])
    // as contas começam em 01/04/2024, com o caixa em R$ 100 (o exercício 2024/2025 inteiro no passado)
    await db.query("update public.contas_financeiras set saldo_inicial_em = '2024-04-01', saldo_inicial = case tipo when 'caixa' then 100 else 0 end")
    const contas = await um<{ banco: string; caixa: string }>('select conta_banco_id as banco, conta_dinheiro_id as caixa from public.config_financeiro')
    banco = contas.banco
    caixa = contas.caixa
    ofertas = (await um<{ id: string }>("select id from public.categorias_financeiras where nome = 'Ofertas'")).id
    material = (await um<{ id: string }>("select id from public.categorias_financeiras where tipo = 'saida' and sistema is null order by ordem limit 1")).id
  })

  describe('S4-01: o saldo inicial', () => {
    it('só a tesouraria e a presidência criam e alteram contas', async () => {
      const antes = await db.query('select id, nome, saldo_inicial::text, saldo_inicial_em::text from public.contas_financeiras order by id')
      for (const quem of [secretaria, conselheiro, ministro, null]) {
        const nome = quem === null ? 'visitante' : quem
        await assert.rejects(chamar(quem, "select public.criar_conta('Conta de outro', 'banco', 0, '2025-06-01')"), erroComCodigo('42501'), nome)
        await assert.rejects(chamar(quem, "select public.alterar_conta($1, 'Outro nome', 100, '2024-04-01')", [caixa]), erroComCodigo('42501'), nome)
      }
      const depois = await db.query('select id, nome, saldo_inicial::text, saldo_inicial_em::text from public.contas_financeiras order by id')
      assert.deepEqual(depois.rows, antes.rows)
    })

    it('não é negativo (nem "NaN"), na conta nova nem no ajuste', async () => {
      await assert.rejects(alterarConta(tesouraria, banco, 'Conta bancária', -300, '2024-04-01'), recusa(/negativo|saldo inicial/))
      await assert.rejects(alterarConta(tesouraria, banco, 'Conta bancária', 'NaN', '2024-04-01'), recusa(/negativo|saldo inicial/))
      await assert.rejects(criarConta(tesouraria, 'Conta negativa', -300, '2025-06-01'), recusa(/negativo|saldo inicial/))
      await assert.rejects(criarConta(tesouraria, 'Conta NaN', 'NaN', '2025-06-01'), recusa(/negativo|saldo inicial/))
    })

    it('com o mês aprovado pelo Conselho Fiscal, o saldo inicial não muda e a conta nova com saldo não entra nesse mês', async () => {
      await chamar(conselheiro, 'select public.aprovar_meses_sem_movimento(2024)')
      const aprovados = Number((await um<{ n: string }>('select count(*) as n from public.conselho_meses where arquivado_em is null')).n)
      assert.equal(aprovados, 12, 'os 12 meses de 2024/2025, sem movimento, aprovados')
      // o caixa (R$ 100 desde 01/04/2024) não tem lançamento: o que barra é o mês aprovado
      await assert.rejects(alterarConta(tesouraria, caixa, 'Dinheiro em espécie', 200, '2024-04-01'), recusa(/Conselho Fiscal/))
      await assert.rejects(alterarConta(presidencia, caixa, 'Dinheiro em espécie', 100, '2025-06-01'), recusa(/Conselho Fiscal/))
      await assert.rejects(criarConta(tesouraria, 'Conta nova', 300, '2024-10-15'), recusa(/Conselho Fiscal/))
      // sem saldo, a conta nova não muda os meses aprovados; depois dos meses aprovados, entra com saldo
      await criarConta(tesouraria, 'Conta zerada', 0, '2024-10-15')
      await criarConta(tesouraria, 'Conta de 2025', 300, '2025-06-01')
      // o nome continua mudando
      await alterarConta(tesouraria, caixa, 'Dinheiro em espécie', 100, '2024-04-01')
      assert.equal((await mesDoConselho('2024-10-01')).aprovacao?.vale, true, 'outubro continua aprovado, valendo')
    })

    it('a aprovação do mês deixa de valer quando o saldo do começo ou do fim mudou', async () => {
      // o dono do banco troca o saldo por fora das funções (o caminho que as funções agora fecham)
      await db.query('update public.contas_financeiras set saldo_inicial = 1000 where id = $1', [caixa])
      try {
        const outubro = await mesDoConselho('2024-10-01')
        assert.equal(outubro.aprovacao?.vale, false, 'o saldo mudou: a aprovação de outubro não vale mais')
      } finally {
        await db.query('update public.contas_financeiras set saldo_inicial = 100 where id = $1', [caixa])
      }
      assert.equal((await mesDoConselho('2024-10-01')).aprovacao?.vale, true, 'o saldo voltou: a aprovação vale de novo')
    })

    it('depois do primeiro lançamento da conta, o saldo inicial não muda (corrige-se com um lançamento)', async () => {
      const conta = id(await criarConta(tesouraria, 'Conta do ajuste', 0, '2025-06-01'))
      // antes do primeiro lançamento, a tesouraria acerta o saldo inicial
      await alterarConta(tesouraria, conta, 'Conta do ajuste', 250, '2025-06-01')
      await lancar(tesouraria, conta, 'entrada', ofertas, '2025-07-01', 10, 'Oferta de julho')
      await assert.rejects(alterarConta(tesouraria, conta, 'Conta do ajuste', 50, '2025-06-01'), recusa(/lançamento/))
      await assert.rejects(alterarConta(presidencia, conta, 'Conta do ajuste', 250, '2025-05-01'), recusa(/lançamento/))
      // o nome continua mudando
      await alterarConta(tesouraria, conta, 'Conta do ajuste (Banco Fictício)', 250, '2025-06-01')
      const c = await um<{ nome: string; saldo_inicial: string }>('select nome, saldo_inicial::text from public.contas_financeiras where id = $1', [conta])
      assert.deepEqual(c, { nome: 'Conta do ajuste (Banco Fictício)', saldo_inicial: '250.00' })
    })
  })

  describe('S4-02: o lançamento ligado ao evento', () => {
    let evento: string

    before(async () => {
      evento = id(
        await chamar(secretaria, 'select public.salvar_evento(null, $1::jsonb) as id', [
          JSON.stringify({ titulo: 'Congresso Fictício', local: 'Sede', inicio: daqui(30), inscricao: false, orcamento: 500 }),
        ]),
      )
      await chamar(presidencia, 'select public.publicar_evento($1)', [evento])
      // o orçamento aprovado (a aprovação é testada em eventos.test.ts): a despesa pode entrar no evento
      const encontro = (await um<{ id: string }>("insert into public.encontros (tipo, titulo, inicio, local) values ('age', 'AGE do orçamento', now() - interval '1 day', 'Sede') returning id")).id
      await db.query('update public.eventos set orcamento_encontro_id = $2, orcamento_aprovado_em = now() where id = $1', [evento, encontro])
    })

    const ligar = (lancamento: string) => chamar(tesouraria, 'select public.ligar_lancamento_evento($1, $2)', [lancamento, evento])
    const receitas = async () => Number(((await chamar(tesouraria, 'select public.financas_do_evento($1) as f', [evento])).rows[0] as { f: { receitas: number } }).f.receitas)

    it('a contribuição e as duas pernas da transferência não entram no evento', async () => {
      const cobranca = (
        await um<{ id: string }>(
          "insert into public.cobrancas (pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor) values ($1, 2025, 'mensal', '2025-08-01', '2025-08-10', 'nao_presidente', 20) returning id",
          [pessoaMinistro],
        )
      ).id
      await chamar(tesouraria, "select public.registrar_pagamento($1, '2025-08-08', 20, 'PIX', null)", [cobranca])
      const contribuicao = (await um<{ id: string }>('select id from public.lancamentos where cobranca_id = $1', [cobranca])).id
      await assert.rejects(ligar(contribuicao), recusa(/outra origem/))

      await chamar(tesouraria, "select public.transferir($1, $2, current_date, 50, 'Depósito do caixa no banco')", [caixa, banco])
      const pernas = (await db.query<{ id: string }>("select id from public.lancamentos where descricao = 'Depósito do caixa no banco'")).rows
      assert.equal(pernas.length, 2)
      for (const p of pernas) await assert.rejects(ligar(p.id), recusa(/outra origem/))
      assert.equal(await receitas(), 0)
    })

    it('o modelo exclusivo, a compra do patrimônio e a despesa recusada não entram no evento', async () => {
      const denominacao = (await um<{ id: string }>("insert into public.denominacoes (nome) values ('Denominação Fictícia') returning id")).id
      const igreja = (
        await um<{ id: string }>("insert into public.igrejas (nome, cnpj, denominacao_id) values ('Igreja Fictícia do Evento', '11222333000181', $1) returning id", [
          denominacao,
        ])
      ).id
      // o recibo da igreja leva o CNPJ das duas partes (decisão do presidente, 10/12/2026): sem eles, o pagamento é recusado
      await db.query("update public.dados_comep set cnpj = '12345678000195'")
      const modelo = id(await chamar(secretaria, 'select public.salvar_modelo(null, $1::jsonb) as id', [JSON.stringify({ nome: 'Exclusivo fictício', tipo: 'exclusivo', igreja_id: igreja, valor: 300 })]))
      const exclusivo = id(await chamar(tesouraria, "select public.receber_pagamento_exclusivo($1, current_date, 'PIX') as id", [modelo]))
      await assert.rejects(ligar(exclusivo), recusa(/outra origem/))

      const item = id(await chamar(secretaria, 'select public.salvar_item_patrimonio(null, $1::jsonb) as id', [JSON.stringify({ nome: 'Mesa fictícia', quantidade: 1, forma_aquisicao: 'compra' })]))
      const compra = await lancar(tesouraria, banco, 'saida', material, hojeEmBelem(), 400, 'Compra da mesa')
      await chamar(presidencia, 'select public.autorizar_despesa($1, true, null)', [compra])
      await chamar(tesouraria, 'select public.ligar_compra_patrimonio($1, $2)', [item, compra])
      await assert.rejects(ligar(compra), recusa(/outra origem/))

      const recusada = await lancar(tesouraria, banco, 'saida', material, hojeEmBelem(), 90, 'Despesa recusada')
      await chamar(presidencia, "select public.autorizar_despesa($1, false, 'Sem nota fiscal')", [recusada])
      await assert.rejects(ligar(recusada), recusa(/recusad/))
      assert.equal(await receitas(), 0)
    })

    it('o lançado no Caixa (avulso) entra; as finanças do evento contam só ele', async () => {
      const oferta = await lancar(tesouraria, banco, 'entrada', ofertas, hojeEmBelem(), 120, 'Oferta do congresso')
      await ligar(oferta)
      assert.equal(await receitas(), 120)
      // conciliação: a receita do evento é a soma das entradas efetivadas ligadas a ele, todas lançadas no Caixa
      const ligadas = (await db.query<{ origem: string; valor: string }>("select origem, valor::text from public.vw_lancamentos where evento_id = $1 and tipo = 'entrada' and situacao = 'efetivado'", [evento])).rows
      assert.deepEqual(ligadas, [{ origem: 'evento', valor: '120.00' }])
    })
  })

  describe('S4-07: o estorno da contribuição', () => {
    it('avisa quem pagou, no sino, com o motivo e o link de "Minhas mensalidades"', async () => {
      const cobranca = (
        await um<{ id: string }>(
          "insert into public.cobrancas (pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor) values ($1, 2025, 'mensal', '2025-06-01', '2025-06-10', 'nao_presidente', 20) returning id",
          [pessoaMinistro],
        )
      ).id
      await chamar(tesouraria, "select public.registrar_pagamento($1, '2025-06-08', 20, 'PIX', null)", [cobranca])
      const lancamento = (await um<{ id: string }>('select id from public.lancamentos where cobranca_id = $1', [cobranca])).id
      const antes = Number((await um<{ n: string }>('select count(*) as n from public.notificacoes where pessoa_id = $1', [pessoaMinistro])).n)

      await chamar(tesouraria, "select public.cancelar_lancamento($1, 'PIX devolvido pelo banco')", [lancamento])

      const c = await um<{ situacao: string; observacao: string }>('select situacao, observacao from public.cobrancas where id = $1', [cobranca])
      assert.deepEqual(c, { situacao: 'aberta', observacao: 'Pagamento estornado: PIX devolvido pelo banco' })
      const depois = Number((await um<{ n: string }>('select count(*) as n from public.notificacoes where pessoa_id = $1', [pessoaMinistro])).n)
      assert.equal(depois, antes + 1, 'um aviso só')
      const avisos = (
        await db.query<{ tipo: string; titulo: string; texto: string; link: string }>(
          "select tipo, titulo, texto, link from public.notificacoes where pessoa_id = $1 and titulo = 'Pagamento estornado'",
          [pessoaMinistro],
        )
      ).rows
      assert.equal(avisos.length, 1)
      assert.equal(avisos[0].tipo, 'mensalidade')
      assert.equal(avisos[0].titulo, 'Pagamento estornado')
      assert.equal(avisos[0].link, '/minhas-mensalidades')
      assert.match(avisos[0].texto, /mensalidade de 06\/2025/)
      assert.match(avisos[0].texto, /R\$\s?20,00/)
      assert.match(avisos[0].texto, /PIX devolvido pelo banco/)
      // quem pagou lê o próprio aviso
      const meus = (await chamar(ministro, "select titulo from public.notificacoes where titulo = 'Pagamento estornado'")).rows
      assert.equal(meus.length, 1)
    })

    it('cancelar um lançamento que não é contribuição não avisa ninguém', async () => {
      const antes = Number((await um<{ n: string }>('select count(*) as n from public.notificacoes')).n)
      const avulso = await lancar(tesouraria, banco, 'entrada', ofertas, hojeEmBelem(), 15, 'Oferta lançada em dobro')
      await chamar(tesouraria, "select public.cancelar_lancamento($1, 'Lançada em dobro')", [avulso])
      assert.equal(Number((await um<{ n: string }>('select count(*) as n from public.notificacoes')).n), antes)
    })
  })

  // Os MENORES do portão (29/11/2026). Os meses de 04/2024 a 03/2025 já estão aprovados (o teste do S4-01).
  describe('Os menores do portão: M-2, M-3 e M-7', () => {
    const saldoDa = async (conta: string) =>
      (await um<{ s: string }>('select saldo_inicial::text as s from public.contas_financeiras where id = $1', [conta])).s

    it('M-2: o lançamento cancelado ou recusado não tranca o saldo inicial; o que espera a autorização tranca', async () => {
      const conta = id(await criarConta(tesouraria, 'Conta do engano', 0, '2025-06-01'))
      const engano = await lancar(tesouraria, conta, 'entrada', ofertas, '2025-07-01', 10, 'Oferta lançada na conta errada')
      await chamar(tesouraria, "select public.cancelar_lancamento($1, 'Conta errada')", [engano])
      const despesa = await lancar(tesouraria, conta, 'saida', material, '2025-07-02', 5, 'Material de limpeza')
      await assert.rejects(alterarConta(tesouraria, conta, 'Conta do engano', 100, '2025-06-01'), recusa(/já tem lançamentos/))
      await chamar(presidencia, "select public.autorizar_despesa($1, false, 'Sem nota fiscal')", [despesa])
      await alterarConta(tesouraria, conta, 'Conta do engano', 100, '2025-06-01')
      assert.equal(await saldoDa(conta), '100.00')
    })

    it('M-2 no mês aprovado: a conta só com o lançamento cancelado continua sem mudar o saldo', async () => {
      const conta = id(await criarConta(tesouraria, 'Conta só com o cancelado', 0, '2024-10-15'))
      const engano = await lancar(tesouraria, conta, 'entrada', ofertas, '2024-10-20', 10, 'Oferta lançada por engano')
      await chamar(tesouraria, "select public.cancelar_lancamento($1, 'Conta errada')", [engano])
      for (const desde of ['2024-10-15', '2024-11-01', '2025-06-01']) {
        await assert.rejects(alterarConta(tesouraria, conta, 'Conta só com o cancelado', 7, desde), recusa(/Conselho Fiscal já aprovou/), desde)
      }
      assert.equal(await saldoDa(conta), '0.00')
    })

    it('M-2: a transferência recebida também tranca o saldo inicial', async () => {
      const conta = id(await criarConta(tesouraria, 'Conta que recebeu', 0, '2025-06-01'))
      await chamar(tesouraria, "select public.transferir($1, $2, '2025-07-01', 5, 'Transferência fictícia')", [caixa, conta])
      await assert.rejects(alterarConta(tesouraria, conta, 'Conta que recebeu', 100, '2025-06-01'), recusa(/já tem lançamentos/))
    })

    it('M-3: a recusa pelo mês aprovado diz o motivo de verdade', async () => {
      // a conta zerada que já existia nos meses aprovados: o saldo dela não muda, nem com a data depois desses meses
      const antiga = id(await criarConta(tesouraria, 'Conta antiga zerada', 0, '2024-10-15'))
      await assert.rejects(
        alterarConta(tesouraria, antiga, 'Conta antiga zerada', 500, '2025-12-01'),
        recusa(/aprovou as contas até 03\/2025, e esta conta já existia nesses meses \(desde 15\/10\/2024\).*lançamento de ajuste no Caixa/s),
      )
      // a conta de depois dos meses aprovados não leva o saldo para dentro deles
      const nova = id(await criarConta(tesouraria, 'Conta de depois', 0, '2025-06-01'))
      await assert.rejects(
        alterarConta(tesouraria, nova, 'Conta de depois', 50, '2024-10-01'),
        recusa(/aprovou as contas até 03\/2025: o saldo inicial não pode ter data nesses meses\. Use uma data a partir de 01\/04\/2025/),
      )
      await alterarConta(tesouraria, nova, 'Conta de depois', 50, '2025-04-01')
      assert.equal(await saldoDa(nova), '50.00')
    })

    it('M-7: o saldo infinito ou grande demais dá a mensagem, não o erro cru do banco', async () => {
      for (const saldo of ['Infinity', '1e10', '9999999999.995']) {
        await assert.rejects(criarConta(tesouraria, 'Conta infinita', saldo, '2025-06-01'), recusa(/saldo inicial/), saldo)
      }
      const conta = id(await criarConta(tesouraria, 'Conta finita', 0, '2025-06-01'))
      await assert.rejects(alterarConta(tesouraria, conta, 'Conta finita', 'Infinity', '2025-06-01'), recusa(/saldo inicial/))
      await assert.rejects(alterarConta(tesouraria, conta, 'Conta finita', '-Infinity', '2025-06-01'), recusa(/negativo/))
      // o maior que cabe na conta passa
      await alterarConta(tesouraria, conta, 'Conta finita', '9999999999.99', '2025-06-01')
      assert.equal(await saldoDa(conta), '9999999999.99')
    })
  })
})
