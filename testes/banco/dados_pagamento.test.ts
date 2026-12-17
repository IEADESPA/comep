// Configurações › Pagamentos e "Como pagar" (issue #182; as telas 10.10 e 10.9 da rodada 38, aprovadas em 27/11/2026): a
// chave PIX, o banco, a agência e a conta do COMEP, numa tabela própria.
//   - Quem é do COMEP lê; o visitante do site e quem só criou a conta, não.
//   - Só a tesouraria e a presidência mudam. Toda mudança fica na auditoria, com o antes e o depois, e avisa a presidência
//     no sino, sem a chave nem a conta no texto.
//   - A chave só entra no formato do tipo dela; a do CPF de uma pessoa, nunca.
// Migração: supabase/migrations/20261217140000_dados_pagamento.sql. A chave, a conta e os nomes são fictícios.
// Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, beforeEach, describe, it } from 'node:test'
import { como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

const SEM_PERMISSAO = '42501'
const FORA_DO_FORMATO = '23514'

const QUEM_E_DO_COMEP = ['ministro', 'presidente_igreja', 'secretaria', 'tesouraria', 'presidencia', 'conselho_fiscal', 'admin_tecnico'] as const
type Quem = (typeof QUEM_E_DO_COMEP)[number] | 'outraPresidencia' | 'candidato' | 'saiu'

type Dados = {
  pix_tipo: string | null
  pix_chave: string | null
  pix_nome: string | null
  banco: string | null
  agencia: string | null
  conta: string | null
}
const VAZIO: Dados = { pix_tipo: null, pix_chave: null, pix_nome: null, banco: null, agencia: null, conta: null }
const PIX = { pix_tipo: 'cnpj', pix_chave: '11222333000181', pix_nome: 'COMEP · Conselho fictício' }
const CONTA = { banco: 'Banco Exemplo (000)', agencia: '0000', conta: '00000-0' }
const COLUNAS = Object.keys(VAZIO).join(', ')

describe('os dados para pagar (issue #182)', () => {
  let db: PGlite
  const u = {} as Record<Quem, string>

  const ler = (quem: string | null) => como(db, quem, async () => (await db.query<Dados>(`select ${COLUNAS} from public.dados_pagamento`)).rows)
  const mudar = (quem: string | null, dados: Partial<Dados>) => {
    const campos = Object.keys(dados)
    return como(db, quem, async () =>
      (
        await db.query(`update public.dados_pagamento set ${campos.map((c, i) => `${c} = $${i + 1}`).join(', ')} where id`, Object.values(dados))
      ).affectedRows,
    )
  }
  const avisos = async () =>
    (
      await db.query<{ quem: string; tipo: string; titulo: string; texto: string; link: string }>(
        `select p.usuario_id as quem, n.tipo, n.titulo, n.texto, n.link from public.notificacoes n join public.pessoas p on p.id = n.pessoa_id
          where n.link = '/configuracoes/pagamentos' order by n.criado_em, p.nome`,
      )
    ).rows

  before(async () => {
    db = await criarBanco()
    for (const quem of [...QUEM_E_DO_COMEP, 'outraPresidencia', 'candidato', 'saiu'] as const) {
      u[quem] = await criarUsuario(db, `${quem}@teste.local`, `Fulano ${quem} de Teste`)
    }
    for (const quem of QUEM_E_DO_COMEP) if (quem !== 'ministro') await darPerfil(db, u[quem], quem)
    await darPerfil(db, u.outraPresidencia, 'presidencia')
    // o associado ganha o perfil de ministro sozinho, e perde quando sai
    for (const quem of ['ministro', 'saiu'] as const) {
      await db.query(
        `insert into public.associados (pessoa_id, forma_admissao, admitido_em)
         select id, 'cadastro_inicial', '2021-06-01' from public.pessoas where usuario_id = $1`,
        [u[quem]],
      )
    }
    await db.query("update public.associados set situacao = 'desligado' where pessoa_id = (select id from public.pessoas where usuario_id = $1)", [u.saiu])
  })
  beforeEach(async () => {
    const campos = Object.keys(VAZIO).map((c) => `${c} = null`)
    await db.exec(`update public.dados_pagamento set ${campos.join(', ')}`)
  })

  it('nasce vazia, numa linha só', async () => {
    const limpo = await criarBanco()
    assert.deepEqual((await limpo.query(`select ${COLUNAS} from public.dados_pagamento`)).rows, [VAZIO])
    assert.equal((await limpo.query("select 1 from public.notificacoes where link = '/configuracoes/pagamentos'")).rows.length, 0)
  })

  it('quem é do COMEP lê; quem só criou a conta e quem saiu, não; o visitante nem chega na tabela', async () => {
    await mudar(u.tesouraria, { ...PIX, ...CONTA })
    for (const quem of QUEM_E_DO_COMEP) assert.deepEqual(await ler(u[quem]), [{ ...PIX, ...CONTA }], quem)
    for (const quem of ['candidato', 'saiu'] as const) assert.deepEqual(await ler(u[quem]), [], quem)
    await assert.rejects(ler(null), erroComCodigo(SEM_PERMISSAO))
  })

  it('a chave e a conta não ficam nos Dados do COMEP, que o visitante lê', async () => {
    const colunas = await db.query<{ c: string }>("select column_name as c from information_schema.columns where table_name = 'dados_comep'")
    assert.deepEqual(
      colunas.rows.map((r) => r.c).filter((c) => /pix|banco|agencia|conta/.test(c)),
      [],
    )
  })

  it('só a tesouraria e a presidência mudam', async () => {
    for (const quem of QUEM_E_DO_COMEP.filter((q) => q !== 'tesouraria' && q !== 'presidencia')) {
      assert.equal(await mudar(u[quem], PIX), 0, quem)
    }
    assert.equal(await mudar(u.candidato, PIX), 0)
    await assert.rejects(mudar(null, PIX), erroComCodigo(SEM_PERMISSAO))
    assert.deepEqual(await ler(u.tesouraria), [VAZIO])
    assert.equal(await mudar(u.tesouraria, PIX), 1)
    assert.equal(await mudar(u.presidencia, CONTA), 1)
    assert.deepEqual(await ler(u.ministro), [{ ...PIX, ...CONTA }])
  })

  it('ninguém cria outra linha, apaga a que existe nem mexe em quem gravou', async () => {
    for (const comando of [
      'insert into public.dados_pagamento (id) values (true)',
      'delete from public.dados_pagamento',
      'update public.dados_pagamento set criado_por = null',
    ]) {
      await assert.rejects(como(db, u.presidencia, () => db.exec(comando)), erroComCodigo(SEM_PERMISSAO), comando)
    }
    // nem o dono do banco apaga
    await assert.rejects(db.exec('delete from public.dados_pagamento'), erroComCodigo('P0001'))
  })

  it('a chave só entra no formato do seu tipo; a do CPF de uma pessoa, nunca', async () => {
    const certas: [string, string][] = [
      ['cnpj', '11222333000181'],
      ['email', 'tesouraria@exemplo.invalido'],
      ['telefone', '+5594900000000'],
      ['telefone', '+559433000000'],
      ['aleatoria', '123e4567-e12b-12d1-a456-426655440000'],
    ]
    for (const [pix_tipo, pix_chave] of certas) assert.equal(await mudar(u.tesouraria, { ...PIX, pix_tipo, pix_chave }), 1, pix_chave)
    const erradas: [string, string][] = [
      ['cnpj', '11222333000182'], // o dígito não confere
      ['cnpj', '11.222.333/0001-81'],
      ['cnpj', '52998224725'], // um CPF de mentira
      ['cpf', '52998224725'],
      ['email', 'tesouraria'],
      ['email', 'Tesouraria@exemplo.invalido'],
      ['email', `${'a'.repeat(70)}@exemplo.invalido`], // o PIX aceita até 77 letras
      ['telefone', '94900000000'],
      ['telefone', '+5504900000000'],
      ['aleatoria', '123e4567'],
      ['aleatoria', '123E4567-E12B-12D1-A456-426655440000'],
    ]
    for (const [pix_tipo, pix_chave] of erradas) {
      await assert.rejects(mudar(u.tesouraria, { ...PIX, pix_tipo, pix_chave }), erroComCodigo(FORA_DO_FORMATO), `${pix_tipo}: ${pix_chave}`)
    }
  })

  it('o PIX entra inteiro (o tipo, a chave e em nome de quem), e a conta também; um sem o outro, pode', async () => {
    for (const falta of ['pix_tipo', 'pix_chave', 'pix_nome']) {
      await assert.rejects(mudar(u.tesouraria, { ...PIX, [falta]: null }), erroComCodigo(FORA_DO_FORMATO), falta)
      await assert.rejects(mudar(u.tesouraria, { ...PIX, [falta]: ' ​ ' }), erroComCodigo(FORA_DO_FORMATO), `${falta} em branco`)
    }
    for (const falta of ['banco', 'agencia', 'conta']) {
      await assert.rejects(mudar(u.tesouraria, { ...CONTA, [falta]: null }), erroComCodigo(FORA_DO_FORMATO), falta)
    }
    assert.equal(await mudar(u.tesouraria, PIX), 1)
    assert.equal(await mudar(u.tesouraria, { ...VAZIO, ...CONTA }), 1)
    assert.deepEqual(await ler(u.ministro), [{ ...VAZIO, ...CONTA }])
  })

  it('a agência e a conta aceitam o dígito, o ponto e o X; letras soltas e texto comprido, não', async () => {
    for (const [agencia, conta] of [
      ['0123-4', '12.345-X'],
      ['3701', '001 00012345-6'],
    ]) {
      assert.equal(await mudar(u.tesouraria, { ...CONTA, agencia, conta }), 1, conta)
    }
    for (const errado of [{ agencia: 'centro' }, { agencia: '1'.repeat(11) }, { conta: 'a da sede' }, { conta: '1'.repeat(31) }, { banco: 'B'.repeat(61) }]) {
      await assert.rejects(mudar(u.tesouraria, { ...CONTA, ...errado }), erroComCodigo(FORA_DO_FORMATO), JSON.stringify(errado))
    }
    await assert.rejects(mudar(u.tesouraria, { ...PIX, pix_nome: 'C'.repeat(121) }), erroComCodigo(FORA_DO_FORMATO))
  })

  it('guarda o texto limpo: sem o que não aparece e sem os espaços sobrando', async () => {
    await mudar(u.tesouraria, { ...PIX, pix_chave: ' 11222333​000181 ', pix_nome: '  COMEP ·  Conselho​ fictício ', ...CONTA, banco: ' Banco  Exemplo (000)' })
    assert.deepEqual(await ler(u.ministro), [{ ...PIX, ...CONTA }])
  })

  it('a mudança fica na auditoria, com o antes, o depois e quem mudou', async () => {
    await mudar(u.tesouraria, PIX)
    await mudar(u.presidencia, { pix_tipo: 'email', pix_chave: 'tesouraria@exemplo.invalido' })
    const { rows } = await db.query<{ antes: string; depois: string; usuario_id: string }>(
      `select dados_antes ->> 'pix_chave' as antes, dados_depois ->> 'pix_chave' as depois, usuario_id
         from public.auditoria where tabela = 'dados_pagamento' and operacao = 'UPDATE' order by id desc limit 1`,
    )
    assert.deepEqual(rows, [{ antes: PIX.pix_chave, depois: 'tesouraria@exemplo.invalido', usuario_id: u.presidencia }])
  })

  it('toda mudança avisa a presidência inteira, também quem mudou, sem a chave nem a conta no texto', async () => {
    const antes = (await avisos()).length
    await mudar(u.tesouraria, PIX)
    const primeiros = (await avisos()).slice(antes)
    assert.deepEqual(new Set(primeiros.map((a) => a.quem)), new Set([u.presidencia, u.outraPresidencia]))
    assert.equal(primeiros.length, 2)
    assert.equal(primeiros[0].titulo, 'Os dados para pagar mudaram')
    assert.equal(primeiros[0].texto, 'Fulano tesouraria de Teste mudou a chave PIX, em Configurações › Pagamentos. Confira se está certa.')
    // a segunda mudança é outro aviso; e quem mudou também recebe (outra pessoa pode estar com o login dele)
    await mudar(u.presidencia, { ...PIX, pix_nome: 'COMEP fictício', ...CONTA })
    const depois = (await avisos()).slice(antes + 2)
    assert.deepEqual(new Set(depois.map((a) => a.quem)), new Set([u.presidencia, u.outraPresidencia]))
    assert.equal(depois[0].texto, 'Fulano presidencia de Teste mudou a chave PIX e a conta, em Configurações › Pagamentos. Confira se estão certas.')
    await mudar(u.tesouraria, { conta: '11111-1' })
    assert.match((await avisos()).at(-1)!.texto, /mudou a conta, em Configurações › Pagamentos\. Confira se está certa\.$/)
    const textos = JSON.stringify(await avisos())
    for (const segredo of [PIX.pix_chave, CONTA.banco, CONTA.conta, '11111-1']) assert.ok(!textos.includes(segredo), segredo)
  })

  it('salvar sem mudar nada não avisa; tirar a chave avisa; a mudança feita direto no banco também', async () => {
    await mudar(u.tesouraria, PIX)
    const antes = (await avisos()).length
    await mudar(u.tesouraria, PIX)
    await mudar(u.tesouraria, { pix_nome: ` ${PIX.pix_nome} ` })
    assert.equal((await avisos()).length, antes)
    await mudar(u.tesouraria, { pix_tipo: null, pix_chave: null, pix_nome: null })
    assert.equal((await avisos()).length, antes + 2)
    await db.query("update public.dados_pagamento set banco = 'Banco Exemplo (000)', agencia = '0000', conta = '00000-0'")
    assert.equal((await avisos()).length, antes + 4)
    assert.equal((await avisos()).at(-1)!.texto, 'Mudou a conta, em Configurações › Pagamentos. Confira se está certa.')
  })
})
