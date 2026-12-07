// Antes da reunião de 14/12/2026: três correções decididas pelo presidente. Rodar: npm test
//   1. S1-02 (25/11/2026): quem só tem login, ou é ministro de outra igreja, lê das igrejas só o que o site mostra (o
//      nome, a sigla, o bairro e a denominação); o ministro daquela igreja vê o mesmo que quem preside, sem editar; a ata
//      continua só com quem preside e a secretaria; a secretaria e a presidência continuam vendo tudo.
//   2. S4 (S2-03, 25/11/2026): o WhatsApp é opcional e nasce "não"; quem nunca escolheu não recebe; quem escolheu fica
//      com a escolha.
//   3. A conferência dos documentos (07/12/2026): o que a secretaria ou a presidência lança pela ficha da igreja entra
//      já conferido, com o motivo na auditoria, mesmo quando ela preside a igreja; pelo portal, espera a secretaria.

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { aplicarMigracao, como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

const SEM_PERMISSAO = '42501'
const BLOQUEADO_PELO_BANCO = 'P0001'
const MIGRACAO = '20261207120000'
const MOTIVO_LANCADO = 'Lançado pela secretaria/presidência.'

/** As colunas que só a ficha inteira mostra (o site não mostra nenhuma delas). */
const COLUNAS_DA_FICHA = ['cnpj', 'endereco', 'telefone', 'email', 'presidente_nome', 'cep', 'membros', 'natureza_juridica', 'cadastrada_por', 'site', 'convencao', 'cadastro']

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

type Ficha = { id: string; nome: string; cnpj: string | null; telefone: string | null; email: string | null; presidente_nome: string | null; cadastro: string }

describe('Antes da reunião (14/12/2026)', () => {
  let db: PGlite
  let secretaria: string
  let presidencia: string
  let tesouraria: string
  let comum: string
  let pastorA: string
  let ministroA: string
  let ministroB: string
  let exMinistroA: string
  let pastorNovo: string
  let denominacao: string
  let bairro: string
  let igrejaA: string
  let igrejaB: string
  let igrejaNova: string
  let igrejaArquivada: string
  const pessoa: Record<string, string> = {}
  let arquivos = 0

  const chamar = (quem: string | null, sql: string, params: unknown[] = []) => como(db, quem, () => db.query(sql, params))
  const linhas = async <T>(quem: string | null, sql: string, params: unknown[] = []) => (await chamar(quem, sql, params)).rows as T[]
  const um = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]
  const pessoaDe = async (usuario: string) => (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [usuario])).id
  const fichas = (quem: string | null, id: string | null = null) =>
    linhas<Ficha>(quem, 'select id, nome, cnpj, telefone, email, presidente_nome, cadastro from public.fichas_das_igrejas($1)', [id])
  const arquivo = async (quem: string, igreja: string) => {
    const caminho = `${igreja}/antes-${++arquivos}.pdf`
    await chamar(quem, "insert into storage.objects (bucket_id, name) values ('igrejas', $1)", [caminho])
    return caminho
  }
  const enviar = async (quem: string, igreja: string, dados: Record<string, unknown>) =>
    (await linhas<{ id: string }>(quem, 'select public.enviar_documento_igreja($1, $2::jsonb) as id', [igreja, JSON.stringify(dados)]))[0].id
  const conferir = (quem: string, doc: string, aceito = true, motivo: string | null = null) =>
    chamar(quem, 'select public.conferir_documento_igreja($1, $2, $3)', [doc, aceito, motivo])
  const documento = (id: string) =>
    um<{ situacao: string; enviado_por: string; conferido_por: string | null; canal: string | null; motivo_conferencia: string | null }>(
      'select situacao::text, enviado_por, conferido_por, canal, motivo_conferencia from public.igreja_documentos where id = $1',
      [id],
    )

  /** Um ministro associado (com login), ligado à igreja; os perfis de ministro e de presidente da igreja vêm pelos gatilhos. */
  async function ministro(email: string, nome: string, igreja: string, presidente = false) {
    const usuario = await criarUsuario(db, email, nome)
    pessoa[usuario] = await pessoaDe(usuario)
    await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [pessoa[usuario]])
    await db.query('insert into public.vinculos_igreja (pessoa_id, igreja_id, pastor_presidente) values ($1, $2, $3)', [pessoa[usuario], igreja, presidente])
    return usuario
  }
  /** A igreja com registro, com o telefone, o e-mail e quem preside (dados fictícios). */
  async function igreja(nome: string, sigla: string, base: string) {
    return (
      await um<{ id: string }>(
        `insert into public.igrejas (nome, sigla, denominacao_id, bairro_id, cnpj, natureza_juridica, endereco, telefone, email, presidente_nome, cep, membros)
         values ($1, $2, $3, $4, $5, 'organizacao_religiosa', 'Rua Fictícia, 10', '94900000000', 'contato@igreja.exemplo', 'Presidente Fictício', '68515000', 120)
         returning id`,
        [nome, sigla, denominacao, bairro, cnpjFicticio(base)],
      )
    ).id
  }

  before(async () => {
    db = await criarBanco()
    secretaria = await criarUsuario(db, 'secretaria@reuniao.local', 'Secretaria da Reunião')
    await darPerfil(db, secretaria, 'secretaria')
    presidencia = await criarUsuario(db, 'presidencia@reuniao.local', 'Presidência da Reunião')
    await darPerfil(db, presidencia, 'presidencia')
    tesouraria = await criarUsuario(db, 'tesouraria@reuniao.local', 'Tesouraria da Reunião')
    await darPerfil(db, tesouraria, 'tesouraria')
    comum = await criarUsuario(db, 'comum@reuniao.local', 'Conta Comum Fictícia')
    denominacao = (await um<{ id: string }>("insert into public.denominacoes (nome) values ('Denominação da Reunião (fictícia)') returning id")).id
    bairro = (await um<{ id: string }>("insert into public.bairros (nome) values ('Bairro da Reunião (fictício)') returning id")).id
    igrejaA = await igreja('Igreja A da Reunião (fictícia)', 'IAR', '112223330001')
    igrejaB = await igreja('Igreja B da Reunião (fictícia)', 'IBR', '112223330002')
    igrejaArquivada = await igreja('Igreja Arquivada da Reunião (fictícia)', 'IXR', '112223330003')
    await db.query('update public.igrejas set arquivado_em = now() where id = $1', [igrejaArquivada])
    pastorA = await ministro('pastor.a@reuniao.local', 'Presidente da Igreja A Fictício', igrejaA, true)
    ministroA = await ministro('ministro.a@reuniao.local', 'Ministro da Igreja A Fictício', igrejaA)
    ministroB = await ministro('ministro.b@reuniao.local', 'Ministro da Igreja B Fictício', igrejaB)
    exMinistroA = await ministro('ex.a@reuniao.local', 'Ex-ministro da Igreja A Fictício', igrejaA)
    await db.query("update public.vinculos_igreja set inicio = '2020-01-01', fim = current_date - 1 where pessoa_id = $1", [pessoa[exMinistroA]])
    // o ministro que cadastra a própria igreja: ela fica em análise
    pastorNovo = await ministro('pastor.novo@reuniao.local', 'Ministro com Igreja Nova Fictício', igrejaB)
    igrejaNova = (
      await linhas<{ id: string }>(pastorNovo, 'select public.pedir_cadastro_igreja($1::jsonb) as id', [
        JSON.stringify({ nome: 'Igreja Nova da Reunião (fictícia)', denominacao_id: denominacao, cnpj: cnpjFicticio('112223330004'), natureza_juridica: 'organizacao_religiosa', telefone: '94911111111' }),
      ])
    )[0].id
  })

  // -------------------------------------------------------------------
  // 1. S1-02
  // -------------------------------------------------------------------
  describe('S1-02: o que cada um lê das igrejas', () => {
    it('a conta comum lê só o nome, a sigla, o bairro e a denominação; nenhuma coluna da ficha', async () => {
      const lista = await linhas<{ id: string; nome: string }>(comum, 'select id, nome, sigla, denominacao_id, bairro_id from public.igrejas')
      assert.ok(lista.some((i) => i.id === igrejaA))
      for (const coluna of COLUNAS_DA_FICHA) {
        await assert.rejects(chamar(comum, `select ${coluna} from public.igrejas`), erroComCodigo(SEM_PERMISSAO), coluna)
      }
      await assert.rejects(chamar(comum, 'select * from public.igrejas'), erroComCodigo(SEM_PERMISSAO))
      assert.deepEqual(await fichas(comum), [])
      assert.deepEqual(await fichas(comum, igrejaA), [])
    })

    it('o ministro de outra igreja não lê a ficha da igreja A; lê a da dele', async () => {
      assert.deepEqual(await fichas(ministroB, igrejaA), [])
      await assert.rejects(chamar(ministroB, 'select telefone from public.igrejas where id = $1', [igrejaA]), erroComCodigo(SEM_PERMISSAO))
      const minhas = await fichas(ministroB)
      assert.deepEqual(minhas.map((f) => f.id), [igrejaB])
      assert.equal(minhas[0].telefone, '94900000000')
    })

    it('o ministro da igreja A vê a ficha dela (o mesmo que quem preside), sem editar', async () => {
      const [f] = await fichas(ministroA, igrejaA)
      assert.equal(f.cnpj, cnpjFicticio('112223330001'))
      assert.equal(f.presidente_nome, 'Presidente Fictício')
      assert.equal(f.email, 'contato@igreja.exemplo')
      assert.deepEqual((await fichas(pastorA, igrejaA)).map((x) => x.id), [igrejaA])
      const mudou = await chamar(ministroA, "update public.igrejas set telefone = '94922222222' where id = $1 returning id", [igrejaA])
      assert.equal(mudou.rows.length, 0)
      assert.equal((await um<{ t: string }>('select telefone as t from public.igrejas where id = $1', [igrejaA])).t, '94900000000')
    })

    it('a ata e os outros documentos: só quem preside e a secretaria (o ministro da igreja não)', async () => {
      const ata = await enviar(pastorA, igrejaA, {
        tipo: 'ata_diretoria',
        diretoria: [{ cargo: 'Presidente', pessoa_id: pessoa[pastorA], inicio: '2025-01-01', fim: '2028-12-31' }],
        partes: [{ caminho: await arquivo(pastorA, igrejaA) }],
      })
      assert.equal((await linhas(pastorA, 'select id from public.igreja_documentos where id = $1', [ata])).length, 1)
      assert.equal((await linhas(secretaria, 'select id from public.igreja_documentos where id = $1', [ata])).length, 1)
      assert.equal((await linhas(ministroA, 'select id from public.igreja_documentos where igreja_id = $1', [igrejaA])).length, 0)
      assert.equal((await linhas(ministroA, 'select id from public.igreja_diretoria where igreja_id = $1', [igrejaA])).length, 0)
      assert.equal((await linhas(ministroA, "select name from storage.objects where bucket_id = 'igrejas'")).length, 0)
    })

    it('quem saiu da igreja (vínculo terminado) volta a ver só o que o site mostra', async () => {
      assert.deepEqual(await fichas(exMinistroA, igrejaA), [])
    })

    it('o associado desligado não vê mais a ficha da igreja', async () => {
      const desligado = await ministro('desligado.a@reuniao.local', 'Desligado da Igreja A Fictício', igrejaA)
      assert.equal((await fichas(desligado, igrejaA)).length, 1)
      await db.query("update public.associados set situacao = 'desligado' where pessoa_id = $1", [pessoa[desligado]])
      assert.deepEqual(await fichas(desligado, igrejaA), [])
    })

    it('quem cadastrou a igreja em análise vê a ficha dela (o "Cadastro da minha igreja")', async () => {
      const [f] = await fichas(pastorNovo, igrejaNova)
      assert.equal(f.cadastro, 'em_analise')
      assert.equal(f.telefone, '94911111111')
      assert.deepEqual(await fichas(ministroB, igrejaNova), [])
    })

    it('a secretaria e a presidência veem todas as fichas, inteiras; a tesouraria não (nenhuma tela dela mostra)', async () => {
      for (const quem of [secretaria, presidencia]) {
        const todas = await fichas(quem)
        for (const id of [igrejaA, igrejaB, igrejaNova, igrejaArquivada]) assert.ok(todas.some((f) => f.id === id), id)
        const [a] = await fichas(quem, igrejaA)
        assert.equal(a.telefone, '94900000000')
      }
      assert.deepEqual(await fichas(tesouraria), [])
      // pelo nome (como nas listas do Financeiro e do Patrimônio), todos continuam vendo
      assert.equal((await linhas<{ nome: string }>(tesouraria, 'select nome from public.igrejas where id = $1', [igrejaA]))[0].nome, 'Igreja A da Reunião (fictícia)')
    })

    it('o visitante (sem login) não lê nada da tabela nem as fichas', async () => {
      await assert.rejects(chamar(null, 'select nome from public.igrejas'), erroComCodigo(SEM_PERMISSAO))
      await assert.rejects(chamar(null, 'select * from public.fichas_das_igrejas(null)'), erroComCodigo(SEM_PERMISSAO))
      await assert.rejects(chamar(null, 'select * from public.igrejas_para_escolher()'), erroComCodigo(SEM_PERMISSAO))
    })

    it('"Quero me associar" e a troca de igreja: a lista para escolher traz só o que o site mostra, sem a em análise nem a arquivada', async () => {
      const lista = await linhas<Record<string, unknown>>(comum, 'select * from public.igrejas_para_escolher()')
      const a = lista.find((i) => i.id === igrejaA)
      assert.deepEqual(a, { id: igrejaA, nome: 'Igreja A da Reunião (fictícia)', sigla: 'IAR', denominacao: 'Denominação da Reunião (fictícia)', bairro: 'Bairro da Reunião (fictício)' })
      assert.equal(lista.some((i) => i.id === igrejaNova), false)
      assert.equal(lista.some((i) => i.id === igrejaArquivada), false)
      // em ordem de nome
      const nomes = lista.map((i) => i.nome as string)
      assert.deepEqual(nomes, [...nomes].sort((x, y) => x.localeCompare(y, 'pt-BR')))
    })

    it('"Minha igreja": quem preside lê a ficha, os documentos e muda o contato como antes', async () => {
      const [f] = await fichas(pastorA, igrejaA)
      assert.equal(f.telefone, '94900000000')
      const mudou = await chamar(pastorA, "update public.igrejas set telefone = '94933333333' where id = $1 returning id", [igrejaA])
      assert.equal(mudou.rows.length, 1)
      assert.equal((await fichas(pastorA, igrejaA))[0].telefone, '94933333333')
      await db.query("update public.igrejas set telefone = '94900000000' where id = $1", [igrejaA])
    })

    it('a validação da credencial pelo QR Code continua mostrando a sigla da igreja', async () => {
      const r = await linhas<{ d: { credenciais: { codigo: string }[] } }>(ministroA, 'select public.dados_credenciais($1::uuid[]) as d', [[pessoa[ministroA]]])
      const codigo = r[0].d.credenciais[0].codigo
      const v = (await linhas<{ v: { situacao: string; igreja: string } }>(null, 'select public.validar_credencial($1) as v', [codigo]))[0].v
      assert.equal(v.situacao, 'valida')
      assert.equal(v.igreja, 'IAR')
    })

    it('a lista pública do site continua com o nome, a sigla, o bairro e a denominação', async () => {
      const site = (await linhas<{ i: Record<string, unknown>[] }>(null, 'select public.igrejas_publicas() as i'))[0].i
      const a = site.find((i) => i.id === igrejaA)
      assert.equal(a?.nome, 'Igreja A da Reunião (fictícia)')
      assert.equal(a?.sigla, 'IAR')
      assert.equal(a?.bairro, 'Bairro da Reunião (fictício)')
      assert.equal(a?.denominacao, 'Denominação da Reunião (fictícia)')
      assert.equal('telefone' in (a ?? {}), false)
    })

    it('a lista dos associados e as pendências da credencial continuam abrindo (a do CNPJ vem certa)', async () => {
      // o ministro lê a própria linha, com o nome da igreja
      const minha = await linhas<{ igreja: string }>(ministroA, 'select igreja from public.vw_associados where pessoa_id = $1', [pessoa[ministroA]])
      assert.equal(minha[0].igreja, 'Igreja A da Reunião (fictícia)')
      const pend = async () =>
        (await linhas<{ pendencias: string[] }>(secretaria, 'select pendencias from public.vw_pendencias_credencial where pessoa_id = $1', [pessoa[ministroB]]))[0].pendencias
      assert.equal((await pend()).includes('Igreja sem CNPJ'), false)
      await db.query('update public.igrejas set cnpj = null where id = $1', [igrejaB])
      assert.equal((await pend()).includes('Igreja sem CNPJ'), true)
      await db.query('update public.igrejas set cnpj = $2 where id = $1', [igrejaB, cnpjFicticio('112223330002')])
      // o próprio ministro também vê as pendências dele
      assert.equal((await linhas(ministroB, 'select pendencias from public.vw_pendencias_credencial where pessoa_id = $1', [pessoa[ministroB]])).length, 1)
    })

    it('o nome da igreja continua chegando nas listas que a mostram junto (o pedido, a troca, o histórico)', async () => {
      const r = await linhas<{ nome: string }>(ministroB, 'select g.nome from public.vinculos_igreja v join public.igrejas g on g.id = v.igreja_id where v.pessoa_id = $1', [pessoa[ministroB]])
      assert.equal(r[0].nome, 'Igreja B da Reunião (fictícia)')
    })
  })

  // -------------------------------------------------------------------
  // 2. S4
  // -------------------------------------------------------------------
  describe('S4: o WhatsApp nasce "não"', () => {
    let termo: string
    before(async () => {
      termo = (await um<{ id: string }>('select id from public.termos_uso where publicado_em is not null and arquivado_em is null order by versao desc limit 1')).id
    })
    const privacidade = async (quem: string) => (await linhas<{ p: { receber_whatsapp: boolean } }>(quem, 'select public.minha_privacidade() as p'))[0].p
    const vistaPelaSecretaria = async (p: string) => (await linhas<{ w: { receber_whatsapp: boolean } }>(secretaria, 'select public.privacidade_de($1) as w', [p]))[0].w

    it('quem nunca escolheu: "não" para a própria pessoa e para a secretaria', async () => {
      const novo = await ministro('nunca@reuniao.local', 'Nunca Escolheu Fictício', igrejaB)
      assert.equal((await privacidade(novo)).receber_whatsapp, false)
      assert.equal((await vistaPelaSecretaria(pessoa[novo])).receber_whatsapp, false)
    })

    it('aceitar o termo sem dizer nada do WhatsApp deixa "não"', async () => {
      const novo = await ministro('aceitou@reuniao.local', 'Aceitou sem Escolher Fictício', igrejaB)
      await chamar(novo, 'select public.aceitar_termo($1, $2, true, null, null)', [termo, 'Celular · Chrome'])
      assert.equal((await privacidade(novo)).receber_whatsapp, false)
      assert.equal((await vistaPelaSecretaria(pessoa[novo])).receber_whatsapp, false)
    })

    it('mudar só os aniversariantes não liga o WhatsApp', async () => {
      const novo = await ministro('aniversario@reuniao.local', 'Só Aniversário Fictício', igrejaB)
      await chamar(novo, 'select public.salvar_privacidade($1::jsonb)', [JSON.stringify({ aparecer_aniversariantes: true })])
      assert.equal((await privacidade(novo)).receber_whatsapp, false)
    })

    it('quem liga recebe; quem desliga não', async () => {
      const novo = await ministro('ligou@reuniao.local', 'Ligou o WhatsApp Fictício', igrejaB)
      await chamar(novo, 'select public.aceitar_termo($1, $2, true, true, false)', [termo, 'Celular · Chrome'])
      assert.equal((await privacidade(novo)).receber_whatsapp, true)
      await chamar(novo, 'select public.salvar_privacidade($1::jsonb)', [JSON.stringify({ receber_whatsapp: false })])
      assert.equal((await vistaPelaSecretaria(pessoa[novo])).receber_whatsapp, false)
    })

    it('ao aceitar a versão nova sem mexer no opcional (a tela manda vazio), cada um fica com a escolha que tinha', async () => {
      const ligou = await ministro('versao-nova-sim@reuniao.local', 'Ligou e Aceita a Nova Fictício', igrejaB)
      const desligou = await ministro('versao-nova-nao@reuniao.local', 'Desligou e Aceita a Nova Fictício', igrejaB)
      await chamar(ligou, 'select public.aceitar_termo($1, $2, true, true, true)', [termo, 'Celular · Chrome'])
      await chamar(desligou, 'select public.aceitar_termo($1, $2, true, false, false)', [termo, 'Celular · Chrome'])
      const nova = (
        await linhas<{ id: string }>(
          secretaria,
          "select public.salvar_rascunho_termo(jsonb_build_object('vale_a_partir', current_date + 10, 'mudancas', jsonb_build_array('Uma mudança fictícia do termo.'))) as id",
        )
      )[0].id
      await chamar(secretaria, 'select public.publicar_termo($1)', [nova])
      await chamar(ligou, 'select public.aceitar_termo($1, $2, true, null, null)', [nova, 'Celular · Chrome'])
      await chamar(desligou, 'select public.aceitar_termo($1, $2, true, null, null)', [nova, 'Celular · Chrome'])
      const p = await linhas<{ p: { receber_whatsapp: boolean; aparecer_aniversariantes: boolean } }>(ligou, 'select public.minha_privacidade() as p')
      assert.deepEqual([p[0].p.receber_whatsapp, p[0].p.aparecer_aniversariantes], [true, true])
      assert.equal((await privacidade(desligou)).receber_whatsapp, false)
    })
  })

  // -------------------------------------------------------------------
  // 3. A conferência dos documentos
  // -------------------------------------------------------------------
  describe('a conferência dos documentos (decisão de 07/12/2026)', () => {
    let dupla: string
    let igrejaDupla: string

    before(async () => {
      // como o presidente do COMEP: tem a Presidência e preside a própria igreja
      igrejaDupla = await igreja('Igreja da Presidência (fictícia)', 'IPR', '112223330005')
      dupla = await ministro('dupla@reuniao.local', 'Presidência e Presidente de Igreja Fictício', igrejaDupla, true)
      await darPerfil(db, dupla, 'presidencia')
    })

    it('lançado pela ficha da igreja, o documento da igreja que ela preside entra já conferido, com o motivo', async () => {
      const id = await enviar(dupla, igrejaDupla, { tipo: 'estatuto', pela_secretaria: true, partes: [{ caminho: await arquivo(dupla, igrejaDupla) }] })
      const d = await documento(id)
      assert.equal(d.situacao, 'conferido')
      assert.equal(d.enviado_por, pessoa[dupla])
      assert.equal(d.conferido_por, pessoa[dupla])
      assert.equal(d.canal, 'igrejas')
      assert.equal(d.motivo_conferencia, MOTIVO_LANCADO)
    })

    it('a auditoria registra quem lançou e conferiu, com o motivo', async () => {
      const id = await enviar(dupla, igrejaDupla, { tipo: 'outro', descricao: 'Ata de fundação', pela_secretaria: true, partes: [{ caminho: await arquivo(dupla, igrejaDupla) }] })
      const a = await um<{ usuario_id: string; d: Record<string, unknown> }>(
        "select usuario_id, dados_depois as d from public.auditoria where tabela = 'igreja_documentos' and registro_id = $1 and operacao = 'INSERT'",
        [id],
      )
      assert.equal(a.usuario_id, dupla)
      assert.equal(a.d.enviado_por, pessoa[dupla])
      assert.equal(a.d.conferido_por, pessoa[dupla])
      assert.equal(a.d.situacao, 'conferido')
      assert.equal(a.d.motivo_conferencia, MOTIVO_LANCADO)
    })

    it('pela Minha igreja (o portal), o mesmo documento espera a conferência de outra pessoa', async () => {
      const id = await enviar(dupla, igrejaDupla, {
        tipo: 'cartao_cnpj',
        natureza: 'organizacao_religiosa',
        pela_secretaria: false,
        partes: [{ caminho: await arquivo(dupla, igrejaDupla) }],
      })
      const d = await documento(id)
      assert.equal(d.situacao, 'pendente')
      assert.equal(d.canal, 'portal')
      assert.equal(d.motivo_conferencia, null)
      await assert.rejects(conferir(dupla, id), erroComCodigo(SEM_PERMISSAO))
      await conferir(secretaria, id)
      assert.equal((await documento(id)).conferido_por, await pessoaDe(secretaria))
    })

    it('o presidente da igreja sem perfil da secretaria ou da presidência não lança pela ficha', async () => {
      await assert.rejects(
        enviar(pastorA, igrejaA, { tipo: 'estatuto', pela_secretaria: true, partes: [{ caminho: await arquivo(pastorA, igrejaA) }] }),
        erroComCodigo(SEM_PERMISSAO),
      )
      const id = await enviar(pastorA, igrejaA, { tipo: 'estatuto', pela_secretaria: false, partes: [{ caminho: await arquivo(pastorA, igrejaA) }] })
      assert.equal((await documento(id)).situacao, 'pendente')
      await assert.rejects(conferir(pastorA, id), erroComCodigo(SEM_PERMISSAO))
    })

    it('pela Minha igreja, nem quem é da secretaria lança já conferido', async () => {
      const id = await enviar(secretaria, igrejaB, { tipo: 'estatuto', pela_secretaria: false, partes: [{ caminho: await arquivo(secretaria, igrejaB) }] })
      const d = await documento(id)
      assert.equal(d.situacao, 'pendente')
      assert.equal(d.canal, 'portal')
      await assert.rejects(conferir(secretaria, id), erroComCodigo(SEM_PERMISSAO))
    })

    it('sem dizer o caminho (a tela de antes de 07/12/2026, enquanto o site não troca), vale a regra de antes', async () => {
      // a secretaria que não preside: já conferido, sem o caminho gravado
      const daSecretaria = await enviar(secretaria, igrejaB, { tipo: 'estatuto', partes: [{ caminho: await arquivo(secretaria, igrejaB) }] })
      const s = await documento(daSecretaria)
      assert.equal(s.situacao, 'conferido')
      assert.equal(s.canal, null)
      // quem preside a igreja: espera, como antes; e, sem o caminho gravado, ela mesma pode resolver depois
      const daDupla = await enviar(dupla, igrejaDupla, { tipo: 'estatuto', partes: [{ caminho: await arquivo(dupla, igrejaDupla) }] })
      const d = await documento(daDupla)
      assert.equal(d.situacao, 'pendente')
      assert.equal(d.canal, null)
      await conferir(dupla, daDupla)
      assert.equal((await documento(daDupla)).conferido_por, pessoa[dupla])
      // o presidente da igreja sem perfil: espera, como antes
      const doPastor = await enviar(pastorA, igrejaA, { tipo: 'estatuto', partes: [{ caminho: await arquivo(pastorA, igrejaA) }] })
      assert.equal((await documento(doPastor)).situacao, 'pendente')
      await assert.rejects(conferir(pastorA, doPastor), erroComCodigo(SEM_PERMISSAO))
    })

    it('a secretaria que não preside a igreja: pela ficha, já conferido, com o motivo', async () => {
      const id = await enviar(secretaria, igrejaB, { tipo: 'estatuto', pela_secretaria: true, partes: [{ caminho: await arquivo(secretaria, igrejaB) }] })
      const d = await documento(id)
      assert.equal(d.situacao, 'conferido')
      assert.equal(d.motivo_conferencia, MOTIVO_LANCADO)
    })

    it('a igreja em análise que a própria pessoa cadastrou continua esperando outra pessoa', async () => {
      // (o último teste com ele: aqui ele passa a ser também da secretaria)
      await darPerfil(db, pastorNovo, 'secretaria')
      const id = await enviar(pastorNovo, igrejaNova, { tipo: 'estatuto', pela_secretaria: true, partes: [{ caminho: await arquivo(pastorNovo, igrejaNova) }] })
      const d = await documento(id)
      assert.equal(d.situacao, 'pendente')
      assert.equal(d.canal, 'igrejas')
      await assert.rejects(conferir(pastorNovo, id), erroComCodigo(SEM_PERMISSAO))
      // sem dizer o caminho (a tela de antes): também espera, e o "sem canal gravado" não deixa ele conferir o próprio
      const semCaminho = await enviar(pastorNovo, igrejaNova, { tipo: 'outro', descricao: 'Regimento interno', partes: [{ caminho: await arquivo(pastorNovo, igrejaNova) }] })
      const s = await documento(semCaminho)
      assert.equal(s.situacao, 'pendente')
      assert.equal(s.canal, null)
      await assert.rejects(conferir(pastorNovo, semCaminho), erroComCodigo(SEM_PERMISSAO))
    })

    it('o envio com o "pela ficha" num formato estranho é recusado', async () => {
      await assert.rejects(
        enviar(secretaria, igrejaB, { tipo: 'estatuto', pela_secretaria: 'talvez', partes: [{ caminho: await arquivo(secretaria, igrejaB) }] }),
        erroComCodigo(BLOQUEADO_PELO_BANCO),
      )
      // só sim ou não: o número e o texto "true" também não valem
      for (const estranho of [1, 'true']) {
        await assert.rejects(
          enviar(secretaria, igrejaB, { tipo: 'estatuto', pela_secretaria: estranho, partes: [{ caminho: await arquivo(secretaria, igrejaB) }] }),
          erroComCodigo(BLOQUEADO_PELO_BANCO),
        )
      }
    })
  })
})

