// O ministro "em regularização" (rodada 38, aprovada pelo presidente em 27/11/2026; substitui a regra de 18/11 de que
// a aprovação exige a igreja cadastrada):
//   - na carga inicial, o ministro cuja igreja não está no sistema é APROVADO assim mesmo, com a igreja que ele
//     escreveu, e fica "a ligar", com prazo até a próxima AGO (28/04/2027; a presidência muda a data). Passado o
//     prazo, nada automático: a secretaria vê "prazo vencido";
//   - a marca "Eu presido esta igreja" fica guardada e é confirmada ao ligar a igreja;
//   - a secretaria liga o ministro à igreja depois (ligar_ministro_a_igreja, usada pela tela 9.23 da frente da Igreja);
//   - o pedido pode ir sem o documento do título (fica "com pendência" e a aprovação espera) e sem a foto (a aprovação
//     não espera: ele manda a foto depois, pelo Meu perfil).
// "Mandar para a AGO" (depois da carga inicial) continua exigindo a igreja cadastrada.
// Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

const BLOQUEADO_PELO_BANCO = 'P0001'
const SEM_PERMISSAO = '42501'
const ITENS = ['dados_pessoais', 'igreja_titulo', 'foto', 'comprovante']
const IGREJA_ESCRITA = 'Igreja Missão Rio Verde (fictícia)'

type ALigar = {
  pessoa_id: string
  nome: string
  numero_registro: number
  igreja_informada: string
  pastor_presidente: boolean
  funcao: string | null
  prazo: string
  prazo_vencido: boolean
}

