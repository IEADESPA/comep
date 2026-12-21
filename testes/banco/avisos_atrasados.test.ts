// O aviso com data que nasce depois do marco chega ao celular (issue #114; o S3-02 da revisão das notificações).
//
// Os avisos do dia (interno.gerar_avisos_do_dia_em) nascem no marco: 60 e 30 dias antes de vencer, o dia em que a
// igreja ficou suspensa, 31/01/2027 para rever os perfis. Quando o aviso nasce DEPOIS do marco (o alvará conferido a
// 20 dias do vencimento, o pastor presidente ligado à igreja já suspensa, a presidência dada em fevereiro), ele levava a
// data do marco, no passado: o envio ao celular só pega os avisos dos últimos 3 dias (interno.push_pendentes), e ele
// nunca ia; no sino, ia para o fim da lista. Agora o aviso nasce com a hora do dia em que a rotina o vê (as 8h, como o
// aviso que nasce no marco).
//
// Dados de mentira. Rodar: npm test

import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import type { PGlite } from '@electric-sql/pglite'
import { como, criarBanco, criarUsuario, darPerfil, hojeEmBelem } from './ambiente.ts'

type Tipo = 'estatuto' | 'cartao_cnpj' | 'ata_diretoria' | 'alvara'
type Pendente = { notificacao_id: string; inscricao_id: string; titulo: string; urgente: boolean }

