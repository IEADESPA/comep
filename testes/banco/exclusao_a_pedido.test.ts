// A exclusão a pedido (telas 23.7, 23.8 e 23.9; issues #213 e #97): quem está no pedido de associação apaga os próprios dados, quem saiu
// tem uma página só durante os 30 dias, e a volta atrás é da pessoa e da secretaria. Quem tocou em "Mudei de ideia" no prazo não perde a volta
// porque a secretaria demorou (coordenação, 31/12/2026).
// Dados de mentira. Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { aplicarMigracao, como, criarBanco, criarUsuario, darPerfil, erroComCodigo, hojeEmBelem } from './ambiente.ts'

type Exclusao = {
  situacao: 'nenhuma' | 'esperando' | 'nos_30_dias' | 'voltando' | 'passou'
  so_esta_pagina: boolean
  nome: string
  numero: string | null
  pedido_em: string | null
  responder_ate: string | null
  saiu_em: string | null
  voltar_ate: string | null
  sai_em: string | null
  limpeza_ligada: boolean
  conferindo: boolean
  tem_pedido: boolean
  se_pedir_hoje: string | null
  sinal_de_volta: string | null
}
type Linha = {
  id: string; pessoa_id: string; etapa: string; sai_em: string | null; voltar_ate: string | null; falta: string | null
  pode_parar: boolean; tem_desligamento: boolean; do_pedido: boolean; apagado_em: string | null; numero: string | null
  pode_confirmar: boolean; volta_confirmada_em: string | null
}
type Pessoa = { usuario: string; id: string; nome: string }

