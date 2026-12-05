// A Q5 da rodada 38 (decisão do presidente de 27/11/2026): para ativar a igreja bastam os dados, o endereço, quem
// preside e o Cartão CNPJ conferido. O estatuto, a ata e o alvará podem vir nos 30 dias depois da ativação, pelas
// regras de 26/11/2026 (contados de igrejas.ativada_em). A igreja sem a ata ativa (decisão de 28/11/2026): o item da
// diretoria deixa de ser exigido e é conferido quando a ata chegar, mas o item RECUSADO barra (29/11/2026). Na fila,
// só o Cartão CNPJ barra. Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

const SEM_PERMISSAO = '42501'
const BLOQUEADO_PELO_BANCO = 'P0001'

/** Barrado pela regra certa: o código e a mensagem (outra trava pode dar o mesmo código). */
const barrado = (codigo: string, mensagem: RegExp) => (e: { code?: string; message?: string }) => e.code === codigo && mensagem.test(e.message ?? '')
const SEM_CARTAO = barrado(BLOQUEADO_PELO_BANCO, /o Cartão CNPJ precisa estar conferido/)
const CARTAO_NA_FILA = barrado(BLOQUEADO_PELO_BANCO, /Cartão CNPJ esperando a conferência/)
const SEM_OS_ITENS = barrado(BLOQUEADO_PELO_BANCO, /os dados e o endereço da igreja precisam estar aprovados/)
const DIRETORIA_RECUSADA = barrado(BLOQUEADO_PELO_BANCO, /"Presidente e diretoria" foi recusado/)
const SEM_QUEM_PRESIDE = barrado(BLOQUEADO_PELO_BANCO, /falta quem preside/)
const FORA_DA_ANALISE = barrado(BLOQUEADO_PELO_BANCO, /não está em análise/)

type Situacao = {
  situacao: string
  vencidos: string[]
  nunca_vieram: string[]
  pendencias: string[]
  pendencias_ate: string | null
  suspensa_desde: string | null
  perfil_bloqueado: boolean
  mandato_ate: string | null
  natureza_prazo: string | null
  ativada_em: string | null
}

// CNPJs fictícios com os dígitos certos (gerados pela regra da Receita, sem ligação com ninguém)
function cnpjFicticio(base: string): string {
  const v = base.split('').map((c) => c.charCodeAt(0) - 48)
  const dv = (pesos: number[]) => {
    const soma = pesos.reduce((s, p, i) => s + v[i] * p, 0)
    return soma % 11 < 2 ? 0 : 11 - (soma % 11)
  }
  v.push(dv([5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]))
  v.push(dv([6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]))
  return base + v.slice(12).join('')
}

