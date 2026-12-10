// O recibo para a igreja (#141, rodada 43): o que o portão do revisor achou e as decisões do presidente, de 10/12/2026.
// Rodar: npm test
//   * A1: o acesso "Recibos" acaba sozinho quando a pessoa sai da igreja ou deixa de ser associada; sem a ata da
//     diretoria conferida (o fim do mandato é o teto), quem preside não dá o acesso.
//   * B4: o acesso parado (a pessoa saiu da igreja) conta no limite de 2 até quem preside tirar.
//   * A5: a igreja suspensa: quem preside continua vendo os recibos e quem vê, e tira o acesso; dar o acesso a outra
//     pessoa espera a igreja voltar a ser regular; quem tem o acesso continua lendo.
//   * I1 da reconferência: quem preside e foi desligado do COMEP (o vínculo de presidente fica) deixa de ler os
//     recibos, de ver o "Quem vê", de dar e tirar o acesso e de receber o aviso.
//   * A2 (decisão do presidente): ligar uma entrada de valor diferente do modelo (menor ou maior) é recusado, como no
//     "Receber".
//   * B3: ligar só aceita a entrada lançada à mão (nem a da cobrança, nem a da transferência, nem a do evento) e nunca a
//     que já está ligada a outra origem.
//   * A3 (decisão do presidente): sem o CNPJ da igreja ou do COMEP, o recibo não sai: o "Receber" e o ligar recusam e
//     dizem onde preencher. O endereço da igreja não entra no recibo (o nome e o CNPJ bastam).
//   * B2: o recibo cancelado não se regrava, nem pela porta do sistema.
//   * R4 da reconferência: a função nova `interno.presido_a_igreja` só o banco chama (nem quem está logado, nem o
//     visitante).
// Dados fictícios.

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

const REGRA_DA_TABELA = '23514'
const BLOQUEADO_PELO_BANCO = 'P0001'
const FIM_DO_MANDATO = '2028-12-31'
const CNPJ_DO_COMEP = '12345678000195'
const CNPJ = {
  vidaNova: '11222333000181',
  semAta: '98765432000198',
  suspensa: '45612378000184',
  ligar: '74185296000107',
  desligado: '25836914000118',
}
const RECUSA_DE_QUEM_NAO_PRESIDE = '42501: Só quem preside a igreja vê e dá o acesso aos recibos dela.'
const ESCOLHA_UMA_ENTRADA = 'P0001: Escolha uma entrada do caixa (o pagamento da igreja).'

