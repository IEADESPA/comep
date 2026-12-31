// "Tenho um código" (#112), pela decisão de 26/11/2026 sobre a rodada 37: a secretaria acha a conta que a pessoa já abriu e
// a liga ANTES ao cadastro que já existe (preparar_ligacao, que gera o código); a pessoa entra com a conta dela e só digita
// o código (usar_codigo_ligado). O código é daquela conta: em qualquer outra, ou no Primeiro acesso, é como se não existisse.
// O cadastro aberto pela conta é arquivado (nada se apaga). Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { before, describe, it } from 'node:test'
import { aplicarMigracao, como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

const SEM_PERMISSAO = '42501'
const INVALIDO = { situacao: 'invalido' }
const ESPERE = { situacao: 'espera' }

type Comparado = Record<'nome' | 'cpf' | 'nome_mae' | 'nome_pai' | 'telefone' | 'email', 'igual' | 'difere' | 'so_na_conta' | 'so_no_cadastro' | 'vazio'>
type Valores = Record<keyof Comparado, { ficha: string | null; conta: string | null }>
type Preparo = {
  situacao: 'pronta' | 'confirmar' | 'impedida' | 'em_maos'
  codigo?: string
  expira_em?: string
  campos?: string[]
  dados?: Comparado
  valores?: Valores
  motivos?: string[]
}
type Uso = { situacao: 'ligada' | 'invalido' | 'conferir' | 'espera'; pessoa_id?: string; nome?: string; numero?: number; pedido?: boolean; ficha_fora?: boolean }
type Conta = { conta_id: string; nome: string; numero: number | null; dados: Comparado; impedimentos: string[]; pedido: string | null }
type Ligacao = {
  id: string
  estado: 'esperando' | 'ligada' | 'desistida' | 'vencida' | 'trocada' | 'desfeita'
  conta_id: string
  conta_email: string
  conta_criada_em: string
  preparada_em: string
  preparada_por: string | null
  conferidos: string[]
  em_maos: boolean
  tem_pedido: boolean
  expira_em: string
  ligado_em: string | null
  encerrada_em: string | null
  encerrada_por: string | null
}
type Arquivado = {
  ficha: { nome: string; numero: number }
  aberto_em: string
  arquivado_em: string
  dados: Record<keyof Comparado, string | null>
  pedido: { id: string; situacao: string; enviado_em: string; decisao_em: string } | null
  tem_foto: boolean
  tem_documento: boolean
  termo_em: string | null
}
/** O cadastro e a conta que só têm o nome, igual nos dois; a conta tem o e-mail do login. */
const SO_O_NOME: Comparado = { nome: 'igual', cpf: 'vazio', nome_mae: 'vazio', nome_pai: 'vazio', telefone: 'vazio', email: 'so_na_conta' }

// Ela troca funções que a da digital (#99) também muda: aplicada depois, desfaria a outra sem dar erro
it('a migração se recusa a entrar depois da digital (#99), e nada muda', async () => {
  const migracao = readdirSync(new URL('../../supabase/migrations/', import.meta.url)).find((a) => a.endsWith('_codigo_ligado.sql'))!
  const db = await criarBanco({ antesDe: migracao })
  await db.exec("create function interno.falta_a_digital() returns boolean language sql as 'select false'")
  const retrato = async () => (await db.query(`select p.oid::regprocedure::text as f, md5(pg_get_functiondef(p.oid)) as texto from pg_proc p
    where p.pronamespace in ('interno'::regnamespace, 'public'::regnamespace) and p.prokind = 'f' order by 1`)).rows
  const antes = await retrato()
  await assert.rejects(aplicarMigracao(db, migracao), /tem de entrar antes da migração da digital \(#99\)/)
  assert.deepEqual(await retrato(), antes)
  assert.equal((await db.query<{ v: string | null }>("select to_regclass('public.ligacoes_cadastro') as v")).rows[0].v, null)
})

describe('"Tenho um código": a secretaria liga antes, a pessoa só digita', () => {
  let db: PGlite
  let presidencia: string
  let secretaria: string
  let tesouraria: string
  let tecnico: string
  let fiscal: string
  let ministro: string
  let igreja: string
  let titulo: string
  let serie = 0

  const um = async <T>(sql: string, ...params: unknown[]): Promise<T> => (await db.query<{ v: T }>(sql, params)).rows[0]?.v
  const chamar = async <T>(quem: string | null, sql: string, ...params: unknown[]): Promise<T> =>
    como(db, quem, async () => (await db.query<{ v: T }>(sql, params)).rows[0]?.v)

  const pessoaDe = (usuario: string) => um<string>('select id as v from public.pessoas where usuario_id = $1 and arquivado_em is null', usuario)
  /** confirmo: a secretaria confirmou, por outro meio, que a conta é da pessoa do cadastro. */
  async function preparar(cadastro: string, conta: string, conferidas: string[] | null = [], quem: string | null = secretaria, confirmo: boolean | null = true) {
    // o cadastro destes casos não tem telefone: o código vai em mãos (a regra tem os testes dela)
    const { valores: _, ...r } = await prepararInteiro(cadastro, conta, conferidas, confirmo, true, quem)
    return r
  }
  const prepararInteiro = (cadastro: string, conta: string, conferidas: string[] | null, confirmo: boolean | null, emMaos: boolean | null, quem: string | null = secretaria) =>
    chamar<Preparo>(quem, 'select public.preparar_ligacao($1, $2, $3, $4, $5) as v', cadastro, conta, conferidas, confirmo, emMaos)
  const historia = (cadastro: string | null, quem: string | null = secretaria) =>
    chamar<{ so_presidencia: boolean; ficha_impede: string[]; ligacoes: Ligacao[] }>(quem, 'select public.ligacoes_da_ficha($1) as v', cadastro)
  const arquivado = (ligacao: string | null, quem: string | null = secretaria) => chamar<Arquivado>(quem, 'select public.cadastro_arquivado($1) as v', ligacao)
  const usar = (login: string | null, codigo: string | null) => chamar<Uso>(login, 'select public.usar_codigo_ligado($1) as v', codigo)
  const desistir = (ligacao: string | null, quem: string | null = secretaria) =>
    chamar<{ situacao: 'desistida' | 'usada' }>(quem, 'select public.desistir_ligacao($1) as v', ligacao)
  /** A ligação deste código. */
  const ligacaoDe = (codigo: string) =>
    um<string>('select l.id as v from public.ligacoes_cadastro l join interno.codigos_segredos s using (codigo_id) where s.hash = interno.hash_codigo($1)', codigo)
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
    tecnico = await criarUsuario(db, 'tecnico@teste.local', 'Técnico de Teste')
    fiscal = await criarUsuario(db, 'fiscal@teste.local', 'Conselheiro de Teste')
    ministro = await criarUsuario(db, 'ministro@teste.local', 'Ministro de Teste')
    igreja = await um("insert into public.igrejas (nome) values ('Igreja Fictícia') returning id as v")
    titulo = await um("select id as v from public.titulos_ministeriais where nome = 'Pastor(a)'")
    await darPerfil(db, presidencia, 'presidencia')
    await darPerfil(db, secretaria, 'secretaria')
    await darPerfil(db, tesouraria, 'tesouraria')
    await darPerfil(db, tecnico, 'admin_tecnico')
    await darPerfil(db, fiscal, 'conselho_fiscal')
    await db.query("insert into public.associados (pessoa_id, forma_admissao) values ($1, 'cadastro_inicial')", [await pessoaDe(ministro)])
  })

  describe('o caminho certo', () => {
    let c: Awaited<ReturnType<typeof caso>>
    let codigo: string
    let numero: number

    it('a secretaria acha a conta pelo nome, com cada dado comparado', async () => {
      c = await caso('Pr. João Batista Fictício')
      numero = await um('select numero_registro as v from public.associados where pessoa_id = $1', c.cadastro)
      const r = await contas(c.cadastro)
      assert.deepEqual(
        r.map(({ conta_id, nome, dados, impedimentos, pedido }) => ({ conta_id, nome, dados, impedimentos, pedido })),
        [{ conta_id: c.conta, nome: c.nome, dados: SO_O_NOME, impedimentos: [], pedido: null }],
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
      assert.deepEqual(await usar(c.login, codigo.toLowerCase().replaceAll('-', '')), { situacao: 'ligada', pessoa_id: c.cadastro, nome: c.nome, numero, pedido: false })
      assert.equal(await pessoaDe(c.login), c.cadastro)
      assert.match(await um<string>('select email as v from public.pessoas where id = $1', c.cadastro), /^conta\d+@teste\.local$/)
      assert.deepEqual(
        (await db.query('select usuario_id, arquivado_em is not null as arquivado, nome from public.pessoas where id = $1', [c.conta])).rows,
        [{ usuario_id: null, arquivado: true, nome: c.nome }],
      )
    })

    it('os outros aparelhos da conta saem (entram de novo, já no cadastro); este continua, e o de outra pessoa também', async () => {
      const outro = await caso()
      const p = await pronto()
      const sessoes = (login: string) => um<string[]>('select array_agg(id::text order by id) as v from auth.sessions where user_id = $1', login)
      await db.query("insert into auth.sessions (user_id, user_agent) values ($1, 'celular'), ($1, 'computador emprestado')", [p.login])
      await db.query('insert into auth.refresh_tokens (user_id, session_id) select user_id::text, id from auth.sessions where user_id = any ($1)', [[p.login, outro.login]])
      // o código errado não tira ninguém
      await usar(p.login, 'ABCD-EFGH-JKLM')
      assert.equal((await sessoes(p.login)).length, 3)
      assert.equal((await usar(p.login, p.codigo)).situacao, 'ligada')
      // no ambiente de teste, a sessão de quem chama tem o id do próprio usuário
      assert.deepEqual(await sessoes(p.login), [p.login])
      assert.deepEqual(await um('select array_agg(session_id::text) as v from auth.refresh_tokens where user_id = $1', p.login), [p.login])
      assert.deepEqual(await sessoes(outro.login), [outro.login])
      assert.equal(await um('select count(*)::int as v from auth.refresh_tokens where user_id = $1', outro.login), 1)
    })

    it('a segunda aba, com o mesmo código, recebe a mesma resposta e não muda nada', async () => {
      assert.deepEqual(await usar(c.login, codigo), { situacao: 'ligada', pessoa_id: c.cadastro, nome: c.nome, numero, pedido: false })
      assert.equal(await um('select count(*)::int as v from public.ligacoes_cadastro where pessoa_id = $1', c.cadastro), 1)
    })

    it('a secretaria e a presidência recebem um aviso no sino, e mais ninguém', async () => {
      const n = await db.query<{ pessoa_id: string; titulo: string; texto: string; link: string }>(
        "select pessoa_id, titulo, texto, link from public.notificacoes where chave like 'ligacao:%' and link = $1",
        [`/ministros/${c.cadastro}`],
      )
      assert.deepEqual(n.rows.map((x) => x.pessoa_id).sort(), [await pessoaDe(presidencia), await pessoaDe(secretaria)].sort())
      assert.ok(n.rows.every((x) => x.titulo === 'Conta ligada ao cadastro' && x.texto.startsWith(`${c.nome} usou o código `)))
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
      for (const codigo of ['ABCD-EFGH-JKLM', '', null, alheio.codigo]) respostas.push(await usar(curioso.login, codigo))
      await passar15Minutos(curioso.login)
      respostas.push(await usar(curioso.login, vencido.codigo!))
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
      for (let i = 0; i < 4; i++) assert.deepEqual(await usar(c.login, `ERRO-${i}`), INVALIDO)
      // o quinto já diz para esperar; e esperando, o certo e o errado têm a mesma resposta e não contam mais
      for (const codigo of ['ERRO-5', c.codigo, 'ERRO-6']) assert.deepEqual(await usar(c.login, codigo), ESPERE)
      assert.equal(await um('select count(*)::int as v from public.tentativas_codigo where usuario_id = $1', c.login), 5)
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
      const dados: Comparado = { nome: 'difere', cpf: 'difere', nome_mae: 'igual', nome_pai: 'vazio', telefone: 'difere', email: 'so_na_conta' }
      for (const conferidas of [[], null, ['cpf', 'nome'], ['invente']])
        assert.deepEqual(await preparar(c.cadastro, c.conta, conferidas), { situacao: 'confirmar', campos: todos, dados })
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
      assert.deepEqual(await usar(c.login, c.codigo), { situacao: 'conferir', pedido: false, ficha_fora: false })
      await nadaMudou(c)
      const r = await preparar(c.cadastro, c.conta, ['telefone'])
      assert.equal((await usar(c.login, r.codigo!)).situacao, 'ligada')
    })

    it('o DDD conta: o mesmo final com outro DDD briga; sem o DDD, com o 55 ou com o zero, é o mesmo telefone', async () => {
      const c = await caso()
      const comparar = async (doCadastro: string, daConta: string) => {
        await db.query('update public.pessoas set telefone = $2 where id = $1', [c.cadastro, doCadastro])
        await db.query('update public.pessoas set telefone = $2 where id = $1', [c.conta, daConta])
        return (await contas(c.cadastro))[0].dados.telefone
      }
      assert.equal(await comparar('(94) 90000-1111', '(11) 90000-1111'), 'difere')
      assert.deepEqual((await preparar(c.cadastro, c.conta)).campos, ['telefone'])
      assert.equal(await comparar('(94) 90000-1111', '+55 11 90000-1111'), 'difere')
      for (const mesmo of ['94900001111', '+55 (94) 90000-1111', '094 90000-1111', '90000-1111', '0000-1111', '(94) 0000-1111'])
        assert.equal(await comparar('(94) 90000-1111', mesmo), 'igual', mesmo)
      assert.equal(await comparar('(94) 90000-1111', '123'), 'so_no_cadastro')
    })

    it('a ligação guarda só o nome do dado que brigava, nunca o valor nem um resumo dele', async () => {
      const c = await caso()
      await db.query("update public.pessoas set cpf = '15350946056' where id = $1", [c.cadastro])
      await db.query("update public.pessoas set cpf = '28625587887' where id = $1", [c.conta])
      assert.equal((await preparar(c.cadastro, c.conta, ['cpf', 'telefone'])).situacao, 'pronta')
      assert.deepEqual(await um('select divergencias as v from public.ligacoes_cadastro where pessoa_id = $1', c.cadastro), ['cpf'])
    })
  })

  describe('a prova de que é a mesma pessoa: o que não dá para comparar aparece, e a secretaria confirma sempre', () => {
    it('só o nome igual: não sai código sem a confirmação, e a resposta diz o que faltou comparar', async () => {
      const c = await caso()
      await db.query("update public.pessoas set cpf = '39053344705', nome_mae = 'Maria Fictícia' where id = $1", [c.cadastro])
      await db.query("update public.pessoas set telefone = '(94) 90000-8888' where id = $1", [c.conta])
      const dados: Comparado = { nome: 'igual', cpf: 'so_no_cadastro', nome_mae: 'so_no_cadastro', nome_pai: 'vazio', telefone: 'so_na_conta', email: 'so_na_conta' }
      assert.deepEqual((await contas(c.cadastro))[0].dados, dados)
      for (const confirmo of [false, null])
        assert.deepEqual(await preparar(c.cadastro, c.conta, [], secretaria, confirmo), { situacao: 'confirmar', campos: [], dados })
      // quem não manda a resposta também não passa
      assert.equal((await chamar<Preparo>(secretaria, "select public.preparar_ligacao($1, $2, '{}') as v", c.cadastro, c.conta)).situacao, 'confirmar')
      assert.equal(await um('select count(*)::int as v from public.codigos_acesso where pessoa_id = $1', c.cadastro), 0)
      assert.equal((await preparar(c.cadastro, c.conta)).situacao, 'pronta')
    })

    it('nem o nome igual: as duas confirmações, e uma não vale pela outra', async () => {
      const c = await caso()
      await db.query("update public.pessoas set nome = 'Outro Nome' where id = $1", [c.conta])
      const falta = async (conferidas: string[], confirmo: boolean) => {
        const { situacao, campos } = await preparar(c.cadastro, c.conta, conferidas, secretaria, confirmo)
        return [situacao, campos]
      }
      for (const [conferidas, confirmo] of [[[], false], [['nome'], false], [[], true]] as const)
        assert.deepEqual(await falta([...conferidas], confirmo), ['confirmar', ['nome']])
      assert.equal((await preparar(c.cadastro, c.conta, ['nome'])).situacao, 'pronta')
    })

    it('nenhum dado igual dispensa a confirmação, sozinho ou com os outros: é a própria conta que os escreve', async () => {
      const iguais: Record<string, string> = { telefone: '(94) 90000-9999', nome_mae: 'Maria Fictícia', nome_pai: 'José Fictício' }
      for (const campos of [['telefone'], ['email'], ['nome_mae'], ['nome_pai'], ['telefone', 'email', 'nome_mae', 'nome_pai']]) {
        const c = await caso()
        const email = await um<string>('select email as v from public.pessoas where id = $1', c.conta)
        for (const campo of campos) {
          // o e-mail da conta é o do login; o resto a pessoa digita em Meu perfil
          for (const id of campo === 'email' ? [c.cadastro] : [c.cadastro, c.conta])
            await db.query(`update public.pessoas set ${campo} = $2 where id = $1`, [id, iguais[campo] ?? email])
        }
        for (const quem of [secretaria, presidencia]) {
          const r = await preparar(c.cadastro, c.conta, [], quem, false)
          assert.deepEqual([r.situacao, r.campos], ['confirmar', []], `${campos}`)
          for (const campo of ['nome', ...campos]) assert.equal(r.dados![campo as keyof Comparado], 'igual', campo)
        }
        assert.equal(await um('select count(*)::int as v from public.codigos_acesso where pessoa_id = $1', c.cadastro), 0)
        assert.equal((await preparar(c.cadastro, c.conta)).situacao, 'pronta')
      }
    })
  })

  describe('desistir da ligação, enquanto a pessoa não digitou o código', () => {
    it('o código deixa de valer, os dois cadastros ficam como estavam, e dá para preparar de novo', async () => {
      const c = await pronto()
      const id = await ligacaoDe(c.codigo)
      assert.deepEqual(await desistir(id), { situacao: 'desistida' })
      assert.deepEqual(await usar(c.login, c.codigo), INVALIDO)
      assert.equal(await chamar(null, "select public.conferir_codigo_acesso($1, 'primeiro_acesso') as v", c.codigo), false)
      await nadaMudou(c)
      const estado = () => db.query('select l.*, k.arquivado_em as codigo_arquivado, k.usado_em from public.ligacoes_cadastro l join public.codigos_acesso k on k.id = l.codigo_id where l.id = $1', [id])
      const antes = (await estado()).rows
      const [linha] = antes as { arquivado_em: Date | null; codigo_arquivado: Date | null; ligado_em: Date | null; usado_em: Date | null }[]
      assert.ok(linha.arquivado_em && linha.codigo_arquivado)
      assert.deepEqual([linha.ligado_em, linha.usado_em], [null, null])
      // de novo: a mesma resposta, e nada muda
      assert.deepEqual(await desistir(id, presidencia), { situacao: 'desistida' })
      assert.deepEqual((await estado()).rows, antes)
      const r = await preparar(c.cadastro, c.conta)
      // a desistência é daquela ligação: a nova continua valendo
      await desistir(id)
      assert.equal((await usar(c.login, r.codigo!)).situacao, 'ligada')
    })

    it('fica na auditoria, com quem desistiu, na ligação e no código', async () => {
      const c = await pronto()
      const id = await ligacaoDe(c.codigo)
      await desistir(id, presidencia)
      const a = await db.query<{ tabela: string; usuario_id: string }>(
        `select a.tabela, a.usuario_id from public.auditoria a
          where a.operacao = 'UPDATE' and a.dados_depois ->> 'arquivado_em' is not null
            and a.registro_id in ($1, (select codigo_id::text from public.ligacoes_cadastro where id::text = $1)) order by a.tabela`,
        [id],
      )
      assert.deepEqual(a.rows, [
        { tabela: 'codigos_acesso', usuario_id: presidencia },
        { tabela: 'ligacoes_cadastro', usuario_id: presidencia },
      ])
    })

    it('depois de usada, recusa: a pessoa segue no cadastro e com o que estava na conta', async () => {
      const c = await pronto()
      const id = await ligacaoDe(c.codigo)
      await usar(c.login, c.codigo)
      assert.deepEqual(await desistir(id), { situacao: 'usada' })
      assert.equal(await pessoaDe(c.login), c.cadastro)
      assert.equal(await um('select arquivado_em as v from public.ligacoes_cadastro where id = $1', id), null)
      assert.equal((await chamar<{ cadastros_anteriores: unknown[] }>(c.login, 'select public.meus_dados() as v')).cadastros_anteriores.length, 1)
    })

    it('só quem pode preparar: a secretaria e a presidência, com a mesma recusa exista a ligação ou não; a de quem dirige, só a presidência', async () => {
      const c = await pronto()
      const id = await ligacaoDe(c.codigo)
      const nenhuma = '00000000-0000-4000-8000-000000000000'
      for (const quem of [null, c.login, ministro, tesouraria, tecnico, fiscal])
        for (const qual of [id, nenhuma, null]) await assert.rejects(desistir(qual, quem), erroComCodigo(SEM_PERMISSAO))
      for (const qual of [nenhuma, null]) await assert.rejects(desistir(qual), /Ligação não encontrada/)
      assert.equal((await usar(c.login, c.codigo)).situacao, 'ligada')
      const d = await caso()
      await db.query("insert into public.perfis_acesso (pessoa_id, perfil) values ($1, 'tesouraria')", [d.cadastro])
      const r = await preparar(d.cadastro, d.conta, [], presidencia)
      const dele = await ligacaoDe(r.codigo!)
      await assert.rejects(desistir(dele), erroComCodigo(SEM_PERMISSAO))
      assert.deepEqual(await desistir(dele, presidencia), { situacao: 'desistida' })
      assert.deepEqual(await usar(d.login, r.codigo!), INVALIDO)
    })
  })

  // P1, P3 e P8 (22/12/2026): o que a secretaria vê para conferir
  describe('o que a tela de conferir mostra', () => {
    it('os valores dos dois lados, com o CPF só no meio, e nada de código', async () => {
      const c = await caso()
      await db.query("update public.pessoas set telefone = '(94) 90000-3344', cpf = '01234567890', nome_mae = 'Maria Fictícia' where id = $1", [c.cadastro])
      await db.query("update public.pessoas set cpf = '98765432100' where id = $1", [c.conta])
      const r = await prepararInteiro(c.cadastro, c.conta, [], false, false)
      const email = await um<string>('select email as v from public.pessoas where id = $1', c.conta)
      assert.deepEqual([r.situacao, r.campos, r.codigo], ['confirmar', ['cpf'], undefined])
      assert.deepEqual(r.valores, {
        nome: { ficha: c.nome, conta: c.nome },
        cpf: { ficha: '•••.345.678-••', conta: '•••.654.321-••' },
        nome_mae: { ficha: 'Maria Fictícia', conta: null },
        nome_pai: { ficha: null, conta: null },
        telefone: { ficha: '(94) 90000-3344', conta: null },
        email: { ficha: null, conta: email },
      })
    })

    it('o CPF diferente: sem marcar que conferiu, não sai código, mesmo com a pessoa confirmada', async () => {
      const c = await caso()
      await db.query("update public.pessoas set cpf = '12345678909' where id = $1", [c.cadastro])
      await db.query("update public.pessoas set cpf = '93541134780' where id = $1", [c.conta])
      assert.equal((await prepararInteiro(c.cadastro, c.conta, [], true, true)).situacao, 'confirmar')
      assert.equal((await prepararInteiro(c.cadastro, c.conta, ['cpf'], false, true)).situacao, 'confirmar')
      assert.equal((await prepararInteiro(c.cadastro, c.conta, ['cpf'], true, true)).situacao, 'pronta')
    })

    it('a conta que já é de um associado vem com o número dele', async () => {
      const c = await caso()
      await db.query("insert into public.associados (pessoa_id, forma_admissao) values ($1, 'cadastro_inicial')", [c.conta])
      const [conta] = await contas(c.cadastro)
      assert.equal(conta.numero, await um('select numero_registro as v from public.associados where pessoa_id = $1', c.conta))
      assert.ok(conta.impedimentos.includes('associados'))
    })

    it('a de quem dirige: a secretaria vê que é só da presidência, e nem a comparação recebe', async () => {
      const c = await caso()
      assert.equal((await historia(c.cadastro)).so_presidencia, false)
      await db.query("insert into public.perfis_acesso (pessoa_id, perfil) values ($1, 'tesouraria')", [c.cadastro])
      assert.equal((await historia(c.cadastro)).so_presidencia, true)
      assert.equal((await historia(c.cadastro, presidencia)).so_presidencia, false)
      await assert.rejects(prepararInteiro(c.cadastro, c.conta, [], false, false), erroComCodigo(SEM_PERMISSAO))
    })
  })

  // P4 (22/12/2026): a ficha sem telefone, ou com um número antigo
  describe('a entrega em mãos', () => {
    it('a ficha sem telefone que sirva: o código só sai para entregar em mãos', async () => {
      const c = await caso()
      for (const telefone of [null, '', '0000-3344']) {
        await db.query('update public.pessoas set telefone = $2 where id = $1', [c.cadastro, telefone])
        for (const emMaos of [false, null]) assert.deepEqual(await prepararInteiro(c.cadastro, c.conta, [], true, emMaos), { situacao: 'em_maos' })
      }
      // quem não manda a resposta também não passa
      assert.equal((await chamar<Preparo>(secretaria, "select public.preparar_ligacao($1, $2, '{}', true) as v", c.cadastro, c.conta)).situacao, 'em_maos')
      assert.equal(await um('select count(*)::int as v from public.codigos_acesso where pessoa_id = $1', c.cadastro), 0)
      // e a confirmação continua valendo
      assert.equal((await prepararInteiro(c.cadastro, c.conta, [], false, true)).situacao, 'confirmar')
      assert.equal((await prepararInteiro(c.cadastro, c.conta, [], true, true)).situacao, 'pronta')
      assert.equal((await historia(c.cadastro)).ligacoes[0].em_maos, true)
    })

    it('com telefone, vai pela mensagem; com o número antigo, a secretaria escolhe em mãos', async () => {
      const c = await caso()
      await db.query("update public.pessoas set telefone = '(94) 90000-3344' where id = $1", [c.cadastro])
      for (const emMaos of [false, true]) {
        const r = await prepararInteiro(c.cadastro, c.conta, [], true, emMaos)
        assert.equal(r.situacao, 'pronta')
        assert.equal(r.expira_em, (await historia(c.cadastro)).ligacoes[0].expira_em)
        assert.equal((await historia(c.cadastro)).ligacoes[0].em_maos, emMaos)
      }
    })
  })

  describe('a linha do tempo da ficha e o cadastro arquivado', () => {
    it('cada passo com quem e quando: trocada, desistida, vencida, esperando e ligada', async () => {
      const c = await caso()
      const estados = async () => (await historia(c.cadastro)).ligacoes.map((l) => l.estado)
      assert.deepEqual(await estados(), [])
      await preparar(c.cadastro, c.conta)
      const segunda = await preparar(c.cadastro, c.conta)
      assert.deepEqual(await estados(), ['esperando', 'trocada'])
      await desistir(await ligacaoDe(segunda.codigo!), presidencia)
      const [desistida] = (await historia(c.cadastro)).ligacoes
      assert.deepEqual([desistida.estado, desistida.encerrada_por], ['desistida', 'Presidência de Teste'])
      assert.ok(desistida.encerrada_em)
      await preparar(c.cadastro, c.conta)
      await db.query("update public.codigos_acesso set expira_em = now() - interval '1 second' where pessoa_id = $1 and arquivado_em is null", [c.cadastro])
      assert.deepEqual(await estados(), ['vencida', 'desistida', 'trocada'])
      await db.query("update public.pessoas set nome_mae = 'Mãe Certa' where id = $1", [c.cadastro])
      await db.query("update public.pessoas set nome_mae = 'Outra Mãe' where id = $1", [c.conta])
      const r = await preparar(c.cadastro, c.conta, ['nome_mae'])
      const [l] = (await historia(c.cadastro, presidencia)).ligacoes
      assert.deepEqual(
        [l.estado, l.conta_id, l.preparada_por, l.conferidos, l.ligado_em, l.encerrada_em, l.encerrada_por],
        ['esperando', c.conta, 'Secretária de Teste', ['nome_mae'], null, null, null],
      )
      assert.match(l.conta_email, /^conta\d+@teste\.local$/)
      await usar(c.login, r.codigo!)
      const [usada] = (await historia(c.cadastro)).ligacoes
      assert.equal(usada.estado, 'ligada')
      assert.ok(usada.ligado_em)
      // desfeita à mão: não é a ligação de agora, nem abre o cadastro arquivado
      await db.query('update public.ligacoes_cadastro set arquivado_em = now() where id = $1', [usada.id])
      assert.equal((await estados())[0], 'desfeita')
      await assert.rejects(arquivado(usada.id), /Ligação não encontrada/)
    })

    it('a linha do tempo nunca traz o código, e o nome de quem preparou não abre o cadastro dele', async () => {
      const c = await pronto()
      const texto = JSON.stringify(await historia(c.cadastro))
      assert.ok(!texto.includes(c.codigo) && !texto.includes(c.codigo.replaceAll('-', '')))
      assert.ok(!texto.includes('secretaria@teste.local') && !texto.includes(secretaria))
    })

    it('o cadastro arquivado: os dados que a conta tinha, com o CPF só no meio, e o que veio junto', async () => {
      const c = await caso()
      const termo = await um<string>('select id as v from public.termos_uso where publicado_em is not null order by versao desc limit 1')
      await chamar(c.login, "select public.aceitar_termo($1, 'Aparelho fictício', true, true, false) as v", termo)
      const pedido = await pedirAssociacao(c.login)
      await db.query("update public.pessoas set cpf = '86288366757', nome_mae = 'Mãe da Conta', telefone = '(94) 90000-1122' where id = $1", [c.conta])
      const r = await preparar(c.cadastro, c.conta)
      const id = await ligacaoDe(r.codigo!)
      // só depois de ligada
      await assert.rejects(arquivado(id), /Ligação não encontrada/)
      await usar(c.login, r.codigo!)
      const a = await arquivado(id, presidencia)
      assert.deepEqual(a.ficha, { nome: c.nome, numero: await um('select numero_registro as v from public.associados where pessoa_id = $1', c.cadastro) })
      assert.deepEqual([a.dados.cpf, a.dados.nome_mae, a.dados.nome_pai, a.dados.telefone], ['•••.883.667-••', 'Mãe da Conta', null, '(94) 90000-1122'])
      assert.deepEqual([a.pedido!.id, a.pedido!.situacao, a.tem_foto, a.tem_documento], [pedido, 'desistiu', true, true])
      assert.ok(a.pedido!.enviado_em && a.pedido!.decisao_em && a.termo_em && a.arquivado_em && a.aberto_em)
      const sem = await pronto()
      await usar(sem.login, sem.codigo)
      assert.equal((await historia(sem.cadastro)).ligacoes[0].tem_pedido, false)
      const vazio = await arquivado(await ligacaoDe(sem.codigo))
      assert.deepEqual([vazio.pedido, vazio.tem_foto, vazio.tem_documento, vazio.termo_em], [null, false, false, null])
    })
  })

  // A ficha de quem foi desligado, ou faleceu, não recebe conta (o_que_impede_a_ficha; coordenação, 31/12/2026)
  describe('a ficha de quem foi desligado, ou faleceu', () => {
    const mudar = (cadastro: string, situacao: string) => db.query('update public.associados set situacao = $2::public.situacao_associado where pessoa_id = $1', [cadastro, situacao])

    for (const situacao of ['desligado', 'falecido']) {
      it(`${situacao}: não se liga, nem no preparo nem com o código já na mão, e o pedido em análise continua`, async () => {
        const c = await caso()
        const pedido = await pedirAssociacao(c.login)
        const oPedido = async () => (await db.query('select * from public.pedidos_associacao where id = $1', [pedido])).rows
        const antes = await oPedido()
        const { codigo } = await preparar(c.cadastro, c.conta)
        assert.deepEqual((await historia(c.cadastro)).ficha_impede, [])
        await mudar(c.cadastro, situacao)
        // a pessoa digita: a tela diz que a ficha não está mais ativa, e nada muda
        assert.deepEqual(await usar(c.login, codigo!), { situacao: 'conferir', pedido: true, ficha_fora: true })
        await nadaMudou(c)
        assert.deepEqual(await oPedido(), antes)
        // a secretaria: o motivo, sem a comparação e sem código novo
        const motivo = [`ficha_${situacao}`]
        for (const quem of [secretaria, presidencia]) assert.deepEqual(await preparar(c.cadastro, c.conta, [], quem), { situacao: 'impedida', motivos: motivo })
        assert.deepEqual((await historia(c.cadastro)).ficha_impede, motivo)
        assert.deepEqual((await contas(c.cadastro))[0].impedimentos, motivo)
        assert.equal(await um('select count(*)::int as v from public.codigos_acesso where pessoa_id = $1', c.cadastro), 1)
        // e o pedido segue o caminho de sempre: a pessoa ainda pode desistir dele, e pedir de novo
        await chamar(c.login, "update public.pedidos_associacao set situacao = 'desistiu' where id = $1 returning id as v", pedido)
        assert.ok(await pedirAssociacao(c.login))
      })
    }

    it('o código de primeiro acesso não sai para ela, nem pela presidência; com a ficha ativa, sai', async () => {
      const cadastro = await cadastrar('Pr. Saiu de Teste')
      assert.ok(await gerarComum(cadastro))
      for (const [situacao, motivo] of [['desligado', /de quem foi desligado do COMEP: para voltar, a pessoa faz um pedido de associação/], ['falecido', /de um associado falecido/]] as const) {
        await db.exec('set session_replication_role = replica')
        await mudar(cadastro, situacao)
        await db.exec('set session_replication_role = origin')
        for (const quem of [secretaria, presidencia]) await assert.rejects(gerarComum(cadastro, quem), motivo)
        assert.equal(await um('select count(*)::int as v from public.codigos_acesso where pessoa_id = $1', cadastro), 1)
      }
    })

    it('quem voltou, com a ficha ativa de novo, pode ser ligado', async () => {
      const c = await caso()
      await mudar(c.cadastro, 'desligado')
      assert.equal((await preparar(c.cadastro, c.conta)).situacao, 'impedida')
      await db.exec('set session_replication_role = replica')
      await mudar(c.cadastro, 'ativo')
      await db.exec('set session_replication_role = origin')
      const r = await preparar(c.cadastro, c.conta)
      assert.equal((await usar(c.login, r.codigo!)).situacao, 'ligada')
    })
  })

  // o caminho que a tela de conferir ensina: o CPF que está só na conta, ou o errado da ficha, se acerta depois do código
  // Dois caminhos ao mesmo tempo só não esperam um pelo outro se todos seguram na mesma ordem. O PGlite tem uma conexão só: a corrida de
  // verdade é provada à parte, no PostgreSQL, e aqui fica a guarda: todas as travas de cada função, uma por uma, na ordem em que estão
  it('a ordem das travas: o cadastro primeiro, e depois a trava do código', async () => {
    for (const [funcao, ordem] of [
      ['gerar_codigo_acesso(uuid, public.finalidade_codigo)', ['pessoas for key share', 'codigo_acesso']],
      // um preparo de cada vez, e nunca junto com o registro da diretoria: ele arquiva também o código que a conta tinha em outra ficha
      ['preparar_ligacao(uuid, uuid, text[], boolean, boolean)', ['comep: mandatos', 'pessoas por id for no key update', 'codigo_acesso']],
      ['desistir_ligacao(uuid)', ['pessoas por id for no key update', 'codigo_acesso']],
      // um uso de cada vez; muda o login dos dois: segura inteiro já no começo, e não só na hora de gravar
      ['usar_codigo_ligado(text)', ['codigo_ligado', 'codigo_ligado: uso', 'pedidos_associacao por id for update', 'pessoas por id for update', 'codigo_acesso']],
    ] as const) {
      const texto = await um<string>(`select pg_get_functiondef('interno.${funcao}'::regprocedure) as v`)
      const travas = [...texto.matchAll(/pg_advisory_xact_lock\(hashtext\('([^']+)'|perform 1 from public\.(\w+) where [^;]*?( order by id)? (for [a-z ]+);/g)]
      assert.deepEqual(travas.map(([, consultiva, tabela, porId, modo]) => consultiva ?? `${tabela}${porId ? ' por id' : ''} ${modo}`), ordem, funcao)
    }
  })

  describe('acertar o CPF da ficha', () => {
    const gravarCpf = (cadastro: string, cpf: string) => chamar<string | null>(secretaria, 'select public.gravar_identidade($1, $2) as v', cadastro, { cpf })

    it('antes de a pessoa digitar, o CPF da conta não entra na ficha; depois, entra', async () => {
      for (const [daFicha, daConta] of [[null, '10020030088'], ['20030040094', '30040050009']]) {
        const c = await caso()
        await db.query('update public.pessoas set cpf = $2 where id = $1', [c.cadastro, daFicha])
        await db.query('update public.pessoas set cpf = $2 where id = $1', [c.conta, daConta])
        assert.equal(await gravarCpf(c.cadastro, daConta), 'cpf_repetido')
        const r = await preparar(c.cadastro, c.conta, ['cpf'])
        assert.equal(await gravarCpf(c.cadastro, daConta), 'cpf_repetido')
        assert.equal((await usar(c.login, r.codigo!)).situacao, 'ligada')
        assert.notEqual(await gravarCpf(c.cadastro, daConta), 'cpf_repetido')
        assert.equal(await um('select cpf as v from public.pessoas where id = $1', c.cadastro), daConta)
      }
    })
  })

  // P6 (22/12/2026): o pedido de associação que estava em análise
  describe('o pedido de associação na hora do código', () => {
    it('em análise ou com pendência, fecha sozinho como desistência; na assembleia, a ligação espera e o pedido fica como estava', async () => {
      for (const [situacao, depois, uso] of [
        ['enviado', 'desistiu', 'ligada'],
        ['pendencia', 'desistiu', 'ligada'],
        ['aguardando_assembleia', 'aguardando_assembleia', 'conferir'],
      ]) {
        const c = await caso()
        const pedido = await pedirAssociacao(c.login)
        const r = await preparar(c.cadastro, c.conta)
        // foi para a pauta depois do preparo: a trava é na hora de digitar também
        await db.exec('set session_replication_role = replica')
        await db.query('update public.pedidos_associacao set situacao = $2 where id = $1', [pedido, situacao])
        await db.exec('set session_replication_role = origin')
        const u = await usar(c.login, r.codigo!)
        assert.deepEqual([u.situacao, u.pedido], [uso, true], situacao)
        assert.equal((await historia(c.cadastro)).ligacoes[0].tem_pedido, true)
        assert.equal(await um('select situacao as v from public.pedidos_associacao where id = $1', pedido), depois)
        assert.equal(await pessoaDe(c.login), uso === 'ligada' ? c.cadastro : c.conta)
      }
    })
  })

  describe('a ligação errada, desfeita à mão: o dono do cadastro não vê nada da outra pessoa', () => {
    type Dados = { cadastros_anteriores: unknown[]; arquivos: unknown[] }
    async function errada() {
      const c = await pronto()
      await db.query("update public.pessoas set nome_mae = 'Mãe do Homônimo' where id = $1", [c.conta])
      await chamar(c.login, "insert into storage.objects (bucket_id, name) values ('documentos', $1) returning id as v", `pessoas/${c.conta}/comprovante-1.pdf`)
      assert.equal((await usar(c.login, c.codigo)).situacao, 'ligada')
      return c
    }
    const ve = async (login: string, conta: string) => {
      const d = await chamar<Dados>(login, 'select public.meus_dados() as v')
      const abre = await chamar<number>(login, 'select count(*)::int as v from storage.objects where name like $1', `pessoas/${conta}/%`)
      return [d.cadastros_anteriores.length, d.arquivos.length, abre]
    }
    const donoEntra = async (c: { cadastro: string }) => {
      const dono = await criarUsuario(db, `dono${++serie}@teste.local`, undefined, { codigo_acesso: await gerarComum(c.cadastro) })
      assert.equal(await pessoaDe(dono), c.cadastro)
      return dono
    }

    it('com a conta devolvida a quem a abriu', async () => {
      const c = await errada()
      assert.deepEqual(await ve(c.login, c.conta), [1, 1, 1])
      await db.query('update public.pessoas set usuario_id = null where id = $1', [c.cadastro])
      await db.query('update public.pessoas set usuario_id = $1, arquivado_em = null where id = $2', [c.login, c.conta])
      assert.deepEqual(await ve(await donoEntra(c), c.conta), [0, 0, 0])
      assert.deepEqual(await ve(c.login, c.conta), [0, 1, 1])
    })

    it('com o login excluído', async () => {
      const c = await errada()
      await db.query('delete from auth.users where id = $1', [c.login])
      assert.deepEqual(await ve(await donoEntra(c), c.conta), [0, 0, 0])
    })

    it('com a ligação arquivada, nem quem a usou vê mais a conta por ela', async () => {
      const c = await errada()
      await db.query('update public.ligacoes_cadastro set arquivado_em = now() where pessoa_id = $1', [c.cadastro])
      assert.deepEqual(await ve(c.login, c.conta), [0, 0, 0])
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

    it('a inscrição em evento impede; cancelada, não impede mais, e fica guardada com a conta', async () => {
      const c = await caso()
      // sem os gatilhos: a inscrição de verdade tem os testes dela
      await db.exec('set session_replication_role = replica')
      const evento = await um<string>("insert into public.eventos (titulo, inicio) values ('Evento Fictício', now() + interval '9 days') returning id as v")
      const inscricao = await um<string>(
        `insert into public.evento_inscricoes (evento_id, numero, nome, telefone, situacao, valor, aceite_em, aceite_texto, pessoa_id)
         values ($1, 1, 'Inscrição Fictícia', '94900000000', 'confirmada', 0, now(), 'Aceito', $2) returning id as v`,
        evento,
        c.conta,
      )
      await db.exec('set session_replication_role = origin')
      await impedida(c, 'evento_inscricoes')
      await chamar(secretaria, "select public.cancelar_inscricao($1, 'Não vai mais') as v", inscricao)
      const r = await preparar(c.cadastro, c.conta)
      assert.equal(r.situacao, 'pronta')
      assert.equal((await usar(c.login, r.codigo!)).situacao, 'ligada')
      assert.equal(await um('select pessoa_id as v from public.evento_inscricoes where id = $1', inscricao), c.conta)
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
      assert.deepEqual(await usar(c.login, c.codigo), { situacao: 'conferir', pedido: false, ficha_fora: false })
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
        pessoa_id: c.cadastro,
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
      for (const quem of [null, c.login, ministro, tesouraria, tecnico, fiscal])
        for (const id of [c.cadastro, nenhum, null as unknown as string]) {
          await assert.rejects(contas(id, quem), erroComCodigo(SEM_PERMISSAO))
          await assert.rejects(preparar(id, c.conta, [], quem), erroComCodigo(SEM_PERMISSAO))
          await assert.rejects(historia(id, quem), erroComCodigo(SEM_PERMISSAO))
          await assert.rejects(arquivado(id, quem), erroComCodigo(SEM_PERMISSAO))
        }
      assert.equal((await contas(c.cadastro, presidencia)).length, 1)
      await assert.rejects(contas(nenhum), /Pessoa não encontrada/)
      await assert.rejects(preparar(nenhum, c.conta), /Pessoa não encontrada/)
      await assert.rejects(historia(nenhum), /Pessoa não encontrada/)
      await assert.rejects(arquivado(nenhum), /Ligação não encontrada/)
      assert.deepEqual(await preparar(c.cadastro, nenhum), { situacao: 'impedida', motivos: ['nao_e_conta_aberta'] })
    })

    it('usar: só quem entrou no sistema', async () => {
      await assert.rejects(usar(null, 'ABCD-EFGH-JKLM'), erroComCodigo(SEM_PERMISSAO))
    })

    it('a tabela: a secretaria e a presidência leem, ninguém grava; as tentativas ninguém lê', async () => {
      const c = await pronto()
      const quantas = (quem: string) => chamar<number>(quem, 'select count(*)::int as v from public.ligacoes_cadastro where pessoa_id = $1', c.cadastro)
      assert.deepEqual([await quantas(secretaria), await quantas(presidencia)], [1, 1])
      for (const quem of [tesouraria, tecnico, fiscal, ministro, c.login]) assert.equal(await quantas(quem), 0)
      for (const sql of ['update public.ligacoes_cadastro set ligado_em = now()', 'select count(*) from public.tentativas_codigo', 'delete from public.tentativas_codigo'])
        await assert.rejects(chamar(secretaria, sql), erroComCodigo(SEM_PERMISSAO))
      await assert.rejects(chamar(null, 'select count(*) from public.ligacoes_cadastro'), erroComCodigo(SEM_PERMISSAO))
    })
  })
})
