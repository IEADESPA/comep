// O recibo da igreja (#141): os dois menores que ficaram para depois (issue #149). Rodar: npm test
//   * B1: o acesso "Recibos" vale até a data escolhida OU até o fim do mandato em que foi dado, o que vier antes. Se uma
//     ata nova encurta o mandato depois (a eleição parcial), o acesso acaba junto; se o mandato acaba, o acesso acaba de
//     vez: a ata do mandato seguinte não o traz de volta, nem a que começa no dia seguinte (quem preside dá de novo, e o
//     limite de 2 conta só quem vale). O teto da data é o fim do mandato de hoje, sem juntar a ata seguinte.
//   * R3: o recibo da igreja guarda o CNPJ do COMEP do dia, como já guarda o da igreja. Mudar ou apagar o CNPJ nos Dados
//     do COMEP depois não muda o recibo. Os recibos de antes (sem o CNPJ do COMEP guardado) continuam como estão.
// Dados fictícios.

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { aplicarMigracao, como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

const MIGRACAO = '20261221130000'
const REGRA_DA_TABELA = '23514'
const BLOQUEADO_PELO_BANCO = 'P0001'
const FIM_DO_MANDATO = '2028-12-31'
const MANDATO_SEGUINTE = '2030-12-31'
const CNPJ_DO_COMEP = '12345678000195'
const OUTRO_CNPJ_DO_COMEP = '98765432000198'

/** O banco do recibo da igreja: a tesouraria, a secretaria, o CNPJ do COMEP e as contas do caixa. */
async function montarBanco(db: PGlite) {
  const tesouraria = await criarUsuario(db, 'tes@recibo-mandato.local', 'Tesoureiro Fictício do COMEP')
  const secretaria = await criarUsuario(db, 'sec@recibo-mandato.local', 'Secretaria Fictícia do COMEP')
  await darPerfil(db, tesouraria, 'tesouraria')
  await darPerfil(db, secretaria, 'secretaria')
  await db.query("update public.contas_financeiras set saldo_inicial_em = '2025-01-01', saldo_inicial = 0")
  await db.query('update public.dados_comep set cnpj = $1', [CNPJ_DO_COMEP])
  const um = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]
  const chamar = (quem: string | null, sql: string, params: unknown[] = []) => como(db, quem, () => db.query(sql, params))
  const valor = async <T>(quem: string | null, sql: string, params: unknown[] = []) => ((await chamar(quem, sql, params)).rows[0] as { v: T }).v
  const dia = async (dias: number) => (await um<{ d: string }>('select (current_date + $1::int)::text as d', [dias])).d
  const novaIgreja = async (nome: string, cnpj: string) =>
    (await um<{ id: string }>('insert into public.igrejas (nome, cnpj) values ($1, $2) returning id', [nome, cnpj])).id
  const novoModelo = (igreja: string, nome: string) =>
    valor<string>(secretaria, 'select public.salvar_modelo(null, $1::jsonb) as v', [
      JSON.stringify({ nome, tipo: 'exclusivo', igreja_id: igreja, valor: 300, pedido_por: null }),
    ])
  const receber = (modelo: string) => chamar(tesouraria, "select public.receber_pagamento_exclusivo($1, current_date, 'PIX')", [modelo])
  const reciboDoModelo = (modelo: string) =>
    um<{ id: string; comep_cnpj: string | null; situacao: string }>(
      'select id, comep_cnpj, situacao from public.recibos where modelo_id = $1 order by numero desc limit 1',
      [modelo],
    )
  return { tesouraria, secretaria, um, chamar, valor, dia, novaIgreja, novoModelo, receber, reciboDoModelo }
}

type Banco = Awaited<ReturnType<typeof montarBanco>>
type QuemVe = {
  ate_maximo: string | null
  acessos: { id: string; pessoa_id: string; ate: string; vale: boolean }[]
  candidatos: { pessoa_id: string }[]
}

const mensagem = (p: Promise<unknown>) =>
  p.then(
    () => assert.fail('devia recusar'),
    (e: { code?: string; message?: string }) => `${e.code}: ${e.message}`,
  )

/**
 * Uma igreja com o mandato de 2025 a 2028 conferido pelo COMEP (a ata com o André, que preside) e a Lúcia, o Marcos e o
 * Pedro, que são da igreja. O `rotulo` separa as igrejas no mesmo banco (no nome e nos e-mails).
 */
