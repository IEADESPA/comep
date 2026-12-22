// Desempenho (28/11/2026, com olho na reunião de 03/12, quando os ministros se cadastram ao vivo): as chamadas lentas
// ocupam as conexões do banco, e as outras esperam na fila. O resultado de cada função tem de continuar o MESMO.
//   1. O sino (minhas_notificacoes), em TODA página de quem tem login, chamava interno.gerar_avisos_do_dia(), que pega
//      uma trava do banco inteiro ANTES de ver se os avisos do dia já foram gerados. Agora ele só tenta gerar quando o
//      dia não foi gerado, e sem esperar a trava (pg_try_advisory_xact_lock).
//   2. A situação das igrejas chamava interno.esta_em_dia para cada vínculo atual, antes de saber se o associado estava
//      ativo; agora só para os ministros ativos, com as mesmas linhas e os mesmos números.
//   3. O número dos pedidos de associação para analisar (o do menu e o do Início) baixava a lista inteira; agora o banco
//      conta (o número na tela é conferido em testes/e2e/menu-modulo.spec.ts).
// Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { aplicarMigracao, como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

type Minhas = { itens: { id: string }[]; nao_lidas: number }

/**
 * O que o "create or replace" tem de manter de cada função: quem executa (security definer), o search_path vazio, a
 * volatilidade, o dono, as permissões e o que ela devolve.
 */
const atributos = async (db: PGlite, funcao: string) =>
  (
    await db.query<{ config: string[] | null }>(
      `select p.prosecdef as definer, p.provolatile as volatil, p.proparallel as paralelo, p.proconfig as config,
              p.proacl::text as acesso, pg_get_userbyid(p.proowner) as dono, pg_get_function_result(p.oid) as devolve
       from pg_proc p where p.oid = $1::regprocedure`,
      [funcao],
    )
  ).rows[0]

/** Quem gera o dia pega duas: a dos avisos e, desde a 20261223161000 (#102), a dos perfis de acesso, que também vencem na rotina. */
const TRAVAS_DA_GERACAO = 2

