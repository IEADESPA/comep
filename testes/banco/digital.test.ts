// A digital ou o rosto do aparelho para quem tem perfil de acesso (issue #99, tela 23.10).
//   - Nasce desligada: nada muda na entrada de ninguém. Ligada, há 30 dias em que a senha ainda basta.
//   - Depois do prazo, sem a digital, só o perfil de ministro vale, também nas políticas; ao cadastrar, tudo volta na hora.
//   - Só vale a chave cadastrada aqui, e só a sessão aberta com ela.
//   - Perdeu o celular: a presidência e a secretaria liberam; quem tem perfil ou cargo da diretoria ou do Conselho Fiscal, só a
//     presidência, a mesma regra do código de nova senha; alguém da presidência, só outra pessoa da presidência.
//   - Cada digital cadastrada avisa a pessoa no sino.
// Migração: supabase/migrations/20261228230000_digital_ligada.sql. Nomes fictícios. Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { before, beforeEach, describe, it } from 'node:test'
import { aplicarMigracao, como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

const SEM_PERMISSAO = '42501'
const QUEM = ['ministro', 'secretaria', 'outraSecretaria', 'tesouraria', 'tesoureiroPeloMandato', 'conselhoFiscal', 'adminTecnico', 'adminQueSaiu', 'tesoureiroEleito', 'presidencia', 'outraPresidencia', 'peloMandato', 'preside'] as const
type Quem = (typeof QUEM)[number]
/** Só a presidência libera a digital destes (31/12/2026), como no código de nova senha. */
const SO_A_PRESIDENCIA = ['outraSecretaria', 'tesouraria', 'tesoureiroPeloMandato', 'conselhoFiscal', 'adminTecnico'] as const
type MinhaDigital = {
  ligada: boolean
  prazo_ate?: string
  dias?: number
  venceu?: boolean
  obrigatoria?: boolean
  confirmada?: boolean
  perfis?: string[]
  aparelhos?: { id: string; aparelho: string; usada_em: string | null }[]
}

describe('a digital de quem tem perfil de acesso (#99)', () => {
  let db: PGlite
  const u = {} as Record<Quem, string>
  const pessoa = {} as Record<Quem, string>
  let igreja: string

  const valor = async <T>(sql: string, p: unknown[] = []) => Object.values((await db.query<Record<string, T>>(sql, p)).rows[0] ?? {})[0] as T
  const pelaChave = new Set<string>()
  /** Pergunta como a pessoa, na sessão dada (a da senha, se não disser). */
  const pedir = <T>(quem: Quem, sql: string, p: unknown[] = [], sessao = u[quem]) =>
    como(db, u[quem], () => valor<T>(sql, p), sessao, pelaChave.has(sessao) ? 'passkey' : 'password')
  /** O mesmo por dentro do banco: para as funções que só outras funções chamam. */
  const porDentro = <T>(quem: Quem, sql: string, p: unknown[] = []) =>
    como(db, u[quem], async () => {
      await db.exec('reset role')
      return valor<T>(sql, p)
    })
  const minha = (quem: Quem, sessao?: string) => pedir<MinhaDigital>(quem, 'select public.minha_digital()', [], sessao)
  const perfis = (quem: Quem, sessao?: string) => pedir<string[]>(quem, 'select public.meus_perfis()', [], sessao)
  const vencer = () => db.query('update public.config_digital set prazo_ate = current_date - 1 where id')

  /** O que a Auth faz quando o aparelho cria a chave: basta a sessão aberta com a senha. */
  const chaveNaAuth = (quem: Quem, ha = '0 minutes') =>
    valor<string>('insert into auth.webauthn_credentials (user_id, created_at) values ($1, now() - $2::interval) returning id', [u[quem], ha])
  const cadastrar = async (quem: Quem, sessao?: string, aparelho = 'Celular') => {
    await pedir(quem, 'select public.preparar_digital()', [], sessao)
    const chave = await chaveNaAuth(quem)
    await pedir(quem, 'select public.cadastrar_digital($1, $2)', [chave, aparelho], sessao)
    return chave
  }
  const abrirSessao = async (quem: Quem) => {
    const id = randomUUID()
    await db.query('insert into auth.sessions (id, user_id) values ($1, $2)', [id, u[quem]])
    await db.query("insert into auth.mfa_amr_claims (session_id, authentication_method) values ($1, 'password')", [id])
    return id
  }
  /** O que a Auth faz na entrada pela chave: o uso da chave, a sessão e a marca, na mesma transação. */
  const entrarComAChave = async (quem: Quem, chave: string) => {
    const id = randomUUID()
    await db.transaction(async (t) => {
      await t.query('update auth.webauthn_credentials set last_used_at = now() where id = $1', [chave])
      await t.query('insert into auth.sessions (id, user_id) values ($1, $2)', [id, u[quem]])
      await t.query("insert into auth.mfa_amr_claims (session_id, authentication_method) values ($1, 'passkey')", [id])
    })
    pelaChave.add(id)
    return id
  }
  /** A entrada pela chave num servidor em que o gatilho da sessão não valesse: as outras travas têm de segurar sozinhas. */
  const entrarSemOGatilho = async (quem: Quem, chave: string) => {
    await db.exec('alter table auth.sessions disable trigger recusar_chave_sem_cadastro')
    try {
      return await entrarComAChave(quem, chave)
    } finally {
      await db.exec('alter table auth.sessions enable trigger recusar_chave_sem_cadastro')
    }
  }
  const gatilhos = async () =>
    (await db.query<{ t: string }>("select tgname::text as t from pg_trigger where tgname in ('recusar_chave_sem_cadastro', 'trocou_a_senha') order by 1")).rows.map((l) => l.t)
  const chavesNaAuth = async (quem: Quem) =>
    (await db.query<{ id: string }>('select id from auth.webauthn_credentials where user_id = $1 order by created_at, id', [u[quem]])).rows.map((r) => r.id)
  const confirmar = (quem: Quem, sessao: string) => pedir<boolean>(quem, 'select public.confirmar_digital()', [], sessao)
  const liberar = (quem: Quem, de: Quem, motivo = 'Perdeu o celular; falei por telefone.') =>
    pedir(quem, 'select public.liberar_digital($1, $2)', [pessoa[de], motivo])

  before(async () => {
    db = await criarBanco()
    for (const quem of QUEM) {
      u[quem] = await criarUsuario(db, `${quem}@teste.local`, `Fulano ${quem} de Teste`)
      pessoa[quem] = await valor<string>('select id from public.pessoas where usuario_id = $1', [u[quem]])
      await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [pessoa[quem]])
    }
    await darPerfil(db, u.secretaria, 'secretaria')
    await darPerfil(db, u.outraSecretaria, 'secretaria')
    await darPerfil(db, u.tesouraria, 'tesouraria')
    await darPerfil(db, u.conselhoFiscal, 'conselho_fiscal')
    await darPerfil(db, u.adminTecnico, 'admin_tecnico')
    // saiu do COMEP como associado e continua a cuidar do sistema
    await darPerfil(db, u.adminQueSaiu, 'admin_tecnico')
    await db.query("update public.associados set situacao = 'desligado' where pessoa_id = $1", [pessoa.adminQueSaiu])
    await darPerfil(db, u.presidencia, 'presidencia')
    await darPerfil(db, u.outraPresidencia, 'presidencia')
    for (const [quem, cargo] of [['peloMandato', 'presidente'], ['tesoureiroPeloMandato', 'primeiro_tesoureiro']] as const) {
      await db.query('insert into public.mandatos (pessoa_id, cargo, inicio, fim) values ($1, $2, current_date - 10, current_date + 900)', [pessoa[quem], cargo])
    }
    // eleito, com a posse por vir
    await db.query("insert into public.mandatos (pessoa_id, cargo, inicio, fim) values ($1, 'segundo_tesoureiro', current_date + 5, current_date + 900)", [pessoa.tesoureiroEleito])
    igreja = await valor<string>("insert into public.igrejas (nome) values ('Igreja Fictícia da Digital') returning id")
    await db.query("insert into public.vinculos_igreja (pessoa_id, igreja_id, pastor_presidente, inicio) values ($1, $2, true, '2020-01-01')", [pessoa.preside, igreja])
  })

  beforeEach(async () => {
    await db.exec(`
      update public.digitais set arquivado_em = now() where arquivado_em is null;
      delete from interno.digital_sessoes;
      delete from auth.webauthn_credentials;
      delete from auth.sessions where id <> user_id;
      insert into auth.sessions (id, user_id) select id, id from auth.users on conflict do nothing;
      select interno.desligar_digital();
      select interno.ligar_digital('Fulana da IEADESPA');
    `)
  })

  const desligada = () => db.exec('select interno.desligar_digital()')

  it('nasce desligada, e desligada nada muda na entrada de ninguém', async () => {
    const novo = await db.query<{ v: string }>("select column_default as v from information_schema.columns where table_name = 'config_digital' and column_name = 'ligada_em'")
    assert.equal(novo.rows[0].v, null)
    await desligada()
    assert.deepEqual(await minha('secretaria'), { ligada: false })
    assert.equal(await como(db, null, () => valor('select public.digital_ligada()')), false)
    assert.deepEqual(await perfis('secretaria'), ['ministro', 'secretaria'])
    assert.equal(await pedir('presidencia', "select count(*)::int from public.situacao_das_digitais($1)", [[pessoa.secretaria]]), 0)
    await assert.rejects(pedir('secretaria', 'select public.preparar_digital()'), /ainda não está ligada/)
  })

  it('só o dono do banco liga e desliga; ligar duas vezes não estica o prazo', async () => {
    for (const f of ["ligar_digital('Fulana')", 'desligar_digital()', `soltar_digitais('${pessoa.secretaria}', 'x')`]) {
      await assert.rejects(pedir('presidencia', `select interno.${f}`), erroComCodigo(SEM_PERMISSAO), f)
    }
    await assert.rejects(db.exec("select interno.ligar_digital('Fulana', 60)"), /já está ligada/)
    assert.equal(await valor('select prazo_ate - current_date from public.config_digital'), 30)
    for (const dias of ['null', '0', '366']) await assert.rejects(db.exec(`select interno.ligar_digital('Fulana', ${dias})`), /de 1 a 365 dias/, dias)
    for (const nome of ['null', "'  '"]) await assert.rejects(db.exec(`select interno.ligar_digital(${nome})`), /Escreva o nome de quem liga/, nome)
  })

  it('a auditoria diz quem ligou e quem desligou', async () => {
    await db.exec("select interno.desligar_digital('Beltrano da IEADESPA')")
    const r = await db.query<{ ligada: boolean; quem: string }>(
      "select dados_depois ->> 'ligada_em' is not null as ligada, dados_depois ->> 'mudada_por' as quem from public.auditoria where tabela = 'config_digital' order by id desc limit 2",
    )
    assert.deepEqual(r.rows, [{ ligada: false, quem: 'Beltrano da IEADESPA' }, { ligada: true, quem: 'Fulana da IEADESPA' }])
    // na pressa, desligar sem o nome também vale
    await db.exec("select interno.ligar_digital('Fulana da IEADESPA'); select interno.desligar_digital();")
    assert.match(await valor<string>('select mudada_por from public.config_digital'), /^sem o nome/)
  })

  // Uma migração aplicada fora de ordem, ou uma nova, que reescreva uma destas sem a trava aparece aqui
  const COM_A_TRAVA = ['igrejas_dos_meus_recibos', 'igrejas_que_cuido', 'igrejas_que_presido', 'meus_perfis', 'minha_igreja', 'minhas_igrejas_dos_recibos', 'presido_a_igreja', 'tenho_perfil']

  it('com todas as migrações, as oito funções têm a trava, e "Baixar os meus dados" leva as digitais', async () => {
    const r = await db.query<{ funcao: string; com_a_trava: boolean }>('select * from interno.conferir_a_trava() order by 1')
    assert.deepEqual(r.rows, COM_A_TRAVA.map((funcao) => ({ funcao, com_a_trava: true })))
    assert.ok('digitais' in (await pedir<object>('ministro', 'select interno.meus_dados()')))
  })

  it('ligar recusa quando uma das oito está sem a trava, e diz qual', async () => {
    await desligada()
    // tirada, ou só citada num comentário
    const semATrava = ['false', '/* a trava era\n interno.falta_a_digital() */ false', 'false -- interno.falta_a_digital()\n']
    for (const [i, f] of COM_A_TRAVA.entries()) {
      await db.exec('begin')
      try {
        const texto = await valor<string>("select pg_get_functiondef(oid) from pg_proc where pronamespace = 'interno'::regnamespace and proname = $1", [f])
        await db.exec(texto.replaceAll('interno.falta_a_digital()', semATrava[i % 3]))
        await assert.rejects(db.exec("select interno.ligar_digital('Fulana')"), new RegExp(`sem a trava da digital: ${f}\\.`), f)
      } finally {
        await db.exec('rollback')
      }
    }
    await db.exec("select interno.ligar_digital('Fulana')")
  })

  it('num banco em que a Auth ainda não tem as chaves, a migração entra, nada muda e ligar recusa', async () => {
    const outro = await criarBanco({ antesDe: '20261228230000' })
    await outro.exec('drop table auth.webauthn_credentials; drop table auth.mfa_amr_claims')
    await aplicarMigracao(outro, '20261228230000')
    await assert.rejects(outro.exec("select interno.ligar_digital('Fulana')"), /ainda não tem as chaves de acesso/)
    // nenhum gatilho nas tabelas da Auth antes de ligar
    assert.deepEqual((await outro.query("select tgname from pg_trigger where tgname in ('recusar_chave_sem_cadastro', 'trocou_a_senha')")).rows, [])
    await outro.close()
  })

  it('as tabelas da digital não se leem nem se mudam direto', async () => {
    for (const t of ['public.config_digital', 'public.digitais', 'interno.digital_sessoes']) {
      await assert.rejects(pedir('presidencia', `select count(*) from ${t}`), erroComCodigo(SEM_PERMISSAO), t)
    }
  })

  it('dentro do prazo, a senha basta e a pessoa sabe quantos dias faltam', async () => {
    assert.deepEqual(await perfis('secretaria'), ['ministro', 'secretaria'])
    const m = await minha('secretaria')
    assert.deepEqual([m.ligada, m.obrigatoria, m.confirmada, m.venceu, m.dias, m.perfis, m.aparelhos], [true, true, false, false, 30, ['secretaria'], []])
    // o último dia ainda é do prazo
    await db.query('update public.config_digital set prazo_ate = current_date')
    assert.deepEqual(await perfis('secretaria'), ['ministro', 'secretaria'])
  })

  it('é obrigatória para quem tem perfil, tem cargo ou preside a igreja; para o ministro, não', async () => {
    const quem: [Quem, boolean][] = [['ministro', false], ['secretaria', true], ['tesouraria', true], ['presidencia', true], ['peloMandato', true], ['preside', true]]
    for (const [q, sim] of quem) assert.equal((await minha(q)).obrigatoria, sim, q)
  })

  it('o administrador técnico que saiu do COMEP como associado continua com o perfil: a digital também é pedida a ele', async () => {
    assert.deepEqual(await perfis('adminQueSaiu'), ['admin_tecnico'])
    assert.equal((await minha('adminQueSaiu')).obrigatoria, true)
    await vencer()
    assert.deepEqual(await perfis('adminQueSaiu'), [])
    await cadastrar('adminQueSaiu')
    assert.deepEqual(await perfis('adminQueSaiu'), ['admin_tecnico'])
    // tirado o perfil, já não é pedida
    await db.exec('begin')
    try {
      await db.query("update public.perfis_acesso set arquivado_em = now() where pessoa_id = $1 and perfil = 'admin_tecnico'", [pessoa.adminQueSaiu])
      assert.equal((await minha('adminQueSaiu')).obrigatoria, false)
    } finally {
      await db.exec('rollback')
    }
  })

  it('passou o prazo: sem a digital, só ministro, nas funções e nas políticas; o ministro comum não muda', async () => {
    const auditoria = () => pedir<number>('presidencia', 'select count(*)::int from public.auditoria')
    assert.ok((await auditoria()) > 0)
    await vencer()
    for (const q of ['secretaria', 'tesouraria', 'presidencia', 'peloMandato', 'preside', 'ministro'] as const) assert.deepEqual(await perfis(q), ['ministro'], q)
    assert.equal(await auditoria(), 0)
    assert.equal(await pedir('secretaria', "select interno.tenho_perfil('secretaria', 'presidencia')"), false)
    assert.equal(await pedir('secretaria', "select interno.tenho_perfil('secretaria', 'ministro')"), true)
    // o perfil não foi tirado, e a tela sabe qual volta
    const m = await minha('secretaria')
    assert.deepEqual([m.venceu, m.dias, m.perfis], [true, 0, ['secretaria']])
    await desligada()
    assert.deepEqual(await perfis('secretaria'), ['ministro', 'secretaria'])
  })

  it('quem preside a igreja perde a Minha igreja sem a digital, e tem de volta ao cadastrar', async () => {
    const preside = async () => [
      (await pedir<{ igreja_id: string } | null>('preside', 'select public.minha_igreja()'))?.igreja_id ?? null,
      await porDentro('preside', 'select interno.presido_a_igreja($1)', [igreja]),
      await pedir('preside', 'select count(*)::int from public.minhas_igrejas_dos_recibos()'),
      ...(await porDentro<number[]>('preside', `select array[(select count(*) from interno.igrejas_que_cuido()), (select count(*) from interno.igrejas_que_presido()),
        (select count(*) from interno.igrejas_dos_meus_recibos())]::int[]`)),
    ]
    assert.deepEqual(await preside(), [igreja, true, 1, 1, 1, 1])
    await vencer()
    assert.deepEqual(await preside(), [null, false, 0, 0, 0, 0])
    // a trava do próprio pagamento (#173) não some com a falta da digital
    assert.deepEqual(await pedir('preside', 'select public.igrejas_em_que_sou_parte()'), [igreja])
    await cadastrar('preside')
    assert.deepEqual(await preside(), [igreja, true, 1, 1, 1, 1])
  })

  it('cadastrou: o perfil volta na hora, só nesta sessão; a da senha, em outro aparelho, continua só ministro', async () => {
    await vencer()
    await cadastrar('secretaria', undefined, '  Celular · Chrome ')
    assert.deepEqual(await perfis('secretaria'), ['ministro', 'secretaria'])
    const m = await minha('secretaria')
    assert.deepEqual([m.confirmada, m.aparelhos?.map((a) => a.aparelho)], [true, ['Celular · Chrome']])
    const outra = await abrirSessao('secretaria')
    assert.deepEqual(await perfis('secretaria', outra), ['ministro'])
    assert.equal(await confirmar('secretaria', outra), false)
  })

  it('a entrada com a digital cadastrada confirma a sessão', async () => {
    const chave = await cadastrar('secretaria')
    await vencer()
    const sessao = await entrarComAChave('secretaria', chave)
    assert.deepEqual(await perfis('secretaria', sessao), ['ministro'])
    assert.equal(await confirmar('secretaria', sessao), true)
    assert.equal(await confirmar('secretaria', sessao), true)
    assert.deepEqual(await perfis('secretaria', sessao), ['ministro', 'secretaria'])
  })

  it('quem só tem a senha não cadastra outra digital por cima, nem entra com uma que o banco não conhece', async () => {
    const dono = await cadastrar('secretaria')
    await vencer()
    const intruso = await abrirSessao('secretaria')
    await assert.rejects(pedir('secretaria', 'select public.preparar_digital()', [], intruso), erroComCodigo(SEM_PERMISSAO))
    // a Auth cria a chave mesmo assim
    const chave = await chaveNaAuth('secretaria')
    await assert.rejects(pedir('secretaria', 'select public.cadastrar_digital($1, $2)', [chave, 'Celular'], intruso), erroComCodigo(SEM_PERMISSAO))
    const sessao = await entrarSemOGatilho('secretaria', chave)
    assert.equal(await confirmar('secretaria', sessao), false)
    // e apagar a chave depois de entrar com ela não ajuda, mesmo com o dono entrando na mesma hora
    await db.query('delete from auth.webauthn_credentials where id = $1', [chave])
    await entrarComAChave('secretaria', dono)
    assert.equal(await confirmar('secretaria', sessao), false)
    assert.deepEqual(await perfis('secretaria', sessao), ['ministro'])
    const aparelho = (await minha('secretaria')).aparelhos?.[0].id
    await assert.rejects(pedir('secretaria', 'select public.tirar_digital($1)', [aparelho], intruso), erroComCodigo(SEM_PERMISSAO))
  })

  it('a chave que só existe na Auth não abre sessão; a cadastrada e a senha, sim', async () => {
    const boa = await cadastrar('secretaria')
    const solta = await chaveNaAuth('secretaria')
    await assert.rejects(entrarComAChave('secretaria', solta), /não está cadastrada no COMEP/)
    await assert.rejects(entrarComAChave('ministro', await chaveNaAuth('ministro')), /não está cadastrada no COMEP/)
    await abrirSessao('secretaria')
    assert.equal(await confirmar('secretaria', await entrarComAChave('secretaria', boa)), true)
    // a recusa é de propósito: não conta como erro
    assert.equal(await valor('select falha from public.config_digital'), null)
  })

  it('a Auth mudou por baixo: ninguém fica sem entrar com a senha nem sem trocá-la, o erro fica anotado e os cargos continuam protegidos', async () => {
    const codigo = await pedir<string>('presidencia', "select public.gerar_codigo_acesso($1, 'nova_senha')", [pessoa.tesouraria])
    const chave = await cadastrar('secretaria')
    await vencer()
    const pelaDigital = await entrarComAChave('secretaria', chave)
    const tipo = (coluna: string) => `alter table auth.webauthn_credentials alter column ${coluna} drop default, alter column ${coluna} type text using ${coluna}::text`
    const apagarComErro = (codigoDoErro: string) =>
      `create or replace function interno.apagar_chaves_sem_cadastro(p_usuario uuid default null, p_folga interval default '0') returns void language plpgsql as $f$ begin raise exception 'erro com dado: ${u.tesouraria}' using errcode = '${codigoDoErro}'; end $f$`
    const mudancas: [oQue: string, sql: string, naEntrada: boolean][] = [
      ['user_id de outro tipo', `alter table auth.webauthn_credentials drop constraint webauthn_credentials_user_id_fkey; ${tipo('user_id')}`, true],
      ['id de outro tipo', tipo('id'), true],
      ['created_at de outro tipo', tipo('created_at'), false],
      ['last_used_at com outro nome', 'alter table auth.webauthn_credentials rename last_used_at to usada', false],
      ['a tabela sumiu', 'drop table auth.webauthn_credentials', true],
      ['a função sumiu', 'drop function interno.apagar_chaves_sem_cadastro(uuid, interval)', false],
      ['um erro qualquer', apagarComErro('22012'), false],
      ['o tempo do comando acabou', apagarComErro('57014'), false],
    ]
    for (const [oQue, sql, naEntrada] of mudancas) {
      await db.exec('begin')
      try {
        await db.exec(sql)
        const sessao = await abrirSessao('secretaria')
        const falhaNaEntrada = await valor<string | null>('select falha from public.config_digital')
        assert.equal(/^na entrada \(\w{5}\)$/.test(falhaNaEntrada ?? ''), naEntrada, `${oQue}: ${falhaNaEntrada}`)
        await db.query("update auth.users set encrypted_password = gen_random_uuid()::text where id = $1", [u.ministro])
        await como(db, null, () => db.query("select public.redefinir_senha_com_codigo('tesouraria@teste.local', $1, 'SenhaFicticia123')", [codigo]))
        const falha = await valor<string | null>('select falha from public.config_digital')
        if (oQue !== 'last_used_at com outro nome') assert.match(falha ?? '', /^(na entrada|na troca da senha) \(\w{5}\)$/, oQue)
        // a conta carrega, e sem a digital confirmada continua só como ministro
        assert.equal((await minha('secretaria', sessao)).aparelhos?.length, 1, oQue)
        assert.deepEqual(await perfis('secretaria', sessao), ['ministro'], oQue)
        if (naEntrada || oQue.startsWith('last_used_at')) assert.equal(await confirmar('secretaria', pelaDigital), false, oQue)
        assert.deepEqual(await perfis('secretaria', pelaDigital), ['ministro'], oQue)
        // e a saída de emergência funciona
        await db.exec('select interno.desligar_digital()')
        assert.deepEqual(await gatilhos(), [], oQue)
        assert.deepEqual(await perfis('secretaria', sessao), ['ministro', 'secretaria'], oQue)
      } finally {
        await db.exec('rollback')
      }
    }
  })

  it('o registro do erro também falhou: ainda assim se entra com a senha e se troca a senha', async () => {
    const chave = await cadastrar('secretaria')
    const pelaDigital = await entrarComAChave('secretaria', chave)
    await db.exec('begin')
    try {
      await db.exec(`drop function interno.anotar_falha_da_digital(text, text);
        alter table auth.webauthn_credentials alter column id drop default, alter column id type text using id::text`)
      await abrirSessao('secretaria')
      await db.query("update auth.users set encrypted_password = gen_random_uuid()::text where id = $1", [u.secretaria])
      assert.equal(await confirmar('secretaria', pelaDigital), false)
    } finally {
      await db.exec('rollback')
    }
  })

  it('o gatilho da senha não prende a coluna da Auth, e nada faz quando a conta muda sem a senha mudar', async () => {
    const solta = await chaveNaAuth('ministro')
    await db.query('update auth.users set last_sign_in_at = now() where id = $1', [u.ministro])
    assert.deepEqual(await chavesNaAuth('ministro'), [solta])
    await db.exec('begin')
    try {
      await db.exec('alter table auth.users alter column encrypted_password type varchar(300)')
      await db.query("update auth.users set encrypted_password = gen_random_uuid()::text where id = $1", [u.ministro])
      assert.equal(await valor('select falha from public.config_digital'), null)
      assert.deepEqual(await chavesNaAuth('ministro'), [])
    } finally {
      await db.exec('rollback')
    }
  })

  it('a falha anotada na confirmação não sai na auditoria como feita pela pessoa', async () => {
    const chave = await cadastrar('secretaria')
    const sessao = await entrarComAChave('secretaria', chave)
    await db.exec('begin')
    try {
      await db.exec('alter table auth.webauthn_credentials rename last_used_at to usada')
      assert.equal(await confirmar('secretaria', sessao), false)
      const r = await db.query("select usuario_id, dados_depois ->> 'falha' as falha from public.auditoria where tabela = 'config_digital' order by id desc limit 1")
      assert.deepEqual(r.rows, [{ usuario_id: null, falha: 'na confirmação (42703)' }])
    } finally {
      await db.exec('rollback')
    }
  })

  it('ligar fecha só as sessões abertas por chave sem cadastro: as da senha e as da digital cadastrada ficam', async () => {
    const chave = await cadastrar('secretaria')
    const confirmada = await entrarComAChave('secretaria', chave)
    assert.equal(await confirmar('secretaria', confirmada), true)
    // a chave usada de novo: a primeira só fica por estar confirmada
    const confirmadaDeNovo = await entrarComAChave('secretaria', chave)
    assert.equal(await confirmar('secretaria', confirmadaDeNovo), true)
    const deDepois = await cadastrar('presidencia')
    await desligada()
    // o painel já ligado e o banco ainda não: qualquer chave abre sessão
    const solta = await chaveNaAuth('tesouraria')
    const soltaDaSecretaria = await chaveNaAuth('secretaria')
    const apagada = await chaveNaAuth('ministro')
    const saem = {
      'a chave solta, usada de novo depois': await entrarComAChave('tesouraria', solta),
      'a chave solta': await entrarComAChave('tesouraria', solta),
      'a chave solta de quem tem outra cadastrada': await entrarComAChave('secretaria', soltaDaSecretaria),
      'a chave solta já apagada': await entrarComAChave('ministro', apagada),
      // a chave guarda só o último uso: da entrada anterior já não se sabe de qual chave foi, e ela fecha por segurança
      'a digital cadastrada, usada de novo depois': await entrarComAChave('presidencia', deDepois),
    }
    await db.query('delete from auth.webauthn_credentials where id = $1', [apagada])
    const outroJeito = await abrirSessao('ministro')
    await db.query("update auth.mfa_amr_claims set authentication_method = 'otp' where session_id = $1", [outroJeito])
    const ficam = {
      'a senha, de quem tem a chave solta': await abrirSessao('tesouraria'),
      'a senha, de quem tem a digital': await abrirSessao('secretaria'),
      'a digital confirmada, com a chave usada de novo depois': confirmada,
      'a digital confirmada': confirmadaDeNovo,
      'a digital cadastrada, usada com ela desligada': await entrarComAChave('presidencia', deDepois),
      'outro jeito de entrar': outroJeito,
      'sem a marca de como entrou': u.outraSecretaria,
    }
    const total = await valor<number>('select count(*)::int from auth.sessions')
    await db.exec("select interno.ligar_digital('Fulana')")
    const abertas = new Set((await db.query<{ id: string }>('select id from auth.sessions')).rows.map((l) => l.id))
    for (const [qual, id] of Object.entries(saem)) assert.equal(abertas.has(id), false, `sai: ${qual}`)
    for (const [qual, id] of Object.entries(ficam)) assert.equal(abertas.has(id), true, `fica: ${qual}`)
    assert.equal(abertas.size, total - Object.keys(saem).length, 'nenhuma outra saiu')
    // e a da digital cadastrada ainda se confirma
    assert.equal(await confirmar('presidencia', ficam['a digital cadastrada, usada com ela desligada']), true)
  })

  it('o erro dos gatilhos aparece na auditoria, uma vez por dia, e some ao ligar de novo', async () => {
    const anotados = () => valor<number>("select count(*)::int from public.auditoria where tabela = 'config_digital' and dados_depois ->> 'falha' is not null")
    const antes = await anotados()
    await db.exec('alter table auth.webauthn_credentials rename user_id to dono')
    try {
      for (let i = 0; i < 3; i++) await abrirSessao('ministro')
      assert.equal(await anotados(), antes + 1)
      await db.exec("update public.config_digital set falhou_em = now() - interval '25 hours'")
      const depois = await anotados()
      await abrirSessao('ministro')
      assert.equal(await anotados(), depois + 1)
    } finally {
      await db.exec('alter table auth.webauthn_credentials rename dono to user_id')
    }
    await db.exec("select interno.desligar_digital('Fulana'); select interno.ligar_digital('Fulana');")
    assert.deepEqual((await db.query('select falhou_em, falha from public.config_digital')).rows, [{ falhou_em: null, falha: null }])
  })

  it('desligar tira os gatilhos e a rotina que ligar criou; ligar de novo os cria de novo', async () => {
    await db.exec(`create schema cron; create table cron.job (jobname text primary key);
      create function cron.schedule(n text, a text, c text) returns bigint language sql as 'insert into cron.job values (n) on conflict do nothing returning 1::bigint';
      create function cron.unschedule(n text) returns boolean language sql as 'delete from cron.job where jobname = n returning true'`)
    try {
      const rotinas = async () => (await db.query<{ jobname: string }>('select jobname from cron.job')).rows.map((l) => l.jobname)
      for (let i = 0; i < 2; i++) {
        assert.equal(await valor("select interno.desligar_digital('Fulana')"), 'Desligada.')
        assert.deepEqual([await gatilhos(), await rotinas()], [[], []])
        assert.equal(await valor('select interno.desligar_digital()'), 'Desligada.', 'de novo, sem erro')
        await db.exec("select interno.ligar_digital('Fulana')")
        assert.deepEqual([await gatilhos(), await rotinas()], [['recusar_chave_sem_cadastro', 'trocou_a_senha'], ['limpar-digital']])
      }
      await assert.rejects(entrarComAChave('secretaria', await chaveNaAuth('secretaria')), /não está cadastrada no COMEP/)
      // a rotina que não sai não impede de desligar
      await db.exec("create or replace function cron.unschedule(n text) returns boolean language plpgsql as 'begin raise exception ''sem permissão''; end'")
      assert.match(await valor<string>('select interno.desligar_digital()'), /^Desligada, mas não saiu tudo/)
      assert.equal(await valor('select interno.digital_ligada()'), false)
    } finally {
      await db.exec('drop schema cron cascade')
    }
  })

  it('a primeira digital só se cadastra na sessão aberta com a senha', async () => {
    const solta = await chaveNaAuth('secretaria')
    const sessao = await entrarSemOGatilho('secretaria', solta)
    await assert.rejects(pedir('secretaria', 'select public.preparar_digital()', [], sessao), /entre com o e-mail e a senha/)
    await assert.rejects(pedir('secretaria', 'select public.cadastrar_digital($1, $2)', [solta, 'Celular'], sessao), /entre com o e-mail e a senha/)
    // o segundo aparelho, pela sessão da digital confirmada, continua valendo
    const boa = await cadastrar('secretaria')
    const confirmada = await entrarComAChave('secretaria', boa)
    assert.equal(await confirmar('secretaria', confirmada), true)
    await cadastrar('secretaria', confirmada, 'Computador')
    assert.equal((await minha('secretaria', confirmada)).aparelhos?.length, 2)
  })

  it('trocou a senha, pelo código ou por dentro: a chave que só existe na Auth sai, e a cadastrada fica', async () => {
    const boa = await cadastrar('ministro')
    const deOutra = await chaveNaAuth('tesouraria')
    await chaveNaAuth('ministro')
    const codigo = await pedir<string>('secretaria', "select public.gerar_codigo_acesso($1, 'nova_senha')", [pessoa.ministro])
    await como(db, null, () => db.query("select public.redefinir_senha_com_codigo('ministro@teste.local', $1, 'SenhaFicticia123')", [codigo]))
    assert.deepEqual(await chavesNaAuth('ministro'), [boa])
    await chaveNaAuth('ministro')
    await db.query("update auth.users set encrypted_password = gen_random_uuid()::text where id = $1", [u.ministro])
    assert.deepEqual(await chavesNaAuth('ministro'), [boa])
    assert.deepEqual(await chavesNaAuth('tesouraria'), [deOutra], 'as de outra pessoa não mudam')
  })

  it('ligar tira as chaves criadas antes; a rotina tira as que sobraram e as sessões que já acabaram', async () => {
    const boa = await cadastrar('secretaria')
    const viva = await entrarComAChave('secretaria', boa)
    await confirmar('secretaria', viva)
    await desligada()
    await chaveNaAuth('ministro')
    await db.exec("select interno.ligar_digital('Fulana')")
    assert.deepEqual([await chavesNaAuth('ministro'), await chavesNaAuth('secretaria')], [[], [boa]])
    // quem está no meio do cadastro não perde a chave de agora
    const agora = await chaveNaAuth('ministro')
    await chaveNaAuth('ministro', '11 minutes')
    await db.query('delete from auth.sessions where id = $1', [u.secretaria])
    await db.exec('select interno.limpar_digital()')
    assert.deepEqual([await chavesNaAuth('ministro'), await chavesNaAuth('secretaria')], [[agora], [boa]])
    assert.deepEqual((await db.query('select sessao_id from interno.digital_sessoes')).rows, [{ sessao_id: viva }])
    await assert.rejects(pedir('presidencia', 'select interno.limpar_digital()'), erroComCodigo(SEM_PERMISSAO))
  })

  it('a chave regravada de uma vez só, como numa restauração do banco, não confirma a sessão de outra', async () => {
    const boa = await cadastrar('secretaria')
    const intruso = await entrarSemOGatilho('secretaria', await chaveNaAuth('secretaria'))
    await db.query("update auth.webauthn_credentials set last_used_at = now() - interval '1 day' where id = $1", [boa])
    await db.exec('begin; update auth.webauthn_credentials set friendly_name = friendly_name; update auth.mfa_amr_claims set updated_at = updated_at; commit;')
    assert.equal(await confirmar('secretaria', intruso), false)
  })

  it('não se cadastra a chave de outra pessoa, a velha, a repetida, nem com a sessão já encerrada', async () => {
    const deOutra = await chaveNaAuth('tesouraria')
    const velha = await chaveNaAuth('secretaria', '11 minutes')
    for (const c of [deOutra, velha, randomUUID()]) await assert.rejects(pedir('secretaria', 'select public.cadastrar_digital($1, $2)', [c, 'Celular']), /Toque em Cadastrar de novo/)
    const chave = await cadastrar('secretaria')
    await assert.rejects(pedir('secretaria', 'select public.cadastrar_digital($1, $2)', [chave, 'Celular']), /Toque em Cadastrar de novo/)
    await assert.rejects(pedir('tesouraria', 'select public.preparar_digital()', [], randomUUID()), erroComCodigo(SEM_PERMISSAO))
    await assert.rejects(como(db, null, () => valor('select public.minha_digital()')), erroComCodigo(SEM_PERMISSAO))
  })

  it('o cadastro que parou no meio não prende a pessoa: a chave que sobrou sai antes da próxima tentativa', async () => {
    const sobra = await chaveNaAuth('secretaria')
    const boa = await cadastrar('secretaria')
    const naAuth = await db.query<{ id: string }>('select id from auth.webauthn_credentials where user_id = $1', [u.secretaria])
    assert.deepEqual(naAuth.rows.map((r) => r.id), [boa])
    assert.notEqual(sobra, boa)
  })

  it('o segundo aparelho, da sessão confirmada; tirar um deles não derruba o outro', async () => {
    const celular = await cadastrar('secretaria')
    await cadastrar('secretaria', undefined, 'Computador')
    await vencer()
    const pelo1 = await entrarComAChave('secretaria', celular)
    assert.equal(await confirmar('secretaria', pelo1), true)
    const [um, dois] = (await minha('secretaria')).aparelhos!
    await pedir('secretaria', 'select public.tirar_digital($1)', [dois.id], pelo1)
    assert.deepEqual((await minha('secretaria', pelo1)).aparelhos?.map((a) => a.id), [um.id])
    assert.deepEqual(await perfis('secretaria', pelo1), ['ministro', 'secretaria'])
    await assert.rejects(pedir('secretaria', 'select public.tirar_digital($1)', [dois.id], pelo1), /já não está valendo/)
    // a de outra pessoa, também não
    await cadastrar('tesouraria')
    await assert.rejects(pedir('tesouraria', 'select public.tirar_digital($1)', [um.id]), /já não está valendo/)
  })

  it('perdeu o celular: a secretaria e a presidência liberam, e a pessoa cadastra de novo', async () => {
    for (const [quem, de, perfil] of [['secretaria', 'preside', 'presidente_igreja'], ['presidencia', 'outraSecretaria', 'secretaria'], ['presidencia', 'tesouraria', 'tesouraria']] as const) {
      const chave = await cadastrar(de)
      const aberta = await entrarComAChave(de, chave)
      await liberar(quem, de)
      assert.equal(await valor('select count(*)::int from auth.sessions where user_id = $1', [u[de]]), 0)
      assert.equal(await valor('select count(*)::int from auth.webauthn_credentials where user_id = $1', [u[de]]), 0)
      await vencer()
      assert.deepEqual(await perfis(de, aberta), ['ministro'])
      const nova = await abrirSessao(de)
      await cadastrar(de, nova, 'Celular novo')
      assert.deepEqual(await perfis(de, nova), ['ministro', perfil])
      await db.exec('update public.config_digital set prazo_ate = current_date + 30')
    }
    // o motivo fica na auditoria
    const motivo = await valor<string>("select dados_depois ->> 'motivo_arquivo' from public.auditoria where tabela = 'digitais' and dados_depois ->> 'motivo_arquivo' like 'Perdeu%' limit 1")
    assert.match(motivo, /^Perdeu o celular/)
  })

  it('a digital da presidência, só outra pessoa da presidência libera; a própria e a sem motivo, ninguém', async () => {
    for (const q of ['presidencia', 'peloMandato', 'secretaria', 'tesouraria'] as const) await cadastrar(q)
    for (const [quem, de] of [['secretaria', 'presidencia'], ['secretaria', 'peloMandato'], ['presidencia', 'presidencia'], ['secretaria', 'secretaria'], ['tesouraria', 'secretaria'], ['ministro', 'tesouraria'], ['preside', 'tesouraria']] as const) {
      await assert.rejects(liberar(quem, de), erroComCodigo(SEM_PERMISSAO), `${quem} libera ${de}`)
    }
    // quem não pode recebe a mesma resposta, a pessoa existindo ou não
    await assert.rejects(pedir('ministro', 'select public.liberar_digital($1, $2)', [randomUUID(), 'Motivo']), erroComCodigo(SEM_PERMISSAO))
    await assert.rejects(liberar('presidencia', 'tesouraria', ' a '), /Escreva o motivo/)
    await assert.rejects(liberar('presidencia', 'outraSecretaria'), /não tem digital cadastrada/)
    await liberar('outraPresidencia', 'presidencia')
    await liberar('outraPresidencia', 'peloMandato')
    await liberar('outraPresidencia', 'secretaria')
  })

  it('a digital de quem tem perfil ou cargo da diretoria ou do Conselho Fiscal, só a presidência libera', async () => {
    for (const de of SO_A_PRESIDENCIA) {
      await cadastrar(de)
      await assert.rejects(liberar('secretaria', de), erroComCodigo(SEM_PERMISSAO), `secretaria libera ${de}`)
      assert.equal((await minha(de)).aparelhos?.length, 1, `${de}: nada mudou`)
      await liberar('presidencia', de)
    }
    // a secretaria libera quem preside a igreja e o ministro
    for (const de of ['preside', 'ministro'] as const) {
      await cadastrar(de)
      await liberar('secretaria', de)
    }
  })

  /** A mesma resposta nas duas portas, o código de nova senha e a digital: a secretaria, não; a presidência, sim. */
  const soAPresidencia = async (de: Quem) => {
    await cadastrar(de)
    await assert.rejects(pedir('secretaria', "select public.gerar_codigo_acesso($1, 'nova_senha')", [pessoa[de]]), erroComCodigo(SEM_PERMISSAO), 'o código')
    await assert.rejects(liberar('secretaria', de), erroComCodigo(SEM_PERMISSAO), 'a digital')
    assert.equal((await minha(de)).aparelhos?.length, 1, 'nada mudou')
    await liberar('peloMandato', de)
    assert.equal((await minha(de)).aparelhos?.length, 0)
  }

  it('o administrador técnico que saiu do COMEP como associado: só a presidência libera', () => soAPresidencia('adminQueSaiu'))

  it('o eleito que ainda não tomou posse: só a presidência libera', () => soAPresidencia('tesoureiroEleito'))

  it('a Presidência dada à mão que venceu e pode voltar a valer: só a presidência libera', async () => {
    await db.exec("update public.perfis_acesso set valido_ate = current_date - 1 where perfil = 'presidencia'")
    try {
      const guardada = await valor<string>('select pessoa_id from public.perfis_acesso where id = interno.presidencia_guardada(current_date)')
      const quem = QUEM.find((q) => pessoa[q] === guardada)
      assert.ok(quem === 'presidencia' || quem === 'outraPresidencia')
      assert.deepEqual(await perfis(quem), ['ministro'], 'hoje não vale: há alguém no cargo')
      await soAPresidencia(quem)
    } finally {
      await db.exec("update public.perfis_acesso set valido_ate = null where perfil = 'presidencia'")
    }
  })

  it('cada digital cadastrada avisa a pessoa no sino, com o caminho para a Segurança; a tentativa recusada, não', async () => {
    const avisos = async (quem: Quem) =>
      (await db.query<object>("select titulo, texto, link from public.notificacoes where pessoa_id = $1 and chave like 'digital-nova:%' and arquivado_em is null", [pessoa[quem]])).rows
    const AVISO = { titulo: 'Uma digital nova foi cadastrada na sua conta', texto: 'Se não foi você, avise a secretaria.', link: '/meu-perfil/seguranca' }
    await db.exec("update public.notificacoes set arquivado_em = now() where chave like 'digital-nova:%'")
    await cadastrar('ministro')
    assert.deepEqual(await avisos('ministro'), [AVISO])
    await cadastrar('ministro', undefined, 'Computador')
    assert.deepEqual(await avisos('ministro'), [AVISO, AVISO])
    await assert.rejects(pedir('ministro', 'select public.cadastrar_digital($1, $2)', [randomUUID(), 'Celular']), /Toque em Cadastrar de novo/)
    assert.equal((await avisos('ministro')).length, 2)
    assert.deepEqual(await avisos('secretaria'), [], 'só a própria pessoa é avisada')
  })

  it('quem recebe um perfil depois do prazo cadastra já na primeira entrada: até lá, só ministro', async () => {
    await vencer()
    await db.exec('begin')
    try {
      await darPerfil(db, u.ministro, 'secretaria')
      const m = await minha('ministro')
      assert.deepEqual([m.obrigatoria, m.venceu, m.confirmada, m.perfis], [true, true, false, ['secretaria']])
      assert.deepEqual(await perfis('ministro'), ['ministro'])
      await cadastrar('ministro')
      assert.deepEqual(await perfis('ministro'), ['ministro', 'secretaria'])
    } finally {
      await db.exec('rollback')
    }
  })

  it('sem a digital depois do prazo, a presidência e a secretaria também não liberam ninguém', async () => {
    await cadastrar('tesouraria')
    await vencer()
    for (const q of ['secretaria', 'presidencia'] as const) await assert.rejects(liberar(q, 'tesouraria'), erroComCodigo(SEM_PERMISSAO), q)
  })

  it('desligada, ninguém libera: as digitais e as sessões ficam como estão', async () => {
    await cadastrar('tesouraria')
    await desligada()
    await assert.rejects(liberar('presidencia', 'tesouraria'), /ainda não está ligada/)
    await assert.rejects(liberar('ministro', 'tesouraria'), erroComCodigo(SEM_PERMISSAO))
    assert.equal(await valor('select count(*)::int from auth.sessions where user_id = $1', [u.tesouraria]), 1)
    assert.equal(await valor('select count(*)::int from public.digitais where pessoa_id = $1 and arquivado_em is null', [pessoa.tesouraria]), 1)
  })

  it('sem outra pessoa da presidência, a IEADESPA libera pelo banco', async () => {
    await cadastrar('presidencia')
    assert.equal(await valor('select interno.soltar_digitais($1, $2)', [pessoa.presidencia, 'Pela IEADESPA']), 1)
    const nova = await abrirSessao('presidencia')
    await cadastrar('presidencia', nova)
    assert.equal((await minha('presidencia', nova)).confirmada, true)
  })

  it('quem já cadastrou: só a secretaria e a presidência veem, com quem cada uma pode liberar', async () => {
    await cadastrar('presidencia')
    await cadastrar('tesouraria')
    await cadastrar('outraSecretaria')
    const ver = async (quem: Quem) =>
      (await como(db, u[quem], () => db.query<{ pessoa_id: string; cadastrada: boolean; obrigatoria: boolean; posso_liberar: boolean }>('select * from public.situacao_das_digitais($1)', [[pessoa.presidencia, pessoa.tesouraria, pessoa.outraSecretaria, pessoa.ministro]])))
        .rows.map((r) => [(Object.keys(pessoa) as Quem[]).find((q) => pessoa[q] === r.pessoa_id), r.cadastrada, r.obrigatoria, r.posso_liberar])
        .sort((a, b) => String(a[0]).localeCompare(String(b[0])))
    assert.deepEqual(await ver('secretaria'), [['ministro', false, false, false], ['outraSecretaria', true, true, false], ['presidencia', true, true, false], ['tesouraria', true, true, false]])
    assert.deepEqual(await ver('outraPresidencia'), [['ministro', false, false, false], ['outraSecretaria', true, true, true], ['presidencia', true, true, true], ['tesouraria', true, true, true]])
    for (const q of ['tesouraria', 'ministro', 'preside'] as const) await assert.rejects(ver(q), erroComCodigo(SEM_PERMISSAO), q)
  })
})
