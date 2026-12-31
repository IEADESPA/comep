// #244 (31/12/2026, migração 20261231200000): tirar da diretoria da igreja o cargo lançado por engano. Rodar: npm test
//   - o cargo sai como se nunca tivesse valido: a linha fica arquivada, com quem tirou, quando e o motivo; a ata não muda, e a validade da
//     diretoria volta a ser o menor mandato de quem fica;
//   - o de Presidente: o acesso não muda, e abre "Quem preside a igreja?" com 7 dias da retirada; ela some se o cargo certo for lançado
//     para quem já tem o acesso. O que veio de eleição parcial: quem tinha saído volta;
//   - só a secretaria e a presidência, menos no próprio cargo; a igreja vê a retirada, nunca o motivo;
//   - devolver, enquanto a diretoria daquela ata valer, com o cargo vago e o ministro ainda associado.

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { como, criarBanco, criarUsuario, darPerfil, erroComCodigo, hojeEmBelem } from './ambiente.ts'

const SEM_PERMISSAO = '42501'
const MOTIVO = 'Ele é da diretoria de outra igreja (fictícia).'

const somar = (data: string, dias: number) => new Date(Date.parse(`${data}T12:00:00Z`) + dias * 86_400_000).toISOString().slice(0, 10)
const br = (data: string) => data.split('-').reverse().join('/')

type Membro = { cargo: string; pessoa_id?: string; nome?: string; inicio?: string; fim?: string; substitui_id?: string }
type ParaTirar = { id: string; impede: string | null; valido_ate: string; volta_id: string | null; pergunta: boolean; fica_sem_presidente: boolean; acesso: string | null; avisado: string | null }
type Tirado = {
  id: string
  devolvido_em: string | null
  tirado_por?: string
  motivo?: string
  impede?: string | null
  valido_ate?: string
  sai_id?: string | null
  pergunta?: boolean
  linha: Record<string, unknown>
}

