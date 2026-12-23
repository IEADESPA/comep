// O estorno da contribuição (cancelar o lançamento no Caixa) é feito por outra pessoa da tesouraria ou da presidência, como
// já era ao conferir, registrar e cancelar a cobrança, e ao desfazer o pagamento do modelo exclusivo (pagamento_exclusivo.test.ts).
// Dados fictícios. Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { como, criarBanco, criarUsuario, darPerfil } from './ambiente.ts'

const RECUSA = '42501: Ninguém desfaz o próprio pagamento: outra pessoa da tesouraria ou da presidência precisa fazer isso.'

const recusa = (p: Promise<unknown>) =>
  p.then(
    () => 'aceito',
    (e: { code?: string; message?: string }) => `${e.code}: ${e.message}`,
  )

describe('O estorno da contribuição é feito por outra pessoa', () => {
  let db: PGlite
  const usuario: Record<string, string> = {}
  const pessoa: Record<string, string> = {}
  const chamar = (quem: string, sql: string, params: unknown[] = []) => como(db, usuario[quem], () => db.query(sql, params))
  const um = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]

  const cobranca = async (de: string, tipo: string, competencia: string) =>
    (
      await um<{ id: string }>(
        `insert into public.cobrancas (pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor)
         values ($1, 2025, $2, $3::date, $3::date + 9, 'nao_presidente', 20) returning id`,
        [pessoa[de], tipo, competencia],
      )
    ).id
  const lancamentoDa = async (id: string) =>
    (await um<{ id: string }>("select id from public.lancamentos where cobranca_id = $1 and situacao = 'efetivado'", [id])).id
  const registrar = async (quem: string, id: string) => {
    await chamar(quem, "select public.registrar_pagamento($1, current_date, 20, 'Dinheiro', null)", [id])
    return lancamentoDa(id)
  }
  const estornar = (quem: string, lancamento: string) => chamar(quem, "select public.cancelar_lancamento($1, 'Registrado por engano')", [lancamento])
  /** O que o estorno muda: a cobrança, o lançamento, o recibo, o comprovante e o aviso no sino. */
  const gravado = (id: string) =>
    um<Record<string, unknown>>(
      `select c.situacao as cobranca, c.pago_em is not null as pago, c.observacao,
              (select array_agg(l.situacao::text || coalesce(': ' || l.motivo, '') order by l.criado_em) from public.lancamentos l where l.cobranca_id = c.id) as lancamentos,
              (select array_agg(r.situacao::text) from public.recibos r where r.cobranca_id = c.id) as recibos,
              (select array_agg(i.situacao::text) from public.informes_pagamento i where i.cobranca_id = c.id) as informes,
              (select count(*)::int from public.notificacoes n where n.titulo = 'Pagamento estornado') as avisos
         from public.cobrancas c where c.id = $1`,
      [id],
    )

  before(async () => {
    db = await criarBanco()
    for (const [quem, perfil] of [['tesoureiro', 'tesouraria'], ['presidente', 'presidencia'], ['tesoureira', 'tesouraria'], ['ministro', null]] as const) {
      usuario[quem] = await criarUsuario(db, `${quem}@estorno.local`, `${quem} Fictício do Estorno`)
      if (perfil) await darPerfil(db, usuario[quem], perfil)
      pessoa[quem] = (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [usuario[quem]])).id
      await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [pessoa[quem]])
    }
    await db.query("update public.contas_financeiras set saldo_inicial_em = '2025-01-01', saldo_inicial = 0")
  })

  for (const [quem, tipo, competencia, outra] of [
    ['tesoureiro', 'mensal', '2025-05-01', 'presidente'],
    ['presidente', 'mensal', '2025-05-01', 'tesoureiro'],
    ['tesoureira', 'anual', '2025-04-01', 'tesoureiro'],
    ['tesoureiro', 'inscricao', '2025-04-01', 'tesoureira'],
  ] as const) {
    it(`${quem}, ${tipo}: não estorna a própria, e nada muda; ${outra} estorna`, async () => {
      const id = await cobranca(quem, tipo, competencia)
      const lancamento = await registrar(outra, id)
      const pago = await gravado(id)
      assert.equal(pago.cobranca, 'paga')

      assert.equal(await recusa(estornar(quem, lancamento)), RECUSA)
      assert.deepEqual(await gravado(id), pago)

      assert.equal(await recusa(estornar(outra, lancamento)), 'aceito')
      const { cobranca: situacao, recibos } = await gravado(id)
      assert.deepEqual([situacao, recibos], ['aberta', ['cancelado']])
    })
  }

  it('o pagamento que a própria pessoa informou, com o comprovante confirmado por outra, também não', async () => {
    const id = await cobranca('tesoureiro', 'mensal', '2025-06-01')
    await chamar('tesoureiro', "select public.informar_pagamento(array[$1]::uuid[], current_date, 'PIX', null, null)", [id])
    const { id: informe } = await um<{ id: string }>('select id from public.informes_pagamento where cobranca_id = $1', [id])
    await chamar('presidente', 'select public.analisar_informe($1, true, null)', [informe])
    const pago = await gravado(id)
    assert.deepEqual([pago.cobranca, pago.informes], ['paga', ['confirmado']])
    assert.equal(await recusa(estornar('tesoureiro', await lancamentoDa(id))), RECUSA)
    assert.deepEqual(await gravado(id), pago)
  })

  it('o resto continua: a contribuição dos outros, até a que a própria pessoa registrou, e a entrada lançada no Caixa', async () => {
    const id = await cobranca('ministro', 'mensal', '2025-05-01')
    assert.equal(await recusa(estornar('tesoureiro', await registrar('tesoureiro', id))), 'aceito')
    const avulsa = (
      await chamar(
        'tesoureiro',
        `select public.lancar((select conta_banco_id from public.config_financeiro), 'entrada',
                              (select id from public.categorias_financeiras where nome = 'Ofertas'), current_date, 30, 'Oferta fictícia', null) as id`,
      )
    ).rows[0] as { id: string }
    assert.equal(await recusa(estornar('tesoureiro', avulsa.id)), 'aceito')
  })

  it('as recusas de antes vêm primeiro: o perfil, o motivo e o lançamento já cancelado', async () => {
    const id = await cobranca('tesoureiro', 'mensal', '2025-07-01')
    const lancamento = await registrar('presidente', id)
    assert.match(await recusa(estornar('ministro', lancamento)), /^42501: Só a tesouraria ou a presidência cancelam/)
    assert.match(await recusa(chamar('tesoureiro', "select public.cancelar_lancamento($1, ' ')", [lancamento])), /^P0001: Informe o motivo/)
    await estornar('presidente', lancamento)
    assert.match(await recusa(estornar('tesoureiro', lancamento)), /^P0001: Este lançamento já está cancelado/)
  })
})