describe('o aviso com data que nasce depois do marco (#114)', () => {
  let db: PGlite
  let igrejas = 0
  let pastores = 0

  const um = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]
  const gerarAvisos = (dia: string) => db.query('select interno.gerar_avisos_do_dia_em($1::date, true)', [dia])
  /** As 8h do dia em Parauapebas, como o banco grava (timestamptz). */
  const oitoHorasDe = async (dia: string) =>
    (await um<{ t: Date }>("select ($1::date + time '08:00') at time zone 'America/Belem' as t", [dia])).t.toISOString()
  const avisoDe = async (pessoa: string, chave: string) =>
    um<{ id: string; titulo: string; quando: Date; urgente: boolean }>(
      'select id, titulo, quando, urgente from public.notificacoes where pessoa_id = $1 and chave like $2',
      [pessoa, chave],
    )

  /** A igreja completa, ativada há tempo, com os documentos conferidos que o cenário pede (validade em dias de hoje ou data). */
  async function igreja(validade: Record<Tipo, string | null>) {
    const id = (
      await um<{ id: string }>(
        "insert into public.igrejas (nome, natureza_juridica, ativada_em) values ($1, 'organizacao_religiosa', '2025-01-01') returning id",
        [`Igreja Fictícia do Aviso Atrasado ${++igrejas}`],
      )
    ).id
    for (const [tipo, ate] of Object.entries(validade)) {
      await db.query(
        `insert into public.igreja_documentos
           (igreja_id, tipo, arquivo_caminho, situacao, valido_ate, natureza, criado_em, conferido_em)
         values ($1::uuid, $2::public.tipo_documento_igreja, $1::text || '/atrasado-' || gen_random_uuid() || '.pdf', 'conferido',
                 $3::date, case when $2 = 'cartao_cnpj' then 'organizacao_religiosa' end, '2025-01-10 10:00-03', '2025-01-11 10:00-03')`,
        [id, tipo, ate],
      )
    }
    return id
  }

  /** O pastor presidente (associado ativo, com login) da igreja; devolve o login e a pessoa. */
  async function pastor(igrejaId: string) {
    const usuario = await criarUsuario(db, `pastor.atrasado.${++pastores}@teste.local`, `Pastor Fictício ${pastores}`)
    const pessoa = (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [usuario])).id
    await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [pessoa])
    await db.query('insert into public.vinculos_igreja (pessoa_id, igreja_id, pastor_presidente) values ($1, $2, true)', [pessoa, igrejaId])
    return { usuario, pessoa }
  }

  before(async () => {
    db = await criarBanco()
  })

  it('o alvará conferido a 20 dias do vencimento (o marco de 30 já passou): o aviso vai ao celular do pastor presidente', async () => {
    const hoje = hojeEmBelem()
    const daqui = async (dias: number) => (await um<{ d: string }>("select to_char(current_date + $1::int, 'YYYY-MM-DD') as d", [dias])).d
    const g = await igreja({ estatuto: null, cartao_cnpj: null, ata_diretoria: await daqui(800), alvara: await daqui(20) })
    const { usuario, pessoa } = await pastor(g)
    // o pastor ativou os avisos neste celular; o silêncio da noite fica desligado (o teste roda a qualquer hora)
    const aparelho = (
      await como(db, usuario, () =>
        db.query<{ id: string }>(
          "select public.registrar_inscricao_push('https://fcm.googleapis.com/fcm/send/aparelho-atrasado', 'BOr4qKxS0Pj1t9pZ8sLmQwErTyUiOp1234567890abcdefghijk', 'aBcDeFgHiJkLmNoP', 'Celular · Chrome') as id",
        ),
      )
    ).rows[0].id
    await como(db, usuario, () => db.query(`select public.salvar_preferencias_avisos('{"silencio_noite": false}'::jsonb)`))

    // o lote do envio, como a função de envio chama a cada 5 minutos (ele mesmo gera os avisos de hoje)
    const lote = (await db.query<Pendente>('select * from interno.push_pendentes(500)')).rows
    const aviso = await avisoDe(pessoa, 'igreja-vence:%')
    assert.ok(aviso, 'o aviso do alvará nasceu')
    assert.equal(aviso.titulo, 'Alvará vence em 20 dias')
    assert.deepEqual(
      lote.filter((l) => l.notificacao_id === aviso.id).map((l) => ({ aparelho: l.inscricao_id, titulo: l.titulo })),
      [{ aparelho, titulo: 'Alvará vence em 20 dias' }],
      'o aviso que nasceu depois do marco está no envio ao celular',
    )
    // no sino, com a data de hoje (não a de 10 dias atrás, no fim da lista)
    assert.equal(aviso.quando.toISOString(), await oitoHorasDe(hoje))
  })

  it('o aviso que nasce no marco continua com a data do marco (aos 60 dias)', async () => {
    const g = await igreja({ estatuto: null, cartao_cnpj: null, ata_diretoria: '2030-12-31', alvara: '2027-03-01' })
    const { pessoa } = await pastor(g)
    await gerarAvisos('2026-12-31')
    const aviso = await avisoDe(pessoa, 'igreja-vence:%')
    assert.equal(aviso.titulo, 'Alvará vence em 60 dias')
    assert.equal(aviso.quando.toISOString(), await oitoHorasDe('2026-12-31'))
  })

  it('o pastor presidente ligado à igreja já suspensa: o aviso urgente nasce com o dia em que ele chegou', async () => {
    // a ata da diretoria venceu em 31/12/2026: suspensa desde 01/01/2027, com 30 dias para mandar
    const g = await igreja({ estatuto: null, cartao_cnpj: null, ata_diretoria: '2026-12-31', alvara: '2027-12-31' })
    await gerarAvisos('2027-01-01')
    const { pessoa } = await pastor(g)
    await gerarAvisos('2027-01-10')
    const aviso = await avisoDe(pessoa, 'igreja-suspensa:%')
    assert.ok(aviso, 'o aviso da igreja suspensa nasceu')
    assert.equal(aviso.titulo, 'A igreja está suspensa')
    assert.equal(aviso.urgente, true)
    assert.equal(aviso.quando.toISOString(), await oitoHorasDe('2027-01-10'))
  })

  it('a presidência dada em fevereiro: o lembrete de rever os perfis nasce com o dia em que ela o recebe', async () => {
    const presidencia = await criarUsuario(db, 'presidencia.atrasado@teste.local', 'Presidência Fictícia de Fevereiro')
    await darPerfil(db, presidencia, 'presidencia')
    await gerarAvisos('2027-02-10')
    const pessoa = (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [presidencia])).id
    const aviso = await avisoDe(pessoa, 'revisar-perfis:%')
    assert.ok(aviso, 'o lembrete nasceu')
    assert.equal(aviso.quando.toISOString(), await oitoHorasDe('2027-02-10'))
  })
})
