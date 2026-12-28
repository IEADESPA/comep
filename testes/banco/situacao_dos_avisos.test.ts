// A situação dos avisos no celular (issue #229): a tela conta a mesma fila que o envio pega, diz desde quando ela espera e
// o que passou de 30 minutos (o silêncio da noite não conta); e o aviso do mural vencido sai só da fila do celular.
// Rodar: node --test testes/banco/situacao_dos_avisos.test.ts

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

const SEM_PERMISSAO = '42501'

type Situacao = { esperando_envio: number; esperando_desde: string | null; atrasados: number; atrasados_desde: string | null }

describe('A situação dos avisos no celular (#229)', () => {
  let db: PGlite
  let secretaria: string
  let ministro: string
  let pessoa: string

  const um = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]
  const situacao = async () =>
    (await como(db, secretaria, () => db.query<{ s: Situacao }>('select public.situacao_dos_avisos() as s'))).rows[0].s
  const naFila = async () => new Set((await db.query<{ notificacao_id: string }>('select notificacao_id from interno.push_pendentes(500)')).rows.map((l) => l.notificacao_id))
  const preferir = (dados: object) => como(db, ministro, () => db.query('select public.salvar_preferencias_avisos($1::jsonb)', [JSON.stringify(dados)]))
  const ligarAparelho = (nome: string) =>
    como(db, ministro, () =>
      db.query(
        "select public.registrar_inscricao_push($1, 'BOr4qKxS0Pj1t9pZ8sLmQwErTyUiOp1234567890abcdefghijk', 'aBcDeFgHiJkLmNoP', 'Celular · Chrome')",
        [`https://fcm.googleapis.com/fcm/send/${nome}`],
      ),
    )
  /** Um aviso para o ministro, que nasceu há tantos minutos. */
  const avisar = async (texto: string, minutos = 0, tipo = 'votacoes') =>
    (
      await um<{ id: string }>(
        `insert into public.notificacoes (pessoa_id, tipo, titulo, texto, quando, criado_em)
         values ($1, $2, 'Aviso fictício', $3, now() - make_interval(mins => $4), now() - make_interval(mins => $4)) returning id`,
        [pessoa, tipo, texto, minutos],
      )
    ).id
  const mudar = (id: string, o: string) => db.query(`update public.notificacoes set ${o} where id = $1`, [id])
  const minutosDesde = (instante: string | null) => Math.round((Date.now() - Date.parse(instante!)) / 60_000)
  const NADA: Situacao = { esperando_envio: 0, esperando_desde: null, atrasados: 0, atrasados_desde: null }
  const so = ({ esperando_envio, esperando_desde, atrasados, atrasados_desde }: Situacao): Situacao => ({ esperando_envio, esperando_desde, atrasados, atrasados_desde })
  /** Esvazia a fila: nada do teste anterior espera. */
  const limpar = () => db.query('update public.notificacoes set lida_em = now() where lida_em is null')

  before(async () => {
    db = await criarBanco()
    secretaria = await criarUsuario(db, 'secretaria@teste.local', 'Secretaria de Teste')
    await darPerfil(db, secretaria, 'secretaria')
    ministro = await criarUsuario(db, 'ministro@teste.local', 'Ministro Fictício')
    pessoa = (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [ministro])).id
    await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [pessoa])
    await ligarAparelho('situacao-1')
    // o aparelho e a escolha são de dias atrás; sem o silêncio da noite, para o teste valer a qualquer hora
    await preferir({ silencio_noite: false })
    await db.exec("update public.inscricoes_push set criado_em = now() - interval '9 days'; update public.notificacao_preferencias set ativou_em = now() - interval '9 days'")
  })

  describe('a tela conta a mesma fila que o envio pega', () => {
    it('sem nada na fila: zero, sem data e sem atraso', async () => {
      await limpar()
      assert.deepEqual(so(await situacao()), NADA)
    })

    it('conta os que esperam e desde quando; até 30 minutos é o normal, depois é atraso', async () => {
      await limpar()
      const a = await avisar('Há 29 minutos', 29)
      const b = await avisar('Agora')
      assert.deepEqual(await naFila(), new Set([a, b]))
      let s = await situacao()
      assert.equal(s.esperando_envio, 2)
      assert.equal(minutosDesde(s.esperando_desde), 29)
      assert.equal(s.atrasados, 0)
      assert.equal(s.atrasados_desde, null)
      await avisar('Há 31 minutos', 31)
      await avisar('Há 50 minutos', 50)
      s = await situacao()
      assert.deepEqual([s.esperando_envio, s.atrasados], [4, 2])
      assert.equal(minutosDesde(s.esperando_desde), 50)
      assert.equal(minutosDesde(s.atrasados_desde), 50)
    })

    it('o que o envio não vai mandar não conta: lido, enviado, arquivado, assunto desligado, 5 tentativas e mais de 3 dias', async () => {
      await limpar()
      await mudar(await avisar('Lido', 60), 'lida_em = now()')
      await mudar(await avisar('Enviado', 60), "push_enviado_em = now() - interval '1 hour'")
      await mudar(await avisar('Arquivado', 60), 'arquivado_em = now()')
      await mudar(await avisar('Desistiu', 60), 'push_tentativas = 5')
      await avisar('Assunto desligado', 60, 'mensalidade')
      await avisar('Velho', 3 * 24 * 60 + 1)
      await preferir({ receber: { mensalidade: false } })
      assert.equal((await naFila()).size, 0)
      assert.deepEqual(so(await situacao()), NADA)
      await preferir({ receber: { mensalidade: true } })
      assert.equal((await situacao()).esperando_envio, 1, 'o assunto religado volta à fila')
    })

    it('quem não ativou os avisos ou não tem aparelho não conta', async () => {
      await limpar()
      await avisar('Um aviso', 60)
      assert.equal((await situacao()).atrasados, 1)
      await preferir({ resposta: 'agora_nao' })
      assert.deepEqual(so(await situacao()), NADA)
      await db.exec("update public.notificacao_preferencias set recusou_em = null, ativou_em = now() - interval '9 days'; update public.inscricoes_push set arquivado_em = now(), motivo_arquivo = 'saiu'")
      assert.deepEqual(so(await situacao()), NADA)
      // o aparelho novo: a espera dele começa agora, e não quando o aviso nasceu
      await ligarAparelho('situacao-2')
      const s = await situacao()
      assert.deepEqual([s.esperando_envio, s.atrasados, minutosDesde(s.esperando_desde)], [1, 0, 0])
      await db.exec("update public.inscricoes_push set criado_em = now() - interval '9 days'")
      // um segundo aparelho não recomeça a espera de quem já tinha um
      await ligarAparelho('situacao-3')
      assert.deepEqual([(await situacao()).esperando_envio, (await situacao()).atrasados], [1, 1])
    })
  })

  describe('o silêncio da noite não conta como atraso', () => {
    // a hora de Parauapebas (UTC-3): o aviso entrou na fila, a hora em que a tela é aberta e se é atraso
    const CASOS: [string, string, string, boolean, boolean][] = [
      ['de dia, 30 minutos em ponto', '10 14:00', '10 14:30', true, false],
      ['de dia, 31 minutos', '10 14:00', '10 14:31', true, true],
      ['nasceu à noite, no meio da noite', '10 23:00', '11 03:00', true, false],
      ['nasceu à noite, às 7h', '10 23:00', '11 07:00', true, false],
      ['nasceu à noite, às 7h30', '10 23:00', '11 07:30', true, false],
      ['nasceu à noite, às 7h31', '10 23:00', '11 07:31', true, true],
      ['nasceu de madrugada, às 7h20', '11 02:00', '11 07:20', true, false],
      ['nasceu às 21h45: não deu tempo antes do silêncio', '10 21:45', '10 23:50', true, false],
      ['nasceu às 21h45, às 7h10 do dia seguinte', '10 21:45', '11 07:10', true, false],
      ['nasceu às 21h45, às 7h31 do dia seguinte', '10 21:45', '11 07:31', true, true],
      ['nasceu às 15h e não saiu até a noite', '10 15:00', '10 23:00', true, true],
      ['nasceu às 6h59, às 7h29', '11 06:59', '11 07:29', true, false],
      ['sem o silêncio, à noite', '10 23:00', '10 23:31', false, true],
      ['sem o silêncio, à noite, no prazo', '10 23:00', '10 23:30', false, false],
    ]
    for (const [nome, entrou, agora, espera, atrasado] of CASOS) {
      it(`${nome}: ${atrasado ? 'atraso' : 'normal'}`, async () => {
        const r = await um<{ r: boolean }>('select interno.envio_atrasado($1::timestamptz, $2, $3::timestamptz) as r', [`2026-12-${entrou}:00-03`, espera, `2026-12-${agora}:00-03`])
        assert.equal(r.r, atrasado)
      })
    }

    it('a tela usa a escolha de cada pessoa: com o silêncio, o aviso conta como esperando; o urgente não espera a noite', async () => {
      await limpar()
      const fila = async () => (await db.query<{ texto: string; espera_a_noite: boolean }>('select texto, espera_a_noite from interno.fila_do_celular order by texto')).rows
      await avisar('Comum')
      await mudar(await avisar('Urgente'), 'urgente = true')
      assert.deepEqual(await fila(), [{ texto: 'Comum', espera_a_noite: false }, { texto: 'Urgente', espera_a_noite: false }])
      await preferir({ silencio_noite: true })
      assert.deepEqual(await fila(), [{ texto: 'Comum', espera_a_noite: true }, { texto: 'Urgente', espera_a_noite: false }])
      assert.equal((await situacao()).esperando_envio, 2)
      await preferir({ silencio_noite: false })
    })

    /** O envio e a tela numa hora escolhida: o now() deles vira a hora do teste, numa transação que não fica. */
    async function naHora<T>(hora: string, fazer: () => Promise<T>): Promise<T> {
      const instante = `'${hora}'::timestamptz`
      const { v } = await um<{ v: string }>("select pg_get_viewdef('interno.fila_do_celular'::regclass) as v")
      const { f } = await um<{ f: string }>(
        "select string_agg(pg_get_functiondef(o), ';') as f from unnest(array['interno.push_pendentes(integer)', 'interno.situacao_dos_avisos()']::regprocedure[]) o",
      )
      await db.exec('begin')
      try {
        await db.exec(`create or replace view interno.fila_do_celular with (security_invoker = true) as ${v.replaceAll('now()', instante)}`)
        await db.exec(f.replaceAll('now()', instante))
        return await fazer()
      } finally {
        await db.exec('rollback')
      }
    }

    it('às 23h, o de quem escolheu o silêncio espera sem atraso e não sai; às 7h20 sai; às 7h40, se não saiu, é atraso', async () => {
      await limpar()
      const id = await avisar('Da noite')
      await mudar(id, "criado_em = '2026-12-10 22:10:00-03', quando = '2026-12-10 22:10:00-03'")
      // a pessoa ativou os avisos dias antes do aviso, e o último envio certo foi ao meio-dia (#253: o atraso é do envio parado)
      await db.exec("update public.notificacoes set push_enviado_em = '2026-12-10 12:00:00-03' where push_enviado_em is not null; update public.inscricoes_push set criado_em = '2026-12-01 12:00:00-03'; update public.notificacao_preferencias set ativou_em = '2026-12-01 12:00:00-03'")
      const ver = async () => {
        const s = await situacao()
        return { espera: s.esperando_envio, atrasados: s.atrasados, sai: (await naFila()).has(id) }
      }
      await preferir({ silencio_noite: true })
      assert.deepEqual(await naHora('2026-12-10 23:00:00-03', ver), { espera: 1, atrasados: 0, sai: false })
      assert.deepEqual(await naHora('2026-12-11 07:20:00-03', ver), { espera: 1, atrasados: 0, sai: true })
      assert.deepEqual(await naHora('2026-12-11 07:40:00-03', ver), { espera: 1, atrasados: 1, sai: true })
      // sem o silêncio, às 23h ele já devia ter saído
      await preferir({ silencio_noite: false })
      assert.deepEqual(await naHora('2026-12-10 23:00:00-03', ver), { espera: 1, atrasados: 1, sai: true })
    })
  })

  describe('o aviso do mural vencido', () => {
    const publicar = async (titulo: string) =>
      (
        await como(db, secretaria, () =>
          db.query<{ id: string }>('select public.salvar_aviso(null, $1::jsonb) as id', [JSON.stringify({ titulo, texto: 'Texto do aviso.' })]),
        )
      ).rows[0].id
    const valer = (id: string, dias: number | null) =>
      db.query("update public.avisos set valido_ate = (now() at time zone 'America/Belem')::date + $2::integer where id = $1", [id, dias])
    const copia = (id: string) => um<{ id: string }>("select * from public.notificacoes where chave = 'aviso:' || $1::text and pessoa_id = $2", [id, pessoa])
    const noSino = async (texto: string) =>
      (await como(db, ministro, () => db.query<{ r: { itens: { texto: string }[]; nao_lidas: number } }>('select public.minhas_notificacoes(50) as r'))).rows[0].r.itens.some((n) => n.texto === texto)

    it('sai da fila do celular e da contagem; continua no sino, sem mudança nenhuma; o que vale até hoje ainda vai', async () => {
      await limpar()
      const vencido = await publicar('Venceu ontem')
      const hoje = await publicar('Vale até hoje')
      const semData = await publicar('Sem data')
      await valer(hoje, 0)
      const antes = await copia(vencido)
      assert.equal((await naFila()).size, 3)
      await valer(vencido, -1)
      assert.deepEqual(await naFila(), new Set([(await copia(hoje)).id, (await copia(semData)).id]))
      assert.equal((await situacao()).esperando_envio, 2)
      assert.deepEqual(await copia(vencido), antes)
      assert.ok(await noSino('Venceu ontem'))
      // no mural, a secretaria continua vendo o vencido, como antes
      const mural = await como(db, secretaria, () => db.query('select id from public.avisos where id = $1', [vencido]))
      assert.equal(mural.rows.length, 1)
      // a validade nova o traz de volta
      await valer(vencido, 5)
      assert.equal((await naFila()).size, 3)
    })

    it('só o aviso do mural vence: outro assunto com a mesma chave continua na fila', async () => {
      await limpar()
      const id = await publicar('Outro vencido')
      await valer(id, -1)
      await mudar((await copia(id)).id, "tipo = 'recado'")
      assert.equal((await naFila()).size, 1)
    })
  })

  describe('quem vê', () => {
    it('a situação continua da secretaria, da presidência e do administrador técnico; a fila não sai pela API', async () => {
      await assert.rejects(como(db, ministro, () => db.query('select public.situacao_dos_avisos()')), erroComCodigo(SEM_PERMISSAO))
      for (const quem of [secretaria, ministro, null]) {
        await assert.rejects(como(db, quem, () => db.query('select * from interno.fila_do_celular')), erroComCodigo(SEM_PERMISSAO))
        await assert.rejects(como(db, quem, () => db.query('select interno.envio_atrasado(now(), false, now())')), erroComCodigo(SEM_PERMISSAO))
      }
    })
  })
})
