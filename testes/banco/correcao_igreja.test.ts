// D-10 (homologação, 22/11/2026; desenho minha-igreja-2): quem preside a igreja pede a correção do NOME e do CNPJ da
// igreja por um fluxo de verdade. O pedido é de uma pessoa OU de uma igreja; a secretaria aceita (a correção entra
// sozinha no cadastro da igreja) ou recusa com o motivo; a resposta vai para o sino de quem pediu. Nada se apaga.
// Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

const SEM_PERMISSAO = '42501'
const BLOQUEADO_PELO_BANCO = 'P0001'
const VIOLA_A_REGRA = '23514'

/** O CNPJ com os dois dígitos certos, a partir das 12 primeiras posições (números ou letras: cada uma vale ASCII − 48). */
function cnpjCom(base: string): string {
  const valores = [...base].map((c) => c.charCodeAt(0) - 48)
  const digito = (v: number[]) => {
    const pesos = v.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
    const soma = v.reduce((t, n, i) => t + n * pesos[i], 0)
    return soma % 11 < 2 ? 0 : 11 - (soma % 11)
  }
  const d1 = digito(valores)
  const d2 = digito([...valores, d1])
  return `${base}${d1}${d2}`
}

const CNPJ_A = cnpjCom('112223330001')
const CNPJ_B = cnpjCom('114447770001')
const CNPJ_NOVO = cnpjCom('223334440001')
const CNPJ_ALFANUMERICO = cnpjCom('12ABC3450001')
const pontuado = (c: string) => `${c.slice(0, 2)}.${c.slice(2, 5)}.${c.slice(5, 8)}/${c.slice(8, 12)}-${c.slice(12)}`

