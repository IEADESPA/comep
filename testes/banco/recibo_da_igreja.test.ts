// O recibo para a igreja (issue #141; rodada 43, telas 10.14 e 10.15, aprovadas pelo presidente em 09/12/2026).
// Rodar: npm test
//   * O pagamento que a igreja faz ao COMEP e a tesouraria confirma (hoje, o modelo exclusivo da credencial) ganha um
//     recibo EM NOME DA IGREJA (o nome e o CNPJ), na mesma numeração do ano do recibo do ministro (0001/2027): ao
//     "Receber o pagamento" em Financeiro › Caixa › Modelos exclusivos, ou ao ligar uma entrada que já estava no Caixa.
//   * "Desfazer o pagamento" (o estorno) cancela o recibo, com o motivo; o estorno direto no Caixa também.
//   * R1: quem preside a igreja dá o acesso "Recibos" a um ministro da igreja (no máximo 2, até o fim do mandato).
//   * R2: o aviso no sino vai para quem preside e para quem tem o acesso.
//   * R3: a mensalidade paga pela igreja continua com o recibo em nome do ministro (nada muda: recibos.test.ts).
//   * R4: a página do QR do recibo de igreja mostra o nome da igreja, sem o CNPJ; a do ministro continua sem nome.
// Dados fictícios.

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { como, criarBanco, criarUsuario, darPerfil, erroComCodigo, hojeEmBelem } from './ambiente.ts'

const SEM_PERMISSAO = '42501'
const BLOQUEADO_PELO_BANCO = 'P0001'
const REGRA_DA_TABELA = '23514'
const NAO_EXISTE = '00000000-0000-4000-8000-000000000000'
const CNPJ_A = '11222333000181'
const CNPJ_B = '98765432000198'
const CNPJ_DO_COMEP = '12345678000195'
const FIM_DO_MANDATO = '2028-12-31'

type ReciboDaIgreja = {
  id: string
  ano: number
  numero: number
  codigo: string
  origem: string
  igreja_id: string | null
  igreja_cnpj: string | null
  modelo_id: string | null
  lancamento_id: string
  cobranca_id: string | null
  pessoa_id: string | null
  nome: string
  numero_registro: number | null
  valor: string
  tipo: string | null
  competencia: string | null
  exercicio: number | null
  forma: string
  pago_em: string
  recebido_por_nome: string | null
  recebido_por_papel: string | null
  situacao: string
  motivo_cancelamento: string | null
}

type QuemVe = {
  maximo: number
  ate_maximo: string
  acessos: { id: string; pessoa_id: string; nome: string; numero_registro: number; ate: string; vale: boolean }[]
  candidatos: { pessoa_id: string; nome: string; numero_registro: number }[]
}

