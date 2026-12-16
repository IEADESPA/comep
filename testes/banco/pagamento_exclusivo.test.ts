// O pagamento do modelo exclusivo da credencial (issue #173): quem preside a igreja que paga, ou tem o acesso "Recibos"
// dela, não registra nem desfaz esse pagamento; outra pessoa da tesouraria ou da presidência faz. É a regra que já vale
// nas contribuições (registrar_pagamento), com o mesmo texto. Dados fictícios. Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { aplicarMigracao, como, criarBanco, criarUsuario, darPerfil } from './ambiente.ts'

const MIGRACAO = '20261216130000'
const RECUSA = '42501: Ninguém registra o próprio pagamento: outra pessoa da tesouraria ou da presidência precisa fazer isso.'

/** O banco com três igrejas: a do tesoureiro, a do presidente do COMEP e a que deu o acesso "Recibos" à tesoureira. */
async function montar(db: PGlite) {
  const chamar = (quem: string, sql: string, params: unknown[] = []) => como(db, quem, () => db.query(sql, params))
  const valor = async <T>(quem: string, sql: string, params: unknown[] = []) => ((await chamar(quem, sql, params)).rows[0] as { v: T }).v
  const um = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]
  const pessoa: Record<string, string> = {}

  const igreja = async (nome: string, cnpj: string) =>
    (await um<{ id: string }>('insert into public.igrejas (nome, cnpj) values ($1, $2) returning id', [nome, cnpj])).id
  const usuario = async (email: string, nome: string, perfil: string | null, daIgreja: string | null, preside = false) => {
    const u = await criarUsuario(db, `${email}@pagamento-exclusivo.local`, nome)
    pessoa[u] = (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [u])).id
    if (perfil) await darPerfil(db, u, perfil)
    if (daIgreja) {
      await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [pessoa[u]])
      await db.query("insert into public.vinculos_igreja (pessoa_id, igreja_id, pastor_presidente, inicio) values ($1, $2, $3, '2020-01-01')", [
        pessoa[u],
        daIgreja,
        preside,
      ])
    }
    return u
  }

  await db.query("update public.dados_comep set cnpj = '12345678000195'")
  await db.query("update public.contas_financeiras set saldo_inicial_em = '2025-01-01', saldo_inicial = 0")
  const igrejas = {
    doTesoureiro: await igreja('Igreja Fictícia do Tesoureiro', '11222333000181'),
    doPresidente: await igreja('Igreja Fictícia do Presidente', '98765432000198'),
    doAcesso: await igreja('Igreja Fictícia do Acesso', '45612378000184'),
  }
  const tesoureiro = await usuario('tesoureiro', 'Pr. Tesoureiro Fictício', 'tesouraria', igrejas.doTesoureiro, true)
  const presidente = await usuario('presidente', 'Pr. Presidente Fictício', 'presidencia', igrejas.doPresidente, true)
  const tesoureira = await usuario('tesoureira', 'Ev. Tesoureira Fictícia', 'tesouraria', igrejas.doAcesso)
  const pastor = await usuario('pastor', 'Pr. Pastor Fictício', null, igrejas.doAcesso, true)
  const secretaria = await usuario('secretaria', 'Secretaria Fictícia', 'secretaria', null)
  await db.query(
    `insert into public.igreja_documentos (igreja_id, tipo, arquivo_caminho, situacao, valido_de, valido_ate)
     values ($1::uuid, 'ata_diretoria', $1::text || '/ata.pdf', 'conferido', '2025-01-01', '2028-12-31')`,
    [igrejas.doAcesso],
  )

  const modelo: Record<keyof typeof igrejas, string> = { doTesoureiro: '', doPresidente: '', doAcesso: '' }
  for (const [qual, id] of Object.entries(igrejas) as [keyof typeof igrejas, string][]) {
    modelo[qual] = await valor<string>(secretaria, 'select public.salvar_modelo(null, $1::jsonb) as v', [
      JSON.stringify({ nome: `Modelo ${qual}`, tipo: 'exclusivo', igreja_id: id, valor: 300, pedido_por: null }),
    ])
  }

  const entrada = async (quem: string) =>
    valor<string>(
      quem,
      `select public.lancar((select conta_banco_id from public.config_financeiro), 'entrada',
                            (select id from public.categorias_financeiras where nome = 'Ofertas'), current_date, 300, 'Depósito fictício da igreja', null) as v`,
    )
  return {
    pessoa,
    igrejas,
    modelo,
    tesoureiro,
    presidente,
    tesoureira,
    pastor,
    secretaria,
    chamar,
    entrada,
    darAcesso: () =>
      valor<string>(pastor, 'select public.dar_acesso_recibos($1, $2, null) as v', [igrejas.doAcesso, pessoa[tesoureira]]),
    receber: (quem: string, qual: string) => valor<string>(quem, "select public.receber_pagamento_exclusivo($1, current_date, 'PIX') as v", [qual]),
    ligar: (quem: string, qual: string, lancamento: string) =>
      chamar(quem, 'select public.registrar_pagamento_exclusivo($1, current_date, $2)', [qual, lancamento]),
    desfazer: (quem: string, qual: string) => chamar(quem, "select public.desfazer_pagamento_exclusivo($1, 'Registrado por engano')", [qual]),
    cancelar: (quem: string, lancamento: string) => chamar(quem, "select public.cancelar_lancamento($1, 'Registrado por engano')", [lancamento]),
    /** O que ficou gravado do modelo: o pagamento, os recibos válidos e as entradas efetivadas do caixa. */
    gravado: async (qual: string) =>
      um<{ pago: boolean; lancamento: string | null; validos: number; entradas: number }>(
        `select m.exclusivo_pago_em is not null as pago, m.exclusivo_lancamento_id as lancamento,
                (select count(*)::int from public.recibos r where r.modelo_id = m.id and r.situacao = 'valido') as validos,
                (select count(*)::int from public.lancamentos l where l.situacao = 'efetivado') as entradas
           from public.credencial_modelos m where m.id = $1`,
        [qual],
      ),
  }
}

