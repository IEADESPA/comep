// "Quem mexeu nos meus dados" (Meu perfil › Privacidade): as regras antigas de `historico_dos_meus_dados`, que a 2ª
// reconferência do ramo antes-da-reuniao (07/12/2026, N-1) achou sem teste. Uma cópia futura da função não pode perder:
//   - as 9 tabelas ligadas à pessoa (e só elas);
//   - os 90 dias;
//   - a checagem de login (quem não tem cadastro não lê nada: recusa, não uma lista vazia);
//   - só o nome do dado, nunca o valor (vale também para as escolhas de avisos e aparições, o consentimento).
// Rodar: npm test. Dados fictícios.

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { before, describe, it } from 'node:test'
import { como, criarBanco, criarUsuario, erroComCodigo } from './ambiente.ts'

const SEM_PERMISSAO = '42501'

/** As tabelas que, ligadas à pessoa (pessoa_id), aparecem como "mudou os seus dados" (o resto da auditoria, não). */
const TABELAS_DA_PESSOA = [
  'associados',
  'vinculos_igreja',
  'titulos_pessoa',
  'cobrancas',
  'informes_pagamento',
  'pedidos_correcao',
  'pedidos_associacao',
  'perfis_acesso',
  'privacidade_escolhas',
]

/** O que o item "outro" leva: quem, quando, a tabela e a operação. Nada do conteúdo da linha. */
const CHAVES_DO_OUTRO = ['em', 'o_que', 'operacao', 'proprio', 'quem', 'tipo']

type Item = { tipo: string; em: string; quem: string; proprio?: boolean; o_que?: string; operacao?: string; campos?: string[] }

