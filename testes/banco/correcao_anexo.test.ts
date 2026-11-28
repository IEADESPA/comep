// A correção com o documento anexo (rodada 35, aprovada em 25/11/2026; plano PLANO-igreja-correcao.md, 2.1 e 3).
// O dado que exige prova só sai com o documento anexo. O documento do ministro vai para o balde `correcoes`: só a
// secretaria e a presidência abrem, e só até 30 dias depois da resposta (aí a rotina apaga o arquivo e fica o registro
// "conferido com a CNH"). O cartão CNPJ e a ata da igreja vão para o balde `igrejas` e, aceito o pedido, entram em
// Documentos. Quem preside pede pelo ministro só o nome (com o documento), o telefone e o e-mail. Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { DOCUMENTOS_DA_PROVA } from '../../src/utilitarios/correcao.ts'
import { como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

const SEM_PERMISSAO = '42501'
const BLOQUEADO_PELO_BANCO = 'P0001'

/** O CNPJ com os dois dígitos certos, a partir das 12 primeiras posições. */
function cnpjCom(base: string): string {
  const valores = [...base].map((c) => c.charCodeAt(0) - 48)
  const digito = (v: number[]) => {
    const pesos = v.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
    const soma = v.reduce((t, n, i) => t + n * pesos[i], 0)
    return soma % 11 < 2 ? 0 : 11 - (soma % 11)
  }
  const d1 = digito(valores)
  return `${base}${d1}${digito([...valores, d1])}`
}

const CNPJ_A = cnpjCom('556667770001')
const CNPJ_NOVO = cnpjCom('667778880001')
// CPFs fictícios com os dígitos certos
const CPF_NOVO = '52998224725'
const CPF_DE_OUTRO = '11144477735'

describe('Rodada 35 — a correção com o documento anexo', () => {
  let db: PGlite
  let secretaria: string
  let presidencia: string
  let pastorA: string
  let pastorB: string
  let ministroA: string
  let ministroB: string
  const pessoa: Record<string, string> = {}
  let igrejaA: string
  let igrejaB: string
  let titulo: string
  let arquivos = 0

  const chamar = (quem: string | null, sql: string, params: unknown[] = []) => como(db, quem, () => db.query(sql, params))
  const um = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]
  const mensagemDoErro = (p: Promise<unknown>) =>
    p.then(
      () => assert.fail('devia recusar'),
      (e: { code?: string; message?: string }) => `${e.code}: ${e.message}`,
    )
  const comoServidor = async <T>(acao: () => Promise<T>) => {
    await db.exec('set role service_role')
    try {
      return await acao()
    } finally {
      await db.exec('reset role')
    }
  }

  /** O arquivo que o aplicativo mandou para o balde (pela regra do balde, como quem manda). */
  async function enviar(quem: string, balde: string, pasta: string, extensao = 'pdf') {
    const caminho = `${pasta}/prova-${++arquivos}.${extensao}`
    await chamar(quem, 'insert into storage.objects (bucket_id, name) values ($1, $2)', [balde, caminho])
    return caminho
  }
  const anexo = (caminho: string, documento: string, extras: Record<string, unknown> = {}) =>
    JSON.stringify({ caminho, documento, nome: 'documento.pdf', tamanho: 180_000, ...extras })
  const pedir = (quem: string, de: string, campo: string, valor: string | null, referencia: string | null, anexoJson: string | null) =>
    chamar(quem, 'select public.pedir_correcao_dado($1, $2, $3, $4, $5::jsonb) as id', [pessoa[de], campo, valor, referencia, anexoJson]).then(
      (r) => (r.rows[0] as { id: string }).id,
    )
  const pedirDaIgreja = (quem: string, igreja: string, campo: string, valor: string, anexos: unknown[]) =>
    chamar(quem, 'select public.pedir_correcao_da_igreja($1, $2, $3, $4::jsonb) as id', [igreja, campo, valor, JSON.stringify(anexos)]).then(
      (r) => (r.rows[0] as { id: string }).id,
    )
  const responder = (quem: string, id: string, aceito: boolean, motivo: string | null = null) =>
    chamar(quem, 'select public.responder_correcao($1, $2, $3)', [id, aceito, motivo])
  const quantosAbrem = async (quem: string | null, caminho: string) =>
    (await chamar(quem, "select count(*)::int as n from storage.objects where bucket_id = 'correcoes' and name = $1", [caminho])).rows[0] as {
      n: number
    }

  async function usuarioAssociado(email: string, nome: string, igreja: string, presidente: boolean) {
    const u = await criarUsuario(db, email, nome)
    pessoa[u] = (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [u])).id
    await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [pessoa[u]])
    await db.query('insert into public.vinculos_igreja (pessoa_id, igreja_id, pastor_presidente, funcao) values ($1, $2, $3, $4)', [
      pessoa[u],
      igreja,
      presidente,
      presidente ? null : 'Dirigente de congregação',
    ])
    return u
  }

  before(async () => {
    db = await criarBanco()
    igrejaA = (await um<{ id: string }>(
      "insert into public.igrejas (nome, cnpj, natureza_juridica) values ('Igreja Fictícia Vida Nova', $1, 'organizacao_religiosa') returning id",
      [CNPJ_A],
    )).id
    igrejaB = (await um<{ id: string }>("insert into public.igrejas (nome) values ('Igreja Fictícia Monte Sião') returning id")).id
    titulo = (await um<{ id: string }>("select id from public.titulos_ministeriais where nome = 'Evangelista'")).id
    pastorA = await usuarioAssociado('pa@teste.local', 'Pastor Fictício A', igrejaA, true)
    pastorB = await usuarioAssociado('pb@teste.local', 'Pastor Fictício B', igrejaB, true)
    ministroA = await usuarioAssociado('ma@teste.local', 'Ministro Fictício A', igrejaA, false)
    ministroB = await usuarioAssociado('mb@teste.local', 'Ministro Fictício B', igrejaB, false)
    secretaria = await usuarioAssociado('sec@teste.local', 'Secretária Fictícia', igrejaB, false)
    await darPerfil(db, secretaria, 'secretaria')
    presidencia = await criarUsuario(db, 'pres@teste.local', 'Presidência Fictícia')
    await darPerfil(db, presidencia, 'presidencia')
    await db.query('update public.pessoas set cpf = $1 where id = $2', [CPF_DE_OUTRO, pessoa[ministroB]])
  })

  it('o balde novo é privado, de até 10 MB, e só aceita PDF e foto', async () => {
    assert.deepEqual(await um('select public, file_size_limit::int as limite, allowed_mime_types as tipos from storage.buckets where id = $1', ['correcoes']), {
      public: false,
      limite: 10 * 1024 * 1024,
      tipos: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
    })
  })

  it('cada um envia só para a própria pasta, com nome seguro; o visitante não envia', async () => {
    await enviar(ministroA, 'correcoes', pessoa[ministroA])
    await assert.rejects(enviar(ministroA, 'correcoes', pessoa[pastorA]), erroComCodigo(SEM_PERMISSAO))
    await assert.rejects(enviar(ministroA, 'correcoes', `${pessoa[ministroA]}/../${pessoa[pastorA]}`), erroComCodigo(SEM_PERMISSAO))
    // ".." no meio do nome: a rotina de apagar recusa esse caminho para sempre, e o arquivo nunca sairia (portão)
    await assert.rejects(
      chamar(ministroA, "insert into storage.objects (bucket_id, name) values ('correcoes', $1)", [`${pessoa[ministroA]}/doc..final.pdf`]),
      erroComCodigo(SEM_PERMISSAO),
    )
    await assert.rejects(
      db.query(
        "insert into public.pedidos_correcao_anexos (pedido_id, papel, balde, caminho, documento) values (gen_random_uuid(), 'prova', 'correcoes', $1, 'rg')",
        [`${pessoa[ministroA]}/doc..final.pdf`],
      ),
      (e: { code?: string; message?: string }) => e.code === '23514' && /caminho_sem_pontos/.test(e.message ?? ''),
    )
    await assert.rejects(
      chamar(ministroA, "insert into storage.objects (bucket_id, name) values ('correcoes', $1)", [`${pessoa[ministroA]}/.escondido`]),
      erroComCodigo(SEM_PERMISSAO),
    )
    await assert.rejects(
      chamar(null, "insert into storage.objects (bucket_id, name) values ('correcoes', $1)", [`${pessoa[ministroA]}/x.pdf`]),
      erroComCodigo(SEM_PERMISSAO),
    )
    // quem não é associado ativo não tem por que mandar documento de correção
    const visitante = await criarUsuario(db, 'vis@teste.local', 'Visitante Fictício')
    const pessoaVisitante = (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [visitante])).id
    await assert.rejects(
      chamar(visitante, "insert into storage.objects (bucket_id, name) values ('correcoes', $1)", [`${pessoaVisitante}/x.pdf`]),
      erroComCodigo(SEM_PERMISSAO),
    )
  })

  it('há um teto de 10 envios por dia para cada pessoa', async () => {
    const u = await usuarioAssociado('teto@teste.local', 'Ministro Fictício do Teto', igrejaB, false)
    for (let i = 0; i < 10; i++) await enviar(u, 'correcoes', pessoa[u])
    await assert.rejects(enviar(u, 'correcoes', pessoa[u]), erroComCodigo(SEM_PERMISSAO))
    // no dia seguinte, volta a poder
    await db.query("update storage.objects set created_at = now() - interval '25 hours' where bucket_id = 'correcoes' and name like $1", [`${pessoa[u]}/%`])
    await enviar(u, 'correcoes', pessoa[u])
  })

  it('a lista do banco é a mesma da tela (utilitarios/correcao.ts)', async () => {
    for (const [campo, documentos] of Object.entries(DOCUMENTOS_DA_PROVA)) {
      const r = await um<{ docs: string[] }>('select interno.documentos_do_campo($1) as docs', [campo])
      assert.deepEqual(r.docs, documentos, campo)
    }
  })

  it('o dado que exige prova não sai sem o documento', async () => {
    const msg = await mensagemDoErro(pedir(ministroA, ministroA, 'cpf', CPF_NOVO, null, null))
    assert.equal(msg, `${BLOQUEADO_PELO_BANCO}: Este dado exige prova: anexe o documento.`)
    await assert.rejects(pedir(ministroA, ministroA, 'nome', 'Ministro Fictício A da Silva', null, null), erroComCodigo(BLOQUEADO_PELO_BANCO))
    await assert.rejects(pedir(ministroA, ministroA, 'nome_mae', 'Maria Fictícia', null, null), erroComCodigo(BLOQUEADO_PELO_BANCO))
    await assert.rejects(pedir(ministroA, ministroA, 'titulo', null, titulo, null), erroComCodigo(BLOQUEADO_PELO_BANCO))
    assert.equal((await um<{ n: number }>('select count(*)::int as n from public.pedidos_correcao')).n, 0)
  })

  it('o anexo precisa servir para o dado, estar na pasta de quem pede e não ter sido usado', async () => {
    const meu = await enviar(ministroA, 'correcoes', pessoa[ministroA])
    const dePastor = await enviar(pastorA, 'correcoes', pessoa[pastorA])
    // o documento que não serve para o CPF
    await assert.rejects(pedir(ministroA, ministroA, 'cpf', CPF_NOVO, null, anexo(meu, 'certidao_nascimento')), erroComCodigo(BLOQUEADO_PELO_BANCO))
    await assert.rejects(pedir(ministroA, ministroA, 'cpf', CPF_NOVO, null, anexo(meu, 'qualquer coisa')), erroComCodigo(BLOQUEADO_PELO_BANCO))
    // o arquivo de outra pessoa, o que não existe e o caminho torto recebem o mesmo erro
    const deOutro = await mensagemDoErro(pedir(ministroA, ministroA, 'cpf', CPF_NOVO, null, anexo(dePastor, 'cnh')))
    const inexistente = await mensagemDoErro(pedir(ministroA, ministroA, 'cpf', CPF_NOVO, null, anexo(`${pessoa[ministroA]}/nao-existe.pdf`, 'cnh')))
    const torto = await mensagemDoErro(pedir(ministroA, ministroA, 'cpf', CPF_NOVO, null, anexo(`${pessoa[ministroA]}/../${dePastor}`, 'cnh')))
    assert.ok(deOutro.startsWith(`${BLOQUEADO_PELO_BANCO}:`), deOutro)
    assert.equal(inexistente, deOutro)
    assert.equal(torto, deOutro)
    // o anexo que não é um objeto
    await assert.rejects(pedir(ministroA, ministroA, 'cpf', CPF_NOVO, null, JSON.stringify([meu])), erroComCodigo(BLOQUEADO_PELO_BANCO))
    // o CPF com os dígitos errados é recusado já no pedido
    await assert.rejects(pedir(ministroA, ministroA, 'cpf', '52998224726', null, anexo(meu, 'cnh')), erroComCodigo(BLOQUEADO_PELO_BANCO))
    // o certo. O nome que o arquivo tinha no aparelho (pode trazer o nome e o CPF) não é guardado: fica o nome do
    // documento com a extensão (portão de 27/11/2026, LGPD), nem na tabela nem na auditoria
    const noAparelho = 'CNH Ministro Ficticio 529.982.247-25.pdf'
    const id = await pedir(ministroA, ministroA, 'cpf', '529.982.247-25', null, anexo(meu, 'cnh', { nome: noAparelho, tamanho: 1_200_000 }))
    assert.deepEqual(
      await um('select papel, balde, caminho, documento, nome_arquivo, tamanho::int, apagar_em, apagado_em from public.pedidos_correcao_anexos where pedido_id = $1', [id]),
      { papel: 'prova', balde: 'correcoes', caminho: meu, documento: 'cnh', nome_arquivo: 'cnh.pdf', tamanho: 1_200_000, apagar_em: null, apagado_em: null },
    )
    assert.equal(
      (await um<{ n: number }>("select count(*)::int as n from public.auditoria where tabela = 'pedidos_correcao_anexos' and (dados_depois::text like '%529.982%' or dados_antes::text like '%529.982%')")).n,
      0,
    )
    // trocar o nome depois também não grava o do aparelho
    await db.query('update public.pedidos_correcao_anexos set nome_arquivo = $1 where pedido_id = $2', [noAparelho, id])
    assert.equal((await um<{ nome: string }>('select nome_arquivo as nome from public.pedidos_correcao_anexos where pedido_id = $1', [id])).nome, 'cnh.pdf')
    // o mesmo arquivo não vale para outro pedido
    await assert.rejects(pedir(ministroA, ministroA, 'nome', 'Ministro Fictício A da Silva', null, anexo(meu, 'cnh')), erroComCodigo(BLOQUEADO_PELO_BANCO))
  })

  it('o telefone, o e-mail, a função e a igreja não pedem documento (e o anexo é recusado: não se guarda o que não precisa)', async () => {
    const sobra = await enviar(ministroA, 'correcoes', pessoa[ministroA])
    await assert.rejects(pedir(ministroA, ministroA, 'telefone', '(94) 98888-1111', null, anexo(sobra, 'rg')), erroComCodigo(BLOQUEADO_PELO_BANCO))
    const id = await pedir(ministroA, ministroA, 'telefone', '(94) 98888-1111', null, null)
    assert.equal((await um<{ n: number }>('select count(*)::int as n from public.pedidos_correcao_anexos where pedido_id = $1', [id])).n, 0)
  })

  it('quem preside pede pelo ministro só o nome (com o documento), o telefone e o e-mail; o título, a função e a igreja ele muda direto', async () => {
    for (const [campo, valor, ref] of [
      ['titulo', null, titulo],
      ['funcao', 'Dirigente do ponto Bela Vista', null],
      ['igreja', null, igrejaB],
    ] as const) {
      await assert.rejects(pedir(pastorA, ministroA, campo, valor, ref, null), erroComCodigo(SEM_PERMISSAO), campo)
    }
    await assert.rejects(pedir(pastorA, ministroA, 'nome', 'Ministro Fictício A de Souza', null, null), erroComCodigo(BLOQUEADO_PELO_BANCO))
    const rg = await enviar(pastorA, 'correcoes', pessoa[pastorA], 'jpg')
    await pedir(pastorA, ministroA, 'nome', 'Ministro Fictício A de Souza', null, anexo(rg, 'rg'))
    // o próprio pastor, como ministro, pede o título dele com o certificado
    const certificado = await enviar(pastorA, 'correcoes', pessoa[pastorA])
    await pedir(pastorA, pastorA, 'titulo', null, titulo, anexo(certificado, 'certificado_consagracao'))
  })

  it('a versão sem o anexo saiu da API (fica só para o banco)', async () => {
    await assert.rejects(
      chamar(ministroA, 'select public.pedir_correcao_dado($1, $2, $3, null)', [pessoa[ministroA], 'email', 'x@teste.local']),
      erroComCodigo(SEM_PERMISSAO),
    )
    await assert.rejects(
      chamar(pastorA, 'select public.pedir_correcao_da_igreja($1, $2, $3)', [igrejaA, 'igreja_nome', 'Igreja Fictícia Qualquer']),
      erroComCodigo(SEM_PERMISSAO),
    )
  })

  it('quem abre o documento do ministro: só a secretaria e a presidência (o ministro, quem preside e a outra igreja, não)', async () => {
    const caminho = (await um<{ caminho: string }>(
      "select a.caminho from public.pedidos_correcao_anexos a join public.pedidos_correcao p on p.id = a.pedido_id where p.campo = 'cpf'",
    )).caminho
    assert.equal((await quantosAbrem(secretaria, caminho)).n, 1)
    assert.equal((await quantosAbrem(presidencia, caminho)).n, 1)
    assert.equal((await quantosAbrem(ministroA, caminho)).n, 0)
    assert.equal((await quantosAbrem(pastorA, caminho)).n, 0)
    assert.equal((await quantosAbrem(pastorB, caminho)).n, 0)
    assert.equal((await quantosAbrem(null, caminho)).n, 0)
    // o arquivo que ainda não foi ligado a um pedido: só quem mandou vê (o envio do aplicativo precisa ler o que gravou)
    const solto = await enviar(ministroB, 'correcoes', pessoa[ministroB])
    assert.equal((await quantosAbrem(ministroB, solto)).n, 1)
    assert.equal((await quantosAbrem(secretaria, solto)).n, 0)
    assert.equal((await quantosAbrem(ministroA, solto)).n, 0)
    // ninguém troca nem apaga o arquivo pelo aplicativo
    await chamar(ministroB, "update storage.objects set name = name || '.x' where bucket_id = 'correcoes'")
    await chamar(ministroB, "delete from storage.objects where bucket_id = 'correcoes'")
    await chamar(secretaria, "delete from storage.objects where bucket_id = 'correcoes'")
    assert.equal((await um<{ n: number }>("select count(*)::int as n from storage.objects where name = $1", [solto])).n, 1)
    assert.equal((await um<{ n: number }>("select count(*)::int as n from storage.objects where name = $1", [caminho])).n, 1)
  })

  it('o registro do anexo: ninguém grava direto; quem lê o pedido lê o anexo (o documento, não o arquivo)', async () => {
    await assert.rejects(
      chamar(ministroA, "insert into public.pedidos_correcao_anexos (pedido_id, papel, balde, caminho, documento) select id, 'prova', 'correcoes', 'x/y.pdf', 'rg' from public.pedidos_correcao limit 1"),
      erroComCodigo(SEM_PERMISSAO),
    )
    const documentos = async (quem: string) =>
      (await chamar(quem, 'select a.documento from public.pedidos_correcao_anexos a order by a.documento')).rows.map((r) => (r as { documento: string }).documento)
    // o ministro: o do CPF dele; quem preside: o do nome do ministro e o do próprio título (o do CPF, não: é dado pessoal)
    assert.deepEqual(await documentos(ministroA), ['cnh', 'rg'])
    assert.deepEqual(await documentos(pastorA), ['certificado_consagracao', 'rg'])
    assert.deepEqual(await documentos(pastorB), [])
    assert.deepEqual(await documentos(secretaria), ['certificado_consagracao', 'cnh', 'rg'])
  })

  it('a conferência mostra o que o sistema já conferiu (só para a secretaria e a presidência)', async () => {
    const cpf = (await um<{ id: string }>("select id from public.pedidos_correcao where campo = 'cpf'")).id
    assert.deepEqual((await chamar(secretaria, 'select public.conferencia_da_correcao($1) as c', [cpf])).rows[0], {
      c: { exige_prova: true, anexo: true, digitos_ok: true, unico: true, titulo_suspenso: null },
    })
    // outro ministro passa a ter este CPF: a conferência mostra
    await db.query('update public.pessoas set cpf = $1 where id = $2', [CPF_NOVO, pessoa[ministroB]])
    assert.equal(((await chamar(presidencia, 'select public.conferencia_da_correcao($1) as c', [cpf])).rows[0] as { c: { unico: boolean } }).c.unico, false)
    await db.query('update public.pessoas set cpf = $1 where id = $2', [CPF_DE_OUTRO, pessoa[ministroB]])
    // quem não é da secretaria não confere (nem o próprio ministro): o mesmo erro para o pedido que existe e o que não existe
    const doMinistro = await mensagemDoErro(chamar(ministroA, 'select public.conferencia_da_correcao($1)', [cpf]))
    const inexistente = await mensagemDoErro(chamar(ministroA, 'select public.conferencia_da_correcao($1)', ['00000000-0000-4000-8000-000000000000']))
    assert.ok(doMinistro.startsWith(`${SEM_PERMISSAO}:`), doMinistro)
    assert.equal(inexistente, doMinistro)
  })

  it('o pedido da igreja vai com o cartão CNPJ (a ata, só no nome) na pasta da igreja', async () => {
    const cartao = await enviar(pastorA, 'igrejas', igrejaA)
    const ata = await enviar(pastorA, 'igrejas', igrejaA)
    const daOutra = await enviar(pastorB, 'igrejas', igrejaB)
    const prova = (caminho: string, documento = 'cartao_cnpj') => ({ papel: 'prova', documento, caminho, nome: 'cartao.pdf', tamanho: 90_000 })
    await assert.rejects(pedirDaIgreja(pastorA, igrejaA, 'igreja_cnpj', CNPJ_NOVO, []), erroComCodigo(BLOQUEADO_PELO_BANCO))
    await assert.rejects(pedirDaIgreja(pastorA, igrejaA, 'igreja_cnpj', CNPJ_NOVO, [prova(cartao, 'rg')]), erroComCodigo(BLOQUEADO_PELO_BANCO))
    await assert.rejects(pedirDaIgreja(pastorA, igrejaA, 'igreja_cnpj', CNPJ_NOVO, [prova(daOutra)]), erroComCodigo(BLOQUEADO_PELO_BANCO))
    await assert.rejects(pedirDaIgreja(pastorA, igrejaA, 'igreja_cnpj', CNPJ_NOVO, [prova(`${igrejaA}/nao-existe.pdf`)]), erroComCodigo(BLOQUEADO_PELO_BANCO))
    // a ata não vai no pedido do CNPJ; e não vão duas provas
    await assert.rejects(
      pedirDaIgreja(pastorA, igrejaA, 'igreja_cnpj', CNPJ_NOVO, [prova(cartao), { papel: 'ata', documento: 'ata_estatuto', caminho: ata }]),
      erroComCodigo(BLOQUEADO_PELO_BANCO),
    )
    await assert.rejects(pedirDaIgreja(pastorA, igrejaA, 'igreja_cnpj', CNPJ_NOVO, [prova(cartao), prova(ata)]), erroComCodigo(BLOQUEADO_PELO_BANCO))
    await assert.rejects(pedirDaIgreja(pastorA, igrejaA, 'igreja_cnpj', CNPJ_NOVO, { prova: cartao } as unknown as unknown[]), erroComCodigo(BLOQUEADO_PELO_BANCO))
    // o certo: o CNPJ com o cartão; o nome com o cartão e a ata
    const cnpj = await pedirDaIgreja(pastorA, igrejaA, 'igreja_cnpj', CNPJ_NOVO, [prova(cartao)])
    const cartao2 = await enviar(pastorA, 'igrejas', igrejaA)
    const nome = await pedirDaIgreja(pastorA, igrejaA, 'igreja_nome', 'Igreja Fictícia Vida Nova em Cristo', [
      prova(cartao2),
      { papel: 'ata', documento: 'ata_estatuto', caminho: ata, nome: 'ata-estatuto.pdf', tamanho: 300_000 },
    ])
    const anexos = (id: string) =>
      db.query('select papel, balde, documento, apagar_em from public.pedidos_correcao_anexos where pedido_id = $1 order by papel desc', [id]).then((r) => r.rows)
    assert.deepEqual(await anexos(cnpj), [{ papel: 'prova', balde: 'igrejas', documento: 'cartao_cnpj', apagar_em: null }])
    assert.deepEqual(await anexos(nome), [
      { papel: 'prova', balde: 'igrejas', documento: 'cartao_cnpj', apagar_em: null },
      { papel: 'ata', balde: 'igrejas', documento: 'ata_estatuto', apagar_em: null },
    ])
    // quem preside abre o cartão (é da igreja); a outra igreja não
    const abre = async (quem: string) =>
      (await chamar(quem, "select count(*)::int as n from storage.objects where bucket_id = 'igrejas' and name = $1", [cartao])).rows[0] as { n: number }
    assert.equal((await abre(pastorA)).n, 1)
    assert.equal((await abre(secretaria)).n, 1)
    assert.equal((await abre(pastorB)).n, 0)
  })

  it('o pedido antigo, sem o documento: aceitar não pode (a secretaria recusa e pede de novo com o documento)', async () => {
    const antigo = (await um<{ id: string }>(
      `insert into public.pedidos_correcao (pessoa_id, igreja_id, pedido_por, texto, campo, valor_atual, valor_pedido)
       values ($1, $2, $1, 'Nome da mãe: (vazio) → Maria Fictícia', 'nome_mae', null, 'Maria Fictícia') returning id`,
      [pessoa[ministroB], igrejaB],
    )).id
    const msg = await mensagemDoErro(responder(presidencia, antigo, true))
    assert.equal(msg, `${BLOQUEADO_PELO_BANCO}: Este pedido não tem o documento que o dado exige. Recuse e peça de novo, com o documento anexo.`)
    await responder(presidencia, antigo, false, 'Peça de novo com o documento anexo.')
  })

  it('a resposta marca o dia de apagar o documento do ministro: 30 dias depois (o da igreja não se apaga)', async () => {
    const cpf = (await um<{ id: string }>("select id from public.pedidos_correcao where campo = 'cpf'")).id
    const nome = (await um<{ id: string }>("select id from public.pedidos_correcao where campo = 'nome' and pessoa_id = $1", [pessoa[ministroA]])).id
    await responder(secretaria, cpf, true)
    await responder(presidencia, nome, false, 'O nome segue a certidão de casamento.')
    for (const id of [cpf, nome]) {
      const r = await um<{ dias: number; no_balde: boolean }>(
        `select (extract(epoch from a.apagar_em - p.respondido_em) / 86400)::int as dias, a.apagado_em is null as no_balde
         from public.pedidos_correcao_anexos a join public.pedidos_correcao p on p.id = a.pedido_id where p.id = $1`,
        [id],
      )
      assert.deepEqual(r, { dias: 30, no_balde: true })
    }
    assert.equal((await um<{ cpf: string }>('select cpf from public.pessoas where id = $1', [pessoa[ministroA]])).cpf, CPF_NOVO)
  })

  it('depois do dia de apagar, ninguém abre o documento, nem a secretaria (mesmo que a rotina atrase)', async () => {
    const caminho = (await um<{ caminho: string }>(
      "select a.caminho from public.pedidos_correcao_anexos a join public.pedidos_correcao p on p.id = a.pedido_id where p.campo = 'cpf'",
    )).caminho
    assert.equal((await quantosAbrem(secretaria, caminho)).n, 1)
    await db.query("update public.pedidos_correcao_anexos set apagar_em = now() - interval '1 minute' where caminho = $1", [caminho])
    assert.equal((await quantosAbrem(secretaria, caminho)).n, 0)
    assert.equal((await quantosAbrem(presidencia, caminho)).n, 0)
  })

  it('aceitar a correção da igreja põe o cartão em Documentos, conferido (e a ata como outro documento); recusar, não', async () => {
    const cnpj = (await um<{ id: string }>("select id from public.pedidos_correcao where campo = 'igreja_cnpj' and igreja_id = $1", [igrejaA])).id
    const nome = (await um<{ id: string }>("select id from public.pedidos_correcao where campo = 'igreja_nome' and igreja_id = $1", [igrejaA])).id
    const caminhos = (await db.query<{ pedido_id: string; papel: string; caminho: string }>(
      'select pedido_id, papel, caminho from public.pedidos_correcao_anexos where pedido_id in ($1, $2)',
      [cnpj, nome],
    )).rows
    await responder(secretaria, cnpj, true)
    await responder(presidencia, nome, true)
    const presidente = (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [presidencia])).id
    const docs = (await db.query(
      `select d.tipo::text as tipo, d.situacao::text as situacao, d.natureza, d.descricao, d.arquivo_caminho, d.enviado_por, d.conferido_por,
              (select count(*)::int from public.igreja_documento_partes x where x.documento_id = d.id and x.arquivo_caminho = d.arquivo_caminho) as partes
       from public.igreja_documentos d where d.igreja_id = $1 order by d.tipo::text, d.criado_em`,
      [igrejaA],
    )).rows
    const doPedido = (id: string, papel: string) => caminhos.find((c) => c.pedido_id === id && c.papel === papel)!.caminho
    assert.deepEqual(docs, [
      {
        tipo: 'cartao_cnpj',
        situacao: 'conferido',
        natureza: 'organizacao_religiosa',
        descricao: 'Veio com o pedido de correção do CNPJ da igreja.',
        arquivo_caminho: doPedido(cnpj, 'prova'),
        enviado_por: pessoa[pastorA],
        conferido_por: pessoa[secretaria],
        partes: 1,
      },
      {
        tipo: 'cartao_cnpj',
        situacao: 'conferido',
        natureza: 'organizacao_religiosa',
        descricao: 'Veio com o pedido de correção do nome da igreja.',
        arquivo_caminho: doPedido(nome, 'prova'),
        enviado_por: pessoa[pastorA],
        conferido_por: presidente,
        partes: 1,
      },
      {
        tipo: 'outro',
        situacao: 'conferido',
        natureza: null,
        descricao: 'A ata que mudou o estatuto (o nome da igreja), do pedido de correção.',
        arquivo_caminho: doPedido(nome, 'ata'),
        enviado_por: pessoa[pastorA],
        conferido_por: presidente,
        partes: 1,
      },
    ])
    assert.equal(caminhos.length, 3)
    // o cartão e a ata da igreja não ganham o dia de apagar (vão para Documentos e ficam)
    assert.deepEqual(
      (await db.query("select balde, apagar_em from public.pedidos_correcao_anexos where pedido_id in ($1, $2) order by papel", [cnpj, nome])).rows,
      [
        { balde: 'igrejas', apagar_em: null },
        { balde: 'igrejas', apagar_em: null },
        { balde: 'igrejas', apagar_em: null },
      ],
    )
    // o pedido recusado não entra em Documentos
    const recusado = await pedirDaIgreja(pastorA, igrejaA, 'igreja_cnpj', cnpjCom('778889990001'), [
      { papel: 'prova', documento: 'cartao_cnpj', caminho: await enviar(pastorA, 'igrejas', igrejaA) },
    ])
    await responder(secretaria, recusado, false, 'O cartão é de outra igreja.')
    assert.equal((await um<{ n: number }>('select count(*)::int as n from public.igreja_documentos where igreja_id = $1', [igrejaA])).n, 3)
  })

  it('o "No sino" da Minha igreja › Dados: os avisos das correções desta igreja, só os de quem pede (rodada 33; portão, I-3)', async () => {
    type Aviso = { titulo: string; texto: string; quando: string; lida: boolean }
    const avisos = async (quem: string | null, igreja: string) =>
      ((await chamar(quem, 'select public.avisos_das_correcoes_da_igreja($1) as a', [igreja])).rows[0] as { a: Aviso[] }).a
    const doPastor = await avisos(pastorA, igrejaA)
    // os 3 pedidos respondidos no teste de cima, do mais novo para o mais velho (o recusado foi o último)
    assert.deepEqual(
      doPastor.map(({ titulo, lida }) => ({ titulo, lida })),
      [
        { titulo: 'Pedido de correção recusado', lida: false },
        { titulo: 'Pedido de correção atendido', lida: false },
        { titulo: 'Pedido de correção atendido', lida: false },
      ],
    )
    assert.match(doPastor[0].texto, /Motivo: O cartão é de outra igreja\./)
    assert.ok(doPastor.every((a) => typeof a.quando === 'string'))
    // o aviso lido continua, marcado como lido
    await db.query("update public.notificacoes set lida_em = now() where pessoa_id = $1 and titulo = 'Pedido de correção recusado'", [pessoa[pastorA]])
    assert.equal((await avisos(pastorA, igrejaA))[0].lida, true)
    // o recado que não é de correção desta igreja não entra
    await db.query("select interno.notificar(array[$1]::uuid[], 'recado', 'Outro recado', 'Um recado qualquer da secretaria.', '/minha-igreja', 'outro:1')", [
      pessoa[pastorA],
    ])
    assert.equal((await avisos(pastorA, igrejaA)).length, 3)
    // os avisos são de quem recebeu: o pastor de outra igreja, o ministro, a secretaria e a outra igreja não veem nada
    assert.deepEqual(await avisos(pastorB, igrejaA), [])
    assert.deepEqual(await avisos(ministroA, igrejaA), [])
    assert.deepEqual(await avisos(secretaria, igrejaA), [])
    assert.deepEqual(await avisos(pastorA, igrejaB), [])
    // o aviso de mais de 30 dias sai do painel (continua no sino)
    await db.query(
      "update public.notificacoes set quando = now() - interval '31 days' where pessoa_id = $1 and titulo = 'Pedido de correção recusado'",
      [pessoa[pastorA]],
    )
    assert.equal((await avisos(pastorA, igrejaA)).length, 2)
    // o visitante não chama
    await assert.rejects(chamar(null, 'select public.avisos_das_correcoes_da_igreja($1)', [igrejaA]), erroComCodigo(SEM_PERMISSAO))
  })

  it('a rotina de apagar: só a chave do servidor lista e marca; lista o vencido e o arquivo solto há mais de um dia', async () => {
    await assert.rejects(chamar(secretaria, 'select * from public.anexos_para_apagar(100)'), erroComCodigo(SEM_PERMISSAO))
    await assert.rejects(chamar(ministroA, 'select public.anexos_apagados($1)', [['x']]), erroComCodigo(SEM_PERMISSAO))
    // nem pela função de dentro (a lista traz o caminho de cada documento; marcar é só da rotina)
    await assert.rejects(chamar(secretaria, 'select * from interno.anexos_para_apagar(100)'), erroComCodigo(SEM_PERMISSAO))
    await assert.rejects(chamar(secretaria, 'select interno.anexos_apagados($1)', [['x']]), erroComCodigo(SEM_PERMISSAO))
    await assert.rejects(chamar(secretaria, 'select public.rotina_de_apagar_falhou(1)'), erroComCodigo(SEM_PERMISSAO))
    // o arquivo solto (mandado e nunca ligado a um pedido) há mais de um dia
    const solto = await enviar(ministroB, 'correcoes', pessoa[ministroB])
    await db.query("update storage.objects set created_at = now() - interval '2 days' where name = $1", [solto])
    const vencido = (await um<{ caminho: string }>(
      "select a.caminho from public.pedidos_correcao_anexos a join public.pedidos_correcao p on p.id = a.pedido_id where p.campo = 'cpf'",
    )).caminho
    const lista = await comoServidor(() => db.query<{ caminho: string; motivo: string }>('select caminho, motivo from public.anexos_para_apagar(100) order by motivo'))
    assert.deepEqual(
      lista.rows.filter((r) => [solto, vencido].includes(r.caminho)),
      [
        { caminho: vencido, motivo: 'prazo' },
        { caminho: solto, motivo: 'solto' },
      ],
    )
    // nada do balde da igreja nem o que ainda está no prazo
    const nomeRecusado = (await um<{ caminho: string }>(
      "select a.caminho from public.pedidos_correcao_anexos a join public.pedidos_correcao p on p.id = a.pedido_id where p.campo = 'nome' and p.pessoa_id = $1",
      [pessoa[ministroA]],
    )).caminho
    assert.ok(!lista.rows.some((r) => r.caminho === nomeRecusado))
    assert.ok(!lista.rows.some((r) => r.caminho.startsWith(igrejaA)))
    // o arquivo de um pedido que ainda espera a resposta não é "solto", por mais velho que seja
    const doPendente = (await um<{ caminho: string }>(
      "select a.caminho from public.pedidos_correcao_anexos a join public.pedidos_correcao p on p.id = a.pedido_id where p.situacao = 'pendente' and a.balde = 'correcoes' limit 1",
    )).caminho
    await db.query("update storage.objects set created_at = now() - interval '60 days' where name = $1", [doPendente])
    // o solto de menos de um dia ainda fica (o pedido pode estar sendo feito agora)
    const soltoNovo = await enviar(ministroB, 'correcoes', pessoa[ministroB])
    await db.query("update storage.objects set created_at = now() - interval '23 hours' where name = $1", [soltoNovo])
    const lista2 = await comoServidor(() => db.query<{ caminho: string }>('select caminho from public.anexos_para_apagar(100)'))
    assert.ok(!lista2.rows.some((r) => r.caminho === doPendente), 'o arquivo do pedido pendente')
    assert.ok(!lista2.rows.some((r) => r.caminho === soltoNovo), 'o solto de 23 horas')
    // marcar só o que já passou do dia: o do prazo que ainda não venceu não é marcado, nem sem o arquivo no Storage
    await db.query("delete from storage.objects where bucket_id = 'correcoes' and name = $1", [nomeRecusado])
    assert.equal((await comoServidor(() => um<{ n: number }>('select public.anexos_apagados($1) as n', [[nomeRecusado]]))).n, 0)
    assert.equal((await um<{ apagado: boolean }>('select apagado_em is not null as apagado from public.pedidos_correcao_anexos where caminho = $1', [nomeRecusado])).apagado, false)
    // marcar só o que o Storage confirmou: o arquivo vencido que ainda está no balde não é marcado
    assert.equal((await comoServidor(() => um<{ n: number }>('select public.anexos_apagados($1) as n', [[vencido]]))).n, 0)
    // o Storage apagou (a API tira a linha de storage.objects): agora marca
    await db.query("delete from storage.objects where bucket_id = 'correcoes' and name = $1", [vencido])
    // marcar: o vencido ganha apagado_em; marcar de novo não muda nada (a rotina pode rodar de novo depois de uma restauração)
    assert.equal((await comoServidor(() => um<{ n: number }>('select public.anexos_apagados($1) as n', [[vencido, solto, 'qualquer/coisa.pdf']]))).n, 1)
    assert.equal((await comoServidor(() => um<{ n: number }>('select public.anexos_apagados($1) as n', [[vencido]]))).n, 0)
    assert.equal((await um<{ apagado: boolean }>('select apagado_em is not null as apagado from public.pedidos_correcao_anexos where caminho = $1', [vencido])).apagado, true)
    // o registro fica: conferido com a CNH, por quem e quando
    const registro = await um<{ documento: string; situacao: string; quem: string }>(
      `select a.documento, p.situacao, r.nome as quem from public.pedidos_correcao_anexos a
       join public.pedidos_correcao p on p.id = a.pedido_id join public.pessoas r on r.id = p.respondido_por where a.caminho = $1`,
      [vencido],
    )
    assert.deepEqual(registro, { documento: 'cnh', situacao: 'atendido', quem: 'Secretária Fictícia' })
  })

  it('a rotina que falha avisa o administrador técnico e a secretaria (só os números; um aviso por dia)', async () => {
    const admin = await criarUsuario(db, 'admin@teste.local', 'Administrador Fictício')
    await darPerfil(db, admin, 'admin_tecnico')
    const pessoaAdmin = (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [admin])).id
    assert.equal((await comoServidor(() => um<{ n: number }>('select public.rotina_de_apagar_falhou(3) as n'))).n, 2)
    // no mesmo dia, não repete
    assert.equal((await comoServidor(() => um<{ n: number }>('select public.rotina_de_apagar_falhou(5) as n'))).n, 0)
    const avisos = (await db.query<{ pessoa_id: string; titulo: string; texto: string }>(
      "select pessoa_id, titulo, texto from public.notificacoes where chave like 'apagar-anexos-falhou:%' order by pessoa_id",
    )).rows
    assert.deepEqual(avisos.map((a) => a.pessoa_id).sort(), [pessoaAdmin, pessoa[secretaria]].sort())
    assert.equal(avisos[0].titulo, 'A rotina que apaga os documentos falhou')
    assert.match(avisos[0].texto, /não conseguiu apagar 3 arquivos hoje/)
    assert.ok(!/[0-9a-f]{8}-[0-9a-f]{4}/.test(avisos[0].texto), 'nenhum caminho no aviso')
  })

  it('o título suspenso pela igreja não muda pela correção: o ministro não pede, a secretaria vê e não aceita (portão, I-1)', async () => {
    const presbitero = (await um<{ id: string }>("select id from public.titulos_ministeriais where nome = 'Presbítero'")).id
    const linha = (await um<{ id: string }>('insert into public.titulos_pessoa (pessoa_id, titulo_id) values ($1, $2) returning id', [pessoa[ministroB], titulo])).id
    const suspender = () => db.query('update public.titulos_pessoa set suspenso_em = now(), suspenso_por = $2 where id = $1', [linha, pessoa[pastorB]])
    const suspenso = async () => (await um<{ s: boolean }>('select interno.titulo_suspenso($1) as s', [pessoa[ministroB]])).s
    // suspenso: o próprio ministro não pede
    await suspender()
    const msg = await mensagemDoErro(pedir(ministroB, ministroB, 'titulo', null, presbitero, anexo(await enviar(ministroB, 'correcoes', pessoa[ministroB]), 'certificado_consagracao')))
    assert.equal(msg, `${BLOQUEADO_PELO_BANCO}: O seu título está suspenso pela igreja: peça a correção do título depois que a igreja devolver o título.`)
    // o pedido feito antes da suspensão
    await db.query('update public.titulos_pessoa set suspenso_em = null, suspenso_por = null where id = $1', [linha])
    const id = await pedir(ministroB, ministroB, 'titulo', null, presbitero, anexo(await enviar(ministroB, 'correcoes', pessoa[ministroB]), 'certificado_consagracao'))
    const conferencia = async () =>
      ((await chamar(secretaria, 'select public.conferencia_da_correcao($1) as c', [id])).rows[0] as { c: { titulo_suspenso: boolean | null } }).c.titulo_suspenso
    assert.equal(await conferencia(), false)
    await suspender()
    // a conferência mostra; aceitar é recusado; a suspensão e o título continuam
    assert.equal(await conferencia(), true)
    const aceitar = await mensagemDoErro(responder(secretaria, id, true))
    assert.equal(
      aceitar,
      `${BLOQUEADO_PELO_BANCO}: O título dele está suspenso pela igreja: o título não muda enquanto durar a suspensão. Recuse o pedido com esse motivo.`,
    )
    assert.equal(await suspenso(), true)
    assert.deepEqual(
      (await db.query('select titulo_id from public.titulos_pessoa where pessoa_id = $1 and arquivado_em is null', [pessoa[ministroB]])).rows,
      [{ titulo_id: titulo }],
    )
    assert.equal((await um<{ situacao: string }>('select situacao from public.pedidos_correcao where id = $1', [id])).situacao, 'pendente')
    // recusar continua podendo
    await responder(secretaria, id, false, 'O título está suspenso pela igreja.')
    assert.equal(await suspenso(), true)
  })

  it('nada se apaga no banco: o registro do anexo fica', async () => {
    await assert.rejects(db.query('delete from public.pedidos_correcao_anexos'), erroComCodigo(BLOQUEADO_PELO_BANCO))
    assert.ok((await um<{ n: number }>('select count(*)::int as n from public.pedidos_correcao_anexos')).n > 0)
  })
})
