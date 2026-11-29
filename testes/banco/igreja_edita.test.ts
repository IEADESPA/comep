// Rodada 36 (desenho correcao-igreja-3, aprovado em 25/11/2026; plano PLANO-igreja-correcao.md, 2.2 e 6-A): quem preside
// a igreja muda DIRETO, sem documento e sem esperar a secretaria do COMEP, o título (pôr, trocar, suspender e
// devolver), a data da consagração, a função e o ponto de encontro dos ministros dela, e informa quem saiu. Pode dar o
// mesmo acesso a até 2 secretários da igreja (ministros associados, da diretoria da ata conferida, com vínculo na
// igreja), até o fim do mandato deles. Tudo fica no histórico; a secretaria do COMEP desfaz com o motivo; o ministro vê
// quem mexeu nos dados dele. As 3 notas da revisão do módulo 7: o secretário precisa do vínculo atual com a igreja; só
// a igreja regular edita; ninguém mexe no próprio. Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { como, criarBanco, criarUsuario, darPerfil, erroComCodigo, hojeEmBelem } from './ambiente.ts'

const SEM_PERMISSAO = '42501'
const BLOQUEADO_PELO_BANCO = 'P0001'
const NAO_EXISTE = '00000000-0000-4000-8000-000000000000'
// o dia de hoje do banco (Belém): das 21h à meia-noite, o dia em UTC já é o seguinte, e a data seria "no futuro"
const hoje = hojeEmBelem

