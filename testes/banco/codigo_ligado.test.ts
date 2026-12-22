// "Tenho um código" (#112), pela decisão de 26/11/2026 sobre a rodada 37: a secretaria acha a conta que a pessoa já abriu e
// a liga ANTES ao cadastro que já existe (preparar_ligacao, que gera o código); a pessoa entra com a conta dela e só digita
// o código (usar_codigo_ligado). O código é daquela conta: em qualquer outra, ou no Primeiro acesso, é como se não existisse.
// O cadastro aberto pela conta é arquivado (nada se apaga). Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

const SEM_PERMISSAO = '42501'
const INVALIDO = { situacao: 'invalido' }
const ESPERE = /Você errou o código 5 vezes\. Espere 15 minutos/

type Preparo = { situacao: 'pronta' | 'divergencias' | 'impedida'; codigo?: string; campos?: string[]; motivos?: string[] }
type Uso = { situacao: 'ligada' | 'invalido' | 'conferir'; nome?: string; numero?: number; pedido?: boolean }
type Conta = { conta_id: string; nome: string; iguais: string[]; divergencias: string[]; impedimentos: string[]; pedido: string | null }

describe('"Tenho um código": a secretaria liga antes, a pessoa só digita', () => {
  let db: PGlite
  let presidencia: string
  let secretaria: string
  let tesouraria: string
  let ministro: string
  let igreja: string
  let titulo: string
  let serie = 0

  const um = async <T>(sql: string, ...params: unknown[]): Promise<T> => (await db.query<{ v: T }>(sql, params)).rows[0]?.v
  const chamar = async <T>(quem: string | null, sql: string, ...params: unknown[]): Promise<T> =>
    como(db, quem, async () => (await db.query<{ v: T }>(sql, params)).rows[0]?.v)

  const pessoaDe = (usuario: string) => um<string>('select id as v from public.pessoas where usuario_id = $1 and arquivado_em is null', usuario)
  const preparar = (cadastro: string, conta: string, conferidas: string[] | null = [], quem: string | null = secretaria) =>
    chamar<Preparo>(quem, 'select public.preparar_ligacao($1, $2, $3) as v', cadastro, conta, conferidas)
  const usar = (login: string | null, codigo: string | null) => chamar<Uso>(login, 'select public.usar_codigo_ligado($1) as v', codigo)
  const contas = (cadastro: string, quem: string | null = secretaria) => chamar<Conta[]>(quem, 'select public.contas_para_ligar($1) as v', cadastro)
  const gerarComum = (cadastro: string, quem = secretaria) =>
    chamar<string>(quem, "select public.gerar_codigo_acesso($1, 'primeiro_acesso') as v", cadastro)
  const passar15Minutos = (login: string) =>
    db.query("update public.tentativas_codigo set criado_em = criado_em - interval '16 minutes' where usuario_id = $1", [login])

  /** O cadastro que a secretaria fez (sem login), com o e-mail e o telefone em branco. */
  const cadastrar = (nome: string) =>
    chamar<string>(
      secretaria,
      'select public.cadastrar_associado($1, null, null, $2, null, $3, null, null, null, null, false, false) as v',
      nome,
      titulo,
      igreja,
    )
  /** A pessoa que tem o cadastro e abriu a conta sozinha, com o mesmo nome. */
  async function caso(nome = `Pr. Fictício ${++serie}`) {
    const cadastro = await cadastrar(nome)
    const login = await criarUsuario(db, `conta${++serie}@teste.local`, nome)
    return { nome, cadastro, login, conta: await pessoaDe(login) }
  }
  async function pronto() {
    const c = await caso()
    const r = await preparar(c.cadastro, c.conta)
    assert.equal(r.situacao, 'pronta')
    return { ...c, codigo: r.codigo! }
  }
  async function pedirAssociacao(login: string): Promise<string> {
    const p = await pessoaDe(login)
    return chamar<string>(
      login,
      `insert into public.pedidos_associacao (pessoa_id, titulo_id, igreja_id, foto_caminho, comprovante_caminho,
         declara_principios_fe, declara_estatuto, consente_lgpd)
       values ($1, $2, $3, $4, $5, true, true, true) returning id as v`,
      p,
      titulo,
      igreja,
      `pessoas/${p}/foto-1.jpg`,
      `pessoas/${p}/comprovante-1.pdf`,
    )
  }
  /** Nada mudou: a conta continua no cadastro aberto, e o cadastro da secretaria, sem login. */
  async function nadaMudou(c: { login: string; conta: string; cadastro: string }) {
    assert.equal(await pessoaDe(c.login), c.conta)
    assert.equal(await um('select usuario_id as v from public.pessoas where id = $1', c.cadastro), null)
  }

  before(async () => {
    db = await criarBanco()
    presidencia = await criarUsuario(db, 'presidencia@teste.local', 'Presidência de Teste')
    secretaria = await criarUsuario(db, 'secretaria@teste.local', 'Secretária de Teste')
    tesouraria = await criarUsuario(db, 'tesouraria@teste.local', 'Tesoureira de Teste')
    ministro = await criarUsuario(db, 'ministro@teste.local', 'Ministro de Teste')
    igreja = await um("insert into public.igrejas (nome) values ('Igreja Fictícia') returning id as v")
    titulo = await um("select id as v from public.titulos_ministeriais where nome = 'Pastor(a)'")
    await darPerfil(db, presidencia, 'presidencia')
    await darPerfil(db, secretaria, 'secretaria')
    await darPerfil(db, tesouraria, 'tesouraria')
    await db.query("insert into public.associados (pessoa_id, forma_admissao) values ($1, 'cadastro_inicial')", [await pessoaDe(ministro)])
  })

  describe('o caminho certo', () => {
    let c: Awaited<ReturnType<typeof caso>>
    let codigo: string
    let numero: number

    it('a secretaria acha a conta pelo nome, com o que é igual e sem nada que brigue', async () => {
      c = await caso('Pr. João Batista Fictício')
      numero = await um('select numero_registro as v from public.associados where pessoa_id = $1', c.cadastro)
      const r = await contas(c.cadastro)
      assert.deepEqual(
        r.map(({ conta_id, nome, iguais, divergencias, impedimentos, pedido }) => ({ conta_id, nome, iguais, divergencias, impedimentos, pedido })),
        [{ conta_id: c.conta, nome: c.nome, iguais: ['nome'], divergencias: [], impedimentos: [], pedido: null }],
      )
    })

    it('preparar gera o código e ainda não muda nenhum dos dois cadastros', async () => {
      const r = await preparar(c.cadastro, c.conta)
      assert.equal(r.situacao, 'pronta')
      assert.match(r.codigo!, /^[2-9A-Z]{4}-[2-9A-Z]{4}-[2-9A-Z]{4}$/)
      codigo = r.codigo!
      await nadaMudou(c)
    })

    it('a pessoa digita (em minúsculas, sem traço) e entra no cadastro da secretaria, sem outra pergunta', async () => {
      assert.deepEqual(await usar(c.login, codigo.toLowerCase().replaceAll('-', '')), { situacao: 'ligada', nome: c.nome, numero, pedido: false })
      assert.equal(await pessoaDe(c.login), c.cadastro)
      assert.match(await um<string>('select email as v from public.pessoas where id = $1', c.cadastro), /^conta\d+@teste\.local$/)
      assert.deepEqual(
        (await db.query('select usuario_id, arquivado_em is not null as arquivado, nome from public.pessoas where id = $1', [c.conta])).rows,
        [{ usuario_id: null, arquivado: true, nome: c.nome }],
      )
    })

    it('a segunda aba, com o mesmo código, recebe a mesma resposta e não muda nada', async () => {
      assert.deepEqual(await usar(c.login, codigo), { situacao: 'ligada', nome: c.nome, numero, pedido: false })
      assert.equal(await um('select count(*)::int as v from public.ligacoes_cadastro where pessoa_id = $1', c.cadastro), 1)
    })

    it('a secretaria e a presidência recebem um aviso no sino, e mais ninguém', async () => {
      const n = await db.query<{ pessoa_id: string; titulo: string; link: string }>(
        "select pessoa_id, titulo, link from public.notificacoes where chave like 'ligacao:%' and link = $1",
        [`/ministros/${c.cadastro}`],
      )
      assert.deepEqual(n.rows.map((x) => x.pessoa_id).sort(), [await pessoaDe(presidencia), await pessoaDe(secretaria)].sort())
      assert.ok(n.rows.every((x) => x.titulo === `${c.nome} ligou a conta ao cadastro`))
    })

    it('a auditoria guarda quem preparou e quem usou, e em lugar nenhum o código', async () => {
      const a = await db.query<{ operacao: string; usuario_id: string }>(
        `select a.operacao, a.usuario_id from public.auditoria a join public.ligacoes_cadastro l on l.id::text = a.registro_id
          where a.tabela = 'ligacoes_cadastro' and l.pessoa_id = $1 order by a.id`,
        [c.cadastro],
      )
      assert.deepEqual(a.rows, [
        { operacao: 'INSERT', usuario_id: secretaria },
        { operacao: 'UPDATE', usuario_id: c.login },
      ])
      for (const t of ['auditoria', 'notificacoes', 'ligacoes_cadastro', 'codigos_acesso'])
        assert.equal(await um(`select count(*)::int as v from public.${t} x where x::text like '%' || $1 || '%'`, codigo), 0, t)
    })
  })

  describe('ninguém toma o cadastro de outra pessoa', () => {
    it('o código repassado: em outra conta é inválido, e continua valendo na conta certa', async () => {
      const c = await pronto()
      const outro = await caso()
      assert.deepEqual(await usar(outro.login, c.codigo), INVALIDO)
      await nadaMudou(outro)
      await nadaMudou(c)
      assert.equal((await usar(c.login, c.codigo)).situacao, 'ligada')
    })

    it('a resposta é a mesma para o inventado, o vazio, o de outra pessoa, o vencido, o trocado e o comum, e todos contam', async () => {
      const curioso = await caso()
      const alheio = await pronto()
      const comum = await gerarComum((await caso()).cadastro)
      const vencido = await preparar(curioso.cadastro, curioso.conta)
      await db.query("update public.codigos_acesso set expira_em = now() - interval '1 second' where pessoa_id = $1", [curioso.cadastro])
      const respostas = []
      for (const codigo of ['ABCD-EFGH-JKLM', '', null, alheio.codigo, vencido.codigo!]) respostas.push(await usar(curioso.login, codigo))
      await passar15Minutos(curioso.login)
      const antigo = await preparar(curioso.cadastro, curioso.conta)
      const novo = await preparar(curioso.cadastro, curioso.conta)
      respostas.push(await usar(curioso.login, antigo.codigo!), await usar(curioso.login, comum))
      assert.deepEqual(respostas, Array(7).fill(INVALIDO))
      assert.equal(await um('select count(*)::int as v from public.tentativas_codigo where usuario_id = $1', curioso.login), 7)
      await nadaMudou(curioso)
      assert.equal((await usar(curioso.login, novo.codigo!)).situacao, 'ligada')
    })

    it('o código usado não serve outra vez, nem à conta de quem já foi desligado dele', async () => {
      const c = await pronto()
      await usar(c.login, c.codigo)
      const outro = await caso()
      assert.deepEqual(await usar(outro.login, c.codigo), INVALIDO)
      // a conta saiu do cadastro por outro caminho: o código velho não a traz de volta
      await db.query('update public.pessoas set usuario_id = null where id = $1', [c.cadastro])
      assert.deepEqual(await usar(c.login, c.codigo), INVALIDO)
      // nem se a ligação foi desfeita à mão, com a conta de volta como era
      await db.query('update public.pessoas set usuario_id = $1, arquivado_em = null where id = $2', [c.login, c.conta])
      assert.deepEqual(await usar(c.login, c.codigo), INVALIDO)
      assert.equal(await pessoaDe(c.login), c.conta)
    })

    it('o Primeiro acesso não aceita o código ligado, nem diz que ele existe', async () => {
      const c = await pronto()
      for (const quem of [null, c.login, ministro])
        assert.equal(await chamar(quem, "select public.conferir_codigo_acesso($1, 'primeiro_acesso') as v", c.codigo), false)
      const intruso = await criarUsuario(db, 'intruso@teste.local', 'Intruso Fictício', { codigo_acesso: c.codigo })
      assert.notEqual(await pessoaDe(intruso), c.cadastro)
      await nadaMudou(c)
      assert.equal((await usar(c.login, c.codigo)).situacao, 'ligada')
    })

    it('o Primeiro acesso de sempre continua: o código comum liga a conta nova', async () => {
      const cadastro = await cadastrar('Pr. Conta Nova')
      const codigo = await gerarComum(cadastro)
      assert.equal(await chamar(null, "select public.conferir_codigo_acesso($1, 'primeiro_acesso') as v", codigo), true)
      assert.equal(await pessoaDe(await criarUsuario(db, 'conta.nova@teste.local', undefined, { codigo_acesso: codigo })), cadastro)
    })

    it('errou 5 vezes: nem o código certo passa antes de 15 minutos, e o erro de outra conta não conta', async () => {
      const c = await pronto()
      const outro = await pronto()
      for (let i = 0; i < 5; i++) assert.deepEqual(await usar(c.login, `ERRO-${i}`), INVALIDO)
      await assert.rejects(usar(c.login, c.codigo), ESPERE)
      await assert.rejects(usar(c.login, 'ERRO-6'), ESPERE)
      await nadaMudou(c)
      assert.equal((await usar(outro.login, outro.codigo)).situacao, 'ligada')
      await passar15Minutos(c.login)
      assert.equal((await usar(c.login, c.codigo)).situacao, 'ligada')
    })

    it('gerar um código comum para o cadastro derruba o ligado', async () => {
      const c = await pronto()
      await gerarComum(c.cadastro)
      assert.deepEqual(await usar(c.login, c.codigo), INVALIDO)
    })

    it('ligar a mesma conta a outro cadastro derruba a ligação de antes, com o código dela', async () => {
      const c = await pronto()
      const certo = await cadastrar(c.nome)
      const r = await preparar(certo, c.conta)
      assert.deepEqual(await usar(c.login, c.codigo), INVALIDO)
      assert.equal((await usar(c.login, r.codigo!)).situacao, 'ligada')
      assert.equal(await pessoaDe(c.login), certo)
    })

    it('o cadastro que ganhou login ou foi arquivado depois do preparo não é tomado', async () => {
      const a = await pronto()
      const dono = await criarUsuario(db, 'dono@teste.local', 'Dono Fictício')
      await db.query('update public.pessoas set usuario_id = null, arquivado_em = now() where usuario_id = $1', [dono])
      await db.query('update public.pessoas set usuario_id = $1 where id = $2', [dono, a.cadastro])
      assert.deepEqual(await usar(a.login, a.codigo), INVALIDO)
      assert.equal(await pessoaDe(dono), a.cadastro)
      const b = await pronto()
      await db.query('update public.pessoas set arquivado_em = now() where id = $1', [b.cadastro])
      assert.deepEqual(await usar(b.login, b.codigo), INVALIDO)
      assert.equal(await pessoaDe(b.login), b.conta)
    })

    it('quem passa a dirigir perde o código ligado, como já perdia o comum', async () => {
      const c = await pronto()
      await db.query("insert into public.perfis_acesso (pessoa_id, perfil) values ($1, 'tesouraria')", [c.cadastro])
      assert.deepEqual(await usar(c.login, c.codigo), INVALIDO)
      await assert.rejects(preparar(c.cadastro, c.conta), erroComCodigo(SEM_PERMISSAO))
      assert.equal((await preparar(c.cadastro, c.conta, [], presidencia)).situacao, 'pronta')
    })
  })

  describe('os dados que brigam: a secretaria decide antes', () => {
    it('o preparo para e diz quais são; sem conferir todos, não há código', async () => {
      const c = await caso()
      await db.query("update public.pessoas set telefone = '(94) 90000-1111', cpf = '52998224725', nome_mae = 'Maria Fictícia' where id = $1", [c.cadastro])
      await db.query("update public.pessoas set nome = 'Outro Nome', telefone = '(94) 90000-2222', cpf = '11144477735', nome_mae = 'maria ficticia' where id = $1", [c.conta])
      const todos = ['cpf', 'nome', 'telefone']
      for (const conferidas of [[], null, ['cpf', 'nome'], ['invente']])
        assert.deepEqual(await preparar(c.cadastro, c.conta, conferidas), { situacao: 'divergencias', campos: todos })
      assert.equal(await um('select count(*)::int as v from public.codigos_acesso where pessoa_id = $1', c.cadastro), 0)
      assert.equal((await preparar(c.cadastro, c.conta, todos)).situacao, 'pronta')
    })

    it('vale o cadastro da secretaria (só o e-mail é o do login), e o que a conta tinha fica no arquivado', async () => {
      const c = await caso()
      await db.query("update public.pessoas set telefone = '(94) 90000-3333', email = 'antigo@teste.local' where id = $1", [c.cadastro])
      await db.query("update public.pessoas set telefone = '(94) 90000-4444', nome_pai = 'Pai Fictício' where id = $1", [c.conta])
      const r = await preparar(c.cadastro, c.conta, ['email', 'telefone'])
      assert.equal((await usar(c.login, r.codigo!)).situacao, 'ligada')
      const dados = async (id: string) => (await db.query('select telefone, nome_pai from public.pessoas where id = $1', [id])).rows[0]
      assert.deepEqual(await dados(c.cadastro), { telefone: '(94) 90000-3333', nome_pai: null })
      assert.deepEqual(await dados(c.conta), { telefone: '(94) 90000-4444', nome_pai: 'Pai Fictício' })
    })

    it('o dado que passou a brigar depois do preparo segura a ligação até a secretaria conferir', async () => {
      const c = await pronto()
      await db.query("update public.pessoas set telefone = '(94) 90000-5555' where id = $1", [c.cadastro])
      await db.query("update public.pessoas set telefone = '(94) 90000-6666' where id = $1", [c.conta])
      assert.deepEqual(await usar(c.login, c.codigo), { situacao: 'conferir' })
      await nadaMudou(c)
      const r = await preparar(c.cadastro, c.conta, ['telefone'])
      // o mesmo dado, já conferido, mas com outro valor
      await db.query("update public.pessoas set telefone = '(94) 90000-7777' where id = $1", [c.conta])
      assert.deepEqual(await usar(c.login, r.codigo!), { situacao: 'conferir' })
      await db.query("update public.pessoas set telefone = '(94) 90000-6666' where id = $1", [c.conta])
      assert.equal((await usar(c.login, r.codigo!)).situacao, 'ligada')
    })
  })

  describe('a conta com vida própria no COMEP não é arquivada', () => {
    const impedida = async (c: { cadastro: string; conta: string }, motivo: string) => {
      const r = await preparar(c.cadastro, c.conta)
      assert.equal(r.situacao, 'impedida', motivo)
      assert.ok(r.motivos!.includes(motivo), `${motivo} em ${r.motivos}`)
    }

    it('o associado (também o que já saiu), quem tem ou teve perfil e quem tem cargo', async () => {
      const a = await caso()
      await db.query("insert into public.associados (pessoa_id, forma_admissao) values ($1, 'cadastro_inicial')", [a.conta])
      await impedida(a, 'associados')
      await db.query('update public.associados set arquivado_em = now() where pessoa_id = $1', [a.conta])
      await impedida(a, 'associados')
      const p = await caso()
      await darPerfil(db, p.login, 'admin_tecnico')
      await db.query('update public.perfis_acesso set arquivado_em = now() where pessoa_id = $1', [p.conta])
      await impedida(p, 'perfis_acesso')
      const m = await caso()
      await db.exec('alter table public.mandatos disable trigger validar_mandato')
      try {
        await db.query("insert into public.mandatos (pessoa_id, cargo, inicio, fim) values ($1, 'segundo_tesoureiro', current_date - 1, current_date + 9)", [m.conta])
      } finally {
        await db.exec('alter table public.mandatos enable trigger validar_mandato')
      }
      await impedida(m, 'mandatos')
    })

    it('uma tabela nova que aponte para a pessoa impede sozinha, até alguém decidir o que fazer com ela', async () => {
      const c = await caso()
      await db.exec('create table public.novidade_ficticia (id int primary key, dono uuid references public.pessoas (id))')
      try {
        assert.equal((await preparar(c.cadastro, c.conta)).situacao, 'pronta')
        await db.query('insert into public.novidade_ficticia values (1, $1)', [c.conta])
        await impedida(c, 'novidade_ficticia')
      } finally {
        await db.exec('drop table public.novidade_ficticia')
      }
    })

    it('a conta que não foi a própria pessoa que abriu, a sem login e a arquivada', async () => {
      const c = await caso()
      const sem = await cadastrar('Pr. Sem Login')
      assert.deepEqual((await preparar(c.cadastro, sem)).motivos!.includes('nao_e_conta_aberta'), true)
      await db.query('update public.pessoas set criado_por = $1 where id = $2', [secretaria, c.conta])
      await impedida(c, 'nao_e_conta_aberta')
      const d = await caso()
      await db.query('update public.pessoas set arquivado_em = now() where id = $1', [d.conta])
      await impedida(d, 'nao_e_conta_aberta')
    })

    it('o pedido já na assembleia, e o pedido de privacidade ou de correção sem resposta', async () => {
      const a = await caso()
      const pedido = await pedirAssociacao(a.login)
      // a conferência item por item tem os testes dela: aqui só a situação importa
      await db.exec('set session_replication_role = replica')
      await db.query("update public.pedidos_associacao set situacao = 'aguardando_assembleia' where id = $1", [pedido])
      await db.exec('set session_replication_role = origin')
      await impedida(a, 'pedido_na_assembleia')
      const b = await caso()
      await chamar(b.login, "select public.pedir_exclusao('Quero que excluam a minha foto') as v")
      await impedida(b, 'pedido_do_titular_sem_resposta')
      const d = await caso()
      await db.query("insert into public.pedidos_correcao (pessoa_id, pedido_por, campo, valor_pedido, texto) values ($1, $1, 'nome', 'Nome Certo', 'Corrigir o nome')", [d.conta])
      await impedida(d, 'pedido_de_correcao_sem_resposta')
    })

    it('o que mudou depois do preparo também segura: a conta virou associada', async () => {
      const c = await pronto()
      await db.query("insert into public.associados (pessoa_id, forma_admissao) values ($1, 'cadastro_inicial')", [c.conta])
      assert.deepEqual(await usar(c.login, c.codigo), { situacao: 'conferir' })
      await nadaMudou(c)
    })
  })

  describe('nada se perde', () => {
    let c: Awaited<ReturnType<typeof caso>>
    let pedido: string
    let contaAntes: number

    before(async () => {
      c = await caso()
      const termo = await um<string>('select id as v from public.termos_uso where publicado_em is not null order by versao desc limit 1')
      await chamar(c.login, "select public.aceitar_termo($1, 'Aparelho fictício', true, true, false) as v", termo)
      pedido = await pedirAssociacao(c.login)
      await chamar(c.login, "insert into storage.objects (bucket_id, name) values ('documentos', $1) returning id as v", `pessoas/${c.conta}/comprovante-1.pdf`)
      await db.query(
        "insert into public.inscricoes_push (pessoa_id, endpoint, p256dh, auth) values ($1, 'https://fcm.googleapis.com/fcm/send/ficticio-1', repeat('a', 30), repeat('b', 10))",
        [c.conta],
      )
      // a vida do cadastro da secretaria: a cobrança e o cargo
      await db.query("select interno.gerar_cobrancas_pessoa($1, 2025, '2025-04-01')", [c.cadastro])
      await db.query("insert into public.mandatos (pessoa_id, cargo, inicio, fim) values ($1, 'segundo_secretario', current_date - 1, current_date + 9)", [c.cadastro])
      contaAntes = await um('select count(*)::int as v from public.cobrancas where pessoa_id = $1', c.cadastro)
      const r = await preparar(c.cadastro, c.conta, [], presidencia)
      assert.deepEqual(await usar(c.login, r.codigo!), {
        situacao: 'ligada',
        nome: c.nome,
        numero: await um('select numero_registro as v from public.associados where pessoa_id = $1', c.cadastro),
        pedido: true,
      })
    })

    it('as mensalidades, o cargo, o título e a igreja do cadastro continuam os mesmos', async () => {
      assert.equal(await um('select count(*)::int as v from public.cobrancas where pessoa_id = $1', c.cadastro), contaAntes)
      for (const t of ['mandatos', 'titulos_pessoa', 'vinculos_igreja', 'associados'])
        assert.equal(await um(`select count(*)::int as v from public.${t} where pessoa_id = $1 and arquivado_em is null`, c.cadastro), 1, t)
      assert.equal(await chamar(c.login, "select interno.tenho_perfil('ministro') as v"), true)
    })

    it('o pedido de associação sai da fila como desistência da própria pessoa, e fica guardado', async () => {
      assert.deepEqual((await db.query('select pessoa_id, situacao, decisao_por from public.pedidos_associacao where id = $1', [pedido])).rows, [
        { pessoa_id: c.conta, situacao: 'desistiu', decisao_por: c.conta },
      ])
    })

    it('o termo aceito e o aparelho ficam no cadastro arquivado; a pessoa aceita o termo de novo', async () => {
      assert.equal(await um('select count(*)::int as v from public.termo_aceites where pessoa_id = $1 and arquivado_em is null', c.conta), 1)
      assert.equal(await um('select motivo_arquivo as v from public.inscricoes_push where pessoa_id = $1', c.conta), 'outra_pessoa')
      assert.notEqual((await chamar<{ pedir: unknown }>(c.login, 'select public.meu_termo() as v')).pedir, null)
    })

    it('"Baixar os meus dados" traz também o que estava na conta, e o arquivo antigo abre só para a pessoa', async () => {
      type Dados = { pedidos_associacao: unknown[]; termos: unknown[]; arquivos: unknown[]; cadastros_anteriores: { nome: string }[] }
      const d = await chamar<Dados>(c.login, 'select public.meus_dados() as v')
      assert.deepEqual([d.pedidos_associacao.length, d.termos.length, d.arquivos.length], [1, 1, 1])
      assert.deepEqual(d.cadastros_anteriores.map((x) => x.nome), [c.nome])
      const ler = (quem: string) => chamar<number>(quem, 'select count(*)::int as v from storage.objects where name like $1', `pessoas/${c.conta}/%`)
      assert.equal(await ler(c.login), 1)
      const outro = await caso()
      assert.equal(await ler(outro.login), 0)
      assert.equal(await ler(ministro), 0)
      assert.deepEqual((await chamar<Dados>(outro.login, 'select public.meus_dados() as v')).cadastros_anteriores, [])
    })

    it('a ligação só preparada não abre à conta nada do cadastro', async () => {
      const p = await pronto()
      assert.deepEqual((await chamar<{ cadastros_anteriores: unknown[] }>(p.login, 'select public.meus_dados() as v')).cadastros_anteriores, [])
      assert.equal(await chamar(p.login, 'select count(*)::int as v from public.associados'), 0)
      // nem ao cadastro nada da conta: a secretaria desistiu da ligação, e a pessoa entrou com o código comum
      const dono = await criarUsuario(db, 'codigo.comum@teste.local', undefined, { codigo_acesso: await gerarComum(p.cadastro) })
      assert.equal(await pessoaDe(dono), p.cadastro)
      assert.deepEqual((await chamar<{ cadastros_anteriores: unknown[] }>(dono, 'select public.meus_dados() as v')).cadastros_anteriores, [])
    })

    it('ninguém apaga o registro da ligação', async () => {
      await assert.rejects(db.query('delete from public.ligacoes_cadastro where pessoa_id = $1', [c.cadastro]))
      await assert.rejects(db.query('delete from public.tentativas_codigo'))
    })
  })

  describe('quem pode', () => {
    it('procurar e preparar: só a secretaria e a presidência, com a mesma recusa exista o cadastro ou não', async () => {
      const c = await caso()
      const nenhum = '00000000-0000-4000-8000-000000000000'
      for (const quem of [null, c.login, ministro, tesouraria])
        for (const id of [c.cadastro, nenhum, null as unknown as string]) {
          await assert.rejects(contas(id, quem), erroComCodigo(SEM_PERMISSAO))
          await assert.rejects(preparar(id, c.conta, [], quem), erroComCodigo(SEM_PERMISSAO))
        }
      assert.equal((await contas(c.cadastro, presidencia)).length, 1)
      await assert.rejects(contas(nenhum), /Pessoa não encontrada/)
      await assert.rejects(preparar(nenhum, c.conta), /Pessoa não encontrada/)
      assert.deepEqual(await preparar(c.cadastro, nenhum), { situacao: 'impedida', motivos: ['nao_e_conta_aberta'] })
    })

    it('usar: só quem entrou no sistema', async () => {
      await assert.rejects(usar(null, 'ABCD-EFGH-JKLM'), erroComCodigo(SEM_PERMISSAO))
    })

    it('a tabela: a secretaria e a presidência leem, ninguém grava; as tentativas ninguém lê', async () => {
      const c = await pronto()
      const quantas = (quem: string) => chamar<number>(quem, 'select count(*)::int as v from public.ligacoes_cadastro where pessoa_id = $1', c.cadastro)
      assert.deepEqual([await quantas(secretaria), await quantas(presidencia), await quantas(tesouraria), await quantas(c.login)], [1, 1, 0, 0])
      for (const sql of ['update public.ligacoes_cadastro set ligado_em = now()', 'select count(*) from public.tentativas_codigo', 'delete from public.tentativas_codigo'])
        await assert.rejects(chamar(secretaria, sql), erroComCodigo(SEM_PERMISSAO))
      await assert.rejects(chamar(null, 'select count(*) from public.ligacoes_cadastro'), erroComCodigo(SEM_PERMISSAO))
    })
  })
})