async function igrejaComMandato(db: PGlite, b: Banco, rotulo: string, cnpj: string) {
  const igreja = await b.novaIgreja(`Igreja Evangélica Fictícia (${rotulo})`, cnpj)
  const pessoa: Record<string, string> = {}
  const u: Record<string, string> = {}
  const nomes: [string, string][] = [
    ['andre', 'Pr. André Fictício'],
    ['lucia', 'Ev. Lúcia Fictícia'],
    ['marcos', 'Pb. Marcos Fictício'],
    ['pedro', 'Pb. Pedro Fictício'],
  ]
  for (const [apelido, nome] of nomes) {
    u[apelido] = await criarUsuario(db, `${apelido}.${rotulo}@recibo-mandato.local`, nome)
    pessoa[apelido] = (await b.um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [u[apelido]])).id
    await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [pessoa[apelido]])
    await db.query("insert into public.vinculos_igreja (pessoa_id, igreja_id, pastor_presidente, inicio) values ($1, $2, $3, '2020-01-01')", [
      pessoa[apelido],
      igreja,
      apelido === 'andre',
    ])
  }

  /** A ata da diretoria conferida pelo COMEP, com o André (que preside) nela. */
  async function ataConferida(de: string, ate: string) {
    const id = (
      await b.um<{ id: string }>(
        `insert into public.igreja_documentos (igreja_id, tipo, arquivo_caminho, situacao, valido_de, valido_ate)
         values ($1, 'ata_diretoria', $4, 'conferido', $2::date, $3::date) returning id`,
        [igreja, de, ate, `${igreja}/ata-${de}.pdf`],
      )
    ).id
    await db.query(
      `insert into public.igreja_diretoria (igreja_id, documento_id, cargo, nome, pessoa_id, inicio, fim)
       values ($1, $2, 'Presidente', 'Pr. André Fictício', $3, $4, $5)`,
      [igreja, id, pessoa.andre, de, ate],
    )
    return id
  }
  const ata = await ataConferida('2025-01-01', FIM_DO_MANDATO)

  const darAcesso = (quem: string, para: string, ate: string | null = null) =>
    b.valor<string>(u[quem], 'select public.dar_acesso_recibos($1, $2, $3) as v', [igreja, pessoa[para], ate])
  return {
    igreja,
    pessoa,
    ataConferida,
    darAcesso,
    /** O acesso dado há um mês (como na vida: o mandato muda depois de o acesso ser dado). */
    darAcessoHaUmMes: async (quem: string, para: string, ate: string | null = null) => {
      const id = await darAcesso(quem, para, ate)
      await db.query("update public.igreja_acessos_recibos set criado_em = now() - interval '30 days' where id = $1", [id])
      return id
    },
    /** A eleição parcial conferida encurta a ata: a validade dela passa a ser o menor mandato de quem está nela. */
    encurtarOMandatoPara: async (fim: string) => {
      await db.query('update public.igreja_diretoria set fim = $2 where documento_id = $1', [ata, fim])
      await db.query('select interno.recalcular_validade_da_ata($1)', [ata])
    },
    fimDoMandato: async () => (await b.um<{ v: string | null }>('select interno.fim_do_mandato_da_igreja($1)::text as v', [igreja])).v,
    ler: async (quem: string) =>
      ((await b.chamar(u[quem], 'select count(*)::int as n from public.recibos where igreja_id = $1', [igreja])).rows[0] as { n: number }).n,
    minhas: async (quem: string) =>
      (await b.chamar(u[quem], 'select igreja_id, papel, ate::text as ate from public.minhas_igrejas_dos_recibos()')).rows as {
        igreja_id: string
        papel: string
        ate: string | null
      }[],
    quemVe: (quem: string) => b.valor<QuemVe>(u[quem], 'select public.quem_ve_os_recibos($1) as v', [igreja]),
    quemRecebeOAviso: async () => (await b.um<{ v: string[] }>('select interno.quem_recebe_os_avisos_dos_recibos($1) as v', [igreja])).v,
    souParte: async (quem: string) => (await b.valor<string[]>(u[quem], 'select public.igrejas_em_que_sou_parte() as v')).includes(igreja),
  }
}