describe('Rodada 36 — a igreja muda direto os dados dos ministros dela', () => {
  let db: PGlite
  let secretaria: string
  let presidencia: string
  let pastorA: string
  let pastorB: string
  let pastorC: string
  let ministro1: string
  let ministro2: string
  let ministro3: string
  let secretarioA: string
  let tesoureiroA: string
  let deOutraIgreja: string
  let ministroB: string
  let ministroC: string
  const pessoa: Record<string, string> = {}
  let igrejaA: string
  let igrejaB: string
  let igrejaC: string
  let pontoA: string
  let pontoB: string
  const titulo: Record<string, string> = {}
  const diretoria: Record<string, string> = {}

  const chamar = (quem: string | null, sql: string, params: unknown[] = []) => como(db, quem, () => db.query(sql, params))
  const um = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]
  const valor = async <T>(quem: string | null, sql: string, params: unknown[] = []) =>
    ((await chamar(quem, sql, params)).rows[0] as { v: T }).v
  const mensagemDoErro = (p: Promise<unknown>) =>
    p.then(
      () => assert.fail('devia recusar'),
      (e: { code?: string; message?: string }) => `${e.code}: ${e.message}`,
    )

  const mudarTitulo = (quem: string | null, de: string, t: string, desde: string | null, obs: string | null = null) =>
    valor<string>(quem, 'select public.igreja_mudar_titulo($1, $2, $3, $4) as v', [de, t, desde, obs])
  const suspender = (quem: string | null, de: string, motivo: string | null) =>
    valor<string>(quem, 'select public.igreja_suspender_titulo($1, $2) as v', [de, motivo])
  const devolver = (quem: string | null, de: string, obs: string | null = null) =>
    valor<string>(quem, 'select public.igreja_devolver_titulo($1, $2) as v', [de, obs])
  const mudarConsagracao = (quem: string | null, de: string, desde: string | null) =>
    valor<string>(quem, 'select public.igreja_mudar_consagracao($1, $2) as v', [de, desde])
  const mudarFuncao = (quem: string | null, de: string, funcao: string | null, ponto: string | null) =>
    valor<string>(quem, 'select public.igreja_mudar_funcao($1, $2, $3) as v', [de, funcao, ponto])
  const desvincular = (quem: string | null, de: string, data: string | null, obs: string | null = null) =>
    valor<string>(quem, 'select public.igreja_desvincular($1, $2, $3) as v', [de, data, obs])
  const desfazer = (quem: string | null, id: string, motivo: string | null) =>
    chamar(quem, 'select public.desfazer_mudanca_igreja($1, $2)', [id, motivo])
  const darAcesso = (quem: string | null, igreja: string, linha: string, confirmou: boolean | null) =>
    valor<string>(quem, 'select public.dar_acesso_editor($1, $2, $3) as v', [igreja, linha, confirmou])

  const tituloAtual = (de: string) =>
    um<{ nome: string; desde: string | null; suspenso: boolean }>(
      `select tm.nome, to_char(tp.desde, 'YYYY-MM-DD') as desde, tp.suspenso_em is not null as suspenso
       from public.titulos_pessoa tp join public.titulos_ministeriais tm on tm.id = tp.titulo_id
       where tp.pessoa_id = $1 and tp.arquivado_em is null order by tp.criado_em desc limit 1`,
      [de],
    )
  const vinculoAtual = (de: string) =>
    um<{ igreja_id: string; funcao: string | null; filial_id: string | null; fim: string | null }>(
      `select igreja_id, funcao, filial_id, to_char(fim, 'YYYY-MM-DD') as fim from public.vinculos_igreja
       where pessoa_id = $1 and arquivado_em is null order by criado_em desc limit 1`,
      [de],
    )
  const avisos = (de: string) =>
    db
      .query<{ titulo: string; texto: string; link: string }>(
        "select titulo, texto, link from public.notificacoes where pessoa_id = $1 and chave like 'mudanca%' order by criado_em, titulo",
        [de],
      )
      .then((r) => r.rows)

  async function usuarioAssociado(email: string, nome: string, igreja: string, presidente: boolean, tituloInicial = 'Presbítero') {
    const u = await criarUsuario(db, email, nome)
    pessoa[u] = (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [u])).id
    await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [pessoa[u]])
    await db.query("insert into public.vinculos_igreja (pessoa_id, igreja_id, pastor_presidente, funcao, inicio) values ($1, $2, $3, $4, '2020-01-01')", [
      pessoa[u],
      igreja,
      presidente,
      presidente ? null : 'Dirigente de congregação',
    ])
    // o título de antes, com a data de criação dele: o título que a igreja muda nasce depois, sem cair no mesmo instante
    // (o mesmo ministro não tem duas linhas de título vivas no mesmo instante, 20261128181500)
    await db.query("insert into public.titulos_pessoa (pessoa_id, titulo_id, criado_em) values ($1, $2, '2021-06-01 09:00-03')", [
      pessoa[u],
      titulo[tituloInicial],
    ])
    return u
  }

  /** A ata da diretoria conferida pelo COMEP, valendo hoje, com os cargos (pessoa = ministro associado; nome = quem não é). */
  async function ataConferida(igreja: string, cargos: { cargo: string; pessoa?: string; nome?: string; fim?: string }[]) {
    const ata = (await um<{ id: string }>(
      `insert into public.igreja_documentos (igreja_id, tipo, arquivo_caminho, situacao, valido_de, valido_ate)
       values ($1::uuid, 'ata_diretoria', $1::text || '/ata.pdf', 'conferido', '2025-01-01', '2028-12-31') returning id`,
      [igreja],
    )).id
    for (const c of cargos) {
      diretoria[c.cargo + ':' + igreja] = (await um<{ id: string }>(
        `insert into public.igreja_diretoria (igreja_id, documento_id, cargo, nome, pessoa_id, inicio, fim)
         values ($1, $2, $3, coalesce($4::text, (select nome from public.pessoas where id = $5::uuid)), $5::uuid, '2025-01-01', $6::date) returning id`,
        [igreja, ata, c.cargo, c.nome ?? null, c.pessoa ?? null, c.fim ?? '2028-12-31'],
      )).id
    }
  }

  before(async () => {
    db = await criarBanco()
    for (const nome of ['Presbítero', 'Evangelista', 'Pastor(a)', 'Bispo(a)']) {
      titulo[nome] = (await um<{ id: string }>('select id from public.titulos_ministeriais where nome = $1', [nome])).id
    }
    igrejaA = (await um<{ id: string }>("insert into public.igrejas (nome) values ('Igreja Fictícia Vida Nova') returning id")).id
    igrejaB = (await um<{ id: string }>("insert into public.igrejas (nome) values ('Igreja Fictícia Monte Sião') returning id")).id
    igrejaC = (await um<{ id: string }>("insert into public.igrejas (nome) values ('Igreja Fictícia Sem Registro') returning id")).id
    pontoA = (await um<{ id: string }>("insert into public.igreja_filiais (igreja_id, tipo, nome) values ($1, 'ponto_de_culto', 'Ponto Jardim América') returning id", [igrejaA])).id
    pontoB = (await um<{ id: string }>("insert into public.igreja_filiais (igreja_id, tipo, nome) values ($1, 'ponto_de_culto', 'Ponto Bela Vista') returning id", [igrejaB])).id
    pastorA = await usuarioAssociado('pa@teste.local', 'Pr. André Fictício', igrejaA, true, 'Pastor(a)')
    pastorB = await usuarioAssociado('pb@teste.local', 'Pr. Bruno Fictício', igrejaB, true, 'Pastor(a)')
    pastorC = await usuarioAssociado('pc@teste.local', 'Pr. Carlos Fictício', igrejaC, true, 'Pastor(a)')
    ministro1 = await usuarioAssociado('m1@teste.local', 'Pb. Natan Fictício', igrejaA, false)
    ministro2 = await usuarioAssociado('m2@teste.local', 'Ev. Caleb Fictício', igrejaA, false, 'Evangelista')
    ministro3 = await usuarioAssociado('m3@teste.local', 'Ev. Lucas Fictício', igrejaA, false, 'Evangelista')
    secretarioA = await usuarioAssociado('sa@teste.local', 'Pb. Daniel Fictício', igrejaA, false)
    tesoureiroA = await usuarioAssociado('ta@teste.local', 'Pb. Tiago Fictício', igrejaA, false)
    deOutraIgreja = await usuarioAssociado('oi@teste.local', 'Pb. Otávio Fictício', igrejaB, false)
    ministroB = await usuarioAssociado('mb@teste.local', 'Pb. Moisés Fictício', igrejaB, false)
    ministroC = await usuarioAssociado('mc@teste.local', 'Pb. Mateus Fictício', igrejaC, false)
    // a igreja C passa a sem registro (o cadastro da secretaria): não é regular
    await db.query("update public.igrejas set cadastro = 'sem_registro', cnpj = null, natureza_juridica = null where id = $1", [igrejaC])
    secretaria = await criarUsuario(db, 'sec@teste.local', 'Ir. Rute Fictícia')
    await darPerfil(db, secretaria, 'secretaria')
    presidencia = await criarUsuario(db, 'pres@teste.local', 'Presidência Fictícia')
    await darPerfil(db, presidencia, 'presidencia')
    // a diretoria da igreja A: quem preside, o 1º secretário, o tesoureiro, um associado de OUTRA igreja (a diretoria aceita)
    // e uma irmã que não é ministra associada
    await ataConferida(igrejaA, [
      { cargo: 'Presidente', pessoa: pessoa[pastorA] },
      { cargo: '1º secretário', pessoa: pessoa[secretarioA] },
      { cargo: 'Tesoureiro', pessoa: pessoa[tesoureiroA] },
      { cargo: '2º secretário', pessoa: pessoa[deOutraIgreja] },
      { cargo: 'Conselheira', nome: 'Ir. Clara Fictícia' },
      { cargo: 'Vice-presidente', pessoa: pessoa[ministro3], fim: '2025-12-31' },
    ])
  })

  it('quem preside muda o título: vale na hora, o anterior fica no histórico, e o ministro recebe no sino (sem a observação)', async () => {
    const id = await mudarTitulo(pastorA, pessoa[ministro1], titulo.Evangelista, '2026-11-22', 'Consagrado no culto de 22/11/2026, na sede.')
    assert.deepEqual(await tituloAtual(pessoa[ministro1]), { nome: 'Evangelista', desde: '2026-11-22', suspenso: false })
    const historico = (await db.query<{ nome: string }>(
      `select tm.nome from public.titulos_pessoa tp join public.titulos_ministeriais tm on tm.id = tp.titulo_id
       where tp.pessoa_id = $1 and tp.arquivado_em is null order by tp.criado_em`,
      [pessoa[ministro1]],
    )).rows.map((r) => r.nome)
    assert.deepEqual(historico, ['Presbítero', 'Evangelista'])
    assert.deepEqual(await um('select igreja_id, campo, antes, depois, papel, feito_por from public.mudancas_igreja where id = $1', [id]), {
      igreja_id: igrejaA,
      campo: 'titulo',
      antes: 'Presbítero',
      depois: 'Evangelista',
      papel: 'preside',
      feito_por: pessoa[pastorA],
    })
    assert.deepEqual(await avisos(pessoa[ministro1]), [
      {
        titulo: 'A sua igreja mudou o seu título',
        texto: 'Pr. André Fictício (preside a Igreja Fictícia Vida Nova) mudou o seu título: Presbítero → Evangelista.',
        link: '/meu-perfil/privacidade',
      },
    ])
    // a auditoria de sempre, com o autor
    const autor = await um<{ n: number }>(
      "select count(*)::int as n from public.auditoria where tabela = 'titulos_pessoa' and operacao = 'INSERT' and usuario_id = $1",
      [pastorA],
    )
    assert.equal(autor.n, 1)
  })

  it('a data da consagração e a função com o ponto de encontro (só um ponto da própria igreja)', async () => {
    await mudarConsagracao(pastorA, pessoa[ministro2], '2015-03-15')
    assert.equal((await tituloAtual(pessoa[ministro2])).desde, '2015-03-15')
    const funcao = await mudarFuncao(pastorA, pessoa[ministro2], '  Dirigente  ', pontoA)
    assert.deepEqual(await vinculoAtual(pessoa[ministro2]), { igreja_id: igrejaA, funcao: 'Dirigente', filial_id: pontoA, fim: null })
    assert.deepEqual(await um('select campo, antes, depois from public.mudancas_igreja where id = $1', [funcao]), {
      campo: 'funcao',
      antes: 'Dirigente de congregação',
      depois: 'Dirigente · Ponto Jardim América',
    })
    const consagracao = await um('select antes, depois from public.mudancas_igreja where pessoa_id = $1 and campo = $2', [pessoa[ministro2], 'consagracao'])
    assert.deepEqual(consagracao, { antes: '—', depois: '15/03/2015' })
    await assert.rejects(mudarFuncao(pastorA, pessoa[ministro2], 'Dirigente', pontoB), erroComCodigo(BLOQUEADO_PELO_BANCO))
    await assert.rejects(mudarFuncao(pastorA, pessoa[ministro2], 'Dirigente', pontoA), erroComCodigo(BLOQUEADO_PELO_BANCO))
  })

  it('o lixo é recusado: o título que não existe, a data no futuro, a função vazia ou comprida; o texto com aspas fica só texto', async () => {
    await assert.rejects(mudarTitulo(pastorA, pessoa[ministro3], NAO_EXISTE, '2020-01-01'), erroComCodigo(BLOQUEADO_PELO_BANCO))
    await assert.rejects(mudarTitulo(pastorA, pessoa[ministro3], titulo['Pastor(a)'], null), erroComCodigo(BLOQUEADO_PELO_BANCO))
    await assert.rejects(mudarTitulo(pastorA, pessoa[ministro3], titulo['Pastor(a)'], '2999-01-01'), erroComCodigo(BLOQUEADO_PELO_BANCO))
    await assert.rejects(mudarTitulo(pastorA, pessoa[ministro3], titulo.Evangelista, '2020-01-01'), erroComCodigo(BLOQUEADO_PELO_BANCO))
    await assert.rejects(mudarConsagracao(pastorA, pessoa[ministro3], '1800-01-01'), erroComCodigo(BLOQUEADO_PELO_BANCO))
    await assert.rejects(mudarFuncao(pastorA, pessoa[ministro3], '   ', null), erroComCodigo(BLOQUEADO_PELO_BANCO))
    await assert.rejects(mudarFuncao(pastorA, pessoa[ministro3], 'x'.repeat(81), null), erroComCodigo(BLOQUEADO_PELO_BANCO))
    await assert.rejects(mudarTitulo(pastorA, pessoa[ministro3], titulo['Pastor(a)'], '2020-01-01', 'x'.repeat(501)), erroComCodigo(BLOQUEADO_PELO_BANCO))
    const id = await mudarFuncao(pastorA, pessoa[ministro3], "Líder'); drop table public.vinculos_igreja; --", null)
    assert.equal((await vinculoAtual(pessoa[ministro3])).funcao, "Líder'); drop table public.vinculos_igreja; --")
    assert.ok(id)
  })

  it('quem não pode: o ministro de outra igreja e o que não existe recebem o mesmo erro; o ministro comum, a secretaria do COMEP e o visitante também', async () => {
    const deOutra = await mensagemDoErro(mudarFuncao(pastorB, pessoa[ministro1], 'Dirigente', null))
    const inexistente = await mensagemDoErro(mudarFuncao(pastorB, NAO_EXISTE, 'Dirigente', null))
    assert.ok(deOutra.startsWith(`${SEM_PERMISSAO}:`), deOutra)
    assert.equal(inexistente, deOutra)
    assert.equal(await mensagemDoErro(mudarTitulo(ministro1, pessoa[ministro2], titulo['Pastor(a)'], '2020-01-01')), deOutra)
    assert.equal(await mensagemDoErro(suspender(secretaria, pessoa[ministro2], 'Motivo qualquer da secretaria')), deOutra)
    await assert.rejects(desvincular(null, pessoa[ministro2], hoje()), erroComCodigo(SEM_PERMISSAO))
  })

  it('ninguém mexe no próprio, e o título de quem preside só muda pela secretaria do COMEP', async () => {
    await assert.rejects(mudarTitulo(pastorA, pessoa[pastorA], titulo['Bispo(a)'], '2020-01-01'), erroComCodigo(SEM_PERMISSAO))
    await assert.rejects(mudarFuncao(pastorA, pessoa[pastorA], 'Pastor titular', null), erroComCodigo(SEM_PERMISSAO))
    await assert.rejects(desvincular(pastorA, pessoa[pastorA], hoje()), erroComCodigo(SEM_PERMISSAO))
  })

  it('só a igreja regular edita: a igreja sem registro não muda nada', async () => {
    const msg = await mensagemDoErro(mudarFuncao(pastorC, pessoa[ministroC], 'Dirigente', null))
    assert.ok(msg.startsWith(`${SEM_PERMISSAO}:`), msg)
  })

  it('suspender pede o motivo, que só o COMEP lê; o ministro continua associado e não pode ser votado; devolver', async () => {
    await assert.rejects(suspender(pastorA, pessoa[ministro2], '   '), erroComCodigo(BLOQUEADO_PELO_BANCO))
    const id = await suspender(pastorA, pessoa[ministro2], 'Disciplina aplicada pela igreja em 20/11.')
    assert.equal((await tituloAtual(pessoa[ministro2])).suspenso, true)
    // como no desenho: "Evangelista → suspenso pela igreja"
    assert.deepEqual(await um('select antes, depois from public.mudancas_igreja where id = $1', [id]), {
      antes: 'Evangelista',
      depois: 'suspenso pela igreja',
    })
    assert.equal((await um<{ v: boolean }>('select interno.titulo_suspenso($1) as v', [pessoa[ministro2]])).v, true)
    assert.equal((await um<{ v: boolean }>('select interno.associado_ativo($1) as v', [pessoa[ministro2]])).v, true)
    await assert.rejects(suspender(pastorA, pessoa[ministro2], 'De novo, por engano.'), erroComCodigo(BLOQUEADO_PELO_BANCO))
    // o aviso não leva o motivo
    const aviso = (await avisos(pessoa[ministro2])).find((a) => a.titulo === 'A sua igreja suspendeu o seu título')!
    assert.ok(aviso && !aviso.texto.includes('Disciplina'), JSON.stringify(aviso))
    // a tabela das mudanças não se lê direto (o motivo está nela); a secretaria lê pela função
    await assert.rejects(chamar(pastorA, 'select observacao from public.mudancas_igreja'), erroComCodigo(SEM_PERMISSAO))
    await assert.rejects(chamar(ministro2, 'select observacao from public.mudancas_igreja'), erroComCodigo(SEM_PERMISSAO))
    const lista = (await valor<{ mudancas: { id: string; observacao: string | null }[] }>(secretaria, 'select public.mudancas_das_igrejas(null) as v')).mudancas
    assert.equal(lista.find((m) => m.id === id)!.observacao, 'Disciplina aplicada pela igreja em 20/11.')
    await assert.rejects(chamar(pastorA, 'select public.mudancas_das_igrejas(null)'), erroComCodigo(SEM_PERMISSAO))
    // não pode ser votado: a diretoria do COMEP não registra o mandato de quem está com o título suspenso
    const msg = await mensagemDoErro(
      db.query("insert into public.mandatos (pessoa_id, cargo, inicio, fim, motivo_encerramento) values ($1, 'segundo_tesoureiro', current_date, current_date + 700, null)", [pessoa[ministro2]]),
    )
    assert.match(msg, /^P0001: .*suspenso/)
    // a credencial e a conferência pelo QR mostram o título suspenso (o motivo, não)
    const credencial = await valor<{ credenciais: { titulo_suspenso: boolean }[] }>(ministro2, 'select public.dados_credenciais(array[$1]::uuid[]) as v', [pessoa[ministro2]])
    assert.equal(credencial.credenciais[0].titulo_suspenso, true)
    const codigo = (await um<{ codigo: string }>('select codigo from public.credenciais where pessoa_id = $1 and arquivado_em is null', [pessoa[ministro2]])).codigo
    const conferencia = await valor<Record<string, unknown>>(null, 'select public.validar_credencial($1) as v', [codigo])
    assert.equal(conferencia.titulo_suspenso, true)
    assert.ok(!JSON.stringify(conferencia).includes('Disciplina'))
    // devolver
    const devolucao = await devolver(pastorA, pessoa[ministro2])
    assert.equal((await tituloAtual(pessoa[ministro2])).suspenso, false)
    assert.deepEqual(await um('select antes, depois from public.mudancas_igreja where id = $1', [devolucao]), {
      antes: 'suspenso pela igreja',
      depois: 'Evangelista',
    })
    await assert.rejects(devolver(pastorA, pessoa[ministro2]), erroComCodigo(BLOQUEADO_PELO_BANCO))
    assert.equal((await valor<Record<string, unknown>>(null, 'select public.validar_credencial($1) as v', [codigo])).titulo_suspenso, false)
  })

  it('o acesso do secretário: só quem preside dá; até 2; da diretoria da ata conferida, ministro associado em dia, com vínculo na igreja; confirma o estatuto', async () => {
    const quem = await valor<{ candidatos: { diretoria_id: string; nome: string; cargo: string; pode: boolean; motivo: string | null }[] }>(
      pastorA,
      'select public.quem_edita_a_igreja($1) as v',
      [igrejaA],
    )
    const candidato = (cargo: string) => quem.candidatos.find((c) => c.cargo === cargo)!
    assert.equal(candidato('1º secretário').pode, true)
    assert.equal(candidato('Conselheira').pode, false)
    assert.equal(candidato('2º secretário').pode, false)
    // o motivo vai em código (a tela escreve a frase)
    assert.equal(candidato('2º secretário').motivo, 'outra_igreja')
    assert.equal(candidato('Conselheira').motivo, 'nao_associado')
    assert.equal(candidato('1º secretário').motivo, null)
    assert.equal(quem.candidatos.some((c) => c.cargo === 'Presidente' || c.cargo === 'Vice-presidente'), false)
    // só quem preside vê e dá
    await assert.rejects(chamar(pastorB, 'select public.quem_edita_a_igreja($1)', [igrejaA]), erroComCodigo(SEM_PERMISSAO))
    await assert.rejects(chamar(secretarioA, 'select public.quem_edita_a_igreja($1)', [igrejaA]), erroComCodigo(SEM_PERMISSAO))
    await assert.rejects(darAcesso(pastorB, igrejaA, diretoria['1º secretário:' + igrejaA], true), erroComCodigo(SEM_PERMISSAO))
    // sem confirmar o estatuto, o de fora, o que não é ministro, o mandato que acabou e o próprio: não
    await assert.rejects(darAcesso(pastorA, igrejaA, diretoria['1º secretário:' + igrejaA], false), erroComCodigo(BLOQUEADO_PELO_BANCO))
    await assert.rejects(darAcesso(pastorA, igrejaA, diretoria['2º secretário:' + igrejaA], true), erroComCodigo(BLOQUEADO_PELO_BANCO))
    await assert.rejects(darAcesso(pastorA, igrejaA, diretoria['Conselheira:' + igrejaA], true), erroComCodigo(BLOQUEADO_PELO_BANCO))
    await assert.rejects(darAcesso(pastorA, igrejaA, diretoria['Vice-presidente:' + igrejaA], true), erroComCodigo(BLOQUEADO_PELO_BANCO))
    await assert.rejects(darAcesso(pastorA, igrejaA, diretoria['Presidente:' + igrejaA], true), erroComCodigo(BLOQUEADO_PELO_BANCO))
    await assert.rejects(darAcesso(pastorA, igrejaA, NAO_EXISTE, true), erroComCodigo(BLOQUEADO_PELO_BANCO))
    // em atraso com a mensalidade do COMEP: não (portão de 27/11/2026, menor 7)
    const atraso = (await um<{ id: string }>(
      `insert into public.cobrancas (pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor)
       values ($1, 2025, 'mensal', '2025-05-01', '2025-05-10', 'nao_presidente', 20) returning id`,
      [pessoa[secretarioA]],
    )).id
    assert.match(await mensagemDoErro(darAcesso(pastorA, igrejaA, diretoria['1º secretário:' + igrejaA], true)), /em atraso/)
    await db.query('update public.cobrancas set arquivado_em = now() where id = $1', [atraso])
    // o certo: até o fim do mandato dele na diretoria; ele recebe no sino
    const acesso = await darAcesso(pastorA, igrejaA, diretoria['1º secretário:' + igrejaA], true)
    assert.deepEqual(await um("select pessoa_id, cargo, to_char(ate, 'YYYY-MM-DD') as ate, dado_por from public.igreja_editores where id = $1", [acesso]), {
      pessoa_id: pessoa[secretarioA],
      cargo: '1º secretário',
      ate: '2028-12-31',
      dado_por: pessoa[pastorA],
    })
    await assert.rejects(darAcesso(pastorA, igrejaA, diretoria['1º secretário:' + igrejaA], true), erroComCodigo(BLOQUEADO_PELO_BANCO))
    assert.deepEqual(
      (await chamar(secretarioA, 'select igreja_id, papel from public.minhas_igrejas_para_editar()')).rows,
      [{ igreja_id: igrejaA, papel: 'secretario' }],
    )
    assert.deepEqual((await chamar(pastorA, 'select igreja_id, papel from public.minhas_igrejas_para_editar()')).rows, [{ igreja_id: igrejaA, papel: 'preside' }])
    assert.deepEqual((await chamar(ministro1, 'select igreja_id from public.minhas_igrejas_para_editar()')).rows, [])
    // o segundo, e o terceiro passa do teto
    await darAcesso(pastorA, igrejaA, diretoria['Tesoureiro:' + igrejaA], true)
    await db.query("update public.igreja_diretoria set pessoa_id = $1, nome = 'Pb. Natan Fictício' where id = $2", [pessoa[ministro1], diretoria['Conselheira:' + igrejaA]])
    const msg = await mensagemDoErro(darAcesso(pastorA, igrejaA, diretoria['Conselheira:' + igrejaA], true))
    assert.match(msg, /no máximo 2/)
    await db.query("update public.igreja_diretoria set pessoa_id = null, nome = 'Ir. Clara Fictícia' where id = $1", [diretoria['Conselheira:' + igrejaA]])
  })

  it('o secretário com acesso muda os ministros, menos o próprio e o de quem preside; não dá acesso a ninguém', async () => {
    const id = await mudarFuncao(secretarioA, pessoa[ministro3], 'Líder de jovens', null)
    assert.equal((await um<{ papel: string }>('select papel from public.mudancas_igreja where id = $1', [id])).papel, 'secretario')
    // a secretaria do COMEP lê o cargo dele na diretoria ("1º secretário, com acesso"); quem preside vem sem cargo
    const naLista = (await valor<{ mudancas: { id: string; papel: string; cargo: string | null }[] }>(secretaria, 'select public.mudancas_das_igrejas(null) as v'))
      .mudancas
    assert.equal(naLista.find((m) => m.id === id)!.cargo, '1º secretário')
    assert.ok(naLista.some((m) => m.papel === 'preside'))
    assert.ok(naLista.filter((m) => m.papel === 'preside').every((m) => m.cargo === null))
    const aviso = (await avisos(pessoa[ministro3])).at(-1)!
    assert.equal(aviso.texto, 'Pb. Daniel Fictício (secretário da Igreja Fictícia Vida Nova, com acesso) mudou a sua função: Líder\'); drop table public.vinculos_igreja; -- → Líder de jovens.')
    await assert.rejects(mudarTitulo(secretarioA, pessoa[secretarioA], titulo['Pastor(a)'], '2020-01-01'), erroComCodigo(SEM_PERMISSAO))
    await assert.rejects(mudarTitulo(secretarioA, pessoa[pastorA], titulo['Bispo(a)'], '2020-01-01'), erroComCodigo(SEM_PERMISSAO))
    await assert.rejects(mudarFuncao(secretarioA, pessoa[ministroB], 'Dirigente', null), erroComCodigo(SEM_PERMISSAO))
    await assert.rejects(darAcesso(secretarioA, igrejaA, diretoria['Conselheira:' + igrejaA], true), erroComCodigo(SEM_PERMISSAO))
  })

  it('o acesso acaba sozinho: no fim do mandato, se ele sair da igreja ou deixar de ser associado ativo; e quem preside tira', async () => {
    const pode = async () => (await chamar(secretarioA, 'select igreja_id from public.minhas_igrejas_para_editar()')).rows.length === 1
    assert.equal(await pode(), true)
    // o fim do mandato
    await db.query("update public.igreja_editores set ate = current_date - 1 where pessoa_id = $1", [pessoa[secretarioA]])
    assert.equal(await pode(), false)
    await assert.rejects(mudarFuncao(secretarioA, pessoa[ministro3], 'Dirigente', null), erroComCodigo(SEM_PERMISSAO))
    await db.query("update public.igreja_editores set ate = '2028-12-31' where pessoa_id = $1", [pessoa[secretarioA]])
    // saiu da igreja (o vínculo terminou): perde na hora
    await db.query('update public.vinculos_igreja set fim = current_date where pessoa_id = $1 and fim is null', [pessoa[secretarioA]])
    assert.equal(await pode(), false)
    await db.query('update public.vinculos_igreja set fim = null where pessoa_id = $1', [pessoa[secretarioA]])
    assert.equal(await pode(), true)
    // desligado do COMEP: perde na hora (portão de 27/11/2026, menor 7)
    await db.query("update public.associados set situacao = 'desligado' where pessoa_id = $1", [pessoa[secretarioA]])
    assert.equal(await pode(), false)
    await db.query("update public.associados set situacao = 'ativo' where pessoa_id = $1", [pessoa[secretarioA]])
    assert.equal(await pode(), true)
    // o cargo dele na diretoria deixou de valer (a linha da ata acabou antes do acesso): perde na hora
    await db.query('update public.igreja_diretoria set fim = current_date - 1 where id = $1', [diretoria['1º secretário:' + igrejaA]])
    assert.equal(await pode(), false)
    await db.query("update public.igreja_diretoria set fim = '2028-12-31' where id = $1", [diretoria['1º secretário:' + igrejaA]])
    assert.equal(await pode(), true)
    // a igreja deixou de ser regular: o secretário para (quem preside segue as regras da igreja suspensa)
    await db.query("update public.igrejas set cadastro = 'sem_registro' where id = $1", [igrejaA])
    assert.equal(await pode(), false)
    await assert.rejects(mudarFuncao(secretarioA, pessoa[ministro3], 'Dirigente', null), erroComCodigo(SEM_PERMISSAO))
    await db.query("update public.igrejas set cadastro = 'completo' where id = $1", [igrejaA])
    assert.equal(await pode(), true)
    // quem preside tira o acesso
    const acesso = (await um<{ id: string }>('select id from public.igreja_editores where pessoa_id = $1 and retirado_em is null', [pessoa[secretarioA]])).id
    await assert.rejects(chamar(pastorB, 'select public.retirar_acesso_editor($1)', [acesso]), erroComCodigo(SEM_PERMISSAO))
    await assert.rejects(chamar(secretarioA, 'select public.retirar_acesso_editor($1)', [acesso]), erroComCodigo(SEM_PERMISSAO))
    await chamar(pastorA, 'select public.retirar_acesso_editor($1)', [acesso])
    assert.equal(await pode(), false)
    assert.deepEqual(await um('select retirado_por from public.igreja_editores where id = $1', [acesso]), { retirado_por: pessoa[pastorA] })
  })

  it('saiu da igreja: o vínculo termina na data, ele continua associado e recebe o pedido de informar a igreja nova', async () => {
    await assert.rejects(desvincular(pastorA, pessoa[ministro3], '2999-01-01'), erroComCodigo(BLOQUEADO_PELO_BANCO))
    await assert.rejects(desvincular(pastorA, pessoa[ministro3], '2019-12-31'), erroComCodigo(BLOQUEADO_PELO_BANCO))
    await assert.rejects(desvincular(pastorA, pessoa[ministro3], null), erroComCodigo(BLOQUEADO_PELO_BANCO))
    const id = await desvincular(pastorA, pessoa[ministro3], hoje(), 'Mudou-se para outra cidade.')
    assert.equal((await vinculoAtual(pessoa[ministro3])).fim, hoje())
    assert.equal((await um<{ v: boolean }>('select interno.associado_ativo($1) as v', [pessoa[ministro3]])).v, true)
    const aviso = (await avisos(pessoa[ministro3])).find((a) => a.titulo === 'A sua igreja informou que você saiu')!
    assert.match(aviso.texto, /^A Igreja Fictícia Vida Nova informou que você saiu da igreja em \d{2}\/\d{2}\/\d{4}\. Você continua associado ao COMEP: informe a sua igreja nova em Meu perfil\.$/)
    assert.equal(aviso.link, '/meu-perfil')
    assert.ok(!aviso.texto.includes('cidade'))
    // depois de sair, a igreja já não mexe nele
    await assert.rejects(mudarFuncao(pastorA, pessoa[ministro3], 'Dirigente', null), erroComCodigo(SEM_PERMISSAO))
    assert.ok(id)
  })

  it('a secretaria do COMEP desfaz com o motivo: só a mudança mais nova do dado; quem mudou recebe o motivo; o ministro, sem ele', async () => {
    const lista = async () => (await valor<{ mudancas: { id: string; pessoa_id: string; campo: string; pode_desfazer: boolean }[] }>(secretaria, 'select public.mudancas_das_igrejas(null) as v')).mudancas
    const do_ = async (de: string, campo: string) => (await lista()).find((m) => m.pessoa_id === pessoa[de] && m.campo === campo)!
    // o título do ministro 1: Presbítero → Evangelista (o primeiro teste)
    const titulo1 = await do_(ministro1, 'titulo')
    assert.equal(titulo1.pode_desfazer, true)
    await assert.rejects(desfazer(secretaria, titulo1.id, '  '), erroComCodigo(BLOQUEADO_PELO_BANCO))
    await assert.rejects(desfazer(pastorA, titulo1.id, 'Não pode.'), erroComCodigo(SEM_PERMISSAO))
    await desfazer(secretaria, titulo1.id, 'Era outro ministro.')
    assert.equal((await tituloAtual(pessoa[ministro1])).nome, 'Presbítero')
    await assert.rejects(desfazer(presidencia, titulo1.id, 'De novo.'), erroComCodigo(BLOQUEADO_PELO_BANCO))
    const doPastor = (await avisos(pessoa[pastorA])).find((a) => a.titulo === 'A secretaria do COMEP desfez uma mudança')!
    assert.equal(doPastor.texto, 'Título de Pb. Natan Fictício: Presbítero → Evangelista. Motivo: Era outro ministro.')
    const doMinistro = (await avisos(pessoa[ministro1])).find((a) => a.titulo === 'A secretaria do COMEP desfez uma mudança da sua igreja')!
    assert.ok(!doMinistro.texto.includes('outro ministro'), doMinistro.texto)
    // o ministro 2: a suspensão (mais velha) e a devolução (mais nova): só a mais nova se desfaz
    const suspensao = await do_(ministro2, 'suspensao')
    const devolucao = await do_(ministro2, 'devolucao')
    assert.equal(suspensao.pode_desfazer, false)
    await assert.rejects(desfazer(secretaria, suspensao.id, 'Fora de ordem.'), erroComCodigo(BLOQUEADO_PELO_BANCO))
    await desfazer(secretaria, devolucao.id, 'A disciplina continua.')
    assert.equal((await tituloAtual(pessoa[ministro2])).suspenso, true)
    await desfazer(secretaria, (await do_(ministro2, 'suspensao')).id, 'A suspensão foi um engano.')
    assert.equal((await tituloAtual(pessoa[ministro2])).suspenso, false)
    // a função volta, com o ponto de encontro
    await desfazer(secretaria, (await do_(ministro2, 'funcao')).id, 'A função não mudou.')
    assert.deepEqual(await vinculoAtual(pessoa[ministro2]), { igreja_id: igrejaA, funcao: 'Dirigente de congregação', filial_id: null, fim: null })
    // a consagração volta para o vazio
    await desfazer(secretaria, (await do_(ministro2, 'consagracao')).id, 'A data não conferia.')
    assert.equal((await tituloAtual(pessoa[ministro2])).desde, null)
    // saiu da igreja: desfazer devolve o vínculo
    await desfazer(secretaria, (await do_(ministro3, 'desvinculo')).id, 'Ele não saiu.')
    assert.equal((await vinculoAtual(pessoa[ministro3])).fim, null)
    // os números do alto
    const topo = await valor<{ no_mes: number; desfeitas_no_mes: number }>(secretaria, 'select public.mudancas_das_igrejas(null) as v')
    assert.ok(topo.no_mes >= 8, JSON.stringify(topo))
    assert.equal(topo.desfeitas_no_mes, 6)
  })

  it('a busca da secretaria: pelo ministro ou pela igreja; o texto da busca é só texto', async () => {
    const busca = async (texto: string) =>
      (await valor<{ mudancas: { pessoa_id: string }[] }>(secretaria, 'select public.mudancas_das_igrejas($1) as v', [texto])).mudancas
    assert.ok((await busca('natan')).every((m) => m.pessoa_id === pessoa[ministro1]))
    assert.ok((await busca('natan')).length > 0)
    assert.ok((await busca('Vida Nova')).length > 0)
    assert.deepEqual(await busca('Monte Sião'), [])
    assert.deepEqual(await busca("%' or 1=1 --"), [])
    assert.deepEqual(await busca('%'), [])
  })

  it('o histórico dos meus dados: a mudança da igreja, a correção conferida com o documento e o que o próprio ministro fez', async () => {
    // a correção do CPF, conferida com a CNH
    const caminho = `${pessoa[ministro1]}/cnh.jpg`
    await db.query("insert into storage.objects (bucket_id, name) values ('correcoes', $1)", [caminho])
    const pedido = await valor<string>(ministro1, 'select public.pedir_correcao_dado($1, $2, $3, null, $4::jsonb) as v', [
      pessoa[ministro1],
      'cpf',
      '52998224725',
      JSON.stringify({ caminho, documento: 'cnh' }),
    ])
    await chamar(secretaria, 'select public.responder_correcao($1, true, null)', [pedido])
    // ele mesmo muda o telefone
    await chamar(ministro1, "update public.pessoas set telefone = '(94) 98888-1234' where id = $1", [pessoa[ministro1]])
    const historico = await valor<Record<string, unknown>[]>(ministro1, 'select public.historico_dos_meus_dados() as v')
    const igreja = historico.find((h) => h.tipo === 'igreja' && h.campo === 'titulo')!
    assert.deepEqual(
      { quem: igreja.quem, como: igreja.como, igreja: igreja.igreja, antes: igreja.antes, depois: igreja.depois, desfeita: igreja.desfeita },
      { quem: 'Pr. André Fictício', como: 'preside', igreja: 'Igreja Fictícia Vida Nova', antes: 'Presbítero', depois: 'Evangelista', desfeita: true },
    )
    const correcao = historico.find((h) => h.tipo === 'correcao')!
    assert.deepEqual({ quem: correcao.quem, campo: correcao.campo, documento: correcao.documento }, { quem: 'Ir. Rute Fictícia', campo: 'cpf', documento: 'cnh' })
    const proprio = historico.find((h) => h.tipo === 'cadastro' && h.proprio === true)!
    assert.deepEqual(proprio.campos, ['telefone'])
    // nada do motivo, da observação nem do CPF
    const texto = JSON.stringify(historico)
    assert.ok(!texto.includes('Consagrado no culto'), texto)
    assert.ok(!texto.includes('52998224725'), texto)
    assert.ok(!texto.includes('Era outro ministro'), texto)
    // a mesma mudança não aparece duas vezes (a da igreja ou a da correção, e a da auditoria das tabelas que ela mexeu)
    const repetidas = historico.filter(
      (h) => (h.tipo === 'outro' || h.tipo === 'cadastro') && ['Pr. André Fictício', 'Ir. Rute Fictícia'].includes(h.quem as string),
    )
    assert.deepEqual(repetidas, [])
    // o histórico é só o meu
    const doOutro = await valor<Record<string, unknown>[]>(ministro2, 'select public.historico_dos_meus_dados() as v')
    assert.ok(doOutro.every((h) => h.tipo !== 'correcao' && h.campo !== 'titulo'), JSON.stringify(doOutro))
    await assert.rejects(chamar(null, 'select public.historico_dos_meus_dados()'), erroComCodigo(SEM_PERMISSAO))
  })

  it('o painel de quem preside: os ministros da igreja com o título, a consagração, a suspensão, a função e o ponto', async () => {
    const ministros = await valor<{ pessoa_id: string; titulo: string; titulo_suspenso: boolean; funcao: string | null; preside: boolean; voce: boolean }[]>(
      pastorA,
      'select public.ministros_da_igreja_para_editar($1) as v',
      [igrejaA],
    )
    const doPastor = ministros.find((m) => m.pessoa_id === pessoa[pastorA])!
    assert.deepEqual({ preside: doPastor.preside, voce: doPastor.voce }, { preside: true, voce: true })
    assert.equal(ministros.find((m) => m.pessoa_id === pessoa[ministro1])!.titulo, 'Presbítero')
    // o desenho mostra "em dia" (o secretário com acesso também vê se estão em dia)
    assert.equal((ministros.find((m) => m.pessoa_id === pessoa[ministro1]) as unknown as { em_dia: boolean }).em_dia, true)
    assert.ok(!ministros.some((m) => m.pessoa_id === pessoa[ministroB]))
    assert.ok(!JSON.stringify(ministros).includes('cpf'))
    await assert.rejects(chamar(pastorB, 'select public.ministros_da_igreja_para_editar($1)', [igrejaA]), erroComCodigo(SEM_PERMISSAO))
    await assert.rejects(chamar(pastorB, 'select public.ministros_da_igreja_para_editar($1)', [NAO_EXISTE]), erroComCodigo(SEM_PERMISSAO))
  })

  it('ninguém da secretaria do COMEP desfaz a mudança do próprio cadastro (portão de 27/11/2026, menor 7)', async () => {
    const secretariaMinistra = await usuarioAssociado('sm@teste.local', 'Ev. Sara Fictícia', igrejaA, false, 'Evangelista')
    await darPerfil(db, secretariaMinistra, 'secretaria')
    const id = await mudarFuncao(pastorA, pessoa[secretariaMinistra], 'Líder de louvor', null)
    const msg = await mensagemDoErro(desfazer(secretariaMinistra, id, 'Quero voltar.'))
    assert.match(msg, /^42501: Ninguém desfaz a mudança do próprio cadastro/)
    assert.equal((await vinculoAtual(pessoa[secretariaMinistra])).funcao, 'Líder de louvor')
    // outra pessoa da secretaria desfaz
    await desfazer(secretaria, id, 'A função não mudou.')
    assert.equal((await vinculoAtual(pessoa[secretariaMinistra])).funcao, 'Dirigente de congregação')
  })

  it('nada se apaga: as mudanças e os acessos ficam', async () => {
    await assert.rejects(db.query('delete from public.mudancas_igreja'), erroComCodigo(BLOQUEADO_PELO_BANCO))
    await assert.rejects(db.query('delete from public.igreja_editores'), erroComCodigo(BLOQUEADO_PELO_BANCO))
  })
})