// -----------------------------------------------------------------------
// O que já estava gravado quando a migração chega
// -----------------------------------------------------------------------
describe('Antes da reunião — o que já existia na produção', () => {
  // Decisão do presidente (07/12/2026, B3 do portão): o "sim" do WhatsApp gravado antes nasceu marcado na tela (ou pelo
  // padrão da coluna) e não vale como consentimento. A migração o volta a "não" e a pessoa escolhe de novo, com a opção
  // desmarcada. Nada se apaga: a auditoria guarda o antes. Os aniversariantes sempre nasceram "não": ficam como estão.
  it('o WhatsApp: o "sim" gravado antes volta a "não" (a pessoa escolhe de novo); o "não" e os aniversariantes ficam', async () => {
    const db = await criarBanco({ antesDe: MIGRACAO })
    const um = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]
    const termo = (await um<{ id: string }>('select id from public.termos_uso where publicado_em is not null and arquivado_em is null order by versao desc limit 1')).id
    const aceitouSemMexer = await criarUsuario(db, 'aceitou@antes.local', 'Aceitou com o Sim Marcado Fictício')
    const ligou = await criarUsuario(db, 'ligou@antes.local', 'Ligou na Privacidade Fictício')
    const soAniversario = await criarUsuario(db, 'aniversario@antes.local', 'Só os Aniversariantes Fictício')
    const escolheuNao = await criarUsuario(db, 'nao@antes.local', 'Escolheu Não Fictício')
    // a tela antiga mandava o WhatsApp já marcado
    await como(db, aceitouSemMexer, () => db.query("select public.aceitar_termo($1, 'Celular · Chrome', true, true, false)", [termo]))
    await como(db, ligou, () => db.query('select public.salvar_privacidade($1::jsonb)', [JSON.stringify({ receber_whatsapp: true })]))
    // só os aniversariantes: a linha nasceu com o padrão da coluna ("sim" no WhatsApp)
    await como(db, soAniversario, () => db.query('select public.salvar_privacidade($1::jsonb)', [JSON.stringify({ aparecer_aniversariantes: true })]))
    await como(db, escolheuNao, () => db.query('select public.salvar_privacidade($1::jsonb)', [JSON.stringify({ receber_whatsapp: false })]))
    const escolhas = async () =>
      (await db.query<{ pessoa_id: string; receber_whatsapp: boolean; aparecer_aniversariantes: boolean; atualizado_em: string }>(
        'select e.pessoa_id, p.usuario_id, e.receber_whatsapp, e.aparecer_aniversariantes, e.atualizado_em from public.privacidade_escolhas e join public.pessoas p on p.id = e.pessoa_id where e.arquivado_em is null order by p.nome',
      )).rows as { usuario_id: string; pessoa_id: string; receber_whatsapp: boolean; aparecer_aniversariantes: boolean; atualizado_em: string }[]
    const antes = await escolhas()
    assert.deepEqual(antes.map((e) => e.receber_whatsapp), [true, false, true, true])
    // na auditoria, as mudanças do WhatsApp de "sim" para "não" (a linha do "não" já tem uma: nasceu "sim" e mudou)
    const desligadas = async () =>
      (await um<{ n: number }>(
        "select count(*)::int as n from public.auditoria where tabela = 'privacidade_escolhas' and operacao = 'UPDATE' and (dados_antes ->> 'receber_whatsapp')::boolean and not (dados_depois ->> 'receber_whatsapp')::boolean",
      )).n
    const desligadasAntes = await desligadas()

    await aplicarMigracao(db, MIGRACAO)

    const depois = await escolhas()
    // nenhuma linha some; todos ficam com "não" no WhatsApp; os aniversariantes não mudam
    assert.deepEqual(depois.map((e) => e.pessoa_id), antes.map((e) => e.pessoa_id))
    assert.deepEqual(depois.map((e) => e.receber_whatsapp), [false, false, false, false])
    assert.deepEqual(depois.map((e) => e.aparecer_aniversariantes), antes.map((e) => e.aparecer_aniversariantes))
    // quem já tinha "não" não é tocado
    const nao = (lista: typeof antes) => lista.find((e) => e.usuario_id === escolheuNao)
    assert.deepEqual(nao(depois)?.atualizado_em, nao(antes)?.atualizado_em)
    // a auditoria guarda o "sim" de antes de cada um dos três
    assert.equal((await desligadas()) - desligadasAntes, 3)
    // o padrão da coluna passa a ser "não"
    const padrao = await db.query<{ d: string }>(
      "select column_default as d from information_schema.columns where table_schema = 'public' and table_name = 'privacidade_escolhas' and column_name = 'receber_whatsapp'",
    )
    assert.equal(padrao.rows[0].d, 'false')
    // a pessoa vê a mudança em Meu perfil › Privacidade, "Quem mexeu nos meus dados" (reconferência, R-4): "O sistema
    // mudou as suas escolhas"; quem já tinha "não" não vê mudança nenhuma
    type Item = { tipo: string; o_que?: string; operacao?: string; quem: string; proprio?: boolean }
    const escolhasNoHistorico = async (usuario: string) =>
      ((await como(db, usuario, () => db.query<{ h: Item[] | null }>('select public.historico_dos_meus_dados() as h'))).rows[0].h ?? []).filter(
        (i) => i.tipo === 'outro' && i.o_que === 'privacidade_escolhas',
      )
    const doSistema = (itens: Item[]) => itens.filter((i) => i.quem === 'O sistema' && i.operacao === 'UPDATE' && i.proprio === false)
    for (const usuario of [aceitouSemMexer, ligou, soAniversario]) assert.equal(doSistema(await escolhasNoHistorico(usuario)).length, 1)
    assert.equal(doSistema(await escolhasNoHistorico(escolheuNao)).length, 0)
    // a pessoa liga de novo, de forma ativa, e vale "sim" (no histórico, "Você mudou")
    await como(db, ligou, () => db.query('select public.salvar_privacidade($1::jsonb)', [JSON.stringify({ receber_whatsapp: true })]))
    const p = await como(db, ligou, () => db.query<{ p: { receber_whatsapp: boolean } }>('select public.minha_privacidade() as p'))
    assert.equal(p.rows[0].p.receber_whatsapp, true)
    assert.ok((await escolhasNoHistorico(ligou)).some((i) => i.proprio === true && i.operacao === 'UPDATE'))
  })

  it('o documento mandado antes por quem é da presidência e preside a igreja: ele mesmo resolve, com o motivo', async () => {
    const db = await criarBanco({ antesDe: MIGRACAO })
    const um = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]
    const denominacao = (await um<{ id: string }>("insert into public.denominacoes (nome) values ('Denominação Antiga (fictícia)') returning id")).id
    const igreja = (await um<{ id: string }>("insert into public.igrejas (nome, denominacao_id) values ('Igreja Antiga da Presidência (fictícia)', $1) returning id", [denominacao])).id
    const dupla = await criarUsuario(db, 'dupla@antes.local', 'Presidência Antiga Fictícia')
    const p = (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [dupla])).id
    await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [p])
    await db.query('insert into public.vinculos_igreja (pessoa_id, igreja_id, pastor_presidente) values ($1, $2, true)', [p, igreja])
    await darPerfil(db, dupla, 'presidencia')
    const caminho = `${igreja}/antigo-1.pdf`
    const id = await como(db, dupla, async () => {
      await db.query("insert into storage.objects (bucket_id, name) values ('igrejas', $1)", [caminho])
      return (await db.query<{ id: string }>('select public.enviar_documento_igreja($1, $2::jsonb) as id', [igreja, JSON.stringify({ tipo: 'estatuto', partes: [{ caminho }] })])).rows[0].id
    })
    assert.equal((await um<{ s: string }>('select situacao::text as s from public.igreja_documentos where id = $1', [id])).s, 'pendente')
    // antes da correção: travado (ninguém mais tem o perfil)
    await assert.rejects(como(db, dupla, () => db.query('select public.conferir_documento_igreja($1, true, null)', [id])), erroComCodigo(SEM_PERMISSAO))
    await aplicarMigracao(db, MIGRACAO)
    const d = await um<{ canal: string | null }>('select canal from public.igreja_documentos where id = $1', [id])
    assert.equal(d.canal, null, 'o de antes não tem a tela gravada')
    await como(db, dupla, () => db.query('select public.conferir_documento_igreja($1, true, null)', [id]))
    const depois = await um<{ situacao: string; conferido_por: string; motivo_conferencia: string }>(
      'select situacao::text, conferido_por, motivo_conferencia from public.igreja_documentos where id = $1',
      [id],
    )
    assert.equal(depois.situacao, 'conferido')
    assert.equal(depois.conferido_por, p)
    assert.match(depois.motivo_conferencia, /antes de 07\/12\/2026/)
  })
})

