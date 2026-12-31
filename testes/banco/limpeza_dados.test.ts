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
import { FICA, SAI_DE_QUEM_NUNCA_FOI_ASSOCIADO, SEM_DADO } from './limpeza_catalogo.ts'

const TROCA = 'Apagado a pedido (LGPD).'
/** Mudam junto com a limpeza e não são o dado: o carimbo e a data em que a linha saiu de uso. */
const CARIMBOS = new Set(['atualizado_em', 'arquivado_em', 'motivo_arquivo', 'apagar_em'])
const TUDO_DO_LOGIN = ['auth.sessions', 'auth.refresh_tokens', 'auth.identities', 'auth.mfa_factors', 'auth.one_time_tokens']

/** A lista do banco traz dois grupos: quem é ou já foi associado e quem nunca foi. */
const DE_QUEM_JA_FOI = "where da_pessoa like '%and interno.limpeza_foi_associado%'"

type Pessoa = { usuario: string; id: string; codigo: string; retirada: string; segredos: string[] }
type Ensaio = {
  ligada: boolean
  por_dia: number
  prontas: number
  dados: Record<string, number>
  arquivos: Record<string, number>
  esperando: Record<string, number>
  sairam_sem_retirada: number
  pedidos_de_exclusao: number
  recusas_a_conferir: number
  voltas_a_conferir: number
}
type Rodada = { ligada: boolean; copia_restaurada?: boolean; apagadas?: number; falhas?: number; presas?: number; arquivos_parados?: number; parou?: boolean }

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
  /** O relógio da limpeza é uma função só, sem parâmetro de data em quem apaga: aqui ele anda, e depois volta ao normal. */
  const relogio = (dias: number) =>
    db.exec(`create or replace function interno.limpeza_agora() returns timestamptz language sql stable set search_path = ''
             as $$ select now() + make_interval(days => ${dias}) $$`)
  async function daquiA<T>(dias: number, acao: () => Promise<T>): Promise<T> {
    await relogio(dias)
    const r = await acao() // se falhar, o "seFosse" desfaz o relógio também
    await relogio(0)
    return r
  }
  const rodar = (dias = 30) => daquiA(dias, async () => (await um<{ r: Rodada }>('select interno.rodar_limpeza_dados() as r')).r)
  const ligar = () => db.exec('update interno.limpeza_config set ligada = true, marca = interno.marca_do_banco()')
  const ensaiar = async (dias = 30) =>
    (await um<{ r: Ensaio }>('select interno.ensaiar_limpeza_dados(now() + make_interval(days => $1)) as r', [dias])).r
  const impedimentos = async (pessoa: string, dias = 30) =>
    (await um<{ r: string[] }>('select interno.limpeza_impedimentos($1, now() + make_interval(days => $2)) as r', [pessoa, dias])).r
  const dadosDe = async (pessoa: string) => (await um<{ r: Record<string, number> }>('select interno.limpeza_dados_de($1) as r', [pessoa])).r
  const apagar = (pessoa: string, dias = 30) => daquiA(dias, () => db.query('select interno.apagar_dados_da_pessoa($1)', [pessoa]))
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
    const sai = async (deQuem = 'foi') =>
      (await muitos<Coluna>(`select tabela, coluna from interno.limpeza_o_que_sai() ${deQuem === 'foi' ? DE_QUEM_JA_FOI : 'where da_pessoa like \'%and not interno.limpeza_foi_associado%\''}`))
        .map((c) => `${semPublic(c.tabela)}.${c.coluna}`)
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

    it('de quem nunca foi associado sai o mesmo, e mais o nome, a igreja e o título; a lista só tem esses dois grupos', async () => {
      const [foi, nunca] = [await sai(), await sai('nunca')]
      assert.deepEqual(nunca.filter((c) => !foi.includes(c)).sort(), [...SAI_DE_QUEM_NUNCA_FOI_ASSOCIADO].sort())
      assert.deepEqual(foi.filter((c) => !nunca.includes(c)), [])
      assert.equal((await um<{ n: number }>('select count(*)::int as n from interno.limpeza_o_que_sai()')).n, foi.length + nunca.length)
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
      assert.deepEqual(await rodar(400), { ligada: false, arquivos_parados: 0 })
      assert.deepEqual(diferenca(antes, await fotografia()), { novas: [], sumiram: [], mudou: [] })
    })

    it('nem a função que apaga uma pessoa funciona, e ela não aceita uma data', async () => {
      await seFosse(async () => {
        await assert.rejects(apagar(a.id), /desligada/)
      })
      const f = await muitos<{ f: string }>(
        `select p.oid::regprocedure::text as f from pg_proc p where p.pronamespace = 'interno'::regnamespace
         and p.proname in ('apagar_dados_da_pessoa', 'rodar_limpeza_dados') order by 1`,
      )
      assert.deepEqual(f.map((x) => x.f), ['interno.apagar_dados_da_pessoa(uuid,timestamp with time zone)', 'interno.rodar_limpeza_dados()'])
    })

    it('desligada depois de apagar alguém: os arquivos param, e o aviso continua', async () => {
      await seFosse(async () => {
        await ligar()
        assert.equal((await rodar()).apagadas, 1)
        await db.query('select interno.desligar_limpeza_dados()')
        assert.deepEqual(await muitos('select * from interno.arquivos_da_limpeza(500)'), [])
        assert.deepEqual(await rodar(31), { ligada: false, arquivos_parados: 0 })
        assert.deepEqual(await rodar(33), { ligada: false, arquivos_parados: 4 })
        assert.deepEqual(
          await muitos("select titulo, texto from public.notificacoes where chave like 'limpeza-arquivos:%' and pessoa_id = $1", [await pessoaDe(presidencia)]),
          [{ titulo: 'Arquivos esperando para sair', texto: '4 arquivos de quem teve os dados apagados ainda não saíram do sistema. A limpeza está desligada. Chame a equipe técnica.' }],
        )
      })
    })

    it('o ensaio conta as pessoas e os tipos de dado, sem nome, sem código e sem escrever nada', async () => {
      const antes = await fotografia()
      const e = await ensaiar()
      assert.deepEqual(diferenca(antes, await fotografia()), { novas: [], sumiram: [], mudou: [] })
      assert.equal(e.ligada, false)
      assert.equal(e.por_dia, 5)
      assert.equal(e.prontas, 1)
      assert.deepEqual(e.dados, await dadosDe(a.id))
      const tipos = new Set((await muitos<{ dado: string }>(`select dado from interno.limpeza_o_que_sai() ${DE_QUEM_JA_FOI}`)).map((x) => x.dado))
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

    const recusada = (quando: string) =>
      `insert into public.pedidos_titular (pessoa_id, tipo, texto, situacao, resposta, respondido_em, criado_em)
       values ($1, 'exclusao', 'Texto fictício', 'recusado', 'A lei manda guardar (fictício).', ${quando}, ${quando})`

    /** O que muda na ficha de quem já teve a retirada atendida → o impedimento que tem de aparecer (null: continua pronta). */
    const casos: [string, string, string | null][] = [
      ['nada mudou', 'select $1::uuid', null],
      ['a retirada foi arquivada', "update public.pedidos_titular set arquivado_em = now() where pessoa_id = $1 and tipo = 'retirada'", 'sem_retirada'],
      ['pediu a retirada outra vez, sem resposta', titular('retirada', 'pendente'), 'pedido_pendente'],
      ['pediu outra vez e desistiu', titular('retirada', 'desistiu'), 'desistiu'],
      ['tinha desistido de um pedido mais antigo', `insert into public.pedidos_titular (pessoa_id, tipo, texto, situacao, resposta, respondido_em, criado_em) values ($1, 'retirada', 'Texto', 'desistiu', 'Resposta', ${antes}, ${antes})`, null],
      ['pediu depois a exclusão, e foi recusada', titular('exclusao', 'recusado'), 'recusa'],
      ['a exclusão foi recusada antes da retirada', recusada(antes), 'recusa'],
      ['a recusa já foi conferida e solta', `with x as (${recusada(antes)} returning id) insert into interno.limpeza_guardas (pessoa_id, motivo, arquivado_em, pedido_id) select $1, 'Conferida (fictício)', now(), x.id from x`, null],
      ['uma guarda de outro processo solta depois da recusa', `with x as (${recusada(antes)}) insert into interno.limpeza_guardas (pessoa_id, motivo, arquivado_em) values ($1, 'Outro processo (fictício)', now())`, 'recusa'],
      ['a recusa veio depois de uma guarda já solta', `with x as (${recusada(depois)}) insert into interno.limpeza_guardas (pessoa_id, motivo, arquivado_em) values ($1, 'Outro processo (fictício)', now())`, 'recusa'],
      ['a recusa tem um motivo da lei, e a equipe técnica segurou', "insert into interno.limpeza_guardas (pessoa_id, motivo) values ($1, 'Processo em andamento (fictício)')", 'guarda'],
      ['a guarda acabou', "insert into interno.limpeza_guardas (pessoa_id, motivo, arquivado_em) values ($1, 'Processo em andamento (fictício)', now())", null],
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
          await ligar()
          await assert.rejects(apagar(a.id), new RegExp(esperado))
        })
      })
    }

    const avisosDe = async (chave: string) =>
      muitos<{ link: string; titulo: string; texto: string }>(`select link, titulo, texto from public.notificacoes where chave like '${chave}:%' and pessoa_id = $1`, [await pessoaDe(secretaria)])
    type Segura = { tipo: string; codigo: string; motivo: string }
    type Solta = { soltou: string; qual: string; ainda_segura: string[]; abertas: Segura[] }
    const soltar = async (pessoa: string, qual: string | null) => (await um<{ r: Solta }>('select interno.soltar_limpeza($1, $2) as r', [pessoa, qual])).r
    /** Segura e devolve o código da guarda. */
    const segurar = async (pessoa: string, motivo: string) => (await um<{ r: string }>('select interno.segurar_limpeza($1, $2) as r', [pessoa, motivo])).r
    /** Recusado, sem estragar a transação do caso. */
    async function recusa(acao: () => Promise<unknown>, esperado: RegExp) {
      await db.exec('savepoint recusa')
      await assert.rejects(acao(), esperado)
      await db.exec('rollback to recusa')
    }
    const recusasAConferir = () => muitos<{ pessoa_id: string; ficha: string; pedido_id: string }>('select pessoa_id, ficha, pedido_id from interno.limpeza_recusas_a_conferir()')

    for (const [quando, dias] of [['antes', -10], ['depois', 2]] as const)
      it(`exclusão recusada ${quando} da retirada: segura a pessoa até alguém soltar, mesmo que a rotina só rode muito depois; o ensaio diz de quem é`, async () => {
        await seFosse(async () => {
          await direto(
            `insert into public.pedidos_titular (pessoa_id, tipo, texto, situacao, resposta, respondido_em, criado_em)
             values ($1, 'exclusao', 'Apaguem tudo', 'recusado', 'A lei manda guardar: processo fictício.', now() + make_interval(days => $2), now() + make_interval(days => $2))`,
            [a.id, dias],
          )
          const e = await ensaiar(60)
          assert.deepEqual([e.prontas, e.recusas_a_conferir, e.esperando], [0, 1, { recusa: 1 }])
          const [caso, ...outros] = await recusasAConferir()
          assert.deepEqual([caso.pessoa_id, caso.ficha, outros], [a.id, `/ministros/${a.id}`, []])
          await ligar()
          // a primeira rodada da vida já encontra o prazo vencido: avisa e não apaga; as seguintes também não
          for (const dia of [60, 61, 4000]) assert.deepEqual([(await rodar(dia)).apagadas, await impedimentos(a.id, dia)], [0, ['recusa']])
          const avisos = await avisosDe('limpeza-recusa')
          // os textos aprovados em 31/12/2026
          assert.deepEqual(avisos, [{
            link: `/ministros/${a.id}`,
            titulo: 'Exclusão recusada: confira',
            texto: 'Um pedido de exclusão desta pessoa foi recusado. Por segurança, os dados dela não são apagados até alguém conferir se a lei manda guardar. '
              + 'Veja a resposta dada e peça à equipe técnica para segurar ou liberar.',
          }], 'um aviso por recusa')
          const [presa] = await avisosDe('limpeza-presa')
          assert.deepEqual([presa.titulo, presa.texto], [
            'Dados esperando para sair',
            'Já passaram os 30 dias da retirada do consentimento desta pessoa, mas os dados dela ainda não saíram. Falta resolver: exclusão recusada por conferir.',
          ])
          const ditos = JSON.stringify([avisos, await avisosDe('limpeza-presa'), e])
          for (const x of [...a.segredos, 'Fictício', 'processo']) assert.ok(!ditos.includes(x), x)
          // conferida, a lei não manda guardar: alguém solta, e a rodada seguinte apaga, sem aviso novo
          assert.deepEqual(await soltar(a.id, caso.pedido_id), { soltou: 'recusa', qual: caso.pedido_id, ainda_segura: ['prazo'], abertas: [] })
          assert.deepEqual([await impedimentos(a.id), await recusasAConferir()], [[], []])
          assert.equal((await rodar(4001)).apagadas, 1)
          assert.deepEqual(await dadosDe(a.id), {})
          assert.equal((await avisosDe('limpeza-recusa')).length, 1)
        })
      })

    it('duas guardas na mesma ficha, cada uma com o seu motivo: soltar uma deixa a outra, e nada se apaga enquanto houver uma', async () => {
      await seFosse(async () => {
        const [g1, g2] = [await segurar(a.id, 'Processo A (fictício)'), await segurar(a.id, 'Processo B (fictício)')]
        assert.notEqual(g1, g2)
        const abertas = () => muitos('select id, motivo from interno.limpeza_guardas where pessoa_id = $1 and arquivado_em is null order by motivo', [a.id])
        const [A, B] = [{ id: g1, motivo: 'Processo A (fictício)' }, { id: g2, motivo: 'Processo B (fictício)' }]
        assert.deepEqual(await abertas(), [A, B])
        const asDuas = `(?=.*${g1} \\(Processo A \\(fictício)(?=.*${g2} \\(Processo B \\(fictício)`
        // sem dizer qual das duas, recusa e lista as duas, com o código e o motivo
        for (const qual of ['guarda', null]) await recusa(() => soltar(a.id, qual), new RegExp(`Diga o código${asDuas}`))
        assert.deepEqual(await abertas(), [A, B])
        // o processo A acabou: só a guarda dele sai, e a resposta diz qual ficou
        assert.deepEqual(await soltar(a.id, g1), {
          soltou: 'guarda', qual: A.motivo, ainda_segura: ['prazo', 'guarda'], abertas: [{ tipo: 'guarda', codigo: g2, motivo: B.motivo }],
        })
        await recusa(() => soltar(a.id, g1), new RegExp(`Seguram esta pessoa hoje: guarda ${g2}`))
        await ligar()
        assert.deepEqual([await impedimentos(a.id), (await rodar(60)).apagadas], [['guarda'], 0])
        // nem com uma só a palavra vale: quem a diz pode estar pensando na que já saiu
        await recusa(() => soltar(a.id, 'guarda'), new RegExp(`Diga o código.*guarda ${g2} \\(Processo B`))
        assert.deepEqual(await abertas(), [B])
        assert.deepEqual(await soltar(a.id, g2), { soltou: 'guarda', qual: B.motivo, ainda_segura: ['prazo'], abertas: [] })
        assert.equal((await rodar(61)).apagadas, 1)
      })
    })

    it('segurar duas vezes pelo mesmo motivo avisa que já há uma guarda; encerrada, o mesmo motivo pode voltar', async () => {
      await seFosse(async () => {
        const g = await segurar(a.id, 'Processo A (fictício)')
        await recusa(() => segurar(a.id, ' Processo A (fictício) '), new RegExp(`Já há uma guarda aberta com este motivo: ${g}`))
        await soltar(a.id, g)
        assert.notEqual(await segurar(a.id, 'Processo A (fictício)'), g)
      })
    })

    it('solta uma coisa de cada vez: encerrar a guarda não solta a recusa, nem uma recusa solta a outra; a recusa certa fica registrada, uma vez só', async () => {
      await seFosse(async () => {
        const g = await segurar(a.id, 'Outro processo (fictício)')
        await direto(recusada(antes), [a.id])
        await direto(recusada(depois), [a.id])
        assert.deepEqual(await impedimentos(a.id), ['guarda', 'recusa'])
        const [r1, r2] = (await recusasAConferir()).map((x) => x.pedido_id)
        for (const qual of [null, 'tudo', 'perfil', a.id])
          await recusa(() => soltar(a.id, qual), new RegExp(`Diga o código.*Seguram esta pessoa hoje: guarda ${g}.*recusa ${r1}.*recusa ${r2}`))
        await recusa(() => soltar(b.id, r1), /não está segura/)
        const deRecusa = (codigo: string) => ({ tipo: 'recusa', codigo, motivo: 'exclusão recusada por conferir' })
        assert.deepEqual(await soltar(a.id, g), {
          soltou: 'guarda', qual: 'Outro processo (fictício)', ainda_segura: ['prazo', 'recusa'], abertas: [deRecusa(r1), deRecusa(r2)],
        })
        await ligar()
        assert.equal((await rodar(60)).apagadas, 0)
        // a palavra não escolhe por ninguém: solta-se a que foi conferida, e a outra continua segurando
        await recusa(() => soltar(a.id, 'recusa'), new RegExp(`Diga o código.*${r1}.*${r2}`))
        assert.deepEqual(await soltar(a.id, r2), { soltou: 'recusa', qual: r2, ainda_segura: ['prazo', 'recusa'], abertas: [deRecusa(r1)] })
        assert.equal((await rodar(61)).apagadas, 0)
        await recusa(() => soltar(a.id, r2), new RegExp(`Seguram esta pessoa hoje: recusa ${r1}`))
        await recusa(() => soltar(a.id, 'recusa'), new RegExp(`Diga o código.*recusa ${r1}`))
        await recusa(
          () => db.query("insert into interno.limpeza_guardas (pessoa_id, motivo, pedido_id, arquivado_em) values ($1, 'De novo (fictício)', $2, now())", [a.id, r2]),
          /limpeza_guardas_pedido/,
        )
        assert.deepEqual(await soltar(a.id, r1), { soltou: 'recusa', qual: r1, ainda_segura: ['prazo'], abertas: [] })
        assert.equal((await rodar(62)).apagadas, 1)
      })
    })

    it('um aviso que não pode ser escrito não derruba a rodada: os outros casos seguem, e a falha aparece', async () => {
      await seFosse(async () => {
        const c = await pessoa()
        const d = await pessoa()
        await direto(`insert into public.termo_aceites (termo_id, pessoa_id, aceito_em, dado_sensivel) values (gen_random_uuid(), $1, now() + interval '3 days', true)`, [a.id])
        await segurar(d.id, 'Processo em andamento (fictício)')
        await db.exec(`
          create function interno.falha_de_mentira() returns trigger language plpgsql as $$ begin raise exception 'quebrou'; end $$;
          create trigger falha_de_mentira before insert on public.notificacoes for each row
            when (new.chave like 'limpeza-conferir:%') execute function interno.falha_de_mentira()`)
        await ligar()
        const r = await rodar(40)
        assert.deepEqual([r.apagadas, r.falhas, r.presas], [1, 1, 2])
        assert.deepEqual([await dadosDe(c.id), Object.keys(await dadosDe(a.id)).length > 0], [{}, true])
        assert.deepEqual((await avisosDe('limpeza-presa')).map((x) => x.link), [`/ministros/${d.id}`])
        assert.equal(
          (await avisosDe('limpeza-falhou'))[0].texto,
          'A rotina que apaga os dados de quem retirou o consentimento não terminou para 1 pessoa. Ela tenta de novo amanhã. Se o aviso se repetir, chame a equipe técnica.',
        )
      })
    })

    it('o aviso de uma recusa que não pode ser escrito: a rodada segue, os prontos saem, e a falha aparece, uma vez por pessoa', async () => {
      await seFosse(async () => {
        const [c, d] = [await pessoa(), await pessoa()]
        for (const p of [a.id, a.id, c.id]) await direto(recusada(antes), [p])
        await db.exec(`
          create function interno.falha_de_mentira() returns trigger language plpgsql as $$ begin raise exception 'quebrou'; end $$;
          create trigger falha_de_mentira before insert on public.notificacoes for each row
            when (new.chave like 'limpeza-recusa:%' and new.link = '/ministros/${a.id}') execute function interno.falha_de_mentira()`)
        await ligar()
        const r = await rodar(40)
        assert.deepEqual([r.apagadas, r.falhas, r.presas], [1, 1, 2])
        assert.deepEqual([await dadosDe(d.id), Object.keys(await dadosDe(a.id)).length > 0], [{}, true])
        assert.deepEqual((await avisosDe('limpeza-recusa')).map((x) => x.link), [`/ministros/${c.id}`])
        assert.match((await avisosDe('limpeza-falhou'))[0].texto, /não terminou para 1 pessoa\. /)
      })
    })

    it('a fila que não pode ser lida: ninguém sai, e a rodada não cai calada', async () => {
      await seFosse(async () => {
        await db.exec(`create or replace function interno.limpeza_fila(p_agora timestamptz) returns table (pessoa_id uuid, impedimentos text[], dados jsonb)
          language plpgsql stable set search_path = '' as $$ begin raise exception 'quebrou em segredo'; end $$`)
        await ligar()
        const antesDela = await dadosDe(a.id)
        assert.deepEqual(await rodar(40), { ligada: true, apagadas: 0, falhas: 0, presas: 0, arquivos_parados: 0, parou: true })
        assert.deepEqual(await dadosDe(a.id), antesDela)
        const [aviso, ...outros] = await avisosDe('limpeza-falhou')
        assert.deepEqual([aviso.titulo, outros], ['A limpeza dos dados falhou', []])
        assert.match(aviso.texto, /consentimento não terminou\. Ela tenta de novo amanhã/)
      })
    })

    it('o aviso de todo mês de quem está seguro por uma recusa ou guarda vai também ao administrador técnico, que é quem solta; os outros, não', async () => {
      await seFosse(async () => {
        const tecnico = await criarUsuario(db, 'tecnico.limpeza@teste.local', 'Técnico da Limpeza')
        await darPerfil(db, tecnico, 'admin_tecnico')
        const avisos = async () => (await muitos<{ texto: string }>("select texto from public.notificacoes where chave like 'limpeza-presa:%' and pessoa_id = $1", [await pessoaDe(tecnico)])).map((x) => x.texto)
        await ligar()
        await direto(cobranca('aberta'), [a.id])
        await rodar(30)
        assert.deepEqual(await avisos(), [])
        await direto(recusada(antes), [a.id])
        await rodar(100)
        const [texto, ...outros] = await avisos()
        assert.match(texto, /exclusão recusada por conferir/)
        assert.deepEqual(outros, [])
        await rodar(140)
        assert.equal((await avisos()).length, 2)
      })
    })

    it('segurar por um motivo da lei: só com o motivo escrito', async () => {
      await seFosse(async () => {
        await recusa(() => soltar(a.id, 'guarda'), /não está segura/)
        await assert.rejects(segurar(a.id, ' '), erroComCodigo('P0001'))
      })
    })

    it('segurar depois de apagado não responde sucesso; quem voltou depois pode ser segurado', async () => {
      await seFosse(async () => {
        await ligar()
        assert.equal((await rodar()).apagadas, 1)
        await db.exec('savepoint s')
        await assert.rejects(db.query('select interno.segurar_limpeza($1, $2)', [a.id, 'Processo em andamento (fictício)']), /já foram apagados em \d\d\/\d\d\/\d{4}/)
        await db.exec('rollback to s')
        await direto(`insert into public.termo_aceites (termo_id, pessoa_id, aceito_em, dado_sensivel) values (gen_random_uuid(), $1, now() + interval '40 days', true)`, [a.id])
        await db.query('select interno.segurar_limpeza($1, $2)', [a.id, 'Processo em andamento (fictício)'])
        assert.ok((await impedimentos(a.id)).includes('guarda'))
      })
    })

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
        await ligar()
        const antes = await fotografia()
        assert.equal((await rodar(29)).apagadas, 0)
        assert.deepEqual(diferenca(antes, await fotografia()), { novas: [], sumiram: [], mudou: [] })
      })
    })

    it('voltou atrás nos 30 dias: a exclusão para na hora, antes de a secretaria desfazer o desligamento; um pedido novo, depois, vale', async () => {
      await seFosse(async () => {
        await ligar()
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

    it('quem deu um sinal de volta não fica esquecido: o ensaio conta e diz de quem e por quê, e o aviso volta todo mês, com o motivo', async () => {
      await seFosse(async () => {
        await direto(`insert into public.termo_aceites (termo_id, pessoa_id, aceito_em, dado_sensivel) values (gen_random_uuid(), $1, now() + interval '3 days', true)`, [a.id])
        await direto(recusada(depois), [a.id])
        const dia = (await um<{ d: string }>("select to_char(interno.hoje_comep(now() + interval '3 days'), 'DD/MM/YYYY') as d")).d
        const e = await ensaiar(40)
        assert.deepEqual([e.prontas, e.esperando, e.voltas_a_conferir, e.recusas_a_conferir], [0, { voltou: 1, recusa: 1 }, 1, 1])
        const voltas = await muitos<{ pessoa_id: string; ficha: string; sinal: string }>('select pessoa_id, ficha, sinal from interno.limpeza_voltas_a_conferir()')
        assert.deepEqual(voltas, [{ pessoa_id: a.id, ficha: `/ministros/${a.id}`, sinal: 'aceite do termo' }])
        await ligar()
        const meses = new Set<string>()
        for (const n of [40, 41, 75, 400]) {
          const r = await rodar(n)
          assert.deepEqual([r.apagadas, r.presas], [0, 1])
          meses.add((await um<{ m: string }>("select to_char(interno.hoje_comep(now() + make_interval(days => $1)), 'YYYY-MM') as m", [n])).m)
        }
        const avisos = await avisosDe('limpeza-conferir')
        assert.equal(avisos.length, meses.size)
        assert.ok(avisos.every((x) => x.link === `/ministros/${a.id}`))
        assert.ok(avisos[0].texto.includes(`aceite do termo em ${dia}`), avisos[0].texto)
        assert.match(avisos[0].texto, /exclusão recusada por conferir/)
        for (const x of [...a.segredos, 'Fictício']) assert.ok(!JSON.stringify(avisos).includes(x))
      })
    })

    it('quem deu um sinal de volta também é avisado, uma vez só, já na rodada seguinte ao sinal, mesmo dentro dos 30 dias', async () => {
      await seFosse(async () => {
        await direto(`insert into public.termo_aceites (termo_id, pessoa_id, aceito_em, dado_sensivel) values (gen_random_uuid(), $1, now() + interval '3 days', true)`, [a.id])
        const dia = (await um<{ d: string }>("select to_char(interno.hoje_comep(now() + interval '3 days'), 'DD/MM/YYYY') as d")).d
        const dela = () => muitos<{ pessoa_id: string; titulo: string; texto: string; link: string }>(
          "select pessoa_id, titulo, texto, link from public.notificacoes where chave like 'limpeza-volta:%'")
        await rodar(4)
        assert.deepEqual(await dela(), [], 'desligada, ninguém é avisado')
        await ligar()
        for (const n of [4, 5, 40, 75]) await rodar(n)
        assert.deepEqual(await dela(), [{
          pessoa_id: a.id,
          titulo: 'Os seus dados não vão ser apagados',
          texto: `Você retirou o consentimento, mas depois houve um sinal de volta: aceite do termo em ${dia}. Por isso, nada é apagado. `
            + 'Se ainda quiser sair, peça de novo em Meu perfil › Privacidade; se quer ficar, confirme com a secretaria.',
          link: '/meu-perfil/privacidade',
        }])
      })
    })

    it('"Confirmado com a pessoa": o lembrete de todo mês para, o ensaio deixa de contar, e nada se apaga', async () => {
      await seFosse(async () => {
        await direto(`insert into public.termo_aceites (termo_id, pessoa_id, aceito_em, dado_sensivel) values (gen_random_uuid(), $1, now() + interval '3 days', true)`, [a.id])
        await ligar()
        assert.equal((await rodar(40)).presas, 1)
        const lembretes = await avisosDe('limpeza-conferir')
        const antes = lembretes.length
        const dia = (await um<{ d: string }>("select to_char(interno.hoje_comep(now() + interval '3 days'), 'DD/MM/YYYY') as d")).d
        assert.deepEqual(lembretes, [{
          link: `/ministros/${a.id}`,
          titulo: 'Confira se a pessoa ainda quer sair',
          texto: `Esta pessoa retirou o consentimento, mas depois houve um sinal de volta: aceite do termo em ${dia}. Por segurança, os dados dela não são apagados sozinhos. `
            + 'Se ela ainda quiser a exclusão, precisa pedir de novo.',
        }])
        await como(db, secretaria, () => db.query('select public.confirmar_volta($1)', [a.id]))
        for (const n of [75, 110, 400]) {
          const r = await rodar(n)
          assert.deepEqual([r.apagadas, r.presas, r.falhas], [0, 0, 0])
        }
        assert.equal((await avisosDe('limpeza-conferir')).length, antes, 'nenhum lembrete novo')
        assert.equal((await ensaiar(400)).voltas_a_conferir, 0)
        assert.notDeepEqual(await dadosDe(a.id), {})
      })
    })

    it('quem voltou e está ativo não vira aviso', async () => {
      await seFosse(async () => {
        await ligar()
        await direto("update public.associados set situacao = 'ativo', criado_em = now() + interval '1 day' where pessoa_id = $1", [a.id])
        assert.equal((await rodar(60)).presas, 0)
        assert.deepEqual(await muitos("select 1 from public.notificacoes where chave like 'limpeza-%'"), [])
      })
    })
  })

  describe('quem só teve o pedido de associação (#213)', () => {
    it('saem também o nome, a igreja e o título: do cadastro, não fica nada', async () => {
      await seFosse(async () => {
        const c = await pessoa('nenhuma')
        await direto('delete from public.associados where pessoa_id = $1', [c.id])
        await direto('delete from public.perfis_acesso where pessoa_id = $1', [c.id])
        await direto("delete from public.auditoria where tabela = 'associados' and dados_depois ->> 'pessoa_id' = $1", [c.id])
        await direto(
          `update public.pedidos_associacao set situacao = 'enviado', igreja_id = $2, igreja_bairro = 'Bairro Fictício', denominacao_informada = 'Denominação Fictícia',
             funcao = 'auxiliar', titulo_id = (select id from public.titulos_ministeriais limit 1), titulo_desde = '2015-01-01' where pessoa_id = $1`, [c.id, igreja])
        await direto("update public.evento_inscricoes set igreja = 'Igreja Fictícia' where pessoa_id = $1", [c.id])
        await como(db, c.usuario, () => db.query('select public.apagar_meu_pedido(null, true)'))
        await ligar()
        assert.deepEqual(await impedimentos(c.id, 29), ['prazo'])
        assert.deepEqual(await impedimentos(c.id, 30), [])
        await apagar(c.id)
        assert.deepEqual(await dadosDe(c.id), {})
        assert.equal((await um<{ nome: string }>('select nome from public.pessoas where id = $1', [c.id])).nome, 'Pessoa apagada (LGPD)')
        assert.deepEqual(
          await um('select igreja_id, igreja_informada, igreja_bairro, denominacao_informada, funcao, titulo_id, titulo_desde from public.pedidos_associacao where pessoa_id = $1', [c.id]),
          { igreja_id: null, igreja_informada: null, igreja_bairro: null, denominacao_informada: null, funcao: null, titulo_id: null, titulo_desde: null },
        )
        assert.deepEqual(await um('select nome, igreja from public.evento_inscricoes where pessoa_id = $1', [c.id]), { nome: 'Pessoa apagada (LGPD)', igreja: null })
      })
    })
  })

  describe('a mesma pessoa em duas fichas (a conta que foi ligada ao cadastro da secretaria, #112)', () => {
    /** A ligação deixa a ficha da conta arquivada e sem login, e o login vai para o cadastro da secretaria. */
    async function ligadas() {
      await db.exec(`create table if not exists public.ligacoes_cadastro (
        id uuid primary key default gen_random_uuid(), codigo_id uuid, pessoa_id uuid not null, conta_pessoa_id uuid not null, usuario_id uuid,
        ligado_em timestamptz, arquivado_em timestamptz, criado_em timestamptz not null default now())`)
      const conta = await pessoa('nenhuma')
      await direto('delete from public.associados where pessoa_id = $1', [conta.id])
      await direto('delete from public.perfis_acesso where pessoa_id = $1', [conta.id])
      await direto("delete from public.auditoria where tabela = 'associados' and dados_depois ->> 'pessoa_id' = $1", [conta.id])
      await direto("update public.pedidos_associacao set situacao = 'desistiu' where pessoa_id = $1", [conta.id])
      await direto('update public.pessoas set usuario_id = null, arquivado_em = now() where id = $1', [conta.id])
      await direto(
        `insert into public.ligacoes_cadastro (codigo_id, pessoa_id, conta_pessoa_id, usuario_id, ligado_em)
         values ((select id from public.codigos_acesso limit 1), $1, $2, $3, now() - interval '10 days')`,
        [a.id, conta.id, a.usuario],
      )
      return conta
    }

    it('a limpeza alcança as duas fichas, com os arquivos das duas, e a lista das exclusões leva as duas', async () => {
      await seFosse(async () => {
        const conta = await ligadas()
        const e = await ensaiar()
        assert.equal(e.prontas, 1, 'é uma pessoa só')
        assert.equal(e.dados.telefone, 2)
        assert.deepEqual(e.arquivos, { credenciais: 2, documentos: 6 })
        await ligar()
        assert.equal((await rodar()).apagadas, 1)
        assert.deepEqual(await dadosDe(a.id), {})
        assert.deepEqual(await dadosDe(conta.id), {}, 'o nome e a igreja da segunda ficha são os do associado, que ficam')
        const arquivos = await muitos<{ caminho: string }>('select caminho from interno.arquivos_da_limpeza(500)')
        assert.equal(arquivos.filter((x) => x.caminho.startsWith(`pessoas/${conta.id}/`)).length, 3)
        const lista = (await um<{ l: { pessoa_id: string }[] }>('select interno.exclusoes_feitas() as l')).l
        assert.deepEqual(lista.map((x) => x.pessoa_id).sort(), [a.id, conta.id].sort())
      })
    })

    it('o login excluído à mão no painel não separa as duas fichas', async () => {
      await seFosse(async () => {
        const conta = await ligadas()
        // o banco esvazia as duas ligações com o login (on delete set null)
        await direto('update public.pessoas set usuario_id = null where id = $1', [a.id])
        await direto('update public.ligacoes_cadastro set usuario_id = null where pessoa_id = $1', [a.id])
        await ligar()
        assert.equal((await rodar()).apagadas, 1)
        assert.deepEqual([await dadosDe(a.id), await dadosDe(conta.id)], [{}, {}])
      })
    })

    it('refazer: a ficha da conta sai com a da pessoa; sozinha na lista, sem a retirada dela, é recusada', async () => {
      await seFosse(async () => {
        const conta = await ligadas()
        const em = (await um<{ em: string }>("select now() + interval '30 days' as em")).em
        const refazer = async (...quem: string[]) =>
          (await um<{ r: Record<string, unknown> }>('select interno.refazer_exclusoes($1::jsonb, true) as r', [JSON.stringify(quem.map((pessoa_id) => ({ pessoa_id, em })))])).r
        await relogio(31)
        assert.deepEqual((await refazer(conta.id)).recusadas, [{ pessoa_id: conta.id, impedimentos: ['sem_retirada'] }])
        assert.deepEqual(await refazer(a.id, conta.id), { ensaio: false, refeitas: 1, sem_dado: 1, nao_encontradas: 0, recusadas: [] })
        assert.deepEqual([await dadosDe(a.id), await dadosDe(conta.id)], [{}, {}])
      })
    })

    it('o que segura uma das fichas segura a pessoa', async () => {
      await seFosse(async () => {
        const conta = await ligadas()
        await direto("insert into public.pedidos_troca_igreja (pessoa_id, igreja_informada) values ($1, 'Outra')", [conta.id])
        assert.deepEqual(await impedimentos(a.id), ['pedido_pendente'])
        await direto("update public.pedidos_troca_igreja set situacao = 'recusado' where pessoa_id = $1", [conta.id])
        await direto("insert into public.pedidos_titular (pessoa_id, tipo, texto, situacao, resposta, respondido_em) values ($1, 'exclusao', 'Texto fictício', 'recusado', 'A lei manda guardar.', now() - interval '20 days')", [conta.id])
        await db.query('select interno.segurar_limpeza($1, $2)', [conta.id, 'Processo em andamento (fictício)'])
        assert.deepEqual(await impedimentos(a.id), ['guarda', 'recusa'])
        // e quem solta pela ficha da pessoa alcança as duas
        const codigos = (await muitos<{ codigo: string }>('select codigo from interno.limpeza_presa_por($1)', [a.id])).map((x) => x.codigo)
        assert.equal(codigos.length, 2)
        for (const codigo of codigos) await db.query('select interno.soltar_limpeza($1, $2)', [a.id, codigo])
        assert.deepEqual(await impedimentos(a.id), [])
      })
    })

    it('soltar pela ficha antiga, a da conta: a lista e a resposta trazem o que segura as duas', async () => {
      const segurar = async (pessoa: string, motivo: string) => (await um<{ r: string }>('select interno.segurar_limpeza($1, $2) as r', [pessoa, motivo])).r
      const soltar = async (pessoa: string, qual: string) =>
        (await um<{ r: { ainda_segura: string[]; abertas: { codigo: string }[] } }>('select interno.soltar_limpeza($1, $2) as r', [pessoa, qual])).r
      await seFosse(async () => {
        const conta = await ligadas()
        const [antiga, nova] = [await segurar(conta.id, 'Processo A (fictício)'), await segurar(a.id, 'Processo B (fictício)')]
        await db.exec('savepoint s')
        await assert.rejects(soltar(conta.id, 'guarda'), new RegExp(`(?=.*${antiga})(?=.*${nova})`))
        await db.exec('rollback to s')
        const r = await soltar(conta.id, antiga)
        assert.deepEqual([r.ainda_segura, r.abertas.map((x) => x.codigo)], [['prazo', 'guarda'], [nova]])
        assert.deepEqual((await soltar(conta.id, nova)).abertas, [])
        assert.deepEqual(await impedimentos(a.id), [])
      })
      // a ligação desfeita: cada ficha volta a responder só por si
      await seFosse(async () => {
        const conta = await ligadas()
        const [antiga] = [await segurar(conta.id, 'Processo A (fictício)'), await segurar(a.id, 'Processo B (fictício)')]
        await direto('update public.ligacoes_cadastro set arquivado_em = now() where conta_pessoa_id = $1', [conta.id])
        assert.deepEqual((await soltar(conta.id, antiga)).abertas, [])
        assert.deepEqual(await impedimentos(a.id), ['guarda'])
      })
    })

    it('a ligação desfeita, a de outro login e a ficha que voltou a ser usada ficam de fora', async () => {
      for (const sql of [
        'update public.ligacoes_cadastro set arquivado_em = now() where conta_pessoa_id = $1',
        'update public.ligacoes_cadastro set ligado_em = null where conta_pessoa_id = $1',
        'update public.ligacoes_cadastro set usuario_id = gen_random_uuid() where conta_pessoa_id = $1',
        'update public.pessoas set arquivado_em = null where id = $1',
      ])
        await seFosse(async () => {
          const conta = await ligadas()
          await direto(sql, [conta.id])
          await ligar()
          assert.equal((await rodar()).apagadas, 1)
          assert.notDeepEqual(await dadosDe(conta.id), {}, sql)
        })
    })

    it('quem pediu a retirada pela conta e depois a ligou ao cadastro: voltou', async () => {
      await seFosse(async () => {
        const conta = await ligadas()
        await direto('update public.pedidos_titular set pessoa_id = $1 where id = $2', [conta.id, a.retirada])
        await direto("update public.pedidos_titular set criado_em = now() - interval '5 days', respondido_em = now() - interval '5 days' where id = $1", [a.retirada])
        assert.deepEqual(await impedimentos(conta.id, 4000), [], 'a ligação foi antes do pedido')
        await direto("update public.ligacoes_cadastro set ligado_em = now() - interval '3 days' where conta_pessoa_id = $1", [conta.id])
        assert.deepEqual(await impedimentos(conta.id, 4000), ['voltou'])
      })
    })
  })

  describe('ligada', () => {
    let antes: Foto
    let depois: Foto

    before(async () => {
      await ligar()
      antes = await fotografia()
      assert.deepEqual(await rodar(), { ligada: true, apagadas: 1, falhas: 0, presas: 0, arquivos_parados: 0 })
      depois = await fotografia()
    })

    it('só muda quem pediu, e só o que está na lista; todas as colunas da lista mudam', async () => {
      const { novas, sumiram, mudou } = diferenca(antes, depois)
      const daA = (l: Record<string, unknown>) => JSON.stringify([l.pessoa_id, l.usuario_id, l.user_id, l.id]).match(new RegExp(`${a.id}|${a.usuario}`)) !== null
      const correcaoDaA = [...antes.get('public.pedidos_correcao')!.values()].filter((l) => l.pessoa_id === a.id).map((l) => l.id)
      for (const m of mudou)
        assert.ok(daA(m.depois) || correcaoDaA.includes(m.depois.pedido_id), `mudou uma linha de outra pessoa: ${m.tabela}.${m.coluna}`)
      const naLista = (await muitos<{ c: string }>(`select tabela || '.' || coluna as c from interno.limpeza_o_que_sai() ${DE_QUEM_JA_FOI}`)).map((x) => x.c)
      const mudaram = new Set(mudou.filter((m) => !m.tabela.startsWith('auth.') && !CARIMBOS.has(m.coluna)).map((m) => `${m.tabela}.${m.coluna}`))
      assert.deepEqual([...mudaram].sort(), [...naLista].sort())
      // as linhas ficam: só somem as chaves do login
      assert.deepEqual([...new Set(sumiram.map((s) => s.tabela))].sort(), [...TUDO_DO_LOGIN].sort())
      assert.ok(sumiram.every((s) => s.linha.user_id === a.usuario))
      assert.deepEqual([...new Set(novas.map((l) => l.onde))].sort(), ['interno.limpezas_dados', 'public.auditoria'])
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

    it('apagar o texto de um aviso que tinha falhado não é sinal do envio: o destaque "avisos atrasados" continua (#253)', async () => {
      await seFosse(async () => {
        const [c, d] = [await pessoa(), await pessoa('nenhuma')]
        // d nunca foi associado: o texto sai também do sino da secretaria
        for (const t of ['associados', 'perfis_acesso']) await direto(`delete from public.${t} where pessoa_id = $1`, [d.id])
        await direto("delete from public.auditoria where tabela = 'associados' and dados_depois ->> 'pessoa_id' = $1", [d.id])
        await direto("update public.pedidos_associacao set situacao = 'enviado', decisao_em = null where pessoa_id = $1", [d.id])
        await como(db, d.usuario, () => db.query('select public.apagar_meu_pedido(null, true)'))
        // b espera um aviso há 50 minutos, com o envio parado: nenhuma tentativa nos últimos 20
        await direto("insert into public.notificacao_preferencias (pessoa_id, ativou_em, silencio_noite) values ($1, now() - interval '5 hours', false)", [b.id])
        await direto("update public.inscricoes_push set criado_em = now() - interval '5 hours'")
        await direto("insert into public.notificacoes (pessoa_id, tipo, titulo, texto, criado_em) values ($1, 'recado', 'Aviso fictício', 'Um texto.', now() - interval '50 minutes')", [b.id])
        const daSecretaria = "n.pessoa_id <> $2 and n.chave like 'exclusao-do-pedido:%' and n.texto like '%Ministro Fictício%'"
        const falharam = (
          await muitos<{ id: string }>(`select n.id from public.notificacoes n where (n.pessoa_id = $1 and n.titulo like 'Recado segredo%') or (${daSecretaria})`, [c.id, d.id])
        ).map((x) => x.id)
        assert.ok(falharam.length >= 2, 'o de c e o da secretaria sobre d')
        await direto('update public.notificacoes set push_tentativas = 3 where id = any ($1)', [falharam])
        await direto("update public.notificacoes set atualizado_em = now() - interval '20 minutes', push_enviado_em = null")
        const atrasados = async () =>
          (await como(db, secretaria, () => db.query<{ s: { atrasados: number } }>('select public.situacao_dos_avisos() as s'))).rows[0].s.atrasados
        assert.equal(await atrasados(), 1)
        assert.equal((await rodar()).apagadas, 2)
        assert.deepEqual(await muitos('select distinct texto from public.notificacoes where id = any ($1)', [falharam]), [{ texto: TROCA }], 'a limpeza continua limpando')
        assert.equal(await atrasados(), 1)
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
        assert.equal((await rodar(31)).arquivos_parados, 0)
        assert.equal((await rodar(33)).arquivos_parados, 4)
        const aviso = await muitos<{ titulo: string; texto: string }>("select titulo, texto from public.notificacoes where chave = 'limpeza-arquivos:' || interno.hoje_comep(now() + interval '33 days') and pessoa_id = $1", [
          await pessoaDe(presidencia),
        ])
        assert.equal(aviso.length, 1)
        assert.match(aviso[0].texto, /^4 arquivos /)
      })
    })

    it('o arquivo de nome diferente na pasta da pessoa não é apagado sozinho, mas é avisado; o de pagamento, não', async () => {
      await seFosse(async () => {
        await arquivo('documentos', `pessoas/${a.id}/identidade.pdf`)
        await direto("delete from storage.objects where name ~ ('^pessoas/' || $1 || '/(foto|comprovante)-') or bucket_id = 'credenciais'", [a.id])
        assert.deepEqual(await muitos('select * from interno.arquivos_da_limpeza(500)'), [])
        // uma subpasta com um nome dos nossos também não é da lista: o balde aceita, e ninguém a apagaria
        await arquivo('documentos', `pessoas/${a.id}/pasta/foto-2.jpg`)
        assert.deepEqual(await muitos('select * from interno.arquivos_da_limpeza(500)'), [])
        assert.equal((await rodar(31)).arquivos_parados, 2)
      })
    })

    it('o arquivo mandado por uma página que ficou aberta depois da limpeza é avisado; o de quem voltou, não', async () => {
      await seFosse(async () => {
        await direto('delete from storage.objects')
        await direto("insert into storage.objects (bucket_id, name, created_at) values ('documentos', $1, now() + interval '31 days')", [`pessoas/${a.id}/foto-9.jpg`])
        assert.equal((await rodar(31)).arquivos_parados, 1)
        await direto(`insert into public.termo_aceites (termo_id, pessoa_id, aceito_em, dado_sensivel) values (gen_random_uuid(), $1, now() + interval '40 days', true)`, [a.id])
        assert.equal((await rodar(41)).arquivos_parados, 0)
      })
    })

    it('o arquivo que chegou depois da limpeza não entra na lista', async () => {
      await seFosse(async () => {
        await direto("insert into storage.objects (bucket_id, name, created_at) values ('documentos', $1, now() + interval '31 days')", [`pessoas/${a.id}/foto-9.jpg`])
        const lista = await muitos<{ caminho: string }>('select * from interno.arquivos_da_limpeza(500)')
        assert.equal(lista.length, 4)
        assert.ok(!lista.some((x) => x.caminho.endsWith('foto-9.jpg')))
      })
    })
  })

  describe('os limites e as falhas', () => {
    it('no máximo tantas pessoas por dia, mesmo com duas rodadas no dia, da resposta mais antiga para a mais nova; o resto fica para a seguinte', async () => {
      await seFosse(async () => {
        const [c, d, e] = [await pessoa(), await pessoa(), await pessoa()]
        for (const [p, dias] of [[d, 3], [c, 2], [e, 1]] as const)
          await direto('update public.pedidos_titular set respondido_em = now() - make_interval(days => $2) where id = $1', [p.retirada, dias])
        await direto("update public.associados set criado_em = '2021-01-01'")
        await direto("update public.perfis_acesso set criado_em = '2021-01-01'")
        await direto("update public.auditoria set ocorrido_em = '2021-01-01'")
        await db.exec('update interno.limpeza_config set por_dia = 2')
        assert.equal((await rodar(40)).apagadas, 2)
        assert.deepEqual([await dadosDe(c.id), await dadosDe(d.id)], [{}, {}])
        assert.notDeepEqual(await dadosDe(e.id), {})
        assert.equal((await rodar(40)).apagadas, 0, 'no mesmo dia, mais ninguém')
        assert.equal((await rodar(41)).apagadas, 1)
      })
      for (const fora of [0, 21]) await assert.rejects(db.query('update interno.limpeza_config set por_dia = $1', [fora]), erroComCodigo('23514'))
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
        await ligar()
        await db.exec('savepoint s')
        await assert.rejects(apagar(c.id), /sobrou/i)
        await db.exec('rollback to s')
        assert.notDeepEqual(await dadosDe(c.id), {})
      })
    })

    it('desligada no meio da rodada: quem ainda não saiu fica, e não vira aviso de falha', async () => {
      await seFosse(async () => {
        await pessoa()
        await pessoa()
        await db.exec(`
          create function interno.desliga_no_meio() returns trigger language plpgsql as $$ begin perform interno.desligar_limpeza_dados(); return null; end $$;
          create trigger desliga_no_meio after insert on interno.limpezas_dados for each row execute function interno.desliga_no_meio()`)
        const r = await rodar()
        assert.deepEqual([r.apagadas, r.falhas], [1, 0])
      })
    })

    it('quem passou do prazo e está preso por uma pendência: um aviso por mês, que abre a ficha e diz o que falta, sem o nome', async () => {
      await seFosse(async () => {
        const c = await pessoa()
        await direto("insert into public.pedidos_troca_igreja (pessoa_id, igreja_informada) values ($1, 'Outra')", [c.id])
        const mes = async (dias: number) => (await um<{ m: string }>("select to_char(now() + make_interval(days => $1), 'YYYY-MM') as m", [dias])).m
        assert.equal((await rodar(30)).presas, 1)
        assert.equal((await rodar(30)).presas, 1)
        await rodar(65)
        const avisos = await muitos<{ link: string; texto: string; chave: string }>(
          "select link, texto, chave from public.notificacoes where chave like 'limpeza-presa:%' and pessoa_id = $1 order by chave",
          [await pessoaDe(presidencia)],
        )
        assert.equal(avisos.length, new Set([await mes(30), await mes(65)]).size)
        assert.equal(avisos[0].link, `/ministros/${c.id}`)
        assert.match(avisos[0].texto, /pedido sem resposta/)
        for (const x of [...c.segredos, 'Fictício']) assert.ok(!avisos[0].texto.includes(x))
      })
    })
  })

  describe('depois de restaurar uma cópia antiga', () => {
    type Refeitas = { ensaio: boolean; refeitas?: number; a_refazer?: number; sem_dado: number; nao_encontradas: number; recusadas: { pessoa_id: string; impedimentos: string[] }[] }
    const listaFeita = async () => (await um<{ l: { pessoa_id: string; em: string }[] }>('select interno.exclusoes_feitas() as l')).l
    const refazer = (l: unknown, apagar = true) =>
      daquiA(50, async () => (await um<{ r: Refeitas }>('select interno.refazer_exclusoes($1::jsonb, $2) as r', [JSON.stringify(l), apagar])).r)

    it('a lista das exclusões só tem códigos e a hora; refazer apaga de novo, mesmo desligada, e recusa quem lá consta ativo', async () => {
      const lista = await listaFeita()
      assert.deepEqual(lista.map((x) => Object.keys(x).sort()), [['em', 'pessoa_id']])
      assert.equal(lista[0].pessoa_id, a.id)
      const em = lista[0].em
      await seFosse(async () => {
        await db.query('select interno.desligar_limpeza_dados()')
        const c = await pessoa()
        const lista2 = [...lista, { pessoa_id: c.id, em }, { pessoa_id: b.id, em }, { pessoa_id: crypto.randomUUID(), em }]
        const resto = { sem_dado: 1, nao_encontradas: 1, recusadas: [{ pessoa_id: b.id, impedimentos: ['associado_ativo', 'perfil', 'sem_retirada'] }] }
        // sem dizer "true", só conta
        const antes = await fotografia()
        const ensaio = await daquiA(50, async () => (await um<{ r: Refeitas }>('select interno.refazer_exclusoes($1::jsonb) as r', [JSON.stringify(lista2)])).r)
        assert.deepEqual(ensaio, { ensaio: true, a_refazer: 1, ...resto })
        assert.deepEqual(diferenca(antes, await fotografia()), { novas: [], sumiram: [], mudou: [] })
        assert.deepEqual(await refazer(lista2), { ensaio: false, refeitas: 1, ...resto })
        assert.deepEqual(await dadosDe(c.id), {})
        assert.notDeepEqual(await dadosDe(b.id), {})
      })
      for (const errada of [null, {}, [{ nome: 'x' }], [{ pessoa_id: a.id }], [{ pessoa_id: a.id, em: null }]])
        await seFosse(() => assert.rejects(refazer(errada), erroComCodigo('P0001')))
    })

    it('refazer recusa quem não teve a retirada atendida, a hora no futuro, a hora de antes dos 30 dias e a exclusão recusada, e diz por quê', async () => {
      await seFosse(async () => {
        const [c, nunca] = [await pessoa(), await pessoa('nenhuma')]
        await direto("update public.associados set situacao = 'desligado' where pessoa_id = $1", [nunca.id])
        await direto('delete from public.perfis_acesso where pessoa_id = $1', [nunca.id])
        const porque = async (p: Pessoa, dias: number) => {
          const em = (await um<{ em: string }>('select now() + make_interval(days => $1) as em', [dias])).em
          const r = await refazer([{ pessoa_id: p.id, em }])
          assert.equal(r.refeitas, 0)
          return r.recusadas[0].impedimentos
        }
        assert.deepEqual(await porque(nunca, 30), ['sem_retirada'])
        assert.deepEqual(await porque(c, 60), ['data_no_futuro'])
        assert.deepEqual(await porque(c, 29), ['prazo'])
        await direto(
          "insert into public.pedidos_titular (pessoa_id, tipo, texto, situacao, resposta, respondido_em, criado_em) values ($1, 'exclusao', 'Texto fictício', 'recusado', 'A lei manda guardar.', now(), now())",
          [c.id],
        )
        assert.deepEqual(await porque(c, 30), ['recusa'])
        // nem direto na função de uma pessoa
        await db.exec('savepoint s')
        await assert.rejects(db.query("select interno.apagar_dados_da_pessoa($1, now() + interval '30 days')", [nunca.id]), /sem_retirada/)
        await db.exec('rollback to s')
        for (const p of [c, nunca]) assert.equal((await dadosDe(p.id)).telefone, 1)
      })
    })

    it('refazer não apaga quem voltou depois do dia da lista, mesmo que já tenha saído outra vez', async () => {
      const lista = await listaFeita()
      const depois = "now() + interval '40 days'"
      for (const volta of [
        `insert into public.perfis_acesso (pessoa_id, perfil, criado_em, arquivado_em) values ($1, 'secretaria', ${depois}, ${depois})`,
        `insert into public.termo_aceites (termo_id, pessoa_id, aceito_em, dado_sensivel) values (gen_random_uuid(), $1, ${depois}, true)`,
        `insert into public.pedidos_titular (pessoa_id, tipo, texto, situacao, resposta, respondido_em, criado_em) values ($1, 'retirada', 'Texto', 'desistiu', 'Resposta', ${depois}, ${depois})`,
      ])
        await seFosse(async () => {
          await direto(volta, [a.id])
          await direto("update public.pessoas set telefone = '94991113333' where id = $1", [a.id])
          const { recusadas } = await refazer(lista)
          assert.equal(recusadas[0].pessoa_id, a.id)
          assert.ok(recusadas[0].impedimentos.includes('voltou'))
          assert.equal((await dadosDe(a.id)).telefone, 1)
        })
    })

    it('a carga de uma cópia nunca deixa a limpeza ligada', async () => {
      await seFosse(async () => {
        const linha = (await um<{ l: unknown }>('select to_jsonb(c) as l from interno.limpeza_config c')).l
        // como no roteiro da restauração: sem os gatilhos comuns, esvazia e carrega
        await db.exec("set session_replication_role = replica; truncate interno.limpeza_config")
        await db.query('insert into interno.limpeza_config select * from jsonb_populate_record(null::interno.limpeza_config, $1::jsonb)', [JSON.stringify(linha)])
        await db.exec('set session_replication_role = origin')
        assert.deepEqual(await um('select ligada, marca from interno.limpeza_config'), { ligada: false, marca: null })
      })
    })

    it('ligada em outro banco (a cópia inteira): a primeira rodada não apaga ninguém, desliga e avisa; nem os arquivos saem', async () => {
      await seFosse(async () => {
        const c = await pessoa()
        await db.exec("update interno.limpeza_config set marca = 'outro-banco'")
        assert.deepEqual(await muitos('select * from interno.arquivos_da_limpeza(500)'), [])
        await db.exec('savepoint s')
        await assert.rejects(apagar(c.id), /desligada/)
        await db.exec('rollback to s')
        const r = await rodar()
        assert.deepEqual([r.ligada, r.copia_restaurada], [false, true])
        assert.notDeepEqual(await dadosDe(c.id), {})
        assert.equal((await um<{ l: boolean }>('select ligada as l from interno.limpeza_config')).l, false)
        assert.deepEqual(
          await muitos("select titulo, texto from public.notificacoes where chave like 'limpeza-copia:%' and pessoa_id = $1", [await pessoaDe(presidencia)]),
          [{
            titulo: 'A limpeza dos dados foi desligada',
            texto: 'O banco voltou de uma cópia de segurança ou mudou de servidor. Nenhum dado é apagado até a equipe técnica conferir quem desistiu e ligar de novo.',
          }],
        )
        // ligar de novo, com o número do ensaio, põe a marca deste banco
        await db.query('select interno.ligar_limpeza_dados((interno.ensaiar_limpeza_dados() ->> \'prontas\')::integer)')
        assert.equal((await rodar()).apagadas, 1)
      })
    })
  })

  describe('quem pode', () => {
    it('ninguém do aplicativo chama nada da limpeza nem lê as tabelas dela; o servidor só lê a lista dos arquivos', async () => {
      const funcoes = await muitos<{ f: string; anon: boolean; logado: boolean; servidor: boolean }>(
        `select p.oid::regprocedure::text as f, has_function_privilege('anon', p.oid, 'execute') as anon,
                has_function_privilege('authenticated', p.oid, 'execute') as logado, has_function_privilege('service_role', p.oid, 'execute') as servidor
         from pg_proc p join pg_namespace s on s.oid = p.pronamespace
         where s.nspname in ('public', 'interno') and p.proname ~ 'limpeza|exclusoes|apagar_dados|marca_do_banco'`,
      )
      assert.ok(funcoes.length >= 20, `${funcoes.length}`)
      assert.deepEqual(funcoes.filter((f) => f.anon || f.logado), [])
      assert.deepEqual(funcoes.filter((f) => f.servidor).map((f) => f.f).sort(), ['arquivos_da_limpeza(integer)', 'interno.arquivos_da_limpeza(integer)'])
      for (const quem of [null, a.usuario, secretaria, presidencia])
        for (const sql of ['select * from public.arquivos_da_limpeza(10)', 'select interno.rodar_limpeza_dados()', 'select * from interno.limpezas_dados', 'select * from interno.limpeza_guardas', 'update interno.limpeza_config set ligada = true'])
          await assert.rejects(como(db, quem, () => db.query(sql)), erroComCodigo('42501'))
    })

    it('fora da limpeza, as travas de sempre continuam: o e-mail de quem tem login e o pedido encerrado', async () => {
      await assert.rejects(db.query("update public.pessoas set email = null where id = $1", [b.id]), erroComCodigo('P0001'))
      await assert.rejects(db.query('update public.pedidos_associacao set observacoes = null where pessoa_id = $1', [b.id]), erroComCodigo('P0001'))
      await assert.rejects(db.query('update public.pedidos_troca_igreja set observacao = null where pessoa_id = $1', [b.id]), erroComCodigo('P0001'))
    })
  })
})