describe('#244: o cargo lançado por engano na diretoria da igreja', () => {
  let db: PGlite
  let secretaria: string
  let outraSecretaria: string
  let presidencia: string
  const pessoa: Record<string, string> = {}
  const hoje = hojeEmBelem()
  const posse = somar(hoje, -100)
  const fim = somar(hoje, 1300)
  const cedo = somar(hoje, 300)
  let n = 0

  const chamar = async <T>(quem: string | null, sql: string, params: unknown[] = []) => (await como(db, quem, () => db.query<T>(sql, params))).rows
  const um = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]
  const erro = (texto: string | RegExp) => (e: unknown) => {
    const { code, message } = e as { code?: string; message: string }
    assert.equal(code, 'P0001', message)
    if (typeof texto === 'string') assert.equal(message, texto)
    else assert.match(message, texto)
    return true
  }
  /** Um ministro associado, com login. */
  const ministro = async (nome: string) => {
    const usuario = await criarUsuario(db, `ministro${++n}@teste.local`, nome)
    const { id } = await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [usuario])
    await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [id])
    pessoa[usuario] = id
    return { usuario, id, nome }
  }
  const mandar = async (igreja: string, diretoria: Membro[], extra: object = {}, quem = secretaria, pela = true) => {
    const caminho = `${igreja}/ata-${++n}.pdf`
    await chamar(quem, "insert into storage.objects (bucket_id, name) values ('igrejas', $1)", [caminho])
    const dados = { tipo: 'ata_diretoria', pela_secretaria: pela, partes: [{ caminho, nome: 'ata.pdf', tamanho: 1000 }], diretoria: diretoria.map((m) => ({ inicio: posse, fim, ...m })), ...extra }
    return (await chamar<{ id: string }>(quem, 'select public.enviar_documento_igreja($1, $2::jsonb) as id', [igreja, JSON.stringify(dados)]))[0].id
  }
  const acrescentar = (ata: string, diretoria: Membro[], quem = secretaria, pela = true) =>
    chamar(quem, 'select public.acrescentar_cargos($1, $2::jsonb)', [ata, JSON.stringify({ pela_secretaria: pela, diretoria: diretoria.map((m) => ({ inicio: posse, fim, ...m })) })])
  /** A igreja com quem tem o acesso (Presidente na ata, se `presidente` não disser outro) e três cargos escritos só pelo nome. */
  const igreja = async (opcoes: { presidente?: Membro; semAcesso?: boolean; outras?: Membro[] } = {}) => {
    const preside = await ministro(`Elias Fictício ${++n}`)
    const nome = `Igreja Fictícia ${n}`
    const { id } = await um<{ id: string }>("insert into public.igrejas (nome, natureza_juridica, ativada_em) values ($1, 'organizacao_religiosa', current_date) returning id", [nome])
    await db.query('insert into public.vinculos_igreja (pessoa_id, igreja_id, pastor_presidente) values ($1, $2, $3)', [preside.id, id, !opcoes.semAcesso])
    const ata = await mandar(id, [
      opcoes.presidente ?? { cargo: 'Presidente', pessoa_id: preside.id },
      ...(opcoes.outras ?? [
        { cargo: 'Vice-presidente', nome: 'Natan Fictício Ribeiro' },
        { cargo: 'Secretária', nome: 'Ana Clara Fictícia' },
        { cargo: '1º Tesoureiro', nome: 'Jonas Fictício Lima' },
      ]),
    ])
    return { id, nome, ata, preside }
  }
  const linhaDe = async (igrejaId: string, cargo: string) =>
    (await um<{ id: string }>('select id from public.igreja_diretoria where igreja_id = $1 and cargo = $2 order by criado_em desc, ordem desc limit 1', [igrejaId, cargo])).id
  const tirar = async (id: string, quem = secretaria, motivo: string | null = MOTIVO) =>
    (await chamar<{ r: { pergunta: boolean; avisado: string | null } }>(quem, 'select public.tirar_cargo_por_engano($1, $2) as r', [id, motivo]))[0].r
  const devolver = async (id: string, quem = secretaria, motivo: string | null = 'Conferi de novo: ele está nesta ata.') =>
    (await chamar<{ r: { pergunta: boolean; avisado: string | null } }>(quem, 'select public.devolver_cargo($1, $2) as r', [id, motivo]))[0].r
  const paraTirar = async (igrejaId: string, quem = secretaria) =>
    (await chamar<{ r: ParaTirar[] }>(quem, 'select public.cargos_para_tirar($1) as r', [igrejaId]))[0].r
  const conta = async (igrejaId: string, linha: string, quem = secretaria) => (await paraTirar(igrejaId, quem)).find((c) => c.id === linha) as ParaTirar
  const tirados = async (igrejaId: string, quem = secretaria) => (await chamar<{ r: Tirado[] }>(quem, 'select public.cargos_tirados($1) as r', [igrejaId]))[0].r
  const vigor = async (igrejaId: string) =>
    (await db.query<{ x: string }>("select g.cargo || ': ' || g.nome as x from interno.diretoria_que_vale($1) g order by g.ordem, g.cargo", [igrejaId])).rows.map((r) => r.x)
  const validade = async (ata: string) => (await um<{ v: string }>('select valido_ate::text as v from public.igreja_documentos where id = $1', [ata])).v
  const acesso = async (igrejaId: string) =>
    (await db.query<{ p: string }>('select pessoa_id as p from public.vinculos_igreja where igreja_id = $1 and pastor_presidente and fim is null', [igrejaId])).rows.map((r) => r.p)
  const duvidas = async (igrejaId: string) =>
    chamar<{ cargo: string; eleito: string; posse: string; prazo: string; quem_tem_id: string; cargo_tirado: boolean; documento_id: string }>(
      secretaria,
      'select cargo, eleito, posse::text as posse, prazo::text as prazo, quem_tem_id, cargo_tirado, documento_id from public.listar_duvidas_quem_preside($1)',
      [igrejaId],
    )
  const acertos = async (igrejaId: string) =>
    (await db.query<{ x: string }>("select coalesce(acerto, 'aberta') || coalesce(': ' || motivo_acerto, '') as x from public.duvidas_quem_preside where igreja_id = $1 order by criado_em", [igrejaId])).rows.map((r) => r.x)
  const avisos = async (p: string, titulo: string) =>
    (await db.query<{ texto: string; link: string | null }>('select texto, link from public.notificacoes where pessoa_id = $1 and titulo = $2 order by criado_em', [p, titulo])).rows

  before(async () => {
    db = await criarBanco()
    secretaria = await criarUsuario(db, 'secretaria@teste.local', 'Rute Fictícia Almeida')
    outraSecretaria = await criarUsuario(db, 'secretaria2@teste.local', 'Marta Fictícia Souza')
    presidencia = await criarUsuario(db, 'presidencia@teste.local', 'Paulo Fictício Pereira')
    await darPerfil(db, secretaria, 'secretaria')
    await darPerfil(db, outraSecretaria, 'secretaria')
    await darPerfil(db, presidencia, 'presidencia')
  })

  it('o cargo sai na hora, a validade volta a ser a de quem fica, nada se apaga, e quem preside é avisado', async () => {
    const g = await igreja()
    const davi = await ministro('Davi Fictício Moura')
    await acrescentar(g.ata, [{ cargo: '2º Tesoureiro', pessoa_id: davi.id, fim: cedo }])
    assert.equal(await validade(g.ata), cedo)
    const linha = await linhaDe(g.id, '2º Tesoureiro')
    assert.deepEqual(await conta(g.id, linha), { id: linha, impede: null, valido_ate: fim, volta_id: null, pergunta: false, fica_sem_presidente: false, acesso: g.preside.nome, avisado: g.preside.nome })

    assert.deepEqual(await tirar(linha), { pergunta: false, avisado: g.preside.nome })
    assert.equal(await validade(g.ata), fim)
    assert.deepEqual(await vigor(g.id), [`Presidente: ${g.preside.nome}`, 'Vice-presidente: Natan Fictício Ribeiro', 'Secretária: Ana Clara Fictícia', '1º Tesoureiro: Jonas Fictício Lima'])
    assert.deepEqual([await duvidas(g.id), await acesso(g.id)], [[], [g.preside.id]])
    // a linha fica guardada, e a auditoria tem quem tirou e o motivo
    assert.equal((await um<{ a: boolean }>('select arquivado_em is not null as a from public.igreja_diretoria where id = $1', [linha])).a, true)
    const auditoria = await um<{ motivo: string; usuario: string }>(
      "select dados_depois ->> 'motivo' as motivo, usuario_id as usuario from public.auditoria where tabela = 'igreja_cargos_tirados' order by id desc limit 1",
    )
    assert.deepEqual(auditoria, { motivo: MOTIVO, usuario: secretaria })
    assert.deepEqual(await avisos(g.preside.id, 'Cargo tirado da diretoria'), [
      {
        texto: `${g.nome}: a secretaria tirou o cargo de 2º Tesoureiro (${davi.nome}), lançado por engano na ata de ${br(posse)}. A diretoria vale até ${br(fim)}.`,
        link: '/minha-igreja/diretoria',
      },
    ])
    // a pessoa do cargo não perdeu acesso nenhum: não é avisada
    assert.equal((await db.query('select 1 from public.notificacoes where pessoa_id = $1', [davi.id])).rows.length, 0)
    // a segunda vez, na página velha
    await assert.rejects(tirar(linha, outraSecretaria), erro('Este cargo já foi tirado. Atualize a página.'))
    await assert.rejects(db.query('delete from public.igreja_cargos_tirados'))
  })

  it('só a secretaria e a presidência tiram e devolvem; a igreja vê a retirada sem o motivo, e a outra igreja não vê nada', async () => {
    const g = await igreja()
    const outra = await igreja()
    const comum = await ministro('Ministro Comum Fictício')
    const tesouraria = await criarUsuario(db, `tesouraria${n}@teste.local`, 'Tesoureira Fictícia do Comep')
    await darPerfil(db, tesouraria, 'tesouraria')
    const linha = await linhaDe(g.id, '1º Tesoureiro')
    const naoExiste = '00000000-0000-4000-8000-000000000000'
    for (const quem of [g.preside.usuario, outra.preside.usuario, comum.usuario, tesouraria, null]) {
      for (const id of [linha, naoExiste]) {
        await assert.rejects(tirar(id, quem as string), erroComCodigo(SEM_PERMISSAO))
        await assert.rejects(devolver(id, quem as string), erroComCodigo(SEM_PERMISSAO))
      }
      await assert.rejects(paraTirar(g.id, quem as string), erroComCodigo(SEM_PERMISSAO))
      await assert.rejects(chamar(quem, 'select * from public.igreja_cargos_tirados'), erroComCodigo(SEM_PERMISSAO))
    }
    await assert.rejects(tirar(naoExiste), erro(/^Só sai por aqui o cargo da diretoria em vigor/))
    await assert.rejects(devolver(naoExiste), erro(/já foi devolvido, ou não foi tirado/))
    await tirar(linha, presidencia)
    assert.match((await avisos(g.preside.id, 'Cargo tirado da diretoria'))[0].texto, /: a presidência do COMEP tirou o cargo/)

    const [completo] = await tirados(g.id)
    assert.deepEqual([completo.tirado_por, completo.motivo, completo.impede, completo.valido_ate], ['Paulo Fictício Pereira', MOTIVO, null, fim])
    const [daIgreja] = await tirados(g.id, g.preside.usuario)
    assert.deepEqual(Object.keys(daIgreja).sort(), ['devolvido_em', 'id', 'linha', 'tirado_em'])
    assert.deepEqual([daIgreja.linha.cargo, daIgreja.linha.nome, daIgreja.linha.documento_id], ['1º Tesoureiro', 'Jonas Fictício Lima', g.ata])
    for (const quem of [outra.preside.usuario, comum.usuario, tesouraria, null])
      for (const id of [g.id, naoExiste]) await assert.rejects(tirados(id, quem as string), erroComCodigo(SEM_PERMISSAO))
  })

  it('o motivo é obrigatório, de 3 a 500 letras, para tirar e para devolver', async () => {
    const g = await igreja()
    const linha = await linhaDe(g.id, '1º Tesoureiro')
    for (const ruim of [null, '', '  ', 'ab', '\u200b\u200b\u200b\u200b', 'x'.repeat(501)]) await assert.rejects(tirar(linha, secretaria, ruim), erro('Escreva por que foi engano (de 3 a 500 letras): fica na auditoria.'))
    await tirar(linha)
    const [t] = await tirados(g.id)
    for (const ruim of [null, '', 'ab', 'x'.repeat(501)]) await assert.rejects(devolver(t.id, secretaria, ruim), erro('Escreva por que devolver (de 3 a 500 letras): fica na auditoria.'))
  })

  it('ninguém tira nem devolve o próprio cargo, ligado ao cadastro ou escrito só pelo nome', async () => {
    const PROPRIO = 'É o seu cargo: outra pessoa da secretaria ou da presidência precisa fazer isso.'
    const associada = await ministro('Secretária Associada Fictícia')
    await darPerfil(db, associada.usuario, 'secretaria')
    const g = await igreja({ outras: [{ cargo: 'Secretária', pessoa_id: associada.id }, { cargo: 'Conselheira', nome: 'Pra. SECRETÁRIA Associada Ficticia' }, { cargo: 'Tesoureiro', nome: 'Jonas Fictício Lima' }] })
    for (const cargo of ['Secretária', 'Conselheira']) {
      const linha = await linhaDe(g.id, cargo)
      assert.equal((await conta(g.id, linha, associada.usuario)).impede, PROPRIO)
      await assert.rejects(tirar(linha, associada.usuario), erro(PROPRIO))
      await tirar(linha)
      const t = (await tirados(g.id, associada.usuario)).find((x) => x.linha.cargo === cargo) as Tirado
      assert.equal(t.impede, PROPRIO)
      await assert.rejects(devolver(t.id, associada.usuario), erro(PROPRIO))
    }
    await tirar(await linhaDe(g.id, 'Tesoureiro'), associada.usuario)
  })

  it('o único cargo da ata não sai; nem o de outra diretoria, o ainda não conferido e o já substituído', async () => {
    const g = await igreja({ outras: [] })
    const unico = await linhaDe(g.id, 'Presidente')
    const frase = 'Este é o único cargo da ata. Se a ata inteira está errada, registre a ata certa.'
    assert.equal((await conta(g.id, unico)).impede, frase)
    await assert.rejects(tirar(unico), erro(frase))
    await acrescentar(g.ata, [{ cargo: 'Tesoureiro', nome: 'Jonas Fictício Lima' }], g.preside.usuario, false)
    await assert.rejects(tirar(await linhaDe(g.id, 'Tesoureiro')), erro(/^Só sai por aqui o cargo da diretoria em vigor/))
    await assert.rejects(tirar(unico), erro(frase))
    // a ata da próxima diretoria
    await mandar(g.id, [{ cargo: 'Presidente', pessoa_id: g.preside.id, inicio: somar(fim, 1), fim: somar(fim, 900) }, { cargo: 'Vice', nome: 'Natan Fictício Ribeiro', inicio: somar(fim, 1), fim: somar(fim, 900) }])
    await assert.rejects(tirar(await linhaDe(g.id, 'Vice')), erro(/^Só sai por aqui o cargo da diretoria em vigor/))
  })

  it('o cargo que veio de eleição parcial: quem tinha saído volta; ao devolver, sai de novo', async () => {
    const g = await igreja()
    const ana = await linhaDe(g.id, 'Secretária')
    await mandar(g.id, [{ cargo: 'Secretária', nome: 'Lídia Fictícia Prado', inicio: somar(hoje, -10), fim: cedo, substitui_id: ana }], { recompoe_id: g.ata })
    const lidia = await linhaDe(g.id, 'Secretária')
    assert.equal(await validade(g.ata), cedo)
    const c = await conta(g.id, lidia)
    assert.deepEqual([c.impede, c.volta_id, c.valido_ate], [null, ana, fim])
    await tirar(lidia)
    assert.ok((await vigor(g.id)).includes('Secretária: Ana Clara Fictícia'))
    assert.equal(await validade(g.ata), fim)
    const [t] = await tirados(g.id)
    assert.deepEqual([t.impede, t.sai_id, t.valido_ate], [null, ana, cedo])
    assert.deepEqual(await devolver(t.id), { pergunta: false, avisado: g.preside.nome })
    assert.deepEqual((await vigor(g.id)).filter((x) => x.startsWith('Secret')), ['Secretária: Lídia Fictícia Prado'])
    assert.deepEqual([await validade(g.ata), (await um<{ e: string }>('select encerrado_em::text as e from public.igreja_diretoria where id = $1', [ana])).e], [cedo, somar(hoje, -11)])
    assert.deepEqual(await avisos(g.preside.id, 'Cargo devolvido à diretoria'), [
      { texto: `${g.nome}: a secretaria devolveu o cargo de Secretária (Lídia Fictícia Prado), da ata de ${br(somar(hoje, -10))}. A diretoria vale até ${br(cedo)}.`, link: '/minha-igreja/diretoria' },
    ])
    await assert.rejects(devolver(t.id), erro(/já foi devolvido/))
    // quem foi substituído já não está na diretoria de hoje
    await assert.rejects(tirar(ana), erro(/^Só sai por aqui/))
    // e pode ser tirado de novo
    await tirar(await linhaDe(g.id, 'Secretária'))
    assert.equal((await tirados(g.id)).length, 2)
  })

  it('a eleição parcial que troca o cargo: a que espera a conferência impede; a conferida com a posse por vir, também', async () => {
    const g = await igreja()
    const linha = await linhaDe(g.id, '1º Tesoureiro')
    const eleito = { cargo: '1º Tesoureiro', nome: 'Pedro Fictício Nunes', inicio: somar(hoje, 20), substitui_id: linha }
    const parcial = await mandar(g.id, [eleito], { recompoe_id: g.ata }, g.preside.usuario, false)
    await assert.rejects(tirar(linha), erro('Uma eleição parcial que troca este cargo espera a conferência. Confira ou recuse essa ata primeiro.'))
    await chamar(secretaria, 'select public.conferir_documento_igreja($1, true, null)', [parcial])
    await assert.rejects(tirar(linha), erro('O cargo de 1º Tesoureiro já foi substituído por outra eleição parcial.'))
    // e o cargo já tirado não se troca mais: a linha chega ao banco e volta
    const vice = await linhaDe(g.id, 'Vice-presidente')
    await tirar(vice)
    await assert.rejects(
      db.query('insert into public.igreja_diretoria (igreja_id, documento_id, ordem, cargo, nome, inicio, fim, substitui_id) values ($1, $2, 9, $3, $4, $5, $6, $7)', [g.id, parcial, 'Vice-presidente', 'Outro Fictício Vice', hoje, fim, vice]),
      erro('O cargo que muda tem de ser da diretoria em vigor desta igreja.'),
    )
  })

  describe('o cargo de Presidente', () => {
    it('o acesso continua com quem tem, e abre a pergunta com 7 dias da retirada; o cargo certo, para quem já tem o acesso, responde', async () => {
      const josue = await ministro('Josué Fictício Neto')
      const g = await igreja({ presidente: { cargo: 'Presidente', pessoa_id: josue.id } })
      // a ata com outro presidente já tinha aberto a pergunta (#254), atrasada: com a retirada, ela é outra, com 7 dias
      assert.deepEqual((await duvidas(g.id)).map((d) => [d.cargo_tirado, d.prazo]), [[false, somar(posse, 7)]])
      const linha = await linhaDe(g.id, 'Presidente')
      const c = await conta(g.id, linha)
      assert.deepEqual([c.pergunta, c.fica_sem_presidente], [true, true])
      assert.deepEqual(await tirar(linha), { pergunta: true, avisado: g.preside.nome })
      assert.deepEqual(await acesso(g.id), [g.preside.id])
      assert.deepEqual(await duvidas(g.id), [
        { cargo: 'Presidente', eleito: josue.nome, posse: hoje, prazo: somar(hoje, 7), quem_tem_id: g.preside.id, cargo_tirado: true, documento_id: g.ata },
      ])
      // outro cargo, ou o presidente que não é quem tem o acesso: a pergunta fica
      await acrescentar(g.ata, [{ cargo: '2º Tesoureiro', pessoa_id: g.preside.id }])
      assert.equal((await duvidas(g.id)).length, 1)
      // mandado pela igreja, só conta depois de conferido
      await acrescentar(g.ata, [{ cargo: 'Pastor Presidente', pessoa_id: g.preside.id }], g.preside.usuario, false)
      assert.equal((await duvidas(g.id)).length, 1)
      await chamar(secretaria, 'select public.conferir_cargos_acrescentados($1, $2, true, null)', [g.ata, [await linhaDe(g.id, 'Pastor Presidente')]])
      assert.deepEqual(await duvidas(g.id), [])
      assert.deepEqual(await acertos(g.id), ['continua: O cargo de presidente foi lançado na diretoria para quem já tinha o acesso.'])
      assert.deepEqual(await acesso(g.id), [g.preside.id])
    })

    it('o cargo certo lançado para outra pessoa, ou por quem tem o acesso, não responde', async () => {
      const chefe = await ministro('Presidente e Secretário Fictício')
      await darPerfil(db, chefe.usuario, 'secretaria')
      const g = await igreja({ presidente: { cargo: 'Presidente', nome: 'Josué Fictício Errado' } })
      await db.query('update public.vinculos_igreja set pastor_presidente = false where igreja_id = $1', [g.id])
      await db.query('insert into public.vinculos_igreja (pessoa_id, igreja_id, pastor_presidente) values ($1, $2, true)', [chefe.id, g.id])
      await tirar(await linhaDe(g.id, 'Presidente'))
      assert.equal((await duvidas(g.id))[0].quem_tem_id, chefe.id)
      await acrescentar(g.ata, [{ cargo: 'Presidente', pessoa_id: chefe.id }], chefe.usuario)
      assert.equal((await duvidas(g.id)).length, 1)
      // nem quando outra pessoa mexe noutro cargo depois
      await tirar(await linhaDe(g.id, '1º Tesoureiro'))
      assert.equal((await duvidas(g.id)).length, 1)
      await tirar(await linhaDe(g.id, 'Presidente'))
      await acrescentar(g.ata, [{ cargo: 'Presidente', nome: 'Outro Fictício Presidente' }])
      assert.equal((await duvidas(g.id)).length, 1)
    })

    it('com o presidente certo também na diretoria, tirar o errado não abre a pergunta e fecha a que era sobre ele', async () => {
      const josue = await ministro('Josué Fictício Dois')
      const g = await igreja({ outras: [{ cargo: 'Presidente', pessoa_id: josue.id }, { cargo: 'Tesoureiro', nome: 'Jonas Fictício Lima' }] })
      assert.equal((await duvidas(g.id))[0].eleito, josue.nome)
      const { id: errado } = await um<{ id: string }>('select id from public.igreja_diretoria where igreja_id = $1 and pessoa_id = $2', [g.id, josue.id])
      const c = await conta(g.id, errado)
      assert.deepEqual([c.pergunta, c.fica_sem_presidente], [false, false])
      await tirar(errado)
      assert.deepEqual(await acertos(g.id), ['continua: O cargo que deixava a dúvida foi tirado da diretoria: tinha sido lançado por engano.'])
    })

    it('a igreja sem ninguém com o acesso: sai sem pergunta, e ninguém é avisado', async () => {
      const g = await igreja({ semAcesso: true })
      assert.deepEqual(await tirar(await linhaDe(g.id, 'Presidente')), { pergunta: false, avisado: null })
      assert.deepEqual(await duvidas(g.id), [])
    })

    it('a pergunta aberta por uma retirada não ganha prazo com a seguinte, e a ata nova com outro presidente a troca', async () => {
      const g = await igreja({ presidente: { cargo: 'Presidente', nome: 'Josué Fictício Três' } })
      await tirar(await linhaDe(g.id, 'Presidente'))
      const ontem = "posse = posse - 3, prazo = prazo - 3"
      await db.exec('alter table public.duvidas_quem_preside disable trigger duvida_deixa_o_cargo_tirado')
      await db.query(`update public.duvidas_quem_preside set ${ontem} where igreja_id = $1`, [g.id])
      await db.exec('alter table public.duvidas_quem_preside enable trigger duvida_deixa_o_cargo_tirado')
      await acrescentar(g.ata, [{ cargo: 'Presidente', nome: 'Samuel Fictício Quatro' }])
      await tirar(await linhaDe(g.id, 'Presidente'))
      assert.deepEqual((await duvidas(g.id)).map((d) => [d.eleito, d.posse, d.prazo]), [['Samuel Fictício Quatro', hoje, somar(hoje, 4)]])
      const nova = await mandar(g.id, [{ cargo: 'Presidente', nome: 'Tiago Fictício Cinco', inicio: hoje }, { cargo: 'Vice', nome: 'Natan Fictício Ribeiro', inicio: hoje }])
      assert.deepEqual((await duvidas(g.id)).map((d) => [d.eleito, d.cargo_tirado, d.documento_id]), [['Tiago Fictício Cinco', false, nova]])
    })

    it('o único cargo de quem tem o acesso, de outro nome ("Pastor titular"), também abre a pergunta', async () => {
      const g = await igreja({ outras: [{ cargo: 'Vice-presidente', nome: 'Natan Fictício Ribeiro' }] })
      await tirar(await linhaDe(g.id, 'Presidente'))
      await acrescentar(g.ata, [{ cargo: 'Pastor titular', pessoa_id: g.preside.id }])
      await db.query("update public.duvidas_quem_preside set acerto = 'mudou', acertada_em = now() where igreja_id = $1", [g.id])
      const c = await conta(g.id, await linhaDe(g.id, 'Pastor titular'))
      assert.deepEqual([c.pergunta, c.fica_sem_presidente], [true, false])
    })

    it('devolver o presidente de quem tem o acesso fecha a pergunta; o de outra pessoa a volta para a da ata', async () => {
      const g = await igreja()
      await tirar(await linhaDe(g.id, 'Presidente'))
      assert.equal((await duvidas(g.id)).length, 1)
      const [t] = await tirados(g.id)
      assert.equal(t.pergunta, false)
      await devolver(t.id)
      assert.deepEqual([await duvidas(g.id), (await acertos(g.id)).length], [[], 1])

      const h = await igreja({ presidente: { cargo: 'Presidente', nome: 'Josué Fictício Seis' } })
      for (const respondida of [false, true]) {
        await tirar(await linhaDe(h.id, 'Presidente'))
        if (respondida) await db.query("update public.duvidas_quem_preside set acerto = 'mudou', acertada_em = now() where igreja_id = $1 and acertada_em is null", [h.id])
        const [u] = await tirados(h.id)
        assert.equal(u.pergunta, true)
        assert.equal((await devolver(u.id)).pergunta, true)
        assert.deepEqual((await duvidas(h.id)).map((d) => [d.eleito, d.posse, d.prazo, d.cargo_tirado]), [['Josué Fictício Seis', posse, somar(posse, 7), false]])
      }
      assert.deepEqual(await acesso(h.id), [h.preside.id])
    })
  })

  describe('devolver', () => {
    it('não dá com o cargo já de outra pessoa, também escrito de outro jeito; tirado o outro, dá', async () => {
      const g = await igreja()
      await acrescentar(g.ata, [{ cargo: '2º Tesoureiro', nome: 'Davi Fictício Lima' }])
      await tirar(await linhaDe(g.id, '2º Tesoureiro'))
      await acrescentar(g.ata, [{ cargo: 'Segunda Tesoureira', nome: 'Lúcia Fictícia Rocha' }])
      const FRASE = 'Não dá para devolver: o cargo de 2º Tesoureiro já é de Lúcia Fictícia Rocha.'
      const [t] = await tirados(g.id)
      assert.equal(t.impede, FRASE)
      await assert.rejects(devolver(t.id), erro(FRASE))
      await tirar(await linhaDe(g.id, 'Segunda Tesoureira'))
      await devolver(t.id)
      // e agora é a Lúcia que não volta
      const lucia = (await tirados(g.id)).find((x) => x.linha.cargo === 'Segunda Tesoureira') as Tirado
      assert.equal(lucia.impede, 'Não dá para devolver: o cargo de Segunda Tesoureira já é de Davi Fictício Lima.')
    })

    it('os dois conselheiros da mesma ata: tirar um não impede devolvê-lo por causa do outro', async () => {
      const g = await igreja({ outras: [{ cargo: 'Conselheiro', nome: 'Primeiro Conselheiro Fictício' }, { cargo: 'Conselheiro', nome: 'Segundo Conselheiro Fictício' }] })
      await tirar(await linhaDe(g.id, 'Conselheiro'))
      assert.equal((await tirados(g.id))[0].impede, null)
    })

    it('não dá para o ministro que não é mais associado, nem quando a diretoria daquela ata deixou de valer', async () => {
      const g = await igreja()
      const samuel = await ministro('Samuel Fictício Teixeira')
      await acrescentar(g.ata, [{ cargo: '2º Secretário', pessoa_id: samuel.id }])
      await tirar(await linhaDe(g.id, '2º Secretário'))
      await db.query("update public.associados set situacao = 'desligado' where pessoa_id = $1", [samuel.id])
      const [t] = await tirados(g.id)
      assert.equal(t.impede, `Não dá para devolver: ${samuel.nome} não é mais associado ao COMEP.`)
      await assert.rejects(devolver(t.id), erro(/não é mais associado/))
      await mandar(g.id, [{ cargo: 'Presidente', pessoa_id: g.preside.id, inicio: hoje }])
      assert.equal((await tirados(g.id))[0].impede, 'Outra diretoria já está em vigor. Aqui fica só o registro.')
      await db.query('update public.igreja_documentos set valido_ate = $2 where id = $1', [g.ata, somar(hoje, -1)])
      await assert.rejects(devolver(t.id), erro(`O mandato desta ata terminou em ${br(somar(hoje, -1))}. Aqui fica só o registro.`))
    })
  })

  it('quem perde o acesso aos ministros da igreja, que tinha pelo cargo, é avisado', async () => {
    const g = await igreja()
    const lia = await ministro('Lia Fictícia Secretária')
    await db.query('insert into public.vinculos_igreja (pessoa_id, igreja_id) values ($1, $2)', [lia.id, g.id])
    await acrescentar(g.ata, [{ cargo: '1ª Secretária', pessoa_id: lia.id }])
    const linha = await linhaDe(g.id, '1ª Secretária')
    await db.query('insert into public.igreja_editores (igreja_id, pessoa_id, diretoria_id, cargo, ate, confirmou_estatuto, dado_por) values ($1, $2, $3, $4, $5, true, $6)', [g.id, lia.id, linha, '1ª Secretária', fim, g.preside.id])
    const edita = async () => (await chamar(lia.usuario, 'select * from public.minhas_igrejas_para_editar()')).length
    // a igreja sem documentos pode não estar regular: a conta é só do cargo
    const antes = await edita()
    await tirar(linha)
    assert.equal(await edita(), 0)
    assert.equal((await avisos(lia.id, 'O seu acesso aos ministros da igreja terminou')).length, 1)
    await devolver((await tirados(g.id))[0].id)
    assert.equal(await edita(), antes)
  })

  it('o cargo para comparar: gênero, ordinal, acento e "(a)" não separam; cargos diferentes, sim', async () => {
    const igual = async (a: string, b: string) => (await um<{ i: boolean }>('select interno.cargo_para_comparar($1) = interno.cargo_para_comparar($2) as i', [a, b])).i
    for (const [a, b] of [
      ['2º Tesoureiro', '2ª tesoureira'],
      ['2º Tesoureiro', 'Segundo Tesoureiro(a)'],
      ['1o. Secretário', 'Primeira Secretaria'],
      ['Presidente', 'Pastor Presidente'],
      ['Diretora de Patrimônio', 'Diretor de Patrimonio'],
    ])
      assert.equal(await igual(a, b), true, `${a} = ${b}`)
    for (const [a, b] of [
      ['1º Tesoureiro', '2º Tesoureiro'],
      ['Tesoureiro', 'Secretário'],
      ['Presidente', 'Vice-presidente'],
      ['1º Vice-presidente', '2º Vice-presidente'],
    ])
      assert.equal(await igual(a, b), false, `${a} <> ${b}`)
  })
})