// -----------------------------------------------------------------------
// O caso real do presidente (portão de 07/12/2026, A1): ele tem Ministro, Presidente de igreja e Presidência, preside a
// própria igreja (cadastrada pela secretaria, ativa) e mandou ANTES da migração os 4 documentos pela tela antiga (sem o
// caminho). Antes: ninguém confere (ele é o único da presidência). Depois: ele confere os 4 sozinho, a diretoria passa
// a valer e as pendências zeram; na igreja suspensa (S7-01), ela volta a regular.
// -----------------------------------------------------------------------
describe('Antes da reunião — o caso real do presidente (os 4 documentos de antes)', () => {
  const MOTIVO_DE_ANTES = 'Lançado pela secretaria/presidência pela tela de antes de 07/12/2026; conferido por quem lançou.'
  type Situacao = { situacao: string; pendencias: string[]; vencidos: string[]; alvara_ate: string | null; mandato_ate: string | null }

  async function cenario(suspensa: boolean) {
    const db = await criarBanco({ antesDe: MIGRACAO })
    const um = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]
    const dia = async (dias: number) => (await um<{ d: string }>('select (current_date + $1::int)::text as d', [dias])).d
    const situacao = async (igreja: string) => (await um<{ s: Situacao }>('select interno.situacao_igreja($1) as s', [igreja])).s
    if (suspensa) await db.query('update public.config_igrejas set dias_tolerancia_alvara = 0')
    const denominacao = (await um<{ id: string }>("insert into public.denominacoes (nome) values ('Denominação do Presidente (fictícia)') returning id")).id
    const secretaria = await criarUsuario(db, 'secretaria@presidente.local', 'Secretaria do Caso Real Fictícia')
    await darPerfil(db, secretaria, 'secretaria')
    // a igreja dele foi cadastrada pela secretaria (com registro), como na produção
    const igreja = await como(db, secretaria, async () =>
      (await db.query<{ id: string }>('select public.cadastrar_igreja($1::jsonb) as id', [
        JSON.stringify({ nome: 'Igreja do Presidente (fictícia)', denominacao_id: denominacao, cnpj: cnpjFicticio('112223330007'), natureza_juridica: 'organizacao_religiosa' }),
      ])).rows[0].id,
    )
    await db.query('update public.igrejas set ativada_em = current_date - $2::int where id = $1', [igreja, suspensa ? 400 : 3])
    const presidente = await criarUsuario(db, 'presidente@presidente.local', 'Presidente do Caso Real Fictício')
    const p = (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [presidente])).id
    await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [p])
    await db.query('insert into public.vinculos_igreja (pessoa_id, igreja_id, pastor_presidente) values ($1, $2, true)', [p, igreja])
    await darPerfil(db, presidente, 'presidencia')
    const perfis = (await db.query<{ perfil: string }>('select perfil::text from public.perfis_acesso where pessoa_id = $1 and arquivado_em is null order by 1', [p])).rows
    assert.deepEqual(perfis.map((r) => r.perfil), ['ministro', 'presidencia', 'presidente_igreja'])
    assert.equal((await situacao(igreja)).situacao, suspensa ? 'suspensa' : 'regular')

    // ANTES da migração: ele manda os 4 pela tela antiga (sem dizer o caminho)
    let n = 0
    const enviar = (dados: Record<string, unknown>) =>
      como(db, presidente, async () => {
        const caminho = `${igreja}/presidente-${++n}.pdf`
        await db.query("insert into storage.objects (bucket_id, name) values ('igrejas', $1)", [caminho])
        return (await db.query<{ id: string }>('select public.enviar_documento_igreja($1, $2::jsonb) as id', [igreja, JSON.stringify({ ...dados, partes: [{ caminho }] })])).rows[0].id
      })
    const conferir = (id: string) => como(db, presidente, () => db.query('select public.conferir_documento_igreja($1, true, $2)', [id, '']))
    const docs = {
      estatuto: await enviar({ tipo: 'estatuto' }),
      cartao_cnpj: await enviar({ tipo: 'cartao_cnpj', natureza: 'organizacao_religiosa' }),
      alvara: await enviar({ tipo: 'alvara', valido_de: await dia(-30), valido_ate: await dia(300) }),
      ata_diretoria: await enviar({
        tipo: 'ata_diretoria',
        diretoria: [
          { cargo: 'Presidente', pessoa_id: p, inicio: await dia(-200), fim: await dia(1000) },
          { cargo: 'Secretário', nome: 'Secretário Fictício da Silva', inicio: await dia(-200), fim: await dia(1000) },
        ],
      }),
    }
    for (const id of Object.values(docs)) await assert.rejects(conferir(id), erroComCodigo(SEM_PERMISSAO))

    await aplicarMigracao(db, MIGRACAO)

    // DEPOIS: os 4 continuam pendentes, sem o caminho gravado, e ele os confere sozinho (motivo vazio, como a tela manda)
    const situacaoDos = async () =>
      (await db.query<{ tipo: string; situacao: string; canal: string | null; dele: boolean; motivo_conferencia: string | null }>(
        'select tipo::text, situacao::text, canal, conferido_por is not distinct from enviado_por as dele, motivo_conferencia from public.igreja_documentos where igreja_id = $1 and arquivado_em is null order by 1',
        [igreja],
      )).rows
    assert.deepEqual((await situacaoDos()).map((d) => [d.tipo, d.situacao, d.canal]), [
      ['alvara', 'pendente', null],
      ['ata_diretoria', 'pendente', null],
      ['cartao_cnpj', 'pendente', null],
      ['estatuto', 'pendente', null],
    ])
    assert.equal((await db.query('select 1 from interno.diretoria_que_vale($1)', [igreja])).rows.length, 0)
    for (const id of Object.values(docs)) await conferir(id)
    for (const d of await situacaoDos()) {
      assert.equal(d.situacao, 'conferido', d.tipo)
      assert.equal(d.dele, true, d.tipo)
      assert.equal(d.motivo_conferencia, MOTIVO_DE_ANTES, d.tipo)
    }
    // a auditoria tem as 4 conferências dele, com o motivo
    const auditoria = (await db.query<{ usuario_id: string; motivo: string }>(
      "select usuario_id, dados_depois ->> 'motivo_conferencia' as motivo from public.auditoria where tabela = 'igreja_documentos' and operacao = 'UPDATE' and registro_id::text = any($1::text[]) and dados_depois ->> 'situacao' = 'conferido'",
      [Object.values(docs)],
    )).rows
    assert.equal(auditoria.length, 4)
    assert.ok(auditoria.every((a) => a.usuario_id === presidente && a.motivo === MOTIVO_DE_ANTES))
    // a diretoria da ata passa a valer, e as pendências da igreja zeram
    const diretoria = (await db.query<{ cargo: string }>('select cargo from interno.diretoria_que_vale($1) order by ordem', [igreja])).rows
    assert.deepEqual(diretoria.map((d) => d.cargo), ['Presidente', 'Secretário'])
    const s = await situacao(igreja)
    assert.equal(s.situacao, 'regular')
    assert.deepEqual([s.pendencias, s.vencidos], [[], []])
    assert.ok(s.alvara_ate && s.mandato_ate)
    // o que ele manda agora pela Minha igreja continua esperando outra pessoa
    const novo = await enviar({ tipo: 'outro', descricao: 'Regimento fictício', pela_secretaria: false })
    await assert.rejects(conferir(novo), erroComCodigo(SEM_PERMISSAO))
  }

  it('a igreja ativa (dentro do prazo, como na produção): ele confere os 4, a diretoria vale e as pendências zeram', async () => {
    await cenario(false)
  })

  it('a igreja suspensa (S7-01, sem nenhum documento conferido): ele confere os 4 e ela volta a regular', async () => {
    await cenario(true)
  })
})
