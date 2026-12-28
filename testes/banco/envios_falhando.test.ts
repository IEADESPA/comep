// Os envios ao celular falhando (issue #253): a tela sabe quando os avisos de várias pessoas falham em seguida e nenhum
// envio dá certo; um aparelho isolado não conta, e o primeiro envio certo encerra. O resultado de cada envio é gravado
// como a função de envio grava (interno.push_resultado). Dados fictícios.
// Rodar: node --test testes/banco/envios_falhando.test.ts

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, beforeEach, describe, it } from 'node:test'
import { como, criarBanco, criarUsuario, darPerfil } from './ambiente.ts'

describe('Os envios ao celular falhando (#253)', () => {
  let db: PGlite
  let secretaria: string
  const pessoas: string[] = []
  const usuarios: string[] = []

  const um = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]
  /** Quantas pessoas estão sem receber, como a tela lê. */
  const semReceber = async () =>
    (await como(db, secretaria, () => db.query<{ s: { pessoas_sem_receber: number } }>('select public.situacao_dos_avisos() as s'))).rows[0].s.pessoas_sem_receber
  const ligar = (i: number, nome: string) =>
    como(db, usuarios[i], () =>
      db.query("select public.registrar_inscricao_push($1, 'BOr4qKxS0Pj1t9pZ8sLmQwErTyUiOp1234567890abcdefghijk', 'aBcDeFgHiJkLmNoP', 'Celular')", [
        `https://fcm.googleapis.com/fcm/send/falha-${i}-${nome}`,
      ]),
    )
  /** Um aviso para a pessoa, de 20 minutos atrás: tempo de o envio já ter passado 3 vezes. */
  const avisar = async (i: number, minutos = 20) =>
    (
      await um<{ id: string }>(
        `insert into public.notificacoes (pessoa_id, tipo, titulo, texto, quando, criado_em)
         values ($1, 'votacoes', 'Aviso fictício', 'Um texto.', now() - make_interval(mins => $2), now() - make_interval(mins => $2)) returning id`,
        [pessoas[i], minutos],
      )
    ).id
  /** Uma rodada do envio: manda o que está na fila e grava o resultado de cada um (o status, por pessoa). */
  const rodada = async (status: (pessoa: number) => number) => {
    const fila = (await db.query<{ notificacao_id: string; inscricao_id: string; pessoa_id: string }>(
      'select p.*, n.pessoa_id from interno.push_pendentes(500) p join public.notificacoes n on n.id = p.notificacao_id',
    )).rows
    const linhas = fila.map((l) => {
      const s = status(pessoas.indexOf(l.pessoa_id))
      return { notificacao_id: l.notificacao_id, inscricao_id: l.inscricao_id, ok: s === 201, status: s }
    })
    await db.query('select interno.push_resultado($1::jsonb)', [JSON.stringify(linhas)])
    return linhas.length
  }
  const rodadas = async (quantas: number, status: (pessoa: number) => number) => {
    for (let i = 0; i < quantas; i++) await rodada(status)
  }

  before(async () => {
    db = await criarBanco()
    secretaria = await criarUsuario(db, 'secretaria@teste.local', 'Secretaria de Teste')
    await darPerfil(db, secretaria, 'secretaria')
    for (let i = 0; i < 3; i++) {
      usuarios.push(await criarUsuario(db, `m${i}@teste.local`, `Ministro Fictício ${i}`))
      pessoas.push((await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [usuarios[i]])).id)
      // sem o silêncio da noite, para o teste valer a qualquer hora
      await como(db, usuarios[i], () => db.query(`select public.salvar_preferencias_avisos('{"silencio_noite": false}'::jsonb)`))
    }
  })
  // cada caso começa com os três aparelhos ligados e um envio certo há 2 horas; nada mais na fila
  beforeEach(async () => {
    await db.exec(`update public.notificacoes set push_enviado_em = now() - interval '2 hours', push_tentativas = 0;
                   update public.inscricoes_push set arquivado_em = now(), motivo_arquivo = 'saiu' where arquivado_em is null or motivo_arquivo = 'falhou';
                   update public.inscricoes_push set arquivado_em = '2026-01-01' where motivo_arquivo = 'expirou'`)
    const vez = String(Math.random()).slice(2)
    for (let i = 0; i < 3; i++) await ligar(i, vez)
    await db.query('update public.notificacoes set push_enviado_em = now() - interval \'2 hours\' where id = $1', [await avisar(0, 125)])
  })

  it('sem falha, ou com uma ou duas tentativas: nada', async () => {
    assert.equal(await semReceber(), 0)
    for (const i of [0, 1, 2]) await avisar(i)
    await rodadas(2, () => 403)
    assert.equal(await semReceber(), 0)
  })

  for (const [nome, status] of [['o serviço recusa todos (403)', 403], ['não há resposta (rede)', 0]] as const) {
    it(`falha geral, ${nome}: acende na terceira tentativa e continua depois que os avisos saem da fila`, async () => {
      for (const i of [0, 1, 2]) await avisar(i)
      await rodadas(3, () => status)
      assert.equal(await semReceber(), 3)
      await rodadas(2, () => status)
      assert.equal(await rodada(() => status), 0, 'o envio desistiu: a fila está vazia')
      assert.equal(await semReceber(), 3)
      // ler no sino não apaga a falha
      await db.query('update public.notificacoes set lida_em = now() where pessoa_id = $1 and lida_em is null', [pessoas[0]])
      assert.equal(await semReceber(), 3)
    })
  }

  for (const [nome, status] of [['recusados (403)', 403], ['sem resposta (rede)', 0]] as const) {
    it(`${nome}, e todos leem no sino antes da terceira tentativa: as tentativas dos avisos da pessoa se somam`, async () => {
      const lerTudo = () => db.exec('update public.notificacoes set lida_em = now() where lida_em is null')
      for (const i of [0, 1, 2]) await avisar(i, 60)
      await rodadas(2, () => status)
      await lerTudo()
      assert.equal(await semReceber(), 0, 'duas tentativas')
      for (const i of [0, 1, 2]) await avisar(i)
      // abrir o sistema inscreve o aparelho de novo, no mesmo endereço, e zera as recusas dele
      await db.exec('update public.inscricoes_push set falhas = 0')
      await rodada(() => status)
      await lerTudo()
      assert.equal(await semReceber(), 3)
      // uma pessoa só, lendo do mesmo jeito, não acende
      await db.query('update public.notificacoes set push_tentativas = 0 where pessoa_id <> $1', [pessoas[0]])
      assert.equal(await semReceber(), 0)
    })
  }

  it('vários avisos recusados numa rodada só são um tropeço: só conta depois de 15 minutos', async () => {
    for (const i of [0, 1]) for (let n = 0; n < 3; n++) await avisar(i, 14)
    await rodada(() => 500)
    assert.equal(await semReceber(), 0)
    await db.exec("update public.notificacoes set criado_em = now() - interval '16 minutes' where push_enviado_em is null")
    assert.equal(await semReceber(), 2)
  })

  it('voltando a enviar, some sozinho, mesmo com o resto ainda sem receber', async () => {
    for (const i of [0, 1, 2]) await avisar(i)
    await rodadas(5, () => 403)
    assert.equal(await semReceber(), 3)
    await avisar(1)
    await rodada(() => 201)
    assert.equal(await semReceber(), 0)
  })

  it('um aparelho isolado não acende: nem com vários avisos, nem quando os outros recebem', async () => {
    for (let i = 0; i < 3; i++) await avisar(0)
    await rodadas(5, () => 403)
    assert.equal(await semReceber(), 0, 'uma pessoa só')
    // o aviso para todos: a pessoa 2 recebe, e as outras duas têm o aparelho ruim
    for (const i of [0, 1, 2]) await avisar(i, 1)
    await rodadas(5, (p) => (p === 2 ? 201 : 403))
    assert.equal(await semReceber(), 0, 'o envio funciona: falham só aparelhos')
  })

  it('a inscrição vencida (410) não conta: a pessoa ficou sem aparelho', async () => {
    for (const i of [0, 1, 2]) await avisar(i)
    await rodadas(2, () => 500)
    await rodada((p) => (p === 0 ? 500 : 410))
    assert.equal(await semReceber(), 0)
  })

  it('a inscrição vencida com vários avisos, e a pessoa volta e inscreve o aparelho de novo: o que falhou antes não conta', async () => {
    for (const i of [0, 1]) for (let n = 0; n < 3; n++) await avisar(i)
    await rodada(() => 410)
    for (const i of [0, 1]) await ligar(i, `de-novo-${Math.random()}`)
    await db.exec('update public.notificacoes set lida_em = now()')
    assert.equal(await semReceber(), 0)
  })

  it('quem desligou os avisos neste meio-tempo não conta', async () => {
    for (const i of [0, 1]) await avisar(i)
    await rodadas(3, () => 403)
    assert.equal(await semReceber(), 2)
    await db.query("update public.inscricoes_push set arquivado_em = now(), motivo_arquivo = 'saiu' where pessoa_id = $1 and arquivado_em is null", [pessoas[0]])
    assert.equal(await semReceber(), 0)
  })

  it('o aparelho tirado por 20 recusas seguidas conta: na falha geral, todos saem assim', async () => {
    await db.exec('update public.inscricoes_push set falhas = 17 where arquivado_em is null')
    for (const i of [0, 1, 2]) await avisar(i)
    await rodadas(3, () => 403)
    assert.equal((await um<{ n: number }>('select count(*)::int as n from public.inscricoes_push where arquivado_em is null')).n, 0)
    assert.equal(await semReceber(), 3)
  })

  it('ainda sem nenhum envio certo: também acende', async () => {
    await db.exec('update public.notificacoes set push_enviado_em = null, lida_em = now()')
    for (const i of [0, 1]) await avisar(i)
    await rodadas(3, () => 403)
    assert.equal(await semReceber(), 2)
  })

  it('o aviso da noite, para quem escolheu o silêncio, conta a partir das 7h, e não de quando nasceu', async () => {
    const silencio = (sim: boolean) => db.query('update public.notificacao_preferencias set silencio_noite = $1', [sim])
    // todos nasceram às 22h10; às 22h15 saiu o de quem não escolheu o silêncio; os outros dois falham às 7h
    await db.exec("update public.notificacoes set push_enviado_em = '2026-12-10 22:15:00-03'")
    for (const i of [0, 1]) await avisar(i)
    await db.exec("update public.notificacoes set push_tentativas = 3, criado_em = '2026-12-10 22:10:00-03' where push_enviado_em is null")
    await silencio(true)
    assert.equal(await semReceber(), 2)
    // o urgente não espera a noite: podia ter saído às 22h15, com os outros
    await db.exec('update public.notificacoes set urgente = true where push_enviado_em is null')
    assert.equal(await semReceber(), 0)
    await db.exec('update public.notificacoes set urgente = false where push_enviado_em is null')
    await silencio(false)
    assert.equal(await semReceber(), 0)
  })

  describe('o atraso é só do envio parado: com a rotina funcionando, a fila comprida não conta', () => {
    const fila = async () => {
      const { s } = (await como(db, secretaria, () => db.query<{ s: { esperando_envio: number; atrasados: number; atrasados_desde: string | null } }>('select public.situacao_dos_avisos() as s'))).rows[0]
      return { esperam: s.esperando_envio, atrasados: s.atrasados, comData: s.atrasados_desde !== null }
    }
    /** O último sinal da rotina (o envio certo e a tentativa que falhou) passa a ser de tantos minutos atrás. */
    const sinalHa = async (minutos: number) => {
      await db.exec('set session_replication_role = replica')
      try {
        await db.query('update public.notificacoes set push_enviado_em = now() - make_interval(mins => $1) where push_enviado_em is not null', [minutos])
        await db.query('update public.notificacoes set atualizado_em = now() - make_interval(mins => $1)', [minutos])
      } finally {
        await db.exec('set session_replication_role = origin')
      }
    }

    // os aparelhos são de dias atrás: a espera conta de quando o aviso nasceu
    beforeEach(() =>
      db.exec("update public.inscricoes_push set criado_em = now() - interval '9 days'; update public.notificacao_preferencias set ativou_em = now() - interval '9 days'"),
    )

    it('20 avisos de uma vez para uma pessoa: saem 3 por rodada, sem alarme; se o envio para no meio, o atraso aparece', async () => {
      for (let i = 0; i < 20; i++) await avisar(0, 35)
      await rodadas(6, () => 201)
      assert.deepEqual(await fila(), { esperam: 2, atrasados: 0, comData: false })
      await sinalHa(14)
      assert.deepEqual(await fila(), { esperam: 2, atrasados: 0, comData: false })
      await sinalHa(16)
      assert.deepEqual(await fila(), { esperam: 2, atrasados: 2, comData: true })
      // o envio volta e termina
      await rodada(() => 201)
      assert.deepEqual(await fila(), { esperam: 0, atrasados: 0, comData: false })
    })

    it('20 avisos para um aparelho com defeito: a rotina está tentando, e não parada; sem tentativa há 16 minutos, é atraso', async () => {
      for (let i = 0; i < 20; i++) await avisar(0, 35)
      await rodada(() => 500)
      assert.deepEqual(await fila(), { esperam: 20, atrasados: 0, comData: false })
      await sinalHa(16)
      // a pessoa lê no sino um aviso que tinha falhado: não é sinal de que o envio voltou
      await db.query('update public.notificacoes set lida_em = now() where id = (select id from public.notificacoes where push_tentativas = 1 limit 1)')
      assert.deepEqual(await fila(), { esperam: 19, atrasados: 19, comData: true })
    })
  })
})