describe('D-10 — a correção do nome e do CNPJ da igreja', () => {
  let db: PGlite
  let secretaria: string
  let presidencia: string
  let pastorA: string
  let pastorB: string
  let ministroA: string
  const pessoa: Record<string, string> = {}
  let igrejaA: string
  let igrejaB: string
  let igrejaC: string

  const chamar = (quem: string | null, sql: string, params: unknown[] = []) => como(db, quem, () => db.query(sql, params))
  const um = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]
  // rodada 35: o pedido vai com o cartão CNPJ, já mandado para a pasta da igreja (as regras do anexo estão em
  // correcao_anexo.test.ts); aqui o arquivo entra pelo dono do banco, para o teste ver o erro da função, não o do balde
  let cartoes = 0
  async function cartao(igreja: string) {
    const caminho = `${igreja}/cartao-${++cartoes}.pdf`
    await db.query("insert into storage.objects (bucket_id, name) values ('igrejas', $1)", [caminho])
    return JSON.stringify([{ papel: 'prova', documento: 'cartao_cnpj', caminho }])
  }
  const pedir = async (quem: string | null, igreja: string, campo: string, valor: string | null) =>
    chamar(quem, 'select public.pedir_correcao_da_igreja($1, $2, $3, $4::jsonb) as id', [igreja, campo, valor, await cartao(igreja)]).then(
      (r) => (r.rows[0] as { id: string }).id,
    )
  // rodada 35: o nome vai com o documento, na pasta de quem pede
  const pedirDado = async (quem: string, de: string, campo: string, valor: string) => {
    let anexo: string | null = null
    if (campo === 'nome') {
      const caminho = `${pessoa[quem]}/rg-${++cartoes}.jpg`
      await db.query("insert into storage.objects (bucket_id, name) values ('correcoes', $1)", [caminho])
      anexo = JSON.stringify({ caminho, documento: 'rg' })
    }
    return chamar(quem, 'select public.pedir_correcao_dado($1, $2, $3, null, $4::jsonb) as id', [pessoa[de], campo, valor, anexo]).then(
      (r) => (r.rows[0] as { id: string }).id,
    )
  }
  const responder = (quem: string, id: string, aceito: boolean, motivo: string | null = null) =>
    chamar(quem, 'select public.responder_correcao($1, $2, $3)', [id, aceito, motivo])
  const mensagemDoErro = (p: Promise<unknown>) =>
    p.then(
      () => assert.fail('devia recusar'),
      (e: { code?: string; message?: string }) => `${e.code}: ${e.message}`,
    )

  async function usuarioAssociado(email: string, nome: string, igreja: string, presidente: boolean) {
    const u = await criarUsuario(db, email, nome)
    pessoa[u] = (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [u])).id
    await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [pessoa[u]])
    await db.query('insert into public.vinculos_igreja (pessoa_id, igreja_id, pastor_presidente) values ($1, $2, $3)', [pessoa[u], igreja, presidente])
    return u
  }

  before(async () => {
    db = await criarBanco()
    igrejaA = (await um<{ id: string }>('insert into public.igrejas (nome, cnpj) values ($1, $2) returning id', ['Igreja Fictícia Vida Nova', CNPJ_A])).id
    igrejaB = (await um<{ id: string }>('insert into public.igrejas (nome, cnpj) values ($1, $2) returning id', ['Igreja Fictícia Monte Sião', CNPJ_B])).id
    igrejaC = (await um<{ id: string }>("insert into public.igrejas (nome) values ('Igreja Fictícia da Secretária') returning id")).id
    pastorA = await usuarioAssociado('pa@teste.local', 'Pastor Presidente A', igrejaA, true)
    pastorB = await usuarioAssociado('pb@teste.local', 'Pastor Presidente B', igrejaB, true)
    ministroA = await usuarioAssociado('ma@teste.local', 'Ministro A', igrejaA, false)
    // a secretária também preside uma igreja (pode pedir pela igreja dela, mas não aceita o próprio pedido)
    secretaria = await usuarioAssociado('sec@teste.local', 'Secretária de Teste', igrejaC, true)
    await darPerfil(db, secretaria, 'secretaria')
    presidencia = await criarUsuario(db, 'pres@teste.local', 'Presidência de Teste')
    await darPerfil(db, presidencia, 'presidencia')
  })

  it('quem preside pede: o banco guarda como está hoje e como deve ficar (o CNPJ sem a pontuação)', async () => {
    const nome = await pedir(pastorA, igrejaA, 'igreja_nome', '  Igreja Fictícia Vida Nova em Cristo ')
    const cnpj = await pedir(pastorA, igrejaA, 'igreja_cnpj', pontuado(CNPJ_NOVO))
    const linhas = (await db.query(
      'select pessoa_id, igreja_id, pedido_por, campo, valor_atual, valor_pedido, texto, situacao from public.pedidos_correcao where id in ($1, $2) order by campo',
      [cnpj, nome],
    )).rows
    assert.deepEqual(linhas, [
      {
        pessoa_id: null,
        igreja_id: igrejaA,
        pedido_por: pessoa[pastorA],
        campo: 'igreja_cnpj',
        valor_atual: CNPJ_A,
        valor_pedido: CNPJ_NOVO,
        texto: `CNPJ da igreja: ${CNPJ_A} → ${CNPJ_NOVO}`,
        situacao: 'pendente',
      },
      {
        pessoa_id: null,
        igreja_id: igrejaA,
        pedido_por: pessoa[pastorA],
        campo: 'igreja_nome',
        valor_atual: 'Igreja Fictícia Vida Nova',
        valor_pedido: 'Igreja Fictícia Vida Nova em Cristo',
        texto: 'Nome da igreja: Igreja Fictícia Vida Nova → Igreja Fictícia Vida Nova em Cristo',
        situacao: 'pendente',
      },
    ])
  })

  it('só quem preside a própria igreja: o outro pastor, o ministro e a igreja que não existe recebem o mesmo "sem permissão"', async () => {
    const naoExiste = '00000000-0000-4000-8000-000000000000'
    const deOutro = await mensagemDoErro(pedir(pastorB, igrejaA, 'igreja_nome', 'Outro nome qualquer'))
    const inexistente = await mensagemDoErro(pedir(pastorB, naoExiste, 'igreja_nome', 'Outro nome qualquer'))
    assert.ok(deOutro.startsWith(`${SEM_PERMISSAO}:`), deOutro)
    assert.equal(inexistente, deOutro)
    await assert.rejects(pedir(ministroA, igrejaA, 'igreja_nome', 'Outro nome qualquer'), erroComCodigo(SEM_PERMISSAO))
    await assert.rejects(pedir(presidencia, igrejaA, 'igreja_nome', 'Outro nome qualquer'), erroComCodigo(SEM_PERMISSAO))
    await assert.rejects(pedir(null, igrejaA, 'igreja_nome', 'Outro nome qualquer'), erroComCodigo(SEM_PERMISSAO))
  })

  it('a lista é fechada e o valor é conferido: o lixo, o CNPJ com o dígito errado ou de outra igreja e o repetido são recusados', async () => {
    // fora da lista (a denominação fica com a secretaria; os dados da pessoa vão por pedir_correcao_dado)
    await assert.rejects(pedir(pastorB, igrejaB, 'igreja_denominacao', 'Assembleia'), erroComCodigo(BLOQUEADO_PELO_BANCO))
    await assert.rejects(pedir(pastorB, igrejaB, 'nome', 'Pastor B'), erroComCodigo(BLOQUEADO_PELO_BANCO))
    // o nome: vazio, curto demais e comprido demais
    await assert.rejects(pedir(pastorB, igrejaB, 'igreja_nome', '   '), erroComCodigo(BLOQUEADO_PELO_BANCO))
    await assert.rejects(pedir(pastorB, igrejaB, 'igreja_nome', 'Ig'), erroComCodigo(BLOQUEADO_PELO_BANCO))
    await assert.rejects(pedir(pastorB, igrejaB, 'igreja_nome', 'x'.repeat(500)), erroComCodigo(BLOQUEADO_PELO_BANCO))
    await assert.rejects(pedir(pastorB, igrejaB, 'igreja_nome', null), erroComCodigo(BLOQUEADO_PELO_BANCO))
    // o CNPJ: o dígito errado, o tamanho errado, o igual ao de hoje e o de outra igreja
    const errado = `${CNPJ_NOVO.slice(0, 13)}${(Number(CNPJ_NOVO[13]) + 1) % 10}`
    await assert.rejects(pedir(pastorB, igrejaB, 'igreja_cnpj', errado), erroComCodigo(BLOQUEADO_PELO_BANCO))
    await assert.rejects(pedir(pastorB, igrejaB, 'igreja_cnpj', '123'), erroComCodigo(BLOQUEADO_PELO_BANCO))
    await assert.rejects(pedir(pastorB, igrejaB, 'igreja_cnpj', `${pontuado(CNPJ_B)}; drop table public.igrejas`), erroComCodigo(BLOQUEADO_PELO_BANCO))
    await assert.rejects(pedir(pastorB, igrejaB, 'igreja_cnpj', pontuado(CNPJ_B)), erroComCodigo(BLOQUEADO_PELO_BANCO))
    await assert.rejects(pedir(pastorB, igrejaB, 'igreja_cnpj', pontuado(CNPJ_A)), erroComCodigo(BLOQUEADO_PELO_BANCO))
    // o mesmo dado não fica pendente duas vezes
    await assert.rejects(pedir(pastorA, igrejaA, 'igreja_nome', 'Igreja Fictícia Vida Plena'), erroComCodigo(BLOQUEADO_PELO_BANCO))
  })

  it('o CNPJ alfanumérico (Receita, 2026) é aceito; o texto com aspas fica só como texto', async () => {
    const id = await pedir(pastorB, igrejaB, 'igreja_cnpj', pontuado(CNPJ_ALFANUMERICO).toLowerCase())
    assert.equal((await um<{ valor_pedido: string }>('select valor_pedido from public.pedidos_correcao where id = $1', [id])).valor_pedido, CNPJ_ALFANUMERICO)
    const texto = await pedir(pastorB, igrejaB, 'igreja_nome', "Igreja Fictícia'); drop table public.igrejas; --")
    assert.equal(
      (await um<{ valor_pedido: string }>('select valor_pedido from public.pedidos_correcao where id = $1', [texto])).valor_pedido,
      "Igreja Fictícia'); drop table public.igrejas; --",
    )
    assert.equal((await um<{ n: number }>('select count(*)::int as n from public.igrejas')).n, 3)
  })

  it('quem lê: quem preside vê os pedidos da igreja dele; o outro pastor e o ministro não; a secretaria vê todos', async () => {
    const campos = async (quem: string) =>
      (await chamar(quem, 'select campo from public.pedidos_correcao where igreja_id = $1 and pessoa_id is null order by campo', [igrejaA])).rows.map(
        (r) => (r as { campo: string }).campo,
      )
    assert.deepEqual(await campos(pastorA), ['igreja_cnpj', 'igreja_nome'])
    assert.deepEqual(await campos(pastorB), [])
    assert.deepEqual(await campos(ministroA), [])
    assert.deepEqual(await campos(secretaria), ['igreja_cnpj', 'igreja_nome'])
  })

  it('o pedido é de uma pessoa OU de uma igreja (a regra está na tabela)', async () => {
    await assert.rejects(
      db.query("insert into public.pedidos_correcao (pessoa_id, igreja_id, pedido_por, texto, campo, valor_pedido) values (null, $1, $2, 'Nome: x → y', 'nome', 'y')", [
        igrejaA,
        pessoa[pastorA],
      ]),
      erroComCodigo(VIOLA_A_REGRA),
    )
    await assert.rejects(
      db.query(
        "insert into public.pedidos_correcao (pessoa_id, igreja_id, pedido_por, texto, campo, valor_pedido) values ($1, $2, $1, 'Nome da igreja: x → y', 'igreja_nome', 'y')",
        [pessoa[pastorA], igrejaA],
      ),
      erroComCodigo(VIOLA_A_REGRA),
    )
    await assert.rejects(
      db.query("insert into public.pedidos_correcao (pessoa_id, igreja_id, pedido_por, texto, campo, valor_pedido) values (null, null, $1, 'Nome da igreja: x → y', 'igreja_nome', 'y')", [
        pessoa[pastorA],
      ]),
      erroComCodigo(VIOLA_A_REGRA),
    )
  })

  it('aceitar aplica sozinho no cadastro da igreja, e quem pediu recebe o aviso no sino', async () => {
    const pendentes = (await db.query<{ id: string; campo: string }>(
      "select id, campo from public.pedidos_correcao where igreja_id = $1 and pessoa_id is null and situacao = 'pendente'",
      [igrejaA],
    )).rows
    const de = (campo: string) => pendentes.find((p) => p.campo === campo)!.id
    await assert.rejects(responder(pastorA, de('igreja_nome'), true), erroComCodigo(SEM_PERMISSAO))
    await responder(secretaria, de('igreja_nome'), true)
    await responder(presidencia, de('igreja_cnpj'), true, 'Conferido com o cartão CNPJ.')
    assert.deepEqual(await um('select nome, cnpj from public.igrejas where id = $1', [igrejaA]), {
      nome: 'Igreja Fictícia Vida Nova em Cristo',
      cnpj: CNPJ_NOVO,
    })
    const avisos = (await db.query<{ tipo: string; titulo: string; link: string }>(
      "select tipo, titulo, link from public.notificacoes where pessoa_id = $1 and chave like 'correcao:%' order by titulo",
      [pessoa[pastorA]],
    )).rows
    assert.equal(avisos.length, 2)
    assert.ok(avisos.every((a) => a.tipo === 'recado' && a.titulo === 'Pedido de correção atendido' && a.link === '/minha-igreja'), JSON.stringify(avisos))
  })

  it('recusar exige o motivo, não muda o cadastro e avisa quem pediu com o motivo', async () => {
    const id = await pedir(pastorA, igrejaA, 'igreja_nome', 'Igreja Fictícia Vida Plena')
    await assert.rejects(responder(secretaria, id, false), erroComCodigo(BLOQUEADO_PELO_BANCO))
    await responder(secretaria, id, false, 'O nome segue o estatuto registrado.')
    assert.equal((await um<{ nome: string }>('select nome from public.igrejas where id = $1', [igrejaA])).nome, 'Igreja Fictícia Vida Nova em Cristo')
    const aviso = await um<{ titulo: string; texto: string }>("select titulo, texto from public.notificacoes where chave = $1", [`correcao:${id}`])
    assert.equal(aviso.titulo, 'Pedido de correção recusado')
    assert.match(aviso.texto, /O nome segue o estatuto registrado\./)
  })

  it('o CNPJ que outra igreja passou a usar depois do pedido: aceitar é recusado com a explicação', async () => {
    // o pedido do CNPJ alfanumérico (pendente desde o teste anterior) e, no meio, a igreja C passa a usar esse CNPJ
    const pedido = (await um<{ id: string }>("select id from public.pedidos_correcao where igreja_id = $1 and campo = 'igreja_cnpj' and situacao = 'pendente'", [igrejaB])).id
    await db.query('update public.igrejas set cnpj = $1 where id = $2', [CNPJ_ALFANUMERICO, igrejaC])
    await assert.rejects(responder(presidencia, pedido, true), erroComCodigo(BLOQUEADO_PELO_BANCO))
    assert.equal((await um<{ cnpj: string }>('select cnpj from public.igrejas where id = $1', [igrejaB])).cnpj, CNPJ_B)
  })

  it('ninguém aceita o próprio pedido: a secretária que preside uma igreja pede, e outra pessoa aceita', async () => {
    const id = await pedir(secretaria, igrejaC, 'igreja_nome', 'Igreja Fictícia da Secretária e do Bairro')
    await assert.rejects(responder(secretaria, id, true), erroComCodigo(SEM_PERMISSAO))
    await responder(presidencia, id, true)
    assert.equal((await um<{ nome: string }>('select nome from public.igrejas where id = $1', [igrejaC])).nome, 'Igreja Fictícia da Secretária e do Bairro')
  })

  it('o pedido da pessoa também avisa quem pediu, sem o dado no aviso (ele pode aparecer na tela do celular)', async () => {
    // o próprio ministro pede o telefone; quem preside a igreja dele pede o nome
    const telefone = await pedirDado(ministroA, ministroA, 'telefone', '(94) 98888-7777')
    const nome = await pedirDado(pastorA, ministroA, 'nome', 'Ministro A da Silva Fictício')
    await responder(secretaria, telefone, true)
    await responder(presidencia, nome, false, 'O nome segue a identidade.')
    const aviso = (id: string) =>
      um<{ pessoa_id: string; tipo: string; titulo: string; texto: string; link: string }>(
        'select pessoa_id, tipo, titulo, texto, link from public.notificacoes where chave = $1',
        [`correcao:${id}`],
      )
    assert.deepEqual(await aviso(telefone), {
      pessoa_id: pessoa[ministroA],
      tipo: 'recado',
      titulo: 'Pedido de correção atendido',
      texto: 'Telefone: a correção já está no seu cadastro.',
      link: '/meu-perfil/correcoes',
    })
    assert.deepEqual(await aviso(nome), {
      pessoa_id: pessoa[pastorA],
      tipo: 'recado',
      titulo: 'Pedido de correção recusado',
      texto: 'Nome completo de Ministro A: o pedido foi recusado. Motivo: O nome segue a identidade.',
      link: '/minha-igreja/ministros',
    })
  })

  describe('o pedido pendente de quem deixou de presidir (issue #212)', () => {
    const NAO_PRESIDE_MAIS = `${BLOQUEADO_PELO_BANCO}: Quem pediu não preside mais esta igreja. Recuse o pedido com esse motivo.`
    let n = 0
    /** Uma igreja só do teste, com quem a preside e um pedido pendente do nome e outro do CNPJ. */
    async function igrejaComPedidos() {
      const k = ++n
      const cnpjDeHoje = cnpjCom(`55666777000${k}`)
      const igreja = (await um<{ id: string }>('insert into public.igrejas (nome, cnpj) values ($1, $2) returning id', [`Igreja Fictícia do Vale ${k}`, cnpjDeHoje])).id
      const pastor = await usuarioAssociado(`vale${k}@teste.local`, `Pastor do Vale ${k}`, igreja, true)
      const cnpjNovo = cnpjCom(`66777888000${k}`)
      const nome = await pedir(pastor, igreja, 'igreja_nome', `Igreja Fictícia do Vale Novo ${k}`)
      const cnpj = await pedir(pastor, igreja, 'igreja_cnpj', cnpjNovo)
      return { k, igreja, pastor, nome, cnpj, cnpjDeHoje, cnpjNovo }
    }
    const cadastro = (igreja: string) => um<{ nome: string; cnpj: string }>('select nome, cnpj from public.igrejas where id = $1', [igreja])
    const situacao = async (id: string) =>
      (await um<{ situacao: string }>('select situacao from public.pedidos_correcao where id = $1 and arquivado_em is null', [id])).situacao

    const saidas: [string, (pastor: string) => Promise<unknown>][] = [
      ['a marca de presidente saiu dele', (pastor) => db.query('update public.vinculos_igreja set pastor_presidente = false where pessoa_id = $1', [pessoa[pastor]])],
      ['o vínculo com a igreja terminou', (pastor) => db.query('update public.vinculos_igreja set fim = current_date where pessoa_id = $1', [pessoa[pastor]])],
      [
        'ele trocou de igreja e preside outra',
        async (pastor) => {
          const outra = (await um<{ id: string }>("insert into public.igrejas (nome) values ('Igreja Fictícia de Destino') returning id")).id
          await db.query('update public.vinculos_igreja set fim = current_date where pessoa_id = $1', [pessoa[pastor]])
          await db.query('insert into public.vinculos_igreja (pessoa_id, igreja_id, pastor_presidente) values ($1, $2, true)', [pessoa[pastor], outra])
          assert.equal((await um<{ q: string }>('select interno.quem_preside_a_igreja($1) as q', [outra])).q, pessoa[pastor])
        },
      ],
      ['ele não é mais associado ativo', (pastor) => db.query("update public.associados set situacao = 'desligado' where pessoa_id = $1", [pessoa[pastor]])],
    ]
    for (const [saida, sair] of saidas) {
      it(`${saida}: aceitar é recusado com a explicação, e nada muda no cadastro nem no sino`, async () => {
        const c = await igrejaComPedidos()
        await sair(c.pastor)
        assert.equal(await mensagemDoErro(responder(secretaria, c.nome, true)), NAO_PRESIDE_MAIS)
        assert.equal(await mensagemDoErro(responder(presidencia, c.cnpj, true, 'Conferido.')), NAO_PRESIDE_MAIS)
        assert.deepEqual(await cadastro(c.igreja), { nome: `Igreja Fictícia do Vale ${c.k}`, cnpj: c.cnpjDeHoje })
        assert.deepEqual([await situacao(c.nome), await situacao(c.cnpj)], ['pendente', 'pendente'])
        assert.equal(
          (await um<{ n: number }>('select count(*)::int as n from public.notificacoes where chave in ($1, $2)', [`correcao:${c.nome}`, `correcao:${c.cnpj}`])).n,
          0,
        )
      })
    }

    it('recusar continua valendo, com o motivo no sino de quem pediu; e quem preside agora pede de novo e é aceito', async () => {
      const c = await igrejaComPedidos()
      await db.query('update public.vinculos_igreja set pastor_presidente = false where pessoa_id = $1', [pessoa[c.pastor]])
      const novo = await usuarioAssociado('vale-novo@teste.local', 'Pastor Novo do Vale', c.igreja, true)
      // o pedido é de quem o fez: outro presidir agora não faz o pedido antigo valer
      assert.equal(await mensagemDoErro(responder(secretaria, c.nome, true)), NAO_PRESIDE_MAIS)
      await responder(secretaria, c.nome, false, 'Quem pediu não preside mais a igreja.')
      const aviso = await um<{ pessoa_id: string; titulo: string }>('select pessoa_id, titulo from public.notificacoes where chave = $1', [`correcao:${c.nome}`])
      assert.deepEqual(aviso, { pessoa_id: pessoa[c.pastor], titulo: 'Pedido de correção recusado' })
      const deNovo = await pedir(novo, c.igreja, 'igreja_nome', 'Igreja Fictícia do Vale Certo')
      await responder(secretaria, deNovo, true)
      assert.equal((await cadastro(c.igreja)).nome, 'Igreja Fictícia do Vale Certo')
    })

    it('quem continua presidindo não perde o pedido: nem com a igreja suspensa, nem quando voltou a presidir', async () => {
      const c = await igrejaComPedidos()
      await db.query('update public.vinculos_igreja set pastor_presidente = false where pessoa_id = $1', [pessoa[c.pastor]])
      await db.query('update public.vinculos_igreja set pastor_presidente = true where pessoa_id = $1', [pessoa[c.pastor]])
      await responder(secretaria, c.nome, true)
      // suspensa (sem os documentos depois do prazo): a presidência continua sendo dele, e o CNPJ pode ser o que falta acertar
      await db.query('update public.igrejas set ativada_em = current_date - 60 where id = $1', [c.igreja])
      assert.equal((await um<{ s: string }>("select interno.situacao_igreja($1) ->> 'situacao' as s", [c.igreja])).s, 'suspensa')
      await responder(presidencia, c.cnpj, true)
      assert.deepEqual(await cadastro(c.igreja), { nome: `Igreja Fictícia do Vale Novo ${c.k}`, cnpj: c.cnpjNovo })
    })
  })

  describe('o pedido pelo ministro, de quem deixou de presidir a igreja dele (22/12/2026)', () => {
    const NAO_PRESIDE_MAIS = `${BLOQUEADO_PELO_BANCO}: Quem pediu não preside mais a igreja. Recuse o pedido com esse motivo.`
    let n = 0
    /** Uma igreja só do teste, com quem a preside, um ministro e dois pedidos de quem preside pelo ministro. */
    async function igrejaComMinistro() {
      const k = ++n
      const igreja = (await um<{ id: string }>('insert into public.igrejas (nome) values ($1) returning id', [`Igreja Fictícia da Serra ${k}`])).id
      const pastor = await usuarioAssociado(`serra${k}@teste.local`, `Pastor da Serra ${k}`, igreja, true)
      const ministro = await usuarioAssociado(`ministro.serra${k}@teste.local`, `Ministro da Serra ${k}`, igreja, false)
      const telefone = await pedirDado(pastor, ministro, 'telefone', '(94) 90000-1111')
      const nome = await pedirDado(pastor, ministro, 'nome', `Ministro Fictício da Serra ${k}`)
      return { k, igreja, pastor, ministro, telefone, nome }
    }
    const sairDaPresidencia = (quem: string) => db.query('update public.vinculos_igreja set pastor_presidente = false where pessoa_id = $1', [pessoa[quem]])
    const cadastro = (quem: string) => um<{ nome: string; telefone: string | null }>('select nome, telefone from public.pessoas where id = $1', [pessoa[quem]])
    const naoValem = async (quem: string | null) =>
      (await chamar(quem, 'select public.correcoes_de_quem_nao_preside() as id')).rows.map((r) => (r as { id: string }).id)

    it('aceitar é recusado com a explicação, nada muda no cadastro, e a tela sabe antes: os dois pedidos dele, e só eles', async () => {
      const c = await igrejaComMinistro()
      const outra = await igrejaComMinistro()
      const antes = await naoValem(secretaria)
      assert.ok(![c.telefone, c.nome].some((id) => antes.includes(id)), 'enquanto ele preside, valem')
      const cadastroDeAntes = await cadastro(c.ministro)
      await sairDaPresidencia(c.pastor)
      assert.equal(await mensagemDoErro(responder(secretaria, c.telefone, true)), NAO_PRESIDE_MAIS)
      assert.equal(await mensagemDoErro(responder(presidencia, c.nome, true)), NAO_PRESIDE_MAIS)
      assert.deepEqual(await cadastro(c.ministro), cadastroDeAntes)
      for (const quem of [secretaria, presidencia]) {
        assert.deepEqual((await naoValem(quem)).filter((id) => !antes.includes(id)).sort(), [c.telefone, c.nome].sort())
      }
      await responder(secretaria, outra.telefone, true)
      assert.equal((await cadastro(outra.ministro)).telefone, '(94) 90000-1111')
    })

    it('o pedido do próprio ministro continua valendo, com a igreja sem presidente ou ele sem igreja', async () => {
      const c = await igrejaComMinistro()
      await responder(secretaria, c.telefone, false, 'Pedido fictício recusado.')
      const dele = await pedirDado(c.ministro, c.ministro, 'telefone', '(94) 90000-2222')
      await sairDaPresidencia(c.pastor)
      await db.query('update public.vinculos_igreja set fim = current_date where pessoa_id = $1', [pessoa[c.ministro]])
      assert.ok(!(await naoValem(secretaria)).includes(dele))
      await responder(secretaria, dele, true)
      assert.equal((await cadastro(c.ministro)).telefone, '(94) 90000-2222')
    })

    it('quem preside agora também não faz valer o pedido do anterior: recusado, ele pede de novo e é aceito', async () => {
      const c = await igrejaComMinistro()
      await sairDaPresidencia(c.pastor)
      const novo = await usuarioAssociado(`serra.novo${c.k}@teste.local`, 'Pastor Novo da Serra', c.igreja, true)
      assert.equal(await mensagemDoErro(responder(secretaria, c.telefone, true)), NAO_PRESIDE_MAIS)
      await responder(secretaria, c.telefone, false, 'Quem pediu não preside mais a igreja.')
      assert.ok(!(await naoValem(secretaria)).includes(c.telefone), 'o respondido sai da lista')
      const aviso = await um<{ pessoa_id: string }>('select pessoa_id from public.notificacoes where chave = $1', [`correcao:${c.telefone}`])
      assert.equal(aviso.pessoa_id, pessoa[c.pastor])
      await responder(secretaria, await pedirDado(novo, c.ministro, 'telefone', '(94) 90000-3333'), true)
      assert.equal((await cadastro(c.ministro)).telefone, '(94) 90000-3333')
    })

    it('quem voltou a presidir, ou preside a igreja suspensa, não perde o pedido', async () => {
      const c = await igrejaComMinistro()
      await sairDaPresidencia(c.pastor)
      await db.query('update public.vinculos_igreja set pastor_presidente = true where pessoa_id = $1', [pessoa[c.pastor]])
      await db.query('update public.igrejas set ativada_em = current_date - 60 where id = $1', [c.igreja])
      assert.equal((await um<{ s: string }>("select interno.situacao_igreja($1) ->> 'situacao' as s", [c.igreja])).s, 'suspensa')
      assert.ok(!(await naoValem(secretaria)).some((id) => [c.telefone, c.nome].includes(id)))
      await responder(secretaria, c.telefone, true)
      assert.equal((await cadastro(c.ministro)).telefone, '(94) 90000-1111')
    })

    it('a tela sabe também do pedido da igreja (#212); e só a secretaria e a presidência consultam', async () => {
      const c = await igrejaComMinistro()
      const daIgreja = await pedir(c.pastor, c.igreja, 'igreja_nome', `Igreja Fictícia da Serra Nova ${c.k}`)
      assert.ok(!(await naoValem(secretaria)).includes(daIgreja))
      await sairDaPresidencia(c.pastor)
      assert.ok((await naoValem(presidencia)).includes(daIgreja))
      for (const quem of [c.pastor, ministroA, null]) await assert.rejects(naoValem(quem), erroComCodigo(SEM_PERMISSAO))
    })
  })

  it('nada se apaga: os pedidos da igreja não se excluem', async () => {
    await assert.rejects(chamar(secretaria, 'delete from public.pedidos_correcao where pessoa_id is null'), erroComCodigo(SEM_PERMISSAO))
  })
})
