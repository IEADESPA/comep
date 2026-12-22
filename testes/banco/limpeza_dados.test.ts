// A limpeza dos dados de quem saiu (#97): 30 dias depois da retirada do consentimento atendida, a rotina do banco tira os dados
// da pessoa. As linhas ficam e os valores saem. Nasce desligada, tem ensaio, e confere tudo de novo na transação que apaga.
//
// A prova maior é a fotografia do banco inteiro, antes e depois: só muda a pessoa da vez, só nas colunas da lista. O catálogo
// (limpeza_catalogo.ts) derruba o teste quando nasce uma coluna que não está nem em "sai" nem em "fica".
// Dados de mentira. Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'
import { FICA, SEM_DADO } from './limpeza_catalogo.ts'

const TROCA = 'Apagado a pedido (LGPD).'
/** Mudam junto com a limpeza e não são o dado: o carimbo e a data em que a linha saiu de uso. */
const CARIMBOS = new Set(['atualizado_em', 'arquivado_em', 'motivo_arquivo', 'apagar_em'])
const TUDO_DO_LOGIN = ['auth.sessions', 'auth.refresh_tokens', 'auth.identities', 'auth.mfa_factors', 'auth.one_time_tokens']

type Pessoa = { usuario: string; id: string; codigo: string; retirada: string; segredos: string[] }
type Ensaio = {
  ligada: boolean
  por_rodada: number
  prontas: number
  dados: Record<string, number>
  arquivos: Record<string, number>
  esperando: Record<string, number>
  sairam_sem_retirada: number
  pedidos_de_exclusao: number
}
type Rodada = { ligada: boolean; apagadas?: number; falhas?: number; presas?: number; arquivos_parados?: number }