describe('Desempenho — o sino não pega a trava dos avisos do dia quando o dia já foi gerado', () => {
  let db: PGlite
  let ministro: string

  /** O sino numa transação, como o PostgREST faz: devolve o resultado e quantas travas de aviso ficaram com ela. */
  const sino = (quem: string) =>
    como(db, quem, async () => {
      await db.exec('begin')
      try {
        const r = await db.query<{ r: Minhas }>('select public.minhas_notificacoes(30) as r')
        const t = await db.query<{ n: number }>(
          "select count(*)::int as n from pg_locks where locktype = 'advisory' and pid = pg_backend_pid()",
        )
        return { minhas: r.rows[0].r, travas: t.rows[0].n }
      } finally {
        await db.exec('commit')
      }
    })
  const diaGerado = async () =>
    (await db.query<{ d: string | null }>("select to_char(ultimo_dia_gerado, 'YYYY-MM-DD') as d from public.config_notificacoes where id")).rows[0].d
  const hoje = async () => (await db.query<{ d: string }>("select to_char(current_date, 'YYYY-MM-DD') as d")).rows[0].d

  before(async () => {
    db = await criarBanco()
    ministro = await criarUsuario(db, 'ministro.sino@teste.local', 'Ministro do Sino')
  })

  it('a primeira chamada do dia gera os avisos (com a trava) e marca o dia', async () => {
    await db.exec('update public.config_notificacoes set ultimo_dia_gerado = null where id')
    const r = await sino(ministro)
    assert.equal(r.travas, TRAVAS_DA_GERACAO)
    assert.equal(await diaGerado(), await hoje())
  })

  it('as chamadas seguintes do mesmo dia não pegam a trava e devolvem o mesmo', async () => {
    const primeira = await sino(ministro)
    const segunda = await sino(ministro)
    assert.equal(primeira.travas, 0)
    assert.equal(segunda.travas, 0)
    assert.deepEqual(segunda.minhas, primeira.minhas)
    assert.equal(await diaGerado(), await hoje())
  })

  it('no dia seguinte (o dia gerado ficou para trás), a primeira chamada gera de novo, com a trava', async () => {
    await db.exec("update public.config_notificacoes set ultimo_dia_gerado = current_date - 1 where id")
    const r = await sino(ministro)
    assert.equal(r.travas, TRAVAS_DA_GERACAO)
    assert.equal(await diaGerado(), await hoje())
  })

  it('o dia marcado no futuro não conta como gerado: a primeira chamada gera, com a trava, e marca o dia de hoje', async () => {
    // a geração só pula o dia IGUAL ao de hoje; o sino tem de pensar do mesmo jeito
    await db.exec("update public.config_notificacoes set ultimo_dia_gerado = current_date + 1 where id")
    const r = await sino(ministro)
    assert.equal(r.travas, TRAVAS_DA_GERACAO)
    assert.equal(await diaGerado(), await hoje())
  })

  it('quem não tem cadastro continua sem avisos e sem trava', async () => {
    const semCadastro = '00000000-0000-4000-8000-00000000abcd'
    const r = await sino(semCadastro)
    // desde a 20261214130000 (#143), com a chegada nula: a resposta tem a mesma forma para todos
    assert.deepEqual(r.minhas, { itens: [], nao_lidas: 0, ultima_chegada: null })
    assert.equal(r.travas, 0)
  })

  // O banco de teste local tem uma conexão só (e a mesma conexão pega a própria trava de novo): a espera entre duas
  // conexões não se mede aqui. Esta guarda impede que a espera volte; a prova com duas conexões é no comep-teste.
  it('o sino só TENTA a trava (não espera quem estiver gerando); a geração continua com a trava que espera', async () => {
    const fonte = async (funcao: string) =>
      (await db.query<{ f: string }>(`select pg_get_functiondef('${funcao}'::regprocedure) as f`)).rows[0].f
    const sinoFonte = await fonte('interno.minhas_notificacoes(integer)')
    assert.match(sinoFonte, /pg_try_advisory_xact_lock\(hashtext\('comep: avisos do dia'\)\)/)
    assert.doesNotMatch(sinoFonte, /[^_]pg_advisory_xact_lock\(/)
    // a geração sem forçar: com a trava, ela confere o dia de novo (se outro gerou entre a primeira conferência e a
    // trava, não gera em dobro)
    assert.match(sinoFonte, /perform interno\.gerar_avisos_do_dia\(\);/)
    // desde a Onda 1 (07/12/2026), a geração do dia chama a que recebe o dia (para o teste simular a virada do ano), e
    // a trava que espera mora nela
    assert.match(await fonte('interno.gerar_avisos_do_dia(boolean)'), /select interno\.gerar_avisos_do_dia_em\(current_date, p_forcar\);/)
    assert.match(await fonte('interno.gerar_avisos_do_dia_em(date,boolean)'), /[^_]pg_advisory_xact_lock\(hashtext\('comep: avisos do dia'\)\)/)
  })
})

describe('Desempenho — o sino devolve o mesmo de antes: os itens, o limite e as não lidas', () => {
  let db: PGlite
  let ministro: string

  const LIMITES = [null, 0, -5, 1, 7, 30, 100, 5000]
  const sino = (limite: number | null) =>
    como(db, ministro, async () =>
      (await db.query<{ r: Minhas }>('select public.minhas_notificacoes($1::integer) as r', [limite])).rows[0].r,
    )
  const todos = async () => {
    const r: Minhas[] = []
    for (const limite of LIMITES) r.push(await sino(limite))
    return r
  }

  let antes: Minhas[]
  let atributosAntes: Awaited<ReturnType<typeof atributos>>

  before(async () => {
    db = await criarBanco({ antesDe: '20261128203000' })
    ministro = await criarUsuario(db, 'ministro.limite@teste.local', 'Ministro do Limite')
    const pessoa = (await db.query<{ id: string }>('select id from public.pessoas where usuario_id = $1', [ministro])).rows[0].id
    // o dia já gerado: as duas versões não criam avisos novos no meio da comparação
    await db.exec('update public.config_notificacoes set ultimo_dia_gerado = current_date where id')
    // 120 avisos fictícios, um por minuto: os múltiplos de 10 arquivados (12, entre eles o mais novo), os de 3 lidos.
    // Ficam 108 no sino (mais que o teto de 100) e 72 não lidos.
    await db.query(
      `insert into public.notificacoes (pessoa_id, tipo, titulo, texto, quando, lida_em, arquivado_em)
       select $1, 'recado', 'Aviso fictício ' || n, 'Texto fictício do aviso ' || n, now() - make_interval(mins => n),
              case when n % 3 = 0 then now() end, case when n % 10 = 0 then now() end
       from generate_series(0, 119) n`,
      [pessoa],
    )
    antes = await todos()
    atributosAntes = await atributos(db, 'interno.minhas_notificacoes(integer)')
  })

  it('antes da migração (a base da comparação): no máximo 100 itens, nenhum arquivado, 72 não lidos', async () => {
    const arquivados = new Set(
      (await db.query<{ id: string }>('select id from public.notificacoes where arquivado_em is not null')).rows.map((l) => l.id),
    )
    assert.deepEqual(
      antes.map((r) => r.itens.length),
      [30, 1, 1, 1, 7, 30, 100, 100],
    )
    assert.ok(antes.every((r) => r.itens.every((i) => !arquivados.has(i.id))))
    assert.ok(antes.every((r) => r.nao_lidas === 72))
  })

  it('depois da migração, para cada limite (nulo, zero, negativo, pequeno, o teto e acima dele), o mesmo resultado', async () => {
    await aplicarMigracao(db, '20261128203000')
    const depois = await todos()
    LIMITES.forEach((limite, i) => assert.deepEqual(depois[i], antes[i], `limite ${limite}`))
  })

  it('a função continua com os mesmos atributos (quem executa, o search_path vazio, o dono e as permissões)', async () => {
    const depois = await atributos(db, 'interno.minhas_notificacoes(integer)')
    assert.deepEqual(depois, atributosAntes)
    assert.ok(depois.config?.includes('search_path=""'), `config: ${JSON.stringify(depois.config)}`)
  })
})

describe('Desempenho — a situação das igrejas conta o "em dia" só dos ministros ativos, com o mesmo resultado', () => {
  let db: PGlite
  let presidencia: string
  let tesouraria: string
  let semPerfil: string
  let igrejaA: string
  let igrejaB: string
  let igrejaG: string

  type Linha = {
    igreja_id: string
    situacao: unknown
    ministros: number
    ministros_em_dia: number
    filiais: number
    documentos_pendentes: number
  }
  const situacao = () =>
    como(db, presidencia, async () =>
      (await db.query<Linha>('select * from public.situacao_das_igrejas() order by igreja_id')).rows,
    )
  /**
   * Quantas vezes a situação chamou interno.esta_em_dia: a diferença da contagem das funções antes e depois, na mesma
   * transação (a contagem guarda também as chamadas ainda não registradas das transações anteriores).
   */
  const chamadasDoEmDia = async () => {
    const contagem = async () =>
      (
        await db.query<{ n: number }>(
          "select coalesce(pg_stat_get_xact_function_calls('interno.esta_em_dia(uuid)'::regprocedure), 0)::int as n",
        )
      ).rows[0].n
    await db.exec("begin; set local track_functions = 'all'")
    try {
      const inicio = await contagem()
      await situacao()
      return (await contagem()) - inicio
    } finally {
      await db.exec('rollback')
    }
  }
  const um = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]

  let antes: Linha[]
  let chamadasAntes: number
  let atributosAntes: Awaited<ReturnType<typeof atributos>>

  before(async () => {
    db = await criarBanco({ antesDe: '20261128203000' })
    presidencia = await criarUsuario(db, 'presidencia.desempenho@teste.local', 'Presidência de Teste')
    await darPerfil(db, presidencia, 'presidencia')
    tesouraria = await criarUsuario(db, 'tesouraria.desempenho@teste.local', 'Tesouraria de Teste')
    await darPerfil(db, tesouraria, 'tesouraria')
    semPerfil = await criarUsuario(db, 'sem.perfil.desempenho@teste.local', 'Ministro Sem Perfil')
    igrejaA = (await um<{ id: string }>("insert into public.igrejas (nome) values ('Igreja Fictícia Alfa') returning id")).id
    igrejaB = (await um<{ id: string }>("insert into public.igrejas (nome) values ('Igreja Fictícia Beta') returning id")).id
    // a Gama não tem ministro nenhum: tem de continuar na lista, com zero
    igrejaG = (await um<{ id: string }>("insert into public.igrejas (nome) values ('Igreja Fictícia Gama') returning id")).id
    await db.query("insert into public.igrejas (nome, arquivado_em) values ('Igreja Fictícia Arquivada', now())")

    // Ministros fictícios. Na Alfa: 1 em dia; 2 com a mensalidade vencida e aberta; 3 vencida, mas informada antes do
    // vencimento (em dia); 4 desligado; 5 com o associado arquivado; 6 com o vínculo encerrado; 7 com o vínculo
    // arquivado. Na Beta: 8, vencida e aberta.
    const ministro: Record<number, string> = {}
    for (let n = 1; n <= 8; n++) {
      ministro[n] = (await um<{ id: string }>('insert into public.pessoas (nome) values ($1) returning id', [`Ministro Fictício ${n}`])).id
      const situacaoDoAssociado = n === 4 ? 'desligado' : 'ativo'
      await db.query(
        `insert into public.associados (pessoa_id, forma_admissao, admitido_em, situacao, arquivado_em)
         values ($1, 'cadastro_inicial', '2021-06-01', $2::public.situacao_associado, $3)`,
        [ministro[n], situacaoDoAssociado, n === 5 ? new Date().toISOString() : null],
      )
      await db.query('insert into public.vinculos_igreja (pessoa_id, igreja_id, fim, arquivado_em) values ($1, $2, $3, $4)', [
        ministro[n],
        n === 8 ? igrejaB : igrejaA,
        n === 6 ? '2025-01-01' : null,
        n === 7 ? new Date().toISOString() : null,
      ])
    }
    const cobranca = async (pessoa: string) =>
      (
        await um<{ id: string }>(
          `insert into public.cobrancas (pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor)
           values ($1, interno.exercicio_de('2026-01-01'), 'mensal', '2026-01-01', '2026-01-10', 'nao_presidente', 20) returning id`,
          [pessoa],
        )
      ).id
    for (const n of [2, 3, 8]) {
      const c = await cobranca(ministro[n])
      if (n === 3) {
        await db.query(
          `insert into public.informes_pagamento (cobranca_id, pessoa_id, data_pagamento, valor, forma, criado_em)
           values ($1, $2, '2026-01-05', 20, 'PIX', '2026-01-05 12:00-03')`,
          [c, ministro[n]],
        )
      }
    }
    await db.query(
      "insert into public.igreja_filiais (igreja_id, tipo, nome) values ($1, 'congregacao', 'Congregação Fictícia'), ($1, 'celula', 'Célula Fictícia')",
      [igrejaA],
    )
    await db.query("update public.igreja_filiais set arquivado_em = now() where nome = 'Célula Fictícia'")
    // os documentos da Alfa: só o primeiro conta como pendente (o segundo está arquivado; os outros, já conferidos)
    await db.query(
      `insert into public.igreja_documentos (igreja_id, tipo, arquivo_caminho, situacao, motivo_recusa, arquivado_em)
       values ($1, 'estatuto', 'teste/estatuto.pdf', 'pendente', null, null),
              ($1, 'estatuto', 'teste/estatuto-antigo.pdf', 'pendente', null, now()),
              ($1, 'cartao_cnpj', 'teste/cnpj.pdf', 'conferido', null, null),
              ($1, 'estatuto', 'teste/estatuto-recusado.pdf', 'recusado', 'Documento fictício ilegível.', null)`,
      [igrejaA],
    )

    antes = await situacao()
    chamadasAntes = await chamadasDoEmDia()
    atributosAntes = await atributos(db, 'interno.situacao_das_igrejas()')
  })

  it('antes da migração (a base da comparação): Alfa com 3 ministros ativos, 2 em dia, 1 filial e 1 documento; Gama com zero', () => {
    const alfa = antes.find((l) => l.igreja_id === igrejaA)
    const beta = antes.find((l) => l.igreja_id === igrejaB)
    const gama = antes.find((l) => l.igreja_id === igrejaG)
    assert.deepEqual(
      { ministros: alfa?.ministros, em_dia: alfa?.ministros_em_dia, filiais: alfa?.filiais, documentos: alfa?.documentos_pendentes },
      { ministros: 3, em_dia: 2, filiais: 1, documentos: 1 },
    )
    assert.deepEqual({ ministros: beta?.ministros, em_dia: beta?.ministros_em_dia }, { ministros: 1, em_dia: 0 })
    assert.deepEqual(
      { ministros: gama?.ministros, em_dia: gama?.ministros_em_dia, filiais: gama?.filiais, documentos: gama?.documentos_pendentes },
      { ministros: 0, em_dia: 0, filiais: 0, documentos: 0 },
    )
    assert.equal(antes.length, 3, 'a igreja arquivada não entra')
  })

  it('depois da migração, as mesmas linhas e os mesmos números', async () => {
    await aplicarMigracao(db, '20261128203000')
    assert.deepEqual(await situacao(), antes)
  })

  it('o "em dia" é calculado só para os ministros ativos com vínculo atual (4), não para cada vínculo atual', async () => {
    const depois = await chamadasDoEmDia()
    assert.equal(depois, 4)
    assert.ok(chamadasAntes > depois, `antes: ${chamadasAntes} chamadas; depois: ${depois}`)
  })

  it('continua só para a secretaria e a presidência: a tesouraria e quem não tem perfil recebem 42501', async () => {
    for (const quem of [tesouraria, semPerfil]) {
      await assert.rejects(
        como(db, quem, () => db.query('select * from public.situacao_das_igrejas()')),
        erroComCodigo('42501'),
      )
    }
  })

  it('a função continua com os mesmos atributos (quem executa, o search_path vazio, o dono e as permissões)', async () => {
    const depois = await atributos(db, 'interno.situacao_das_igrejas()')
    assert.deepEqual(depois, atributosAntes)
    assert.ok(depois.config?.includes('search_path=""'), `config: ${JSON.stringify(depois.config)}`)
  })
})