const daqui = (dias: number) => {
  const d = new Date(`${hojeEmBelem()}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}
const diz = (trecho: RegExp) => (e: unknown) => trecho.test((e as Error).message)

describe('A exclusão a pedido (#213 e #97)', () => {
  let db: PGlite
  let secretaria: string
  let presidencia: string
  let igreja: string
  let titulo: string
  let n = 0

  const um = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]
  const muitos = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows
  const rpc = async <T>(usuario: string | null, chamada: string, params: unknown[] = []) =>
    como(db, usuario, async () => (await db.query<{ r: T }>(`select public.${chamada} as r`, params)).rows[0].r)
  const relogio = (dias: number) =>
    db.exec(`create or replace function interno.limpeza_agora() returns timestamptz language sql stable set search_path = ''
             as $$ select now() + make_interval(days => ${dias}) $$`)
  async function daquiA<T>(dias: number, acao: () => Promise<T>): Promise<T> {
    await relogio(dias)
    try {
      return await acao()
    } finally {
      await relogio(0)
    }
  }
  async function comLimpeza<T>(acao: () => Promise<T>): Promise<T> {
    await db.exec('update interno.limpeza_config set ligada = true, marca = interno.marca_do_banco()')
    try {
      return await acao()
    } finally {
      await db.exec('update interno.limpeza_config set ligada = false')
    }
  }
  const exclusao = (p: Pessoa) => rpc<Exclusao>(p.usuario, 'minha_exclusao()')
  const mudar = (p: Pessoa) => rpc<null>(p.usuario, 'mudar_de_ideia()')
  const apagarPedido = (p: Pessoa, motivo: string | null = null, entendi = true) =>
    rpc<string | null>(p.usuario, 'apagar_meu_pedido($1, $2)::text', [motivo, entendi])
  const parar = (quem: string | null, p: Pessoa, como_pediu = 'Pediu por telefone (fictício)') =>
    rpc<null>(quem, 'desfazer_desligamento($1, $2)', [p.id, como_pediu])
  const lista = (quem: string) => rpc<Linha[]>(quem, 'pedidos_de_exclusao()')
  const linhaDe = async (p: Pessoa, quem = secretaria) => (await lista(quem)).find((l) => l.pessoa_id === p.id)
  /** A pessoa tocou em "Mudei de ideia" neste dia depois da resposta, e não hoje. */
  const tocouNoDia = (p: Pessoa, dias: number) =>
    direto('update public.pedidos_titular set desistiu_em = now() + make_interval(days => $2) where pessoa_id = $1 and desistiu_em is not null', [p.id, dias])
  const confirmar = (quem: string | null, p: Pessoa) => rpc<null>(quem, 'confirmar_volta($1)', [p.id])
  const situacaoDoAssociado = async (p: Pessoa) =>
    um<{ situacao: string; numero_registro: number }>('select situacao, numero_registro from public.associados where pessoa_id = $1', [p.id])
  const avisosPara = async (usuario: string, titulo_: string) =>
    muitos<{ texto: string }>(
      `select n.texto from public.notificacoes n join public.pessoas p on p.id = n.pessoa_id where p.usuario_id = $1 and n.titulo = $2`, [usuario, titulo_])

  async function pessoa(): Promise<Pessoa> {
    const nome = `Ministro Fictício ${++n}`
    const usuario = await criarUsuario(db, `pessoa${n}@teste.local`, nome)
    return { usuario, nome, id: (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [usuario])).id }
  }
  async function associado(...perfis: string[]): Promise<Pessoa> {
    const p = await pessoa()
    await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [p.id])
    for (const perfil of perfis) await darPerfil(db, p.usuario, perfil)
    return p
  }
  /** Pediu a retirada e a diretoria atendeu: saiu do COMEP hoje. */
  async function queSaiu(...perfis: string[]): Promise<Pessoa> {
    const p = await associado(...perfis)
    await sair(p)
    return p
  }
  /** O cadastro que a secretaria já tinha, ligado à conta que a pessoa abriu sozinha (#112). Sem associação: só o nome, pela API. */
  async function comContaLigada(associada = true, conta?: Pessoa): Promise<Pessoa & { conta: string }> {
    conta ??= await pessoa()
    const cadastro = associada
      ? await rpc<string>(secretaria, 'cadastrar_associado($1, null, null, $2, null, $3, null, null, null, null, false, false)', [conta.nome, titulo, igreja])
      : await como(db, secretaria, async () => (await db.query<{ id: string }>('insert into public.pessoas (nome) values ($1) returning id', [conta.nome])).rows[0].id)
    const preparo = await rpc<{ codigo: string }>(secretaria, 'preparar_ligacao($1, $2, $3, true, true)', [cadastro, conta.id, []])
    assert.equal((await rpc<{ situacao: string }>(conta.usuario, 'usar_codigo_ligado($1)', [preparo.codigo])).situacao, 'ligada')
    return { ...conta, id: cadastro, conta: conta.id }
  }
  /** Pede a retirada e a diretoria atende. */
  async function sair(p: Pessoa) {
    const id = await rpc<string>(p.usuario, 'pedir_retirada($1, true)', [null])
    await rpc(presidencia, 'responder_pedido_titular($1, true, $2)', [id, 'Resposta fictícia.'])
  }
  const guardarArquivo = (ficha: string) =>
    db.query("insert into storage.objects (bucket_id, name) values ('documentos', $1)", [`pessoas/${ficha}/foto-1.jpg`])
  const arquivosQueVe = (usuario: string) =>
    como(db, usuario, async () => (await db.query<{ name: string }>("select name from storage.objects where bucket_id = 'documentos' order by name")).rows.map((x) => x.name))
  /** Sem os gatilhos: a linha que a tela levaria muitos passos para fazer. */
  async function direto(sql: string, params: unknown[] = []) {
    await db.exec('set session_replication_role = replica')
    try {
      return await db.query<{ id: string }>(sql, params)
    } finally {
      await db.exec('set session_replication_role = origin')
    }
  }
  async function candidato(situacao: string | null = 'enviado'): Promise<Pessoa & { pedido: string | null }> {
    const p = await pessoa()
    await db.query("update public.pessoas set telefone = '94991234567' where id = $1", [p.id])
    if (!situacao) return { ...p, pedido: null }
    const r = await direto(
      `insert into public.pedidos_associacao (pessoa_id, situacao, igreja_id, igreja_informada, denominacao_informada, igreja_bairro, funcao, titulo_id, titulo_desde,
         comprovante_caminho, observacoes, mensagem_pendencia, declara_principios_fe, declara_estatuto, consente_lgpd, criado_em, enviado_em)
       values ($1, $2::public.situacao_pedido, $3, 'Igreja Fictícia', 'Denominação Fictícia', 'Bairro Fictício', 'auxiliar', $4, '2015-01-01', 'pessoas/x/comprovante-1.pdf',
         'Texto fictício', case when $2 = 'pendencia' then 'Falta algo' end, true, true, true, now() - interval '9 days', now() - interval '9 days') returning id`,
      [p.id, situacao, igreja, titulo],
    )
    return { ...p, pedido: r.rows[0].id }
  }
  /** Um pedido que o banco aceita de quem pode pedir: quem não pode é recusado pela trava, e não por faltar algo. */
  const mandarPedido = (p: Pessoa) =>
    db.query(
      `insert into public.pedidos_associacao (pessoa_id, igreja_id, funcao, titulo_id, titulo_desde, comprovante_caminho, declara_principios_fe, declara_estatuto, consente_lgpd)
       values ($1, $2, 'auxiliar', $3, '2015-01-01', $4, true, true, true)`,
      [p.id, igreja, titulo, `pessoas/${p.id}/comprovante-1.pdf`],
    )
  const ligarNoCelular = (p: Pessoa) =>
    db.query("select public.registrar_inscricao_push($1, 'BOr4qKxS0Pj1t9pZ8sLmQwErTyUiOp1234567890abcdefghijk', 'aBcDeFgHiJkLmNoP', 'Celular fictício')", [`https://fcm.googleapis.com/fcm/send/ficticio-${p.id}`])
  /** O que a pessoa lê no sino, pela API. */
  const sinoDe = async (usuario: string) =>
    (await rpc<{ itens: { titulo: string; texto: string }[]; nao_lidas: number }>(usuario, 'minhas_notificacoes(100)'))
  /** A rotina da limpeza passa 30 dias depois e apaga esta pessoa. */
  const apagarOsDados = (p: Pessoa) =>
    comLimpeza(() => daquiA(30, () => db.query('select interno.apagar_dados_da_pessoa($1)', [p.id])))
  const pedidoDe = async (id: string | null) => (await um<{ situacao: string }>('select situacao from public.pedidos_associacao where id = $1', [id])).situacao

  before(async () => {
    db = await criarBanco()
    // o que a limpeza toca no login, como em limpeza_dados.test.ts
    await db.exec(`
      alter table auth.users
        add column phone text unique, add column raw_app_meta_data jsonb, add column banned_until timestamptz, add column deleted_at timestamptz,
        add column email_change text default '', add column phone_change text default '', add column confirmation_token text default '',
        add column recovery_token text default '', add column email_change_token_new text default '',
        add column email_change_token_current text default '', add column phone_change_token text default '',
        add column reauthentication_token text default '';
      create table auth.identities (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users (id));
      create table auth.mfa_factors (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users (id));
      create table auth.one_time_tokens (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users (id));`)
    secretaria = await criarUsuario(db, 'secretaria.exclusao@teste.local', 'Secretaria Fictícia')
    await darPerfil(db, secretaria, 'secretaria')
    presidencia = await criarUsuario(db, 'presidencia.exclusao@teste.local', 'Presidência Fictícia')
    await darPerfil(db, presidencia, 'presidencia')
    igreja = (await um<{ id: string }>("insert into public.igrejas (nome) values ('Igreja Fictícia da Exclusão') returning id")).id
    titulo = (await um<{ id: string }>('select id from public.titulos_ministeriais limit 1')).id
  })

  describe('o que a pessoa vê', () => {
    it('sem pedido: nenhuma; pedido mandado: esperando, com o prazo da resposta', async () => {
      const p = await associado()
      assert.equal((await exclusao(p)).situacao, 'nenhuma')
      await rpc(p.usuario, 'pedir_retirada($1, true)', [null])
      const e = await exclusao(p)
      assert.equal(e.situacao, 'esperando')
      assert.ok(e.responder_ate)
      assert.equal(e.so_esta_pagina, false)
      assert.equal(e.voltar_ate, null)
    })

    it('com a limpeza desligada, não há data em que os dados saem; a de voltar atrás continua certa', async () => {
      const e = await exclusao(await queSaiu())
      assert.equal(e.situacao, 'nos_30_dias')
      assert.equal(e.so_esta_pagina, true)
      assert.equal(e.sai_em, null)
      assert.equal(e.limpeza_ligada, false)
      assert.equal(e.voltar_ate, daqui(29))
      assert.equal(e.saiu_em, hojeEmBelem())
    })

    it('com a limpeza ligada, a data aparece sozinha: é o dia em que a rotina apaga', async () => {
      const p = await queSaiu()
      await comLimpeza(async () => {
        assert.equal((await exclusao(p)).sai_em, daqui(30))
        assert.deepEqual((await um<{ r: string[] }>('select interno.limpeza_impedimentos($1, now() + interval \'29 days\') as r', [p.id])).r, ['prazo'])
        assert.deepEqual((await um<{ r: string[] }>('select interno.limpeza_impedimentos($1, now() + interval \'30 days\') as r', [p.id])).r, [])
      })
    })

    it('com algo pendente, a data some e vem "conferindo", sem o motivo', async () => {
      const p = await queSaiu()
      await direto("insert into interno.limpeza_guardas (pessoa_id, motivo) values ($1, 'Motivo fictício da lei')", [p.id])
      await comLimpeza(async () => {
        const e = await exclusao(p)
        assert.equal(e.sai_em, null)
        assert.equal(e.conferindo, true)
        assert.doesNotMatch(JSON.stringify(e), /fictício da lei|guarda/)
      })
    })

    it('depois dos 30 dias: passou, sem data nenhuma', async () => {
      const p = await queSaiu()
      const e = await daquiA(30, () => exclusao(p))
      assert.equal(e.situacao, 'passou')
      assert.equal(e.voltar_ate, null)
      assert.equal(e.sai_em, null)
    })

    it('o visitante sem login não chama', async () => {
      await assert.rejects(rpc(null, 'minha_exclusao()'), erroComCodigo('42501'))
    })
  })

  describe('nos 30 dias, uma página só: quem recusa é o banco', () => {
    let p: Pessoa
    before(async () => { p = await queSaiu() })

    it('em todas as tabelas e arquivos, o banco mostra o mesmo que a um login sem cadastro (fora o próprio nome)', async () => {
      const semCadastro = await pessoa()
      await direto('update public.pessoas set usuario_id = null where id = $1', [semCadastro.id])
      const comum = await associado()
      await guardarArquivo(p.id)
      await guardarArquivo(comum.id)
      const tabelas = (await muitos<{ t: string }>(
        `select format('%I.%I', n.nspname, c.relname) as t from pg_class c join pg_namespace n on n.oid = c.relnamespace
         where c.relkind in ('r', 'p', 'v') and (n.nspname = 'public' or c.oid = 'storage.objects'::regclass)
           and has_any_column_privilege('authenticated', c.oid, 'select')`)).map((x) => x.t)
      const quantas = (q: Pessoa) => como(db, q.usuario, async () => {
        const r: Record<string, number> = {}
        for (const tabela of tabelas) r[tabela] = Number((await db.query<{ n: number }>(`select count(*) as n from ${tabela}`)).rows[0].n)
        return r
      })
      const [trancado, estranho, livre] = [await quantas(p), await quantas(semCadastro), await quantas(comum)]
      assert.ok(tabelas.length > 30)
      assert.deepEqual(trancado, { ...estranho, 'public.pessoas': 1 })
      for (const tabela of ['public.associados', 'storage.objects']) assert.ok(livre[tabela] > trancado[tabela], tabela)
    })
    it('não edita o cadastro, não pede correção, não pede associação e não liga aviso no celular', async () => {
      // os mesmos dois pedidos, de quem pode: o banco aceita. A recusa de baixo é a trava, e não um dado que falta
      const livre = await candidato(null)
      await como(db, livre.usuario, async () => { await mandarPedido(livre); await ligarNoCelular(livre) })
      await como(db, p.usuario, async () => {
        assert.equal((await db.query("update public.pessoas set telefone = '94990000000' returning id")).rows.length, 0)
        await assert.rejects(mandarPedido(p), erroComCodigo('42501'))
        await assert.rejects(ligarNoCelular(p), erroComCodigo('42501'))
        await assert.rejects(db.query("insert into public.pedidos_correcao (pessoa_id, pedido_por, campo, texto) values ($1, $1, 'telefone', 'x')", [p.id]))
        await assert.rejects(db.query("select public.pedir_retirada(null, true)"), erroComCodigo('42501'))
      })
    })
    it('vale para a sessão que já estava aberta: a mesma conta, um minuto antes e um depois', async () => {
      const q = await associado()
      await como(db, q.usuario, async () => assert.equal((await db.query('select id from public.associados where pessoa_id = $1', [q.id])).rows.length, 1))
      const id = await rpc<string>(q.usuario, 'pedir_retirada($1, true)', [null])
      await rpc(presidencia, 'responder_pedido_titular($1, true, $2)', [id, 'Resposta fictícia.'])
      await como(db, q.usuario, async () => assert.equal((await db.query('select id from public.associados where pessoa_id = $1', [q.id])).rows.length, 0))
    })
    it('baixar os dados continua', async () => {
      const dados = await rpc<unknown>(p.usuario, 'meus_dados()')
      assert.match(JSON.stringify(dados), /"situacao":"desligado"/)
    })
    it('baixar os dados leva também as digitais cadastradas (#99), só as dela', async () => {
      const q = await associado()
      const outra = await associado()
      for (const [dono, aparelho] of [[q, 'Celular fictício'], [outra, 'Computador fictício']] as const)
        await db.query('insert into public.digitais (pessoa_id, chave_id, aparelho) values ($1, gen_random_uuid(), $2)', [dono.id, aparelho])
      const aparelhos = async (d: Pessoa) => (await rpc<{ digitais: { aparelho: string }[] }>(d.usuario, 'meus_dados()')).digitais.map((x) => x.aparelho)
      assert.deepEqual(await aparelhos(q), ['Celular fictício'])
      await sair(q)
      assert.equal((await exclusao(q)).so_esta_pagina, true)
      assert.deepEqual(await aparelhos(q), ['Celular fictício'])
      assert.deepEqual(await aparelhos(outra), ['Computador fictício'])
    })
    it('depois dos 30 dias, com a limpeza desligada, continua numa página só (limite conhecido)', async () => {
      assert.equal((await daquiA(45, () => exclusao(p))).so_esta_pagina, true)
    })
    it('quem saiu por outro motivo, sem retirada, não é trancado', async () => {
      const q = await associado()
      await rpc(presidencia, "registrar_desligamento($1, 'I', current_date, 'Pedido por carta (fictício)')", [q.id])
      assert.equal((await exclusao(q)).so_esta_pagina, false)
    })
    it('quem tem outro perfil de acesso (o administrador técnico) não é trancado', async () => {
      const q = await queSaiu('admin_tecnico')
      assert.equal((await exclusao(q)).so_esta_pagina, false)
    })
  })

  describe('"Mudei de ideia"', () => {
    it('antes da resposta: o pedido fecha, e a pessoa continua associada', async () => {
      const p = await associado()
      await rpc(p.usuario, 'pedir_retirada($1, true)', [null])
      await mudar(p)
      assert.equal((await exclusao(p)).situacao, 'nenhuma')
      assert.equal((await situacaoDoAssociado(p)).situacao, 'ativo')
      assert.equal((await avisosPara(secretaria, 'Desistiu da exclusão')).length, 1)
      // o segundo toque não faz nada de novo
      await assert.rejects(mudar(p), diz(/Não há pedido para cancelar/))
      assert.equal((await avisosPara(secretaria, 'Desistiu da exclusão')).length, 1)
    })

    it('pedir e desistir, muitas vezes: o sino mostra só o último aviso desta pessoa', async () => {
      const p = await associado()
      const dela = async () => (await sinoDe(secretaria)).itens.filter((i) => i.texto.includes(`${p.nome} `)).map((i) => i.titulo)
      for (let i = 0; i < 3; i++) {
        await rpc(p.usuario, 'pedir_retirada($1, true)', [null])
        assert.deepEqual(await dela(), ['Retirada do consentimento'])
        await mudar(p)
        assert.deepEqual(await dela(), ['Desistiu da exclusão'])
      }
    })

    it('depois da saída: a exclusão para, a secretaria é avisada, e a pessoa espera na mesma página', async () => {
      const p = await queSaiu()
      await mudar(p)
      const e = await exclusao(p)
      assert.equal(e.situacao, 'voltando')
      assert.equal(e.so_esta_pagina, true)
      assert.equal(e.voltar_ate, null, 'ela já pediu: não há prazo para mostrar')
      assert.equal((await situacaoDoAssociado(p)).situacao, 'desligado', 'quem desfaz o desligamento é a secretaria')
      const avisos = await avisosPara(secretaria, 'Quer voltar ao COMEP')
      assert.equal(avisos.length, 1)
      assert.equal(avisos[0].texto, `${p.nome}, nº ${e.numero}, mudou de ideia no prazo: nada é apagado. Desfaça o desligamento: a pessoa está esperando.`)
      await comLimpeza(async () =>
        assert.ok((await um<{ r: string[] }>("select interno.limpeza_impedimentos($1, now() + interval '60 days') as r", [p.id])).r.includes('desistiu')))
      await assert.rejects(mudar(p), diz(/Não há pedido para cancelar/))
    })

    it('a resposta que a secretaria deu, com a data dela, não muda', async () => {
      const p = await queSaiu()
      const antes = await um("select resposta, respondido_em, respondido_por from public.pedidos_titular where pessoa_id = $1", [p.id])
      await mudar(p)
      assert.deepEqual(await um("select resposta, respondido_em, respondido_por from public.pedidos_titular where pessoa_id = $1", [p.id]), antes)
    })

    it('vale no 29º dia; no 30º recusa e manda para a assembleia', async () => {
      const p = await queSaiu()
      await assert.rejects(daquiA(30, () => mudar(p)), diz(/30 dias para voltar atrás terminaram.*assembleia/))
      await daquiA(29, () => mudar(p))
      assert.equal((await exclusao(p)).situacao, 'voltando')
    })

    it('sem pedido e sem login, recusa', async () => {
      await assert.rejects(mudar(await associado()), diz(/Não há pedido para cancelar/))
      await assert.rejects(rpc(null, 'mudar_de_ideia()'), erroComCodigo('42501'))
    })

    it('dados já apagados: não volta', async () => {
      const p = await queSaiu()
      await direto(
        "insert into interno.limpezas_dados (pessoa_id, pedido_id, o_que) select pessoa_id, id, '{}' from public.pedidos_titular where pessoa_id = $1", [p.id])
      await assert.rejects(mudar(p), diz(/já foram apagados/))
      await assert.rejects(parar(secretaria, p), diz(/já foram apagados/))
    })
  })

  describe('a secretaria desfaz o desligamento', () => {
    it('dentro dos 30 dias: volta ativo, com o mesmo número, e a pessoa é avisada', async () => {
      const p = await associado()
      const antes = await situacaoDoAssociado(p)
      const id = await rpc<string>(p.usuario, 'pedir_retirada($1, true)', [null])
      await rpc(secretaria, 'responder_pedido_titular($1, true, $2)', [id, 'Resposta fictícia.'])
      await mudar(p)
      await parar(secretaria, p)
      assert.deepEqual(await situacaoDoAssociado(p), antes)
      const e = await exclusao(p)
      assert.equal(e.situacao, 'nenhuma')
      assert.equal(e.so_esta_pagina, false)
      assert.equal((await avisosPara(p.usuario, 'Você voltou ao COMEP')).length, 1)
      assert.equal((await um<{ n: number }>(
        'select count(*)::int n from public.desligamentos d join public.associados a on a.id = d.associado_id where a.pessoa_id = $1 and d.arquivado_em is null', [p.id])).n, 0)
      await assert.rejects(parar(secretaria, p), diz(/Não há exclusão para parar/))
    })

    it('também sem a pessoa ter tocado em nada (ela telefonou)', async () => {
      const p = await queSaiu()
      await parar(secretaria, p)
      assert.equal((await situacaoDoAssociado(p)).situacao, 'ativo')
      const guardado = await um<{ como_desistiu: string; por: string }>(
        `select t.como_desistiu, p.usuario_id as por from public.pedidos_titular t join public.pessoas p on p.id = t.desistiu_por where t.pessoa_id = $1`, [p.id])
      assert.deepEqual(guardado, { como_desistiu: 'Pediu por telefone (fictício)', por: secretaria })
    })

    it('o aviso que pedia para desfazer, ou responder, sai do sino da secretaria e da presidência; o de outra pessoa e o registro ficam', async () => {
      const outra = await queSaiu()
      await mudar(outra)
      const tocou = await queSaiu()
      await mudar(tocou)
      const telefonou = await queSaiu()
      const doSino = async (quem: string, p: Pessoa) => (await sinoDe(quem)).itens.filter((i) => i.texto.includes(p.nome)).map((i) => i.titulo)
      for (const [p, aviso] of [[tocou, 'Quer voltar ao COMEP'], [telefonou, 'Retirada do consentimento']] as const) {
        for (const quem of [secretaria, presidencia]) assert.deepEqual(await doSino(quem, p), [aviso])
        await parar(secretaria, p)
        for (const quem of [secretaria, presidencia]) assert.deepEqual(await doSino(quem, p), [])
        assert.equal((await avisosPara(presidencia, aviso)).filter((a) => a.texto.includes(p.nome)).length, 1, 'o aviso continua guardado')
        assert.equal((await sinoDe(p.usuario)).itens.filter((i) => i.titulo === 'Você voltou ao COMEP').length, 1)
      }
      for (const quem of [secretaria, presidencia]) assert.deepEqual(await doSino(quem, outra), ['Quer voltar ao COMEP'])
      await rpc(tocou.usuario, 'pedir_retirada($1, true)', [null])
      assert.deepEqual(await doSino(secretaria, tocou), ['Retirada do consentimento'], 'o pedido novo avisa de novo')
    })

    it('não ganha nada que não tinha, e o que tinha não volta sozinho: só o perfil Ministro', async () => {
      const p = await associado('tesouraria')
      await direto("insert into public.mandatos (pessoa_id, cargo, inicio, fim) values ($1, 'primeiro_tesoureiro', current_date - 10, current_date + 300)", [p.id])
      const id = await rpc<string>(p.usuario, 'pedir_retirada($1, true)', [null])
      await rpc(presidencia, 'responder_pedido_titular($1, true, $2)', [id, 'Resposta fictícia.'])
      await assert.rejects(parar(secretaria, p), diz(/quem desfaz é a presidência/))
      assert.equal((await linhaDe(p, secretaria))?.pode_parar, false)
      assert.equal((await linhaDe(p, presidencia))?.pode_parar, true)
      await parar(presidencia, p)
      assert.deepEqual((await muitos<{ perfil: string }>('select perfil from public.perfis_acesso where pessoa_id = $1 and arquivado_em is null', [p.id])).map((x) => x.perfil), ['ministro'])
      assert.equal((await um<{ n: number }>(
        'select count(*)::int n from public.mandatos m where m.pessoa_id = $1 and m.arquivado_em is null and interno.fim_efetivo(m) >= current_date', [p.id])).n, 0)
    })

    it('a pessoa tocou no 29º dia, e a secretaria só abriu depois do prazo: conta o dia em que ela tocou, e a saída se desfaz sem assembleia', async () => {
      for (const dia of [30, 90]) {
        const p = await associado()
        const antes = await situacaoDoAssociado(p)
        await sair(p)
        await mudar(p)
        await tocouNoDia(p, 29)
        await daquiA(dia, async () => {
          const e = await exclusao(p)
          assert.deepEqual([e.situacao, e.so_esta_pagina, e.voltar_ate], ['voltando', true, null], `${dia}º dia: espera na mesma página`)
          assert.deepEqual(await linhaDe(p).then((l) => [l?.etapa, l?.voltar_ate, l?.pode_parar, l?.tem_desligamento]), ['voltando', null, true, true])
          await parar(secretaria, p)
        })
        assert.deepEqual(await situacaoDoAssociado(p), antes, 'ativa, com o mesmo número')
        assert.equal((await exclusao(p)).situacao, 'nenhuma')
      }
    })

    it('quem não tocou no prazo: depois dos 30 dias, recusa e manda para a assembleia', async () => {
      const p = await queSaiu()
      await daquiA(30, async () => {
        await assert.rejects(parar(secretaria, p), diz(/a volta é só pela assembleia/))
        assert.deepEqual(await linhaDe(p).then((l) => [l?.etapa, l?.pode_parar]), ['passou', false])
      })
      await daquiA(29, () => parar(secretaria, p))
    })

    it('o toque de uma saída antiga não vale para a nova: quem voltou, saiu de novo e não tocou vai para a assembleia', async () => {
      const p = await queSaiu()
      await mudar(p)
      await parar(secretaria, p)
      await sair(p)
      await daquiA(30, () => assert.rejects(parar(secretaria, p), diz(/a volta é só pela assembleia/)))
    })

    it('quem era da diretoria e tocou no prazo: também depois dele, só a presidência desfaz', async () => {
      const p = await queSaiu('tesouraria')
      await mudar(p)
      await daquiA(60, async () => {
        await assert.rejects(parar(secretaria, p), diz(/quem desfaz é a presidência/))
        await parar(presidencia, p)
      })
      assert.equal((await situacaoDoAssociado(p)).situacao, 'ativo')
    })

    it('quem tocou, mas voltou pela assembleia antes de a secretaria desfazer, não é desfeito outra vez, nem se sair de novo', async () => {
      const p = await queSaiu()
      await mudar(p)
      await direto('update public.associados set arquivado_em = now() where pessoa_id = $1', [p.id])
      await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em, assembleia_data) values ($1, 'assembleia', current_date, current_date)", [p.id])
      const recusa = () => daquiA(60, async () => {
        assert.equal((await linhaDe(p))?.etapa, 'desistiu')
        await assert.rejects(parar(secretaria, p), diz(/Não há exclusão para parar/))
      })
      await recusa()
      await rpc(presidencia, "registrar_desligamento($1, 'I', current_date, 'Pedido por carta (fictício)')", [p.id])
      await recusa()
    })

    it('só a secretaria e a presidência; a pessoa não se desfaz sozinha; e precisa dizer como ela pediu', async () => {
      const p = await queSaiu()
      const outro = await associado('tesouraria')
      for (const quem of [outro.usuario, p.usuario]) await assert.rejects(parar(quem, p), erroComCodigo('42501'))
      await assert.rejects(parar(null, p), erroComCodigo('42501'))
      await assert.rejects(parar(secretaria, p, '  '), diz(/Escreva como a pessoa pediu/))
      await assert.rejects(parar(secretaria, await associado()), diz(/Não há exclusão para parar/))
      assert.equal((await situacaoDoAssociado(p)).situacao, 'desligado')
    })

    it('quem já estava desligado por outro motivo: a exclusão para, e continua desligado', async () => {
      const p = await associado()
      await rpc(presidencia, "registrar_desligamento($1, 'I', current_date, 'Pedido por carta (fictício)')", [p.id])
      const id = await rpc<string>(p.usuario, 'pedir_retirada($1, true)', [null])
      await rpc(presidencia, 'responder_pedido_titular($1, true, $2)', [id, 'Resposta fictícia.'])
      assert.equal((await linhaDe(p))?.tem_desligamento, false)
      await parar(secretaria, p)
      assert.equal((await situacaoDoAssociado(p)).situacao, 'desligado')
      assert.equal((await exclusao(p)).situacao, 'nenhuma')
    })

    it('voltou e pediu de novo: vale o pedido novo, do começo', async () => {
      const p = await queSaiu()
      await parar(secretaria, p)
      const id = await rpc<string>(p.usuario, 'pedir_retirada($1, true)', [null])
      await rpc(presidencia, 'responder_pedido_titular($1, true, $2)', [id, 'Resposta fictícia.'])
      const e = await exclusao(p)
      assert.equal(e.situacao, 'nos_30_dias')
      assert.equal(e.so_esta_pagina, true)
      await parar(secretaria, p)
      assert.equal((await situacaoDoAssociado(p)).situacao, 'ativo')
    })
  })

  describe('quem está só no pedido de associação', () => {
    it('apaga tudo de uma vez: o pedido fecha, a retirada nasce atendida e a secretaria é avisada', async () => {
      const c = await candidato()
      assert.equal(await apagarPedido(c, 'Motivo fictício'), null, 'com a limpeza desligada, não há data')
      assert.equal(await pedidoDe(c.pedido), 'desistiu')
      const e = await exclusao(c)
      assert.equal(e.situacao, 'nos_30_dias')
      assert.equal(e.so_esta_pagina, false, 'continua com as abas, como na tela 23.7')
      assert.equal(e.tem_pedido, true)
      assert.equal(e.voltar_ate, daqui(29))
      const avisos = await avisosPara(secretaria, 'Desistiu e pediu para apagar os dados')
      assert.equal(avisos.length, 1)
      assert.doesNotMatch(avisos[0].texto, /Motivo fictício/)
      assert.equal((await linhaDe(c))?.do_pedido, true)
      await assert.rejects(apagarPedido(c), diz(/já pediu para apagar/))
    })

    it('com a limpeza ligada, devolve o dia: 30 dias do pedido', async () => {
      const c = await candidato()
      assert.equal((await exclusao(c)).se_pedir_hoje, null)
      await comLimpeza(async () => {
        assert.equal((await exclusao(c)).se_pedir_hoje, daqui(30))
        assert.equal(await apagarPedido(c), daqui(30))
        assert.equal((await exclusao(c)).se_pedir_hoje, null)
      })
    })

    it('"Continuar com o pedido" devolve o pedido ao ponto em que estava', async () => {
      for (const situacao of ['enviado', 'pendencia']) {
        const c = await candidato(situacao)
        await apagarPedido(c)
        await mudar(c)
        assert.equal(await pedidoDe(c.pedido), situacao)
        assert.equal((await exclusao(c)).situacao, 'nenhuma')
        await apagarPedido(c) // e pode pedir de novo
        assert.equal(await pedidoDe(c.pedido), 'desistiu')
      }
    })

    it('sem pedido mandado também vale; e o pedido novo, nos 30 dias, aponta o caminho', async () => {
      const c = await candidato(null)
      await apagarPedido(c)
      await como(db, c.usuario, () => assert.rejects(db.query(
        `insert into public.pedidos_associacao (pessoa_id, igreja_informada, declara_principios_fe, declara_estatuto, consente_lgpd) values ($1, 'X', true, true, true)`, [c.id]),
        diz(/Mudei de ideia/)))
    })

    it('recusa: já na assembleia, já associado, com perfil, sem o Entendi, motivo longo e sem login', async () => {
      const naAssembleia = await candidato('aguardando_assembleia')
      await assert.rejects(apagarPedido(naAssembleia), diz(/já foi para a assembleia/))
      assert.equal(await pedidoDe(naAssembleia.pedido), 'aguardando_assembleia')
      await assert.rejects(apagarPedido(await associado()), diz(/quem ainda não é do COMEP/))
      const comPerfil = await candidato()
      await darPerfil(db, comPerfil.usuario, 'admin_tecnico')
      await assert.rejects(apagarPedido(comPerfil), diz(/quem ainda não é do COMEP/))
      const c = await candidato()
      await assert.rejects(apagarPedido(c, null, false), diz(/Entendi/))
      await assert.rejects(apagarPedido(c, 'x'.repeat(2001)), diz(/2\.000/))
      await assert.rejects(rpc(null, 'apagar_meu_pedido(null, true)'), erroComCodigo('42501'))
      assert.equal(await pedidoDe(c.pedido), 'enviado')
    })

    it('quem ganhou o perfil da secretaria depois não para a própria exclusão', async () => {
      const p = await candidato()
      await apagarPedido(p)
      await darPerfil(db, p.usuario, 'secretaria')
      await assert.rejects(parar(p.usuario, p), diz(/Não há exclusão para parar/))
    })

    it('tudo ou nada: se o aviso falhar, o pedido não fecha', async () => {
      const c = await candidato()
      await db.exec("alter table public.notificacoes add constraint quebra_do_teste check (titulo <> 'Desistiu e pediu para apagar os dados') not valid")
      try {
        await assert.rejects(apagarPedido(c))
      } finally {
        await db.exec('alter table public.notificacoes drop constraint quebra_do_teste')
      }
      assert.equal(await pedidoDe(c.pedido), 'enviado')
      assert.equal((await exclusao(c)).situacao, 'nenhuma')
    })

    it('apagar e continuar, muitas vezes: o sino mostra só o último aviso desta pessoa, e ninguém é impedido', async () => {
      const [c, outra] = [await candidato(), await candidato()]
      await apagarPedido(outra)
      const dela = async (usuario: string) => (await sinoDe(usuario)).itens.filter((i) => i.texto.includes(`${c.nome} `)).map((i) => i.titulo)
      const naoLidas = (await sinoDe(secretaria)).nao_lidas
      for (let i = 0; i < 5; i++) {
        await apagarPedido(c)
        for (const quem of [secretaria, presidencia]) assert.deepEqual(await dela(quem), ['Desistiu e pediu para apagar os dados'])
        await mudar(c)
        for (const quem of [secretaria, presidencia]) assert.deepEqual(await dela(quem), ['Continua com o pedido de associação'])
      }
      assert.equal((await sinoDe(secretaria)).nao_lidas, naoLidas + 1)
      assert.equal(await pedidoDe(c.pedido), 'enviado')
      // o registro dos avisos fica, e o da outra pessoa não é tocado
      const guardados = await muitos<{ fora: boolean }>(
        `select n.arquivado_em is not null as fora from public.notificacoes n join public.pessoas p on p.id = n.pessoa_id where p.usuario_id = $1 and n.texto like $2`, [secretaria, `${c.nome} %`])
      assert.equal(guardados.length, 10)
      assert.equal(guardados.filter((g) => !g.fora).length, 1)
      assert.equal((await sinoDe(secretaria)).itens.filter((i) => i.texto.includes(`${outra.nome} `)).length, 1)
    })

    it('depois de apagado, o nome não fica nos avisos de ninguém; fica o registro de que o aviso existiu', async () => {
      const [c, fica] = [await candidato(), await candidato()]
      await apagarPedido(fica)
      await apagarPedido(c)
      await mudar(c)
      // também o pedido feito pelo outro caminho, que a secretaria responde
      const id = await rpc<string>(c.usuario, 'pedir_retirada($1, true)', [null])
      await rpc(secretaria, 'responder_pedido_titular($1, false, $2)', [id, 'Desistiu (fictício).'])
      await apagarPedido(c)
      const comNome = (nome: string) => muitos(
        `select id from public.notificacoes where titulo ilike '%' || $1 || '%' or texto ilike '%' || $1 || '%'`, [nome])
      const registro = () => muitos(
        `select n.id, n.pessoa_id, n.titulo, n.quando, n.link, n.arquivado_em from public.notificacoes n
         where n.chave in (select x || t.id from public.pedidos_titular t, unnest('{retirada:,exclusao-do-pedido:,exclusao-desistiu:}'::text[]) x where t.pessoa_id = $1) order by n.id`, [c.id])
      const [antes, doOutro] = [await registro(), (await comNome(`${fica.nome} `)).length]
      assert.ok((await comNome(`${c.nome} `)).length >= 8, 'quatro avisos, para a secretaria e a presidência')
      await apagarOsDados(c)
      assert.equal((await um<{ nome: string }>('select nome from public.pessoas where id = $1', [c.id])).nome, 'Pessoa apagada (LGPD)')
      assert.deepEqual(await comNome(`${c.nome} `), [])
      assert.deepEqual(await registro(), antes, 'o aviso continua lá: o título, o dia e o endereço')
      assert.equal((await comNome(`${fica.nome} `)).length, doOutro, 'o nome de quem não saiu fica')
      for (const quem of [secretaria, presidencia]) {
        const doSino = (await sinoDe(quem)).itens
        assert.ok(doSino.some((i) => i.titulo === 'Desistiu e pediu para apagar os dados' && i.texto === 'Apagado a pedido (LGPD).'))
        assert.doesNotMatch(JSON.stringify(doSino), new RegExp(`${c.nome} `))
        assert.deepEqual(await como(db, quem, async () => (await db.query('select id from public.notificacoes where texto like $1', [`%${c.nome} %`])).rows), [])
      }
      assert.deepEqual((await db.query("select * from interno.push_pendentes(1000) x where x.texto like $1", [`%${c.nome} %`])).rows, [])
    })

    it('a reabertura é só do pedido da vez: ninguém reabre um pedido encerrado por fora', async () => {
      const c = await candidato()
      await apagarPedido(c)
      for (const quem of [c.usuario, secretaria])
        await como(db, quem, () => assert.rejects(db.query("update public.pedidos_associacao set situacao = 'enviado' where id = $1", [c.pedido]), diz(/já foi encerrado/)))
    })
  })

  describe('a lista e as etapas da secretaria', () => {
    it('só a secretaria e a presidência veem', async () => {
      const p = await queSaiu()
      const id = (await linhaDe(p))!.id
      const tesoureiro = await associado('tesouraria')
      for (const chamada of ['pedidos_de_exclusao()', `etapas_da_exclusao('${id}')`, `dados_apagados_de('${p.id}')`]) {
        await assert.rejects(rpc(tesoureiro.usuario, chamada), erroComCodigo('42501'), chamada)
        await assert.rejects(rpc(null, chamada), erroComCodigo('42501'), chamada)
      }
    })
    it('a etapa de cada um, a data só com a limpeza ligada, e o que falta', async () => {
      const p = await queSaiu()
      assert.deepEqual(await linhaDe(p).then((l) => [l?.etapa, l?.sai_em, l?.voltar_ate, l?.pode_parar]), ['nos_30_dias', null, daqui(29), true])
      await direto("insert into interno.limpeza_guardas (pessoa_id, motivo) values ($1, 'Motivo fictício')", [p.id])
      await comLimpeza(async () => {
        const l = await linhaDe(p)
        assert.equal(l?.sai_em, daqui(30))
        assert.match(l?.falta ?? '', /motivo da lei/)
      })
      await daquiA(31, async () => assert.deepEqual(await linhaDe(p).then((l) => [l?.etapa, l?.pode_parar]), ['passou', false]))
      await mudar(p)
      assert.equal((await linhaDe(p))?.etapa, 'voltando')
      assert.equal((await lista(secretaria))[0].etapa.match(/pendente|voltando/) !== null, true, 'o que espera alguém vem primeiro')
    })
    it('exclusão recusada: a lista diz o que falta e a pessoa não vê o dia, até alguém conferir', async () => {
      const p = await associado()
      await direto(
        "insert into public.pedidos_titular (pessoa_id, tipo, texto, situacao, resposta, respondido_em) values ($1, 'exclusao', 'Texto fictício', 'recusado', 'Resposta fictícia.', now() - interval '10 days')",
        [p.id],
      )
      const id = await rpc<string>(p.usuario, 'pedir_retirada($1, true)', [null])
      await rpc(presidencia, 'responder_pedido_titular($1, true, $2)', [id, 'Resposta fictícia.'])
      const daRetirada = async () => (await lista(secretaria)).find((l) => l.id === id)
      await comLimpeza(async () => {
        assert.equal((await daRetirada())?.falta, 'exclusão recusada por conferir')
        assert.deepEqual(await exclusao(p).then((e) => [e.sai_em, e.conferindo]), [null, true])
        await db.query("select interno.soltar_limpeza($1, (select s.codigo::text from interno.limpeza_presa_por($1) s where s.tipo = 'recusa'))", [p.id])
        assert.equal((await daRetirada())?.falta, null)
        assert.deepEqual(await exclusao(p).then((e) => [e.sai_em, e.conferindo]), [daqui(30), false])
      })
    })
    it('um impedimento que a limpeza ganhe depois não some da lista: vira "algo a conferir"', async () => {
      const p = await queSaiu()
      const antes = await um<{ f: string }>("select pg_get_functiondef('interno.limpeza_impedimentos(uuid, timestamptz)'::regprocedure) as f")
      try {
        await direto("create or replace function interno.limpeza_impedimentos(p_pessoa uuid, p_agora timestamptz default now()) returns text[] language sql stable as $$ select array['prazo', 'motivo_novo', 'mandato'] $$")
        assert.equal((await linhaDe(p))?.falta, 'mandato em vigor, algo a conferir')
      } finally {
        await direto(antes!.f)
      }
    })
    it('depois de apagado: o dia, na lista, nas etapas e na ficha; o tipo de dado, nunca o dado', async () => {
      const p = await queSaiu()
      await direto(
        `insert into interno.limpezas_dados (pessoa_id, pedido_id, o_que) select pessoa_id, id, '{"telefone": 1}' from public.pedidos_titular where pessoa_id = $1`, [p.id])
      const l = await linhaDe(p)
      assert.equal(l?.etapa, 'apagado')
      assert.ok(l?.apagado_em)
      const etapas = await rpc<{ o_que_saiu: string[]; saiu_do_comep: boolean; prazo_ate: string }>(secretaria, 'etapas_da_exclusao($1)', [l!.id])
      assert.deepEqual(etapas.o_que_saiu, ['telefone'])
      assert.equal(etapas.saiu_do_comep, true)
      assert.equal(etapas.prazo_ate, daqui(29))
      assert.equal((await rpc<{ pedido_id: string }>(secretaria, 'dados_apagados_de($1)', [p.id])).pedido_id, l!.id)
      assert.equal(await rpc(secretaria, 'dados_apagados_de($1)', [(await associado()).id]), null)
    })
    it('quem voltou depois de apagado e saiu outra vez, por outro motivo: a ficha não esconde os dados novos', async () => {
      const p = await queSaiu()
      await apagarOsDados(p)
      const apagado = () => rpc(secretaria, 'dados_apagados_de($1)', [p.id])
      assert.ok(await apagado())
      // a limpeza foi ontem; hoje ela voltou pela assembleia e, depois, foi desligada por outro motivo
      await direto("update interno.limpezas_dados set criado_em = now() - interval '1 day' where pessoa_id = $1", [p.id])
      await db.query("update public.associados set situacao = 'ativo' where pessoa_id = $1", [p.id])
      await rpc(presidencia, "registrar_desligamento($1, 'I', current_date, 'Pedido por carta (fictício)')", [p.id])
      assert.equal(await apagado(), null)
    })
  })

  describe('quem retirou o consentimento e depois deu um sinal de volta', () => {
    /** Saiu a pedido e depois ganhou um perfil: um sinal de volta, sem voltar a ser associado. */
    async function comSinal(perfil = 'conselho_fiscal') {
      const p = await queSaiu()
      await darPerfil(db, p.usuario, perfil)
      return p
    }
    const hoje = `${hojeEmBelem().slice(8, 10)}/${hojeEmBelem().slice(5, 7)}/${hojeEmBelem().slice(0, 4)}`
    const naAba = async (p: Pessoa) => (await exclusao(p)).sinal_de_volta

    it('a aba Privacidade diz qual foi o sinal e o dia; sem retirada, sem sinal ou já de volta, não diz nada', async () => {
      const p = await comSinal()
      assert.equal(await naAba(p), `perfil de acesso em ${hoje}`)
      assert.equal(await naAba(await associado('conselho_fiscal')), null)
      assert.equal(await naAba(await queSaiu()), null)
      const voltou = await queSaiu()
      await parar(secretaria, voltou)
      assert.equal(await naAba(voltou), null)
    })

    it('"Confirmado com a pessoa": a lista oferece o botão, guarda quem confirmou e quando, e a frase e os lembretes saem', async () => {
      const p = await comSinal()
      const outra = await comSinal('tesouraria')
      for (const q of [p, outra])
        await db.query(`select interno.notificar(interno.quem_responde_ao_titular(), 'recado', 'Confira se a pessoa ainda quer sair', 'Texto fictício', $1, $2)`,
          [`/ministros/${q.id}`, `limpeza-conferir:2027-02:${q.id}`])
      const lembretes = async (quem: string, q: Pessoa) => muitos(
        `select 1 from public.notificacoes n join public.pessoas e on e.id = n.pessoa_id
         where e.usuario_id = $1 and n.link = '/ministros/' || $2 and n.arquivado_em is null`, [quem, q.id]).then((l) => l.length)
      assert.deepEqual(await linhaDe(p).then((l) => [l?.etapa, l?.pode_confirmar, l?.volta_confirmada_em]), ['voltou', true, null])
      const depois = await queSaiu()
      const ordem = async () => (await lista(secretaria)).map((l) => l.pessoa_id).filter((id) => id === p.id || id === depois.id)
      assert.deepEqual(await ordem(), [p.id, depois.id], 'espera alguém: vem antes de quem anda sozinho')
      await confirmar(secretaria, p)
      assert.deepEqual(await ordem(), [depois.id, p.id])
      const l = (await linhaDe(p))!
      assert.deepEqual([l.etapa, l.pode_confirmar, l.volta_confirmada_em !== null], ['voltou', false, true])
      const etapas = await rpc<{ volta_confirmada_por: string }>(secretaria, 'etapas_da_exclusao($1)', [l.id])
      assert.equal(etapas.volta_confirmada_por, 'Secretaria Fictícia')
      assert.equal(await naAba(p), null)
      for (const quem of [secretaria, presidencia]) assert.deepEqual([await lembretes(quem, p), await lembretes(quem, outra)], [0, 1])
      await assert.rejects(confirmar(secretaria, p), diz(/Não há volta para confirmar/))
      assert.equal((await linhaDe(outra))?.pode_confirmar, true, 'a de outra pessoa continua por confirmar')
    })

    it('confirmada a volta, nada se apaga, e um pedido novo recomeça do zero', async () => {
      const p = await comSinal()
      await confirmar(presidencia, p)
      assert.ok((await um<{ r: string[] }>("select interno.limpeza_impedimentos($1, now() + interval '400 days') as r", [p.id])).r.includes('voltou'))
      await sair(p)
      assert.deepEqual(await linhaDe(p).then((l) => [l?.etapa, l?.pode_confirmar]), ['nos_30_dias', false])
      await darPerfil(db, p.usuario, 'conselho_fiscal')
      assert.equal(await naAba(p), `perfil de acesso em ${hoje}`)
      assert.equal((await linhaDe(p))?.pode_confirmar, true)
    })

    it('só a secretaria e a presidência confirmam, e ninguém a própria volta', async () => {
      // nunca foi associado, pediu para apagar e depois ganhou o perfil da secretaria: é o caso em que alguém confirmaria a própria volta
      const p = await candidato()
      await apagarPedido(p)
      await darPerfil(db, p.usuario, 'secretaria')
      const tesoureiro = await associado('tesouraria')
      await assert.rejects(confirmar(tesoureiro.usuario, p), erroComCodigo('42501'))
      await assert.rejects(confirmar(null, p), erroComCodigo('42501'))
      await assert.rejects(confirmar(p.usuario, p), diz(/a própria volta/))
      assert.equal((await linhaDe(p, p.usuario))?.pode_confirmar, false)
      await assert.rejects(confirmar(secretaria, await queSaiu()), diz(/Não há volta para confirmar/))
      await assert.rejects(confirmar(secretaria, await associado()), diz(/Não há volta para confirmar/))
      assert.equal((await linhaDe(p))?.volta_confirmada_em, null)
      await confirmar(secretaria, p)
    })
  })

  describe('quem pode chamar', () => {
    it('as funções de dentro não abrem pela API', async () => {
      const abertas = await muitos<{ f: string }>(
        `select p.oid::regprocedure::text as f from pg_proc p join pg_namespace s on s.oid = p.pronamespace
         where s.nspname = 'interno' and has_function_privilege('authenticated', p.oid, 'execute')
           and p.proname in ('retirada_atendida', 'limpeza_dia', 'da_para_voltar_atras', 'desligamento_da_retirada', 'exclusao_ja_feita', 'so_esta_pagina', 'minha_ficha', 'e_cadastro_meu',
             'travar_para_a_exclusao', 'cancelar_exclusao', 'o_numero', 'so_tem_o_pedido', 'por_que_nao_parar', 'exclusao_json')`)
      assert.deepEqual(abertas, [])
    })
  })

  describe('com a conta que foi ligada ao cadastro (#112)', () => {
    it('ninguém confirma a própria volta pelo pedido que fez com a conta, nem depois de trocar de login; outra pessoa confirma', async () => {
      for (const associada of [false, true]) {
        const conta = await candidato()
        await apagarPedido(conta)
        const eu = await comContaLigada(associada, conta)
        await darPerfil(db, eu.usuario, 'secretaria')
        const recusado = async (quando: string) => {
          const linha = (await linhaDe(conta, eu.usuario))!
          assert.deepEqual([linha.etapa, linha.pode_confirmar], ['voltou', false], quando)
          assert.equal((await rpc<Linha>(eu.usuario, 'etapas_da_exclusao($1)', [linha.id])).pode_confirmar, false, quando)
          await assert.rejects(confirmar(eu.usuario, conta), diz(/a própria volta/), quando)
          assert.equal((await linhaDe(conta))?.pode_confirmar, true, 'a outra pessoa da secretaria pode')
        }
        await recusado('com o login da ligação')
        await direto('update public.ligacoes_cadastro set usuario_id = gen_random_uuid() where pessoa_id = $1', [eu.id])
        await recusado('com outro login')
        await confirmar(secretaria, conta)
        assert.equal((await linhaDe(conta))?.pode_confirmar, false)
      }
    })

    it('ninguém para a própria exclusão, atendida com a conta antes da ligação; outra pessoa para', async () => {
      const conta = await candidato(null)
      await sair(conta)
      const eu = await comContaLigada(false, conta)
      await darPerfil(db, eu.usuario, 'secretaria')
      const minha = (await linhaDe(conta, eu.usuario))!
      assert.deepEqual([minha.pode_parar, minha.pode_confirmar], [false, false])
      await assert.rejects(parar(eu.usuario, conta), diz(/a própria volta/))
      assert.equal((await linhaDe(conta))?.pode_parar, true)
      await parar(secretaria, conta)
      assert.equal((await linhaDe(conta))?.etapa, 'desistiu')
    })

    it('com um pedido sem resposta na conta, a ligação espera: ninguém chega a responder o próprio pedido', async () => {
      const conta = await candidato(null)
      await rpc(conta.usuario, 'pedir_retirada($1, true)', [null])
      const cadastro = await como(db, secretaria, async () => (await db.query<{ id: string }>('insert into public.pessoas (nome) values ($1) returning id', [conta.nome])).rows[0].id)
      const preparo = await rpc<{ situacao: string; motivos: string[] }>(secretaria, 'preparar_ligacao($1, $2, $3, true, true)', [cadastro, conta.id, []])
      assert.deepEqual([preparo.situacao, preparo.motivos], ['impedida', ['pedido_do_titular_sem_resposta']])
    })

    type Dados = Record<string, unknown> & { cadastro: { nome: string }; cadastros_anteriores: { nome: string }[]; associacao: { situacao: string }[] }
    const meusDados = (p: Pessoa) => rpc<Dados>(p.usuario, 'meus_dados()')

    it('quem saiu baixa tudo o que baixava, o do cadastro e o da conta, e nenhum arquivo abre', async () => {
      const p = await comContaLigada()
      await guardarArquivo(p.id)
      await guardarArquivo(p.conta)
      const antes = await meusDados(p)
      assert.deepEqual([antes.associacao.length, antes.cadastros_anteriores.length, (antes.arquivos as unknown[]).length], [1, 1, 2])
      assert.equal((await arquivosQueVe(p.usuario)).length, 2)

      await sair(p)
      assert.equal((await exclusao(p)).so_esta_pagina, true)
      const depois = await meusDados(p)
      assert.deepEqual(depois.associacao.map((x) => x.situacao), ['desligado'])
      for (const [parte, valor] of Object.entries(antes))
        if (Array.isArray(valor)) assert.ok((depois[parte] as unknown[]).length >= valor.length, `${parte}: tinha ${valor.length}`)
      assert.deepEqual([depois.cadastro, depois.cadastros_anteriores], [antes.cadastro, antes.cadastros_anteriores])
      assert.deepEqual(await arquivosQueVe(p.usuario), [])
    })

    it('ninguém lê nada de outra pessoa: nem quem saiu, nem quem ficou, nem quem perdeu a ligação', async () => {
      const [a, b, c] = [await comContaLigada(), await comContaLigada(), await comContaLigada()]
      for (const q of [a, b, c]) for (const ficha of [q.id, q.conta]) await guardarArquivo(ficha)
      await sair(a)
      await sair(c)
      // a ligação de c foi um engano, desfeita à mão; a de b tem outro login
      await direto('update public.ligacoes_cadastro set arquivado_em = now() where pessoa_id = $1', [c.id])
      const de = async (q: Pessoa) => JSON.stringify(await meusDados(q))
      for (const [eu, outros] of [[a, [b, c]], [b, [a, c]], [c, [a, b]]] as const) {
        const texto = await de(eu)
        assert.ok(texto.includes(eu.nome))
        for (const o of outros) for (const dado of [o.nome, o.id, o.conta]) assert.ok(!texto.includes(dado), `${eu.nome} leu ${dado}`)
      }
      assert.deepEqual((await meusDados(c)).cadastros_anteriores, [])
      assert.deepEqual([await arquivosQueVe(a.usuario), await arquivosQueVe(c.usuario)], [[], []])
      assert.deepEqual((await arquivosQueVe(b.usuario)).sort(), [`pessoas/${b.id}/foto-1.jpg`, `pessoas/${b.conta}/foto-1.jpg`].sort())
      await direto('update public.ligacoes_cadastro set usuario_id = $2 where pessoa_id = $1', [a.id, b.usuario])
      assert.deepEqual((await meusDados(a)).cadastros_anteriores, [], 'a ligação é de outro login')
      assert.equal((await meusDados(b)).cadastros_anteriores.length, 1, 'a ligação é de outro cadastro')
    })

    it('o aviso da ligação diz o nome só no texto; de quem nunca foi associado, ele sai com os dados', async () => {
      const [membro, semNumero, outro] = [await comContaLigada(), await comContaLigada(false), await comContaLigada(false)]
      const avisos = (q: Pessoa) => muitos<{ titulo: string; texto: string }>(
        "select n.titulo, n.texto from public.notificacoes n join public.ligacoes_cadastro l on n.chave = 'ligacao:' || l.id where l.pessoa_id = $1", [q.id])
      const dia = `${hojeEmBelem().slice(8, 10)}/${hojeEmBelem().slice(5, 7)}`
      const comNome = (q: Pessoa) => ({ titulo: 'Conta ligada ao cadastro', texto: `${q.nome} usou o código que a secretaria gerou em ${dia}.` })
      for (const q of [membro, semNumero, outro]) for (const aviso of await avisos(q)) assert.deepEqual(aviso, comNome(q))

      await sair(membro)
      await apagarPedido(semNumero)
      await apagarOsDados(membro)
      await apagarOsDados(semNumero)
      assert.deepEqual((await avisos(semNumero))[0], { titulo: 'Conta ligada ao cadastro', texto: 'Apagado a pedido (LGPD).' })
      const sobrou = await muitos<{ pessoa_id: string }>("select pessoa_id from public.notificacoes where concat_ws(' ', titulo, texto) like '%' || $1 || '%'", [semNumero.nome + ' '])
      assert.deepEqual(sobrou, [])
      // o nome do associado fica no registro do COMEP; o de outra pessoa não é tocado
      assert.deepEqual([(await avisos(membro))[0], (await avisos(outro))[0]], [comNome(membro), comNome(outro)])
    })

    it('o aviso da ligação que já tinha sido mandado, com o nome no título, fica como os novos; o de outro assunto não muda', async () => {
      const antigo = await criarBanco({ antesDe: '20261228140000' })
      const quem = await criarUsuario(antigo, 'secretaria.antiga@teste.local', 'Secretaria Antiga Fictícia')
      await darPerfil(antigo, quem, 'secretaria')
      const nome = "Maria d'Ávila $1 & Fictícia"
      const conta = await criarUsuario(antigo, 'maria.antiga@teste.local', nome)
      const { rows: [{ codigo }] } = await como(antigo, quem, async () => {
        const { rows: [ficha] } = await antigo.query<{ id: string }>('insert into public.pessoas (nome) values ($1) returning id', [nome])
        return antigo.query<{ codigo: string }>(
          "select public.preparar_ligacao($1, (select id from public.pessoas where usuario_id = $2), '{}', true, true) ->> 'codigo' as codigo", [ficha.id, conta])
      })
      await como(antigo, conta, () => antigo.query('select public.usar_codigo_ligado($1)', [codigo]))
      await antigo.query(
        `insert into public.notificacoes (pessoa_id, tipo, titulo, texto, link, chave)
         select id, 'recado', 'Fulano Fictício ligou a conta ao cadastro', 'Usou outra coisa.', '/painel', 'recado-ficticio:1' from public.pessoas where usuario_id = $1`, [quem])
      const avisos = async () => (await antigo.query<{ titulo: string; texto: string }>(
        "select titulo, texto from public.notificacoes where chave like 'ligacao:%' or chave = 'recado-ficticio:1' order by chave")).rows
      const outro = { titulo: 'Fulano Fictício ligou a conta ao cadastro', texto: 'Usou outra coisa.' }
      const resto = `o código que a secretaria gerou em ${hojeEmBelem().slice(8, 10)}/${hojeEmBelem().slice(5, 7)}.`
      assert.deepEqual(await avisos(), [{ titulo: `${nome} ligou a conta ao cadastro`, texto: `Usou ${resto}` }, outro])

      await aplicarMigracao(antigo, '20261228140000')
      assert.deepEqual(await avisos(), [{ titulo: 'Conta ligada ao cadastro', texto: `${nome} usou ${resto}` }, outro])
    })

    it('quem pediu para apagar e voltou atrás ainda pode ter a conta ligada', async () => {
      const [mudou, semResposta] = [await candidato(), await pessoa()]
      await apagarPedido(mudou)
      await mudar(mudou)
      await rpc(semResposta.usuario, 'pedir_retirada($1, true)', [null])
      await mudar(semResposta)
      for (const q of [mudou, semResposta])
        assert.deepEqual((await um<{ r: string[] }>('select interno.o_que_impede_ligar($1) as r', [q.id])).r, [])
    })
  })
})
