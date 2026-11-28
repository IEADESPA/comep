// S7-06 (a) (revisão do módulo de Igrejas, 26/11/2026): o desenho aprovado diz "O pastor recebe o aviso pelo sino" na
// ativação da igreja que ele cadastrou pelo sistema, e o sino ficava mudo. Agora, quando a igreja passa de "em análise"
// para o cadastro completo, quem cadastrou recebe o aviso (uma vez só). Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { criarBanco, criarUsuario } from './ambiente.ts'

describe('S7-06 (a) — o aviso no sino quando a igreja é ativada', () => {
  let db: PGlite
  let pastor: string

  const um = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]
  const avisos = (igreja: string) =>
    db
      .query<{ pessoa_id: string; tipo: string; titulo: string; texto: string; link: string }>(
        'select pessoa_id, tipo, titulo, texto, link from public.notificacoes where chave = $1',
        [`igreja-ativada:${igreja}`],
      )
      .then((r) => r.rows)
  const quantosAvisos = async () => (await um<{ n: number }>("select count(*)::int as n from public.notificacoes where chave like 'igreja-ativada:%'")).n

  before(async () => {
    db = await criarBanco()
    const u = await criarUsuario(db, 'pastor@teste.local', 'Pastor Fictício da Igreja Nova')
    pastor = (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [u])).id
  })

  it('a igreja que o pastor cadastrou sai da análise: ele recebe "A sua igreja foi ativada", com o link para Minha igreja', async () => {
    const igreja = (await um<{ id: string }>(
      "insert into public.igrejas (nome, cadastro, cadastrada_por) values ('Igreja Fictícia Nova Aliança', 'em_analise', $1) returning id",
      [pastor],
    )).id
    assert.deepEqual(await avisos(igreja), [])
    await db.query("update public.igrejas set cadastro = 'completo' where id = $1", [igreja])
    assert.deepEqual(await avisos(igreja), [
      {
        pessoa_id: pastor,
        tipo: 'documentos',
        titulo: 'A sua igreja foi ativada',
        texto: 'Igreja Fictícia Nova Aliança: a secretaria do COMEP conferiu o cadastro, e a igreja está ativa. Você é o pastor presidente dela.',
        link: '/minha-igreja',
      },
    ])
    // ativar de novo (a igreja voltou para a análise por engano) não repete o aviso
    await db.query("update public.igrejas set cadastro = 'em_analise' where id = $1", [igreja])
    await db.query("update public.igrejas set cadastro = 'completo' where id = $1", [igreja])
    assert.equal((await avisos(igreja)).length, 1)
  })

  it('a igreja cadastrada pela secretaria e a igreja sem registro que se regulariza não avisam ninguém', async () => {
    const antes = await quantosAvisos()
    // a secretaria cadastra direto, já completa
    const daSecretaria = (await um<{ id: string }>("insert into public.igrejas (nome) values ('Igreja Fictícia da Secretaria') returning id")).id
    await db.query("update public.igrejas set nome = 'Igreja Fictícia da Secretaria Central' where id = $1", [daSecretaria])
    // a igreja sem registro ganha o CNPJ (a regularização não é a ativação de uma igreja nova)
    const semRegistro = (await um<{ id: string }>(
      "insert into public.igrejas (nome, cadastro) values ('Igreja Fictícia Sem Registro', 'sem_registro') returning id",
    )).id
    await db.query("update public.igrejas set cadastro = 'completo', cnpj = '11222333000181', natureza_juridica = 'organizacao_religiosa' where id = $1", [semRegistro])
    // nem a sem registro que o próprio pastor cadastrou pelo sistema (portão de 27/11/2026, menor 8)
    const doPastorSemRegistro = (await um<{ id: string }>(
      "insert into public.igrejas (nome, cadastro, cadastrada_por) values ('Igreja Fictícia Sem Registro do Pastor', 'sem_registro', $1) returning id",
      [pastor],
    )).id
    await db.query("update public.igrejas set cadastro = 'completo', cnpj = '11444777000161', natureza_juridica = 'organizacao_religiosa' where id = $1", [
      doPastorSemRegistro,
    ])
    // nem a ativação que tira quem cadastrou (o banco só aceita "em análise" com quem cadastrou)
    const semQuem = (await um<{ id: string }>(
      "insert into public.igrejas (nome, cadastro, cadastrada_por) values ('Igreja Fictícia em Análise Sem Quem', 'em_analise', $1) returning id",
      [pastor],
    )).id
    await db.query("update public.igrejas set cadastro = 'completo', cadastrada_por = null where id = $1", [semQuem])
    assert.equal(await quantosAvisos(), antes)
  })

  it('a análise que continua (o pastor corrige um item) não avisa', async () => {
    const igreja = (await um<{ id: string }>(
      "insert into public.igrejas (nome, cadastro, cadastrada_por) values ('Igreja Fictícia em Análise', 'em_analise', $1) returning id",
      [pastor],
    )).id
    await db.query("update public.igrejas set nome = 'Igreja Fictícia em Análise Corrigida' where id = $1", [igreja])
    await db.query('update public.igrejas set arquivado_em = now() where id = $1', [igreja])
    assert.deepEqual(await avisos(igreja), [])
  })
})