describe('O histórico dos meus dados: as regras antigas (N-1 da reconferência de 07/12/2026)', () => {
  let db: PGlite
  let usuario: string
  let eu: string
  let outro: string

  const historico = async (quem: string) =>
    (await como(db, quem, () => db.query<{ h: Item[] | null }>('select public.historico_dos_meus_dados() as h'))).rows[0].h ?? []

  /** Uma linha da auditoria feita pelo sistema (sem usuário), há N minutos, com um valor que nunca pode aparecer. */
  const auditar = async (tabela: string, pessoa: string, minutosAtras: number, valor: string) =>
    db.query(
      `insert into public.auditoria (tabela, registro_id, operacao, dados_antes, dados_depois, usuario_id, ocorrido_em)
       values ($1, $2, 'UPDATE', $3::jsonb, $4::jsonb, null, now() - make_interval(mins => $5))`,
      [
        tabela,
        randomUUID(),
        JSON.stringify({ pessoa_id: pessoa, valor: `${valor}-antes` }),
        JSON.stringify({ pessoa_id: pessoa, valor: `${valor}-depois` }),
        minutosAtras,
      ],
    )

  before(async () => {
    db = await criarBanco()
    usuario = await criarUsuario(db, 'historico@teste.local', 'Ir. Débora Fictícia do Histórico')
    eu = (await db.query<{ id: string }>('select id from public.pessoas where usuario_id = $1', [usuario])).rows[0].id
    const outroUsuario = await criarUsuario(db, 'outro.historico@teste.local', 'Ir. Outro Fictício do Histórico')
    outro = (await db.query<{ id: string }>('select id from public.pessoas where usuario_id = $1', [outroUsuario])).rows[0].id
  })

  it('mostra as mudanças das 9 tabelas ligadas à pessoa, e só delas', async () => {
    let minutos = 10
    for (const tabela of TABELAS_DA_PESSOA) await auditar(tabela, eu, minutos++, `nove-${tabela}`)
    // outras tabelas da auditoria, mesmo com o pessoa_id dela, não são "os seus dados"
    for (const tabela of ['igreja_documentos', 'mural_avisos', 'credenciais']) await auditar(tabela, eu, minutos++, `fora-${tabela}`)
    // as mesmas tabelas, de outra pessoa
    for (const tabela of ['cobrancas', 'privacidade_escolhas']) await auditar(tabela, outro, minutos++, 'de-outra-pessoa')

    // (o cadastro da pessoa, feito pelos gatilhos ao criar o login, entra como INSERT; as linhas acima são UPDATE)
    const itens = (await historico(usuario)).filter((i) => i.tipo === 'outro')
    const doSistema = itens.filter((i) => i.quem === 'O sistema' && i.operacao === 'UPDATE')
    assert.deepEqual(doSistema.map((i) => i.o_que).sort(), [...TABELAS_DA_PESSOA].sort(), JSON.stringify(itens))
    // o que o sistema fez não é "Você mudou"
    for (const item of doSistema) assert.equal(item.proprio, false, JSON.stringify(item))
  })

  it('só o nome do dado, nunca o valor: nem o das tabelas, nem o da escolha de avisos e aparições', async () => {
    // a própria pessoa liga o WhatsApp e os aniversariantes (o consentimento: o valor não pode ir para o histórico)
    await como(db, usuario, () =>
      db.query('select public.salvar_privacidade($1::jsonb)', [JSON.stringify({ receber_whatsapp: true, aparecer_aniversariantes: true })]),
    )
    const itens = await historico(usuario)
    const escolhas = itens.filter((i) => i.tipo === 'outro' && i.o_que === 'privacidade_escolhas' && i.proprio === true)
    assert.ok(escolhas.length >= 1, JSON.stringify(itens))
    for (const item of itens.filter((i) => i.tipo === 'outro')) assert.deepEqual(Object.keys(item).sort(), CHAVES_DO_OUTRO, JSON.stringify(item))
    const texto = JSON.stringify(itens)
    for (const proibido of ['receber_whatsapp', 'aparecer_aniversariantes', 'nove-', 'fora-', 'de-outra-pessoa']) {
      assert.ok(!texto.includes(proibido), `"${proibido}" apareceu no histórico: ${texto}`)
    }
  })

  it('só os últimos 90 dias', async () => {
    const dia = 24 * 60
    await auditar('titulos_pessoa', eu, 89 * dia, 'dentro-dos-90')
    await auditar('perfis_acesso', eu, 91 * dia, 'fora-dos-90')
    // o próprio cadastro (a tabela pessoas) tem o mesmo limite
    for (const dias of [89, 91]) {
      await db.query(
        `insert into public.auditoria (tabela, registro_id, operacao, dados_antes, dados_depois, usuario_id, ocorrido_em)
         values ('pessoas', $1, 'UPDATE', '{"telefone": "(94) 90000-0000"}', '{"telefone": "(94) 91111-1111"}', null, now() - make_interval(days => $2))`,
        [eu, dias],
      )
    }
    const itens = await historico(usuario)
    const limite = Date.now() - 90 * 86_400_000
    assert.ok(itens.length > 0)
    for (const item of itens) assert.ok(new Date(item.em).getTime() > limite, `item de mais de 90 dias: ${JSON.stringify(item)}`)
    // e o de 89 dias está lá, nas duas partes
    const antigos = itens.filter((i) => new Date(i.em).getTime() < Date.now() - 88 * 86_400_000)
    assert.deepEqual(antigos.map((i) => (i.tipo === 'outro' ? i.o_que : i.tipo)).sort(), ['cadastro', 'titulos_pessoa'], JSON.stringify(antigos))
    const cadastro = antigos.find((i) => i.tipo === 'cadastro')!
    assert.deepEqual(cadastro.campos, ['telefone'])
  })

  it('quem entrou sem cadastro (ou com o cadastro arquivado) é recusado, não recebe uma lista vazia', async () => {
    const semCadastro = randomUUID()
    await assert.rejects(
      como(db, semCadastro, () => db.query('select public.historico_dos_meus_dados()')),
      (erro: unknown) => erroComCodigo(SEM_PERMISSAO)(erro) && /Entre no sistema para ver o histórico dos seus dados/.test((erro as Error).message),
    )
    // o cadastro arquivado também não vê mais o histórico
    const arquivado = await criarUsuario(db, 'arquivado.historico@teste.local', 'Ir. Arquivada Fictícia do Histórico')
    await db.query('update public.pessoas set arquivado_em = now() where usuario_id = $1', [arquivado])
    await assert.rejects(como(db, arquivado, () => db.query('select public.historico_dos_meus_dados()')), erroComCodigo(SEM_PERMISSAO))
    // e o visitante, sem login, nem chega à função
    await assert.rejects(como(db, null, () => db.query('select public.historico_dos_meus_dados()')), erroComCodigo(SEM_PERMISSAO))
  })
})