describe('O recibo da igreja depois da #141 (issue #149)', () => {
  let db: PGlite
  let b: Banco
  let c: Awaited<ReturnType<typeof igrejaComMandato>>
  let modelo: string

  before(async () => {
    db = await criarBanco()
    b = await montarBanco(db)
    c = await igrejaComMandato(db, b, 'mandato-novo', '11222333000181')
    modelo = await b.novoModelo(c.igreja, 'Modelo exclusivo fictício (mandato)')
    await b.receber(modelo)
  })

  describe('B1: o acesso acompanha o mandato', () => {
    let acessoDaLucia: string

    it('a ata que encurta o mandato depois encurta o acesso: vale até o novo fim, e a data escolhida antes dele fica', async () => {
      acessoDaLucia = await c.darAcessoHaUmMes('andre', 'lucia')
      const tresDias = await b.dia(3)
      await c.darAcessoHaUmMes('andre', 'marcos', tresDias)
      assert.deepEqual((await c.minhas('lucia')).map((m) => m.ate), [FIM_DO_MANDATO])

      const cincoDias = await b.dia(5)
      await c.encurtarOMandatoPara(cincoDias)
      assert.equal(await c.fimDoMandato(), cincoDias)

      // quem tem o acesso vê o novo fim no alto da aba Recibos; quem preside, no "Quem vê" (é o fim do mandato)
      assert.deepEqual(await c.minhas('lucia'), [{ igreja_id: c.igreja, papel: 'recibos', ate: cincoDias }])
      assert.deepEqual(await c.minhas('marcos'), [{ igreja_id: c.igreja, papel: 'recibos', ate: tresDias }])
      const q = await c.quemVe('andre')
      assert.equal(q.ate_maximo, cincoDias)
      assert.deepEqual(
        q.acessos.map((a) => [a.pessoa_id, a.ate, a.vale]),
        [
          [c.pessoa.lucia, cincoDias, true],
          [c.pessoa.marcos, tresDias, true],
        ],
      )
      // até lá, continua valendo
      assert.equal(await c.ler('lucia'), 1)
      assert.ok((await c.quemRecebeOAviso()).includes(c.pessoa.lucia))
      assert.equal(await c.souParte('lucia'), true)
    })

    it('o mandato que acabou acaba com o acesso: não lê, sai das minhas igrejas, do aviso, do "Quem vê" e do pagamento', async () => {
      await c.encurtarOMandatoPara(await b.dia(-10))
      assert.equal(await c.fimDoMandato(), null)

      for (const quem of ['lucia', 'marcos']) {
        assert.equal(await c.ler(quem), 0, quem)
        assert.deepEqual(await c.minhas(quem), [], quem)
        assert.ok(!(await c.quemRecebeOAviso()).includes(c.pessoa[quem]), quem)
        assert.equal(await c.souParte(quem), false, quem)
      }
      const q = await c.quemVe('andre')
      assert.deepEqual(q.acessos, [])
      // não conta no limite de 2: os dois voltam a ser candidatos
      const candidatos = q.candidatos.map((k) => k.pessoa_id)
      assert.ok(candidatos.includes(c.pessoa.lucia) && candidatos.includes(c.pessoa.marcos))
      // quem preside continua lendo (não depende do mandato)
      assert.equal(await c.ler('andre'), 1)
      // nada se apaga: o acesso continua na tabela, sem ser tirado
      assert.equal((await b.um<{ n: number }>('select count(*)::int as n from public.igreja_acessos_recibos where id = $1 and retirado_em is null', [acessoDaLucia])).n, 1)
    })

    it('a ata de um mandato novo não traz de volta o acesso do mandato que acabou; quem preside dá de novo, e o limite conta só quem vale', async () => {
      await c.ataConferida(await b.dia(-2), MANDATO_SEGUINTE)
      assert.equal(await c.fimDoMandato(), MANDATO_SEGUINTE)

      assert.equal(await c.ler('lucia'), 0)
      assert.deepEqual(await c.minhas('lucia'), [])
      assert.deepEqual((await c.quemVe('andre')).acessos, [])

      await c.darAcesso('andre', 'lucia')
      await c.darAcesso('andre', 'marcos')
      assert.match(await mensagem(c.darAcesso('andre', 'pedro')), /^P0001: A igreja dá o acesso aos recibos a no máximo 2 pessoas\./)
      assert.deepEqual(await c.minhas('lucia'), [{ igreja_id: c.igreja, papel: 'recibos', ate: MANDATO_SEGUINTE }])
      assert.equal(await c.ler('lucia'), 1)
      assert.equal((await c.quemVe('andre')).acessos.length, 2)
    })

    it('a função nova da data efetiva só o banco chama (nem quem está logado, nem o visitante)', async () => {
      const funcoes = ['interno.fim_do_acesso_recibos(public.igreja_acessos_recibos)', 'interno.fim_do_mandato_no_dia(uuid, date)']
      for (const funcao of funcoes) {
        const pode = await b.um<{ logado: boolean; visitante: boolean }>(
          `select has_function_privilege('authenticated', $1, 'execute') as logado, has_function_privilege('anon', $1, 'execute') as visitante`,
          [funcao],
        )
        assert.deepEqual(pode, { logado: false, visitante: false }, funcao)
      }
    })

    it('sem a ata do mandato (arquivada pelo COMEP), o acesso não vale', async () => {
      await db.query("update public.igreja_documentos set arquivado_em = now() where igreja_id = $1 and tipo = 'ata_diretoria'", [c.igreja])
      assert.equal(await c.ler('lucia'), 0)
      assert.deepEqual(await c.minhas('lucia'), [])
      assert.deepEqual((await c.quemVe('andre')).acessos, [])
      assert.equal(await c.souParte('lucia'), false)
    })
  })

  describe('B1: o mandato em que o acesso foi dado, sem juntar a ata do mandato seguinte', () => {
    it('o mandato que acabou não volta com a ata do mandato seguinte que começa no dia seguinte ao fim (emendada)', async () => {
      const e = await igrejaComMandato(db, b, 'emendada', '36925814700089')
      await e.darAcessoHaUmMes('andre', 'lucia')
      await e.encurtarOMandatoPara(await b.dia(-10))
      assert.deepEqual(await e.minhas('lucia'), [])

      await e.ataConferida(await b.dia(-9), MANDATO_SEGUINTE)
      assert.deepEqual(await e.minhas('lucia'), [])
      assert.deepEqual((await e.quemVe('andre')).acessos, [])
      assert.equal(await e.souParte('lucia'), false)
      // quem preside dá de novo, no mandato de agora
      assert.equal(await e.fimDoMandato(), MANDATO_SEGUINTE)
      await e.darAcesso('andre', 'lucia')
      assert.deepEqual(await e.minhas('lucia'), [{ igreja_id: e.igreja, papel: 'recibos', ate: MANDATO_SEGUINTE }])
    })

    it('a eleição parcial encurta o acesso mesmo com a ata do mandato seguinte já conferida; o teto é o fim do mandato de hoje', async () => {
      const p = await igrejaComMandato(db, b, 'parcial', '85296374100021')
      await p.darAcessoHaUmMes('andre', 'lucia')
      await p.ataConferida(await b.dia(6), MANDATO_SEGUINTE)
      const cincoDias = await b.dia(5)
      await p.encurtarOMandatoPara(cincoDias)

      assert.deepEqual(await p.minhas('lucia'), [{ igreja_id: p.igreja, papel: 'recibos', ate: cincoDias }])
      const q = await p.quemVe('andre')
      assert.deepEqual(q.acessos.map((a) => a.ate), [cincoDias])
      assert.equal(q.ate_maximo, cincoDias)
      assert.equal(await p.fimDoMandato(), cincoDias)
      // quem preside não escolhe uma data do mandato seguinte; sem data, vai até o fim do mandato de hoje
      assert.match(await mensagem(p.darAcesso('andre', 'marcos', MANDATO_SEGUINTE)), /^P0001: O acesso vai no máximo até o fim do mandato \(/)
      await p.darAcesso('andre', 'marcos')
      assert.deepEqual(await p.minhas('marcos'), [{ igreja_id: p.igreja, papel: 'recibos', ate: cincoDias }])
    })
  })

  describe('R3: o CNPJ do COMEP fica guardado no recibo da igreja', () => {
    it('o "Receber" guarda o CNPJ do COMEP do dia; mudar ou apagar nos Dados do COMEP depois não muda o recibo', async () => {
      assert.equal((await b.reciboDoModelo(modelo)).comep_cnpj, CNPJ_DO_COMEP)
      await db.query('update public.dados_comep set cnpj = $1', [OUTRO_CNPJ_DO_COMEP])
      assert.equal((await b.reciboDoModelo(modelo)).comep_cnpj, CNPJ_DO_COMEP)
      await db.query('update public.dados_comep set cnpj = null')
      assert.equal((await b.reciboDoModelo(modelo)).comep_cnpj, CNPJ_DO_COMEP)
      await db.query('update public.dados_comep set cnpj = $1', [CNPJ_DO_COMEP])
    })

    it('o ligar da entrada que já estava no Caixa também guarda o CNPJ do COMEP do dia', async () => {
      await db.query('update public.dados_comep set cnpj = $1', [OUTRO_CNPJ_DO_COMEP])
      const outra = await b.novaIgreja('Igreja Fictícia do Ligar', '74185296000107')
      const doLigar = await b.novoModelo(outra, 'Modelo exclusivo fictício (ligar)')
      const ofertas = (await b.um<{ id: string }>("select id from public.categorias_financeiras where nome = 'Ofertas'")).id
      const conta = (await b.um<{ id: string }>('select conta_banco_id as id from public.config_financeiro')).id
      const entrada = await b.valor<string>(
        b.tesouraria,
        "select public.lancar($1, 'entrada', $2, current_date, 300, 'Depósito fictício da igreja', null) as v",
        [conta, ofertas],
      )
      await b.chamar(b.tesouraria, 'select public.registrar_pagamento_exclusivo($1, current_date, $2)', [doLigar, entrada])
      assert.equal((await b.reciboDoModelo(doLigar)).comep_cnpj, OUTRO_CNPJ_DO_COMEP)
      await db.query('update public.dados_comep set cnpj = $1', [CNPJ_DO_COMEP])
    })

    it('o CNPJ guardado não muda, nem pela porta do sistema (aberta à mão, só aqui no teste)', async () => {
      const r = await b.reciboDoModelo(modelo)
      await assert.rejects(
        db.exec(`begin; select set_config('comep.recibo_pelo_sistema', 'sim', true);
          update public.recibos set situacao = 'cancelado', motivo_cancelamento = 'Teste', cancelado_em = now(),
                 comep_cnpj = '${OUTRO_CNPJ_DO_COMEP}'
           where id = '${r.id}'; commit;`),
        erroComCodigo(BLOQUEADO_PELO_BANCO),
      )
      await db.exec('rollback').catch(() => undefined)
      assert.deepEqual(await b.reciboDoModelo(modelo), { ...r, situacao: 'valido' })
    })

    it('a tabela não aceita o recibo da igreja novo sem o CNPJ do COMEP, nem pela porta do sistema', async () => {
      const r = await b.reciboDoModelo(modelo)
      await assert.rejects(
        db.exec(`begin; select set_config('comep.recibo_pelo_sistema', 'sim', true);
          insert into public.recibos (ano, numero, codigo, lancamento_id, origem, igreja_id, igreja_cnpj, modelo_id, nome, valor, forma,
                                       pago_em, confirmado_em)
          select ano, 9996, 'ZZZ-ZZZ', lancamento_id, origem, igreja_id, igreja_cnpj, modelo_id, nome, valor, forma, pago_em, confirmado_em
            from public.recibos where id = '${r.id}'; commit;`),
        erroComCodigo(REGRA_DA_TABELA),
      )
      await db.exec('rollback').catch(() => undefined)
    })
  })
})

describe('R3: o recibo da igreja de antes da #149 (sem o CNPJ do COMEP guardado)', () => {
  let db: PGlite
  let b: Awaited<ReturnType<typeof montarBanco>>
  let modelo: string

  before(async () => {
    db = await criarBanco({ antesDe: MIGRACAO })
    b = await montarBanco(db)
    const igreja = await b.novaIgreja('Igreja Fictícia do Recibo Antigo', '45612378000184')
    modelo = await b.novoModelo(igreja, 'Modelo exclusivo fictício (antigo)')
    await b.receber(modelo)
    await aplicarMigracao(db, MIGRACAO)
  })

  it('fica como estava (sem o CNPJ do COMEP: a folha usa o dos Dados do COMEP) e ainda se cancela pelo "Desfazer"', async () => {
    const antes = await b.reciboDoModelo(modelo)
    assert.deepEqual([antes.comep_cnpj, antes.situacao], [null, 'valido'])
    await b.chamar(b.tesouraria, "select public.desfazer_pagamento_exclusivo($1, 'Registrado por engano')", [modelo])
    const depois = await b.um<{ comep_cnpj: string | null; situacao: string; motivo: string }>(
      'select comep_cnpj, situacao, motivo_cancelamento as motivo from public.recibos where id = $1',
      [antes.id],
    )
    assert.deepEqual(depois, { comep_cnpj: null, situacao: 'cancelado', motivo: 'Registrado por engano' })
    // o novo, depois da migração, já sai com o CNPJ do COMEP
    await b.receber(modelo)
    assert.equal((await b.reciboDoModelo(modelo)).comep_cnpj, CNPJ_DO_COMEP)
  })
})