describe('O recibo para a igreja (#141, rodada 43)', () => {
  let db: PGlite
  let tesouraria: string
  let presidencia: string
  let secretaria: string
  let conselho: string
  let pastorA: string
  let lucia: string
  let marcos: string
  let pedro: string
  let secretarioA: string
  let pastorB: string
  let ministroB: string
  const pessoa: Record<string, string> = {}
  let igrejaA: string
  let igrejaB: string
  let modeloA: string
  let modeloB: string
  const ANO = Number(hojeEmBelem().slice(0, 4))

  const chamar = (quem: string | null, sql: string, params: unknown[] = []) => como(db, quem, () => db.query(sql, params))
  const linhas = async <T>(quem: string | null, sql: string, params: unknown[] = []) => (await chamar(quem, sql, params)).rows as T[]
  const um = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]
  const valor = async <T>(quem: string | null, sql: string, params: unknown[] = []) => ((await chamar(quem, sql, params)).rows[0] as { v: T }).v
  const mensagem = (p: Promise<unknown>) =>
    p.then(
      () => assert.fail('devia recusar'),
      (e: { code?: string; message?: string }) => `${e.code}: ${e.message}`,
    )

  const reciboDoModelo = (modelo: string) =>
    um<ReciboDaIgreja>(
      `select id, ano, numero, codigo, origem, igreja_id, igreja_cnpj, modelo_id, lancamento_id, cobranca_id, pessoa_id, nome,
              numero_registro, valor::text as valor, tipo, competencia, exercicio, forma, to_char(pago_em, 'YYYY-MM-DD') as pago_em,
              recebido_por_nome, recebido_por_papel, situacao, motivo_cancelamento
         from public.recibos where modelo_id = $1 order by numero desc limit 1`,
      [modelo],
    )
  const quemVe = (quem: string | null, igreja: string) => valor<QuemVe>(quem, 'select public.quem_ve_os_recibos($1) as v', [igreja])
  const darAcesso = (quem: string | null, igreja: string, de: string, ate: string | null = null) =>
    valor<string>(quem, 'select public.dar_acesso_recibos($1, $2, $3) as v', [igreja, de, ate])
  const retirar = (quem: string | null, id: string) => chamar(quem, 'select public.retirar_acesso_recibos($1)', [id])
  const minhas = (quem: string) =>
    linhas<{ igreja_id: string; nome: string; papel: string; ate: string | null; dado_por_nome: string | null }>(
      quem,
      "select igreja_id, nome, papel, to_char(ate, 'YYYY-MM-DD') as ate, dado_por_nome from public.minhas_igrejas_dos_recibos()",
    )
  const avisosDe = (quem: string, chave: string) =>
    db
      .query<{ titulo: string; texto: string; link: string | null }>(
        'select titulo, texto, link from public.notificacoes where pessoa_id = $1 and chave like $2 order by criado_em, titulo',
        [pessoa[quem], chave],
      )
      .then((r) => r.rows)

  async function usuarioAssociado(email: string, nome: string, igreja: string, presidente: boolean) {
    const u = await criarUsuario(db, email, nome)
    pessoa[u] = (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [u])).id
    await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [pessoa[u]])
    await db.query("insert into public.vinculos_igreja (pessoa_id, igreja_id, pastor_presidente, inicio) values ($1, $2, $3, '2020-01-01')", [
      pessoa[u],
      igreja,
      presidente,
    ])
    return u
  }

  /** A ata da diretoria conferida pelo COMEP, valendo até o fim do mandato (o teto do acesso). */
  async function ataConferida(igreja: string, cargos: { cargo: string; pessoa: string }[]) {
    const ata = (
      await um<{ id: string }>(
        `insert into public.igreja_documentos (igreja_id, tipo, arquivo_caminho, situacao, valido_de, valido_ate)
         values ($1::uuid, 'ata_diretoria', $1::text || '/ata.pdf', 'conferido', '2025-01-01', $2) returning id`,
        [igreja, FIM_DO_MANDATO],
      )
    ).id
    const ids: Record<string, string> = {}
    for (const c of cargos) {
      ids[c.cargo] = (
        await um<{ id: string }>(
          `insert into public.igreja_diretoria (igreja_id, documento_id, cargo, nome, pessoa_id, inicio, fim)
           values ($1, $2, $3, (select nome from public.pessoas where id = $4), $4, '2025-01-01', $5) returning id`,
          [igreja, ata, c.cargo, c.pessoa, FIM_DO_MANDATO],
        )
      ).id
    }
    return ids
  }

  before(async () => {
    db = await criarBanco()
    igrejaA = (await um<{ id: string }>("insert into public.igrejas (nome, cnpj) values ('Igreja Evangélica Fictícia Vida Nova', $1) returning id", [CNPJ_A])).id
    igrejaB = (await um<{ id: string }>("insert into public.igrejas (nome, cnpj) values ('Ministério Fictício Monte Sião', $1) returning id", [CNPJ_B])).id
    // o recibo da igreja leva o CNPJ das duas partes (decisão do presidente, 10/12/2026; recibo_da_igreja_portao.test.ts)
    await db.query('update public.dados_comep set cnpj = $1', [CNPJ_DO_COMEP])
    pastorA = await usuarioAssociado('pa@recibo-igreja.local', 'Pr. André Fictício', igrejaA, true)
    lucia = await usuarioAssociado('lucia@recibo-igreja.local', 'Ev. Lúcia Fictícia', igrejaA, false)
    marcos = await usuarioAssociado('marcos@recibo-igreja.local', 'Pb. Marcos Fictício', igrejaA, false)
    pedro = await usuarioAssociado('pedro@recibo-igreja.local', 'Pb. Pedro Fictício', igrejaA, false)
    secretarioA = await usuarioAssociado('sec@recibo-igreja.local', 'Pb. Silas Fictício', igrejaA, false)
    pastorB = await usuarioAssociado('pb@recibo-igreja.local', 'Pr. Bruno Fictício', igrejaB, true)
    ministroB = await usuarioAssociado('mb@recibo-igreja.local', 'Pb. Moisés Fictício', igrejaB, false)
    tesouraria = await criarUsuario(db, 'tes@recibo-igreja.local', 'Tesoureiro Fictício do COMEP')
    presidencia = await criarUsuario(db, 'pres@recibo-igreja.local', 'Presidência Fictícia do COMEP')
    secretaria = await criarUsuario(db, 'secr@recibo-igreja.local', 'Secretaria Fictícia do COMEP')
    await darPerfil(db, tesouraria, 'tesouraria')
    await darPerfil(db, presidencia, 'presidencia')
    await darPerfil(db, secretaria, 'secretaria')
    conselho = await criarUsuario(db, 'conselho@recibo-igreja.local', 'Conselheiro Fictício do COMEP')
    await darPerfil(db, conselho, 'conselho_fiscal')
    for (const u of [tesouraria, presidencia, secretaria]) pessoa[u] = (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [u])).id
    await db.query("update public.contas_financeiras set saldo_inicial_em = '2025-01-01', saldo_inicial = 0")
    const diretoria = await ataConferida(igrejaA, [
      { cargo: 'Presidente', pessoa: pessoa[pastorA] },
      { cargo: '1º secretário', pessoa: pessoa[secretarioA] },
    ])
    await ataConferida(igrejaB, [{ cargo: 'Presidente', pessoa: pessoa[pastorB] }])
    // o secretário da igreja A, com o acesso aos ministros (rodada 36): não vê os recibos (R1: o acesso é outro)
    await chamar(pastorA, 'select public.dar_acesso_editor($1, $2, true)', [igrejaA, diretoria['1º secretário']])
    const salvarModelo = async (igreja: string, nome: string) =>
      valor<string>(secretaria, 'select public.salvar_modelo(null, $1::jsonb) as v', [
        JSON.stringify({ nome, tipo: 'exclusivo', igreja_id: igreja, valor: 300, pedido_por: null }),
      ])
    modeloA = await salvarModelo(igrejaA, 'Modelo da Igreja Fictícia Vida Nova')
    modeloB = await salvarModelo(igrejaB, 'Modelo do Ministério Fictício Monte Sião')
  })

  describe('R1: quem preside dá o acesso "Recibos" a um ministro da igreja', () => {
    it('quem preside vê quem pode receber: os ministros da igreja, menos ele; o teto é o fim do mandato', async () => {
      const q = await quemVe(pastorA, igrejaA)
      assert.equal(q.maximo, 2)
      assert.equal(q.ate_maximo, FIM_DO_MANDATO)
      assert.deepEqual(q.acessos, [])
      assert.deepEqual(
        q.candidatos.map((c) => c.nome),
        ['Ev. Lúcia Fictícia', 'Pb. Marcos Fictício', 'Pb. Pedro Fictício', 'Pb. Silas Fictício'],
      )
      assert.ok(q.candidatos.every((c) => c.numero_registro > 0))
    })

    it('ninguém mais vê nem dá o acesso: a mesma recusa para a igreja de outro e para a que não existe', async () => {
      const recusa = await mensagem(quemVe(pastorB, igrejaA))
      assert.match(recusa, /^42501: Só quem preside a igreja vê e dá o acesso aos recibos dela\.$/)
      assert.equal(await mensagem(quemVe(pastorB, NAO_EXISTE)), recusa)
      for (const quem of [lucia, secretarioA, tesouraria, presidencia, secretaria]) assert.equal(await mensagem(quemVe(quem, igrejaA)), recusa)
      await assert.rejects(chamar(null, 'select public.quem_ve_os_recibos($1)', [igrejaA]), erroComCodigo(SEM_PERMISSAO))
      assert.equal(await mensagem(darAcesso(pastorB, igrejaA, pessoa[ministroB])), recusa)
      assert.equal(await mensagem(darAcesso(lucia, igrejaA, pessoa[marcos])), recusa)
      assert.equal(await mensagem(darAcesso(tesouraria, igrejaA, pessoa[marcos])), recusa)
    })

    it('dá o acesso até o fim do mandato (sem data, vai até ele); quem recebe ganha o aviso; fica na auditoria', async () => {
      const id = await darAcesso(pastorA, igrejaA, pessoa[lucia])
      const q = await quemVe(pastorA, igrejaA)
      assert.deepEqual(
        q.acessos.map((a) => [a.id, a.nome, a.ate, a.vale]),
        [[id, 'Ev. Lúcia Fictícia', FIM_DO_MANDATO, true]],
      )
      assert.ok(!q.candidatos.some((c) => c.pessoa_id === pessoa[lucia]), 'quem já tem o acesso sai dos candidatos')
      assert.deepEqual(await avisosDe(lucia, 'acesso-recibos%'), [
        {
          titulo: 'Você recebeu o acesso aos recibos da igreja',
          texto: 'Pr. André Fictício (preside a Igreja Evangélica Fictícia Vida Nova) deu a você o acesso aos recibos da igreja, até 31/12/2028.',
          link: '/minha-igreja/recibos',
        },
      ])
      const autor = await um<{ n: number }>(
        "select count(*)::int as n from public.auditoria where tabela = 'igreja_acessos_recibos' and operacao = 'INSERT' and usuario_id = $1",
        [pastorA],
      )
      assert.equal(autor.n, 1)
    })

    it('recusa: ele mesmo, ministro de outra igreja (igual a quem não existe), quem já tem, data passada ou depois do mandato', async () => {
      assert.match(await mensagem(darAcesso(pastorA, igrejaA, pessoa[pastorA])), /^P0001: Quem preside já vê os recibos/)
      const deFora = await mensagem(darAcesso(pastorA, igrejaA, pessoa[ministroB]))
      assert.equal(deFora, 'P0001: Escolha um ministro desta igreja, associado ao COMEP.')
      assert.equal(await mensagem(darAcesso(pastorA, igrejaA, NAO_EXISTE)), deFora)
      assert.equal(await mensagem(darAcesso(pastorA, igrejaA, pessoa[tesouraria])), deFora, 'quem não é ministro associado')
      assert.equal(await mensagem(darAcesso(pastorA, igrejaA, pessoa[lucia])), 'P0001: Esta pessoa já tem o acesso.')
      assert.match(await mensagem(darAcesso(pastorA, igrejaA, pessoa[marcos], '2029-01-01')), /^P0001: O acesso vai no máximo até o fim do mandato \(31\/12\/2028\)\.$/)
      assert.match(await mensagem(darAcesso(pastorA, igrejaA, pessoa[marcos], '2020-01-01')), /^P0001: A data do fim do acesso já passou\.$/)
    })

    it('no máximo 2 pessoas além de quem preside; a data escolhida antes do fim do mandato vale', async () => {
      const ate = `${ANO + 1}-06-30`
      const id = await darAcesso(pastorA, igrejaA, pessoa[marcos], ate)
      assert.equal((await um<{ ate: string }>("select to_char(ate, 'YYYY-MM-DD') as ate from public.igreja_acessos_recibos where id = $1", [id])).ate, ate)
      assert.match(await mensagem(darAcesso(pastorA, igrejaA, pessoa[pedro])), /^P0001: A igreja dá o acesso aos recibos a no máximo 2 pessoas\./)
    })

    it('tirar: só quem preside; quem perde recebe o aviso; tirado, libera a vaga', async () => {
      const marcosAcesso = (await quemVe(pastorA, igrejaA)).acessos.find((a) => a.pessoa_id === pessoa[marcos])!.id
      const recusa = await mensagem(retirar(pastorB, marcosAcesso))
      assert.match(recusa, /^42501: /)
      assert.equal(await mensagem(retirar(marcos, marcosAcesso)), recusa)
      assert.equal(await mensagem(retirar(pastorB, NAO_EXISTE)), recusa)
      await retirar(pastorA, marcosAcesso)
      assert.match(await mensagem(retirar(pastorA, marcosAcesso)), /^P0001: Este acesso já foi tirado\.$/)
      assert.deepEqual(
        (await avisosDe(marcos, 'acesso-recibos-fim%')).map((a) => a.titulo),
        ['O seu acesso aos recibos da igreja terminou'],
      )
      assert.deepEqual(
        (await quemVe(pastorA, igrejaA)).acessos.map((a) => a.nome),
        ['Ev. Lúcia Fictícia'],
      )
      // nada se apaga: o tirado fica guardado
      assert.equal((await um<{ n: number }>('select count(*)::int as n from public.igreja_acessos_recibos')).n, 2)
    })

    it('as minhas igrejas dos recibos: quem preside ("preside") e quem tem o acesso ("recibos", com a data e quem deu)', async () => {
      assert.deepEqual(await minhas(pastorA), [
        { igreja_id: igrejaA, nome: 'Igreja Evangélica Fictícia Vida Nova', papel: 'preside', ate: null, dado_por_nome: null },
      ])
      assert.deepEqual(await minhas(lucia), [
        { igreja_id: igrejaA, nome: 'Igreja Evangélica Fictícia Vida Nova', papel: 'recibos', ate: FIM_DO_MANDATO, dado_por_nome: 'Pr. André Fictício' },
      ])
      assert.deepEqual(await minhas(marcos), [], 'o acesso tirado')
      assert.deepEqual(await minhas(secretarioA), [], 'o secretário da igreja não vê os recibos')
      assert.deepEqual(await minhas(tesouraria), [])
      // o alto da tela da tesouraria da igreja: a denominação e a situação da igreja (o selo "Regular")
      const alto = await linhas<{ denominacao: string | null; situacao: string; certa: string }>(
        lucia,
        "select denominacao, situacao, interno.situacao_igreja(igreja_id)->>'situacao' as certa from public.minhas_igrejas_dos_recibos()",
      )
      assert.equal(alto.length, 1)
      assert.equal(alto[0].denominacao, null, 'a igreja do teste não tem denominação')
      assert.equal(alto[0].situacao, alto[0].certa)
    })

    it('a tabela do acesso não abre para a API; as funções, só para quem está logado', async () => {
      await assert.rejects(chamar(lucia, 'select * from public.igreja_acessos_recibos'), erroComCodigo(SEM_PERMISSAO))
      await assert.rejects(chamar(pastorA, "update public.igreja_acessos_recibos set ate = '2030-01-01'"), erroComCodigo(SEM_PERMISSAO))
      const r = await um<Record<string, boolean>>(
        `select has_function_privilege('anon', 'public.dar_acesso_recibos(uuid, uuid, date)', 'execute') as dar_anon,
                has_function_privilege('anon', 'public.retirar_acesso_recibos(uuid)', 'execute') as retirar_anon,
                has_function_privilege('anon', 'public.quem_ve_os_recibos(uuid)', 'execute') as quem_anon,
                has_function_privilege('anon', 'public.minhas_igrejas_dos_recibos()', 'execute') as minhas_anon,
                has_function_privilege('authenticated', 'public.dar_acesso_recibos(uuid, uuid, date)', 'execute') as dar_logado,
                has_function_privilege('authenticated', 'interno.recibo_da_igreja(uuid, uuid, text)', 'execute') as emitir_logado`,
      )
      assert.deepEqual(r, { dar_anon: false, retirar_anon: false, quem_anon: false, minhas_anon: false, dar_logado: true, emitir_logado: false })
    })
  })

  describe('o pagamento da igreja ganha o recibo em nome dela', () => {
    it('receber o pagamento do modelo exclusivo: o recibo da igreja, com o nome e o CNPJ, no número seguinte do ano', async () => {
      // o recibo de um ministro primeiro: a igreja pega o número seguinte, na mesma ordem do ano
      const cobranca = (
        await um<{ id: string }>(
          `insert into public.cobrancas (pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor)
           values ($1, 2025, 'mensal', '2025-05-01', '2025-05-10', 'nao_presidente', 20) returning id`,
          [pessoa[marcos]],
        )
      ).id
      await chamar(tesouraria, "select public.registrar_pagamento($1, current_date, 20, 'Dinheiro', null)", [cobranca])
      const doMinistro = await um<{ numero: number; origem: string; igreja_id: string | null }>(
        'select numero, origem, igreja_id from public.recibos where cobranca_id = $1',
        [cobranca],
      )
      assert.deepEqual(doMinistro, { numero: 1, origem: 'contribuicao', igreja_id: null })

      const lancamento = await valor<string>(tesouraria, "select public.receber_pagamento_exclusivo($1, current_date, 'PIX') as v", [modeloA])
      const r = await reciboDoModelo(modeloA)
      assert.equal(r.ano, ANO)
      assert.equal(r.numero, 2)
      assert.match(r.codigo, /^[2-9A-HJ-NP-Z]{3}-[2-9A-HJ-NP-Z]{3}$/)
      assert.deepEqual(
        [r.origem, r.igreja_id, r.igreja_cnpj, r.modelo_id, r.lancamento_id, r.nome],
        ['modelo_exclusivo', igrejaA, CNPJ_A, modeloA, lancamento, 'Igreja Evangélica Fictícia Vida Nova'],
      )
      assert.deepEqual([r.pessoa_id, r.cobranca_id, r.numero_registro, r.tipo, r.competencia, r.exercicio], [null, null, null, null, null, null])
      assert.deepEqual([r.valor, r.forma, r.pago_em, r.situacao], ['300.00', 'PIX', hojeEmBelem(), 'valido'])
      assert.deepEqual([r.recebido_por_nome, r.recebido_por_papel], ['Tesoureiro Fictício do COMEP', 'Tesouraria do COMEP'])
    })

    it('R2: o aviso vai para quem preside e para quem tem o acesso; o secretário, o ministro da igreja e o tirado, não', async () => {
      const r = await reciboDoModelo(modeloA)
      const esperado = [
        {
          titulo: `Recibo nº 0002/${ANO} da igreja`,
          texto: `Saiu o recibo nº 0002/${ANO} da igreja: modelo exclusivo da credencial, R$ 300,00.`,
          link: `/minha-igreja/recibos/${r.id}`,
        },
      ]
      assert.deepEqual(await avisosDe(pastorA, `recibo:${r.id}`), esperado)
      assert.deepEqual(await avisosDe(lucia, `recibo:${r.id}`), esperado)
      for (const quem of [secretarioA, marcos, pedro, pastorB, tesouraria]) assert.deepEqual(await avisosDe(quem, `recibo:${r.id}`), [], quem)
    })

    it('ligar a entrada que já estava no Caixa também dá o recibo; a forma vem da conta (banco: "Depósito ou PIX")', async () => {
      const conta = (await um<{ id: string }>('select conta_banco_id as id from public.config_financeiro')).id
      const categoria = (await um<{ id: string }>("select id from public.categorias_financeiras where nome = 'Ofertas'")).id
      const entrada = await valor<string>(tesouraria, "select public.lancar($1, 'entrada', $2, current_date, 300, 'Depósito do Monte Sião', null) as v", [
        conta,
        categoria,
      ])
      await chamar(presidencia, 'select public.registrar_pagamento_exclusivo($1, current_date, $2)', [modeloB, entrada])
      const r = await reciboDoModelo(modeloB)
      assert.deepEqual([r.numero, r.origem, r.igreja_id, r.igreja_cnpj, r.nome, r.forma], [3, 'modelo_exclusivo', igrejaB, CNPJ_B, 'Ministério Fictício Monte Sião', 'Depósito ou PIX'])
      assert.deepEqual([r.recebido_por_nome, r.recebido_por_papel], ['Presidência Fictícia do COMEP', 'Presidência do COMEP'])
      assert.equal((await avisosDe(pastorB, `recibo:${r.id}`)).length, 1)
      // ligar de novo o modelo já pago é recusado (como "Receber o pagamento"): nunca dois recibos do mesmo pagamento
      assert.match(await mensagem(chamar(presidencia, 'select public.registrar_pagamento_exclusivo($1, current_date, $2)', [modeloB, entrada])), /^P0001: Este modelo já está pago/)
    })

    it('a entrada à mão no Caixa, sem ligar ao modelo, não dá recibo', async () => {
      const antes = (await um<{ n: number }>('select count(*)::int as n from public.recibos')).n
      const conta = (await um<{ id: string }>('select conta_banco_id as id from public.config_financeiro')).id
      const categoria = (await um<{ id: string }>("select id from public.categorias_financeiras where nome = 'Ofertas'")).id
      await chamar(tesouraria, "select public.lancar($1, 'entrada', $2, current_date, 80, 'Oferta do culto', null)", [conta, categoria])
      assert.equal((await um<{ n: number }>('select count(*)::int as n from public.recibos')).n, antes)
    })
  })

  describe('o cancelamento pelo estorno', () => {
    it('"Desfazer o pagamento" cancela o recibo, com o motivo de quem desfez (sem o texto do caixa); avisa a igreja', async () => {
      const primeiro = await reciboDoModelo(modeloA)
      await chamar(tesouraria, "select public.desfazer_pagamento_exclusivo($1, 'Registrado como dinheiro por engano')", [modeloA])
      const c = await um<{ situacao: string; motivo: string; cancelado_por: string }>(
        'select situacao, motivo_cancelamento as motivo, cancelado_por from public.recibos where id = $1',
        [primeiro.id],
      )
      assert.deepEqual(c, { situacao: 'cancelado', motivo: 'Registrado como dinheiro por engano', cancelado_por: pessoa[tesouraria] })
      const esperado = [
        {
          titulo: `Recibo nº 0002/${ANO} cancelado`,
          texto: `O recibo nº 0002/${ANO} foi cancelado pela tesouraria do COMEP: Registrado como dinheiro por engano.`,
          link: `/minha-igreja/recibos/${primeiro.id}`,
        },
      ]
      assert.deepEqual(await avisosDe(pastorA, `recibo-cancelado:${primeiro.id}`), esperado)
      assert.deepEqual(await avisosDe(lucia, `recibo-cancelado:${primeiro.id}`), esperado)
      assert.deepEqual(await avisosDe(secretarioA, `recibo-cancelado:${primeiro.id}`), [])
      // recebido de novo: o certo ganha o número seguinte; o cancelado não volta
      await chamar(tesouraria, "select public.receber_pagamento_exclusivo($1, current_date, 'PIX')", [modeloA])
      const certo = await reciboDoModelo(modeloA)
      assert.notEqual(certo.id, primeiro.id)
      assert.equal(certo.numero, 4)
      assert.equal(certo.situacao, 'valido')
    })

    it('o estorno direto no Caixa (cancelar o lançamento) também cancela o recibo da igreja', async () => {
      const r = await reciboDoModelo(modeloB)
      await chamar(tesouraria, "select public.cancelar_lancamento($1, 'Depósito devolvido pelo banco')", [r.lancamento_id])
      const c = await um<{ situacao: string; motivo: string }>('select situacao, motivo_cancelamento as motivo from public.recibos where id = $1', [r.id])
      assert.deepEqual(c, { situacao: 'cancelado', motivo: 'Depósito devolvido pelo banco' })
      assert.equal((await avisosDe(pastorB, `recibo-cancelado:${r.id}`)).length, 1)
    })

    it('a mesma ordem do ano, sem buraco: o contador é um só para os ministros e as igrejas', async () => {
      const { total, maior } = await um<{ total: number; maior: number }>(
        'select count(*)::int as total, max(numero) as maior from public.recibos where ano = $1',
        [ANO],
      )
      assert.equal(total, maior)
      assert.equal((await um<{ n: number }>('select ultimo as n from interno.numeracao_recibos where ano = $1', [ANO])).n, maior)
    })
  })

  describe('quem lê os recibos da igreja', () => {
    const ids = async (quem: string | null) => (await linhas<{ id: string }>(quem, 'select id from public.recibos')).map((x) => x.id).sort()
    const daIgreja = async (igreja: string) =>
      (await db.query<{ id: string }>('select id from public.recibos where igreja_id = $1', [igreja])).rows.map((x) => x.id).sort()

    it('quem preside e quem tem o acesso leem os da igreja (os dois: o que vale e o cancelado); nada dos ministros', async () => {
      const deA = await daIgreja(igrejaA)
      assert.equal(deA.length, 2)
      assert.deepEqual(await ids(pastorA), deA)
      assert.deepEqual(await ids(lucia), deA)
      assert.deepEqual(await ids(pastorB), await daIgreja(igrejaB))
    })

    it('o secretário, o ministro sem o acesso (ou com o acesso tirado), a secretaria e o visitante, nenhum da igreja', async () => {
      assert.deepEqual(await ids(secretarioA), [])
      assert.deepEqual(await ids(pedro), [])
      const deMarcos = await linhas<{ pessoa_id: string | null }>(marcos, 'select pessoa_id from public.recibos')
      assert.ok(deMarcos.length > 0 && deMarcos.every((x) => x.pessoa_id === pessoa[marcos]), 'só o recibo dele mesmo')
      assert.deepEqual(await ids(secretaria), [])
      await assert.rejects(chamar(null, 'select id from public.recibos'), erroComCodigo(SEM_PERMISSAO))
    })

    it('a tesouraria, a presidência e o Conselho Fiscal do COMEP leem todos', async () => {
      const todos = (await db.query<{ id: string }>('select id from public.recibos')).rows.map((x) => x.id).sort()
      assert.deepEqual(await ids(tesouraria), todos)
      assert.deepEqual(await ids(presidencia), todos)
      assert.deepEqual(await ids(conselho), todos)
    })

    it('o acesso que venceu deixa de ler', async () => {
      await db.query("update public.igreja_acessos_recibos set ate = current_date - 1 where pessoa_id = $1 and retirado_em is null", [pessoa[lucia]])
      assert.deepEqual(await ids(lucia), [])
      assert.deepEqual(await minhas(lucia), [])
      await db.query("update public.igreja_acessos_recibos set ate = $2 where pessoa_id = $1 and retirado_em is null", [pessoa[lucia], FIM_DO_MANDATO])
      assert.equal((await ids(lucia)).length, 2)
    })

    it('quem deixa de presidir a igreja deixa de ler', async () => {
      const vinculo = (await um<{ id: string }>('select id from public.vinculos_igreja where pessoa_id = $1 and fim is null', [pessoa[pastorA]])).id
      await db.query('update public.vinculos_igreja set fim = current_date - 1 where id = $1', [vinculo])
      assert.deepEqual(await ids(pastorA), [])
      await db.query('update public.vinculos_igreja set fim = null where id = $1', [vinculo])
      assert.equal((await ids(pastorA)).length, 2)
    })
  })

  describe('o recibo continua protegido', () => {
    it('ninguém muda o titular nem a origem (nem o dono do banco); o titular tem de ser um só', async () => {
      const r = (await reciboDoModelo(modeloA)).id
      for (const sql of [
        'update public.recibos set igreja_id = $2 where id = $1',
        "update public.recibos set igreja_cnpj = '00000000000000' where id = $1 and $2::uuid is not null",
        'update public.recibos set modelo_id = $2 where id = $1',
        "update public.recibos set origem = 'contribuicao' where id = $1 and $2::uuid is not null",
      ]) {
        await assert.rejects(db.query(sql, [r, sql.includes('modelo_id') ? modeloB : igrejaB]), erroComCodigo(BLOQUEADO_PELO_BANCO), sql)
      }
      // nem pela porta do sistema (aberta à mão, só aqui no teste) o cancelamento leva junto a troca do titular
      for (const troca of [`igreja_id = '${igrejaB}'`, "igreja_cnpj = '00000000000000'", `modelo_id = '${modeloB}'`, "nome = 'Outra igreja'"]) {
        await assert.rejects(
          db.exec(`begin; select set_config('comep.recibo_pelo_sistema', 'sim', true);
            update public.recibos set situacao = 'cancelado', cancelado_em = now(), motivo_cancelamento = 'teste', ${troca}
             where id = '${r}'; commit;`),
          erroComCodigo(BLOQUEADO_PELO_BANCO),
          troca,
        )
        await db.exec('rollback').catch(() => undefined)
      }
      // pela porta do sistema (aberta à mão, só aqui no teste): o recibo com o ministro E a igreja é recusado pela tabela
      await assert.rejects(
        db.exec(`begin; select set_config('comep.recibo_pelo_sistema', 'sim', true);
          insert into public.recibos (ano, numero, codigo, lancamento_id, origem, igreja_id, modelo_id, pessoa_id, nome, valor, forma,
                                       pago_em, confirmado_em)
          select ano, 9998, 'XXX-XXX', (select id from public.lancamentos where cobranca_id is null and id not in (select lancamento_id from public.recibos) limit 1),
                 origem, igreja_id, modelo_id, '${pessoa[marcos]}', nome, valor, forma, pago_em, confirmado_em
            from public.recibos where id = '${r}'; commit;`),
        erroComCodigo(REGRA_DA_TABELA),
      )
      await db.exec('rollback').catch(() => undefined)
    })
  })

  describe('R4: a página pública do QR', () => {
    const conferir = (codigo: string) => linhas<Record<string, unknown>>(null, 'select * from public.conferir_recibo($1)', [codigo])

    it('o recibo da igreja mostra o nome da igreja ("Em nome de"), nunca o CNPJ', async () => {
      const r = await reciboDoModelo(modeloA)
      const [achado] = await conferir(r.codigo)
      assert.deepEqual(Object.keys(achado).sort(), ['ano', 'data', 'em_nome_de', 'numero', 'situacao', 'valor'])
      assert.equal(achado.em_nome_de, 'Igreja Evangélica Fictícia Vida Nova')
      assert.ok(!JSON.stringify(achado).includes(CNPJ_A))
      assert.ok(!JSON.stringify(achado).includes('11.222.333'))
    })

    it('o cancelado mostra cancelado, com o nome; o do ministro continua sem nome', async () => {
      const cancelado = (await um<{ codigo: string }>("select codigo from public.recibos where modelo_id = $1 and situacao = 'cancelado'", [modeloA])).codigo
      const [c] = await conferir(cancelado)
      assert.deepEqual([c.situacao, c.em_nome_de], ['cancelado', 'Igreja Evangélica Fictícia Vida Nova'])
      const doMinistro = (await um<{ codigo: string }>("select codigo from public.recibos where origem = 'contribuicao' limit 1")).codigo
      const [m] = await conferir(doMinistro)
      assert.equal(m.em_nome_de, null)
    })
  })
})