describe('Desempenho — o número dos pedidos para analisar: a contagem no banco é a mesma da lista de antes', () => {
  let db: PGlite
  const usuario: Record<string, string> = {}

  /** A consulta de contarPedidosParaAnalisar (src/dados/pedidos.ts), como o PostgREST a faz, com as regras de acesso. */
  const contagem = (quem: string) =>
    como(db, quem, async () =>
      (
        await db.query<{ n: number }>(
          "select count(*)::int as n from public.pedidos_associacao where situacao = 'enviado' and arquivado_em is null",
        )
      ).rows[0].n,
    )
  /** O jeito de antes: a lista dos pedidos não arquivados (listarPedidos), filtrada no navegador. */
  const daLista = (quem: string) =>
    como(db, quem, async () =>
      (await db.query<{ situacao: string }>('select situacao from public.pedidos_associacao where arquivado_em is null')).rows.filter(
        (p) => p.situacao === 'enviado',
      ).length,
    )

  before(async () => {
    db = await criarBanco()
    for (const [quem, perfil] of [
      ['presidencia', 'presidencia'],
      ['secretaria', 'secretaria'],
      ['tesouraria', 'tesouraria'],
      ['candidato', null],
      ['semPedido', null],
    ] as const) {
      usuario[quem] = await criarUsuario(db, `${quem.toLowerCase()}.pedidos@teste.local`, `Pessoa Fictícia ${quem}`)
      if (perfil) await darPerfil(db, usuario[quem], perfil)
    }
    // o cenário vem direto do dono do banco (as regras do pedido são testadas em pedido.test.ts)
    await db.exec('alter table public.pedidos_associacao disable trigger regras_pedido')
    const candidato = (await db.query<{ id: string }>('select id from public.pessoas where usuario_id = $1', [usuario.candidato])).rows[0].id
    await db.query("insert into public.pedidos_associacao (pessoa_id, situacao, enviado_em) values ($1, 'enviado', now())", [candidato])
    // os outros pedidos, de pessoas fictícias sem login: 2 enviados, 1 enviado e arquivado, e um de cada outra situação
    const situacoes = ['enviado', 'enviado', 'enviado', 'pendencia', 'aguardando_assembleia', 'aprovado', 'recusado', 'desistiu']
    for (const [n, situacao] of situacoes.entries()) {
      const pessoa = (await db.query<{ id: string }>('insert into public.pessoas (nome) values ($1) returning id', [`Candidato Fictício ${n}`])).rows[0].id
      await db.query(
        'insert into public.pedidos_associacao (pessoa_id, situacao, enviado_em, arquivado_em) values ($1, $2::public.situacao_pedido, now(), $3)',
        [pessoa, situacao, n === 2 ? new Date().toISOString() : null],
      )
    }
    await db.exec('alter table public.pedidos_associacao enable trigger regras_pedido')
  })

  it('a secretaria e a presidência contam os 3 enviados (sem o arquivado nem as outras situações), o mesmo da lista', async () => {
    for (const quem of ['presidencia', 'secretaria']) {
      assert.equal(await contagem(usuario[quem]), 3, quem)
      assert.equal(await daLista(usuario[quem]), 3, quem)
    }
  })

  it('para os outros, as regras de acesso valem do mesmo jeito: só o próprio pedido, ou nenhum', async () => {
    for (const [quem, esperado] of [
      ['tesouraria', 0],
      ['candidato', 1],
      ['semPedido', 0],
    ] as const) {
      assert.equal(await contagem(usuario[quem]), esperado, quem)
      assert.equal(await daLista(usuario[quem]), esperado, quem)
    }
  })
})