describe('O ministro em regularização: aprovado com a igreja escrita (27/11/2026)', () => {
  let db: PGlite
  let secretaria: string
  let presidencia: string
  let tesouraria: string
  let evangelista: string
  let igreja: string

  const chamar = (quem: string | null, sql: string, params: unknown[] = []) => como(db, quem, () => db.query(sql, params))
  const pessoaDe = async (usuario: string) =>
    (await db.query<{ id: string }>('select id from public.pessoas where usuario_id = $1', [usuario])).rows[0].id
  const novaIgreja = async (nome: string, cadastro = 'completo', cadastradaPor: string | null = null) =>
    (
      await db.query<{ id: string }>('insert into public.igrejas (nome, cadastro, cadastrada_por) values ($1, $2, $3) returning id', [
        nome,
        cadastro,
        cadastradaPor,
      ])
    ).rows[0].id
  const rejeitaCom = (codigo: string, texto: RegExp) => (e: unknown) => erroComCodigo(codigo)(e) && texto.test((e as Error).message)

  type Pedido = {
    igrejaDoPedido?: string | null
    igrejaEscrita?: string | null
    presidente?: boolean
    foto?: boolean
    documento?: boolean
  }
  /** Um candidato novo e o pedido dele (título Evangelista). */
  async function pedidoDe(apelido: string, { igrejaDoPedido = null, igrejaEscrita = IGREJA_ESCRITA, presidente = false, foto = true, documento = true }: Pedido = {}) {
    const usuario = await criarUsuario(db, `${apelido}@teste.local`, `Candidato ${apelido}`)
    const pessoa = await pessoaDe(usuario)
    const r = await chamar(
      usuario,
      `insert into public.pedidos_associacao (pessoa_id, titulo_id, igreja_id, igreja_informada, funcao, pastor_presidente,
         foto_caminho, comprovante_caminho, declara_principios_fe, declara_estatuto, consente_lgpd)
       values ($1, $2, $3, $4, 'Pastor', $5, $6, $7, true, true, true) returning id, situacao, mensagem_pendencia`,
      [
        pessoa,
        evangelista,
        igrejaDoPedido,
        igrejaDoPedido ? null : igrejaEscrita,
        presidente,
        foto ? `pessoas/${pessoa}/foto-1.jpg` : null,
        documento ? `pessoas/${pessoa}/comprovante-1.pdf` : null,
      ],
    )
    const linha = r.rows[0] as { id: string; situacao: string; mensagem_pendencia: string | null }
    return { usuario, pessoa, pedido: linha.id, situacao: linha.situacao, mensagem: linha.mensagem_pendencia }
  }
  const aprovarNaCarga = async (quem: string | null, pedido: string, igrejaEscolhida: string | null = null) =>
    (await chamar(quem, 'select public.aprovar_na_carga_inicial($1, $2) as numero', [pedido, igrejaEscolhida])).rows[0] as { numero: number }
  const ligar = (quem: string | null, pessoa: string, igrejaId: string, confirmarPresidente = true) =>
    chamar(quem, 'select public.ligar_ministro_a_igreja($1, $2, $3)', [pessoa, igrejaId, confirmarPresidente])
  const aLigar = async (quem: string | null) =>
    (await como(db, quem, () => db.query<ALigar>("select *, to_char(prazo, 'YYYY-MM-DD') as prazo from public.vw_ministros_a_ligar order by nome"))).rows
  const vinculoDe = async (pessoa: string) =>
    (
      await db.query<{ igreja_id: string; funcao: string | null; pastor_presidente: boolean }>(
        'select igreja_id, funcao, pastor_presidente from public.vinculos_igreja where pessoa_id = $1 and fim is null and arquivado_em is null',
        [pessoa],
      )
    ).rows
  const numeros = async () => (await db.query<{ n: number }>('select count(*)::int as n from public.associados')).rows[0].n
  const prazo = async () =>
    (await db.query<{ d: string }>("select to_char(prazo_ligar_igreja, 'YYYY-MM-DD') as d from public.config_carga_inicial")).rows[0].d

  before(async () => {
    db = await criarBanco()
    secretaria = await criarUsuario(db, 'secretaria@teste.local', 'Secretária de Teste')
    presidencia = await criarUsuario(db, 'presidencia@teste.local', 'Presidência de Teste')
    tesouraria = await criarUsuario(db, 'tesouraria@teste.local', 'Tesouraria de Teste')
    await darPerfil(db, secretaria, 'secretaria')
    await darPerfil(db, presidencia, 'presidencia')
    await darPerfil(db, tesouraria, 'tesouraria')
    evangelista = (await db.query<{ id: string }>("select id from public.titulos_ministeriais where nome = 'Evangelista'")).rows[0].id
    igreja = await novaIgreja('Igreja Fictícia Cadastrada')
    await db.query("update public.config_carga_inicial set termina_em = '2999-12-31'")
    // O prazo nasce em 28/04/2027 (o "nasce em" confere o padrão da migração). Aqui ele fica no futuro, para o "prazo
    // vencido" não depender do dia em que o teste roda: com 28/04/2027, ele falhava a partir de 29/04/2027.
    await db.query("update public.config_carga_inicial set prazo_ligar_igreja = '2999-04-28'")
  })

  describe('a aprovação na carga inicial com a igreja escrita', () => {
    it('aprova: o associado nasce sem vínculo, com a igreja escrita e a marca de presidente guardadas', async () => {
      const m = await pedidoDe('escrita', { presidente: true })
      assert.equal(m.situacao, 'enviado')
      const { numero } = await aprovarNaCarga(secretaria, m.pedido)
      assert.ok(numero > 0)

      const associado = await db.query<{ forma_admissao: string; situacao: string }>(
        'select forma_admissao, situacao from public.associados where pessoa_id = $1',
        [m.pessoa],
      )
      assert.deepEqual(associado.rows, [{ forma_admissao: 'cadastro_inicial', situacao: 'ativo' }])
      assert.deepEqual(await vinculoDe(m.pessoa), [], 'sem igreja no sistema, ainda sem vínculo')
      const pedido = await db.query<{ situacao: string; igreja_id: string | null }>(
        'select situacao, igreja_id from public.pedidos_associacao where id = $1',
        [m.pedido],
      )
      assert.deepEqual(pedido.rows[0], { situacao: 'aprovado', igreja_id: null })

      const lista = await aLigar(secretaria)
      assert.deepEqual(
        lista.map((l) => [l.pessoa_id, l.numero_registro, l.igreja_informada, l.pastor_presidente, l.funcao, l.prazo, l.prazo_vencido]),
        [[m.pessoa, numero, IGREJA_ESCRITA, true, 'Pastor', '2999-04-28', false]],
      )
    })

    it('com a igreja escolhida pela secretaria, liga na hora, como antes (e não fica "a ligar")', async () => {
      const m = await pedidoDe('escolhida')
      await aprovarNaCarga(presidencia, m.pedido, igreja)
      assert.deepEqual(await vinculoDe(m.pessoa), [{ igreja_id: igreja, funcao: 'Pastor', pastor_presidente: false }])
      assert.ok(!(await aLigar(secretaria)).some((l) => l.pessoa_id === m.pessoa))
    })

    it('quem vê a lista: a secretaria e a presidência, todos; o ministro, só a própria pendência; os outros, nada', async () => {
      const [primeiro] = await aLigar(secretaria)
      assert.equal((await aLigar(presidencia)).length, (await aLigar(secretaria)).length)
      const usuarioDoPrimeiro = (await db.query<{ usuario_id: string }>('select usuario_id from public.pessoas where id = $1', [primeiro.pessoa_id]))
        .rows[0].usuario_id
      assert.deepEqual(
        (await aLigar(usuarioDoPrimeiro)).map((l) => l.pessoa_id),
        [primeiro.pessoa_id],
      )
      assert.deepEqual(await aLigar(tesouraria), [])
      const outro = await pedidoDe('outro-candidato')
      assert.deepEqual(await aLigar(outro.usuario), [])
      await assert.rejects(aLigar(null), erroComCodigo(SEM_PERMISSAO))
    })

    it('"Mandar para a AGO" continua exigindo a igreja cadastrada, também durante a carga', async () => {
      const m = await pedidoDe('ago-escrita')
      for (const item of ITENS) await chamar(secretaria, 'select public.conferir_item_pedido($1, $2, true, null)', [m.pedido, item])
      await assert.rejects(
        chamar(secretaria, "update public.pedidos_associacao set situacao = 'aguardando_assembleia' where id = $1", [m.pedido]),
        rejeitaCom(BLOQUEADO_PELO_BANCO, /igreja cadastrada/),
      )
    })
  })

  describe('o prazo para se ligar a uma igreja', () => {
    it('nasce em 28/04/2027; quem é do COMEP lê; só a presidência muda', async () => {
      const padrao = await db.query<{ padrao: string }>(
        `select column_default as padrao from information_schema.columns
         where table_schema = 'public' and table_name = 'config_carga_inicial' and column_name = 'prazo_ligar_igreja'`,
      )
      assert.match(padrao.rows[0].padrao, /2027-04-28/)
      const lida = await chamar(tesouraria, 'select prazo_ligar_igreja from public.config_carga_inicial')
      assert.equal(lida.rows.length, 1)
      const antes = await prazo()
      await chamar(secretaria, "update public.config_carga_inicial set prazo_ligar_igreja = '2027-10-27'")
      await chamar(tesouraria, "update public.config_carga_inicial set prazo_ligar_igreja = '2027-10-27'")
      assert.equal(await prazo(), antes, 'a secretaria e a tesouraria não mudam o prazo')
      await chamar(presidencia, "update public.config_carga_inicial set prazo_ligar_igreja = '2027-10-27'")
      assert.equal(await prazo(), '2027-10-27')
      assert.ok((await aLigar(secretaria)).every((l) => l.prazo === '2027-10-27'), 'o prazo novo vale para todos')
      await db.query("update public.config_carga_inicial set prazo_ligar_igreja = '2999-04-28'")
    })

    it('passado o prazo, nada automático: a lista mostra "prazo vencido" e o ministro continua associado', async () => {
      await db.query('update public.config_carga_inicial set prazo_ligar_igreja = current_date - 1')
      const lista = await aLigar(secretaria)
      assert.ok(lista.length > 0 && lista.every((l) => l.prazo_vencido))
      const ativos = await db.query<{ n: number }>(
        "select count(*)::int as n from public.associados a where a.situacao = 'ativo' and a.pessoa_id = any ($1::uuid[])",
        [lista.map((l) => l.pessoa_id)],
      )
      assert.equal(ativos.rows[0].n, lista.length)
      await db.query("update public.config_carga_inicial set prazo_ligar_igreja = '2999-04-28'")
      assert.ok((await aLigar(secretaria)).every((l) => !l.prazo_vencido))
    })
  })

  describe('ligar o ministro a uma igreja (a tela 9.23)', () => {
    it('só a secretaria e a presidência ligam; para os outros, a mesma recusa, exista ou não o ministro', async () => {
      const m = await pedidoDe('quem-liga')
      await aprovarNaCarga(secretaria, m.pedido)
      const inexistente = '00000000-0000-4000-8000-000000000000'
      for (const quem of [tesouraria, m.usuario, null])
        for (const pessoa of [m.pessoa, inexistente]) await assert.rejects(ligar(quem, pessoa, igreja), erroComCodigo(SEM_PERMISSAO))
      assert.deepEqual(await vinculoDe(m.pessoa), [])
    })

    it('liga: o vínculo nasce com a função, a pendência sai e o ministro recebe o aviso no sino', async () => {
      const m = await pedidoDe('liga')
      await aprovarNaCarga(secretaria, m.pedido)
      await ligar(presidencia, m.pessoa, igreja)
      assert.deepEqual(await vinculoDe(m.pessoa), [{ igreja_id: igreja, funcao: 'Pastor', pastor_presidente: false }])
      assert.ok(!(await aLigar(secretaria)).some((l) => l.pessoa_id === m.pessoa), 'saiu da lista dos "a ligar"')
      const linha = await db.query<{ igreja_id: string; por_presidencia: boolean; ligado: boolean }>(
        'select igreja_id, ligado_por = $2 as por_presidencia, ligado_em is not null as ligado from public.ministros_a_ligar where pessoa_id = $1',
        [m.pessoa, await pessoaDe(presidencia)],
      )
      assert.deepEqual(linha.rows, [{ igreja_id: igreja, por_presidencia: true, ligado: true }], 'fica o registro de quem ligou')
      // os avisos do pedido: o da aprovação, de antes (aviso_da_aprovacao.test.ts), e um só da ligação
      const avisos = await db.query<{ chave: string; texto: string }>(
        "select chave, texto from public.notificacoes where pessoa_id = $1 and tipo = 'pedido' order by chave",
        [m.pessoa],
      )
      assert.deepEqual(
        avisos.rows.map((a) => a.chave.replace(/^(igreja-ligada|pedido):[^:]+/, '$1:<id>')),
        ['igreja-ligada:<id>', 'pedido:<id>:aprovado'],
      )
      assert.match(avisos.rows[0].texto, /Igreja Fictícia Cadastrada/)

      // ligar de novo: ele não está mais esperando
      await assert.rejects(ligar(secretaria, m.pessoa, igreja), rejeitaCom(BLOQUEADO_PELO_BANCO, /não está esperando/))
    })

    it('o ministro lê o próprio vínculo em vigor, e só o dele: nenhum enquanto espera, um depois de ligado (o convite do Início)', async () => {
      const m = await pedidoDe('le-o-vinculo')
      await aprovarNaCarga(secretaria, m.pedido)
      // a consulta do Início (jaTemIgreja, src/dados/igrejas.ts), com o login do próprio ministro
      const emVigor = async (quem: string) =>
        (await chamar(quem, 'select igreja_id from public.vinculos_igreja where pessoa_id = $1 and fim is null and arquivado_em is null', [m.pessoa])).rows
      assert.deepEqual(await emVigor(m.usuario), [], 'com a igreja só escrita no pedido, não há vínculo')
      await ligar(secretaria, m.pessoa, igreja)
      assert.deepEqual(await emVigor(m.usuario), [{ igreja_id: igreja }])
      const colega = await pedidoDe('le-o-do-colega')
      await aprovarNaCarga(secretaria, colega.pedido)
      assert.deepEqual(await emVigor(colega.usuario), [], 'o do colega, não')
    })

    it('a igreja precisa existir e já ter sido conferida; quem não espera ligação dá a mesma mensagem, exista ou não', async () => {
      const m = await pedidoDe('igreja-errada')
      await aprovarNaCarga(secretaria, m.pedido)
      const emAnalise = await novaIgreja('Igreja Fictícia em Análise', 'em_analise', await pessoaDe(secretaria))
      await assert.rejects(ligar(secretaria, m.pessoa, emAnalise), rejeitaCom(BLOQUEADO_PELO_BANCO, /em análise/))
      await assert.rejects(
        ligar(secretaria, m.pessoa, '00000000-0000-4000-8000-000000000000'),
        rejeitaCom(BLOQUEADO_PELO_BANCO, /igreja não encontrada/i),
      )
      const comIgreja = await pedidoDe('ja-tem-igreja')
      await aprovarNaCarga(secretaria, comIgreja.pedido, igreja)
      await assert.rejects(ligar(secretaria, comIgreja.pessoa, igreja), rejeitaCom(BLOQUEADO_PELO_BANCO, /não está esperando/))
      await assert.rejects(
        ligar(secretaria, '00000000-0000-4000-8000-000000000000', igreja),
        rejeitaCom(BLOQUEADO_PELO_BANCO, /não está esperando/),
      )
      // lixo no lugar do identificador: o banco recusa antes de tudo
      await assert.rejects(ligar(secretaria, "x'; drop table public.vinculos_igreja; --", igreja), erroComCodigo('22P02'))
      assert.deepEqual(await vinculoDe(m.pessoa), [], 'nada se gravou')
    })

    it('ninguém liga a si mesmo', async () => {
      const m = await pedidoDe('secretaria-a-ligar')
      await aprovarNaCarga(presidencia, m.pedido)
      await darPerfil(db, m.usuario, 'secretaria')
      await assert.rejects(ligar(m.usuario, m.pessoa, igreja), rejeitaCom(SEM_PERMISSAO, /própri/))
    })

    it('a marca de presidente guardada: confirmada ao ligar, pelas regras de hoje', async () => {
      // igreja sem presidente: a marca vale; quem preside recebe o aviso dos ministros ligados depois
      const igrejaNova = await novaIgreja('Igreja Fictícia da Marca')
      const p = await pedidoDe('presidente-novo', { presidente: true })
      await aprovarNaCarga(secretaria, p.pedido)
      await ligar(secretaria, p.pessoa, igrejaNova)
      assert.deepEqual(await vinculoDe(p.pessoa), [{ igreja_id: igrejaNova, funcao: 'Pastor', pastor_presidente: true }])

      // a mesma igreja já tem presidente: a marca trava, com a saída; sem confirmar a marca, liga
      const q = await pedidoDe('presidente-repetido', { presidente: true })
      await aprovarNaCarga(secretaria, q.pedido)
      await assert.rejects(ligar(secretaria, q.pessoa, igrejaNova), rejeitaCom(BLOQUEADO_PELO_BANCO, /já tem um presidente no COMEP.*sem a marca de presidente da igreja/s))
      assert.deepEqual(await vinculoDe(q.pessoa), [])
      await ligar(secretaria, q.pessoa, igrejaNova, false)
      assert.deepEqual(await vinculoDe(q.pessoa), [{ igreja_id: igrejaNova, funcao: 'Pastor', pastor_presidente: false }])
      const avisoAoPresidente = await db.query<{ texto: string }>("select texto from public.notificacoes where pessoa_id = $1 and tipo = 'pedido'", [
        p.pessoa,
      ])
      assert.ok(avisoAoPresidente.rows.some((a) => a.texto.includes('Candidato presidente-repetido')), 'quem preside a igreja recebe o aviso')

      // igreja sem registro não tem pastor presidente
      const semRegistro = await novaIgreja('Igreja Fictícia sem Registro', 'sem_registro')
      const s = await pedidoDe('presidente-sem-registro', { presidente: true })
      await aprovarNaCarga(secretaria, s.pedido)
      await assert.rejects(ligar(secretaria, s.pessoa, semRegistro), rejeitaCom(BLOQUEADO_PELO_BANCO, /sem registro.*sem a marca/s))

      // quem não marcou não vira presidente ao ligar
      const n = await pedidoDe('sem-marca')
      await aprovarNaCarga(secretaria, n.pedido)
      await ligar(secretaria, n.pessoa, semRegistro, true)
      assert.deepEqual(await vinculoDe(n.pessoa), [{ igreja_id: semRegistro, funcao: 'Pastor', pastor_presidente: false }])
    })
  })

  describe('o pedido sem o documento do título e sem a foto', () => {
    it('sem o documento, o pedido vai "com pendência", com o que falta; o resto continua obrigatório', async () => {
      const m = await pedidoDe('sem-documento', { documento: false })
      assert.equal(m.situacao, 'pendencia')
      assert.match(m.mensagem ?? '', /documento do título/)

      const usuario = await criarUsuario(db, 'sem-titulo@teste.local', 'Candidato sem título')
      const pessoa = await pessoaDe(usuario)
      await assert.rejects(
        chamar(
          usuario,
          `insert into public.pedidos_associacao (pessoa_id, titulo_id, igreja_informada, declara_principios_fe, declara_estatuto, consente_lgpd)
           values ($1, null, 'Igreja Fictícia', true, true, true)`,
          [pessoa],
        ),
        rejeitaCom(BLOQUEADO_PELO_BANCO, /título ministerial/),
      )
    })

    it('a aprovação espera o documento, sem gastar número; mandado o documento, aprova', async () => {
      const m = await pedidoDe('documento-depois', { documento: false })
      const antes = await numeros()
      await assert.rejects(aprovarNaCarga(secretaria, m.pedido), rejeitaCom(BLOQUEADO_PELO_BANCO, /documento do título/))
      assert.equal(await numeros(), antes)

      // reenviar sem o documento não passa; com ele, o pedido volta para a análise
      await assert.rejects(
        chamar(m.usuario, "update public.pedidos_associacao set situacao = 'enviado' where id = $1", [m.pedido]),
        rejeitaCom(BLOQUEADO_PELO_BANCO, /documento do título/),
      )
      await chamar(m.usuario, "update public.pedidos_associacao set comprovante_caminho = $2, situacao = 'enviado' where id = $1", [
        m.pedido,
        `pessoas/${m.pessoa}/comprovante-2.pdf`,
      ])
      assert.equal((await aprovarNaCarga(secretaria, m.pedido)).numero, antes + 1)
    })

    it('"Mandar para a AGO" também espera o documento', async () => {
      const m = await pedidoDe('ago-sem-documento', { igrejaDoPedido: igreja, documento: false })
      for (const item of ITENS) await chamar(secretaria, 'select public.conferir_item_pedido($1, $2, true, null)', [m.pedido, item])
      await assert.rejects(
        chamar(secretaria, "update public.pedidos_associacao set situacao = 'aguardando_assembleia' where id = $1", [m.pedido]),
        rejeitaCom(BLOQUEADO_PELO_BANCO, /documento do título/),
      )
    })

    it('sem a foto, o pedido vai para a análise e a aprovação não espera: a foto fica pendente no perfil', async () => {
      const m = await pedidoDe('sem-foto', { foto: false })
      assert.equal(m.situacao, 'enviado')
      await aprovarNaCarga(secretaria, m.pedido)
      const itens = await db.query<{ item: string }>("select item from public.pedidos_associacao_itens where pedido_id = $1 and situacao = 'aprovado' order by item", [
        m.pedido,
      ])
      assert.deepEqual(
        itens.rows.map((i) => i.item),
        ['comprovante', 'dados_pessoais', 'igreja_titulo'],
        'sem foto, o item da foto não é dado como conferido',
      )
      const foto = await db.query<{ foto_caminho: string | null }>('select foto_caminho from public.pessoas where id = $1', [m.pessoa])
      assert.equal(foto.rows[0].foto_caminho, null)
    })

    it('sem a foto, "Mandar para a AGO" passa com os outros três itens conferidos', async () => {
      const m = await pedidoDe('ago-sem-foto', { igrejaDoPedido: igreja, foto: false })
      for (const item of ITENS.filter((i) => i !== 'foto'))
        await chamar(secretaria, 'select public.conferir_item_pedido($1, $2, true, null)', [m.pedido, item])
      await chamar(secretaria, "update public.pedidos_associacao set situacao = 'aguardando_assembleia' where id = $1", [m.pedido])
      const r = await db.query<{ situacao: string }>('select situacao from public.pedidos_associacao where id = $1', [m.pedido])
      assert.equal(r.rows[0].situacao, 'aguardando_assembleia')
    })
  })
})