describe('A limpeza dos dados de quem saiu (#97)', () => {
  let db: PGlite
  let secretaria: string
  let presidencia: string
  let igreja: string
  let evento: string
  let encontro: string
  let n = 0

  const um = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]
  const muitos = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows
  const pessoaDe = async (usuario: string) => (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [usuario])).id
  const rodar = async (dias = 30) =>
    (await um<{ r: Rodada }>('select interno.rodar_limpeza_dados(now() + make_interval(days => $1)) as r', [dias])).r
  const ensaiar = async (dias = 30) =>
    (await um<{ r: Ensaio }>('select interno.ensaiar_limpeza_dados(now() + make_interval(days => $1)) as r', [dias])).r
  const impedimentos = async (pessoa: string, dias = 30) =>
    (await um<{ r: string[] }>('select interno.limpeza_impedimentos($1, now() + make_interval(days => $2)) as r', [pessoa, dias])).r
  const dadosDe = async (pessoa: string) => (await um<{ r: Record<string, number> }>('select interno.limpeza_dados_de($1) as r', [pessoa])).r
  const apagar = (pessoa: string, dias = 30) =>
    db.query('select interno.apagar_dados_da_pessoa($1, now() + make_interval(days => $2))', [pessoa, dias])
  const arquivo = (balde: string, caminho: string) => db.query('insert into storage.objects (bucket_id, name) values ($1, $2)', [balde, caminho])

  /** Faz, olha e desfaz: cada caso parte do mesmo banco. */
  async function seFosse<T>(acao: () => Promise<T>): Promise<T> {
    await db.exec('begin')
    try {
      return await acao()
    } finally {
      await db.exec('rollback')
    }
  }
  /** Sem os gatilhos: para pôr na tabela uma linha que a tela levaria muitos passos para fazer. */
  async function direto(sql: string, params: unknown[] = []) {
    await db.exec('set session_replication_role = replica')
    try {
      return await db.query<{ id: string }>(sql, params)
    } finally {
      await db.exec('set session_replication_role = origin')
    }
  }
  const responder = (pedido: string, atendido: boolean) =>
    como(db, presidencia, () => db.query('select public.responder_pedido_titular($1, $2, $3)', [pedido, atendido, 'Resposta fictícia da presidência.']))
  const retirar = async (p: { usuario: string }) =>
    (await como(db, p.usuario, () => db.query<{ id: string }>("select public.pedir_retirada('Motivo fictício da retirada', true) as id"))).rows[0].id

  /** Um CPF de mentira com os dígitos certos. */
  function cpfFicticio(i: number) {
    const v = String(123456000 + i).split('').map(Number)
    for (const tamanho of [9, 10]) v.push((((v.slice(0, tamanho).reduce((s, d, k) => s + d * (tamanho + 1 - k), 0)) * 10) % 11) % 10)
    return v.join('')
  }

  /** Uma pessoa com tudo o que a limpeza toca, e o que ela não toca (o comprovante de pagamento, o aceite, a anotação). */
  async function pessoa(retirada: 'atendida' | 'nenhuma' = 'atendida'): Promise<Pessoa> {
    const i = ++n
    const marca = `segredo${String(i).padStart(3, '0')}`
    const email = `${marca}@teste.local`
    const telefone = `9499${String(1000000 + i)}`
    const cpf = cpfFicticio(i)
    const usuario = await criarUsuario(db, email, `Ministro Fictício ${i}`)
    const id = await pessoaDe(usuario)
    const codigo = crypto.randomUUID().replaceAll('-', '')
    const pasta = `pessoas/${id}`
    await db.query(
      `update public.pessoas set telefone = $2, cpf = $3, nome_pai = $4, nome_mae = $5, foto_caminho = $6 where id = $1`,
      [id, telefone, cpf, `Pai ${marca}`, `Mãe ${marca}`, `${pasta}/foto-2.jpg`],
    )
    await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [id])
    await direto(
      `insert into public.pedidos_associacao (pessoa_id, situacao, igreja_informada, foto_caminho, comprovante_caminho, observacoes,
         declara_principios_fe, declara_estatuto, consente_lgpd, criado_em, enviado_em, decisao_em)
       values ($1, 'aprovado', 'Igreja Fictícia', $2, $3, $4, true, true, true, now() - interval '9 days', now() - interval '9 days', now() - interval '8 days')`,
      [id, `${pasta}/foto-1.jpg`, `${pasta}/comprovante-1.pdf`, `Moro perto, ${marca}`],
    )
    await db.query('insert into public.credenciais (pessoa_id, codigo, foto_publica) values ($1, $2, $3)', [id, codigo, `${codigo}/foto-2.jpg`])
    for (const nome of ['foto-1.jpg', 'foto-2.jpg', 'comprovante-1.pdf', 'pagamento-1.pdf']) await arquivo('documentos', `${pasta}/${nome}`)
    await arquivo('credenciais', `${codigo}/foto-2.jpg`)
    await arquivo('correcoes', `${id}/rg-1.pdf`)
    const correcao = (
      await direto(
        `insert into public.pedidos_correcao (pessoa_id, igreja_id, pedido_por, campo, texto, valor_atual, valor_pedido, situacao, resposta, respondido_em)
         values ($1, $2, $1, 'telefone', $3, $4, $5, 'recusado', $6, now()) returning id`,
        [id, igreja, `Troquei de número, ${marca}`, telefone, `${marca}-novo`, `Não confere com ${marca}`],
      )
    ).rows[0].id
    await direto(
      `insert into public.pedidos_correcao_anexos (pedido_id, papel, balde, caminho, documento, nome_arquivo, apagar_em)
       values ($1, 'prova', 'correcoes', $2, 'rg', 'rg.pdf', now() + interval '80 days')`,
      [correcao, `${id}/rg-1.pdf`],
    )
    await db.query(
      `insert into public.evento_inscricoes (evento_id, numero, nome, telefone, pessoa_id, situacao, origem) values ($1, $2, $3, $4, $5, 'confirmada', $6)`,
      [evento, i, `Ministro Fictício ${i}`, telefone, id, codigo],
    )
    await direto(
      "insert into public.justificativas_falta (encontro_id, pessoa_id, texto, situacao) values ($1, $2, $3, 'aceita')",
      [encontro, id, `Estava doente, ${marca}`],
    )
    await direto(
      `insert into public.pedidos_troca_igreja (pessoa_id, igreja_informada, observacao, situacao) values ($1, 'Igreja Fictícia', $2, 'recusado')`,
      [id, `Mudei de bairro, ${marca}`],
    )
    await db.query(
      `insert into public.inscricoes_push (pessoa_id, endpoint, p256dh, auth, aparelho) values ($1, $2, $3, $4, $5)`,
      [id, `https://fcm.googleapis.com/fcm/send/${marca}`, `${marca}${'p'.repeat(40)}`, `${marca}${'a'.repeat(16)}`, `Celular ${marca}`],
    )
    await direto("insert into public.notificacoes (pessoa_id, tipo, titulo, texto) values ($1, 'recado', $2, $3)", [id, `Recado ${marca}`, `Sobre ${marca}`])
    await direto(
      `insert into public.pedidos_titular (pessoa_id, tipo, texto, situacao, resposta, respondido_em, criado_em)
       values ($1, 'exclusao', $2, 'atendido', 'Feito.', now() - interval '3 days', now() - interval '4 days')`,
      [id, `Apaguem o número ${marca}`],
    )
    await direto("insert into public.notas_da_secretaria (pessoa_id, tipo, texto) values ($1, 'anotacao', 'Anotação fictícia')", [id])
    await db.query(
      `update auth.users set phone = $2, encrypted_password = $3, raw_app_meta_data = '{"provider":"email"}', last_sign_in_at = now(),
         email_change = $4, phone_change = $2, confirmation_token = $3, recovery_token = $3, email_change_token_new = $3,
         email_change_token_current = $3, phone_change_token = $3, reauthentication_token = $3 where id = $1`,
      [usuario, telefone, `${marca}-senha`, email],
    )
    await db.query("insert into auth.refresh_tokens (user_id, token, session_id) values ($1::text, $2, $1::uuid)", [usuario, `${marca}-token`])
    await db.query('insert into auth.identities (user_id, identity_data) values ($1, $2)', [usuario, JSON.stringify({ email })])
    await db.query('insert into auth.mfa_factors (user_id, secret) values ($1, $2)', [usuario, `${marca}-mfa`])
    await db.query('insert into auth.one_time_tokens (user_id, token_hash) values ($1, $2)', [usuario, `${marca}-otp`])
    await como(db, secretaria, () => db.query("select public.gerar_codigo_acesso($1, 'nova_senha')", [id]))
    let pedido = ''
    if (retirada === 'atendida') {
      pedido = await retirar({ usuario })
      await responder(pedido, true)
    }
    return { usuario, id, codigo, retirada: pedido, segredos: [marca, telefone, cpf] }
  }

  /** O banco inteiro: "tabela" → "id da linha" → a linha. */
  async function fotografia() {
    const tabelas = await muitos<{ t: string }>(
      `select format('%I.%I', n.nspname, c.relname) as t from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where c.relkind = 'r' and n.nspname in ('public', 'interno', 'auth', 'storage') order by 1`,
    )
    const foto = new Map<string, Map<string, Record<string, unknown>>>()
    for (const { t } of tabelas) {
      const linhas = await muitos<{ l: Record<string, unknown> }>(`select to_jsonb(x) as l from ${t} x`)
      foto.set(t, new Map(linhas.map(({ l }) => [JSON.stringify(l.id ?? l.codigo_id ?? l), l])))
    }
    return foto
  }
  type Foto = Awaited<ReturnType<typeof fotografia>>
  /** O que mudou entre as duas: linhas novas, linhas que sumiram e "tabela.coluna" → de qual linha. */
  function diferenca(antes: Foto, depois: Foto) {
    const novas: Record<string, unknown>[] = []
    const sumiram: { tabela: string; linha: Record<string, unknown> }[] = []
    const mudou: { tabela: string; coluna: string; antes: Record<string, unknown>; depois: Record<string, unknown> }[] = []
    for (const [tabela, linhas] of depois)
      for (const [id, linha] of linhas) {
        const velha = antes.get(tabela)!.get(id)
        if (!velha) novas.push({ ...linha, onde: tabela })
        else
          for (const coluna of Object.keys(linha))
            if (JSON.stringify(linha[coluna]) !== JSON.stringify(velha[coluna])) mudou.push({ tabela, coluna, antes: velha, depois: linha })
      }
    for (const [tabela, linhas] of antes) for (const [id, linha] of linhas) if (!depois.get(tabela)!.has(id)) sumiram.push({ tabela, linha })
    return { novas, sumiram, mudou }
  }

  let a: Pessoa
  let b: Pessoa

  before(async () => {
    db = await criarBanco()
    // o que o Supabase Auth tem e a imitação dos outros testes não traz
    await db.exec(`
      alter table auth.users
        add column phone text unique, add column raw_app_meta_data jsonb, add column banned_until timestamptz, add column deleted_at timestamptz,
        add column email_change text default '', add column phone_change text default '', add column confirmation_token text default '',
        add column recovery_token text default '', add column email_change_token_new text default '',
        add column email_change_token_current text default '', add column phone_change_token text default '',
        add column reauthentication_token text default '';
      create table auth.identities (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users (id), identity_data jsonb);
      create table auth.mfa_factors (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users (id), secret text);
      create table auth.one_time_tokens (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users (id), token_hash text)`)
    secretaria = await criarUsuario(db, 'secretaria.limpeza@teste.local', 'Secretaria da Limpeza')
    await darPerfil(db, secretaria, 'secretaria')
    presidencia = await criarUsuario(db, 'presidencia.limpeza@teste.local', 'Presidência da Limpeza')
    await darPerfil(db, presidencia, 'presidencia')
    igreja = (await um<{ id: string }>("insert into public.igrejas (nome) values ('Igreja da Limpeza (fictícia)') returning id")).id
    evento = (
      await um<{ id: string }>(
        "insert into public.eventos (titulo, inicio, situacao, inscricao) values ('Congresso Fictício', now() + interval '90 days', 'publicado', true) returning id",
      )
    ).id
    encontro = (
      await direto("insert into public.encontros (tipo, titulo, inicio, local) values ('ago', 'Assembleia Fictícia', now() - interval '20 days', 'Sede') returning id")
    ).rows[0].id
    a = await pessoa()
    b = await pessoa('nenhuma')
  })

  describe('o catálogo', () => {
    type Coluna = { tabela: string; coluna: string }
    const semPublic = (t: string) => t.replace('public.', '')
    const sai = async () => (await muitos<Coluna>('select tabela, coluna from interno.limpeza_o_que_sai()')).map((c) => `${semPublic(c.tabela)}.${c.coluna}`)
    const fica = FICA.flatMap((g) => Object.entries(g.colunas).flatMap(([t, cs]) => cs.split(/\s+/).map((c) => `${t}.${c}`)))
    const doBanco = async () =>
      (
        await muitos<Coluna & { tipo: string; liga: boolean }>(
          `select replace(format('%I.%I', n.nspname, c.relname), 'public.', '') as tabela, a.attname as coluna, format_type(a.atttypid, null) as tipo,
                  exists (select 1 from pg_constraint k where k.conrelid = c.oid and k.contype = 'f' and a.attnum = any (k.conkey)) as liga
           from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
           where c.relkind in ('r', 'p') and n.nspname in ('public', 'interno') and a.attnum > 0 and not a.attisdropped`,
        )
      )
        .filter((c) => !c.liga && c.tipo !== 'boolean' && !SEM_DADO.has(c.coluna))
        .map((c) => `${c.tabela}.${c.coluna}`)
    const semLugar = async () => {
      const temLugar = new Set([...(await sai()), ...fica])
      return (await doBanco()).filter((c) => !temLugar.has(c))
    }

    it('toda coluna do banco está na lista do que sai ou na do que fica, e em uma só', async () => {
      assert.deepEqual(await semLugar(), [])
      const [doSai, existe] = [await sai(), new Set(await doBanco())]
      assert.deepEqual([...doSai, ...fica].filter((c) => !existe.has(c)), [], 'as listas só têm coluna que existe')
      assert.deepEqual(doSai.filter((c) => fica.includes(c)), [], 'nada está nas duas')
      assert.equal(new Set([...doSai, ...fica]).size, doSai.length + fica.length, 'nada repetido')
      assert.ok(FICA.every((g) => g.motivo.length > 15))
    })

    it('a coluna nova, numa tabela de pessoa ou em outra, derruba o teste até alguém decidir', async () => {
      const novas = await seFosse(async () => {
        await db.exec('alter table public.pessoas add column nascimento date; alter table public.eventos add column celular_do_cantor text')
        return semLugar()
      })
      assert.deepEqual(novas.sort(), ['eventos.celular_do_cantor', 'pessoas.nascimento'])
    })
  })

  describe('desligada, como nasce', () => {
    it('a rotina não faz nada e nenhum arquivo entra na lista', async () => {
      const antes = await fotografia()
      assert.deepEqual(await rodar(400), { ligada: false })
      assert.deepEqual(diferenca(antes, await fotografia()), { novas: [], sumiram: [], mudou: [] })
      const lista = await seFosse(async () => {
        await apagar(a.id)
        return muitos('select * from interno.arquivos_da_limpeza(500)')
      })
      assert.deepEqual(lista, [])
    })

    it('o ensaio conta as pessoas e os tipos de dado, sem nome, sem código e sem escrever nada', async () => {
      const antes = await fotografia()
      const e = await ensaiar()
      assert.deepEqual(diferenca(antes, await fotografia()), { novas: [], sumiram: [], mudou: [] })
      assert.equal(e.ligada, false)
      assert.equal(e.por_rodada, 5)
      assert.equal(e.prontas, 1)
      assert.deepEqual(e.dados, await dadosDe(a.id))
      const tipos = new Set((await muitos<{ dado: string }>('select dado from interno.limpeza_o_que_sai()')).map((x) => x.dado))
      assert.deepEqual(Object.keys(e.dados).sort(), [...tipos, 'login'].sort(), 'a pessoa do teste tem todos os tipos')
      assert.deepEqual(e.arquivos, { credenciais: 1, documentos: 3 })
      assert.deepEqual(e.esperando, {})
      const texto = JSON.stringify(e)
      for (const proibido of [a.id, a.usuario, a.codigo, 'Fictício', ...a.segredos]) assert.ok(!texto.includes(proibido), proibido)
      // o volatile da função é "stable": o próprio banco recusa uma escrita dentro dela
      const f = await um<{ v: string }>("select provolatile as v from pg_proc where proname = 'ensaiar_limpeza_dados'")
      assert.equal(f.v, 's')
      await seFosse(async () => {
        await db.exec('set transaction read only')
        await ensaiar()
      })
    })

    it('o ensaio diz quem espera e por quê, quem saiu sem retirar o consentimento e os pedidos só de exclusão', async () => {
      assert.deepEqual((await ensaiar(29)).esperando, { prazo: 1 })
      const e = await seFosse(async () => {
        await db.query("update public.associados set situacao = 'desligado' where pessoa_id = $1", [b.id])
        await db.query("insert into public.cobrancas (pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor, situacao) values ($1, 2026, 'mensal', '2026-06-01', '2026-06-10', 'nao_presidente', 10, 'aberta')", [a.id])
        return ensaiar()
      })
      assert.equal(e.prontas, 0)
      assert.deepEqual(e.esperando, { divida: 1 })
      assert.equal(e.sairam_sem_retirada, 1)
      assert.equal(e.pedidos_de_exclusao, 2)
    })

    it('liga só com o número de pessoas do ensaio daquela hora', async () => {
      const ligada = async () => (await um<{ l: boolean }>('select ligada as l from interno.limpeza_config')).l
      for (const errado of [1, -1, null]) await assert.rejects(db.query('select interno.ligar_limpeza_dados($1)', [errado]), erroComCodigo('P0001'))
      assert.equal(await ligada(), false)
      await seFosse(async () => {
        await db.query('select interno.ligar_limpeza_dados(0)') // hoje ninguém passou dos 30 dias
        assert.equal(await ligada(), true)
        await db.query('select interno.desligar_limpeza_dados()')
        assert.equal(await ligada(), false)
      })
    })
  })

  describe('quem nunca é apagado', () => {
    const cobranca = (situacao: string) =>
      `insert into public.cobrancas (pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor, situacao, pago_em, valor_pago)
       values ($1, 2026, 'mensal', '2026-06-01', '2026-06-10', 'nao_presidente', 10, '${situacao}', '2026-06-01', 10)`
    const emprestimo = (situacao: string) =>
      `insert into public.emprestimos (evento_id, solicitante_id, retirada, devolucao, finalidade, situacao)
       values ((select id from public.eventos limit 1), $1, '2026-12-01', '2026-12-05', 'Congresso', '${situacao}')`
    const pedidoAssociacao = (situacao: string, quando: string) =>
      `insert into public.pedidos_associacao (pessoa_id, situacao, igreja_informada, declara_principios_fe, declara_estatuto, consente_lgpd, criado_em, enviado_em, decisao_em)
       values ($1, '${situacao}', 'Igreja Fictícia', true, true, true, ${quando})`
    const depois = "now() + interval '1 hour'"
    const antes = "now() - interval '5 days'"
    const titular = (tipo: string, situacao: string) =>
      `insert into public.pedidos_titular (pessoa_id, tipo, texto, situacao, resposta, respondido_em, criado_em)
       values ($1, '${tipo}', 'Texto fictício', '${situacao}', ${situacao === 'pendente' ? 'null, null' : `'Resposta', ${depois}`}, ${depois})`

    /** O que muda na ficha de quem já teve a retirada atendida → o impedimento que tem de aparecer (null: continua pronta). */
    const casos: [string, string, string | null][] = [
      ['nada mudou', 'select $1::uuid', null],
      ['a retirada foi arquivada', "update public.pedidos_titular set arquivado_em = now() where pessoa_id = $1 and tipo = 'retirada'", 'sem_retirada'],
      ['pediu a retirada outra vez, sem resposta', titular('retirada', 'pendente'), 'pedido_pendente'],
      ['pediu outra vez e desistiu', titular('retirada', 'desistiu'), 'desistiu'],
      ['tinha desistido de um pedido mais antigo', `insert into public.pedidos_titular (pessoa_id, tipo, texto, situacao, resposta, respondido_em, criado_em) values ($1, 'retirada', 'Texto', 'desistiu', 'Resposta', ${antes}, ${antes})`, null],
      ['pediu depois a exclusão, e foi recusada', titular('exclusao', 'recusado'), 'desistiu'],
      ['pediu depois a exclusão, e foi atendida', titular('exclusao', 'atendido'), null],
      ['tem pedido de exclusão sem resposta', titular('exclusao', 'pendente'), 'pedido_pendente'],
      ['voltou a ser associado ativo', "update public.associados set situacao = 'ativo' where pessoa_id = $1", 'associado_ativo'],
      ['ganhou uma associação nova, já encerrada', `insert into public.associados (pessoa_id, numero_registro, forma_admissao, situacao, arquivado_em, criado_em) values ($1, 90001, 'cadastro_inicial', 'desligado', now(), ${depois})`, 'voltou'],
      ['tem perfil de acesso', "insert into public.perfis_acesso (pessoa_id, perfil) values ($1, 'admin_tecnico')", 'perfil'],
      ['teve um perfil depois, já retirado', `insert into public.perfis_acesso (pessoa_id, perfil, criado_em, arquivado_em) values ($1, 'secretaria', ${depois}, ${depois})`, 'voltou'],
      ['tem mandato em vigor', "insert into public.mandatos (pessoa_id, cargo, inicio, fim, criado_em) values ($1, 'conselheiro_fiscal', '2026-01-01', '2028-01-01', '2026-01-01')", 'mandato'],
      ['o mandato acabou antes', "insert into public.mandatos (pessoa_id, cargo, inicio, fim, criado_em) values ($1, 'conselheiro_fiscal', '2022-01-01', '2024-01-01', '2022-01-01')", null],
      ['o mandato foi encerrado antes do fim', "insert into public.mandatos (pessoa_id, cargo, inicio, fim, criado_em, encerrado_em, motivo_encerramento) values ($1, 'conselheiro_fiscal', '2025-01-01', '2029-01-01', '2025-01-01', '2026-06-01', 'Renúncia')", null],
      ['teve um mandato depois, já arquivado', `insert into public.mandatos (pessoa_id, cargo, inicio, fim, criado_em, arquivado_em) values ($1, 'conselheiro_fiscal', '2026-01-01', '2028-01-01', ${depois}, ${depois})`, 'voltou'],
      ['pediu para voltar (pedido aberto)', pedidoAssociacao('enviado', `${depois}, ${depois}, null`), 'pedido_pendente'],
      ['pediu para voltar e foi recusado', pedidoAssociacao('recusado', `${depois}, ${depois}, ${depois}`), 'voltou'],
      ['um pedido antigo reenviado depois', pedidoAssociacao('recusado', `${antes}, ${depois}, ${depois}`), 'voltou'],
      ['um pedido antigo aprovado depois', pedidoAssociacao('aprovado', `${antes}, ${antes}, ${depois}`), 'voltou'],
      ['um pedido antigo recusado depois', pedidoAssociacao('recusado', `${antes}, ${antes}, ${depois}`), null],
      ['aceitou o termo de novo', `insert into public.termo_aceites (termo_id, pessoa_id, aceito_em, dado_sensivel) values (gen_random_uuid(), $1, ${depois}, true)`, 'voltou'],
      ['pedido de correção sem resposta', "insert into public.pedidos_correcao (pessoa_id, pedido_por, texto) values ($1, $1, 'O meu nome mudou')", 'pedido_pendente'],
      ['pedido de troca de igreja sem resposta', "insert into public.pedidos_troca_igreja (pessoa_id, igreja_informada) values ($1, 'Outra')", 'pedido_pendente'],
      ['cobrança em aberto', cobranca('aberta'), 'divida'],
      ['cobrança paga', cobranca('paga'), null],
      ['cobrança cancelada', cobranca('cancelada'), null],
      ['pagamento informado e não conferido', "insert into public.informes_pagamento (cobranca_id, pessoa_id, data_pagamento, valor, forma) values (gen_random_uuid(), $1, '2026-12-01', 10, 'PIX')", 'divida'],
      ['bens emprestados e não devolvidos', emprestimo('retirado'), 'divida'],
      ['bens devolvidos', emprestimo('devolvido'), null],
    ]
    for (const [nome, sql, esperado] of casos) {
      it(`${nome}: ${esperado ?? 'pode apagar'}`, async () => {
        await seFosse(async () => {
          await direto(sql, [a.id])
          const lista = await impedimentos(a.id)
          if (esperado === null) return assert.deepEqual(lista, [])
          assert.ok(lista.includes(esperado), `veio ${JSON.stringify(lista)}`)
          // quem chama a função direto também é barrado: ela confere de novo, com a pessoa travada
          await assert.rejects(apagar(a.id), new RegExp(esperado))
        })
      })
    }

    it('o prazo: no 29º dia não; no 30º, sim', async () => {
      assert.deepEqual(await impedimentos(a.id, 29), ['prazo'])
      assert.deepEqual(await impedimentos(a.id, 30), [])
    })

    it('quem não retirou o consentimento, mesmo desligado por outro motivo', async () => {
      await seFosse(async () => {
        await db.query("update public.associados set situacao = 'desligado' where pessoa_id = $1", [b.id])
        assert.ok((await impedimentos(b.id, 4000)).includes('sem_retirada'))
      })
    })

    it('quem tinha um pedido de associação aberto, foi aprovado depois da retirada e saiu por outro motivo: nunca', async () => {
      await seFosse(async () => {
        const c = await pessoa()
        // dentro de uma transação, now() não anda: tudo o que veio até a resposta passa para antes de hoje
        await direto("update public.pedidos_titular set respondido_em = now() - interval '1 day' where id = $1", [c.retirada])
        for (const [tabela, quando] of [['associados', 'criado_em'], ['perfis_acesso', 'criado_em'], ['auditoria', 'ocorrido_em']])
          await direto(`update public.${tabela} set ${quando} = '2021-01-01'`)
        assert.deepEqual(await impedimentos(c.id), [], 'antes de voltar, estava pronta')
        // voltou e saiu pela tela: os gatilhos gravam na auditoria
        await db.query("update public.associados set situacao = 'ativo' where pessoa_id = $1", [c.id])
        await db.query("update public.associados set situacao = 'desligado' where pessoa_id = $1", [c.id])
        assert.deepEqual(await impedimentos(c.id, 4000), ['voltou'])
        // a volta também dá o perfil de ministro; sem contar com ele, a auditoria sozinha prova a volta
        await direto("update public.perfis_acesso set criado_em = '2021-01-01'")
        assert.deepEqual(await impedimentos(c.id, 4000), ['voltou'])
      })
    })

    it('até o 29º dia, mesmo ligada, nada muda, nem o login: dá para entrar e voltar atrás', async () => {
      await seFosse(async () => {
        await db.exec('update interno.limpeza_config set ligada = true')
        const antes = await fotografia()
        assert.equal((await rodar(29)).apagadas, 0)
        assert.deepEqual(diferenca(antes, await fotografia()), { novas: [], sumiram: [], mudou: [] })
      })
    })

    it('voltou atrás nos 30 dias: a exclusão para na hora, antes de a secretaria desfazer o desligamento; um pedido novo, depois, vale', async () => {
      await seFosse(async () => {
        await db.exec('update interno.limpeza_config set ligada = true')
        // "Mudei de ideia": o pedido atendido vira desistência
        await db.query("update public.pedidos_titular set situacao = 'desistiu' where id = $1", [a.retirada])
        assert.deepEqual(await impedimentos(a.id, 4000), ['desistiu'])
        // a secretaria desfaz o desligamento: volta a ser associado ativo, com o mesmo número
        await db.query("update public.associados set situacao = 'ativo' where pessoa_id = $1", [a.id])
        assert.equal((await rodar(4000)).apagadas, 0)
        assert.notDeepEqual(await dadosDe(a.id), {})
        // meses depois, pede outra vez, e o pedido é atendido: valem os 30 dias deste
        const nova = await retirar(a)
        await responder(nova, true)
        await direto("update public.pedidos_titular set criado_em = now() + interval '100 days', respondido_em = now() + interval '101 days' where id = $1", [nova])
        assert.deepEqual(await impedimentos(a.id, 130), ['prazo'])
        assert.deepEqual(await impedimentos(a.id, 131), [])
      })
    })

    it('quem está só no pedido de associação: os 30 dias contam do dia em que pediu, e não do dia da resposta', async () => {
      await seFosse(async () => {
        await direto('delete from public.associados where pessoa_id = $1', [a.id])
        await direto('delete from public.perfis_acesso where pessoa_id = $1', [a.id])
        await direto("update public.auditoria set ocorrido_em = '2021-01-01'")
        await direto("update public.pedidos_associacao set criado_em = '2021-01-01', enviado_em = '2021-01-01', decisao_em = '2021-01-01' where pessoa_id = $1", [a.id])
        await direto("update public.pedidos_titular set criado_em = now() - interval '12 days' where id = $1", [a.retirada])
        assert.deepEqual(await impedimentos(a.id, 17), ['prazo'])
        assert.deepEqual(await impedimentos(a.id, 18), [])
        // mandou o pedido de associação de novo entre os dois dias: voltou atrás
        await direto("update public.pedidos_associacao set enviado_em = now() - interval '5 days' where pessoa_id = $1", [a.id])
        assert.deepEqual(await impedimentos(a.id, 18), ['voltou'])
      })
    })
  })

  describe('ligada', () => {
    let antes: Foto
    let depois: Foto

    before(async () => {
      await db.exec('update interno.limpeza_config set ligada = true')
      antes = await fotografia()
      // o relógio da rodada está 30 dias à frente: os arquivos que acabaram de entrar na lista já contam como parados
      assert.deepEqual(await rodar(), { ligada: true, apagadas: 1, falhas: 0, presas: 0, arquivos_parados: 4 })
      depois = await fotografia()
    })

    it('só muda quem pediu, e só o que está na lista; todas as colunas da lista mudam', async () => {
      const { novas, sumiram, mudou } = diferenca(antes, depois)
      const daA = (l: Record<string, unknown>) => JSON.stringify([l.pessoa_id, l.usuario_id, l.user_id, l.id]).match(new RegExp(`${a.id}|${a.usuario}`)) !== null
      const correcaoDaA = [...antes.get('public.pedidos_correcao')!.values()].filter((l) => l.pessoa_id === a.id).map((l) => l.id)
      for (const m of mudou)
        assert.ok(daA(m.depois) || correcaoDaA.includes(m.depois.pedido_id), `mudou uma linha de outra pessoa: ${m.tabela}.${m.coluna}`)
      const naLista = (await muitos<{ c: string }>("select tabela || '.' || coluna as c from interno.limpeza_o_que_sai()")).map((x) => x.c)
      const mudaram = new Set(mudou.filter((m) => !m.tabela.startsWith('auth.') && !CARIMBOS.has(m.coluna)).map((m) => `${m.tabela}.${m.coluna}`))
      assert.deepEqual([...mudaram].sort(), [...naLista].sort())
      // as linhas ficam: só somem as chaves do login
      assert.deepEqual([...new Set(sumiram.map((s) => s.tabela))].sort(), [...TUDO_DO_LOGIN].sort())
      assert.ok(sumiram.every((s) => s.linha.user_id === a.usuario))
      assert.deepEqual([...new Set(novas.map((l) => l.onde))].sort(), ['interno.limpezas_dados', 'public.auditoria', 'public.notificacoes'])
      assert.ok(novas.every((l) => l.onde !== 'public.notificacoes' || String(l.chave).startsWith('limpeza-arquivos:')))
    })

    it('nenhum dado apagado sobra no banco, fora do histórico de antes', async () => {
      for (const [tabela, linhas] of depois) {
        if (tabela === 'public.auditoria') continue
        for (const linha of linhas.values()) for (const s of a.segredos) assert.ok(!JSON.stringify(linha).includes(s), `${tabela} ainda tem ${s}`)
      }
      // a gravação da própria limpeza vai para o histórico sem o valor apagado
      const velhas = antes.get('public.auditoria')!
      const daLimpeza = [...depois.get('public.auditoria')!].filter(([id]) => !velhas.has(id)).map(([, l]) => l)
      assert.ok(daLimpeza.length >= 10)
      for (const l of daLimpeza) for (const s of a.segredos) assert.ok(!JSON.stringify(l).includes(s), `o histórico guardou ${s} (${String(l.tabela)})`)
      const daPessoa = daLimpeza.find((l) => l.tabela === 'pessoas')!
      assert.equal((daPessoa.dados_antes as Record<string, unknown>).telefone, '(protegido)')
      assert.equal((daPessoa.dados_antes as Record<string, unknown>).nome, (daPessoa.dados_depois as Record<string, unknown>).nome)
      assert.notEqual((daPessoa.dados_antes as Record<string, unknown>).nome, '(protegido)')
    })

    it('ficam o nome, o número, os pedidos e o comprovante de pagamento; o texto obrigatório vira o aviso de apagado', async () => {
      const p = await um<Record<string, unknown>>(
        `select p.nome, p.email, p.telefone, p.usuario_id, a.numero_registro is not null as numero, t.texto, t.resposta, t.situacao
         from public.pessoas p join public.associados a on a.pessoa_id = p.id join public.pedidos_titular t on t.id = $2 where p.id = $1`,
        [a.id, a.retirada],
      )
      assert.deepEqual(p, {
        nome: 'Ministro Fictício 1',
        email: null,
        telefone: null,
        usuario_id: a.usuario,
        numero: true,
        texto: TROCA,
        resposta: 'Resposta fictícia da presidência.',
        situacao: 'atendido',
      })
    })

    it('o login: sem e-mail, telefone, senha e chaves, bloqueado e marcado como apagado', async () => {
      const u = await um<Record<string, unknown>>(
        `select email, phone, encrypted_password, raw_user_meta_data, raw_app_meta_data, last_sign_in_at, email_change, phone_change,
                confirmation_token, recovery_token, email_change_token_new, email_change_token_current, phone_change_token, reauthentication_token,
                banned_until > now() + interval '50 years' as bloqueado, deleted_at is not null as apagado
         from auth.users where id = $1`,
        [a.usuario],
      )
      const vazios = ['encrypted_password', 'email_change', 'phone_change', 'confirmation_token', 'recovery_token', 'email_change_token_new', 'email_change_token_current', 'phone_change_token', 'reauthentication_token']
      assert.deepEqual(u, {
        email: null,
        phone: null,
        raw_user_meta_data: {},
        raw_app_meta_data: {},
        last_sign_in_at: null,
        bloqueado: true,
        apagado: true,
        ...Object.fromEntries(vazios.map((v) => [v, ''])),
      })
    })

    it('o aviso no celular é desligado, o código de acesso aberto é arquivado e o documento da correção vai para a fila de apagar', async () => {
      const r = await um<Record<string, unknown>>(
        `select (select arquivado_em is not null and motivo_arquivo = 'saiu' from public.inscricoes_push where pessoa_id = $1) as push,
                (select count(*)::int from public.codigos_acesso where pessoa_id = $1 and usado_em is null and arquivado_em is null) as codigos,
                (select count(*)::int from interno.anexos_para_apagar(100) x where x.caminho = $1 || '/rg-1.pdf') as documento`,
        [a.id],
      )
      assert.deepEqual(r, { push: true, codigos: 0, documento: 1 })
    })

    it('o registro da limpeza diz de quem, de qual pedido e quantos de cada tipo, sem o dado', async () => {
      const linhas = await muitos<{ pessoa_id: string; pedido_id: string; o_que: Record<string, number> }>('select pessoa_id, pedido_id, o_que from interno.limpezas_dados')
      assert.equal(linhas.length, 1)
      assert.equal(linhas[0].pessoa_id, a.id)
      assert.equal(linhas[0].pedido_id, a.retirada)
      assert.ok(Object.values(linhas[0].o_que).every((v) => Number.isInteger(v) && v > 0))
      assert.equal(linhas[0].o_que.telefone, 1)
      assert.equal(linhas[0].o_que.login, 1)
    })

    it('rodar de novo não faz nada', async () => {
      const agora = await fotografia()
      assert.equal((await rodar()).apagadas, 0)
      assert.deepEqual(diferenca(agora, await fotografia()), { novas: [], sumiram: [], mudou: [] })
    })

    it('se alguém escrever de novo o telefone na ficha apagada, a rodada seguinte apaga', async () => {
      await seFosse(async () => {
        await db.query("update public.pessoas set telefone = '94991112222' where id = $1", [a.id])
        assert.equal((await rodar(31)).apagadas, 1)
        assert.deepEqual(await dadosDe(a.id), {})
      })
    })

    it('os arquivos: a foto, o comprovante do título e a pasta da credencial; o comprovante de pagamento e os de outra pessoa ficam', async () => {
      const lista = await muitos<{ balde: string; caminho: string }>('select * from interno.arquivos_da_limpeza(500) order by 1, 2')
      const pasta = `pessoas/${a.id}`
      assert.deepEqual(lista, [
        { balde: 'credenciais', caminho: `${a.codigo}/foto-2.jpg` },
        { balde: 'documentos', caminho: `${pasta}/comprovante-1.pdf` },
        { balde: 'documentos', caminho: `${pasta}/foto-1.jpg` },
        { balde: 'documentos', caminho: `${pasta}/foto-2.jpg` },
      ])
      assert.equal((await muitos('select * from interno.arquivos_da_limpeza(2)')).length, 2)
      await seFosse(async () => {
        await db.query('select interno.desligar_limpeza_dados()')
        assert.deepEqual(await muitos('select * from interno.arquivos_da_limpeza(500)'), [])
      })
    })

    it('o arquivo que não sai em 2 dias vira aviso para a presidência', async () => {
      await seFosse(async () => {
        assert.equal((await rodar(1)).arquivos_parados, 0)
        assert.equal((await rodar(3)).arquivos_parados, 4)
        const aviso = await muitos<{ titulo: string; texto: string }>("select titulo, texto from public.notificacoes where chave = 'limpeza-arquivos:' || interno.hoje_comep(now() + interval '3 days') and pessoa_id = $1", [
          await pessoaDe(presidencia),
        ])
        assert.equal(aviso.length, 1)
        assert.match(aviso[0].texto, /^4 arquivos /)
      })
    })
  })

  describe('os limites e as falhas', () => {
    it('no máximo tantas pessoas por rodada, da resposta mais antiga para a mais nova; o resto fica para a seguinte', async () => {
      await seFosse(async () => {
        const [c, d, e] = [await pessoa(), await pessoa(), await pessoa()]
        for (const [p, dias] of [[d, 3], [c, 2], [e, 1]] as const)
          await direto('update public.pedidos_titular set respondido_em = now() - make_interval(days => $2) where id = $1', [p.retirada, dias])
        await direto("update public.associados set criado_em = '2021-01-01'")
        await direto("update public.perfis_acesso set criado_em = '2021-01-01'")
        await direto("update public.auditoria set ocorrido_em = '2021-01-01'")
        await db.exec('update interno.limpeza_config set por_rodada = 2')
        assert.equal((await rodar()).apagadas, 2)
        assert.deepEqual([await dadosDe(c.id), await dadosDe(d.id)], [{}, {}])
        assert.notDeepEqual(await dadosDe(e.id), {})
        assert.equal((await rodar()).apagadas, 1)
      })
      for (const fora of [0, 21]) await assert.rejects(db.query('update interno.limpeza_config set por_rodada = $1', [fora]), erroComCodigo('23514'))
    })

    it('a falha numa pessoa: ela fica inteira, as outras saem, e o aviso só tem números', async () => {
      await seFosse(async () => {
        const [c, d] = [await pessoa(), await pessoa()]
        // a última escrita da pessoa c falha: nada do que já tinha saído pode ficar
        await db.exec(`
          create function interno.falha_de_mentira() returns trigger language plpgsql as $$ begin raise exception 'quebrou em %', old.email; end $$;
          create trigger falha_de_mentira before update on auth.users for each row when (old.id = '${c.usuario}') execute function interno.falha_de_mentira()`)
        const inteira = await dadosDe(c.id)
        const r = await rodar()
        assert.equal(r.apagadas, 1)
        assert.equal(r.falhas, 1)
        assert.deepEqual(await dadosDe(c.id), inteira)
        assert.deepEqual(await dadosDe(d.id), {})
        assert.equal((await um<{ g: string | null }>("select current_setting('comep.limpeza_de', true) as g")).g ?? '', '')
        const avisos = await muitos<{ pessoa_id: string; titulo: string; texto: string }>("select pessoa_id, titulo, texto from public.notificacoes where chave like 'limpeza-falhou:%'")
        assert.deepEqual(avisos.map((x) => x.pessoa_id).sort(), [await pessoaDe(presidencia), await pessoaDe(secretaria)].sort())
        assert.match(avisos[0].texto, /para 1 pessoa\b/)
        for (const s of [c.id, ...c.segredos, 'Fictício']) assert.ok(!JSON.stringify(avisos[0].texto).includes(s))
      })
    })

    it('a conferência que o banco deixa para o fim da transação também conta como falha daquela pessoa, e não derruba a rodada', async () => {
      await seFosse(async () => {
        const [c, d] = [await pessoa(), await pessoa()]
        await db.exec(`
          create function interno.tardia() returns trigger language plpgsql as $$ begin raise exception 'tarde demais'; end $$;
          create constraint trigger tardia after update on public.evento_inscricoes deferrable initially deferred
            for each row when (old.pessoa_id = '${c.id}') execute function interno.tardia()`)
        const r = await rodar()
        assert.deepEqual([r.apagadas, r.falhas], [1, 1])
        assert.notDeepEqual(await dadosDe(c.id), {})
        assert.deepEqual(await dadosDe(d.id), {})
      })
    })

    it('se a lista tiver uma coluna que o banco não deixa apagar, a conferência do fim desfaz tudo', async () => {
      await seFosse(async () => {
        const c = await pessoa()
        await db.exec(`
          create function interno.teimosa() returns trigger language plpgsql as $$ begin new.nome_mae := old.nome_mae; return new; end $$;
          create trigger zz_teimosa before update on public.pessoas for each row execute function interno.teimosa()`)
        await db.exec('savepoint s')
        await assert.rejects(apagar(c.id), /sobrou/i)
        await db.exec('rollback to s')
        assert.notDeepEqual(await dadosDe(c.id), {})
      })
    })

    it('quem passou do prazo e está preso por uma pendência vira um aviso por mês', async () => {
      await seFosse(async () => {
        const c = await pessoa()
        await direto("insert into public.pedidos_troca_igreja (pessoa_id, igreja_informada) values ($1, 'Outra')", [c.id])
        assert.equal((await rodar()).presas, 1)
        assert.equal((await rodar()).presas, 1)
        const avisos = await muitos<{ texto: string }>("select texto from public.notificacoes where chave like 'limpeza-presas:%' and pessoa_id = $1", [await pessoaDe(presidencia)])
        assert.equal(avisos.length, 1)
        assert.match(avisos[0].texto, /^1 pessoa /)
      })
    })
  })

  describe('depois de restaurar uma cópia antiga', () => {
    it('a lista das exclusões só tem códigos e dias; refazer apaga de novo, e recusa quem lá consta ativo', async () => {
      const lista = (await um<{ l: { pessoa_id: string; dia: string }[] }>('select interno.exclusoes_feitas() as l')).l
      assert.deepEqual(lista.map((x) => Object.keys(x).sort()), [['dia', 'pessoa_id']])
      assert.equal(lista[0].pessoa_id, a.id)
      type Refeitas = { refeitas: number; sem_dado: number; nao_encontradas: number; recusadas: { pessoa_id: string; impedimentos: string[] }[] }
      const refazer = async (l: unknown) => (await um<{ r: Refeitas }>('select interno.refazer_exclusoes($1::jsonb) as r', [JSON.stringify(l)])).r
      await seFosse(async () => {
        // no banco restaurado, c já tinha saído, mas a retirada ainda não estava lá; b ainda era associado ativo
        const c = await pessoa('nenhuma')
        await db.query("update public.associados set situacao = 'desligado' where pessoa_id = $1", [c.id])
        const r = await refazer([...lista, { pessoa_id: c.id, dia: '2026-12-01' }, { pessoa_id: b.id }, { pessoa_id: crypto.randomUUID() }])
        assert.deepEqual(r, { refeitas: 1, sem_dado: 1, nao_encontradas: 1, recusadas: [{ pessoa_id: b.id, impedimentos: ['associado_ativo', 'perfil'] }] })
        assert.deepEqual(await dadosDe(c.id), {})
        assert.notDeepEqual(await dadosDe(b.id), {})
      })
      for (const errada of [null, {}, [{ nome: 'x' }]]) await assert.rejects(refazer(errada), erroComCodigo('P0001'))
    })
  })

  describe('quem pode', () => {
    it('ninguém do aplicativo chama nada da limpeza nem lê as tabelas dela; o servidor só lê a lista dos arquivos', async () => {
      const funcoes = await muitos<{ f: string; anon: boolean; logado: boolean; servidor: boolean }>(
        `select p.oid::regprocedure::text as f, has_function_privilege('anon', p.oid, 'execute') as anon,
                has_function_privilege('authenticated', p.oid, 'execute') as logado, has_function_privilege('service_role', p.oid, 'execute') as servidor
         from pg_proc p join pg_namespace s on s.oid = p.pronamespace
         where s.nspname in ('public', 'interno') and p.proname ~ 'limpeza|exclusoes|apagar_dados'`,
      )
      assert.ok(funcoes.length >= 12, `${funcoes.length}`)
      assert.deepEqual(funcoes.filter((f) => f.anon || f.logado), [])
      assert.deepEqual(funcoes.filter((f) => f.servidor).map((f) => f.f).sort(), ['arquivos_da_limpeza(integer)', 'interno.arquivos_da_limpeza(integer)'])
      for (const quem of [null, a.usuario, secretaria, presidencia])
        for (const sql of ['select * from public.arquivos_da_limpeza(10)', 'select interno.rodar_limpeza_dados()', 'select * from interno.limpezas_dados', 'update interno.limpeza_config set ligada = true'])
          await assert.rejects(como(db, quem, () => db.query(sql)), erroComCodigo('42501'))
    })

    it('fora da limpeza, as travas de sempre continuam: o e-mail de quem tem login e o pedido encerrado', async () => {
      await assert.rejects(db.query("update public.pessoas set email = null where id = $1", [b.id]), erroComCodigo('P0001'))
      await assert.rejects(db.query('update public.pedidos_associacao set observacoes = null where pessoa_id = $1', [b.id]), erroComCodigo('P0001'))
      await assert.rejects(db.query('update public.pedidos_troca_igreja set observacao = null where pessoa_id = $1', [b.id]), erroComCodigo('P0001'))
    })
  })
})
