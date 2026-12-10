// Onda 1, entrega 2 (plano aprovado pelo presidente em 07/12/2026): os prazos da regularização das igrejas provados na
// virada do ano, com as datas de verdade de 2026/2027 (31/12 → 01/01 → 31/01 → 01/02):
//
//   * a suspensão no vencimento, com os 30 dias para mandar antes do bloqueio do perfil;
//   * a tolerância do alvará do ano até 31/01 (20261126150000_regras_regularizacao.sql);
//   * os 30 dias do documento que faltou na ativação, sem suspender (a regra 1);
//   * o I-2 do portão das regras (27/11/2026; "corrigir antes de 02/01/2027"): o documento mandado dentro do prazo e
//     ainda na conferência não suspende; recusado depois do prazo, a igreja ganha 7 dias contados da recusa, sem
//     ficar suspensa (a tela aprovada minha-igreja-prazos: "recusou em 08/01, mande de novo até 15/01; suspensa em
//     16/01"). Os 7 dias são recusa + 7 (o banco dava recusa + 6);
//   * os avisos de 60 e 30 dias antes e o da igreja suspensa (interno.gerar_avisos_do_dia, num dia simulado);
//   * a revisão dos perfis dados à mão em 31/01/2027 (20261127160000_perfis_dados_a_mao.sql): a presidência é lembrada.
//
// Os documentos são gravados direto, pelo dono do banco, com as datas que o cenário pede. Dados de mentira.
// Rodar: npm test