describe('O recibo para a igreja: os achados do portão e as decisões de 10/12/2026', () => {
  let db: PGlite
  let tesouraria: string
  let secretaria: string
  const pessoa: Record<string, string> = {}
  const u: Record<string, string> = {}
  const igreja: Record<string, string> = {}
  const modelo: Record<string, string> = {}
  let contaBanco: string
  let contaCaixa: string
  let ofertas: string

  const chamar = (quem: string | null, sql: string, params: unknown[] = []) => como(db, quem, () => db.query(sql, params))
  const um = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]
  const valor = async <T>(quem: string | null, sql: string, params: unknown[] = []) => ((await chamar(quem, sql, params)).rows[0] as { v: T }).v
  const mensagem = (p: Promise<unknown>) =>
    p.then(
      () => assert.fail('devia recusar'),
      (e: { code?: string; message?: string }) => `${e.code}: ${e.message}`,
    )
  const contar = async (sql: string, params: unknown[] = []) => (await um<{ n: number }>(sql, params)).n

  /** Quantos recibos da igreja a pessoa lê (pela regra de leitura). */
  const ler = async (quem: string, deQual: string) =>
    ((await chamar(u[quem], 'select count(*)::int as n from public.recibos where igreja_id = $1', [igreja[deQual]])).rows[0] as { n: number }).n
  const minhas = async (quem: string) =>
    (await chamar(u[quem], 'select igreja_id, papel, situacao from public.minhas_igrejas_dos_recibos()')).rows as {
      igreja_id: string
      papel: string
      situacao: string
    }[]
  const quemRecebeOAviso = async (deQual: string) =>
    (await um<{ v: string[] }>('select interno.quem_recebe_os_avisos_dos_recibos($1) as v', [igreja[deQual]])).v
  const quemVe = (quem: string, deQual: string) =>
    valor<{ ate_maximo: string | null; acessos: { id: string; pessoa_id: string; vale: boolean }[] }>(
      u[quem],
      'select public.quem_ve_os_recibos($1) as v',
      [igreja[deQual]],
    )
  const darAcesso = (quem: string, deQual: string, para: string) =>
    valor<string>(u[quem], 'select public.dar_acesso_recibos($1, $2, null) as v', [igreja[deQual], pessoa[para]])
  const retirar = (quem: string, id: string) => chamar(u[quem], 'select public.retirar_acesso_recibos($1)', [id])
  const receber = (deQual: string) => chamar(tesouraria, "select public.receber_pagamento_exclusivo($1, current_date, 'PIX')", [modelo[deQual]])
  const ligar = (deQual: string, lancamento: string) =>
    chamar(tesouraria, 'select public.registrar_pagamento_exclusivo($1, current_date, $2)', [modelo[deQual], lancamento])
  const entradaAMao = (valorDaEntrada: number, conta = contaBanco) =>
    valor<string>(tesouraria, "select public.lancar($1, 'entrada', $2, current_date, $3, 'Depósito fictício da igreja', null) as v", [
      conta,
      ofertas,
      valorDaEntrada,
    ])
  const reciboDoModelo = (deQual: string) =>
    um<{ id: string; valor: string; lancamento_id: string; igreja_cnpj: string | null; situacao: string } | undefined>(
      `select id, valor::text as valor, lancamento_id, igreja_cnpj, situacao from public.recibos
        where modelo_id = $1 order by numero desc limit 1`,
      [modelo[deQual]],
    )
  const pago = async (deQual: string) =>
    (await um<{ pago: boolean }>('select exclusivo_pago_em is not null as pago from public.credencial_modelos where id = $1', [modelo[deQual]])).pago

  async function ministro(apelido: string, nome: string, deQual: string, presidente = false) {
    u[apelido] = await criarUsuario(db, `${apelido}@recibo-portao.local`, nome)
    pessoa[apelido] = (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [u[apelido]])).id
    await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [pessoa[apelido]])
    await db.query("insert into public.vinculos_igreja (pessoa_id, igreja_id, pastor_presidente, inicio) values ($1, $2, $3, '2020-01-01')", [
      pessoa[apelido],
      igreja[deQual],
      presidente,
    ])
  }

  /** A ata da diretoria conferida pelo COMEP, valendo até o fim do mandato. */
  async function ataConferida(deQual: string, presidente: string) {
    const ata = (
      await um<{ id: string }>(
        `insert into public.igreja_documentos (igreja_id, tipo, arquivo_caminho, situacao, valido_de, valido_ate)
         values ($1::uuid, 'ata_diretoria', $1::text || '/ata.pdf', 'conferido', '2025-01-01', $2) returning id`,
        [igreja[deQual], FIM_DO_MANDATO],
      )
    ).id
    await db.query(
      `insert into public.igreja_diretoria (igreja_id, documento_id, cargo, nome, pessoa_id, inicio, fim)
       values ($1, $2, 'Presidente', (select nome from public.pessoas where id = $3), $3, '2025-01-01', $4)`,
      [igreja[deQual], ata, pessoa[presidente], FIM_DO_MANDATO],
    )
  }

  const novaIgreja = async (apelido: string, nome: string, cnpj: string | null) => {
    igreja[apelido] = (await um<{ id: string }>('insert into public.igrejas (nome, cnpj) values ($1, $2) returning id', [nome, cnpj])).id
  }
  const novoModelo = async (deQual: string) => {
    modelo[deQual] = await valor<string>(secretaria, 'select public.salvar_modelo(null, $1::jsonb) as v', [
      JSON.stringify({ nome: `Modelo exclusivo fictício (${deQual})`, tipo: 'exclusivo', igreja_id: igreja[deQual], valor: 300, pedido_por: null }),
    ])
  }

  before(async () => {
    db = await criarBanco()
    tesouraria = await criarUsuario(db, 'tes@recibo-portao.local', 'Tesoureiro Fictício do COMEP')
    secretaria = await criarUsuario(db, 'sec@recibo-portao.local', 'Secretaria Fictícia do COMEP')
    await darPerfil(db, tesouraria, 'tesouraria')
    await darPerfil(db, secretaria, 'secretaria')
    await db.query("update public.contas_financeiras set saldo_inicial_em = '2025-01-01', saldo_inicial = 0")
    await db.query('update public.dados_comep set cnpj = $1', [CNPJ_DO_COMEP])
    ;({ banco: contaBanco, caixa: contaCaixa } = await um<{ banco: string; caixa: string }>(
      'select conta_banco_id as banco, conta_dinheiro_id as caixa from public.config_financeiro',
    ))
    ofertas = (await um<{ id: string }>("select id from public.categorias_financeiras where nome = 'Ofertas'")).id

    // a igreja regular, com a ata conferida: o recibo dela já saiu
    await novaIgreja('vidaNova', 'Igreja Evangélica Fictícia Vida Nova', CNPJ.vidaNova)
    await ministro('andre', 'Pr. André Fictício', 'vidaNova', true)
    await ministro('lucia', 'Ev. Lúcia Fictícia', 'vidaNova')
    await ministro('marcos', 'Pb. Marcos Fictício', 'vidaNova')
    await ministro('pedro', 'Pb. Pedro Fictício', 'vidaNova')
    await ataConferida('vidaNova', 'andre')
    await novoModelo('vidaNova')
    await receber('vidaNova')

    // a igreja nova, regular (ainda no prazo dos documentos), sem a ata da diretoria
    await novaIgreja('semAta', 'Comunidade Fictícia Sem Ata', CNPJ.semAta)
    await ministro('caio', 'Pr. Caio Fictício', 'semAta', true)
    await ministro('rute', 'Ev. Rute Fictícia', 'semAta')
    await novoModelo('semAta')

    // a igreja que vai ficar suspensa (com a ata valendo): o recibo dela saiu e a Sara tem o acesso
    await novaIgreja('suspensa', 'Ministério Fictício Monte Sião', CNPJ.suspensa)
    await ministro('saulo', 'Pr. Saulo Fictício', 'suspensa', true)
    await ministro('sara', 'Ev. Sara Fictícia', 'suspensa')
    await ministro('simao', 'Pb. Simão Fictício', 'suspensa')
    await ataConferida('suspensa', 'saulo')
    await novoModelo('suspensa')
    await receber('suspensa')

    // a igreja do ligar e a igreja sem o CNPJ
    await novaIgreja('ligar', 'Igreja Fictícia do Ligar', CNPJ.ligar)
    await novoModelo('ligar')
    await novaIgreja('semCnpj', 'Igreja Fictícia Sem CNPJ', null)
    await novoModelo('semCnpj')
  })

  describe('A1: o acesso "Recibos" acaba sozinho', () => {
    it('quem sai da igreja (o vínculo encerrado) deixa de ler, some das minhas igrejas e do aviso', async () => {
      await darAcesso('andre', 'vidaNova', 'lucia')
      assert.equal(await ler('lucia', 'vidaNova'), 1)
      assert.equal((await minhas('lucia')).length, 1)
      assert.ok((await quemRecebeOAviso('vidaNova')).includes(pessoa.lucia))
      await db.query('update public.vinculos_igreja set fim = current_date - 1 where pessoa_id = $1', [pessoa.lucia])
      assert.equal(await ler('lucia', 'vidaNova'), 0)
      assert.deepEqual(await minhas('lucia'), [])
      assert.ok(!(await quemRecebeOAviso('vidaNova')).includes(pessoa.lucia))
    })

    it('quem deixa de ser associado deixa de ler, some das minhas igrejas e do aviso', async () => {
      await darAcesso('andre', 'vidaNova', 'marcos')
      assert.equal(await ler('marcos', 'vidaNova'), 1)
      await db.query("update public.associados set situacao = 'desligado' where pessoa_id = $1", [pessoa.marcos])
      assert.equal(await ler('marcos', 'vidaNova'), 0)
      assert.deepEqual(await minhas('marcos'), [])
      assert.ok(!(await quemRecebeOAviso('vidaNova')).includes(pessoa.marcos))
    })

    it('sem a ata da diretoria conferida, quem preside não dá o acesso: o fim do mandato é o teto', async () => {
      const s = await um<{ v: { situacao: string; mandato_ate: string | null } }>('select interno.situacao_igreja($1) as v', [igreja.semAta])
      assert.deepEqual([s.v.situacao, s.v.mandato_ate], ['regular', null], 'a igreja nova: regular, ainda sem a ata')
      assert.equal((await quemVe('caio', 'semAta')).ate_maximo, null)
      assert.equal(
        await mensagem(darAcesso('caio', 'semAta', 'rute')),
        'P0001: O acesso vai até o fim do mandato, que vem da ata da diretoria conferida pelo COMEP: mande a ata antes.',
      )
      assert.equal(await contar('select count(*)::int as n from public.igreja_acessos_recibos where igreja_id = $1', [igreja.semAta]), 0)
    })
  })

  describe('B4: o limite de 2', () => {
    it('o acesso parado (saiu da igreja, deixou de ser associado) conta no limite até quem preside tirar', async () => {
      const q = await quemVe('andre', 'vidaNova')
      assert.deepEqual(
        q.acessos.map((a) => [a.pessoa_id, a.vale]),
        [
          [pessoa.lucia, false],
          [pessoa.marcos, false],
        ],
      )
      assert.match(await mensagem(darAcesso('andre', 'vidaNova', 'pedro')), /^P0001: A igreja dá o acesso aos recibos a no máximo 2 pessoas\./)
      await retirar('andre', q.acessos[0].id)
      await darAcesso('andre', 'vidaNova', 'pedro')
      assert.equal(await ler('pedro', 'vidaNova'), 1)
    })
  })

  describe('A5: a igreja suspensa', () => {
    let acessoDaSara: string

    before(async () => {
      acessoDaSara = await darAcesso('saulo', 'suspensa', 'sara')
      // ativada há dois anos, sem o estatuto, o cartão CNPJ e o alvará: fica suspensa (a ata continua valendo)
      await db.query('update public.igrejas set ativada_em = current_date - 730 where id = $1', [igreja.suspensa])
      await db.query(
        `insert into public.igreja_documentos (igreja_id, tipo, arquivo_caminho, situacao, valido_de, valido_ate)
         values ($1::uuid, 'alvara', $1::text || '/alvara.pdf', 'conferido', current_date - 400, current_date - 40)`,
        [igreja.suspensa],
      )
      const s = await um<{ v: { situacao: string; mandato_ate: string } }>('select interno.situacao_igreja($1) as v', [igreja.suspensa])
      assert.deepEqual([s.v.situacao, s.v.mandato_ate], ['suspensa', FIM_DO_MANDATO])
    })

    it('quem preside continua lendo os recibos e vendo quem vê; quem tem o acesso continua lendo', async () => {
      assert.equal(await ler('saulo', 'suspensa'), 1)
      assert.equal(await ler('sara', 'suspensa'), 1)
      assert.deepEqual(await minhas('saulo'), [{ igreja_id: igreja.suspensa, papel: 'preside', situacao: 'suspensa' }])
      const q = await quemVe('saulo', 'suspensa')
      assert.equal(q.ate_maximo, FIM_DO_MANDATO)
      assert.deepEqual(
        q.acessos.map((a) => [a.id, a.vale]),
        [[acessoDaSara, true]],
      )
    })

    it('quem preside tira o acesso; dar a outra pessoa espera a igreja voltar a ser regular, com a mensagem certa', async () => {
      assert.equal(
        await mensagem(darAcesso('saulo', 'suspensa', 'simao')),
        'P0001: Com a igreja suspensa, quem preside vê os recibos e tira o acesso; dar o acesso a outra pessoa espera a igreja voltar a ser regular.',
      )
      await retirar('saulo', acessoDaSara)
      assert.equal(await ler('sara', 'suspensa'), 0)
      assert.deepEqual((await quemVe('saulo', 'suspensa')).acessos, [])
      // quem não preside recebe a mesma recusa de sempre, com a igreja suspensa ou não
      assert.equal(await mensagem(quemVe('andre', 'suspensa')), RECUSA_DE_QUEM_NAO_PRESIDE)
      assert.equal(await mensagem(darAcesso('andre', 'suspensa', 'simao')), RECUSA_DE_QUEM_NAO_PRESIDE)
      assert.equal(await mensagem(retirar('andre', acessoDaSara)), RECUSA_DE_QUEM_NAO_PRESIDE)
      assert.equal(await mensagem(quemVe('sara', 'suspensa')), RECUSA_DE_QUEM_NAO_PRESIDE)
    })
  })

  describe('I1 da reconferência: quem preside e foi desligado do COMEP', () => {
    let acessoDaDebora: string

    before(async () => {
      await novaIgreja('desligado', 'Igreja Fictícia Boas Novas', CNPJ.desligado)
      await ministro('davi', 'Pr. Davi Fictício', 'desligado', true)
      await ministro('debora', 'Ev. Débora Fictícia', 'desligado')
      await ministro('elias', 'Pb. Elias Fictício', 'desligado')
      await ataConferida('desligado', 'davi')
      await novoModelo('desligado')
      await receber('desligado')
      acessoDaDebora = await darAcesso('davi', 'desligado', 'debora')
      // antes do desligamento: quem preside lê o recibo, está nas minhas igrejas e recebe o aviso
      assert.equal(await ler('davi', 'desligado'), 1)
      assert.equal((await minhas('davi')).length, 1)
      assert.ok((await quemRecebeOAviso('desligado')).includes(pessoa.davi))
      // o desligamento: o cadastro já tira a marca de presidente do vínculo (o gatilho sincronizar_perfil_ministro)
      await db.query("update public.associados set situacao = 'desligado' where pessoa_id = $1", [pessoa.davi])
      const presidente = () =>
        um<{ n: number }>(
          'select count(*)::int as n from public.vinculos_igreja where pessoa_id = $1 and pastor_presidente and fim is null and arquivado_em is null',
          [pessoa.davi],
        )
      assert.equal((await presidente()).n, 0, 'o cadastro tirou a marca de presidente')
      // o recibo não depende só do cadastro: com o vínculo ainda marcado (marcado de novo depois do desligamento, à
      // mão), quem não é associado ativo continua sem presidir para os recibos (o segundo cadeado, nas funções)
      await db.query('update public.vinculos_igreja set pastor_presidente = true where pessoa_id = $1', [pessoa.davi])
      assert.equal((await presidente()).n, 1)
    })

    it('deixa de ler os recibos da igreja e some das minhas igrejas', async () => {
      assert.equal(await ler('davi', 'desligado'), 0)
      assert.deepEqual(await minhas('davi'), [])
    })

    it('não vê o "Quem vê", não dá nem tira o acesso e não recebe o aviso', async () => {
      assert.equal(await mensagem(quemVe('davi', 'desligado')), RECUSA_DE_QUEM_NAO_PRESIDE)
      assert.equal(await mensagem(darAcesso('davi', 'desligado', 'elias')), RECUSA_DE_QUEM_NAO_PRESIDE)
      assert.equal(await mensagem(retirar('davi', acessoDaDebora)), RECUSA_DE_QUEM_NAO_PRESIDE)
      // nada mudou: o acesso da Débora continua um só, sem ser tirado
      assert.equal(
        await contar('select count(*)::int as n from public.igreja_acessos_recibos where igreja_id = $1 and retirado_em is null', [igreja.desligado]),
        1,
      )
      assert.equal(await contar('select count(*)::int as n from public.igreja_acessos_recibos where igreja_id = $1', [igreja.desligado]), 1)
      assert.ok(!(await quemRecebeOAviso('desligado')).includes(pessoa.davi))
    })
  })

  describe('o ligar da entrada que já estava no Caixa', () => {
    it('B3: a entrada da cobrança, a da transferência e a do evento são recusadas; o modelo continua sem pagar', async () => {
      const cobranca = (
        await um<{ id: string }>(
          `insert into public.cobrancas (pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor)
           values ($1, 2025, 'mensal', '2025-05-01', '2025-05-10', 'nao_presidente', 300) returning id`,
          [pessoa.pedro],
        )
      ).id
      await chamar(tesouraria, "select public.registrar_pagamento($1, current_date, 300, 'PIX', null)", [cobranca])
      const daCobranca = (await um<{ id: string }>('select id from public.lancamentos where cobranca_id = $1', [cobranca])).id
      assert.equal(await mensagem(ligar('ligar', daCobranca)), ESCOLHA_UMA_ENTRADA, 'a da cobrança')

      await entradaAMao(300, contaCaixa)
      await chamar(tesouraria, "select public.transferir($1, $2, current_date, 300, 'Depósito fictício do caixa no banco')", [contaCaixa, contaBanco])
      const daTransferencia = (
        await um<{ id: string }>("select id from public.lancamentos where transferencia_id is not null and tipo = 'entrada' order by criado_em desc limit 1")
      ).id
      assert.equal(await mensagem(ligar('ligar', daTransferencia)), ESCOLHA_UMA_ENTRADA, 'a da transferência')

      const doEvento = await entradaAMao(300)
      const evento = (await um<{ id: string }>("insert into public.eventos (titulo, inicio) values ('Congresso fictício', now()) returning id")).id
      await db.query('update public.lancamentos set evento_id = $2 where id = $1', [doEvento, evento])
      assert.equal(await mensagem(ligar('ligar', doEvento)), ESCOLHA_UMA_ENTRADA, 'a do evento')

      assert.equal(await pago('ligar'), false)
      assert.equal(await reciboDoModelo('ligar'), undefined)
    })

    it('A2: a entrada de valor diferente do modelo (menor ou maior) é recusada, com o porquê; nada muda', async () => {
      const cinquenta = await entradaAMao(50)
      assert.equal(
        await mensagem(ligar('ligar', cinquenta)),
        'P0001: A entrada é de R$ 50,00, e o modelo exclusivo custa R$ 300,00: só se liga a entrada do valor do modelo, que é o valor do recibo da igreja.',
      )
      // a maior também (o I1 da reconferência): um centavo a mais já não é o valor do modelo
      const maior = await entradaAMao(300.01)
      assert.equal(
        await mensagem(ligar('ligar', maior)),
        'P0001: A entrada é de R$ 300,01, e o modelo exclusivo custa R$ 300,00: só se liga a entrada do valor do modelo, que é o valor do recibo da igreja.',
      )
      assert.equal(await pago('ligar'), false)
      assert.equal(await reciboDoModelo('ligar'), undefined)
      // a entrada do valor do modelo: liga, e o recibo sai por ele
      const trezentos = await entradaAMao(300)
      await ligar('ligar', trezentos)
      const r = await reciboDoModelo('ligar')
      assert.deepEqual([r?.valor, r?.lancamento_id, r?.igreja_cnpj], ['300.00', trezentos, CNPJ.ligar])
    })

    it('B3: a entrada já ligada a outro modelo é recusada', async () => {
      const r = await reciboDoModelo('ligar')
      assert.ok(r)
      assert.equal(await mensagem(ligar('semAta', r.lancamento_id)), 'P0001: Esta entrada já está ligada a outra origem.')
      assert.equal(await pago('semAta'), false)
    })
  })

  describe('A3: sem o CNPJ das duas partes, o recibo não sai', () => {
    const lancamentos = () => contar('select count(*)::int as n from public.lancamentos')
    const numeracao = () => contar('select coalesce(max(ultimo), 0)::int as n from interno.numeracao_recibos')

    it('a igreja sem o CNPJ: o "Receber" e o ligar recusam e dizem onde preencher; nada entra no caixa', async () => {
      const entrada = await entradaAMao(300)
      const [antes, numeroAntes] = [await lancamentos(), await numeracao()]
      const semCnpj =
        'P0001: O cadastro da igreja (Igreja Fictícia Sem CNPJ) está sem o CNPJ, e o recibo sai em nome dela, com o CNPJ. ' +
        'A secretaria do COMEP preenche o CNPJ na ficha da igreja, em Igrejas; depois, registre o pagamento.'
      assert.equal(await mensagem(receber('semCnpj')), semCnpj)
      assert.equal(await mensagem(ligar('semCnpj', entrada)), semCnpj)
      assert.deepEqual([await lancamentos(), await numeracao(), await pago('semCnpj')], [antes, numeroAntes, false])
      // com o CNPJ no cadastro, sai
      await db.query("update public.igrejas set cnpj = '15975348000171' where id = $1", [igreja.semCnpj])
      await ligar('semCnpj', entrada)
      assert.equal((await reciboDoModelo('semCnpj'))?.igreja_cnpj, '15975348000171')
    })

    it('o COMEP sem o CNPJ: o "Receber" e o ligar recusam e dizem onde preencher', async () => {
      await db.query('update public.dados_comep set cnpj = null')
      const entrada = await entradaAMao(300)
      const [antes, numeroAntes] = [await lancamentos(), await numeracao()]
      const semCnpj =
        'P0001: O CNPJ do COMEP não está preenchido, e o recibo da igreja leva o CNPJ das duas partes. ' +
        'Preencha em Configurações › Dados do COMEP; depois, registre o pagamento.'
      assert.equal(await mensagem(receber('semAta')), semCnpj)
      assert.equal(await mensagem(ligar('semAta', entrada)), semCnpj)
      assert.deepEqual([await lancamentos(), await numeracao(), await pago('semAta')], [antes, numeroAntes, false])
      await db.query('update public.dados_comep set cnpj = $1', [CNPJ_DO_COMEP])
      await receber('semAta')
      assert.equal((await reciboDoModelo('semAta'))?.igreja_cnpj, CNPJ.semAta)
    })

    it('a tabela não aceita o recibo da igreja sem o CNPJ, nem pela porta do sistema', async () => {
      const r = await reciboDoModelo('vidaNova')
      assert.ok(r)
      await assert.rejects(
        db.exec(`begin; select set_config('comep.recibo_pelo_sistema', 'sim', true);
          insert into public.recibos (ano, numero, codigo, lancamento_id, origem, igreja_id, igreja_cnpj, modelo_id, nome, valor, forma,
                                       pago_em, confirmado_em)
          select ano, 9997, 'YYY-YYY', (select id from public.lancamentos where cobranca_id is null and id not in (select lancamento_id from public.recibos) limit 1),
                 origem, igreja_id, null, modelo_id, nome, valor, forma, pago_em, confirmado_em
            from public.recibos where id = '${r.id}'; commit;`),
        erroComCodigo(REGRA_DA_TABELA),
      )
      await db.exec('rollback').catch(() => undefined)
    })
  })

  describe('B2: o recibo cancelado', () => {
    it('não se regrava, nem pela porta do sistema (aberta à mão, só aqui no teste)', async () => {
      await chamar(tesouraria, "select public.desfazer_pagamento_exclusivo($1, 'Registrado por engano')", [modelo.vidaNova])
      const r = await reciboDoModelo('vidaNova')
      assert.equal(r?.situacao, 'cancelado')
      await assert.rejects(
        db.exec(`begin; select set_config('comep.recibo_pelo_sistema', 'sim', true);
          update public.recibos set situacao = 'cancelado', motivo_cancelamento = 'Outro motivo', cancelado_em = now()
           where id = '${r?.id}'; commit;`),
        erroComCodigo(BLOQUEADO_PELO_BANCO),
      )
      await db.exec('rollback').catch(() => undefined)
      assert.equal((await um<{ m: string }>('select motivo_cancelamento as m from public.recibos where id = $1', [r?.id])).m, 'Registrado por engano')
    })
  })

  describe('R4 da reconferência: a permissão da função nova', () => {
    it('interno.presido_a_igreja: só o banco chama (nem quem está logado, nem o visitante)', async () => {
      const pode = await um<{ logado: boolean; visitante: boolean }>(
        `select has_function_privilege('authenticated', 'interno.presido_a_igreja(uuid)', 'execute') as logado,
                has_function_privilege('anon', 'interno.presido_a_igreja(uuid)', 'execute') as visitante`,
      )
      assert.deepEqual(pode, { logado: false, visitante: false })
    })
  })
})