const recusa = (p: Promise<unknown>) =>
  p.then(
    () => 'aceito',
    (e: { code?: string; message?: string }) => `${e.code}: ${e.message}`,
  )

describe('O pagamento do modelo exclusivo é registrado por outra pessoa (#173)', () => {
  let db: PGlite
  let m: Awaited<ReturnType<typeof montar>>
  before(async () => {
    db = await criarBanco()
    m = await montar(db)
    await m.darAcesso()
  })

  for (const [quem, qual, caso] of [
    ['tesoureiro', 'doTesoureiro', 'a tesouraria que preside a igreja'],
    ['presidente', 'doPresidente', 'a presidência que preside a igreja'],
    ['tesoureira', 'doAcesso', 'a tesouraria com o acesso "Recibos" da igreja'],
  ] as const) {
    it(`${caso}: não recebe nem liga a entrada, e nada fica gravado`, async () => {
      const lancamento = await m.entrada(m[quem])
      const antes = await m.gravado(m.modelo[qual])
      assert.equal(await recusa(m.receber(m[quem], m.modelo[qual])), RECUSA)
      assert.equal(await recusa(m.ligar(m[quem], m.modelo[qual], lancamento)), RECUSA)
      assert.deepEqual(await m.gravado(m.modelo[qual]), antes)
      assert.deepEqual([antes.pago, antes.validos], [false, 0])
    })
  }

  it('outra pessoa registra; quem é da igreja não desfaz, nem cancela a entrada pelo Caixa; outra pessoa desfaz', async () => {
    for (const [quem, qual, outra] of [
      ['tesoureiro', 'doTesoureiro', 'presidente'],
      ['presidente', 'doPresidente', 'tesoureira'],
      ['tesoureira', 'doAcesso', 'tesoureiro'],
    ] as const) {
      const lancamento = await m.receber(m[outra], m.modelo[qual])
      const pago = await m.gravado(m.modelo[qual])
      assert.deepEqual([pago.pago, pago.lancamento, pago.validos], [true, lancamento, 1], quem)
      assert.equal(await recusa(m.desfazer(m[quem], m.modelo[qual])), RECUSA, quem)
      assert.equal(await recusa(m.cancelar(m[quem], lancamento)), RECUSA, quem)
      assert.deepEqual(await m.gravado(m.modelo[qual]), pago, quem)

      await m.desfazer(m[outra], m.modelo[qual])
      const desfeito = await m.gravado(m.modelo[qual])
      assert.deepEqual([desfeito.pago, desfeito.validos], [false, 0], quem)
    }
  })

  it('quem não é da tesouraria nem da presidência continua com a recusa de antes, mesmo presidindo a igreja', async () => {
    assert.match(await recusa(m.receber(m.pastor, m.modelo.doAcesso)), /^42501: Só a tesouraria ou a presidência registram/)
  })

  it('presidir a igreja não trava o resto: a presidência muda o modelo dela, e os outros lançamentos se cancelam', async () => {
    await m.chamar(m.presidente, 'select public.salvar_modelo($1, $2::jsonb)', [
      m.modelo.doPresidente,
      JSON.stringify({ nome: 'Modelo com outro nome', tipo: 'exclusivo', igreja_id: m.igrejas.doPresidente, valor: 350, pedido_por: null }),
    ])
    await m.cancelar(m.tesoureiro, await m.entrada(m.tesoureiro))
  })

  it('o acesso "Recibos" tirado deixa de contar', async () => {
    assert.equal(await recusa(m.receber(m.tesoureira, m.modelo.doAcesso)), RECUSA)
    const acesso = (await db.query<{ id: string }>('select id from public.igreja_acessos_recibos where retirado_em is null')).rows[0].id
    await m.chamar(m.pastor, 'select public.retirar_acesso_recibos($1)', [acesso])
    assert.equal(await recusa(m.receber(m.tesoureira, m.modelo.doAcesso)), 'aceito')
  })

  it('a função do gatilho não é chamada de fora', async () => {
    const r = await db.query<{ papel: string; pode: boolean }>(
      `select papel, has_function_privilege(papel, 'interno.pagamento_exclusivo_de_outra_pessoa()', 'execute') as pode
         from unnest(array['anon', 'authenticated']) as papel`,
    )
    assert.deepEqual(r.rows, [
      { papel: 'anon', pode: false },
      { papel: 'authenticated', pode: false },
    ])
  })
})

describe('Os pagamentos já registrados não mudam (#173)', () => {
  it('a migração não mexe no modelo pago nem no recibo; o de antes também só outra pessoa desfaz', async () => {
    const db = await criarBanco({ antesDe: MIGRACAO })
    const m = await montar(db)
    const lancamento = await m.receber(m.tesoureiro, m.modelo.doTesoureiro)
    const antes = await m.gravado(m.modelo.doTesoureiro)
    assert.deepEqual([antes.pago, antes.lancamento, antes.validos], [true, lancamento, 1])

    await aplicarMigracao(db, MIGRACAO)
    assert.deepEqual(await m.gravado(m.modelo.doTesoureiro), antes)
    assert.equal(await recusa(m.desfazer(m.tesoureiro, m.modelo.doTesoureiro)), RECUSA)
    await m.desfazer(m.presidente, m.modelo.doTesoureiro)
    assert.equal((await m.gravado(m.modelo.doTesoureiro)).pago, false)
  })
})