describe('Ativar a igreja — a Q5 (os dados, o endereço, quem preside e o Cartão CNPJ)', () => {
  let db: PGlite
  let secretaria: string
  let presidencia: string
  let tesouraria: string
  let denominacao: string
  let origem: string
  const pessoa: Record<string, string> = {}
  let arquivos = 0
  let pastores = 0
  let cnpjs = 100

  const chamar = (quem: string | null, sql: string, params: unknown[] = []) => como(db, quem, () => db.query(sql, params))
  const um = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]
  const valor = async <T>(quem: string, sql: string, params: unknown[] = []) => (await chamar(quem, sql, params)).rows[0] as T
  const hoje = async (dias = 0) => (await um<{ d: string }>('select (current_date + $1::int)::text as d', [dias])).d
  const situacao = async (igreja: string, dia?: string) =>
    dia
      ? (await um<{ s: Situacao }>('select interno.situacao_igreja($1, $2::date) as s', [igreja, dia])).s
      : (await um<{ s: Situacao }>('select interno.situacao_igreja($1) as s', [igreja])).s
  const tenhoPerfil = async (quem: string, perfil: string) =>
    (await valor<{ t: boolean }>(quem, 'select interno.tenho_perfil($1::public.perfil_acesso) as t', [perfil])).t
  const arquivo = async (quem: string, igreja: string) => {
    const caminho = `${igreja}/q5-${++arquivos}.pdf`
    await chamar(quem, "insert into storage.objects (bucket_id, name) values ('igrejas', $1)", [caminho])
    return caminho
  }
  const enviar = async (quem: string, igreja: string, dados: Record<string, unknown>) =>
    (await valor<{ id: string }>(quem, 'select public.enviar_documento_igreja($1, $2::jsonb) as id', [igreja, JSON.stringify(dados)])).id
  const cartao = async (quem: string, igreja: string, natureza = 'organizacao_religiosa') =>
    enviar(quem, igreja, { tipo: 'cartao_cnpj', natureza, partes: [{ caminho: await arquivo(quem, igreja) }] })
  const ataDe = async (pastor: string, igreja: string) =>
    enviar(pastor, igreja, {
      tipo: 'ata_diretoria',
      partes: [{ caminho: await arquivo(pastor, igreja) }],
      diretoria: [{ cargo: 'Presidente', pessoa_id: pessoa[pastor], inicio: await hoje(-30), fim: await hoje(1430) }],
    })
  const conferir = (quem: string, doc: string, aceito = true, motivo: string | null = null) =>
    chamar(quem, 'select public.conferir_documento_igreja($1, $2, $3)', [doc, aceito, motivo])
  const item = (quem: string, igreja: string, nome: string, aceito = true, motivo: string | null = null) =>
    chamar(quem, 'select public.conferir_item_igreja($1, $2, $3, $4)', [igreja, nome, aceito, motivo])
  const ativar = (quem: string | null, igreja: string) => chamar(quem, 'select public.ativar_igreja($1)', [igreja])
  const situacaoDoDocumento = async (id: string) =>
    (await um<{ s: string }>('select situacao::text as s from public.igreja_documentos where id = $1', [id])).s
  const situacaoDoItem = async (igreja: string, nome: string) =>
    (await um<{ s: string }>('select situacao::text as s from public.igreja_analise_itens where igreja_id = $1 and item = $2', [igreja, nome])).s
  const cadastro = async (igreja: string) =>
    um<{ cadastro: string; ativada_em: string | null }>('select cadastro::text, ativada_em::text from public.igrejas where id = $1', [igreja])

  /**
   * Um ministro associado (com login) de outra igreja, que pede o cadastro da igreja nova. Em regularização (a regra de
   * 27/11/2026), ele foi aprovado com a igreja só escrita: sem vínculo, com a linha aberta em ministros_a_ligar.
   */
  async function pastorNovo({ emRegularizacao = false } = {}) {
    const n = ++pastores
    const usuario = await criarUsuario(db, `pastor${n}@q5.local`, `Pastor Fictício Número ${n}`)
    const p = await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [usuario])
    pessoa[usuario] = p.id
    await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [p.id])
    if (emRegularizacao) {
      await db.query("insert into public.ministros_a_ligar (pessoa_id, igreja_informada, pastor_presidente) values ($1, 'Igreja Escrita Fictícia', true)", [
        p.id,
      ])
    } else {
      await db.query('insert into public.vinculos_igreja (pessoa_id, igreja_id, pastor_presidente) values ($1, $2, false)', [p.id, origem])
    }
    return usuario
  }
  /** A igreja pedida pelo pastor (em análise), com os itens "dados", "endereco" e "diretoria" ainda em análise. */
  async function pedida(natureza = 'organizacao_religiosa', { emRegularizacao = false } = {}) {
    const pastor = await pastorNovo({ emRegularizacao })
    const igreja = (
      await valor<{ id: string }>(pastor, 'select public.pedir_cadastro_igreja($1::jsonb) as id', [
        JSON.stringify({
          nome: `Igreja Pedida Fictícia ${pastores}`,
          denominacao_id: denominacao,
          cnpj: cnpjFicticio(`55443322${String(++cnpjs).padStart(4, '0')}`),
          natureza_juridica: natureza,
          endereco: 'Rua Fictícia, 10',
          telefone: '(94) 90000-1111',
        }),
      ])
    ).id
    return { pastor, igreja }
  }
  /** A igreja pronta pela Q5: os dados e o endereço aprovados e o Cartão CNPJ conferido; a diretoria em análise. */
  async function prontaPelaQ5(natureza = 'organizacao_religiosa') {
    const { pastor, igreja } = await pedida(natureza)
    await conferir(secretaria, await cartao(pastor, igreja, natureza))
    await item(secretaria, igreja, 'dados')
    await item(secretaria, igreja, 'endereco')
    return { pastor, igreja }
  }

  before(async () => {
    db = await criarBanco()
    // aqui as igrejas nascem com a ativação de verdade (o ambiente dos testes antigos põe um dia que não chega)
    await db.exec('alter table public.igrejas alter column ativada_em drop default')
    secretaria = await criarUsuario(db, 'secretaria@q5.local', 'Secretaria da Q5')
    await darPerfil(db, secretaria, 'secretaria')
    presidencia = await criarUsuario(db, 'presidencia@q5.local', 'Presidência da Q5')
    await darPerfil(db, presidencia, 'presidencia')
    tesouraria = await criarUsuario(db, 'tesouraria@q5.local', 'Tesouraria da Q5')
    await darPerfil(db, tesouraria, 'tesouraria')
    denominacao = (await um<{ id: string }>("insert into public.denominacoes (nome) values ('Denominação da Q5 (fictícia)') returning id")).id
    origem = (await um<{ id: string }>("insert into public.igrejas (nome, denominacao_id, ativada_em) values ('Igreja de Origem (fictícia)', $1, current_date - 400) returning id", [denominacao])).id
  })

  describe('o que ativa agora', () => {
    it('sem o estatuto, sem a ata e sem o alvará: ativa com os dados, o endereço, quem preside e o Cartão conferido', async () => {
      const { pastor, igreja } = await prontaPelaQ5()
      assert.equal(await situacaoDoItem(igreja, 'diretoria'), 'analise')
      await ativar(secretaria, igreja)
      assert.deepEqual(await cadastro(igreja), { cadastro: 'completo', ativada_em: await hoje(0) })
      // o pastor que cadastrou vira o pastor presidente dela
      assert.equal(await tenhoPerfil(pastor, 'presidente_igreja'), true)
      const presidente = await um<{ n: number }>(
        'select count(*)::int as n from public.vinculos_igreja where pessoa_id = $1 and igreja_id = $2 and pastor_presidente and fim is null and arquivado_em is null',
        [pessoa[pastor], igreja],
      )
      assert.equal(presidente.n, 1)
      // o item da diretoria fica como estava: a diretoria e o mandato são conferidos quando a ata chegar
      assert.equal(await situacaoDoItem(igreja, 'diretoria'), 'analise')
    })

    it('a presidência também ativa', async () => {
      const { igreja } = await prontaPelaQ5()
      await ativar(presidencia, igreja)
      assert.equal((await cadastro(igreja)).cadastro, 'completo')
    })

    it('o que faltou segue as regras de 26/11: 30 dias contados da ativação, sem suspender; depois, suspensa', async () => {
      const { pastor, igreja } = await prontaPelaQ5()
      await ativar(secretaria, igreja)
      const s = await situacao(igreja)
      assert.equal(s.ativada_em, await hoje(0))
      assert.equal(s.situacao, 'regular')
      assert.deepEqual(s.pendencias, ['estatuto', 'ata_diretoria', 'alvara'])
      assert.deepEqual(s.nunca_vieram, ['estatuto', 'ata_diretoria', 'alvara'])
      assert.equal(s.pendencias_ate, await hoje(29))
      assert.equal(s.perfil_bloqueado, false)
      // o 30º dia depois da ativação ainda é regular; no dia seguinte, a igreja fica suspensa (a ata também)
      assert.equal((await situacao(igreja, await hoje(29))).situacao, 'regular')
      const depois = await situacao(igreja, await hoje(30))
      assert.equal(depois.situacao, 'suspensa')
      assert.deepEqual(depois.vencidos, ['estatuto', 'ata_diretoria', 'alvara'])
      assert.equal(depois.suspensa_desde, await hoje(30))
      // o pastor presidente manda o que falta dentro do prazo
      const estatuto = await enviar(pastor, igreja, { tipo: 'estatuto', partes: [{ caminho: await arquivo(pastor, igreja) }] })
      assert.equal(await situacaoDoDocumento(estatuto), 'pendente')
    })

    it('o estatuto, a ata e o alvará na fila não barram: ativa, e eles seguem esperando a conferência', async () => {
      const { pastor, igreja } = await pedida()
      const estatuto = await enviar(pastor, igreja, { tipo: 'estatuto', partes: [{ caminho: await arquivo(pastor, igreja) }] })
      const ata = await ataDe(pastor, igreja)
      const alvara = await enviar(pastor, igreja, { tipo: 'alvara', valido_de: await hoje(-10), valido_ate: await hoje(300), partes: [{ caminho: await arquivo(pastor, igreja) }] })
      await conferir(secretaria, await cartao(pastor, igreja))
      await item(secretaria, igreja, 'dados')
      await item(secretaria, igreja, 'endereco')
      await ativar(secretaria, igreja)
      assert.equal((await cadastro(igreja)).cadastro, 'completo')
      for (const doc of [estatuto, ata, alvara]) assert.equal(await situacaoDoDocumento(doc), 'pendente')
      assert.deepEqual((await situacao(igreja)).pendencias, ['estatuto', 'ata_diretoria', 'alvara'])
      // a ata chega à conferência depois da ativação: a diretoria e o mandato passam a valer
      await conferir(secretaria, ata)
      const s = await situacao(igreja)
      assert.deepEqual(s.pendencias, ['estatuto', 'alvara'])
      assert.equal(s.mandato_ate, await hoje(1430))
    })

    it('a associação privada: a natureza é a do Cartão conferido, com os 120 dias contados da ativação', async () => {
      const { igreja } = await prontaPelaQ5('associacao_privada')
      await ativar(secretaria, igreja)
      const s = await situacao(igreja)
      assert.equal(s.situacao, 'regular')
      assert.equal(s.natureza_prazo, await hoje(120))
    })
  })

  describe('o que continua barrado', () => {
    it('sem o Cartão CNPJ: não ativa', async () => {
      const { igreja } = await pedida()
      await item(secretaria, igreja, 'dados')
      await item(secretaria, igreja, 'endereco')
      await assert.rejects(ativar(secretaria, igreja), SEM_CARTAO)
      assert.equal((await cadastro(igreja)).cadastro, 'em_analise')
    })

    it('o estatuto, a ata e o alvará conferidos não fazem as vezes do Cartão: não ativa', async () => {
      const { pastor, igreja } = await pedida()
      await conferir(secretaria, await enviar(pastor, igreja, { tipo: 'estatuto', partes: [{ caminho: await arquivo(pastor, igreja) }] }))
      await conferir(secretaria, await ataDe(pastor, igreja))
      await conferir(
        secretaria,
        await enviar(pastor, igreja, { tipo: 'alvara', valido_de: await hoje(-10), valido_ate: await hoje(300), partes: [{ caminho: await arquivo(pastor, igreja) }] }),
      )
      await item(secretaria, igreja, 'dados')
      await item(secretaria, igreja, 'endereco')
      await item(secretaria, igreja, 'diretoria')
      await assert.rejects(ativar(secretaria, igreja), SEM_CARTAO)
      assert.equal((await cadastro(igreja)).cadastro, 'em_analise')
    })

    it('com o Cartão esperando a conferência ou recusado: não ativa; conferido, ativa', async () => {
      const { pastor, igreja } = await pedida()
      await item(secretaria, igreja, 'dados')
      await item(secretaria, igreja, 'endereco')
      const primeiro = await cartao(pastor, igreja)
      await assert.rejects(ativar(secretaria, igreja), CARTAO_NA_FILA)
      // mandado de novo, o novo troca o que esperava (o primeiro fica guardado, fora da fila)
      const segundo = await cartao(pastor, igreja)
      const guardado = await um<{ a: boolean }>('select arquivado_em is not null as a from public.igreja_documentos where id = $1', [primeiro])
      assert.equal(guardado.a, true)
      await assert.rejects(ativar(secretaria, igreja), CARTAO_NA_FILA)
      await conferir(secretaria, segundo, false, 'Ilegível')
      await assert.rejects(ativar(secretaria, igreja), SEM_CARTAO)
      await conferir(secretaria, await cartao(pastor, igreja))
      await ativar(secretaria, igreja)
      assert.equal((await cadastro(igreja)).cadastro, 'completo')
    })

    it('um Cartão novo na fila, ao lado do conferido: não ativa até a conferência dele', async () => {
      const { pastor, igreja } = await prontaPelaQ5()
      const novo = await cartao(pastor, igreja, 'associacao_privada')
      await assert.rejects(ativar(secretaria, igreja), CARTAO_NA_FILA)
      await conferir(secretaria, novo, false, 'De outra igreja')
      await ativar(secretaria, igreja)
      assert.equal((await cadastro(igreja)).cadastro, 'completo')
    })

    it('o Cartão conferido e depois arquivado não conta', async () => {
      const { igreja } = await prontaPelaQ5()
      await db.query("update public.igreja_documentos set arquivado_em = now() where igreja_id = $1 and tipo = 'cartao_cnpj'", [igreja])
      await assert.rejects(ativar(secretaria, igreja), SEM_CARTAO)
      assert.equal((await cadastro(igreja)).cadastro, 'em_analise')
    })

    it('sem quem preside (vazio, só espaços, ou só o que não aparece): não ativa', async () => {
      const { igreja } = await prontaPelaQ5()
      for (const nome of [null, '', '   ', '\t\n', '  ', '​', '　​ ']) {
        await db.query('update public.igrejas set presidente_nome = $2 where id = $1', [igreja, nome])
        await assert.rejects(ativar(secretaria, igreja), SEM_QUEM_PRESIDE, `o nome ${JSON.stringify(nome)} não vale`)
      }
      await db.query("update public.igrejas set presidente_nome = 'Pr. Fictício da Q5' where id = $1", [igreja])
      await ativar(secretaria, igreja)
      assert.equal((await cadastro(igreja)).cadastro, 'completo')
    })

    it('sem o endereço aprovado ou com os dados recusados: não ativa', async () => {
      const { pastor, igreja } = await pedida()
      await conferir(secretaria, await cartao(pastor, igreja))
      await item(secretaria, igreja, 'dados')
      await assert.rejects(ativar(secretaria, igreja), SEM_OS_ITENS)
      await item(secretaria, igreja, 'endereco')
      await ativar(secretaria, igreja)

      const outra = await pedida()
      await conferir(secretaria, await cartao(outra.pastor, outra.igreja))
      await item(secretaria, outra.igreja, 'endereco')
      await item(secretaria, outra.igreja, 'dados', false, 'O nome está diferente do Cartão')
      await assert.rejects(ativar(secretaria, outra.igreja), SEM_OS_ITENS)
      assert.equal((await cadastro(outra.igreja)).cadastro, 'em_analise')
    })

    it('a diretoria recusada barra; o pastor manda a ata de novo, o item volta para a conferência e a igreja ativa', async () => {
      const { pastor, igreja } = await prontaPelaQ5()
      await item(secretaria, igreja, 'diretoria', false, 'Quem preside esta igreja é outro pastor')
      await assert.rejects(ativar(secretaria, igreja), DIRETORIA_RECUSADA)
      assert.equal((await cadastro(igreja)).cadastro, 'em_analise')
      assert.equal(await tenhoPerfil(pastor, 'presidente_igreja'), false)
      // a ata nova põe o item de volta na conferência; na fila, ela não barra (a decisão b)
      const ata = await ataDe(pastor, igreja)
      assert.equal(await situacaoDoItem(igreja, 'diretoria'), 'analise')
      await ativar(secretaria, igreja)
      assert.equal((await cadastro(igreja)).cadastro, 'completo')
      assert.equal(await situacaoDoDocumento(ata), 'pendente')
    })

    it('a diretoria recusada de OUTRA igreja não barra esta', async () => {
      const outra = await prontaPelaQ5()
      await item(secretaria, outra.igreja, 'diretoria', false, 'Quem preside esta igreja é outro pastor')
      const { igreja } = await prontaPelaQ5()
      await ativar(secretaria, igreja)
      assert.equal((await cadastro(igreja)).cadastro, 'completo')
      // a recusa segue barrando a igreja dela
      await assert.rejects(ativar(secretaria, outra.igreja), DIRETORIA_RECUSADA)
    })

    it('o Cartão esperando a conferência em OUTRA igreja não barra esta', async () => {
      const outra = await pedida()
      await item(secretaria, outra.igreja, 'dados')
      await item(secretaria, outra.igreja, 'endereco')
      await cartao(outra.pastor, outra.igreja)
      const { igreja } = await prontaPelaQ5()
      await ativar(secretaria, igreja)
      assert.equal((await cadastro(igreja)).cadastro, 'completo')
      // o Cartão na fila segue barrando a igreja dele
      await assert.rejects(ativar(secretaria, outra.igreja), CARTAO_NA_FILA)
    })

    it('a igreja já ativa não se ativa de novo', async () => {
      const { igreja } = await prontaPelaQ5()
      await ativar(secretaria, igreja)
      await assert.rejects(ativar(secretaria, igreja), FORA_DA_ANALISE)
    })

    it('a igreja arquivada (o cadastro recusado) não se ativa', async () => {
      const { igreja } = await prontaPelaQ5()
      await chamar(secretaria, 'update public.igrejas set arquivado_em = now() where id = $1', [igreja])
      assert.equal((await um<{ a: boolean }>('select arquivado_em is not null as a from public.igrejas where id = $1', [igreja])).a, true)
      await assert.rejects(ativar(secretaria, igreja), FORA_DA_ANALISE)
      assert.equal((await cadastro(igreja)).cadastro, 'em_analise')
    })
  })

  describe('o ministro em regularização (a regra de 27/11/2026, do ramo de Ministros)', () => {
    it('ele cadastra a igreja que escreveu: ativada pela Q5, ele vira o pastor presidente e sai da regularização', async () => {
      const { pastor, igreja } = await pedida('organizacao_religiosa', { emRegularizacao: true })
      const aberta = 'select count(*)::int as n from public.vw_ministros_a_ligar where pessoa_id = $1'
      assert.equal((await um<{ n: number }>(aberta, [pessoa[pastor]])).n, 1)
      await conferir(secretaria, await cartao(pastor, igreja))
      await item(secretaria, igreja, 'dados')
      await item(secretaria, igreja, 'endereco')
      await ativar(secretaria, igreja)
      assert.equal((await cadastro(igreja)).cadastro, 'completo')
      // o vínculo novo, de pastor presidente da igreja ativada, fecha a regularização (ligada a ela, por quem ativou)
      const vinculo = await um<{ igreja_id: string; pastor_presidente: boolean }>(
        'select igreja_id, pastor_presidente from public.vinculos_igreja where pessoa_id = $1 and fim is null and arquivado_em is null',
        [pessoa[pastor]],
      )
      assert.deepEqual(vinculo, { igreja_id: igreja, pastor_presidente: true })
      const ligacao = await um<{ igreja_id: string; quem: string }>(
        'select l.igreja_id, p.nome as quem from public.ministros_a_ligar l join public.pessoas p on p.id = l.ligado_por where l.pessoa_id = $1',
        [pessoa[pastor]],
      )
      assert.deepEqual(ligacao, { igreja_id: igreja, quem: 'Secretaria da Q5' })
      assert.equal((await um<{ n: number }>(aberta, [pessoa[pastor]])).n, 0)
      assert.equal(await tenhoPerfil(pastor, 'presidente_igreja'), true)
    })
  })

  describe('quem ativa', () => {
    it('só a secretaria ou a presidência: a tesouraria e o pastor recebem "sem permissão", com a igreja existindo ou não', async () => {
      const { pastor, igreja } = await prontaPelaQ5()
      for (const quem of [tesouraria, pastor]) {
        await assert.rejects(ativar(quem, igreja), erroComCodigo(SEM_PERMISSAO))
        await assert.rejects(ativar(quem, '00000000-0000-4000-8000-000000000000'), erroComCodigo(SEM_PERMISSAO))
      }
      await assert.rejects(ativar(null, igreja), erroComCodigo(SEM_PERMISSAO))
      assert.equal((await cadastro(igreja)).cadastro, 'em_analise')
    })

    it('quem cadastrou não ativa a própria igreja, nem com o perfil da secretaria', async () => {
      const { pastor, igreja } = await prontaPelaQ5()
      await darPerfil(db, pastor, 'secretaria')
      // a mensagem da regra (sem ela, quem barra é outra trava: ninguém concede perfil a si mesmo, também 42501)
      await assert.rejects(ativar(pastor, igreja), barrado(SEM_PERMISSAO, /ele mesmo cadastrou/))
      assert.equal((await cadastro(igreja)).cadastro, 'em_analise')
    })
  })
})