import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import type { PGlite } from '@electric-sql/pglite'
import { como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

type Situacao = {
  situacao: string
  vencidos: string[]
  nunca_vieram: string[]
  pendencias: string[]
  pendencias_ate: string | null
  suspensa_desde: string | null
  prazo_ate: string | null
  perfil_bloqueado: boolean
  alvara_ate: string | null
  mandato_ate: string | null
}

const TODOS = ['estatuto', 'cartao_cnpj', 'ata_diretoria', 'alvara'] as const
type Tipo = (typeof TODOS)[number]

describe('Os prazos da regularização na virada de 2026 para 2027 (Onda 1, entrega 2)', () => {
  let db: PGlite
  let presidencia: string
  let igrejas = 0

  const um = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]
  const situacao = async (igreja: string, dia: string) =>
    (await um<{ s: Situacao }>('select interno.situacao_igreja($1, $2::date) as s', [igreja, dia])).s

  /** A igreja completa, ativada no dia dado, com os documentos conferidos que o cenário pede (o resto, nunca veio). */
  async function igreja(ativada: string, conferidos: Partial<Record<Tipo, string | null>>) {
    const id = (
      await um<{ id: string }>(
        "insert into public.igrejas (nome, natureza_juridica, ativada_em) values ($1, 'organizacao_religiosa', $2::date) returning id",
        [`Igreja Fictícia da Virada ${++igrejas}`, ativada],
      )
    ).id
    for (const [tipo, ate] of Object.entries(conferidos)) {
      await documento(id, tipo as Tipo, 'conferido', { criado: '2025-01-10 10:00', conferido: '2025-01-11 10:00', ate: ate ?? null })
    }
    return id
  }

  /** Um documento da igreja com as datas do cenário (criado_em = quando foi mandado; conferido_em = a resposta). */
  async function documento(
    igrejaId: string,
    tipo: Tipo,
    situacaoDoc: 'pendente' | 'conferido' | 'recusado',
    o: { criado: string; conferido?: string; de?: string | null; ate?: string | null },
  ) {
    return (
      await um<{ id: string }>(
        `insert into public.igreja_documentos
           (igreja_id, tipo, arquivo_caminho, situacao, valido_de, valido_ate, natureza, motivo_recusa, criado_em, conferido_em)
         values ($1::uuid, $2::public.tipo_documento_igreja, $1::text || '/virada-' || gen_random_uuid() || '.pdf',
                 $3::public.situacao_documento_igreja, $4::date, $5::date,
                 case when $2 = 'cartao_cnpj' then 'organizacao_religiosa' end,
                 case when $3 = 'recusado' then 'Ilegível (teste)' end,
                 ($6::timestamp at time zone 'America/Belem'), ($7::timestamp at time zone 'America/Belem'))
         returning id`,
        [igrejaId, tipo, situacaoDoc, o.de ?? null, o.ate ?? null, o.criado, o.conferido ?? null],
      )
    ).id
  }

  /** O pastor presidente (associado ativo, com login) da igreja. */
  async function pastor(igrejaId: string) {
    const usuario = await criarUsuario(db, `pastor.virada.${igrejaId.slice(0, 8)}@teste.local`, 'Pastor Fictício da Virada')
    const p = (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [usuario])).id
    await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [p])
    await db.query('insert into public.vinculos_igreja (pessoa_id, igreja_id, pastor_presidente) values ($1, $2, true)', [p, igrejaId])
    return p
  }

  const avisosDe = async (pessoa: string) =>
    (
      await db.query<{ titulo: string; texto: string; chave: string; urgente: boolean }>(
        'select titulo, texto, chave, urgente from public.notificacoes where pessoa_id = $1 order by quando, chave',
        [pessoa],
      )
    ).rows
  const gerarAvisos = (dia: string) => db.query('select interno.gerar_avisos_do_dia_em($1::date, true)', [dia])

  before(async () => {
    db = await criarBanco()
    // aqui as igrejas nascem com a ativação que o cenário dá (o ambiente dos testes antigos põe um dia que não chega)
    await db.exec('alter table public.igrejas alter column ativada_em drop default')
    presidencia = await criarUsuario(db, 'presidencia.virada@teste.local', 'Presidência da Virada')
    await darPerfil(db, presidencia, 'presidencia')
  })

  describe('o alvará do ano (vale até 31/12/2026): a tolerância até 31/01', () => {
    let g: string
    before(async () => {
      g = await igreja('2025-01-01', { estatuto: null, cartao_cnpj: null, ata_diretoria: '2029-12-31', alvara: '2026-12-31' })
    })

    it('31/12/2026: regular, com o alvará valendo até o dia', async () => {
      const s = await situacao(g, '2026-12-31')
      assert.equal(s.situacao, 'regular')
      assert.equal(s.alvara_ate, '2026-12-31')
      assert.deepEqual(s.pendencias, [])
    })

    it('01/01/2027 e 31/01/2027: regular, com o alvará faltando até 31/01 (sem suspender)', async () => {
      for (const dia of ['2027-01-01', '2027-01-31']) {
        const s = await situacao(g, dia)
        assert.equal(s.situacao, 'regular', dia)
        assert.deepEqual(s.pendencias, ['alvara'], dia)
        assert.equal(s.pendencias_ate, '2027-01-31', dia)
        assert.equal(s.perfil_bloqueado, false, dia)
      }
    })

    it('01/02/2027: suspensa, com os 30 dias para mandar (até 02/03/2027); o perfil é bloqueado em 03/03/2027', async () => {
      const s = await situacao(g, '2027-02-01')
      assert.equal(s.situacao, 'suspensa')
      assert.deepEqual(s.vencidos, ['alvara'])
      assert.equal(s.suspensa_desde, '2027-02-01')
      assert.equal(s.prazo_ate, '2027-03-02')
      assert.equal(s.perfil_bloqueado, false)
      assert.equal((await situacao(g, '2027-03-02')).perfil_bloqueado, false)
      assert.equal((await situacao(g, '2027-03-03')).perfil_bloqueado, true)
    })
  })

  describe('o alvará novo do ano, mandado dentro da tolerância', () => {
    it('mandado em 20/01/2027 e ainda na conferência em 01/02: a igreja não fica suspensa', async () => {
      const g = await igreja('2025-01-01', { estatuto: null, cartao_cnpj: null, ata_diretoria: '2029-12-31', alvara: '2026-12-31' })
      await documento(g, 'alvara', 'pendente', { criado: '2027-01-20 09:00', de: '2027-01-01', ate: '2027-12-31' })
      const s = await situacao(g, '2027-02-10')
      assert.equal(s.situacao, 'regular')
      assert.deepEqual(s.pendencias, ['alvara'])
      assert.equal(s.pendencias_ate, null)
    })

    it('conferido em 05/02/2027: regular, com o alvará até 31/12/2027', async () => {
      const g = await igreja('2025-01-01', { estatuto: null, cartao_cnpj: null, ata_diretoria: '2029-12-31', alvara: '2026-12-31' })
      await documento(g, 'alvara', 'conferido', { criado: '2027-01-20 09:00', conferido: '2027-02-05 10:00', de: '2027-01-01', ate: '2027-12-31' })
      const s = await situacao(g, '2027-02-10')
      assert.equal(s.situacao, 'regular')
      assert.equal(s.alvara_ate, '2027-12-31')
    })

    it('recusado em 05/02/2027 (depois de 31/01): 7 dias contados da recusa, regular até 12/02, suspensa em 13/02', async () => {
      const g = await igreja('2025-01-01', { estatuto: null, cartao_cnpj: null, ata_diretoria: '2029-12-31', alvara: '2026-12-31' })
      await documento(g, 'alvara', 'recusado', { criado: '2027-01-20 09:00', conferido: '2027-02-05 10:00', de: '2027-01-01', ate: '2027-12-31' })
      let s = await situacao(g, '2027-02-12')
      assert.equal(s.situacao, 'regular')
      assert.deepEqual(s.pendencias, ['alvara'])
      assert.equal(s.pendencias_ate, '2027-02-12')
      s = await situacao(g, '2027-02-13')
      assert.equal(s.situacao, 'suspensa')
      assert.equal(s.suspensa_desde, '2027-02-13')
      assert.equal(s.prazo_ate, '2027-03-14')
    })

    it('recusado ainda dentro da tolerância (em 25/01): os 7 dias não se somam ao 31/01; suspensa em 01/02', async () => {
      const g = await igreja('2025-01-01', { estatuto: null, cartao_cnpj: null, ata_diretoria: '2029-12-31', alvara: '2026-12-31' })
      await documento(g, 'alvara', 'recusado', { criado: '2027-01-20 09:00', conferido: '2027-01-25 10:00', de: '2027-01-01', ate: '2027-12-31' })
      const s = await situacao(g, '2027-02-01')
      assert.equal(s.situacao, 'suspensa')
      assert.equal(s.suspensa_desde, '2027-02-01')
    })

    it('mandado em 05/02 (depois de 31/01) e ainda na conferência: suspensa desde 01/02, mas o perfil não é bloqueado', async () => {
      const g = await igreja('2025-01-01', { estatuto: null, cartao_cnpj: null, ata_diretoria: '2029-12-31', alvara: '2026-12-31' })
      await documento(g, 'alvara', 'pendente', { criado: '2027-02-05 09:00', de: '2027-01-01', ate: '2027-12-31' })
      const s = await situacao(g, '2027-03-10')
      assert.equal(s.situacao, 'suspensa')
      assert.equal(s.suspensa_desde, '2027-02-01')
      assert.equal(s.perfil_bloqueado, false)
    })

    it('o alvará de 2027 mandado e conferido em dezembro (antecipado) entra sozinho em 01/01, sem nenhum dia de falta', async () => {
      const g = await igreja('2025-01-01', { estatuto: null, cartao_cnpj: null, ata_diretoria: '2029-12-31', alvara: '2026-12-31' })
      await documento(g, 'alvara', 'conferido', { criado: '2026-12-10 09:00', conferido: '2026-12-11 10:00', de: '2027-01-01', ate: '2027-12-31' })
      for (const dia of ['2027-01-01', '2027-02-01']) {
        const s = await situacao(g, dia)
        assert.equal(s.situacao, 'regular', dia)
        assert.deepEqual(s.pendencias, [], dia)
        assert.equal(s.alvara_ate, '2027-12-31', dia)
      }
    })
  })

  describe('o documento que faltou na ativação (a regra 1): 30 dias, na virada', () => {
    it('ativada em 03/12/2026 sem o alvará: regular até 01/01/2027; suspensa em 02/01; perfil bloqueado em 01/02', async () => {
      const g = await igreja('2026-12-03', { estatuto: null, cartao_cnpj: null, ata_diretoria: '2029-12-31' })
      let s = await situacao(g, '2027-01-01')
      assert.equal(s.situacao, 'regular')
      assert.deepEqual(s.pendencias, ['alvara'])
      assert.equal(s.pendencias_ate, '2027-01-01')
      s = await situacao(g, '2027-01-02')
      assert.equal(s.situacao, 'suspensa')
      assert.deepEqual(s.nunca_vieram, ['alvara'])
      assert.equal(s.suspensa_desde, '2027-01-02')
      assert.equal(s.prazo_ate, '2027-01-31')
      assert.equal((await situacao(g, '2027-01-31')).perfil_bloqueado, false)
      assert.equal((await situacao(g, '2027-02-01')).perfil_bloqueado, true)
    })

    it('I-2: mandado em 20/12/2026 (dentro dos 30 dias) e ainda na conferência em 02/01: a igreja NÃO fica suspensa', async () => {
      const g = await igreja('2026-12-03', { estatuto: null, cartao_cnpj: null, ata_diretoria: '2029-12-31' })
      await documento(g, 'alvara', 'pendente', { criado: '2026-12-20 09:00', de: '2026-01-01', ate: '2026-12-31' })
      for (const dia of ['2027-01-02', '2027-02-15']) {
        const s = await situacao(g, dia)
        assert.equal(s.situacao, 'regular', dia)
        assert.deepEqual(s.pendencias, ['alvara'], dia)
        assert.equal(s.pendencias_ate, null, dia)
        assert.equal(s.perfil_bloqueado, false, dia)
      }
    })

    it('I-2: os quatro documentos mandados antes da ativação e ainda na fila não suspendem no 31º dia', async () => {
      const g = await igreja('2026-12-03', {})
      for (const tipo of TODOS) await documento(g, tipo, 'pendente', { criado: '2026-12-01 09:00', ate: tipo === 'alvara' ? '2026-12-31' : null })
      const s = await situacao(g, '2027-01-02')
      assert.equal(s.situacao, 'regular')
      assert.deepEqual(s.vencidos, [])
    })

    it('I-2, a tela aprovada: mandado em 04/01 (o prazo era 06/01), recusado em 08/01 → regular até 15/01, suspensa em 16/01', async () => {
      const g = await igreja('2026-12-08', { estatuto: null, cartao_cnpj: null, ata_diretoria: '2029-12-31' })
      assert.equal((await situacao(g, '2027-01-06')).pendencias_ate, '2027-01-06')
      await documento(g, 'alvara', 'recusado', { criado: '2027-01-04 09:00', conferido: '2027-01-08 10:00', de: '2027-01-01', ate: '2027-12-31' })
      let s = await situacao(g, '2027-01-08')
      assert.equal(s.situacao, 'regular')
      assert.equal(s.pendencias_ate, '2027-01-15')
      s = await situacao(g, '2027-01-15')
      assert.equal(s.situacao, 'regular')
      s = await situacao(g, '2027-01-16')
      assert.equal(s.situacao, 'suspensa')
      assert.equal(s.suspensa_desde, '2027-01-16')
      // e então os 30 dias de sempre para mandar, antes do bloqueio do perfil
      assert.equal(s.prazo_ate, '2027-02-14')
      assert.equal((await situacao(g, '2027-02-15')).perfil_bloqueado, true)
    })

    /** A igreja do exemplo da tela (ativada em 08/12/2026, prazo até 06/01), com o alvará mandado em 04/01 e recusado em 08/01. */
    async function igrejaDaTela() {
      const g = await igreja('2026-12-08', { estatuto: null, cartao_cnpj: null, ata_diretoria: '2029-12-31' })
      await documento(g, 'alvara', 'recusado', { criado: '2027-01-04 09:00', conferido: '2027-01-08 10:00', de: '2027-01-01', ate: '2027-12-31' })
      return g
    }

    it('mandado de novo em 12/01 (nos 7 dias) e ainda na conferência em 16/01: não suspende', async () => {
      const g = await igrejaDaTela()
      await documento(g, 'alvara', 'pendente', { criado: '2027-01-12 09:00', de: '2027-01-01', ate: '2027-12-31' })
      const s = await situacao(g, '2027-01-20')
      assert.equal(s.situacao, 'regular')
      assert.deepEqual(s.pendencias, ['alvara'])
      assert.equal(s.pendencias_ate, null)
    })

    it('mandado de novo em 12/01 e recusado em 20/01 (depois dos 7 dias): mais 7 dias, até 27/01; suspensa em 28/01', async () => {
      const g = await igrejaDaTela()
      await documento(g, 'alvara', 'recusado', { criado: '2027-01-12 09:00', conferido: '2027-01-20 10:00', de: '2027-01-01', ate: '2027-12-31' })
      const s = await situacao(g, '2027-01-27')
      assert.equal(s.situacao, 'regular')
      assert.equal(s.pendencias_ate, '2027-01-27')
      assert.equal((await situacao(g, '2027-01-28')).suspensa_desde, '2027-01-28')
    })

    it('mandado de novo em 12/01 e recusado em 14/01 (ainda nos 7 dias): vale o 15/01; suspensa em 16/01', async () => {
      const g = await igrejaDaTela()
      await documento(g, 'alvara', 'recusado', { criado: '2027-01-12 09:00', conferido: '2027-01-14 10:00', de: '2027-01-01', ate: '2027-12-31' })
      assert.equal((await situacao(g, '2027-01-15')).situacao, 'regular')
      assert.equal((await situacao(g, '2027-01-16')).suspensa_desde, '2027-01-16')
    })

    it('mandado de novo em 16/01 (depois dos 7 dias) e ainda na conferência: suspensa desde 16/01', async () => {
      const g = await igrejaDaTela()
      await documento(g, 'alvara', 'pendente', { criado: '2027-01-16 09:00', de: '2027-01-01', ate: '2027-12-31' })
      const s = await situacao(g, '2027-01-20')
      assert.equal(s.situacao, 'suspensa')
      assert.equal(s.suspensa_desde, '2027-01-16')
      assert.equal(s.perfil_bloqueado, false)
    })

    it('recusado ainda dentro do prazo (em 05/01): vale o prazo de sempre, suspensa em 07/01', async () => {
      const g = await igreja('2026-12-08', { estatuto: null, cartao_cnpj: null, ata_diretoria: '2029-12-31' })
      await documento(g, 'alvara', 'recusado', { criado: '2027-01-04 09:00', conferido: '2027-01-05 10:00', de: '2027-01-01', ate: '2027-12-31' })
      const s = await situacao(g, '2027-01-07')
      assert.equal(s.situacao, 'suspensa')
      assert.equal(s.suspensa_desde, '2027-01-07')
    })

    it('mandado depois do prazo (em 07/01) e ainda na conferência: suspensa desde 07/01, sem bloquear o perfil', async () => {
      const g = await igreja('2026-12-08', { estatuto: null, cartao_cnpj: null, ata_diretoria: '2029-12-31' })
      await documento(g, 'alvara', 'pendente', { criado: '2027-01-07 09:00', de: '2027-01-01', ate: '2027-12-31' })
      const s = await situacao(g, '2027-03-01')
      assert.equal(s.situacao, 'suspensa')
      assert.equal(s.suspensa_desde, '2027-01-07')
      assert.equal(s.perfil_bloqueado, false)
    })
  })

  describe('o documento que venceu (a ata da diretoria até 31/12/2026, sem tolerância)', () => {
    let g: string
    before(async () => {
      g = await igreja('2025-01-01', { estatuto: null, cartao_cnpj: null, ata_diretoria: '2026-12-31', alvara: '2027-12-31' })
    })

    it('01/01/2027: suspensa no dia seguinte ao vencimento, com os 30 dias para mandar (até 30/01)', async () => {
      const s = await situacao(g, '2027-01-01')
      assert.equal(s.situacao, 'suspensa')
      assert.deepEqual(s.vencidos, ['ata_diretoria'])
      assert.equal(s.suspensa_desde, '2027-01-01')
      assert.equal(s.prazo_ate, '2027-01-30')
      assert.equal((await situacao(g, '2027-01-31')).perfil_bloqueado, true)
    })

    it('a ata nova mandada em 25/01 (no prazo) e recusada em 02/02: 7 dias contados da recusa (até 09/02); bloqueio em 10/02', async () => {
      const h = await igreja('2025-01-01', { estatuto: null, cartao_cnpj: null, ata_diretoria: '2026-12-31', alvara: '2027-12-31' })
      await documento(h, 'ata_diretoria', 'recusado', { criado: '2027-01-25 09:00', conferido: '2027-02-02 10:00', de: '2027-01-01', ate: '2030-12-31' })
      const s = await situacao(h, '2027-02-02')
      assert.equal(s.situacao, 'suspensa')
      assert.equal(s.prazo_ate, '2027-02-09')
      assert.equal(s.perfil_bloqueado, false)
      assert.equal((await situacao(h, '2027-02-09')).perfil_bloqueado, false)
      assert.equal((await situacao(h, '2027-02-10')).perfil_bloqueado, true)
    })

    it('mandada de novo em 05/02 (nos 7 dias) e recusada em 12/02: mais 7 dias (até 19/02); bloqueio em 20/02', async () => {
      const h = await igreja('2025-01-01', { estatuto: null, cartao_cnpj: null, ata_diretoria: '2026-12-31', alvara: '2027-12-31' })
      await documento(h, 'ata_diretoria', 'recusado', { criado: '2027-01-25 09:00', conferido: '2027-02-02 10:00', de: '2027-01-01', ate: '2030-12-31' })
      await documento(h, 'ata_diretoria', 'recusado', { criado: '2027-02-05 09:00', conferido: '2027-02-12 10:00', de: '2027-01-01', ate: '2030-12-31' })
      const s = await situacao(h, '2027-02-12')
      assert.equal(s.prazo_ate, '2027-02-19')
      assert.equal((await situacao(h, '2027-02-19')).perfil_bloqueado, false)
      assert.equal((await situacao(h, '2027-02-20')).perfil_bloqueado, true)
    })
  })

  describe('os avisos do dia (num dia simulado)', () => {
    let g: string
    let p: string
    before(async () => {
      g = await igreja('2025-01-01', { estatuto: null, cartao_cnpj: null, ata_diretoria: '2029-12-31', alvara: '2026-12-31' })
      p = await pastor(g)
    })

    it('31/10/2026 (61 dias antes): nada; 01/11/2026: o aviso de 60 dias; 01/12/2026: o de 30 dias, cada um uma vez', async () => {
      await gerarAvisos('2026-10-31')
      assert.deepEqual(await avisosDe(p), [])
      await gerarAvisos('2026-11-01')
      await gerarAvisos('2026-11-02')
      let lista = await avisosDe(p)
      assert.equal(lista.length, 1, JSON.stringify(lista))
      assert.equal(lista[0].titulo, 'Alvará vence em 60 dias')
      assert.match(lista[0].chave, /:alvara:2026-12-31:60$/)
      await gerarAvisos('2026-12-01')
      await gerarAvisos('2026-12-15')
      lista = await avisosDe(p)
      assert.equal(lista.length, 2, JSON.stringify(lista))
      assert.equal(lista[1].titulo, 'Alvará vence em 30 dias')
    })

    it('01/01/2027 (na tolerância): o aviso de que o prazo do alvará acaba em 31/01', async () => {
      await gerarAvisos('2027-01-01')
      const ultimo = (await avisosDe(p)).at(-1)
      assert.ok(ultimo)
      assert.equal(ultimo.titulo, 'Alvará: o prazo acaba em 30 dias')
      assert.match(ultimo.texto, /até 31\/01\/2027/)
    })

    it('01/02/2027: o aviso urgente da igreja suspensa, com o último dia para mandar (02/03/2027)', async () => {
      await gerarAvisos('2027-02-01')
      const ultimo = (await avisosDe(p)).at(-1)
      assert.ok(ultimo)
      assert.equal(ultimo.titulo, 'A igreja está suspensa')
      assert.equal(ultimo.urgente, true)
      assert.match(ultimo.texto, /até 02\/03\/2027/)
    })
  })

  describe('a revisão dos perfis dados à mão em 31/01/2027', () => {
    const lembretes = async (usuario: string) =>
      (
        await db.query<{ titulo: string; texto: string; link: string; tipo: string }>(
          `select titulo, texto, link, tipo from public.notificacoes
            where pessoa_id = (select id from public.pessoas where usuario_id = $1) and chave like 'revisar-perfis:%'`,
          [usuario],
        )
      ).rows

    it('em 30/01/2027 ainda não; em 31/01/2027 a presidência é lembrada, uma vez, com o link dos Perfis de acesso', async () => {
      // pessoas novas: os avisos do bloco de cima já passaram por 01/02/2027
      const vice = await criarUsuario(db, 'vice.virada@teste.local', 'Vice-presidência da Virada')
      await darPerfil(db, vice, 'presidencia')
      const tesouraria = await criarUsuario(db, 'tesouraria.virada@teste.local', 'Tesouraria da Virada')
      await darPerfil(db, tesouraria, 'tesouraria')
      await gerarAvisos('2027-01-30')
      assert.deepEqual(await lembretes(vice), [])
      await gerarAvisos('2027-01-31')
      await gerarAvisos('2027-02-01')
      const lista = await lembretes(vice)
      assert.equal(lista.length, 1, JSON.stringify(lista))
      assert.equal(lista[0].link, '/acessos')
      assert.equal(lista[0].tipo, 'recado')
      assert.match(lista[0].texto, /perfis de acesso dados à mão/)
      assert.equal((await lembretes(presidencia)).length, 1)
      assert.deepEqual(await lembretes(tesouraria), [])
    })

    it('passado fevereiro, quem recebe a presidência depois já não é lembrado', async () => {
      const nova = await criarUsuario(db, 'presidencia.marco@teste.local', 'Presidência de Março')
      await darPerfil(db, nova, 'presidencia')
      await gerarAvisos('2027-03-01')
      assert.deepEqual(await lembretes(nova), [])
      await gerarAvisos('2027-02-28')
      assert.equal((await lembretes(nova)).length, 1)
    })
  })

  describe('a rotina de sempre (interno.gerar_avisos_do_dia) usa o dia de hoje', () => {
    it('gera para hoje e marca o dia; no mesmo dia, sem forçar, não gera de novo', async () => {
      await db.query('select interno.gerar_avisos_do_dia(true)')
      const dia = await um<{ ultimo: string; hoje: string }>(
        'select ultimo_dia_gerado::text as ultimo, current_date::text as hoje from public.config_notificacoes where id',
      )
      assert.equal(dia.ultimo, dia.hoje)
      assert.equal((await um<{ n: number }>('select interno.gerar_avisos_do_dia() as n')).n, 0)
      await assert.rejects(db.query('select interno.gerar_avisos_do_dia_em(null)'), /Falta o dia/)
    })

    it('ninguém de fora chama as funções novas (nem a presidência, nem o anônimo)', async () => {
      const g = await igreja('2025-01-01', {})
      for (const quem of [presidencia, null]) {
        await assert.rejects(
          como(db, quem, () => db.query("select interno.gerar_avisos_do_dia_em('2027-01-31', true)")),
          erroComCodigo('42501'),
        )
        await assert.rejects(
          como(db, quem, () => db.query("select interno.prazo_depois_das_recusas($1, 'alvara', '2027-01-31', 7)", [g])),
          erroComCodigo('42501'),
        )
      }
    })
  })
})
