// O prazo de 30 dias conectado também no servidor (issue #206): a rotina encerra a sessão com mais de 30 dias da entrada,
// e a Auth não renova mais o login dela. Dados fictícios. Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { aplicarMigracao, criarBanco, criarUsuario } from './ambiente.ts'

const MIGRACAO = '20261222110000'

describe('a sessão com mais de 30 dias (#206)', () => {
  let db: PGlite
  let usuario: string
  const encerrar = async () => (await db.query<{ n: number }>('select interno.encerrar_sessoes_vencidas() as n')).rows[0].n
  /** Uma sessão aberta há tanto tempo, com o token de renovação dela; `usada` agora mesmo. */
  async function abrir(ha: string): Promise<string> {
    const { id } = (
      await db.query<{ id: string }>(
        `insert into auth.sessions (user_id, created_at, refreshed_at)
         values ($1, now() - $2::interval, now() at time zone 'UTC') returning id`,
        [usuario, ha],
      )
    ).rows[0]
    await db.query("insert into auth.refresh_tokens (user_id, token, session_id) values ($1, 'renova-' || $2, $2::uuid)", [usuario, id])
    return id
  }
  const abertas = async (tabela: 'sessions' | 'refresh_tokens') =>
    (await db.query<{ id: string }>(`select ${tabela === 'sessions' ? 'id' : 'session_id as id'} from auth.${tabela} where user_id::text = $1`, [usuario])).rows
      .map((r) => r.id)
      .sort()

  before(async () => {
    db = await criarBanco()
    usuario = await criarUsuario(db, 'sessao@teste.local', 'Ministro Fictício da Sessão')
    await db.query('delete from auth.sessions where user_id = $1', [usuario])
  })

  it('encerra só a que passou dos 30 dias da entrada, mesmo usada agora, com o token de renovação dela', async () => {
    const ficam = [await abrir('1 minute'), await abrir('29 days 23 hours')].sort()
    await abrir('30 days 1 minute')
    await abrir('90 days')
    assert.equal(await encerrar(), 2)
    assert.deepEqual(await abertas('sessions'), ficam)
    assert.deepEqual(await abertas('refresh_tokens'), ficam)
    assert.equal(await encerrar(), 0, 'rodar de novo não encerra mais nada')
  })

  it('o login da pessoa continua, e ela entra de novo', async () => {
    assert.equal((await db.query('select 1 from auth.users where id = $1', [usuario])).rows.length, 1)
    const nova = await abrir('0 seconds')
    await encerrar()
    assert.ok((await abertas('sessions')).includes(nova))
  })

  it('ninguém a chama pela API', async () => {
    for (const papel of ['anon', 'authenticated', 'service_role']) {
      const r = await db.query<{ pode: boolean }>("select has_function_privilege($1, 'interno.encerrar_sessoes_vencidas()', 'execute') as pode", [papel])
      assert.equal(r.rows[0].pode, false, papel)
    }
  })

  it('a migração a agenda de hora em hora; no banco de teste, não', async () => {
    for (const deTeste of [false, true]) {
      const outro = await criarBanco({ antesDe: MIGRACAO })
      await outro.exec(`
        create schema cron;
        create table cron.agendados (nome text, agenda text, comando text);
        create function cron.schedule(p_nome text, p_agenda text, p_comando text) returns bigint language sql as $$
          insert into cron.agendados values (p_nome, p_agenda, p_comando) returning 1::bigint
        $$;
      `)
      await outro.query('update interno.ambiente set de_teste = $1', [deTeste])
      await aplicarMigracao(outro, MIGRACAO)
      assert.deepEqual(
        (await outro.query('select * from cron.agendados')).rows,
        deTeste ? [] : [{ nome: 'encerrar-sessoes-vencidas', agenda: '17 * * * *', comando: 'select interno.encerrar_sessoes_vencidas()' }],
      )
      await outro.close()
    }
  })
})
