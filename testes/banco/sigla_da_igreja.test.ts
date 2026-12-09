// A sigla da igreja (as respostas do presidente de 08/12/2026, PR #140). Rodar: npm test
//   * A sigla é única pela mesma regra da busca (sem acento, maiúscula, ponto nem espaço: IBFAV = I.B.F.A.V. = IBF AV),
//     entre as igrejas não arquivadas, com a mensagem de sempre ("Já existe uma igreja com essa sigla."), seja quem for
//     que grave (a secretaria na ficha, quem preside a igreja no portal, o pedido de cadastro). O índice único é a
//     última guarda. A migração não entra se já houver siglas repetidas por essa regra.
//   * A sigla oficial ganha do nome conhecido (S1 da reconferência 2): a igreja que recebe ou muda a sigla tira esse
//     nome de "Também conhecida como" das outras igrejas não arquivadas, na mesma transação, com a auditoria e um aviso
//     ao presidente de cada uma (sem dizer qual igreja tomou a sigla). O nome conhecido da própria igreja fica.

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { aplicarMigracao, como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

const REPETIDO = '23505'
const MESMA_SIGLA = 'Já existe uma igreja com essa sigla.'

// CNPJs fictícios com os dígitos certos (a regra da Receita, sem ligação com ninguém)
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

const mesmaSigla = (erro: { code?: string; message?: string }) => erro.code === 'P0001' && erro.message === MESMA_SIGLA

describe('A sigla da igreja: única pela regra da busca, e ela ganha do nome conhecido (08/12/2026)', () => {
  let db: PGlite
  let secretaria: string
  let comum: string
  let ministro: string
  let pastorA: string
  let pastorC: string
  let pessoaPastorA: string
  let pessoaPastorC: string
  let denominacao: string
  let igrejaA: string
  let igrejaB: string
  let igrejaC: string
  let igrejaArquivada: string

  const chamar = (quem: string | null, sql: string, params: unknown[] = []) => como(db, quem, () => db.query(sql, params))
  const um = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]
  const pessoaDe = async (usuario: string) => (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [usuario])).id
  const siglaDe = async (igreja: string) => (await um<{ s: string | null }>('select sigla as s from public.igrejas where id = $1', [igreja])).s
  const nomesDe = async (igreja: string) => (await um<{ n: string[] }>('select nomes_conhecidos as n from public.igrejas where id = $1', [igreja])).n
  const salvarNomes = (igreja: string, nomes: string[]) =>
    chamar(secretaria, 'select public.salvar_nomes_conhecidos($1, $2::text[])', [igreja, nomes])
  const mudarSigla = (quem: string, igreja: string, sigla: string) =>
    chamar(quem, 'update public.igrejas set sigla = $1 where id = $2', [sigla, igreja])
  const pedirCadastro = (nome: string, sigla: string, cnpjBase: string) =>
    chamar(ministro, 'select public.pedir_cadastro_igreja($1::jsonb) as id', [
      JSON.stringify({ nome, sigla, denominacao_id: denominacao, cnpj: cnpjFicticio(cnpjBase), natureza_juridica: 'organizacao_religiosa' }),
    ])
  const avisosDe = async (pessoa: string) =>
    (
      await db.query<{ tipo: string; titulo: string; texto: string; link: string }>(
        "select tipo, titulo, texto, link from public.notificacoes where pessoa_id = $1 and titulo = 'Nome conhecido retirado' order by criado_em, texto",
        [pessoa],
      )
    ).rows

  async function igreja(nome: string, sigla: string | null) {
    return (
      await um<{ id: string }>(
        "insert into public.igrejas (nome, sigla, cadastro, natureza_juridica) values ($1, $2, 'completo', 'organizacao_religiosa') returning id",
        [nome, sigla],
      )
    ).id
  }
  async function ministroDa(email: string, nome: string, igrejaId: string, presidente: boolean) {
    const usuario = await criarUsuario(db, email, nome)
    const pessoa = await pessoaDe(usuario)
    await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [pessoa])
    await db.query('insert into public.vinculos_igreja (pessoa_id, igreja_id, pastor_presidente) values ($1, $2, $3)', [pessoa, igrejaId, presidente])
    return usuario
  }

  before(async () => {
    db = await criarBanco()
    secretaria = await criarUsuario(db, 'secretaria@sigla.local', 'Secretaria Fictícia da Sigla')
    await darPerfil(db, secretaria, 'secretaria')
    comum = await criarUsuario(db, 'comum@sigla.local', 'Conta Fictícia da Sigla')
    denominacao = (await um<{ id: string }>("insert into public.denominacoes (nome) values ('Denominação Fictícia da Sigla') returning id")).id
    igrejaA = await igreja('Igreja Fictícia Alfa', 'IFALFA')
    igrejaB = await igreja('Igreja Batista Fictícia Fonte', 'IBFAV')
    igrejaC = await igreja('Comunidade Fictícia Celeste', 'CFC')
    igrejaArquivada = await igreja('Igreja Fictícia Arquivada', 'ARQV')
    await db.query('update public.igrejas set arquivado_em = now() where id = $1', [igrejaArquivada])
    pastorA = await ministroDa('pastor.a@sigla.local', 'Presidente Fictício da Alfa', igrejaA, true)
    pastorC = await ministroDa('pastor.c@sigla.local', 'Presidente Fictício da Celeste', igrejaC, true)
    ministro = await ministroDa('ministro@sigla.local', 'Ministro Fictício da Sigla', igrejaB, false)
    pessoaPastorA = await pessoaDe(pastorA)
    pessoaPastorC = await pessoaDe(pastorC)
  })

  describe('a sigla é única pela regra da busca', () => {
    it('barra a sigla igual pela regra da busca, com a mensagem de sempre: a secretaria, quem preside e o pedido de cadastro', async () => {
      for (const sigla of ['I.B.F.A.V.', 'ibf av', 'IBFÁV', ' i-b-f-a-v ']) {
        await assert.rejects(mudarSigla(secretaria, igrejaC, sigla), mesmaSigla, `secretaria: ${sigla}`)
      }
      await assert.rejects(mudarSigla(pastorC, igrejaC, 'IBF-AV'), mesmaSigla, 'quem preside')
      await assert.rejects(pedirCadastro('Igreja Fictícia Nova da Sigla', 'I B F A V', '234567890001'), mesmaSigla, 'o pedido de cadastro')
      assert.equal(await siglaDe(igrejaC), 'CFC')
    })

    it('a própria igreja muda só a forma da sigla; a sigla da igreja arquivada fica livre', async () => {
      await mudarSigla(secretaria, igrejaB, 'I.B.F.A.V.')
      assert.equal(await siglaDe(igrejaB), 'I.B.F.A.V.')
      await mudarSigla(secretaria, igrejaB, 'IBFAV')
      await mudarSigla(pastorC, igrejaC, 'A.R.Q.V.')
      assert.equal(await siglaDe(igrejaC), 'A.R.Q.V.')
      await mudarSigla(pastorC, igrejaC, 'CFC')
    })

    it('a função do índice roda com quem grava a igreja: o login e o servidor (service_role) podem chamá-la', async () => {
      for (const papel of ['authenticated', 'service_role']) {
        await db.exec(`set role ${papel}`)
        try {
          const chave = await db.query<{ c: string }>("select interno.chave_da_sigla(' I.B.F.Á.V. ') as c")
          assert.equal(chave.rows[0].c, 'ibfav', papel)
        } finally {
          await db.exec('reset role')
        }
      }
    })

    it('o índice único é a última guarda (duas gravações ao mesmo tempo passariam pela conferência)', async () => {
      await db.exec('alter table public.igrejas disable trigger sigla_unica_pela_busca')
      try {
        await assert.rejects(igreja('Igreja Fictícia da Corrida', 'I.B.F.A.V.'), erroComCodigo(REPETIDO))
      } finally {
        await db.exec('alter table public.igrejas enable trigger sigla_unica_pela_busca')
      }
    })
  })

  describe('a sigla oficial ganha do nome conhecido', () => {
    it('a sigla que chega tira o nome conhecido igual de outra igreja, com a auditoria e o aviso ao presidente dela', async () => {
      await salvarNomes(igrejaA, ['ZZTOP', 'Ministério Fictício Zeta', 'ZZ TOP'])
      await mudarSigla(secretaria, igrejaC, 'Z.Z.TOP')
      assert.deepEqual(await nomesDe(igrejaA), ['Ministério Fictício Zeta'])
      const auditoria = await um<{ n: number }>(
        `select count(*)::int as n from public.auditoria
          where tabela = 'igrejas' and registro_id = $1 and operacao = 'UPDATE'
            and dados_antes -> 'nomes_conhecidos' ? 'ZZTOP' and dados_depois -> 'nomes_conhecidos' = '["Ministério Fictício Zeta"]'::jsonb`,
        [igrejaA],
      )
      assert.equal(auditoria.n, 1, 'o antes e o depois ficam na auditoria')
      assert.deepEqual(await avisosDe(pessoaPastorA), [
        {
          tipo: 'documentos',
          titulo: 'Nome conhecido retirado',
          texto: 'Igreja Fictícia Alfa: os nomes "ZZTOP" e "ZZ TOP" saíram de "Também conhecida como", porque agora são a sigla de outra igreja.',
          link: '/minha-igreja',
        },
      ])
      assert.deepEqual(await avisosDe(pessoaPastorC), [], 'quem tomou a sigla não recebe aviso')
      // a busca pela sigla acha só a dona dela
      const achadas = (await como(db, comum, () => db.query<{ id: string }>("select id from public.buscar_igrejas('zztop')"))).rows
      assert.deepEqual(achadas.map((a) => a.id), [igrejaC])
    })

    it('quem preside muda a sigla da própria igreja: o nome sai da outra do mesmo jeito; o da própria fica', async () => {
      await salvarNomes(igrejaA, ['Ministério Fictício Zeta', 'QWER'])
      await salvarNomes(igrejaC, ['QWER'])
      await mudarSigla(pastorC, igrejaC, 'QWER')
      assert.deepEqual(await nomesDe(igrejaA), ['Ministério Fictício Zeta'])
      assert.deepEqual(await nomesDe(igrejaC), ['QWER'], 'o nome conhecido da própria igreja fica')
      const ultimo = (await avisosDe(pessoaPastorA)).at(-1)
      assert.equal(ultimo?.texto, 'Igreja Fictícia Alfa: o nome "QWER" saiu de "Também conhecida como", porque agora é a sigla de outra igreja.')
    })

    it('a igreja nova que chega com a sigla (o pedido de cadastro) tira o nome também; a arquivada não é mexida', async () => {
      await salvarNomes(igrejaA, ['Ministério Fictício Zeta', 'NOVASIG'])
      // a arquivada guardou o nome de antes (só o dono do banco grava aqui; o salvar não aceita igreja arquivada)
      await db.query("update public.igrejas set nomes_conhecidos = '{NOVASIG}' where id = $1", [igrejaArquivada])
      await pedirCadastro('Igreja Fictícia que Chega', 'NOVA-SIG', '345678900001')
      assert.deepEqual(await nomesDe(igrejaA), ['Ministério Fictício Zeta'])
      assert.deepEqual(await nomesDe(igrejaArquivada), ['NOVASIG'])
    })

    it('a igreja arquivada: a sigla dela é livre e não tira nome; ao voltar do arquivo, a sigla dela ganha e ela perde o nome que for sigla de outra', async () => {
      // (a secretaria arquiva e desarquiva pela ficha; aqui, o dono do banco)
      const mudar = (sql: string) => db.query(`update public.igrejas set ${sql} where id = $1`, [igrejaArquivada])
      await mudar("sigla = 'I.F.ALFA'")
      await assert.rejects(mudar('arquivado_em = null'), mesmaSigla, 'volta com a sigla de outra: não')
      await mudar("sigla = 'ARQV'")
      await salvarNomes(igrejaA, ['Ministério Fictício Zeta', 'ARQV'])
      await mudar("sigla = 'A.R.Q.V'")
      assert.deepEqual(await nomesDe(igrejaA), ['Ministério Fictício Zeta', 'ARQV'], 'a arquivada não tira nome')
      assert.deepEqual(await nomesDe(igrejaArquivada), ['NOVASIG'])
      await mudar('arquivado_em = null')
      assert.deepEqual(await nomesDe(igrejaA), ['Ministério Fictício Zeta'], 'de volta, a sigla dela ganha')
      assert.deepEqual(await nomesDe(igrejaArquivada), [], 'e ela perde o nome que é a sigla da igreja que chegou')
      await mudar('arquivado_em = now()')
    })

    it('o nome que só contém a sigla fica (o nome de outra igreja pode)', async () => {
      await salvarNomes(igrejaA, ['Ministério Fictício Zeta', 'Comunidade HJKL Parauapebas'])
      await mudarSigla(secretaria, igrejaB, 'HJKL')
      assert.deepEqual(await nomesDe(igrejaA), ['Ministério Fictício Zeta', 'Comunidade HJKL Parauapebas'])
    })
  })

  describe('a migração no banco que já tem dados', () => {
    it('não entra com siglas repetidas pela regra nova (e diz quais); depois de corrigir, entra e tira os nomes que já eram sigla', async () => {
      const banco = await criarBanco({ antesDe: '20261208170000' })
      const inserir = async (nome: string, sigla: string) =>
        (
          await banco.query<{ id: string }>(
            "insert into public.igrejas (nome, sigla, cadastro, natureza_juridica) values ($1, $2, 'completo', 'organizacao_religiosa') returning id",
            [nome, sigla],
          )
        ).rows[0].id
      await inserir('Igreja Fictícia Um', 'IBFAV')
      const repetida = await inserir('Igreja Fictícia Dois', 'I.B.F.A.V.')
      const comNome = await inserir('Igreja Fictícia Três', 'TRES')
      await banco.query("update public.igrejas set nomes_conhecidos = '{ABCD,Ministério Fictício Três}' where id = $1", [comNome])
      await inserir('Igreja Fictícia Quatro', 'A.B.C.D')
      await assert.rejects(aplicarMigracao(banco, '20261208170000'), /siglas repetidas[^]*ibfav/)
      const funcao = await banco.query<{ f: string | null }>("select to_regprocedure('interno.chave_da_sigla(text)')::text as f")
      assert.equal(funcao.rows[0].f, null, 'nada da migração ficou no banco')
      await banco.query('update public.igrejas set arquivado_em = now() where id = $1', [repetida])
      await aplicarMigracao(banco, '20261208170000')
      const nomes = await banco.query<{ n: string[] }>('select nomes_conhecidos as n from public.igrejas where id = $1', [comNome])
      assert.deepEqual(nomes.rows[0].n, ['Ministério Fictício Três'])
      await banco.close()
    })
  })
})
